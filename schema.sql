-- Cloudflare D1 schema — توصيل ثنية الحد v2
-- التشغيل:  wrangler d1 execute thenia-db --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS neighborhoods (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  lat        REAL    NOT NULL,
  lng        REAL    NOT NULL,
  fee        INTEGER NOT NULL DEFAULT 0,      -- سعر التوصيل لهذا الحي (دج)
  active     INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS customers (
  phone           TEXT PRIMARY KEY,            -- 0XXXXXXXXX (المفتاح الأساسي)
  name            TEXT NOT NULL,
  neighborhood_id INTEGER REFERENCES neighborhoods(id) ON DELETE SET NULL,
  last_lat        REAL,
  last_lng        REAL,
  orders_count    INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL UNIQUE,          -- TH-101 ...
  track_token   TEXT NOT NULL,                 -- سر رابط التتبع
  service       TEXT NOT NULL CHECK (service IN ('delivery','parcel','taxi','seat')),
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','accepted','on_the_way','delivered','cancelled',
                                  'alt_proposed','alt_approved','alt_rejected')),
  customer_phone TEXT NOT NULL,
  customer_name  TEXT NOT NULL,
  seats          INTEGER NOT NULL DEFAULT 1,

  -- نقطة الاستلام / الانطلاق (اختيارية في التوصيل العادي)
  pickup_lat REAL, pickup_lng REAL, pickup_label TEXT,
  pickup_hood_id INTEGER,
  -- نقطة التسليم / الوجهة
  drop_lat REAL, drop_lng REAL, drop_label TEXT,
  drop_hood_id INTEGER,

  note TEXT NOT NULL DEFAULT '',

  -- التسعير
  items_total  INTEGER NOT NULL DEFAULT 0,     -- قيمة المنتجات
  fee_base     INTEGER NOT NULL DEFAULT 0,     -- سعر التوصيل قبل قاعدة المجاني
  free_delivery INTEGER NOT NULL DEFAULT 0,    -- 1 = تم تصفير التوصيل تلقائياً
  fee_override INTEGER,                        -- تعديل يدوي من الإدارة (NULL = تلقائي)

  -- الصورة الأصلية (Telegram file_id)
  photo_file_id TEXT,

  -- البديل
  alt_state   TEXT NOT NULL DEFAULT 'none'
              CHECK (alt_state IN ('none','proposed','approved','rejected','withdrawn')),
  alt_name    TEXT,
  alt_price   INTEGER,                         -- القيمة الجديدة للمنتجات (NULL = لم يتغير)
  alt_note    TEXT,
  alt_file_id TEXT,

  -- الإسناد للسائق + التتبع الحيّ لموقع السائق
  assigned_driver_id INTEGER REFERENCES drivers(id),
  assigned_at INTEGER,
  driver_lat REAL, driver_lng REAL, driver_loc_at INTEGER,

  -- تيليغرام
  tg_message_id INTEGER,
  tg_has_photo  INTEGER NOT NULL DEFAULT 0,
  tg_ok         INTEGER NOT NULL DEFAULT 0,

  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_status  ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_driver  ON orders(assigned_driver_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_phone   ON orders(customer_phone);
CREATE INDEX IF NOT EXISTS idx_orders_tgmsg   ON orders(tg_message_id);

CREATE TABLE IF NOT EXISTS order_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  actor      TEXT NOT NULL,                    -- customer | admin | telegram | system
  event      TEXT NOT NULL,
  detail     TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_order ON order_events(order_id);

-- تحديد المعدل (حماية من الإساءة)
CREATE TABLE IF NOT EXISTS rate_limits (
  k        TEXT PRIMARY KEY,
  n        INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);

-- الإعدادات الافتراضية (تُعدَّل من لوحة الإدارة)
INSERT OR IGNORE INTO settings(key,value) VALUES
 ('free_delivery_threshold','3000'),  -- 0 = معطّل
 ('center_lat','35.8667'),
 ('center_lng','2.0167'),
 ('base_fee','100'),
 ('per_km','30'),
 ('road_factor','1.3'),
 ('taxi_base','150'),
 ('taxi_per_km','40'),
 ('seat_base','50'),
 ('seat_per_km','15'),
 ('site_url','');

-- البرمانوس: قائمة سائقين الليل (4 مقاعد) — إعلان + انضمام بالسبق
CREATE TABLE IF NOT EXISTS bermanos_nights (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  status     TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open','full','closed')),
  announced_by TEXT  NOT NULL DEFAULT 'admin',      -- admin | auto (تجميد سائق)
  created_at INTEGER NOT NULL,
  closed_at  INTEGER
);
CREATE INDEX IF NOT EXISTS idx_bermanos_nights ON bermanos_nights(status, created_at);

CREATE TABLE IF NOT EXISTS bermanos_joins (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  night_id     INTEGER NOT NULL REFERENCES bermanos_nights(id) ON DELETE CASCADE,
  driver_id    INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  orders_taken INTEGER NOT NULL DEFAULT 0,        -- طلبيات السائق هذه الليلة (أولوية ×2)
  joined_at    INTEGER NOT NULL,
  UNIQUE(night_id, driver_id)
);
CREATE INDEX IF NOT EXISTS idx_bermanos_joins ON bermanos_joins(night_id, joined_at);

-- تقييمات الزبائن بعد التسليم (التعامل، السرعة، المطابقة)
CREATE TABLE IF NOT EXISTS driver_ratings (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  driver_id  INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
  manners    INTEGER NOT NULL CHECK (manners BETWEEN 1 AND 5),
  speed      INTEGER NOT NULL CHECK (speed BETWEEN 1 AND 5),
  item_match TEXT NOT NULL DEFAULT 'yes' CHECK (item_match IN ('yes','note')),
  comment    TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ratings_driver ON driver_ratings(driver_id);
