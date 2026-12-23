-- ترحيل: 📡 «الرادار الذكي للبحث عن الأقرب» + 🤝 «سلفلي» + 💼 عمولة 20 دج + 📒 «سجل الديون والمستحقات»
-- التشغيل مرة واحدة:
--   wrangler d1 execute thenia-db --remote --file=./migration-radar-debts.sql
-- (إن وُجدت الأعمدة مسبقاً سيظهر خطأ "duplicate column name" ويمكن تجاهله)

-- ===== drivers: 📡 إحداثيات الرادار + 💼 محفظة العمولة + 📒 الديون =====
ALTER TABLE drivers ADD COLUMN wallet_dzd  INTEGER NOT NULL DEFAULT 0;  -- 💼 رصيد المحفظة التجارية للسائق (تُخصم منها عمولة الطلبية)
ALTER TABLE drivers ADD COLUMN debt_dzd    INTEGER NOT NULL DEFAULT 0;  -- 📒 دين مستحق للمنصة (سلفة سلفلي غير مسدّدة)
ALTER TABLE drivers ADD COLUMN salefni_at  INTEGER;                     -- 🤝 وقت آخر سلفة سلفلي
ALTER TABLE drivers ADD COLUMN last_lat    REAL;                        -- 📡 آخر إحداثيات معروفة (رادار الأقرب)
ALTER TABLE drivers ADD COLUMN last_lng    REAL;
ALTER TABLE drivers ADD COLUMN last_loc_at INTEGER;

-- ===== go_partners: 📒 دين سلفلي على المحل =====
ALTER TABLE go_partners ADD COLUMN debt_dzd INTEGER NOT NULL DEFAULT 0; -- 📒 دين مستحق للمنصة (سلفة سلفلي غير مسدّدة)

-- ===== 📒 دفتر حركات محفظة السائق (عمولات · سلف سلفلي · تسويات) =====
CREATE TABLE IF NOT EXISTS driver_ledger (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id  INTEGER NOT NULL,
  amount_dzd INTEGER NOT NULL DEFAULT 0,
  kind       TEXT    NOT NULL DEFAULT 'adjust',   -- commission | salefni | settle | adjust
  reason     TEXT,
  actor      TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_driver_ledger ON driver_ledger(driver_id, id);

-- ===== 📒 سجل تسوية الديون والمستحقات (تصفير دين حساب بعد الدفع الفعلي) =====
CREATE TABLE IF NOT EXISTS debt_settlements (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  account_kind TEXT    NOT NULL,                  -- driver | shop
  account_id   INTEGER NOT NULL,
  name         TEXT,
  phone        TEXT,
  amount_dzd   INTEGER NOT NULL DEFAULT 0,
  note         TEXT,
  actor        TEXT,
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_debt_settlements ON debt_settlements(account_kind, account_id);

-- ===== 🤝 ديون سلفلي على حسابات أصحاب سيارات الأجرة عبر الولايات (برقم الهاتف) =====
CREATE TABLE IF NOT EXISTS partner_debts (
  phone      TEXT PRIMARY KEY,
  name       TEXT,
  debt_dzd   INTEGER NOT NULL DEFAULT 0,
  salefni_at INTEGER,
  updated_at INTEGER NOT NULL
);

-- ===== إعدادات عمولة الطلبية + سلفلي (لا تُستبدل القيم الموجودة) =====
INSERT OR IGNORE INTO settings(key,value) VALUES ('driver_commission_dzd','20');   -- 💼 عمولة ثابتة على كل طلبية توصيل/طاكسي (الوضع المدفوع)
INSERT OR IGNORE INTO settings(key,value) VALUES ('salefni_amount_dzd','100');      -- 🤝 قيمة سلفة «سلفلي» القصوى (دج)
