-- =============================================================================
-- ERP Perfect — Roles per company (applied 2026-12-07)
-- قرار حازم 2026-12-07: كل شركة لها أدوارها الخاصة.
-- =============================================================================
-- BEFORE:
--   roles = 5 | user_roles = 7 | role_permissions = 184
-- AFTER:
--   roles = 10 | user_roles = 7 | role_permissions = 368
-- Note: drops global UNIQUE(roles.name) → UNIQUE(company_id, name)
-- =============================================================================

-- 1) Add company_id
ALTER TABLE public.roles
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id);

-- 2) Assign existing 5 roles to CLIENT_LIVE (they are the live ones in use)
UPDATE public.roles r
SET company_id = c.id
FROM public.companies c
WHERE c.code = 'CLIENT_LIVE'
  AND r.company_id IS NULL;

-- 3) Drop global unique(name) — names are unique per company now
ALTER TABLE public.roles DROP CONSTRAINT IF EXISTS roles_name_key;
DROP INDEX IF EXISTS public.roles_name_key;

CREATE UNIQUE INDEX IF NOT EXISTS roles_company_name_uidx
  ON public.roles (company_id, name);

-- 4) Create DEMO copies of the 5 roles + remap DEMO user_roles + copy role_permissions
DO $$
DECLARE
  v_live uuid;
  v_demo uuid;
  r record;
  v_new_role_id uuid;
BEGIN
  SELECT id INTO v_live FROM public.companies WHERE code = 'CLIENT_LIVE';
  SELECT id INTO v_demo FROM public.companies WHERE code = 'DEMO_SANDBOX' AND is_demo = true;

  IF v_live IS NULL OR v_demo IS NULL THEN
    RAISE EXCEPTION 'CLIENT_LIVE or DEMO_SANDBOX missing';
  END IF;

  FOR r IN
    SELECT id, name, description, is_system
    FROM public.roles
    WHERE company_id = v_live
  LOOP
    -- skip if DEMO copy already exists
    IF EXISTS (
      SELECT 1 FROM public.roles WHERE company_id = v_demo AND name = r.name
    ) THEN
      CONTINUE;
    END IF;

    INSERT INTO public.roles (id, name, description, is_system, company_id, updated_at)
    VALUES (gen_random_uuid(), r.name, r.description, r.is_system, v_demo, now())
    RETURNING id INTO v_new_role_id;

    -- copy permissions
    INSERT INTO public.role_permissions (role_id, permission_id)
    SELECT v_new_role_id, rp.permission_id
    FROM public.role_permissions rp
    WHERE rp.role_id = r.id
    ON CONFLICT DO NOTHING;

    -- remap DEMO users from LIVE role id → DEMO copy
    UPDATE public.user_roles ur
    SET role_id = v_new_role_id
    FROM public.profiles p
    WHERE ur.user_id = p.id
      AND p.company_id = v_demo
      AND ur.role_id = r.id;
  END LOOP;
END $$;

-- 5) Enforce NOT NULL after backfill
ALTER TABLE public.roles
  ALTER COLUMN company_id SET NOT NULL;

-- 6) Replace roles RLS with company-scoped policies
DROP POLICY IF EXISTS roles_select_authenticated ON public.roles;
DROP POLICY IF EXISTS roles_insert_admin ON public.roles;
DROP POLICY IF EXISTS roles_update_admin ON public.roles;
DROP POLICY IF EXISTS roles_delete_admin_non_system ON public.roles;

CREATE POLICY roles_select_same_company
  ON public.roles
  FOR SELECT
  TO authenticated
  USING (public.is_same_company(company_id));

CREATE POLICY roles_insert_same_company
  ON public.roles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.user_has_permission('roles.create')
    AND public.is_same_company(company_id)
    AND company_id = public.current_user_company_id()
    AND lower(name) <> 'admin'  -- reserve admin name
  );

CREATE POLICY roles_update_same_company
  ON public.roles
  FOR UPDATE
  TO authenticated
  USING (
    public.user_has_permission('roles.update')
    AND public.is_same_company(company_id)
  )
  WITH CHECK (
    public.user_has_permission('roles.update')
    AND public.is_same_company(company_id)
    AND company_id = public.current_user_company_id()
    -- lock programmatic name for system roles
    AND (
      COALESCE(is_system, false) = false
      OR name = (SELECT r.name FROM public.roles r WHERE r.id = roles.id)
    )
    -- lock is_system flag (new value must equal old value)
    AND COALESCE(is_system, false) = (
      SELECT COALESCE(r.is_system, false) FROM public.roles r WHERE r.id = roles.id
    )
  );

CREATE POLICY roles_delete_same_company_non_system
  ON public.roles
  FOR DELETE
  TO authenticated
  USING (
    public.user_has_permission('roles.delete')
    AND public.is_same_company(company_id)
    AND COALESCE(is_system, false) = false
  );

-- 7) Scope role_permissions via parent role's company
DROP POLICY IF EXISTS role_permissions_select_authenticated ON public.role_permissions;
DROP POLICY IF EXISTS role_permissions_write_admin ON public.role_permissions;

CREATE POLICY role_permissions_select_same_company
  ON public.role_permissions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.roles r
      WHERE r.id = role_permissions.role_id
        AND public.is_same_company(r.company_id)
    )
  );

CREATE POLICY role_permissions_write_same_company
  ON public.role_permissions
  FOR ALL
  TO authenticated
  USING (
    (
      public.user_has_permission('roles.update')
      OR public.user_has_permission('roles.manage')
    )
    AND EXISTS (
      SELECT 1 FROM public.roles r
      WHERE r.id = role_permissions.role_id
        AND public.is_same_company(r.company_id)
    )
  )
  WITH CHECK (
    (
      public.user_has_permission('roles.update')
      OR public.user_has_permission('roles.manage')
    )
    AND EXISTS (
      SELECT 1 FROM public.roles r
      WHERE r.id = role_permissions.role_id
        AND public.is_same_company(r.company_id)
    )
  );

-- =============================================================================
-- NOTE: user_has_permission still grants ALL perms if any linked role is named
-- 'admin' (name-based bypass). App-side fix is separate (task 4). Consider
-- updating the function later to check company-scoped admin role.
-- =============================================================================
