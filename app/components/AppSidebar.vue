<script setup lang="ts">
const auth = useAuthStore()
const route = useRoute()

const links = computed(() => {
  const items = [
    {
      to: '/',
      label: 'لوحة التحكم',
      icon: '⌂',
      allow: () => true,
    },
    {
      to: '/users',
      label: 'المستخدمون',
      icon: '👤',
      allow: () => auth.can('users.view'),
    },
    {
      to: '/roles',
      label: 'الأدوار والصلاحيات',
      icon: '🔑',
      allow: () => auth.canAny('roles.manage', 'roles.update', 'users.view'),
    },
  ]
  return items.filter(item => item.allow())
})

function isActive(path: string) {
  if (path === '/') return route.path === '/'
  return route.path === path || route.path.startsWith(`${path}/`)
}
</script>

<template>
  <aside class="flex h-full w-[var(--sidebar-width)] flex-col bg-near-black text-white">
    <div class="border-b border-white/10 px-5 py-5">
      <div class="flex items-center gap-3">
        <div class="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-500 text-sm font-bold text-near-black">
          P
        </div>
        <div>
          <p class="text-base font-semibold leading-tight">ERP Perfect</p>
          <p class="text-xs text-white/60">تخليص جمركي</p>
        </div>
      </div>
      <div class="mt-4">
        <EnvironmentBadge />
      </div>
    </div>

    <nav class="flex-1 space-y-1 overflow-y-auto px-3 py-4">
      <NuxtLink
        v-for="link in links"
        :key="link.to"
        :to="link.to"
        class="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition"
        :class="isActive(link.to)
          ? 'bg-primary-500/20 text-primary-400'
          : 'text-white/80 hover:bg-white/5 hover:text-white'"
      >
        <span class="w-5 text-center opacity-80">{{ link.icon }}</span>
        <span>{{ link.label }}</span>
      </NuxtLink>
    </nav>

    <div class="border-t border-white/10 px-4 py-4">
      <p class="truncate text-sm font-medium">{{ auth.displayName }}</p>
      <p class="truncate text-xs text-white/50">{{ auth.profile?.email }}</p>
      <button
        type="button"
        class="mt-3 w-full rounded-md border border-white/20 px-3 py-2 text-sm text-white/90 hover:bg-white/5"
        @click="auth.signOut()"
      >
        تسجيل الخروج
      </button>
    </div>
  </aside>
</template>
