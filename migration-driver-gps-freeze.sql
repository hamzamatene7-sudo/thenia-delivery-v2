-- =====================================================================
-- ترحيل: إجبارية الـ GPS الحيّ للسائقين + التجميد التلقائي (GPS Auto-Freeze)
-- يطبَّق على قاعدة موجودة عند النشر التالي:
--   wrangler d1 execute thenia-db --remote --file=migration-driver-gps-freeze.sql
-- =====================================================================

-- ❄️ حقول التجميد التلقائي عند إغلاق/رفض الـ GPS أثناء العمل
ALTER TABLE drivers ADD COLUMN gps_frozen    INTEGER NOT NULL DEFAULT 0;
ALTER TABLE drivers ADD COLUMN gps_frozen_at INTEGER;

-- فهرس سريع لاستعلامات الرادار والتجميد
CREATE INDEX IF NOT EXISTS idx_drivers_gps ON drivers(gps_frozen, is_online);

-- تفريغ أي تجميد قديم (الحالة الابتدائية سليمة) — تتجدّد تلقائياً عند إرسال إحداثيات جديدة
UPDATE drivers SET gps_frozen = 0, gps_frozen_at = NULL WHERE gps_frozen <> 0;
