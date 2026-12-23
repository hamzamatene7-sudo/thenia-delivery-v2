-- ترحيل: منصة العقارات والمحلات وكراء السيارات الذكية
-- التشغيل مرة واحدة:  wrangler d1 execute thenia-db --remote --file=./migration-estate-smart.sql
-- (إن وُجدت أعمدة مسبقاً سيظهر خطأ "duplicate column name" ويمكن تجاهله)

-- ===== properties: حقول ذكية حسب الفئة =====
ALTER TABLE properties ADD COLUMN floor TEXT;                    -- الطابق (سكن)
ALTER TABLE properties ADD COLUMN front_m REAL;                  -- طول الواجهة (م) للمحل
ALTER TABLE properties ADD COLUMN images_out TEXT;               -- صور الخارج JSON
ALTER TABLE properties ADD COLUMN car_model TEXT;                -- طراز السيارة
ALTER TABLE properties ADD COLUMN car_year INTEGER;              -- سنة الصنع
ALTER TABLE properties ADD COLUMN fuel TEXT;                     -- petrol | diesel
ALTER TABLE properties ADD COLUMN ac INTEGER NOT NULL DEFAULT 0; -- مكيّف
ALTER TABLE properties ADD COLUMN mileage_mode TEXT;             -- unlimited | limited
ALTER TABLE properties ADD COLUMN km_per_day INTEGER;            -- كم/يوم عند المحدود
ALTER TABLE properties ADD COLUMN min_age INTEGER;               -- السن الأدنى للسائق
ALTER TABLE properties ADD COLUMN min_license_years INTEGER;     -- أقدمية رخصة السياقة
ALTER TABLE properties ADD COLUMN caution_dzd INTEGER;           -- قيمة الضمان
ALTER TABLE properties ADD COLUMN available INTEGER NOT NULL DEFAULT 1; -- 🟢/🔴
ALTER TABLE properties ADD COLUMN owner_code TEXT;               -- كود بوابة المالك CAR-XXXX

-- ===== property_requests: طلب كراء سيارة + رخصة السياقة =====
ALTER TABLE property_requests ADD COLUMN car_days INTEGER;                          -- عدد أيام الكراء
ALTER TABLE property_requests ADD COLUMN license_fid TEXT;                          -- صورة رخصة السياقة (file_id)
ALTER TABLE property_requests ADD COLUMN booking_status TEXT NOT NULL DEFAULT 'new'; -- new | confirmed | declined

-- ===== إعداد عام: سعر الكيلومتر الإضافي المعتمد (دج/كم) =====
INSERT OR IGNORE INTO settings(key,value) VALUES ('km_extra_price','50');

-- ===== ضبط الصفوف القديمة =====
UPDATE properties SET available = 1 WHERE available IS NULL;
UPDATE properties SET ac = 0 WHERE ac IS NULL;
UPDATE property_requests SET booking_status = 'new' WHERE booking_status IS NULL;
