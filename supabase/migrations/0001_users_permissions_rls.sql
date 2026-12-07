-- =============================================================================
-- ERP Perfect — Users & Permissions RLS
-- ملف للمراجعة فقط — لا يُنفَّذ تلقائيًا.
-- يعزل CLIENT_LIVE و DEMO_SANDBOX عبر company_id.
-- لا تمنح أي صلاحية لدور anon على هذه الجداول.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) أعمدة داعمة للعزل (مراجعة مطلوبة)
-- user_invitations لا يحتوي company_id حاليًا — نضيفه لتمكين عزل الدعوات.
-- -----------------------------------------------------------------------------
ALTER TABLE public.user_invitations
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id);

CREATE INDEX IF NOT EXISTS user_invitations_company_id_idx
  ON public.user_invitations (company_id);

-- تعبئة أولية من شركة الداعي إن وُجدت
UPDATE public.user_invitations ui
SET company_id = p.company_id
FROM public.profiles p
WHERE ui.company_id IS NULL
  AND ui.invited_by = p.id
  AND p.company_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 2) دوال مساعدة (SECURITY DEFINER مع search_path ثابت)
-- ملاحظة: user_has_permission موجودة فعليًا — لا نستبدلها هنا.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_company_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT company_id
  FROM public.profiles
  WHERE id = (SELECT auth.uid())
$$;

REVOKE ALL ON FUNCTION public.current_user_company_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_company_id() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_same_company(target_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    target_company_id IS NOT NULL
    AND target_company_id = public.current_user_company_id()
$$;

REVOKE ALL ON FUNCTION public.is_same_company(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_same_company(uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 3) تفعيل RLS
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 4) إسقاط السياسات القديمة المتعارضة (أسماء حالية من الداتابيز الحية)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Admins can insert profiles" ON public.profiles;
DROP POLICY IF EXISTS profiles_select ON public.profiles;
DROP POLICY IF EXISTS profiles_select_authenticated_company ON public.profiles;
DROP POLICY IF EXISTS profiles_update ON public.profiles;

DROP POLICY IF EXISTS roles_delete ON public.roles;
DROP POLICY IF EXISTS roles_insert ON public.roles;
DROP POLICY IF EXISTS roles_select ON public.roles;
DROP POLICY IF EXISTS roles_select_authenticated ON public.roles;
DROP POLICY IF EXISTS roles_update ON public.roles;

DROP POLICY IF EXISTS permissions_select ON public.permissions;

DROP POLICY IF EXISTS role_permissions_all ON public.role_permissions;
DROP POLICY IF EXISTS role_permissions_select ON public.role_permissions;
DROP POLICY IF EXISTS role_permissions_select_own_role ON public.role_permissions;

DROP POLICY IF EXISTS user_roles_all ON public.user_roles;
DROP POLICY IF EXISTS user_roles_select ON public.user_roles;

DROP POLICY IF EXISTS invitations_insert ON public.user_invitations;
DROP POLICY IF EXISTS invitations_select ON public.user_invitations;

-- شركات: أسقط أي سياسات عامة إن وُجدت
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'companies'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.companies', r.policyname);
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 5) سياسات profiles
-- -----------------------------------------------------------------------------
CREATE POLICY profiles_select_own_or_same_company
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR (
      public.is_same_company(company_id)
      AND public.user_has_permission('users.view')
    )
  );

CREATE POLICY profiles_update_own_limited
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (
    id = (SELECT auth.uid())
    AND company_id = public.current_user_company_id()
  );

CREATE POLICY profiles_update_admin_same_company
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    public.is_same_company(company_id)
    AND public.user_has_permission('users.update')
  )
  WITH CHECK (
    public.is_same_company(company_id)
    AND public.user_has_permission('users.update')
  );

CREATE POLICY profiles_insert_admin_same_company
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_same_company(company_id)
    AND (
      public.user_has_permission('users.update')
      OR public.user_has_permission('users.invite')
    )
  );

-- لا حذف نهائي من الواجهة — لا سياسة DELETE للمستخدمين العاديين

-- -----------------------------------------------------------------------------
-- 6) سياسات roles / permissions / role_permissions
-- (جداول عامة مشتركة — ليست per-company، لكن الكتابة محمية بصلاحيات)
-- -----------------------------------------------------------------------------
CREATE POLICY roles_select_authenticated
  ON public.roles
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL);

CREATE POLICY roles_insert_admin
  ON public.roles
  FOR INSERT
  TO authenticated
  WITH CHECK (public.user_has_permission('roles.create'));

CREATE POLICY roles_update_admin
  ON public.roles
  FOR UPDATE
  TO authenticated
  USING (public.user_has_permission('roles.update'))
  WITH CHECK (public.user_has_permission('roles.update'));

-- حماية اسم الأدوار النظامية على مستوى التطبيق + قيد اختياري:
-- الأدوار is_system=true لا تُحذف (سياسة DELETE أدناه) ولا يُفترض تغيير name من الواجهة.

CREATE POLICY roles_delete_admin_non_system
  ON public.roles
  FOR DELETE
  TO authenticated
  USING (
    public.user_has_permission('roles.delete')
    AND COALESCE(is_system, false) = false
  );

CREATE POLICY permissions_select_authenticated
  ON public.permissions
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL);

-- لا INSERT/UPDATE/DELETE على permissions من العملاء — تُدار عبر migrations فقط

CREATE POLICY role_permissions_select_authenticated
  ON public.role_permissions
  FOR SELECT
  TO authenticated
  USING (
    public.user_has_permission('roles.manage')
    OR public.user_has_permission('roles.update')
    OR public.user_has_permission('users.view')
    OR role_id IN (
      SELECT ur.role_id FROM public.user_roles ur WHERE ur.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY role_permissions_write_admin
  ON public.role_permissions
  FOR ALL
  TO authenticated
  USING (
    public.user_has_permission('roles.update')
    OR public.user_has_permission('roles.manage')
  )
  WITH CHECK (
    public.user_has_permission('roles.update')
    OR public.user_has_permission('roles.manage')
  );

-- -----------------------------------------------------------------------------
-- 7) سياسات user_roles — عبر شركة صاحب الحساب
-- -----------------------------------------------------------------------------
CREATE POLICY user_roles_select_same_company
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (
      public.user_has_permission('users.view')
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = user_roles.user_id
          AND public.is_same_company(p.company_id)
      )
    )
  );

CREATE POLICY user_roles_write_same_company
  ON public.user_roles
  FOR ALL
  TO authenticated
  USING (
    (
      public.user_has_permission('users.update')
      OR public.user_has_permission('users.manage_roles')
    )
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = user_roles.user_id
        AND public.is_same_company(p.company_id)
    )
  )
  WITH CHECK (
    (
      public.user_has_permission('users.update')
      OR public.user_has_permission('users.manage_roles')
    )
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = user_roles.user_id
        AND public.is_same_company(p.company_id)
    )
  );

-- -----------------------------------------------------------------------------
-- 8) سياسات user_invitations — حسب company_id
-- -----------------------------------------------------------------------------
CREATE POLICY invitations_select_same_company
  ON public.user_invitations
  FOR SELECT
  TO authenticated
  USING (
    public.user_has_permission('users.view')
    AND public.is_same_company(company_id)
  );

CREATE POLICY invitations_insert_same_company
  ON public.user_invitations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.user_has_permission('users.invite')
    AND public.is_same_company(company_id)
    AND company_id = public.current_user_company_id()
  );

CREATE POLICY invitations_update_same_company
  ON public.user_invitations
  FOR UPDATE
  TO authenticated
  USING (
    public.user_has_permission('users.invite')
    AND public.is_same_company(company_id)
  )
  WITH CHECK (
    public.user_has_permission('users.invite')
    AND public.is_same_company(company_id)
  );

-- -----------------------------------------------------------------------------
-- 9) سياسات companies — المستخدم يرى شركته فقط
-- -----------------------------------------------------------------------------
CREATE POLICY companies_select_own
  ON public.companies
  FOR SELECT
  TO authenticated
  USING (id = public.current_user_company_id());

-- لا كتابة على companies من التطبيق (نقل المستخدم بين الشركات = super-admin فقط عبر لوحة/سكربت)

-- -----------------------------------------------------------------------------
-- 10) تأكيد: لا سياسات لـ anon
-- (كل السياسات أعلاه TO authenticated فقط)
-- =============================================================================
