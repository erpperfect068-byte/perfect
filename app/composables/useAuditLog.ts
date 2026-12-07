export function useAuditLog() {
  const client = useSupabaseClient()
  const auth = useAuthStore()

  async function write(
    tableName: string,
    recordId: string,
    action: string,
    oldData?: Record<string, unknown> | null,
    newData?: Record<string, unknown> | null,
    companyId?: string | null,
  ) {
    const { error } = await client.rpc('write_audit_log', {
      p_table_name: tableName,
      p_record_id: recordId,
      p_action: action,
      p_old_data: oldData ?? null,
      p_new_data: newData ?? null,
      p_company_id: companyId ?? auth.companyId,
    })
    if (error) console.warn('[audit]', error.message)
  }

  return { write }
}
