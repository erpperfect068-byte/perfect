<script setup lang="ts">
defineProps<{
  title: string
  subtitle?: string
}>()

const auth = useAuthStore()
</script>

<template>
  <header class="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-6 py-4">
    <div>
      <h1 class="text-xl font-semibold text-dark-green">{{ title }}</h1>
      <p v-if="subtitle" class="mt-0.5 text-sm text-muted">{{ subtitle }}</p>
    </div>
    <div class="flex items-center gap-3">
      <EnvironmentBadge />
      <div class="hidden text-left sm:block">
        <p class="text-sm font-medium text-dark-green">{{ auth.displayName }}</p>
        <p class="text-xs text-muted">
          {{ auth.roles.map(r => r.description || r.name).join(' · ') || 'بدون دور' }}
        </p>
      </div>
    </div>
  </header>
</template>
