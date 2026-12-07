export function usePermissions() {
  const auth = useAuthStore()

  function can(code: string) {
    return auth.can(code)
  }

  function canAny(...codes: string[]) {
    return auth.canAny(...codes)
  }

  function assertCan(code: string) {
    if (!auth.can(code)) {
      throw createError({
        statusCode: 403,
        statusMessage: 'ليس لديك صلاحية لتنفيذ هذا الإجراء',
      })
    }
  }

  return { can, canAny, assertCan }
}
