-- =====================================================================
--  ترحيل: 🏪 الطلبيات التجارية من أصحاب المحلات + 📍 موقع الزبون الدقيق
--           + ملف صاحب المحل (تثبيت مرة واحدة) — Theniet Go
--  التشغيل:
--    wrangler d1 execute thenia-db --remote --file=./migration-merchant-delivery.sql
--  ملاحظة: أوامر ALTER آمنة لإعادة التشغيل — قد تُظهر
--           "duplicate column name: ..." إذا كان العمود مضافاً مسبقاً،
--           ويمكن تجاهل هذا الخطأ بأمان (لا يضرّ بقية الملف).
-- =====================================================================

-- ===== 1) جدول الطلبات orders: حقول الطلبية التجارية + موقع الزبون الدقيق =====
--   shop_name = اسم المحل صاحب الطلبية (يُربط بـ pickup_lat/pickup_lng لموقع المحل)
--   item_type = نوع الطلبية: food (🍕 بيتزا/وجبات) | clothes (👕 ملابس وأحذية) | goods (📦 بضاعة أخرى)
--   customer_lat/customer_lng = موقع الزبون الدقيق (GPS يُشارَك من صفحة التتبع)
ALTER TABLE orders ADD COLUMN shop_name      TEXT;
ALTER TABLE orders ADD COLUMN item_type      TEXT;
ALTER TABLE orders ADD COLUMN customer_lat   REAL;
ALTER TABLE orders ADD COLUMN customer_lng   REAL;
ALTER TABLE orders ADD COLUMN customer_loc_at INTEGER;

-- ===== 2) جدول المحلات المتعاقدة go_partners: ملف صاحب المحل (تثبيت مرة واحدة) =====
--   owner_name = الاسم واللقب لصاحب المحل
--   phone      = هاتف صاحب المحل
--   profile_set = 1 عند إكمال الملف (اسم المحل + الاسم واللقب + الهاتف + الشارع + موقع GPS)
ALTER TABLE go_partners ADD COLUMN owner_name  TEXT;
ALTER TABLE go_partners ADD COLUMN phone       TEXT;
ALTER TABLE go_partners ADD COLUMN profile_set INTEGER NOT NULL DEFAULT 0;
