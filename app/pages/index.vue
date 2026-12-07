<script setup lang="ts">
const auth = useAuthStore()
</script>

<template>
  <div>
    <AppHeader
      title="لوحة التحكم"
      subtitle="الخطوة الحالية: المستخدمون والصلاحيات"
    />
    <main class="space-y-4 p-6">
      <div class="card">
        <h2 class="text-lg font-semibold text-dark-green">مرحبًا، {{ auth.displayName }}</h2>
        <p class="mt-2 text-sm text-muted">
          تم ربط التطبيق بـ Supabase مع عزل الشركات حسب
          <span class="font-mono text-dark-green">company_id</span>.
          الشحنات والفواتير والخزنة ستُبنى في خطوات لاحقة.
        </p>
      </div>

      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Can permission="users.view">
          <NuxtLink to="/users" class="card block transition hover:border-primary-400">
            <h3 class="font-semibold text-dark-green">المستخدمون</h3>
            <p class="mt-1 text-sm text-muted">عرض وإدارة المستخدمين والدعوات</p>
          </NuxtLink>
        </Can>
        <Can :any="['roles.manage', 'roles.update', 'users.view']">
          <NuxtLink to="/roles" class="card block transition hover:border-primary-400">
            <h3 class="font-semibold text-dark-green">الأدوار والصلاحيات</h3>
            <p class="mt-1 text-sm text-muted">تعديل صلاحيات الأدوار حسب الوحدة</p>
          </NuxtLink>
        </Can>
        <div class="card border-dashed opacity-70">
          <h3 class="font-semibold text-dark-green">الشحنات / الفواتير / الخزنة</h3>
          <p class="mt-1 text-sm text-muted">غير مفعّلة في هذه الخطوة</p>
        </div>
      </div>
    </main>
  </div>
</template>
