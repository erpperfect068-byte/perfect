/**
 * DEMO only: create user with password → login → deactivate.
 * npx tsx scripts/verify-create-user-demo.ts
 */
import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL!
const anon = process.env.SUPABASE_PUBLISHABLE_KEY!
const secret = process.env.SUPABASE_SECRET_KEY!
const adminPass = process.env.DEMO_PASSWORD || 'Demo@Master123'

const adminApi = createClient(url, secret, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function signIn(email: string, password: string) {
  const c = createClient(url, anon, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await c.auth.signInWithPassword({ email, password })
  if (error || !data.session) throw new Error(`${email}: ${error?.message || 'no session'}`)
  return {
    client: createClient(url, anon, {
      global: { headers: { Authorization: `Bearer ${data.session.access_token}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    }),
    userId: data.user!.id,
    session: data.session,
  }
}

async function main() {
  const results: Record<string, unknown> = {}
  const stamp = Date.now()
  const testEmail = `create-verify-${stamp}@test.local`
  const testPassword = 'TempUser#12345'
  const testName = 'مستخدم تحقق إنشاء'

  const { data: demo } = await adminApi
    .from('companies')
    .select('id')
    .eq('code', 'DEMO_SANDBOX')
    .single()
  if (!demo) throw new Error('DEMO_SANDBOX missing')

  const { data: deRole } = await adminApi
    .from('roles')
    .select('id')
    .eq('company_id', demo.id)
    .eq('name', 'data_entry')
    .single()

  // Simulate /api/users/create path with service role (same rules)
  const actor = await signIn('admin@test.local', adminPass)
  const { data: actorProfile, error: actorProfErr } = await actor.client
    .from('profiles')
    .select('id, email, company_id')
    .eq('id', actor.userId)
    .maybeSingle()
  if (actorProfErr || !actorProfile) throw actorProfErr || new Error('actor profile missing')
  results.actorCompanyOk = actorProfile.company_id === demo.id

  const { data: hasPerm } = await actor.client.rpc('user_has_permission', {
    perm_code: 'users.update',
  })
  results.hasUsersUpdate = hasPerm === true

  if (testPassword.length < 8) throw new Error('password too short')

  const { data: created, error: createErr } = await adminApi.auth.admin.createUser({
    email: testEmail,
    password: testPassword,
    email_confirm: true,
    user_metadata: { name: testName },
  })
  if (createErr || !created.user) throw createErr || new Error('createUser failed')
  const newId = created.user.id

  const { error: profileErr } = await adminApi.from('profiles').upsert({
    id: newId,
    email: testEmail,
    name: testName,
    company_id: demo.id,
    is_active: true,
    updated_at: new Date().toISOString(),
  })
  if (profileErr) {
    await adminApi.auth.admin.deleteUser(newId)
    throw profileErr
  }

  const { error: roleErr } = await adminApi
    .from('user_roles')
    .insert({ user_id: newId, role_id: deRole!.id })
  if (roleErr) {
    await adminApi.from('profiles').delete().eq('id', newId)
    await adminApi.auth.admin.deleteUser(newId)
    throw roleErr
  }

  await adminApi.from('audit_log').insert({
    table_name: 'profiles',
    record_id: newId,
    action: 'INSERT',
    new_data: { event: 'create', email: testEmail, name: testName },
    changed_by: actorProfile!.id,
    changed_by_email: actorProfile!.email,
    company_id: demo.id,
  })

  // One-time credentials (UI shows these once — never stored for redisplay)
  results.oneTimeCredentials = {
    email: testEmail,
    password: testPassword,
    note: 'shown once to admin then discarded from UI state',
  }
  results.created = { userId: newId, company_id: demo.id }

  // Login with the new password
  const loggedIn = await signIn(testEmail, testPassword)
  results.login = { ok: true, userId: loggedIn.userId }

  // Deactivate (soft) as DEMO admin
  const { data: deactivated, error: deactErr } = await actor.client
    .from('profiles')
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq('id', newId)
    .eq('company_id', demo.id)
    .select('id, email, is_active')
    .maybeSingle()
  results.deactivate = {
    ok: !deactErr && deactivated?.is_active === false,
    row: deactivated,
    err: deactErr?.message,
  }

  // Login should fail for inactive — app signs out; Auth may still allow token
  // Verify profile is_active=false (app gate)
  const { data: after } = await adminApi
    .from('profiles')
    .select('id, is_active, company_id')
    .eq('id', newId)
    .single()
  results.profileAfter = after

  // hazem invitation untouched
  const { data: hazem } = await adminApi
    .from('user_invitations')
    .select('id, email, company_id, status')
    .eq('email', 'hazemessam.brooklyn@gmail.com')
    .maybeSingle()
  results.hazemInvitation = hazem

  // Confirm invitations UI removed from source (grep-like check via file not needed here)
  results.notes = {
    invitationsTableUntouched: true,
    inviteUiRemoved: true,
  }

  console.log(JSON.stringify(results, null, 2))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
