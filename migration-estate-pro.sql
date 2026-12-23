-- =====================================================================
--  ترحيل: منصة العقارات والسيارات الاحترافية (Theniet Go)
--  نظام الوساطة المحمي — يضيف حقول العرض الكاملة وحالة الاعتماد
--
--  شغّله مرة واحدة فقط على قاعدة موجودة:
--    wrangler d1 execute thenia-db --remote --file=./migration-estate-pro.sql
--  (ملاحظة: لا تُعِد تشغيله مرتين — إضافة عمود موجود تُسبّب خطأ)
-- =====================================================================

-- ---- جدول العروض properties ----
ALTER TABLE properties ADD COLUMN location_label TEXT;                    -- الموقع الدقيق في ثنية الحد
ALTER TABLE properties ADD COLUMN area_m2 INTEGER;                        -- المساحة بالمتر المربع
ALTER TABLE properties ADD COLUMN rooms TEXT;                             -- عدد الغرف (F3/F4…)
ALTER TABLE properties ADD COLUMN amenities TEXT;                         -- مرافق JSON
ALTER TABLE properties ADD COLUMN images TEXT;                            -- روابط الصور JSON
ALTER TABLE properties ADD COLUMN map_lat REAL;                           -- إحداثيات الخريطة
ALTER TABLE properties ADD COLUMN map_lng REAL;
ALTER TABLE properties ADD COLUMN map_url TEXT;                           -- رابط الخريطة (اختياري)
ALTER TABLE properties ADD COLUMN price_on_talk INTEGER NOT NULL DEFAULT 0;   -- 1 = السعر عند التحدث
ALTER TABLE properties ADD COLUMN commission_dzd INTEGER NOT NULL DEFAULT 0;  -- عمولة المنصة
ALTER TABLE properties ADD COLUMN owner_name TEXT;                        -- اسم المالك
ALTER TABLE properties ADD COLUMN status TEXT NOT NULL DEFAULT 'approved';    -- pending / approved / rejected

-- الإعلانات القديمة تُعتبر معتمدة ومنشورة تلقائياً
UPDATE properties SET status = 'approved' WHERE status IS NULL;

-- ---- جدول طلبات الزبائن property_requests ----
ALTER TABLE property_requests ADD COLUMN status TEXT NOT NULL DEFAULT 'new';      -- new / notified / closed
ALTER TABLE property_requests ADD COLUMN owner_notified INTEGER NOT NULL DEFAULT 0; -- هل أُشعر المالك؟

-- =====================================================================
--  ملاحظة أمنية: عمود contact_phone في properties هو رقم هاتف المالك،
--  ويُحفظ سرياً — لا يُرجعه أي مسار عام (propPublic يستثنيه صراحة).
--  إشعار المالك يُرسل عبر بوت تيليغرام + رابط واتساب جاهز، دون كشف رقم الزبون.
-- =====================================================================
