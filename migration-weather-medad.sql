-- =====================================================================
--  ترحيل: 🌤️ شريط الأحوال الجوية + 🌲 الحظيرة الوطنية المداد (عدسة الزوار) — Theniet Go
--  التشغيل:
--    wrangler d1 execute thenia-db --remote --file=./migration-weather-medad.sql
--  ملاحظة: كل الأوامر آمنة لإعادة التشغيل (IF NOT EXISTS).
--           شريط الأحوال الجوية يعمل عبر Open-Meteo من الواجهة مباشرة — بلا جدول،
--           لذا الترحيل هنا يقتصر على جدول صور الحظيرة الوطنية المداد.
-- =====================================================================

-- 🌲 جدول صور الحظيرة الوطنية المداد — عدسة الزوار
--   visitor_name = اسم صاحب الصورة (زائر) · caption = وصف قصير
--   images = صورة واحدة JSON (Telegram file_id)
--   status = pending (بانتظار اعتماد المدير) | approved (منشورة) | rejected (مرفوضة)
--   active = 1 ظاهرة في الواجهة · 0 محذوفة
CREATE TABLE IF NOT EXISTS elmedad_photos (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ref          TEXT    NOT NULL UNIQUE,          -- MED-XXXX
  visitor_name TEXT    NOT NULL,
  caption      TEXT,
  images       TEXT,
  status       TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  active       INTEGER NOT NULL DEFAULT 1,
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_elmedad_photos ON elmedad_photos(status, active, created_at);
