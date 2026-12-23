-- =====================================================================
--  ترحيل: 👑 محلات VIP وعروض التخفيضات (PROMO) — Theniet Go
--  التشغيل:
--    wrangler d1 execute thenia-db --remote --file=./migration-vip-promos.sql
--  ملاحظة: كل الأوامر آمنة لإعادة التشغيل EXCEPT أمر ALTER في آخر الملف
--           الذي قد يُظهر "duplicate column name: is_vip" إذا كان العمود
--           مضافاً مسبقاً — يمكن تجاهل هذا الخطأ بأمان (لا يضرّ بقية الملف
--           لأن الأوامر الحسّاسة تأتي قبله).
-- =====================================================================

-- ===== 1) جدول المحلات المتعاقدة go_partners =====
-- (كان مستعملاً في الكود دون تعريف في schema.sql — ننشئه هنا إن لم يوجد)
--   ملاحظة: في قاعدة جديدة نُشغّل schema.sql أولاً (يحتوي is_vip أصلاً)،
--            فنعيد تشغيل ملف الترحيل على قاعدة قديمة بلا is_vip.
CREATE TABLE IF NOT EXISTS go_partners (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT UNIQUE,                            -- كود دخول صاحب المحل SHP-XXXX
  name TEXT NOT NULL,
  area TEXT,
  pin_hash TEXT,
  quota_dzd INTEGER NOT NULL DEFAULT 0,
  discount_pct INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

-- ===== 2) جدول عروض التخفيضات (PROMO) لمحلات VIP =====
--   old_price = السعر الأصلي · promo_price = سعر التخفيض · discount_pct = نسبة الخصم المحسوبة
--   images = صور السلعة من الهاتف JSON (Telegram file_id) حتى 4 صور
CREATE TABLE IF NOT EXISTS shop_promos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,
  shop_id INTEGER REFERENCES go_partners(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  details TEXT,
  old_price INTEGER NOT NULL DEFAULT 0,
  promo_price INTEGER NOT NULL DEFAULT 0,
  discount_pct INTEGER NOT NULL DEFAULT 0,
  images TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shop_promos ON shop_promos(status, active, created_at);

-- ===== 3) جدول طلبات الزبائن على عروض VIP =====
--   اسم ورقم الزبون سريّان لدى الإدارة فقط (يُرسل الطلب للإدارة/التوصيل فوراً)
CREATE TABLE IF NOT EXISTS promo_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  promo_id INTEGER REFERENCES shop_promos(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,                        -- سري: هاتف الزبون (للمدير فقط)
  address TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','closed')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_promo_orders ON promo_orders(promo_id, created_at);

-- ===== 4) جدول طلبات اشتراك VIP من أصحاب المحلات =====
CREATE TABLE IF NOT EXISTS shop_vip_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id INTEGER REFERENCES go_partners(id) ON DELETE SET NULL,
  shop_name TEXT,
  shop_ref TEXT,
  phone TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shop_vip_requests ON shop_vip_requests(status, created_at);

-- ===== 5) اشتراك VIP للمحل: 1 = مفعّل (يظهر قسمه وعروضه في واجهة VIP الرئيسية) =====
--   ⚠️ آخر خطوة: قد يفشل هذا الأمر إذا كان العمود موجوداً مسبقاً (متوقّع وآمن).
ALTER TABLE go_partners ADD COLUMN is_vip INTEGER NOT NULL DEFAULT 0;

-- تعبئة كود SHP-XXXX للمحلات القديمة التي بلا كود (آمن للتكرار)
UPDATE go_partners SET ref = 'SHP-' || printf('%04X', id) WHERE ref IS NULL OR ref = '';
