<script setup lang="ts">
const props = withDefaults(defineProps<{
  modelValue: boolean
  title?: string
  size?: 'sm' | 'md' | 'lg'
}>(), {
  size: 'md',
})

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const widthClass: Record<string, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
}

function close() {
  emit('update:modelValue', false)
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') close()
}

watch(() => props.modelValue, (open) => {
  if (!import.meta.client) return
  if (open) window.addEventListener('keydown', onKey)
  else window.removeEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  if (import.meta.client) window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="modelValue"
      class="fixed inset-0 z-50 flex items-center justify-center bg-near-black/40 p-4"
      role="dialog"
      aria-modal="true"
      @click.self="close"
    >
      <div class="card w-full" :class="widthClass[size]">
        <div v-if="title || $slots.header" class="mb-4 flex items-start justify-between gap-3">
          <slot name="header">
            <h3 class="text-lg font-semibold text-dark-green">{{ title }}</h3>
          </slot>
          <button type="button" class="btn-ghost px-2 py-1 text-sm" aria-label="إغلاق" @click="close">
            ✕
          </button>
        </div>
        <slot />
        <div v-if="$slots.footer" class="mt-4 flex justify-end gap-2">
          <slot name="footer" />
        </div>
      </div>
    </div>
  </Teleport>
</template>
