-- =====================================================================
--  migration-shops-promo-audit.sql
--  Theniet Go — «رواق المحلات» + «العروض الخاصة والرقابة الذكية على الأسعار»
-- ---------------------------------------------------------------------
--  يُشغَّل مرّة واحدة على قاعدة D1 الموجودة (wrangler d1 execute ... --file)
--  ملاحظة: SQLite/D1 لا يدعم ADD COLUMN IF NOT EXISTS — إن سبق تشغيله
--          فسيرجع خطأ «duplicate column name» وهو غير ضارّ (تجاهله).
-- =====================================================================

-- 1) 🏆 وسام الكأس الذهبية + الرسوم المدفوعة على العرض (لإرجاع رصيد Go) + سبب الإلغاء
ALTER TABLE shop_promos ADD COLUMN golden_cup    INTEGER NOT NULL DEFAULT 0;  -- 1 = سومة ممتازة (يمنحها المدير)
ALTER TABLE shop_promos ADD COLUMN paid_dzd      INTEGER NOT NULL DEFAULT 0;  -- الرسوم المدفوعة على العرض (دج)
ALTER TABLE shop_promos ADD COLUMN paid_phone    TEXT;                        -- هاتف محفظة صاحب المحل للإرجاع
ALTER TABLE shop_promos ADD COLUMN reject_reason TEXT;                        -- سبب الإلغاء (مثال: السعر غالي)

-- 2) 🏪 حقول توجيه طلبيات المحلات/العروض + الوضع المجاني/المدفوع
ALTER TABLE promo_orders ADD COLUMN shop_id      INTEGER;                     -- المحل صاحب العرض (go_partners.id)
ALTER TABLE promo_orders ADD COLUMN fulfillment  TEXT NOT NULL DEFAULT 'delivery'; -- delivery | pickup
ALTER TABLE promo_orders ADD COLUMN amount_dzd   INTEGER NOT NULL DEFAULT 0;  -- قيمة المعاملة (سعر العرض)
ALTER TABLE promo_orders ADD COLUMN routing_mode TEXT;                        -- free | paid
ALTER TABLE promo_orders ADD COLUMN shop_notified INTEGER NOT NULL DEFAULT 0; -- أُشعر صاحب المحل مباشرة؟

ALTER TABLE orders ADD COLUMN shop_id             INTEGER;                    -- المحل صاحب الطلبية إن وُجد
ALTER TABLE orders ADD COLUMN promo_id            INTEGER;                    -- العرض/المنتج المصدر
ALTER TABLE orders ADD COLUMN routing_mode        TEXT;                       -- free = مباشر · paid = عبر المدير
ALTER TABLE orders ADD COLUMN shop_owner_notified INTEGER NOT NULL DEFAULT 0; -- أُشعر صاحب المحل مباشرة؟

-- 3) 💵 رسوم نشر عرض التخفيض في الوضع المدفوع (0 = مجاني دائماً)
INSERT OR IGNORE INTO settings(key,value) VALUES ('promo_fee','0');

CREATE INDEX IF NOT EXISTS idx_promo_orders_shop ON promo_orders(shop_id, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_shop       ON orders(shop_id, created_at);
