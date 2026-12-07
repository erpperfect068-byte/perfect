<script setup lang="ts">
definePageMeta({
  layout: 'auth',
})

const client = useSupabaseClient()
const user = useSupabaseUser()
const auth = useAuthStore()
const route = useRoute()

const mode = ref<'login' | 'forgot'>('login')
const email = ref('')
const password = ref('')
const loading = ref(false)
const formError = ref<string | null>(null)
const formSuccess = ref<string | null>(null)

watchEffect(async () => {
  if (auth.profile?.is_active) {
    await navigateTo('/')
    return
  }
  if (user.value?.id && !auth.loaded) {
    await auth.fetchSession(user.value.id)
    if (auth.profile?.is_active) await navigateTo('/')
  }
})

async function onSubmit() {
  formError.value = null
  formSuccess.value = null
  loading.value = true
  try {
    const { data, error } = await client.auth.signInWithPassword({
      email: email.value.trim(),
      password: password.value,
    })
    if (error) throw error
    await auth.fetchSession(data.user?.id)
    if (auth.error) throw new Error(auth.error)
    if (!auth.profile?.is_active) throw new Error('تعذر تحميل ملف المستخدم')
    await navigateTo('/')
  }
  catch (e: unknown) {
    formError.value = e instanceof Error ? e.message : 'فشل تسجيل الدخول'
  }
  finally {
    loading.value = false
  }
}

async function onForgotPassword() {
  formError.value = null
  formSuccess.value = null
  loading.value = true
  try {
    const redirectTo = `${window.location.origin}/reset-password`
    const { error } = await client.auth.resetPasswordForEmail(email.value.trim(), {
      redirectTo,
    })
    if (error) throw error
    formSuccess.value = 'إن وُجد الحساب، ستصلك رسالة لإعادة تعيين كلمة المرور. تحقق من بريدك.'
  }
  catch (e: unknown) {
    formError.value = e instanceof Error ? e.message : 'فشل إرسال رابط الاستعادة'
  }
  finally {
    loading.value = false
  }
}

if (route.query.mode === 'forgot') mode.value = 'forgot'
</script>

<template>
  <div class="card shadow-md">
    <div class="mb-6 text-center">
      <img src="/logo.svg" alt="Perfect" class="mx-auto h-12 w-auto">
      <h1 class="mt-4 text-2xl font-bold text-dark-green">ERP Perfect</h1>
      <p class="mt-1 text-sm text-muted">
        {{ mode === 'login' ? 'تسجيل الدخول إلى نظام التخليص الجمركي' : 'استعادة كلمة المرور' }}
      </p>
    </div>

    <form v-if="mode === 'login'" class="space-y-4" @submit.prevent="onSubmit">
      <UiAppInput
        id="email"
        v-model="email"
        label="البريد الإلكتروني"
        type="email"
        placeholder="name@company.com"
        required
      />
      <UiAppInput
        id="password"
        v-model="password"
        label="كلمة المرور"
        type="password"
        placeholder="••••••••"
        required
      />

      <p v-if="formError" class="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">
        {{ formError }}
      </p>

      <UiAppButton type="submit" class="w-full" :loading="loading">
        دخول
      </UiAppButton>

      <button
        type="button"
        class="w-full text-center text-sm text-olive hover:underline"
        @click="mode = 'forgot'; formError = null; formSuccess = null"
      >
        نسيت كلمة المرور؟
      </button>
    </form>

    <form v-else class="space-y-4" @submit.prevent="onForgotPassword">
      <UiAppInput
        id="forgot-email"
        v-model="email"
        label="البريد الإلكتروني"
        type="email"
        placeholder="name@company.com"
        required
      />

      <p v-if="formError" class="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">
        {{ formError }}
      </p>
      <p v-if="formSuccess" class="rounded-md bg-primary-50 px-3 py-2 text-sm text-primary-800">
        {{ formSuccess }}
      </p>

      <UiAppButton type="submit" class="w-full" :loading="loading">
        إرسال رابط الاستعادة
      </UiAppButton>

      <button
        type="button"
        class="w-full text-center text-sm text-olive hover:underline"
        @click="mode = 'login'; formError = null; formSuccess = null"
      >
        العودة لتسجيل الدخول
      </button>
    </form>
  </div>
</template>
