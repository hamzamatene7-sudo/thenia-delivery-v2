-- =====================================================================
--  ترحيل: 🔍 خدمة التوريد الخاصة + 💼 محفظة التجار C.Go + 🔐 توحيد بوابة الشركاء — Theniet Go
--  التشغيل:
--    wrangler d1 execute thenia-db --remote --file=./migration-sourcing-cgo.sql
--
--  ملاحظات السلامة:
--   • أوامر CREATE TABLE/INDEX آمنة لإعادة التشغيل (IF NOT EXISTS).
--   • أوامر ALTER TABLE ... ADD COLUMN قد تُظهر "duplicate column name: ..."
--     إذا كان العمود مضافاً مسبقاً — تجاهلها بأمان (لا تضرّ بقية الملف).
--   • إعادة بناء shop_requests آمنة ومتكرّرة: تُنشئ نسخة جديدة، تنسخ البيانات
--     القديمة، ثم تستبدل الأصلية — لأن SQLite لا يسمح بتعديل قيد CHECK في المكان.
-- =====================================================================

-- ===== 1) توحيد أعمدة go_partners لمحفظة التجار C.Go =====
--   💼 cgo_code = كود محفظة التاجر CGO-XXXX · cgo_balance_dzd = الرصيد التجاري
--   sub_expires_at = تاريخ انتهاء اشتراك المحل · success_orders = عدّاد الطلبيات الناجحة (Bonus كل 10)
ALTER TABLE go_partners ADD COLUMN cgo_code TEXT;
ALTER TABLE go_partners ADD COLUMN cgo_balance_dzd INTEGER NOT NULL DEFAULT 0;
ALTER TABLE go_partners ADD COLUMN sub_expires_at INTEGER;
ALTER TABLE go_partners ADD COLUMN success_orders INTEGER NOT NULL DEFAULT 0;

-- ===== 2) جدولا محفظة التجار C.Go (مستقلة ومغلقة تماماً عن «رصيد Go») =====
CREATE TABLE IF NOT EXISTS cgo_wallets (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  code           TEXT    NOT NULL UNIQUE,        -- CGO-XXXX (كود محفظة التاجر)
  shop_id        INTEGER,                        -- go_partners.id
  shop_ref       TEXT,                           -- كود المحل SHP-XXXX
  name           TEXT,                           -- اسم المحل / التاجر
  phone          TEXT,                           -- هاتف التاجر
  balance_dzd    INTEGER NOT NULL DEFAULT 0,     -- الرصيد التجاري (دج)
  sub_plan       TEXT,                           -- الباقة المشتراة (مثلاً: باقة 12 شهر)
  sub_expires_at INTEGER,                        -- تاريخ انتهاء الاشتراك (epoch)
  orders_cycle   INTEGER NOT NULL DEFAULT 0,     -- عدّاد الطلبيات في الدورة الحالية (لميزة C.Go Bonus)
  bonus_total_dzd INTEGER NOT NULL DEFAULT 0,    -- إجمالي مكافآت C.Go Bonus الممنوحة
  active         INTEGER NOT NULL DEFAULT 1,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cgo_wallets ON cgo_wallets(shop_ref, code);

CREATE TABLE IF NOT EXISTS cgo_ledger (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT    NOT NULL,                   -- كود محفظة C.Go
  amount_dzd INTEGER NOT NULL,                   -- موجب = إضافة · سالب = خصم
  kind       TEXT    NOT NULL DEFAULT 'topup',   -- topup/sub/bonus/vip/promo/fee/adjust
  reason     TEXT,
  actor      TEXT,                               -- admin / agent / system
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cgo_ledger ON cgo_ledger(code, created_at);

-- ===== 3) توليد محفظة C.Go تلقائياً لكل محل قائم (آمن للتكرار) =====
INSERT OR IGNORE INTO cgo_wallets(code, shop_id, shop_ref, name, phone, balance_dzd, active, created_at, updated_at)
SELECT 'CGO-' || printf('%04X', id), id, ref, name, phone,
       COALESCE(cgo_balance_dzd, 0), 1,
       COALESCE(created_at, CAST(strftime('%s','now') AS INTEGER)),
       COALESCE(created_at, CAST(strftime('%s','now') AS INTEGER))
FROM go_partners WHERE ref IS NOT NULL AND ref <> '';

UPDATE go_partners SET cgo_code = 'CGO-' || printf('%04X', id)
WHERE (cgo_code IS NULL OR cgo_code = '') AND ref IS NOT NULL AND ref <> '';

-- ===== 4) توسيع جدول shop_requests (الحقول الذكية + الصور + الضمان + حالة موافقة المدير) =====
--   إعادة بناء الجدول لأن SQLite لا يدعم تعديل قيد CHECK في المكان.
CREATE TABLE IF NOT EXISTS shop_requests_new (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  ref            TEXT    NOT NULL UNIQUE,
  specialization TEXT    NOT NULL,
  customer_name  TEXT    NOT NULL,
  customer_phone TEXT    NOT NULL,
  area           TEXT,
  item_text      TEXT    NOT NULL,
  brand          TEXT,
  size           TEXT,
  color          TEXT,
  car_type       TEXT,
  car_year       TEXT,
  specs          TEXT,
  images         TEXT,
  qty            TEXT,
  budget_dzd     INTEGER NOT NULL DEFAULT 0,
  note           TEXT,
  shops_count    INTEGER NOT NULL DEFAULT 0,
  routing_mode   TEXT,
  pay_mode       TEXT    NOT NULL DEFAULT 'free',
  deposit_dzd    INTEGER NOT NULL DEFAULT 0,
  deposit_phone  TEXT,
  deposit_refunded INTEGER NOT NULL DEFAULT 0,
  shop_id        INTEGER,
  shop_ref       TEXT,
  accept_shop_id INTEGER,
  accept_shop_ref TEXT,
  pickup_lat     REAL,
  pickup_lng     REAL,
  pickup_label   TEXT,
  status         TEXT    NOT NULL DEFAULT 'pending_admin',
  admin_note     TEXT,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);

INSERT OR IGNORE INTO shop_requests_new
  (id, ref, specialization, customer_name, customer_phone, area, item_text, qty, budget_dzd, note,
   shops_count, routing_mode, shop_id, shop_ref, status, created_at, updated_at)
SELECT id, ref, specialization, customer_name, customer_phone, area, item_text, qty, budget_dzd, note,
       shops_count, routing_mode, shop_id, shop_ref,
       CASE WHEN status IN ('open') THEN 'approved' ELSE status END,
       created_at, updated_at
FROM shop_requests;

DROP TABLE shop_requests;
ALTER TABLE shop_requests_new RENAME TO shop_requests;
CREATE INDEX IF NOT EXISTS idx_shop_requests ON shop_requests(specialization, status, created_at);
