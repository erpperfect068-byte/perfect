const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export default defineNuxtPlugin(async () => {
  const user = useSupabaseUser()
  const auth = useAuthStore()

  if (UUID_RE.test(user.value?.id || '') && !auth.loaded) {
    await auth.fetchSession()
  }

  watch(user, async (next, prev) => {
    const nextId = next?.id
    const prevId = prev?.id
    // يعيد المحاولة لما يظهر UUID أو لما الجلسة تتحمّل بعد loaded=false
    if (nextId && UUID_RE.test(nextId) && (nextId !== prevId || !auth.loaded || !auth.profile)) {
      await auth.fetchSession(nextId)
    }
    else if (!next) {
      auth.reset()
      auth.loaded = true
    }
  })
})
