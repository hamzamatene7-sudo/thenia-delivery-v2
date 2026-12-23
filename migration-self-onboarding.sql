-- =====================================================================
--  ترحيل: 🤝 نظام «ادخل معنا — التسجيل الذاتي والحصول على الكود فوراً»
--          + 💳 باقات الاشتراك وموقع مكتب Theniet Go
--  التشغيل:
--    wrangler d1 execute thenia-db --remote --file=./migration-self-onboarding.sql
--  ملاحظة: أوامر ALTER آمنة لإعادة التشغيل — قد تُظهر
--           "duplicate column name: ..." إذا كان العمود مضافاً مسبقاً،
--           ويمكن تجاهل هذا الخطأ بأمان (لا يضرّ بقية الملف).
-- =====================================================================

-- ===== 1) 🏪 أعمدة جديدة على جدول المحلات المتعاقدة go_partners =====
--   specialization = تخصص المحل (من قائمة تخصصات ثنية الحد)
--   frozen         = 1 ⇒ الحساب مجمّد (منع الدخول والنشر)
--   frozen_reason  = سبب التجميد (يُعرض لصاحب الحساب)
ALTER TABLE go_partners ADD COLUMN specialization TEXT;
ALTER TABLE go_partners ADD COLUMN frozen         INTEGER NOT NULL DEFAULT 0;
ALTER TABLE go_partners ADD COLUMN frozen_reason  TEXT;

-- ===== 2) 🤝 جدول التسجيل الذاتي «ادخل معنا» =====
--   يحفظ كل حساب جديد سجّل نفسه بنوع نشاطه، ويُصدر له كوداً فوراً حسب تخصّصه.
CREATE TABLE IF NOT EXISTS partner_signups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,                           -- نوع النشاط
  prefix TEXT NOT NULL,                         -- بادئة الكود
  code TEXT NOT NULL UNIQUE,                    -- الكود الفريد الصادر فوراً (PREFIX-XXXX)
  name TEXT NOT NULL,                           -- الاسم واللقب
  phone TEXT NOT NULL,                          -- رقم الهاتف (إجباري للجميع)
  area TEXT,                                    -- الحي / المدينة
  street TEXT,                                  -- اسم الشارع (للأنشطة الثابتة)
  lat REAL,                                     -- إحداثيات GPS (إجبارية للأنشطة الثابتة فقط)
  lng REAL,
  specialization TEXT,                          -- تخصص المحل (لنشاط «صاحب محل / بيتزيريا»)
  note TEXT,
  source TEXT,                                  -- مصدر التسجيل (index/partner/market)
  frozen INTEGER NOT NULL DEFAULT 0,            -- ❄️ 1 = حساب مجمّد
  frozen_reason TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_partner_signups ON partner_signups(kind, frozen, created_at);

-- ===== 3) 💳 مفاتيح الإعدادات: باقات الاشتراك + موقع مكتب Theniet Go =====
INSERT OR IGNORE INTO settings(key,value) VALUES
 ('sub_price_once','100'),    -- سعر المرة الواحدة (دج)
 ('sub_price_month','1000'),  -- سعر اشتراك شهر واحد (دج)
 ('sub_price_6m','5000'),     -- سعر اشتراك 6 أشهر (دج)
 ('sub_price_year','9000'),   -- سعر اشتراك سنة كاملة (دج)
 ('go_office_lat','35.8667'), -- إحداثيات موقع مكتب Theniet Go (lat)
 ('go_office_lng','2.0167'),  -- إحداثيات موقع مكتب Theniet Go (lng)
 ('go_office_link',''),       -- رابط موقع المكتب على الخريطة (اختياري)
 ('go_office_name','مكتب Theniet Go — ثنية الحد');  -- اسم نقطة/مكتب Theniet Go

-- ===== 4) 🔍 طلبات الزبائن بالتخصص «مالقيتش حاجتك؟ كوموندي ونجيبوهالك!» =====
--   يختار الزبون تخصص المحل فيصل طلبه للمحلات المسجّلة في نفس التخصص فقط، ويعرض كل تخصص عدد محلاته.
CREATE TABLE IF NOT EXISTS shop_requests (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  ref            TEXT    NOT NULL UNIQUE,        -- SRQ-XXXX (مرجع الطلب)
  specialization TEXT    NOT NULL,               -- تخصص المحل المطلوب
  customer_name  TEXT    NOT NULL,               -- اسم الزبون
  customer_phone TEXT    NOT NULL,               -- هاتف الزبون (يُعرض للمحل صاحب التخصص والإدارة)
  area           TEXT,                           -- الحي / المدينة
  item_text      TEXT    NOT NULL,               -- ما يبحث عنه الزبون
  qty            TEXT,                           -- الكمية (اختياري)
  budget_dzd     INTEGER NOT NULL DEFAULT 0,     -- الميزانية (0 = غير محدّدة)
  note           TEXT,
  shops_count    INTEGER NOT NULL DEFAULT 0,     -- عدد محلات التخصص لحظة الطلب
  routing_mode   TEXT,                           -- free = مجاني · paid = عبر الإدارة
  shop_id        INTEGER,                        -- المحل الذي التقط الطلب (go_partners.id)
  shop_ref       TEXT,                           -- كود المحل الذي التقط الطلب (SHP-XXXX)
  status         TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open','claimed','closed','cancelled')),
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shop_requests ON shop_requests(specialization, status, created_at);
