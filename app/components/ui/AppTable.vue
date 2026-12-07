<script setup lang="ts">
withDefaults(defineProps<{
  loading?: boolean
  empty?: boolean
  emptyText?: string
  colSpan?: number
}>(), {
  emptyText: 'لا توجد بيانات',
  colSpan: 1,
})
</script>

<template>
  <div class="overflow-x-auto rounded-lg border border-border bg-surface">
    <table class="table-dense">
      <thead>
        <slot name="head" />
      </thead>
      <tbody>
        <tr v-if="loading">
          <td :colspan="colSpan" class="py-8 text-center text-muted">جاري التحميل...</td>
        </tr>
        <tr v-else-if="empty">
          <td :colspan="colSpan" class="py-8 text-center text-muted">{{ emptyText }}</td>
        </tr>
        <slot v-else />
      </tbody>
    </table>
  </div>
</template>
