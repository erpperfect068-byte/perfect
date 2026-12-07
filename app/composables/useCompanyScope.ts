/**
 * يضمن أن كل استعلام يُصفّى بـ company_id للمستخدم الحالي.
 * الكود واحد — الداتا مفصولة بين CLIENT_LIVE و DEMO_SANDBOX.
 */
export function useCompanyScope() {
  const auth = useAuthStore()

  const companyId = computed(() => {
    const id = auth.companyId
    if (!id) {
      throw createError({
        statusCode: 403,
        statusMessage: 'لا يمكن تحديد شركة المستخدم الحالية',
      })
    }
    return id
  })

  function requireCompanyId(): string {
    return companyId.value
  }

  function scopedEq<T extends { eq: (column: string, value: string) => T }>(query: T): T {
    return query.eq('company_id', requireCompanyId())
  }

  return {
    companyId,
    requireCompanyId,
    scopedEq,
    isDemo: computed(() => auth.isDemo),
    company: computed(() => auth.company),
  }
}
