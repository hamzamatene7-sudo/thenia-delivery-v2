-- =====================================================================
--  ترحيل Theniet Go — شريط العروض المتحرك + نافذة الطلب الذكية
--  + الدفع المضمون برصيد Go + مهلة الحجز العادي (المؤقّت الزمني)
--  التشغيل:
--    wrangler d1 execute thenia-db --remote --file=migration-promo-carousel-go.sql
-- =====================================================================

-- ⏱ مهلة الحجز العادي (دقائق) يحدّدها صاحب المحل لطلبات الدفع النقدي
ALTER TABLE go_partners ADD COLUMN hold_minutes INTEGER NOT NULL DEFAULT 30;

-- 🧠 نافذة الطلب الذكية على عروض المحلات (استلام/توصيل + رصيد Go/نقداً)
ALTER TABLE promo_orders ADD COLUMN pay_mode TEXT NOT NULL DEFAULT 'cash';
ALTER TABLE promo_orders ADD COLUMN delivery_fee_dzd INTEGER NOT NULL DEFAULT 0;
ALTER TABLE promo_orders ADD COLUMN delivery_ordered INTEGER NOT NULL DEFAULT 0;
ALTER TABLE promo_orders ADD COLUMN delivery_order_code TEXT;
ALTER TABLE promo_orders ADD COLUMN go_paid_dzd INTEGER NOT NULL DEFAULT 0;
ALTER TABLE promo_orders ADD COLUMN custody_dzd INTEGER NOT NULL DEFAULT 0;
ALTER TABLE promo_orders ADD COLUMN hold_until INTEGER;
ALTER TABLE promo_orders ADD COLUMN hold_state TEXT NOT NULL DEFAULT 'none';

-- 🧠 نافذة الطلب الذكية على منشورات السوق
ALTER TABLE market_orders ADD COLUMN fulfillment TEXT NOT NULL DEFAULT 'delivery';
ALTER TABLE market_orders ADD COLUMN address TEXT;
ALTER TABLE market_orders ADD COLUMN amount_dzd INTEGER NOT NULL DEFAULT 0;
ALTER TABLE market_orders ADD COLUMN pay_mode TEXT NOT NULL DEFAULT 'cash';
ALTER TABLE market_orders ADD COLUMN delivery_fee_dzd INTEGER NOT NULL DEFAULT 0;
ALTER TABLE market_orders ADD COLUMN delivery_ordered INTEGER NOT NULL DEFAULT 0;
ALTER TABLE market_orders ADD COLUMN delivery_order_code TEXT;
ALTER TABLE market_orders ADD COLUMN go_paid_dzd INTEGER NOT NULL DEFAULT 0;
ALTER TABLE market_orders ADD COLUMN custody_dzd INTEGER NOT NULL DEFAULT 0;
ALTER TABLE market_orders ADD COLUMN hold_until INTEGER;
ALTER TABLE market_orders ADD COLUMN hold_state TEXT NOT NULL DEFAULT 'none';

-- 🏦 عهدة مقر Theniet Go (ماتن) — مبالغ السلع المدفوعة برصيد Go والمراد استلامها نقداً من المقر
CREATE TABLE IF NOT EXISTS go_custody (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  order_id INTEGER,
  shop_id INTEGER,
  shop_name TEXT,
  seller_phone TEXT,
  item_title TEXT,
  customer_name TEXT,
  customer_phone TEXT,
  amount_dzd INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','collected')),
  collected_at INTEGER,
  note TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_go_custody ON go_custody(status, created_at);
CREATE INDEX IF NOT EXISTS idx_promo_orders_hold ON promo_orders(hold_state, hold_until);

-- 🧠 إعدادات نافذة الطلب الذكية
INSERT OR IGNORE INTO settings(key,value) VALUES
 ('promo_delivery_fee','100'),
 ('promo_hold_minutes','30');
