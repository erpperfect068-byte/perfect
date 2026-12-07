export interface Company {
  id: string
  code: string
  name: string
  is_demo: boolean | null
  created_at?: string | null
}

export interface Profile {
  id: string
  email: string
  name: string | null
  is_active: boolean
  company_id: string | null
  fingerprint: number | null
  created_at: string
  updated_at: string
  company?: Company | null
}

export interface Role {
  id: string
  name: string
  description: string | null
  is_system: boolean | null
  company_id?: string | null
  updated_at?: string | null
}

export interface Permission {
  id: string
  code: string
  module: string
  description: string | null
}

export interface UserRole {
  user_id: string
  role_id: string
  roles?: Role | null
}

export interface UserInvitation {
  id: string
  email: string
  role_id: string | null
  role_name: string | null
  invited_by: string | null
  invited_by_email: string | null
  status: 'pending' | 'accepted' | 'expired' | 'cancelled'
  invited_at: string | null
  accepted_at: string | null
  expires_at: string | null
  notes: string | null
  company_id: string | null
}

export interface ProfileWithRoles extends Profile {
  user_roles?: Array<{
    role_id: string
    roles: Role | null
  }>
}

export type PermissionCode = string
