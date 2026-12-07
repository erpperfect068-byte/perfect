-- =============================================================================
-- Atomic role/user-role replaces + audit_log writer (DEMO/LIVE safe)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.write_audit_log(
  p_table_name text,
  p_record_id uuid,
  p_action text,
  p_old_data jsonb DEFAULT NULL,
  p_new_data jsonb DEFAULT NULL,
  p_company_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_id uuid;
  v_actor uuid := auth.uid();
  v_email text;
  v_company uuid;
  v_action text;
  v_new jsonb;
BEGIN
  -- audit_log_action_check يسمح فقط INSERT/UPDATE/DELETE
  v_action := upper(p_action);
  IF v_action NOT IN ('INSERT', 'UPDATE', 'DELETE') THEN
    IF lower(p_action) IN ('create', 'invite') THEN
      v_action := 'INSERT';
    ELSIF lower(p_action) = 'delete' THEN
      v_action := 'DELETE';
    ELSE
      v_action := 'UPDATE';
    END IF;
  END IF;

  v_new := COALESCE(p_new_data, '{}'::jsonb);
  IF lower(p_action) NOT IN ('insert', 'update', 'delete') THEN
    v_new := v_new || jsonb_build_object('event', lower(p_action));
  END IF;

  SELECT p.email, COALESCE(p_company_id, p.company_id)
    INTO v_email, v_company
  FROM public.profiles p
  WHERE p.id = v_actor;

  INSERT INTO public.audit_log (
    id, table_name, record_id, action, old_data, new_data,
    changed_by, changed_at, changed_by_email, company_id
  ) VALUES (
    gen_random_uuid(), p_table_name, p_record_id, v_action, p_old_data, v_new,
    v_actor, now(), v_email, v_company
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.write_audit_log(text, uuid, text, jsonb, jsonb, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.write_audit_log(text, uuid, text, jsonb, jsonb, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.replace_role_permissions(
  p_role_id uuid,
  p_permission_ids uuid[],
  p_description text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_role public.roles%ROWTYPE;
  v_old uuid[];
  v_new uuid[] := COALESCE(p_permission_ids, ARRAY[]::uuid[]);
BEGIN
  IF NOT (
    public.user_has_permission('roles.update')
    OR public.user_has_permission('roles.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT * INTO v_role FROM public.roles WHERE id = p_role_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'role_not_found';
  END IF;

  IF NOT public.is_same_company(v_role.company_id) THEN
    RAISE EXCEPTION 'wrong_company';
  END IF;

  SELECT COALESCE(array_agg(permission_id), ARRAY[]::uuid[])
    INTO v_old
  FROM public.role_permissions
  WHERE role_id = p_role_id;

  DELETE FROM public.role_permissions WHERE role_id = p_role_id;

  IF array_length(v_new, 1) IS NOT NULL THEN
    INSERT INTO public.role_permissions (role_id, permission_id)
    SELECT p_role_id, unnest(v_new);
  END IF;

  IF p_description IS NOT NULL AND COALESCE(v_role.is_system, false) = false THEN
    UPDATE public.roles
    SET description = p_description, updated_at = now()
    WHERE id = p_role_id;
  ELSIF p_description IS NOT NULL AND COALESCE(v_role.is_system, false) = true THEN
    -- system roles: allow description update only (name locked by RLS)
    UPDATE public.roles
    SET description = p_description, updated_at = now()
    WHERE id = p_role_id;
  END IF;

  PERFORM public.write_audit_log(
    'role_permissions',
    p_role_id,
    'UPDATE',
    jsonb_build_object('permission_ids', to_jsonb(v_old)),
    jsonb_build_object('event', 'replace_permissions', 'permission_ids', to_jsonb(v_new), 'description', p_description),
    v_role.company_id
  );

  RETURN jsonb_build_object('ok', true, 'count', COALESCE(array_length(v_new, 1), 0));
END;
$$;

REVOKE ALL ON FUNCTION public.replace_role_permissions(uuid, uuid[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.replace_role_permissions(uuid, uuid[], text) TO authenticated;

CREATE OR REPLACE FUNCTION public.replace_user_roles(
  p_user_id uuid,
  p_role_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_old uuid[];
  v_new uuid[] := COALESCE(p_role_ids, ARRAY[]::uuid[]);
  v_bad int;
BEGIN
  IF NOT public.user_has_permission('users.manage_roles') THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user_not_found';
  END IF;

  IF NOT public.is_same_company(v_profile.company_id) THEN
    RAISE EXCEPTION 'wrong_company';
  END IF;

  IF array_length(v_new, 1) IS NOT NULL THEN
    SELECT COUNT(*)::int INTO v_bad
    FROM unnest(v_new) AS rid
    WHERE NOT EXISTS (
      SELECT 1 FROM public.roles r
      WHERE r.id = rid AND r.company_id = v_profile.company_id
    );
    IF v_bad > 0 THEN
      RAISE EXCEPTION 'role_company_mismatch';
    END IF;
  END IF;

  SELECT COALESCE(array_agg(role_id), ARRAY[]::uuid[])
    INTO v_old
  FROM public.user_roles
  WHERE user_id = p_user_id;

  DELETE FROM public.user_roles WHERE user_id = p_user_id;

  IF array_length(v_new, 1) IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role_id)
    SELECT p_user_id, unnest(v_new);
  END IF;

  PERFORM public.write_audit_log(
    'user_roles',
    p_user_id,
    'UPDATE',
    jsonb_build_object('role_ids', to_jsonb(v_old)),
    jsonb_build_object('event', 'replace_roles', 'role_ids', to_jsonb(v_new)),
    v_profile.company_id
  );

  RETURN jsonb_build_object('ok', true, 'count', COALESCE(array_length(v_new, 1), 0));
END;
$$;

REVOKE ALL ON FUNCTION public.replace_user_roles(uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.replace_user_roles(uuid, uuid[]) TO authenticated;

-- audit_log: allow same-company select; inserts go through SECURITY DEFINER
DROP POLICY IF EXISTS audit_log_select_same_company ON public.audit_log;
CREATE POLICY audit_log_select_same_company
  ON public.audit_log
  FOR SELECT
  TO authenticated
  USING (
    public.is_same_company(company_id)
    AND (
      public.user_has_permission('audit.view')
      OR public.user_has_permission('roles.manage')
      OR public.user_has_permission('users.update')
    )
  );
