-- =====================================================================
--  ترحيل: 🔑 استرجاع الكود المنسي (Forgot Code Recovery)
--          يصل الطلب فوراً للإدارة عند إدخال الشريك كوداً خاطئاً 3 مرات
--          أو ضغطه «🔑 نسيت كودي؟» في بوابة الدخول
--  التشغيل:
--    wrangler d1 execute thenia-db --remote --file=./migration-code-recovery.sql
-- =====================================================================

-- ===== 🔑 جدول طلبات استرجاع الكود =====
--   phone          = رقم الهاتف المُدخل من الشريك عند طلب الاسترجاع
--   code           = الكود الحقيقي المسجّل في قاعدة البيانات (عند المطابقة)
--   name           = اسم الشريك / المحل
--   kind           = نوع النشاط
--   specialization = التخصص (للمحلات)
--   matched        = 1 ⇒ تم العثور على حساب مطابق للرقم
--   handled        = 1 ⇒ أرسلت الإدارة الكود للشريك
CREATE TABLE IF NOT EXISTS code_recovery_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  code TEXT,
  name TEXT,
  kind TEXT,
  specialization TEXT,
  matched INTEGER NOT NULL DEFAULT 0,
  handled INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_code_recovery ON code_recovery_requests(handled, created_at);
