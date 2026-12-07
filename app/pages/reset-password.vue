<script setup lang="ts">
definePageMeta({
  layout: 'auth',
})

const client = useSupabaseClient()

const password = ref('')
const passwordConfirm = ref('')
const loading = ref(false)
const ready = ref(false)
const formError = ref<string | null>(null)
const formSuccess = ref<string | null>(null)

onMounted(async () => {
  // بعد فتح رابط الاستعادة، Supabase يضع جلسة مؤقتة عبر الـ URL hash/query
  const { data } = await client.auth.getSession()
  ready.value = !!data.session
  if (!data.session) {
    formError.value = 'رابط إعادة التعيين غير صالح أو منتهٍ. اطلب رابطًا جديدًا من صفحة الدخول.'
  }
})

async function onSubmit() {
  formError.value = null
  formSuccess.value = null

  if (password.value.length < 8) {
    formError.value = 'كلمة المرور يجب أن تكون 8 أحرف على الأقل'
    return
  }
  if (password.value !== passwordConfirm.value) {
    formError.value = 'كلمتا المرور غير متطابقتين'
    return
  }

  loading.value = true
  try {
    const { error } = await client.auth.updateUser({ password: password.value })
    if (error) throw error
    formSuccess.value = 'تم تحديث كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.'
    await client.auth.signOut()
    setTimeout(() => navigateTo('/login'), 1500)
  }
  catch (e: unknown) {
    formError.value = e instanceof Error ? e.message : 'فشل تحديث كلمة المرور'
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="card shadow-md">
    <div class="mb-6 text-center">
      <img src="/logo.svg" alt="Perfect" class="mx-auto h-12 w-auto">
      <h1 class="mt-4 text-2xl font-bold text-dark-green">تعيين كلمة مرور جديدة</h1>
      <p class="mt-1 text-sm text-muted">أدخل كلمة المرور الجديدة لحسابك</p>
    </div>

    <form class="space-y-4" @submit.prevent="onSubmit">
      <UiAppInput
        id="new-password"
        v-model="password"
        label="كلمة المرور الجديدة"
        type="password"
        required
        :disabled="!ready"
      />
      <UiAppInput
        id="confirm-password"
        v-model="passwordConfirm"
        label="تأكيد كلمة المرور"
        type="password"
        required
        :disabled="!ready"
      />

      <p v-if="formError" class="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">
        {{ formError }}
      </p>
      <p v-if="formSuccess" class="rounded-md bg-primary-50 px-3 py-2 text-sm text-primary-800">
        {{ formSuccess }}
      </p>

      <UiAppButton type="submit" class="w-full" :loading="loading" :disabled="!ready">
        حفظ كلمة المرور
      </UiAppButton>

      <NuxtLink to="/login" class="block w-full text-center text-sm text-olive hover:underline">
        العودة لتسجيل الدخول
      </NuxtLink>
    </form>
  </div>
</template>
