-- ترحيل: محرك البحث الذكي الشامل + العدّاد التنازلي لعودة سيارة الكراء + زر «تم البيع (تباعت)»
-- التشغيل مرة واحدة:
--   wrangler d1 execute thenia-db --remote --file=./migration-search-timers.sql
-- (إن وُجدت الأعمدة مسبقاً سيظهر خطأ "duplicate column name" ويمكن تجاهله)

-- ===== properties: ⏳ وقت عودة سيارة الكراء (unix sec) للعدّاد التنازلي الحيّ =====
ALTER TABLE properties ADD COLUMN return_at INTEGER;

-- ===== market_posts: 🏷️ حالة البيع (1 = ✅ تم البيع / تباعت) =====
ALTER TABLE market_posts ADD COLUMN sold INTEGER NOT NULL DEFAULT 0;

-- ===== shop_promos: 🏷️ حالة البيع لعروض صاحب المحل (1 = ✅ تم البيع / تباعت) =====
ALTER TABLE shop_promos ADD COLUMN sold INTEGER NOT NULL DEFAULT 0;

-- ===== ضبط الصفوف القديمة =====
UPDATE market_posts SET sold = 0 WHERE sold IS NULL;
UPDATE shop_promos SET sold = 0 WHERE sold IS NULL;
UPDATE properties SET return_at = NULL WHERE return_at IS NOT NULL AND available = 1;

-- ===== فهارس مساعدة (بحث وتوفّر السيارات) =====
CREATE INDEX IF NOT EXISTS idx_props_return ON properties(kind, available, return_at);
CREATE INDEX IF NOT EXISTS idx_market_sold ON market_posts(status, active, sold, created_at);
CREATE INDEX IF NOT EXISTS idx_shop_promos_sold ON shop_promos(shop_id, sold, status, active);
