/**
 * تحقق DEMO فقط للمهام 3→11 — لا يمس CLIENT_LIVE.
 * التشغيل: npx tsx scripts/verify-users-module.ts
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL
const anon = process.env.SUPABASE_PUBLISHABLE_KEY
const secret = process.env.SUPABASE_SECRET_KEY
const password = process.env.DEMO_PASSWORD || 'Demo@Master123'

if (!url || !anon || !secret) {
  console.error('يجب ضبط SUPABASE_URL و SUPABASE_PUBLISHABLE_KEY و SUPABASE_SECRET_KEY')
  process.exit(1)
}

const admin = createClient(url, secret, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function signIn(email: string): Promise<SupabaseClient> {
  const base = createClient(url!, anon!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await base.auth.signInWithPassword({ email, password })
  if (error || !data.session) throw new Error(`${email}: ${error?.message || 'no session'}`)
  return createClient(url!, anon!, {
    global: { headers: { Authorization: `Bearer ${data.session.access_token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

async function main() {
  const results: Record<string, unknown> = {}

  const demoAdmin = await signIn('admin@test.local')
  const { data: me, error: meErr } = await demoAdmin
    .from('profiles')
    .select('id, company_id, email')
    .eq('email', 'admin@test.local')
    .single()
  if (meErr || !me) throw meErr || new Error('no profile')
  results.demoAdmin = me

  // 3) create + delete role
  const { data: createdRole, error: createErr } = await demoAdmin
    .from('roles')
    .insert({
      name: 'tmp_verify_role',
      description: 'دور تحقق مؤقت',
      is_system: false,
      company_id: me.company_id,
    })
    .select('*')
    .single()
  results.createRole = { ok: !createErr, id: createdRole?.id, err: createErr?.message }

  if (createdRole) {
    await demoAdmin.rpc('write_audit_log', {
      p_table_name: 'roles',
      p_record_id: createdRole.id,
      p_action: 'create',
      p_old_data: null,
      p_new_data: { name: createdRole.name },
      p_company_id: me.company_id,
    })
    const { error: delErr } = await demoAdmin.from('roles').delete().eq('id', createdRole.id)
    results.deleteRole = { ok: !delErr, err: delErr?.message }
    if (!delErr) {
      await demoAdmin.rpc('write_audit_log', {
        p_table_name: 'roles',
        p_record_id: createdRole.id,
        p_action: 'delete',
        p_old_data: { name: createdRole.name },
        p_new_data: null,
        p_company_id: me.company_id,
      })
    }
  }

  // reserve admin name
  const { error: adminNameErr } = await demoAdmin.from('roles').insert({
    name: 'admin',
    description: 'should fail',
    is_system: false,
    company_id: me.company_id,
  })
  results.adminNameReserved = { blocked: !!adminNameErr, err: adminNameErr?.message }

  // 4) data_entry permissions
  const dataEntry = await signIn('dataentry@test.local')
  const { data: deUser } = await dataEntry.auth.getUser()
  const deId = deUser.user!.id
  const { data: deRoleRows } = await dataEntry
    .from('user_roles')
    .select('role_id, roles(name)')
    .eq('user_id', deId)
  const roleIds = (deRoleRows || []).map(r => r.role_id)
  const { data: dePerms } = await dataEntry
    .from('role_permissions')
    .select('permissions(code)')
    .in('role_id', roleIds)
  const codes = new Set(
    (dePerms || [])
      .map((p: { permissions: { code: string } | { code: string }[] | null }) => {
        const x = p.permissions
        return Array.isArray(x) ? x[0]?.code : x?.code
      })
      .filter(Boolean) as string[],
  )
  results.dataEntry = {
    roles: deRoleRows?.map(r => (Array.isArray(r.roles) ? r.roles[0] : r.roles)),
    hasUsersView: codes.has('users.view'),
    hasRolesManage: codes.has('roles.manage'),
    hasUsersDelete: codes.has('users.delete'),
    count: codes.size,
    sampleCodes: Array.from(codes).slice(0, 12),
  }

  // 5) atomic replace
  const { data: deRole } = await demoAdmin.from('roles').select('id').eq('name', 'data_entry').single()
  const { data: before } = await demoAdmin
    .from('role_permissions')
    .select('permission_id')
    .eq('role_id', deRole!.id)
  const beforeIds = (before || []).map(r => r.permission_id)
  const { data: rpcRes, error: rpcErr } = await demoAdmin.rpc('replace_role_permissions', {
    p_role_id: deRole!.id,
    p_permission_ids: beforeIds,
    p_description: 'إدخال بيانات',
  })
  results.atomicReplace = {
    ok: !rpcErr,
    res: rpcRes,
    err: rpcErr?.message,
    restoredCount: beforeIds.length,
  }

  // replace_user_roles noop for dataentry
  const { data: urRes, error: urErr } = await demoAdmin.rpc('replace_user_roles', {
    p_user_id: deId,
    p_role_ids: roleIds,
  })
  results.replaceUserRoles = { ok: !urErr, res: urRes, err: urErr?.message }

  // 6) orphan cleanup proof via intentional bad role id
  const fakeRole = '00000000-0000-4000-8000-000000000099'
  const { data: created, error: cErr } = await admin.auth.admin.createUser({
    email: `orphan-verify-${Date.now()}@test.local`,
    password: 'TempOrphan123!',
    email_confirm: true,
  })
  if (cErr || !created.user) throw cErr || new Error('createUser failed')
  const orphanId = created.user.id
  await admin.from('profiles').upsert({
    id: orphanId,
    email: created.user.email!,
    name: 'orphan verify',
    company_id: me.company_id,
    is_active: true,
  })
  const { error: badRoleErr } = await admin.from('user_roles').insert({
    user_id: orphanId,
    role_id: fakeRole,
  })
  // cleanup like create.post.ts
  await admin.from('user_roles').delete().eq('user_id', orphanId)
  await admin.from('profiles').delete().eq('id', orphanId)
  await admin.auth.admin.deleteUser(orphanId)
  const { data: stillProfile } = await admin.from('profiles').select('id').eq('id', orphanId).maybeSingle()
  const { data: stillAuth } = await admin.auth.admin.getUserById(orphanId)
  results.orphanCleanup = {
    roleInsertFailed: !!badRoleErr,
    roleInsertErr: badRoleErr?.message,
    profileGone: !stillProfile,
    authGone: !stillAuth?.user,
  }

  // 9) invite flow
  const { data: inv, error: invErr } = await demoAdmin
    .from('user_invitations')
    .insert({
      email: 'invite-verify-tmp@example.com',
      role_id: deRole!.id,
      role_name: 'data_entry',
      invited_by: me.id,
      invited_by_email: me.email,
      status: 'pending',
      expires_at: new Date(Date.now() + 3 * 864e5).toISOString(),
      company_id: me.company_id,
      notes: 'tmp verify',
    })
    .select('*')
    .single()
  results.invite = { ok: !invErr, id: inv?.id, err: invErr?.message }
  if (inv) {
    await demoAdmin.rpc('write_audit_log', {
      p_table_name: 'user_invitations',
      p_record_id: inv.id,
      p_action: 'invite',
      p_old_data: null,
      p_new_data: { email: inv.email },
      p_company_id: me.company_id,
    })
    const { data: resent } = await demoAdmin
      .from('user_invitations')
      .update({ expires_at: new Date(Date.now() + 7 * 864e5).toISOString(), status: 'pending' })
      .eq('id', inv.id)
      .select('*')
      .single()
    await demoAdmin.rpc('write_audit_log', {
      p_table_name: 'user_invitations',
      p_record_id: inv.id,
      p_action: 'resend',
      p_old_data: { expires_at: inv.expires_at },
      p_new_data: { expires_at: resent?.expires_at },
      p_company_id: me.company_id,
    })
    const { data: cancelled } = await demoAdmin
      .from('user_invitations')
      .update({ status: 'cancelled' })
      .eq('id', inv.id)
      .select('*')
      .single()
    await demoAdmin.rpc('write_audit_log', {
      p_table_name: 'user_invitations',
      p_record_id: inv.id,
      p_action: 'cancel',
      p_old_data: { status: 'pending' },
      p_new_data: { status: cancelled?.status },
      p_company_id: me.company_id,
    })
    results.inviteFlow = { resent: !!resent, cancelled: cancelled?.status }
  }

  // 10) audits
  const { data: audits } = await admin
    .from('audit_log')
    .select('table_name, action, changed_by_email, changed_at')
    .eq('company_id', me.company_id)
    .order('changed_at', { ascending: false })
    .limit(20)
  results.audits = audits

  // 11) reset link
  const { error: resetErr } = await demoAdmin.auth.resetPasswordForEmail('dataentry@test.local', {
    redirectTo: 'http://localhost:3000/reset-password',
  })
  results.resetLink = { ok: !resetErr, err: resetErr?.message }

  // seed counts
  const { count: clients } = await admin
    .from('clients')
    .select('*', { count: 'exact', head: true })
    .eq('company_id', me.company_id)
  results.seed = { demoClients: clients }

  // hazem invitation untouched
  const { data: hazem } = await admin
    .from('user_invitations')
    .select('id, email, company_id, status')
    .eq('email', 'hazemessam.brooklyn@gmail.com')
    .maybeSingle()
  results.hazemInvitation = hazem

  console.log(JSON.stringify(results, null, 2))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
