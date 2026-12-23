-- =====================================================================
--  ترحيل 19/12: «🌲 رحلات الحظيرة الوطنية المداد بالدور» + «✈️ رواق الوكالات السياحية»
--  + متطلبات فقاعة التثبيت الذكية (PWA) — يُشغّل على قاعدة D1 الحالية.
--  آمن لإعادة التشغيل (idempotent).
--  الأمر:  npx wrangler d1 execute <DB_NAME> --remote --file=migration-tourism-pwa.sql
-- =====================================================================

-- =====================================================================
--  🌲 رحلات الحظيرة الوطنية المداد بالدور (Queue Lock)
--  رحلة حافلة واحدة 'open' في نفس الوقت — من يمتلئ عدده أو ينتهي يُفتح الدور لمَن بعده
-- =====================================================================
CREATE TABLE IF NOT EXISTS medad_trips (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id    INTEGER NOT NULL REFERENCES bus_drivers(id) ON DELETE CASCADE,
  driver_code  TEXT    NOT NULL,                 -- BUS-XXXX أو MED-XXXX
  driver_name  TEXT    NOT NULL,
  price_dzd    INTEGER NOT NULL DEFAULT 0,
  family       INTEGER NOT NULL DEFAULT 0,       -- 1 = عائلية · 0 = عامة
  seats_total  INTEGER NOT NULL DEFAULT 0,
  seats_taken  INTEGER NOT NULL DEFAULT 0,
  depart_at    INTEGER,
  note         TEXT,
  status       TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open','full','done','cancelled')),
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_medad_trips ON medad_trips(status, created_at);

CREATE TABLE IF NOT EXISTS medad_trip_bookings (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  ref            TEXT    NOT NULL UNIQUE,        -- MDT-XXXX
  trip_id        INTEGER NOT NULL REFERENCES medad_trips(id) ON DELETE CASCADE,
  customer_name  TEXT    NOT NULL,
  customer_phone TEXT    NOT NULL,
  seats          INTEGER NOT NULL DEFAULT 1,
  price_dzd      INTEGER NOT NULL DEFAULT 0,
  status         TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','cancelled')),
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_medad_trip_bookings ON medad_trip_bookings(trip_id, status);

-- =====================================================================
--  ✈️ رواق الوكالات السياحية (Travel Agencies — AGY-XXXX)
-- =====================================================================
CREATE TABLE IF NOT EXISTS agencies (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT    NOT NULL UNIQUE,            -- AGY-XXXX
  name       TEXT    NOT NULL,
  phone      TEXT,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS agency_trips (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  agency_id        INTEGER NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  title            TEXT    NOT NULL,
  trip_type        TEXT    NOT NULL DEFAULT 'day' CHECK (trip_type IN ('day','week','hotel')),
  duration_label   TEXT,
  adult_price_dzd  INTEGER NOT NULL DEFAULT 0,
  child_price_dzd  INTEGER NOT NULL DEFAULT 0,
  meals            TEXT,                         -- CSV: breakfast,dinner,full
  images           TEXT,                         -- JSON (Telegram file_id) — حتى 4 صور
  details          TEXT,
  depart_at        INTEGER,
  status           TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  active           INTEGER NOT NULL DEFAULT 1,
  created_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agency_trips ON agency_trips(status, active);

CREATE TABLE IF NOT EXISTS agency_trip_bookings (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  ref            TEXT    NOT NULL UNIQUE,        -- AGB-XXXX
  trip_id        INTEGER NOT NULL REFERENCES agency_trips(id) ON DELETE CASCADE,
  customer_name  TEXT    NOT NULL,
  customer_phone TEXT    NOT NULL,
  adults         INTEGER NOT NULL DEFAULT 1,
  children       INTEGER NOT NULL DEFAULT 0,
  note           TEXT,
  status         TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','contacted','confirmed','cancelled')),
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agency_trip_bookings ON agency_trip_bookings(trip_id, status);

-- =====================================================================
--  ⚙️ إعدادات مكمّلة
-- =====================================================================
INSERT OR IGNORE INTO settings(key,value) VALUES ('agency_commission_pct','20');
