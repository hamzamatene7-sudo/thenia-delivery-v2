-- =====================================================================
--  Theniet Go — ترحيل «المنظومة الإدارية والتشغيلية» (migration-full-system.sql)
--  التشغيل:  wrangler d1 execute thenia-db --remote --file=migration-full-system.sql
--  ملاحظة: جمل ALTER TABLE في آخر الملف (تفشل إن كان العمود موجوداً) حتى لا
--          توقف بقية الجمل عند إعادة التشغيل.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) الجداول المستعملة في worker.js وغير المعرّفة سابقاً
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS drivers (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT    NOT NULL,
  phone          TEXT    NOT NULL,
  role           TEXT    NOT NULL DEFAULT 'both' CHECK (role IN ('taxi','delivery','both')),
  pin_hash       TEXT    NOT NULL UNIQUE,
  is_active      INTEGER NOT NULL DEFAULT 1,
  is_online      INTEGER NOT NULL DEFAULT 0,
  active_service TEXT,
  online_until   INTEGER,
  last_seen_at   INTEGER,
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_drivers_pin ON drivers(pin_hash);

CREATE TABLE IF NOT EXISTS driver_shifts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id  INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  shift_date TEXT    NOT NULL,
  service    TEXT,
  status     TEXT    NOT NULL DEFAULT 'present' CHECK (status IN ('present','left','absent')),
  started_at INTEGER NOT NULL,
  ended_at   INTEGER,
  note       TEXT
);
CREATE INDEX IF NOT EXISTS idx_driver_shifts ON driver_shifts(driver_id, shift_date);

CREATE TABLE IF NOT EXISTS night_pools (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  from_name          TEXT    NOT NULL,
  to_name            TEXT    NOT NULL,
  pickup_label       TEXT,
  seat_price         INTEGER NOT NULL DEFAULT 0,
  target_seats       INTEGER NOT NULL DEFAULT 4,
  expires_at         INTEGER NOT NULL,
  status             TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open','ready','dispatched','expired','closed')),
  assigned_driver_id INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
  created_at         INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS night_pool_bookings (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  pool_id         INTEGER NOT NULL REFERENCES night_pools(id) ON DELETE CASCADE,
  customer_name   TEXT    NOT NULL,
  customer_phone  TEXT    NOT NULL,
  seats_requested INTEGER NOT NULL DEFAULT 1,
  status          TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','cancelled')),
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_npb ON night_pool_bookings(pool_id, status);

CREATE TABLE IF NOT EXISTS customer_ledger (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  phone      TEXT    NOT NULL,
  amount_dzd INTEGER NOT NULL,
  reason     TEXT,
  order_code TEXT,
  partner_id INTEGER,
  agent_id   INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ledger_phone ON customer_ledger(phone, id);

CREATE TABLE IF NOT EXISTS vip_catalog (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  kind      TEXT    NOT NULL CHECK (kind IN ('topup','internet','bundle')),
  provider  TEXT    NOT NULL,
  title     TEXT    NOT NULL,
  months    INTEGER,
  price_dzd INTEGER NOT NULL DEFAULT 0,
  active    INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS vip_orders (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  order_code     TEXT    NOT NULL UNIQUE,
  customer_phone TEXT    NOT NULL,
  catalog_id     INTEGER REFERENCES vip_catalog(id) ON DELETE SET NULL,
  target         TEXT    NOT NULL,
  price_dzd      INTEGER NOT NULL DEFAULT 0,
  status         TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','cancelled')),
  note           TEXT,
  created_at     INTEGER NOT NULL,
  done_at        INTEGER
);
CREATE INDEX IF NOT EXISTS idx_vip_orders ON vip_orders(status, id);

-- ---------------------------------------------------------------------
-- 2) العمّال (6 عمّال مناوبة ليلية) + جدول المناوبة بالتناوب
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS workers (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT    NOT NULL,
  phone        TEXT    NOT NULL,
  pin_hash     TEXT    UNIQUE,
  is_active    INTEGER NOT NULL DEFAULT 1,
  is_online    INTEGER NOT NULL DEFAULT 0,
  online_until INTEGER,
  last_seen_at INTEGER,
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_workers_pin ON workers(pin_hash);

CREATE TABLE IF NOT EXISTS worker_shifts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  worker_id  INTEGER NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
  shift_date TEXT    NOT NULL UNIQUE,
  source     TEXT    NOT NULL DEFAULT 'auto' CHECK (source IN ('auto','manual')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_worker_shifts ON worker_shifts(shift_date);

-- ---------------------------------------------------------------------
-- 3) مندوب «رصيد Go» + التحصيل الأسبوعي
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS go_agents (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT    NOT NULL UNIQUE,
  name       TEXT    NOT NULL,
  phone      TEXT,
  pin_hash   TEXT,
  is_active  INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS go_agent_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_id   INTEGER REFERENCES go_agents(id) ON DELETE SET NULL,
  kind       TEXT    NOT NULL DEFAULT 'topup' CHECK (kind IN ('topup','collect')),
  target     TEXT,
  phone      TEXT,
  shop_id    INTEGER REFERENCES go_partners(id) ON DELETE SET NULL,
  amount_dzd INTEGER NOT NULL DEFAULT 0,
  note       TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_log ON go_agent_log(agent_id, created_at);
CREATE TABLE IF NOT EXISTS weekly_collections (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id      INTEGER NOT NULL REFERENCES go_partners(id) ON DELETE CASCADE,
  amount_dzd   INTEGER NOT NULL DEFAULT 0,
  week_label   TEXT,
  agent_id     INTEGER REFERENCES go_agents(id) ON DELETE SET NULL,
  collected_at INTEGER NOT NULL,
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_weekly_collections ON weekly_collections(shop_id, collected_at);

-- ---------------------------------------------------------------------
-- 4) إعدادات جديدة
-- ---------------------------------------------------------------------
INSERT OR IGNORE INTO settings(key,value) VALUES
 ('publish_fee','100'),
 ('trial_days','7'),
 ('vip_month_price','1500'),
 ('admin_priority_secs','60');

-- ---------------------------------------------------------------------
-- 5) الأعمدة الجديدة (ALTER) — في آخر الملف
--    ملاحظة: SQLite لا يدعم ADD COLUMN IF NOT EXISTS، لذا تُنفَّذ مرة واحدة.
--    إن سبق تنفيذها ستظهر رسالة "duplicate column name" ويمكن تجاهلها.
-- ---------------------------------------------------------------------

-- orders: أسبقية المدير العام (60 ثانية) + العامل المناوب
ALTER TABLE orders ADD COLUMN admin_priority_until INTEGER;
ALTER TABLE orders ADD COLUMN admin_taken          INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN assigned_worker_id   INTEGER;
ALTER TABLE orders ADD COLUMN forwarded_at         INTEGER;

-- customers: محفظة «رصيد Go» + الأسبوع التجريبي + اشتراك VIP
ALTER TABLE customers ADD COLUMN balance_dzd      INTEGER NOT NULL DEFAULT 0;
ALTER TABLE customers ADD COLUMN held_dzd         INTEGER NOT NULL DEFAULT 0;
ALTER TABLE customers ADD COLUMN pin_hash         TEXT;
ALTER TABLE customers ADD COLUMN trial_started_at INTEGER;
ALTER TABLE customers ADD COLUMN vip_until        INTEGER;

-- go_partners: موقع المحل (GPS) + اسم الشارع + المستحق الأسبوعي
ALTER TABLE go_partners ADD COLUMN shop_lat          REAL;
ALTER TABLE go_partners ADD COLUMN shop_lng          REAL;
ALTER TABLE go_partners ADD COLUMN street            TEXT;
ALTER TABLE go_partners ADD COLUMN weekly_due_dzd    INTEGER NOT NULL DEFAULT 0;
ALTER TABLE go_partners ADD COLUMN last_collected_at INTEGER;

-- market_posts: قسم بيع السيارات والدراجات + التسعير الواقعي
ALTER TABLE market_posts ADD COLUMN sub_kind     TEXT;
ALTER TABLE market_posts ADD COLUMN car_year     INTEGER;
ALTER TABLE market_posts ADD COLUMN fuel         TEXT;
ALTER TABLE market_posts ADD COLUMN mileage_km   INTEGER;
ALTER TABLE market_posts ADD COLUMN body_state   TEXT;
ALTER TABLE market_posts ADD COLUMN bike_size    TEXT;
ALTER TABLE market_posts ADD COLUMN bike_type    TEXT;
ALTER TABLE market_posts ADD COLUMN asking_prev  INTEGER NOT NULL DEFAULT 0;
