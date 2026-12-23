-- =====================================================================
--  ترحيل 19/12: «🚖 سيارات الأجرة عبر الولايات» + نظام الحظر الشامل
--  يُشغّل على قاعدة D1 الحالية (idempotent — يمكن إعادة تشغيله بأمان).
--  الأمر:  npx wrangler d1 execute <DB_NAME> --remote --file=migration-vtc58-blacklist.sql
-- =====================================================================

-- 🚖 عروض سيارات الأجرة عبر الولايات (الولايات الـ 58 + الدوائر) — ينشرها صاحب السيارة بنفسه
CREATE TABLE IF NOT EXISTS vtc_offers (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  code             TEXT    NOT NULL UNIQUE,       -- TXO-XXXX
  owner_name       TEXT    NOT NULL,
  owner_phone      TEXT    NOT NULL,
  wilaya           TEXT    NOT NULL,
  daira            TEXT,
  commune          TEXT,
  car_type         TEXT,
  car_model        TEXT,
  depart_place     TEXT,
  depart_time      TEXT,
  price_dzd        INTEGER NOT NULL DEFAULT 0,
  smoking          TEXT    NOT NULL DEFAULT 'no'  CHECK (smoking IN ('no','yes')),
  music            TEXT    NOT NULL DEFAULT 'none' CHECK (music IN ('none','calm')),
  ac               INTEGER NOT NULL DEFAULT 0,
  telegram_chat_id TEXT,
  active           INTEGER NOT NULL DEFAULT 1,
  created_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vtc_offers ON vtc_offers(active, wilaya);

-- 🎫 حجوزات سيارات الأجرة عبر الولايات (وساطة الإدارة — الأرقام لا تُكشف للزوار)
CREATE TABLE IF NOT EXISTS vtc_offer_bookings (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  ref             TEXT    NOT NULL UNIQUE,       -- TXB-XXXX
  offer_id        INTEGER REFERENCES vtc_offers(id) ON DELETE SET NULL,
  wilaya          TEXT,
  daira           TEXT,
  trip_mode       TEXT    NOT NULL DEFAULT 'oneway' CHECK (trip_mode IN ('oneway','full_day','stopover')),
  stopover_wilaya TEXT,
  customer_name   TEXT    NOT NULL,
  customer_phone  TEXT    NOT NULL,
  price_dzd       INTEGER NOT NULL DEFAULT 0,
  status          TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','notified','confirmed','cancelled')),
  notified_at     INTEGER,
  confirmed_at    INTEGER,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vtc_offer_bookings ON vtc_offer_bookings(status, created_at);

-- 🚫 الحظر الشامل عند إخلاف الوعد
CREATE TABLE IF NOT EXISTS blocked_users (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  phone      TEXT    NOT NULL UNIQUE,
  reason     TEXT    NOT NULL,
  section    TEXT,
  ref        TEXT,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_blocked_users ON blocked_users(active, phone);

-- ✍️ توضيحات/طلبات إعادة القبول
CREATE TABLE IF NOT EXISTS appeals (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  phone       TEXT    NOT NULL,
  name        TEXT,
  section     TEXT,
  reason_text TEXT    NOT NULL,
  status      TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at  INTEGER NOT NULL,
  decided_at  INTEGER
);
CREATE INDEX IF NOT EXISTS idx_appeals ON appeals(status, created_at);

-- ⚙️ إعدادات مكمّلة (بلا قيمة افتراضية إن كانت موجودة)
INSERT OR IGNORE INTO settings(key,value) VALUES ('taxi58_mode','1');
