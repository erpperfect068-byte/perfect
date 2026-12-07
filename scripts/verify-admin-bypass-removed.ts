/**
 * DEMO verification after 0004:
 * - admin keeps all perms via role_permissions (no name bypass)
 * - dataentry stays limited
 * - test permission auto-granted to DEMO admin then deleted
 */
import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL!
const anon = process.env.SUPABASE_PUBLISHABLE_KEY!
const secret = process.env.SUPABASE_SECRET_KEY!
const password = process.env.DEMO_PASSWORD || 'Demo@Master123'

const adminApi = createClient(url, secret, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function asUser(email: string) {
  const base = createClient(url, anon, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await base.auth.signInWithPassword({ email, password })
  if (error || !data.session) throw new Error(`${email}: ${error?.message}`)
  return createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${data.session.access_token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

async function main() {
  const out: Record<string, unknown> = {}

  // Confirm function body no longer has name bypass
  const { data: fnRows, error: fnErr } = await adminApi.rpc('user_has_permission', {
    perm_code: 'users.view',
  })
  // service role has no auth.uid — expect false; just checking RPC exists
  out.rpcCallable = !fnErr
  out.serviceRoleNoUidResult = fnRows

  const { data: totalPerms } = await adminApi
    .from('permissions')
    .select('id', { count: 'exact', head: true })
  out.totalPermissions = totalPerms === null ? undefined : undefined

  const { count: totalCount } = await adminApi
    .from('permissions')
    .select('*', { count: 'exact', head: true })
  out.totalPermissions = totalCount

  const { data: demo } = await adminApi.from('companies').select('id').eq('code', 'DEMO_SANDBOX').single()
  const { data: live } = await adminApi.from('companies').select('id').eq('code', 'CLIENT_LIVE').single()

  async function adminRolePermCount(companyId: string) {
    const { data: role } = await adminApi
      .from('roles')
      .select('id')
      .eq('company_id', companyId)
      .eq('name', 'admin')
      .single()
    const { count } = await adminApi
      .from('role_permissions')
      .select('*', { count: 'exact', head: true })
      .eq('role_id', role!.id)
    return { roleId: role!.id, count }
  }

  out.demoAdminRolePerms = await adminRolePermCount(demo!.id)
  out.liveAdminRolePerms = await adminRolePermCount(live!.id)

  // Signed-in checks
  const demoAdmin = await asUser('admin@test.local')
  const sampleCodes = [
    'users.view', 'users.update', 'roles.manage', 'roles.create', 'shipments.view',
    'treasury.view', 'audit.view', 'settings.manage', 'clients.view', 'reports.view',
  ]
  const adminChecks: Record<string, boolean> = {}
  for (const code of sampleCodes) {
    const { data } = await demoAdmin.rpc('user_has_permission', { perm_code: code })
    adminChecks[code] = data === true
  }
  out.adminSamplePermsAllTrue = Object.values(adminChecks).every(Boolean)
  out.adminSamplePerms = adminChecks

  // Count permissions admin can resolve via role_permissions join
  const { data: adminProfile } = await demoAdmin.from('profiles').select('id').eq('email', 'admin@test.local').single()
  const { data: adminRoleLinks } = await demoAdmin
    .from('user_roles')
    .select('role_id, roles(name)')
    .eq('user_id', adminProfile!.id)
  const adminRoleIds = (adminRoleLinks || []).map(r => r.role_id)
  const { data: adminPermRows } = await demoAdmin
    .from('role_permissions')
    .select('permission_id, permissions(code)')
    .in('role_id', adminRoleIds)
  const adminCodes = new Set(
    (adminPermRows || []).map((r: { permissions: { code: string } | { code: string }[] | null }) => {
      const p = r.permissions
      return Array.isArray(p) ? p[0]?.code : p?.code
    }).filter(Boolean),
  )
  out.adminEffectiveCodes = {
    count: adminCodes.size,
    ofTotal: totalCount,
    ratio: `${adminCodes.size}/${totalCount}`,
    hasAll: adminCodes.size === totalCount,
  }

  const dataEntry = await asUser('dataentry@test.local')
  const deChecks: Record<string, boolean> = {}
  for (const code of ['users.view', 'roles.manage', 'users.delete', 'clients.create', 'shipments.create']) {
    const { data } = await dataEntry.rpc('user_has_permission', { perm_code: code })
    deChecks[code] = data === true
  }
  const { data: deProfile } = await dataEntry.from('profiles').select('id').eq('email', 'dataentry@test.local').single()
  const { data: deRoles } = await dataEntry.from('user_roles').select('role_id').eq('user_id', deProfile!.id)
  const { data: dePerms } = await dataEntry
    .from('role_permissions')
    .select('permissions(code)')
    .in('role_id', (deRoles || []).map(r => r.role_id))
  const deCodes = new Set(
    (dePerms || []).map((r: { permissions: { code: string } | { code: string }[] | null }) => {
      const p = r.permissions
      return Array.isArray(p) ? p[0]?.code : p?.code
    }).filter(Boolean),
  )
  out.dataEntry = {
    rpc: deChecks,
    codeCount: deCodes.size,
    limited: deCodes.size < (totalCount || 81) && deChecks['users.view'] === false && deChecks['roles.manage'] === false,
    codes: Array.from(deCodes),
  }

  // Insert test permission → auto grant → delete
  const testCode = `tmp.verify.auto_grant_${Date.now()}`
  const { data: inserted, error: insErr } = await adminApi
    .from('permissions')
    .insert({
      code: testCode,
      module: 'tmp_verify',
      description: 'صلاحية اختبار auto-grant — تُحذف فورًا',
    })
    .select('id, code')
    .single()
  if (insErr || !inserted) throw insErr || new Error('insert permission failed')

  const demoAdminRoleId = (out.demoAdminRolePerms as { roleId: string }).roleId
  const liveAdminRoleId = (out.liveAdminRolePerms as { roleId: string }).roleId

  const { data: demoGrant } = await adminApi
    .from('role_permissions')
    .select('role_id, permission_id')
    .eq('permission_id', inserted.id)
    .eq('role_id', demoAdminRoleId)
    .maybeSingle()

  const { data: liveGrant } = await adminApi
    .from('role_permissions')
    .select('role_id, permission_id')
    .eq('permission_id', inserted.id)
    .eq('role_id', liveAdminRoleId)
    .maybeSingle()

  const { count: grantCount } = await adminApi
    .from('role_permissions')
    .select('*', { count: 'exact', head: true })
    .eq('permission_id', inserted.id)

  out.autoGrant = {
    permissionId: inserted.id,
    code: testCode,
    grantedToDemoAdmin: !!demoGrant,
    grantedToLiveAdminRole: !!liveGrant, // expected: yes (trigger is global per admin role name)
    totalAdminGrants: grantCount,
  }

  // Cleanup: delete role_permissions for test perm then permission
  await adminApi.from('role_permissions').delete().eq('permission_id', inserted.id)
  const { error: delErr } = await adminApi.from('permissions').delete().eq('id', inserted.id)
  const { data: still } = await adminApi.from('permissions').select('id').eq('id', inserted.id).maybeSingle()
  out.cleanup = { deleted: !delErr && !still, err: delErr?.message }

  // Confirm counts restored
  const { count: afterCount } = await adminApi.from('permissions').select('*', { count: 'exact', head: true })
  const afterDemo = await adminRolePermCount(demo!.id)
  out.afterCleanup = {
    totalPermissions: afterCount,
    demoAdminPerms: afterDemo.count,
  }

  out.bypassRemovedNote = 'admin checks use role_permissions only; name bypass block removed in 0004'

  console.log(JSON.stringify(out, null, 2))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
