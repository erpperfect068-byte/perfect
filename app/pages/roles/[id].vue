<script setup lang="ts">
import type { Permission, Role } from '~/types/auth'

const route = useRoute()
const client = useSupabaseClient()
const { can } = usePermissions()
const toast = useToast()

if (!can('roles.update') && !can('roles.manage')) {
  throw createError({ statusCode: 403, statusMessage: 'ليس لديك صلاحية تعديل الأدوار' })
}

const roleId = computed(() => String(route.params.id))
const loading = ref(true)
const saving = ref(false)
const error = ref<string | null>(null)
const role = ref<Role | null>(null)
const allPermissions = ref<Permission[]>([])
const selected = ref<Set<string>>(new Set())
const descriptionDraft = ref('')

const moduleLabels: Record<string, string> = {
  users: 'المستخدمون',
  roles: 'الأدوار',
  clients: 'العملاء',
  client_items: 'أصناف العملاء',
  client_pricing: 'تسعير العملاء',
  shipments: 'الشحنات',
  statements: 'الكشوف',
  statement_items: 'بنود الكشوف',
  treasury: 'الخزنة',
  custody: 'العهد',
  deposits: 'الودائع',
  contractors: 'المقاولون',
  agencies: 'الوكالات',
  ports: 'الموانئ',
  statuses: 'الحالات',
  settings: 'الإعدادات',
  reports: 'التقارير',
  audit: 'التدقيق',
}

const grouped = computed(() => {
  const map = new Map<string, Permission[]>()
  for (const p of allPermissions.value) {
    const list = map.get(p.module) || []
    list.push(p)
    map.set(p.module, list)
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([module, items]) => ({
      module,
      label: moduleLabels[module] || module,
      items: items.sort((x, y) => x.code.localeCompare(y.code)),
    }))
})

const isSystemLocked = computed(() => role.value?.is_system === true)

async function load() {
  loading.value = true
  error.value = null
  try {
    const [{ data: roleRow, error: roleErr }, { data: perms, error: permsErr }, { data: assigned, error: assignedErr }] = await Promise.all([
      client.from('roles').select('*').eq('id', roleId.value).maybeSingle(),
      client.from('permissions').select('*').order('module').order('code'),
      client.from('role_permissions').select('permission_id').eq('role_id', roleId.value),
    ])

    if (roleErr) throw roleErr
    if (permsErr) throw permsErr
    if (assignedErr) throw assignedErr
    if (!roleRow) throw createError({ statusCode: 404, statusMessage: 'الدور غير موجود' })

    role.value = roleRow as Role
    descriptionDraft.value = roleRow.description || ''
    allPermissions.value = (perms || []) as Permission[]
    selected.value = new Set((assigned || []).map(a => a.permission_id))
  }
  catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'تعذر تحميل الدور'
  }
  finally {
    loading.value = false
  }
}

function toggle(permissionId: string, checked: boolean) {
  const next = new Set(selected.value)
  if (checked) next.add(permissionId)
  else next.delete(permissionId)
  selected.value = next
}

function toggleModule(modulePerms: Permission[], checked: boolean) {
  const next = new Set(selected.value)
  for (const p of modulePerms) {
    if (checked) next.add(p.id)
    else next.delete(p.id)
  }
  selected.value = next
}

function moduleChecked(modulePerms: Permission[]) {
  return modulePerms.every(p => selected.value.has(p.id))
}

async function save() {
  saving.value = true
  error.value = null
  try {
    const { data, error: rpcErr } = await client.rpc('replace_role_permissions', {
      p_role_id: roleId.value,
      p_permission_ids: Array.from(selected.value),
      p_description: descriptionDraft.value.trim() || null,
    })
    if (rpcErr) throw rpcErr

    if (role.value) {
      role.value = { ...role.value, description: descriptionDraft.value.trim() || null }
    }
    toast.success(`تم حفظ صلاحيات الدور (${(data as { count?: number })?.count ?? selected.value.size})`)
  }
  catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'فشل الحفظ'
    // أعد قراءة الحالة الفعلية من الداتابيز بعد فشل جزئي محتمل
    try {
      const { data: assigned } = await client
        .from('role_permissions')
        .select('permission_id')
        .eq('role_id', roleId.value)
      if (assigned) selected.value = new Set(assigned.map(a => a.permission_id))
    }
    catch { /* ignore */ }
  }
  finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <div>
    <AppHeader
      :title="role ? (role.description || role.name) : 'تفاصيل الدور'"
      subtitle="الصلاحيات مجمّعة حسب الوحدة"
    />

    <main class="space-y-4 p-6">
      <div class="flex flex-wrap items-center gap-3">
        <NuxtLink to="/roles" class="btn-secondary">رجوع للأدوار</NuxtLink>
        <span v-if="isSystemLocked" class="badge-muted">دور نظامي — الاسم البرمجي ثابت</span>
      </div>

      <p v-if="error" class="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">{{ error }}</p>
      <p v-if="loading" class="text-sm text-muted">جاري التحميل...</p>

      <template v-else-if="role">
        <div class="card space-y-3">
          <div>
            <p class="label">الاسم البرمجي</p>
            <p class="font-mono text-sm">{{ role.name }}</p>
          </div>
          <UiAppInput
            id="role-desc"
            v-model="descriptionDraft"
            label="الوصف"
          />
          <p class="text-xs text-muted">
            يمكن تحديث الوصف والصلاحيات لجميع الأدوار؛ الاسم البرمجي للأدوار النظامية لا يُغيَّر.
          </p>
        </div>

        <div class="space-y-4">
          <div
            v-for="group in grouped"
            :key="group.module"
            class="card"
          >
            <div class="mb-3 flex items-center justify-between gap-3 border-b border-border pb-3">
              <div>
                <h3 class="font-semibold text-dark-green">{{ group.label }}</h3>
                <p class="font-mono text-xs text-muted">{{ group.module }}</p>
              </div>
              <label class="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  :checked="moduleChecked(group.items)"
                  @change="toggleModule(group.items, ($event.target as HTMLInputElement).checked)"
                >
                تحديد الكل
              </label>
            </div>
            <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <label
                v-for="perm in group.items"
                :key="perm.id"
                class="flex items-start gap-2 rounded-md border border-border/70 px-3 py-2 text-sm hover:bg-primary-50/50"
              >
                <input
                  type="checkbox"
                  class="mt-1"
                  :checked="selected.has(perm.id)"
                  @change="toggle(perm.id, ($event.target as HTMLInputElement).checked)"
                >
                <span>
                  <span class="font-mono text-xs text-dark-green">{{ perm.code }}</span>
                  <span v-if="perm.description" class="mt-0.5 block text-muted">{{ perm.description }}</span>
                </span>
              </label>
            </div>
          </div>
        </div>

        <div v-can="['roles.update', 'roles.manage']" class="sticky bottom-4 flex justify-end">
          <UiAppButton :loading="saving" @click="save">حفظ الصلاحيات</UiAppButton>
        </div>
      </template>
    </main>
  </div>
</template>
