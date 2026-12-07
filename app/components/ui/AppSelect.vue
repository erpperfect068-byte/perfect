<script setup lang="ts">
export interface AppSelectOption {
  value: string
  label: string
  disabled?: boolean
}

withDefaults(defineProps<{
  modelValue?: string | number | null
  label?: string
  id?: string
  required?: boolean
  disabled?: boolean
  placeholder?: string
  options?: AppSelectOption[]
}>(), {
  options: () => [],
})

defineEmits<{
  'update:modelValue': [value: string]
}>()
</script>

<template>
  <div>
    <label v-if="label" class="label" :for="id">{{ label }}</label>
    <select
      :id="id"
      class="input"
      :value="modelValue ?? ''"
      :required="required"
      :disabled="disabled"
      @change="$emit('update:modelValue', ($event.target as HTMLSelectElement).value)"
    >
      <option v-if="placeholder !== undefined" value="" disabled>
        {{ placeholder }}
      </option>
      <slot>
        <option
          v-for="opt in options"
          :key="opt.value"
          :value="opt.value"
          :disabled="opt.disabled"
        >
          {{ opt.label }}
        </option>
      </slot>
    </select>
  </div>
</template>
