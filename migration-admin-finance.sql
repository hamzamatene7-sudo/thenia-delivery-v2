-- =====================================================================
--  ترحيل: 📊 المنظومة المالية والرقابية للمدير العام — Theniet Go
--   (مداخيل وتقسيم الأرباح · رقابة انضباط المشرفين · دليل الزبائن والشركاء)
--  التشغيل:
--    wrangler d1 execute thenia-db --remote --file=./migration-admin-finance.sql
--  ملاحظة: أوامر ALTER آمنة لإعادة التشغيل — قد تُظهر
--           "duplicate column name: ..." إذا كان العمود مضافاً مسبقاً،
--           ويمكن تجاهل هذا الخطأ بأمان (لا يضرّ بقية الملف).
-- =====================================================================

-- ===== 1) 🛡️ رقابة انضباط المشرفين — أعمدة جديدة على جدول supervisors =====
--   offline_strikes = عدد مرات الخروج/التأخر عن الرد (يُسجَّل تلقائياً)
--   frozen          = 1 ⇒ الحساب مجمّد تلقائياً (تجاوز حدّ الانضباط)
--   banned          = 1 ⇒ حظر نهائي يدوي من المدير العام
--   on_duty         = 1 ⇒ المشرف المناوب المنتظَر ردّه (يُحتسب عليه التأخر)
ALTER TABLE supervisors ADD COLUMN code            TEXT;
ALTER TABLE supervisors ADD COLUMN frozen          INTEGER NOT NULL DEFAULT 0;
ALTER TABLE supervisors ADD COLUMN banned          INTEGER NOT NULL DEFAULT 0;
ALTER TABLE supervisors ADD COLUMN on_duty         INTEGER NOT NULL DEFAULT 0;
ALTER TABLE supervisors ADD COLUMN offline_strikes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE supervisors ADD COLUMN last_strike_at  INTEGER;
ALTER TABLE supervisors ADD COLUMN last_reset_at   INTEGER;
ALTER TABLE supervisors ADD COLUMN note            TEXT;
CREATE INDEX IF NOT EXISTS idx_supervisors_state ON supervisors(active, frozen, banned);

-- ===== 2) 🛡️ وسم الطلبات التي احتُسبت على المشرف المناوب كـ«تأخر عن الرد» =====
--   strike_counted = 1 ⇒ تمّ احتساب هذه الطلبية مرّة واحدة فقط (منع التكرار)
ALTER TABLE orders ADD COLUMN strike_counted INTEGER NOT NULL DEFAULT 0;

-- ===== 3) 📆 قيود توزيع الأرباح اليومية (سجلّ رقابي يحفظه المدير العام) =====
CREATE TABLE IF NOT EXISTS finance_distributions (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  dist_date          TEXT    NOT NULL UNIQUE,     -- YYYY-MM-DD بتوقيت الجزائر
  total_revenue_dzd  INTEGER NOT NULL DEFAULT 0,  -- إجمالي أرباح المنصة لليوم
  manager_share_dzd  INTEGER NOT NULL DEFAULT 0,  -- حصة المدير العام (تُخصم أولاً)
  remaining_dzd      INTEGER NOT NULL DEFAULT 0,  -- المبلغ المتبقي بعد حصة المدير
  admins_count       INTEGER NOT NULL DEFAULT 0,  -- عدد المشرفين النشطين المنضبطين
  per_admin_dzd      INTEGER NOT NULL DEFAULT 0,  -- نصيب كل مشرف بالتساوي
  note               TEXT,
  created_at         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_finance_dist ON finance_distributions(dist_date);

-- ===== 4) ⚙️ مفاتيح الإعدادات المالية =====
INSERT OR IGNORE INTO settings(key,value) VALUES
 ('manager_share_dzd','3000'),        -- حصة المدير العام الثابتة يومياً (دج) — تُخصم أولاً
 ('delivery_commission_pct','20'),    -- عمولة المنصة على التوصيل السريع %
 ('estate_commission_pct','0'),       -- عمولة العقارات وكراء/بيع السيارات % (0 = عمولة العرض)
 ('market_commission_pct','0'),       -- عمولة رواق المنشورات % (0 = عمولة العرض)
 ('vip_share_pct','100'),             -- حصة المنصة من اشتراكات محلات VIP %
 ('strike_limit','3');                -- حدّ الانضباط: تجميد تلقائي عند تجاوزه
