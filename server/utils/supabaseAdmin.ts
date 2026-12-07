import { createClient, type SupabaseClient } from '@supabase/supabase-js'

let adminClient: SupabaseClient | null = null

export function useSupabaseAdmin() {
  const config = useRuntimeConfig()
  const url = config.public.supabaseUrl || process.env.SUPABASE_URL
  const secret = config.supabaseSecretKey || process.env.SUPABASE_SECRET_KEY

  if (!url || !secret) {
    throw createError({
      statusCode: 500,
      statusMessage: 'SUPABASE_SECRET_KEY غير مُعدّ على الخادم — مطلوب لإنشاء المستخدمين',
    })
  }

  if (!adminClient) {
    adminClient = createClient(url, secret, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    })
  }

  return adminClient
}
