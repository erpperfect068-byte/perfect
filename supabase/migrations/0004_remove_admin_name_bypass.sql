-- =============================================================================
-- ERP Perfect — Remove name-based admin bypass + auto-grant new permissions
-- Applied live 2026-12-07 (Hazem approved)
-- =============================================================================
-- Effects:
--   1) public.user_has_permission: drop lower(r.name)='admin' → RETURN true
--      Keep view/read, edit/update, and legacy alias blocks unchanged.
--   2) Trigger on public.permissions AFTER INSERT:
--      grant the new permission_id to EVERY role named 'admin' (one per company).
-- Scope:
--   - Function definition is global (shared) — not CLIENT_LIVE row data.
--   - Trigger only reacts to NEW permission inserts; does not rewrite existing
--     role_permissions on CLIENT_LIVE or DEMO.
--   - Does NOT touch user_invitations or any profile rows.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.user_has_permission(perm_code text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_codes text[];
BEGIN
  -- Name-based admin bypass REMOVED (2026-12-07).
  -- Admins rely on role_permissions rows (kept complete via auto-grant trigger).

  v_codes := ARRAY[perm_code];

  IF perm_code LIKE '%.read' THEN
    v_codes := v_codes || ARRAY[replace(perm_code, '.read', '.view')];
  ELSIF perm_code LIKE '%.view' THEN
    v_codes := v_codes || ARRAY[replace(perm_code, '.view', '.read')];
  END IF;

  IF perm_code LIKE '%.update' THEN
    v_codes := v_codes || ARRAY[replace(perm_code, '.update', '.edit')];
  ELSIF perm_code LIKE '%.edit' THEN
    v_codes := v_codes || ARRAY[replace(perm_code, '.edit', '.update')];
  END IF;

  -- Lookup tables historically used *.read / settings.manage
  IF perm_code IN (
    'ports.read', 'ports.view',
    'agencies.read', 'agencies.view',
    'statuses.read', 'statuses.view'
  ) THEN
    v_codes := v_codes || ARRAY['settings.view', 'settings.manage', 'settings.edit'];
  END IF;

  IF perm_code IN ('roles.read', 'roles.view') THEN
    v_codes := v_codes || ARRAY['roles.manage', 'roles.update'];
  END IF;

  IF perm_code IN ('client_items.read', 'client_pricing.read') THEN
    v_codes := v_codes || ARRAY['clients.view', 'clients.read'];
  END IF;

  IF perm_code IN ('statement_items.read', 'statement_items.view') THEN
    v_codes := v_codes || ARRAY['statements.view', 'statements.read'];
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.role_permissions rp ON rp.role_id = ur.role_id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE ur.user_id = auth.uid()
      AND p.code = ANY (v_codes)
  );
END;
$$;

-- Auto-grant every NEW permission to all company admin roles
CREATE OR REPLACE FUNCTION public.permissions_auto_grant_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT r.id, NEW.id
  FROM public.roles r
  WHERE lower(r.name) = 'admin'
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_permissions_auto_grant_admin ON public.permissions;
CREATE TRIGGER trg_permissions_auto_grant_admin
  AFTER INSERT ON public.permissions
  FOR EACH ROW
  EXECUTE FUNCTION public.permissions_auto_grant_admin();

-- =============================================================================
-- Verification plan (DEMO_SANDBOX only, after approval):
--   1) admin@test.local → 81/81 via role_permissions (not name bypass)
--   2) dataentry@test.local stays limited
--   3) INSERT test permission → auto-granted to DEMO admin role → DELETE test
-- =============================================================================
