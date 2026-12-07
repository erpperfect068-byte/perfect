# ERP Perfect

إعادة بناء نظام التخليص الجمركي (Nuxt 4 + Supabase) — عربي RTL.

**المستودع:** https://github.com/erpperfect068-byte/perfect

## الخطوة الحالية

التأسيس + المصادقة + المستخدمون والأدوار والصلاحيات فقط (بدون شحنات/فواتير في الواجهة بعد).

## التشغيل على أي لاب

```bash
git clone https://github.com/erpperfect068-byte/perfect.git
cd perfect
cp .env.example .env
# املأ المفاتيح في .env (لا تُرفع إلى Git)
npm install
npm run dev
```

### متغيرات `.env` المطلوبة

| المتغير | أين يُستخدم |
|---|---|
| `SUPABASE_URL` | العميل + الخادم |
| `SUPABASE_PUBLISHABLE_KEY` | العميل (آمن للنشر) |
| `SUPABASE_SECRET_KEY` | الخادم فقط — إنشاء مستخدمين عبر Auth Admin |

لا ترفع أبدًا: `.env` و `pass.txt` (مُستثنيان في `.gitignore`).

## عزل الشركات

- `CLIENT_LIVE` = بيانات حقيقية — لا تُجرَّب عليها
- `DEMO_SANDBOX` = تجارب فقط
- كل استعلامات التطبيق تُصفّى بـ `company_id` من `profiles`

## المستخدمون والصلاحيات

- إنشاء مستخدم مباشر بكلمة مرور (≥ 8) — تظهر بيانات الدخول **مرة واحدة** للمسؤول ليرسلها يدويًا
- لا دعوات بالبريد من النظام (جدول `user_invitations` يبقى في الداتابيز دون استخدام في الواجهة)
- الأدوار لكل شركة (`roles.company_id`)
- `user_has_permission` يعتمد على `role_permissions` فقط (بدون تجاوز اسم `admin`)
- أي صلاحية جديدة في `permissions` تُمنح تلقائيًا لكل أدوار `admin` عبر trigger

## Migrations (مُطبَّقة على مشروع Supabase الحي)

1. `0001_users_permissions_rls.sql`
2. `0002_roles_per_company.sql`
3. `0003_atomic_roles_and_audit.sql`
4. `0004_remove_admin_name_bypass.sql`

## Seed للـ Demo (يدوي فقط)

```bash
# يحتاج SUPABASE_URL + SUPABASE_SECRET_KEY في البيئة
npx tsx scripts/seed-demo.ts
```

يرفض التشغيل إذا كانت الشركة ليست `is_demo = true`.  
**ممنوع** ربطه بأي API route أو زر في الواجهة.
