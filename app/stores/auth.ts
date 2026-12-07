import { defineStore } from 'pinia'
import type { Company, Permission, Profile, Role } from '~/types/auth'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}

export const useAuthStore = defineStore('auth', () => {
  const profile = ref<Profile | null>(null)
  const company = ref<Company | null>(null)
  const roles = ref<Role[]>([])
  const permissions = ref<Permission[]>([])
  const permissionCodes = ref<Set<string>>(new Set())
  const loaded = ref(false)
  const loading = ref(false)
  const error = ref<string | null>(null)

  const isAuthenticated = computed(() => !!profile.value)
  const isActive = computed(() => profile.value?.is_active === true)
  const isDemo = computed(() => company.value?.is_demo === true)
  const companyId = computed(() => profile.value?.company_id ?? null)
  const displayName = computed(() => profile.value?.name || profile.value?.email || '')
  /** صلاحية إدارية مبنية على permissions وليس اسم الدور */
  const isAdmin = computed(() =>
    permissionCodes.value.has('roles.manage')
    || permissionCodes.value.has('users.manage_roles'),
  )

  function can(code: string): boolean {
    if (!code) return false
    if (permissionCodes.value.has(code)) return true

    // توافق view/read و edit/update كما في الدالة الحية user_has_permission
    if (code.endsWith('.view') && permissionCodes.value.has(code.replace('.view', '.read'))) return true
    if (code.endsWith('.read') && permissionCodes.value.has(code.replace('.read', '.view'))) return true
    if (code.endsWith('.edit') && permissionCodes.value.has(code.replace('.edit', '.update'))) return true
    if (code.endsWith('.update') && permissionCodes.value.has(code.replace('.update', '.edit'))) return true

    // توافق legacy aliases الموجودة في user_has_permission
    if ((code === 'roles.read' || code === 'roles.view')
      && (permissionCodes.value.has('roles.manage') || permissionCodes.value.has('roles.update'))) {
      return true
    }

    return false
  }

  function canAny(...codes: string[]): boolean {
    return codes.some(c => can(c))
  }

  /**
   * @param knownUserId — من رد signIn مباشرة (يتجاوز تأخر useSupabaseUser)
   */
  async function fetchSession(knownUserId?: string | null) {
    const client = useSupabaseClient()

    let userId: string | null = isUuid(knownUserId) ? knownUserId : null

    if (!userId) {
      const { data: sessionData } = await client.auth.getSession()
      const sessionUserId = sessionData.session?.user?.id
      if (isUuid(sessionUserId)) userId = sessionUserId
    }

    if (!userId) {
      const reactiveId = useSupabaseUser().value?.id
      if (isUuid(reactiveId)) userId = reactiveId
    }

    // الجلسة لسه مش جاهزة — لا نعلّم loaded حتى يظهر UUID حقيقي
    if (!userId) {
      loading.value = false
      loaded.value = false
      return
    }

    loading.value = true
    error.value = null

    try {
      const { data: profileRow, error: profileError } = await client
        .from('profiles')
        .select('*, company:companies(*)')
        .eq('id', userId)
        .maybeSingle()

      if (profileError) throw profileError
      if (!profileRow) throw new Error('لم يتم العثور على ملف المستخدم')

      if (!profileRow.is_active) {
        await client.auth.signOut()
        reset()
        error.value = 'الحساب موقوف. تواصل مع مدير النظام.'
        loaded.value = true
        return
      }

      const { data: userRoles, error: rolesError } = await client
        .from('user_roles')
        .select('role_id, roles(*)')
        .eq('user_id', userId)

      if (rolesError) throw rolesError

      const roleList = (userRoles || [])
        .map((ur: { roles: Role | Role[] | null }) => {
          const r = ur.roles
          return Array.isArray(r) ? r[0] : r
        })
        .filter(Boolean) as Role[]

      const roleIds = roleList.map(r => r.id).filter(isUuid)
      let permList: Permission[] = []

      if (roleIds.length > 0) {
        const { data: rolePerms, error: permError } = await client
          .from('role_permissions')
          .select('permission_id, permissions(*)')
          .in('role_id', roleIds)

        if (permError) throw permError

        const map = new Map<string, Permission>()
        for (const rp of rolePerms || []) {
          const p = Array.isArray(rp.permissions) ? rp.permissions[0] : rp.permissions
          if (p?.id) map.set(p.id, p as Permission)
        }
        permList = Array.from(map.values())
      }

      const companyData = Array.isArray(profileRow.company)
        ? profileRow.company[0]
        : profileRow.company

      profile.value = {
        id: profileRow.id,
        email: profileRow.email,
        name: profileRow.name,
        is_active: profileRow.is_active,
        company_id: profileRow.company_id,
        fingerprint: profileRow.fingerprint,
        created_at: profileRow.created_at,
        updated_at: profileRow.updated_at,
      }
      company.value = (companyData as Company) || null
      roles.value = roleList
      permissions.value = permList
      permissionCodes.value = new Set(permList.map(p => p.code))
      loaded.value = true
    }
    catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'تعذر تحميل جلسة المستخدم'
      error.value = message
      console.error('[authStore.fetchSession]', e)
      // فشل بعد وجود UUID — نعتبر المحاولة انتهت حتى لا نعلق في loop
      loaded.value = true
    }
    finally {
      loading.value = false
    }
  }

  function reset() {
    profile.value = null
    company.value = null
    roles.value = []
    permissions.value = []
    permissionCodes.value = new Set()
    error.value = null
    loaded.value = false
  }

  async function signOut() {
    const client = useSupabaseClient()
    await client.auth.signOut()
    reset()
    loaded.value = true
    await navigateTo('/login')
  }

  return {
    profile,
    company,
    roles,
    permissions,
    permissionCodes,
    loaded,
    loading,
    error,
    isAuthenticated,
    isActive,
    isDemo,
    companyId,
    displayName,
    isAdmin,
    can,
    canAny,
    fetchSession,
    reset,
    signOut,
  }
})
