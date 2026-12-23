-- =====================================================================
--  ترحيل: 🛍️ رواق المنشورات والسوق (Theniet Go)
--  التشغيل:  wrangler d1 execute thenia-db --remote --file=migration-market.sql
--  آمن للتشغيل أكثر من مرة (CREATE ... IF NOT EXISTS / INSERT OR IGNORE)
-- =====================================================================

-- منشورات البيع بين السكان — البائع يرفع الصور من هاتفه وتُحفظ بحالة pending
-- حتى اعتماد الإدارة. رقم البائع (seller_phone) سري ولا يُكشف للمشترين.
CREATE TABLE IF NOT EXISTS market_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL CHECK (category IN ('phones','furniture','vehicles','clothing','misc')),
  title TEXT NOT NULL,
  details TEXT,
  item_condition TEXT NOT NULL DEFAULT 'used' CHECK (item_condition IN ('new','used')),
  price INTEGER NOT NULL DEFAULT 0,             -- السعر بالدج (0 = عند التحدث)
  price_on_talk INTEGER NOT NULL DEFAULT 0,     -- 1 = 💬 السعر عند التحدث
  images TEXT,                                  -- صور السلعة من الهاتف JSON (Telegram file_id أو رابط)
  seller_name TEXT,
  seller_phone TEXT NOT NULL,                   -- سري: هاتف البائع (للمدير فقط)
  commission_dzd INTEGER NOT NULL DEFAULT 0,    -- عمولة المنصة المتفق عليها
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_market_posts ON market_posts(status, active, created_at);

-- طلبات المشترين على المنشورات — اسم ورقم المشتري سرّيان لدى الإدارة فقط
CREATE TABLE IF NOT EXISTS market_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER REFERENCES market_posts(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,                          -- سري: هاتف المشتري (للمدير فقط)
  note TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','closed')),
  owner_notified INTEGER NOT NULL DEFAULT 0,    -- هل أُشعر البائع (بدون كشف رقم المشتري)؟
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_market_orders ON market_orders(post_id, created_at);

-- عمولة المنصة الافتراضية على منشورات السوق (تُعدَّل من لوحة الإدارة)
INSERT OR IGNORE INTO settings(key,value) VALUES ('market_commission','0');
