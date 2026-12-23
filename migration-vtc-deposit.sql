-- ترحيل: نظام «💰 العربون المحفوظ في مقر Theniet Go (ماتن)» لرحلات سيارات الأجرة عبر الولايات
-- التشغيل مرة واحدة:
--   wrangler d1 execute thenia-db --remote --file=./migration-vtc-deposit.sql
-- (إن وُجدت الأعمدة مسبقاً سيظهر خطأ "duplicate column name" ويمكن تجاهله)

-- ===== vtc_offer_bookings: أعمدة حالة العربون والحساب المالي =====
ALTER TABLE vtc_offer_bookings ADD COLUMN deposit_dzd INTEGER NOT NULL DEFAULT 0;          -- 💰 مبلغ العربون المحفوظ في المقر
ALTER TABLE vtc_offer_bookings ADD COLUMN deposit_status TEXT NOT NULL DEFAULT 'none';      -- none|held|completed|noshow_reported|noshow|paid
ALTER TABLE vtc_offer_bookings ADD COLUMN deposit_commission_dzd INTEGER NOT NULL DEFAULT 0; -- عمولة المنصة المخصومة من العربون
ALTER TABLE vtc_offer_bookings ADD COLUMN driver_dues_dzd INTEGER NOT NULL DEFAULT 0;       -- مستحقات السائق في المقر
ALTER TABLE vtc_offer_bookings ADD COLUMN customer_remaining_dzd INTEGER NOT NULL DEFAULT 0; -- المتبقي على الزبون لصاحب السيارة
ALTER TABLE vtc_offer_bookings ADD COLUMN deposit_decided_at INTEGER;                       -- وقت تسوية العربون (حضر / لم يحضر)
ALTER TABLE vtc_offer_bookings ADD COLUMN deposit_paid_at INTEGER;                          -- وقت تسليم العربون نقداً للسائق في المقر

CREATE INDEX IF NOT EXISTS idx_vtc_offer_bookings_deposit ON vtc_offer_bookings(deposit_status);

-- ===== vtc_offers: نطاق عمل سائق سيارة الأجرة (🌍 كل الولايات الـ58 · 📍 ولايات محددة) =====
ALTER TABLE vtc_offers ADD COLUMN coverage_mode TEXT NOT NULL DEFAULT 'all';  -- all = كل الولايات · specific = ولايات محددة
ALTER TABLE vtc_offers ADD COLUMN covered_wilayas TEXT;                       -- قائمة الولايات المخدومة (مفصولة بفواصل) عند specific

-- ===== vtc_offers: 💼 محفظة رصيد C.Go لصاحب سيارة الأجرة + اشتراكه =====
ALTER TABLE vtc_offers ADD COLUMN cgo_balance_dzd INTEGER NOT NULL DEFAULT 0; -- رصيد C.Go لتغطية عمولة الرحلة
ALTER TABLE vtc_offers ADD COLUMN sub_expires_at INTEGER;                     -- اشتراك نشط (إن وُجد تُعفى عمولة الرحلة)

-- ===== vtc_offer_bookings: ⏱ قاعدة الـ30 دقيقة (إسناد المدير ثم التحويل التلقائي) =====
ALTER TABLE vtc_offer_bookings ADD COLUMN dispatch_state TEXT NOT NULL DEFAULT 'admin_window'; -- admin_window|assigned|awaiting_charge|cancelled|expired
ALTER TABLE vtc_offer_bookings ADD COLUMN dispatch_deadline INTEGER;           -- نهاية مهلة إسناد المدير العام
ALTER TABLE vtc_offer_bookings ADD COLUMN assigned_offer_id INTEGER;           -- السائق (vtc_offers.id) المُسنَد إليه الطلب
ALTER TABLE vtc_offer_bookings ADD COLUMN assigned_at INTEGER;                 -- وقت الإسناد الفعلي
ALTER TABLE vtc_offer_bookings ADD COLUMN auto_assigned INTEGER NOT NULL DEFAULT 0; -- 1 = أُسنِد تلقائياً

-- ===== vtc_offer_bookings: 💼 قفل عمولة C.Go (الوضع المدفوع) + مهلة الشحن =====
ALTER TABLE vtc_offer_bookings ADD COLUMN charge_deadline INTEGER;             -- نهاية مهلة شحن رصيد C.Go قبل التحويل لسائق آخر
ALTER TABLE vtc_offer_bookings ADD COLUMN commission_dzd INTEGER NOT NULL DEFAULT 0; -- عمولة الرحلة المستحقة على C.Go
ALTER TABLE vtc_offer_bookings ADD COLUMN commission_status TEXT NOT NULL DEFAULT 'none'; -- none|sub|paid|locked

CREATE INDEX IF NOT EXISTS idx_vtc_offer_bookings_dispatch ON vtc_offer_bookings(dispatch_state, dispatch_deadline);

-- ===== market_posts: موقع مكان استلام منشورات السوق (يُكشف في الوضع المجاني فقط) =====
ALTER TABLE market_posts ADD COLUMN place_street TEXT;                        -- 📍 اسم الشارع/الحي لمكان الاستلام
ALTER TABLE market_posts ADD COLUMN place_lat REAL;                           -- 📍 إحداثيات مكان الاستلام (GPS)
ALTER TABLE market_posts ADD COLUMN place_lng REAL;

-- ===== إعدادات العربون الافتراضية (لا تُستبدل القيم الموجودة) =====
INSERT OR IGNORE INTO settings(key,value) VALUES ('taxi58_deposit_enabled','1');            -- 💳 زرّ التبديل: 1 = تفعيل العربون الإجباري · 0 = إلغاء (حجز بدون عربون)
INSERT OR IGNORE INTO settings(key,value) VALUES ('taxi58_deposit_dzd','500');              -- قيمة العربون الافتراضية (دج)
INSERT OR IGNORE INTO settings(key,value) VALUES ('taxi58_deposit_commission_pct','10');    -- عمولة المنصة على العربون (%)

-- ===== إعدادات قاعدة الـ30 دقيقة وقفل عمولة C.Go (لا تُستبدل القيم الموجودة) =====
INSERT OR IGNORE INTO settings(key,value) VALUES ('taxi_dispatch_secs','1800');            -- ⏱ مهلة إسناد المدير العام قبل التحويل التلقائي (ثانية)
INSERT OR IGNORE INTO settings(key,value) VALUES ('taxi_charge_secs','1800');              -- 💼 مهلة شحن رصيد C.Go قبل تحويل الرحلة لسائق آخر (ثانية)
INSERT OR IGNORE INTO settings(key,value) VALUES ('taxi_commission_pct','10');             -- 💼 نسبة عمولة الرحلة على رصيد C.Go (الوضع المدفوع)
