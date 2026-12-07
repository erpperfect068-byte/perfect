<script setup lang="ts">
const props = defineProps<{
  permission?: string
  any?: string[]
  all?: string[]
}>()

const auth = useAuthStore()

const allowed = computed(() => {
  if (props.permission) return auth.can(props.permission)
  if (props.any?.length) return auth.canAny(...props.any)
  if (props.all?.length) return props.all.every(code => auth.can(code))
  return true
})
</script>

<template>
  <slot v-if="allowed" />
</template>
