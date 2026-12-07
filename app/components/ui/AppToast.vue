<script setup lang="ts">
const { toasts, dismiss } = useToast()

const kindClass: Record<string, string> = {
  success: 'border-primary-500 bg-primary-50 text-primary-800',
  error: 'border-danger bg-danger-bg text-danger',
  info: 'border-border bg-surface text-dark-green',
}
</script>

<template>
  <div class="pointer-events-none fixed bottom-4 left-4 z-[60] flex w-full max-w-sm flex-col gap-2">
    <div
      v-for="t in toasts"
      :key="t.id"
      class="pointer-events-auto rounded-md border px-3 py-2 text-sm shadow-sm"
      :class="kindClass[t.kind]"
      role="status"
    >
      <div class="flex items-start justify-between gap-3">
        <p>{{ t.message }}</p>
        <button type="button" class="opacity-70 hover:opacity-100" @click="dismiss(t.id)">✕</button>
      </div>
    </div>
  </div>
</template>
