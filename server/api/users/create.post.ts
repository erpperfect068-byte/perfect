import { serverSupabaseClient, serverSupabaseUser } from '#supabase/server'

interface CreateUserBody {
  name: string
  email: string
  password: string
  roleIds?: string[]
  companyId: string
}

export default defineEventHandler(async (event) => {
  const user = await serverSupabaseUser(event)
  if (!user) {
    throw createError({ statusCode: 401, statusMessage: 'يجب تسجيل الدخول' })
  }

  const body = await readBody<CreateUserBody>(event)
  const name = body?.name?.trim()
  const email = body?.email?.trim().toLowerCase()
  const password = body?.password
  const companyId = body?.companyId
  const roleIds = Array.isArray(body?.roleIds) ? body.roleIds : []

  if (!name || !email || !password || !companyId) {
    throw createError({ statusCode: 400, statusMessage: 'بيانات غير مكتملة' })
  }

  if (password.length < 8) {
    throw createError({ statusCode: 400, statusMessage: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل' })
  }

  const client = await serverSupabaseClient(event)

  const { data: actor, error: actorErr } = await client
    .from('profiles')
    .select('id, email, company_id, is_active')
    .eq('id', user.id)
    .maybeSingle()

  if (actorErr || !actor?.is_active) {
    throw createError({ statusCode: 403, statusMessage: 'حساب غير مصرح' })
  }

  if (actor.company_id !== companyId) {
    throw createError({
      statusCode: 403,
      statusMessage: 'ممنوع إنشاء مستخدم في شركة أخرى',
    })
  }

  // إضافة مستخدم تتطلب users.update فقط — ميزة الدعوات أُلغيت
  const { data: hasPerm } = await client.rpc('user_has_permission', { perm_code: 'users.update' })
  if (!hasPerm) {
    throw createError({ statusCode: 403, statusMessage: 'ليس لديك صلاحية إضافة مستخدمين' })
  }

  const admin = useSupabaseAdmin()

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name },
  })

  if (createErr || !created.user) {
    return { error: createErr?.message || 'فشل إنشاء حساب Auth' }
  }

  const newUserId = created.user.id

  async function cleanupOrphan(reason: string) {
    await admin.from('user_roles').delete().eq('user_id', newUserId)
    await admin.from('profiles').delete().eq('id', newUserId)
    await admin.auth.admin.deleteUser(newUserId)
    return { error: reason }
  }

  const { error: profileErr } = await admin.from('profiles').upsert({
    id: newUserId,
    email,
    name,
    company_id: companyId,
    is_active: true,
    updated_at: new Date().toISOString(),
  })

  if (profileErr) {
    await admin.auth.admin.deleteUser(newUserId)
    return { error: profileErr.message }
  }

  if (roleIds.length) {
    const rows = roleIds.map(role_id => ({ user_id: newUserId, role_id }))
    const { error: rolesErr } = await admin.from('user_roles').insert(rows)
    if (rolesErr) {
      return await cleanupOrphan(`فشل ربط الأدوار — تم التراجع عن إنشاء المستخدم: ${rolesErr.message}`)
    }
  }

  // audit via service role (write_audit_log needs auth.uid; insert directly)
  await admin.from('audit_log').insert({
    table_name: 'profiles',
    record_id: newUserId,
    action: 'INSERT',
    old_data: null,
    new_data: { event: 'create', email, name, company_id: companyId, role_ids: roleIds },
    changed_by: actor.id,
    changed_by_email: actor.email,
    company_id: companyId,
    changed_at: new Date().toISOString(),
  })

  return { ok: true, userId: newUserId }
})
