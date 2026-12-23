-- ترحيل الإضافات النهائية — Theniet Go
-- التشغيل:  wrangler d1 execute thenia-db --remote --file=migration-final-addons.sql
-- (آمن للتشغيل أكثر من مرة — كل الأوامر IF NOT EXISTS / INSERT OR IGNORE)

-- =====================================================================
--  🎁 1) وضع النشر المجاني / المدفوع
--     free_mode     : '1' مجاني · '0' مدفوع
--     free_sections : 'all' أو قائمة أقسام مفصولة بفاصلة: market,partner,estate
-- =====================================================================
INSERT OR IGNORE INTO settings(key,value) VALUES ('free_mode','0');
INSERT OR IGNORE INTO settings(key,value) VALUES ('free_sections','all');

-- =====================================================================
--  📸 2) مُصوّر المنصة المحترف (CAM-XXXX) + طلبات التصوير + صور المحلات
-- =====================================================================
CREATE TABLE IF NOT EXISTS cameraman (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT    NOT NULL UNIQUE,            -- CAM-XXXX
  name       TEXT    NOT NULL,
  phone      TEXT    NOT NULL,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS photo_requests (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant_name  TEXT,
  merchant_phone TEXT    NOT NULL,
  street         TEXT,
  lat            REAL,
  lng            REAL,
  note           TEXT,
  source         TEXT,                           -- market | estate | partner
  status         TEXT    NOT NULL DEFAULT 'new' CHECK (status IN ('new','done','cancelled')),
  cameraman_id   INTEGER REFERENCES cameraman(id) ON DELETE SET NULL,
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_photo_requests ON photo_requests(status, created_at);

CREATE TABLE IF NOT EXISTS shop_photos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id     INTEGER NOT NULL REFERENCES go_partners(id) ON DELETE CASCADE,
  images      TEXT    NOT NULL,                  -- صور JSON (Telegram file_id)
  uploaded_by TEXT,                              -- CAM-XXXX أو SHP-XXXX
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shop_photos ON shop_photos(shop_id, created_at);

-- =====================================================================
--  💊 3) الصيدليات المناوبة (PHM-XXXX)
-- =====================================================================
CREATE TABLE IF NOT EXISTS pharmacies (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  code         TEXT    NOT NULL UNIQUE,          -- PHM-XXXX
  name         TEXT    NOT NULL,
  phone        TEXT,
  street       TEXT,
  lat          REAL,
  lng          REAL,
  location_set INTEGER NOT NULL DEFAULT 0,
  on_duty      INTEGER NOT NULL DEFAULT 0,
  duty_end     INTEGER,
  active       INTEGER NOT NULL DEFAULT 1,
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pharmacies_duty ON pharmacies(on_duty, duty_end);

-- =====================================================================
--  🚌 4) الحافلات وسيارات الأجرة الجماعية بين الولايات (BUS-XXXX)
-- =====================================================================
CREATE TABLE IF NOT EXISTS bus_drivers (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  code         TEXT    NOT NULL UNIQUE,          -- BUS-XXXX
  name         TEXT    NOT NULL,
  phone        TEXT,
  vehicle_type TEXT    NOT NULL DEFAULT 'bus',   -- bus | taxi
  active       INTEGER NOT NULL DEFAULT 1,
  created_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bus_trips (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id    INTEGER NOT NULL REFERENCES bus_drivers(id) ON DELETE CASCADE,
  destination  TEXT    NOT NULL,
  vehicle_type TEXT    NOT NULL DEFAULT 'bus',
  depart_at    INTEGER,
  status       TEXT    NOT NULL DEFAULT 'ready' CHECK (status IN ('ready','departed','cancelled')),
  note         TEXT,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bus_trips_live ON bus_trips(status, depart_at);
