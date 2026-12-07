<script setup lang="ts">
definePageMeta({
  layout: 'auth',
})

const user = useSupabaseUser()
const auth = useAuthStore()

watch(user, async (u) => {
  if (u) {
    await auth.fetchSession()
    await navigateTo('/')
  }
}, { immediate: true })
</script>

<template>
  <div class="card text-center">
    <p class="text-dark-green">جاري تأكيد الجلسة...</p>
  </div>
</template>
