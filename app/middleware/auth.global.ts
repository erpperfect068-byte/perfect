const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export default defineNuxtRouteMiddleware(async (to) => {
  const publicPaths = ['/login', '/confirm', '/reset-password']
  if (publicPaths.includes(to.path)) return

  const reactiveUser = useSupabaseUser()
  let userId = reactiveUser.value?.id

  // useSupabaseUser قد يتأخر بعد اللوجين — نعتمد getSession كمصدر موثوق
  if (!userId || !UUID_RE.test(userId)) {
    const client = useSupabaseClient()
    const { data } = await client.auth.getSession()
    userId = data.session?.user?.id
  }

  if (!userId || !UUID_RE.test(userId)) {
    return navigateTo('/login')
  }

  const auth = useAuthStore()
  if (!auth.loaded || !auth.profile) {
    await auth.fetchSession(userId)
  }

  if (auth.error && !auth.profile) {
    return navigateTo('/login')
  }

  if (auth.profile && !auth.profile.is_active) {
    return navigateTo('/login')
  }
})
