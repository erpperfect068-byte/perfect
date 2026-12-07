<script setup lang="ts">
const auth = useAuthStore()

const label = computed(() => (auth.isDemo ? 'بيئة تجريبية' : 'بيئة حية'))
const badgeClass = computed(() => (auth.isDemo ? 'badge-demo' : 'badge-live'))
const companyName = computed(() => auth.company?.name || '')
</script>

<template>
  <div
    v-if="auth.company"
    class="inline-flex items-center gap-2"
    :title="companyName"
  >
    <span :class="badgeClass">{{ label }}</span>
    <span class="hidden text-xs text-muted sm:inline">{{ companyName }}</span>
  </div>
</template>
