export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.vueApp.directive('can', {
    mounted(el, binding) {
      const auth = useAuthStore()
      const value = binding.value
      const allowed = Array.isArray(value)
        ? auth.canAny(...value)
        : auth.can(String(value || ''))

      if (!allowed) {
        el.style.display = 'none'
        el.setAttribute('aria-hidden', 'true')
      }
    },
    updated(el, binding) {
      const auth = useAuthStore()
      const value = binding.value
      const allowed = Array.isArray(value)
        ? auth.canAny(...value)
        : auth.can(String(value || ''))

      el.style.display = allowed ? '' : 'none'
      if (allowed) el.removeAttribute('aria-hidden')
      else el.setAttribute('aria-hidden', 'true')
    },
  })
})
