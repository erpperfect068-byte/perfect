<script setup lang="ts">
defineProps<{
  modelValue?: string | number | null
  label?: string
  type?: string
  placeholder?: string
  required?: boolean
  disabled?: boolean
  id?: string
  minlength?: number | string
  autocomplete?: string
}>()

defineEmits<{
  'update:modelValue': [value: string]
}>()
</script>

<template>
  <div>
    <label v-if="label" class="label" :for="id">{{ label }}</label>
    <input
      :id="id"
      class="input"
      :type="type || 'text'"
      :value="modelValue ?? ''"
      :placeholder="placeholder"
      :required="required"
      :disabled="disabled"
      :minlength="minlength"
      :autocomplete="autocomplete"
      @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    >
  </div>
</template>
