/**
 * Seed يدوي لشركة DEMO_SANDBOX فقط.
 *
 * التشغيل من الطرفية فقط:
 *   npx tsx scripts/seed-demo.ts
 *
 * يمنع التشغيل على أي شركة is_demo = false.
 * ممنوع استدعاؤه من API routes أو أزرار الواجهة.
 */
import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY

if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
  console.error('❌ ضع SUPABASE_URL و SUPABASE_SECRET_KEY في البيئة قبل التشغيل')
  process.exit(1)
}

const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function main() {
  const { data: company, error } = await admin
    .from('companies')
    .select('id, code, name, is_demo')
    .eq('code', 'DEMO_SANDBOX')
    .maybeSingle()

  if (error) throw error
  if (!company) {
    console.error('❌ لم يتم العثور على شركة DEMO_SANDBOX')
    process.exit(1)
  }

  if (company.is_demo !== true) {
    console.error('🛑 رفض التشغيل: الشركة المستهدفة ليست بيئة تجريبية (is_demo !== true)')
    process.exit(1)
  }

  console.log(`✅ الهدف الآمن: ${company.name} (${company.code})`)

  const clientsPayload = [
    {
      company_id: company.id,
      name: 'شركة النيل للاستيراد (تجريبي)',
      phone: '01000000001',
      notes: 'dummy seed',
      is_active: true,
    },
    {
      company_id: company.id,
      name: 'مؤسسة الإسكندرية للتصدير (تجريبي)',
      phone: '01000000002',
      notes: 'dummy seed',
      is_active: true,
    },
  ]

  const { data: existingClients } = await admin
    .from('clients')
    .select('id, name')
    .eq('company_id', company.id)
    .in('name', clientsPayload.map(c => c.name))

  const existingNames = new Set((existingClients || []).map(c => c.name))
  const toInsertClients = clientsPayload.filter(c => !existingNames.has(c.name))

  if (toInsertClients.length) {
    const { error: clientsErr } = await admin.from('clients').insert(toInsertClients)
    if (clientsErr) {
      console.warn('⚠️ إدخال العملاء فشل:', clientsErr.message)
    }
    else {
      console.log(`✅ أُضيف ${toInsertClients.length} عميل تجريبي`)
    }
  }
  else {
    console.log('ℹ️ عملاء الـ Demo موجودون مسبقًا')
  }

  const { data: existingTreasury } = await admin
    .from('treasuries')
    .select('id, name')
    .eq('company_id', company.id)
    .eq('name', 'خزنة تجريبية رئيسية')
    .limit(1)

  if (!existingTreasury?.length) {
    const { error: treasuryErr } = await admin.from('treasuries').insert({
      company_id: company.id,
      name: 'خزنة تجريبية رئيسية',
      code: 'DEMO-MAIN',
      type: 'cash',
      is_main: true,
      is_active: true,
      notes: 'dummy seed',
    })
    if (treasuryErr) {
      console.warn('⚠️ إدخال الخزنة فشل:', treasuryErr.message)
    }
    else {
      console.log('✅ أُضيفت خزنة تجريبية')
    }
  }
  else {
    console.log('ℹ️ خزنة Demo موجودة مسبقًا')
  }

  const { data: demoClient } = await admin
    .from('clients')
    .select('id')
    .eq('company_id', company.id)
    .eq('name', 'شركة النيل للاستيراد (تجريبي)')
    .maybeSingle()

  if (demoClient?.id) {
    const { data: existingShipments } = await admin
      .from('shipments')
      .select('id')
      .eq('company_id', company.id)
      .eq('notes', 'dummy seed shipment')
      .limit(1)

    if (!existingShipments?.length) {
      const { error: shipErr } = await admin.from('shipments').insert({
        company_id: company.id,
        client_id: demoClient.id,
        currency: 'USD',
        invoice_value: 12500,
        supplier_name: 'Demo Supplier LLC',
        notes: 'dummy seed shipment',
      })
      if (shipErr) {
        console.warn('⚠️ إدخال الشحنة فشل:', shipErr.message)
      }
      else {
        console.log('✅ أُضيفت شحنة تجريبية مبسّطة')
      }
    }
    else {
      console.log('ℹ️ شحنات Demo موجودة مسبقًا')
    }
  }

  console.log('🎉 انتهى الـ seed بأمان على DEMO_SANDBOX فقط')
}

main().catch((err) => {
  console.error('❌ فشل السكربت:', err)
  process.exit(1)
})
