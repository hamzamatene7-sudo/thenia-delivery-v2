-- Cloudflare D1 schema — توصيل ثنية الحد v2
-- التشغيل:  wrangler d1 execute thenia-db --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS neighborhoods (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  lat        REAL    NOT NULL,
  lng        REAL    NOT NULL,
  fee        INTEGER NOT NULL DEFAULT 0,      -- سعر التوصيل لهذا الحي (دج)
  active     INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS customers (
  phone           TEXT PRIMARY KEY,            -- 0XXXXXXXXX (المفتاح الأساسي)
  name            TEXT NOT NULL,
  neighborhood_id INTEGER REFERENCES neighborhoods(id) ON DELETE SET NULL,
  last_lat        REAL,
  last_lng        REAL,
  orders_count    INTEGER NOT NULL DEFAULT 0,
  balance_dzd     INTEGER NOT NULL DEFAULT 0,  -- محفظة «رصيد Go»
  held_dzd        INTEGER NOT NULL DEFAULT 0,  -- مبلغ محجوز لطلبات VIP
  pin_hash        TEXT,                        -- كود الحساب (يفعّله محل Theniet Go)
  trial_started_at INTEGER,                    -- بداية الأسبوع التجريبي المجاني (7 أيام)
  vip_until       INTEGER,                     -- نهاية اشتراك VIP للرقم
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL UNIQUE,          -- TH-101 ...
  track_token   TEXT NOT NULL,                 -- سر رابط التتبع
  service       TEXT NOT NULL CHECK (service IN ('delivery','parcel','taxi','seat')),
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','accepted','on_the_way','delivered','cancelled',
                                  'alt_proposed','alt_approved','alt_rejected')),
  customer_phone TEXT NOT NULL,
  customer_name  TEXT NOT NULL,
  seats          INTEGER NOT NULL DEFAULT 1,

  -- نقطة الاستلام / الانطلاق (اختيارية في التوصيل العادي)
  pickup_lat REAL, pickup_lng REAL, pickup_label TEXT,
  pickup_hood_id INTEGER,
  -- نقطة التسليم / الوجهة
  drop_lat REAL, drop_lng REAL, drop_label TEXT,
  drop_hood_id INTEGER,

  note TEXT NOT NULL DEFAULT '',

  -- التسعير
  items_total  INTEGER NOT NULL DEFAULT 0,     -- قيمة المنتجات
  fee_base     INTEGER NOT NULL DEFAULT 0,     -- سعر التوصيل قبل قاعدة المجاني
  free_delivery INTEGER NOT NULL DEFAULT 0,    -- 1 = تم تصفير التوصيل تلقائياً
  fee_override INTEGER,                        -- تعديل يدوي من الإدارة (NULL = تلقائي)

  -- الصورة الأصلية (Telegram file_id)
  photo_file_id TEXT,

  -- البديل
  alt_state   TEXT NOT NULL DEFAULT 'none'
              CHECK (alt_state IN ('none','proposed','approved','rejected','withdrawn')),
  alt_name    TEXT,
  alt_price   INTEGER,                         -- القيمة الجديدة للمنتجات (NULL = لم يتغير)
  alt_note    TEXT,
  alt_file_id TEXT,

  -- الإسناد للسائق + التتبع الحيّ لموقع السائق
  assigned_driver_id INTEGER REFERENCES drivers(id),
  assigned_at INTEGER,
  driver_lat REAL, driver_lng REAL, driver_loc_at INTEGER,

  -- تيليغرام
  tg_message_id INTEGER,
  tg_has_photo  INTEGER NOT NULL DEFAULT 0,
  tg_ok         INTEGER NOT NULL DEFAULT 0,

  -- 🛡️ أسبقية المدير العام (60 ثانية) + العامل المناوب
  admin_priority_until INTEGER,                       -- ينتهي عندها حق المدير الحصري
  admin_taken          INTEGER NOT NULL DEFAULT 0,    -- 1 = أخذها المدير بنفسه
  assigned_worker_id   INTEGER,                       -- العامل المناوب الذي حُوّلت إليه
  forwarded_at         INTEGER,                       -- وقت التحويل التلقائي للعامل

  -- 🏪 الطلبيات التجارية من أصحاب المحلات (SHP-XXXX) + موقع الزبون الدقيق
  shop_name      TEXT,                                -- اسم المحل صاحب الطلبية (pickup_label مصدره)
  item_type      TEXT,                                -- نوع الطلبية: food | clothes | goods
  customer_lat   REAL, customer_lng REAL,             -- موقع الزبون الدقيق (GPS من صفحة التتبع)
  customer_loc_at INTEGER,                            -- وقت مشاركة الزبون لموقعه
  strike_counted INTEGER NOT NULL DEFAULT 0,          -- 🛡️ 1 = احتُسبت على المشرف المناوب كـ«تأخر عن الرد»

  -- 🏪/🆓 توجيه الطلبيات: الوضع المجاني (مباشر لصاحب المحل) مقابل المدفوع (عبر المدير ثم المشرفين)
  shop_id             INTEGER,                        -- معرف المحل (go_partners.id) إن كانت الطلبية من محل
  promo_id            INTEGER,                        -- معرف العرض/المنتج الذي جاءت منه الطلبية (shop_promos.id)
  routing_mode        TEXT,                           -- free = مباشر · paid = عبر المدير العام ثم المشرفين
  shop_owner_notified INTEGER NOT NULL DEFAULT 0,     -- 1 = أُشعر صاحب المحل مباشرة (الوضع المجاني)

  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_status  ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_driver  ON orders(assigned_driver_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_phone   ON orders(customer_phone);
CREATE INDEX IF NOT EXISTS idx_orders_tgmsg   ON orders(tg_message_id);

CREATE TABLE IF NOT EXISTS order_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  actor      TEXT NOT NULL,                    -- customer | admin | telegram | system
  event      TEXT NOT NULL,
  detail     TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_order ON order_events(order_id);

-- تحديد المعدل (حماية من الإساءة)
CREATE TABLE IF NOT EXISTS rate_limits (
  k        TEXT PRIMARY KEY,
  n        INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);

-- الإعدادات الافتراضية (تُعدَّل من لوحة الإدارة)
INSERT OR IGNORE INTO settings(key,value) VALUES
 ('free_delivery_threshold','3000'),  -- 0 = معطّل
 ('center_lat','35.8667'),
 ('center_lng','2.0167'),
 ('base_fee','100'),
 ('per_km','30'),
 ('road_factor','1.3'),
 ('taxi_base','150'),
 ('taxi_per_km','40'),
 ('seat_base','50'),
 ('seat_per_km','15'),
 ('site_url','');

-- البرمانوس: قائمة سائقين الليل (4 مقاعد) — إعلان + انضمام بالسبق
CREATE TABLE IF NOT EXISTS bermanos_nights (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  status     TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open','full','closed')),
  announced_by TEXT  NOT NULL DEFAULT 'admin',      -- admin | auto (تجميد سائق)
  created_at INTEGER NOT NULL,
  closed_at  INTEGER
);
CREATE INDEX IF NOT EXISTS idx_bermanos_nights ON bermanos_nights(status, created_at);

CREATE TABLE IF NOT EXISTS bermanos_joins (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  night_id     INTEGER NOT NULL REFERENCES bermanos_nights(id) ON DELETE CASCADE,
  driver_id    INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  orders_taken INTEGER NOT NULL DEFAULT 0,        -- طلبيات السائق هذه الليلة (أولوية ×2)
  joined_at    INTEGER NOT NULL,
  UNIQUE(night_id, driver_id)
);
CREATE INDEX IF NOT EXISTS idx_bermanos_joins ON bermanos_joins(night_id, joined_at);

-- تقييمات الزبائن بعد التسليم (التعامل، السرعة، المطابقة)
CREATE TABLE IF NOT EXISTS driver_ratings (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  driver_id  INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
  manners    INTEGER NOT NULL CHECK (manners BETWEEN 1 AND 5),
  speed      INTEGER NOT NULL CHECK (speed BETWEEN 1 AND 5),
  item_match TEXT NOT NULL DEFAULT 'yes' CHECK (item_match IN ('yes','note')),
  comment    TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ratings_driver ON driver_ratings(driver_id);

-- 🎮 بلاي ستيشن: أجهزة + حجوزات + أسئلة الزبائن
CREATE TABLE IF NOT EXISTS ps_consoles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT NOT NULL,
  games TEXT NOT NULL DEFAULT '',
  price_hour INTEGER NOT NULL DEFAULT 200,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','busy','maintenance')),
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ps_bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,
  console_id INTEGER REFERENCES ps_consoles(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL, customer_phone TEXT NOT NULL,
  game TEXT, hours INTEGER NOT NULL DEFAULT 1, total INTEGER NOT NULL DEFAULT 0,
  fulfillment TEXT NOT NULL DEFAULT 'in_place',  -- in_place = في المحل · home = توصيل للمنزل
  address TEXT,                                  -- عنوان التوصيل للمنزل (إلزامي عند home)
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','done','cancelled')),
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ps_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_name TEXT NOT NULL, phone TEXT NOT NULL, question TEXT NOT NULL,
  answered INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);

-- 🏠 عقارات وكراء سيارات (MTN-XXXX) — منصة عرض بنظام الوساطة المحمي
--   contact_phone = رقم هاتف المالك (سري: لا يُكشف للزوّار إطلاقاً — للمدير فقط)
CREATE TABLE IF NOT EXISTS properties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('sale_home','rent_home','rent_shop','car_rent')),
  title TEXT NOT NULL, details TEXT,
  location_label TEXT,                          -- الموقع الدقيق في ثنية الحد
  -- سكن (بيع/كراء): المساحة · الغرف F2..F5/فيلا · الطابق · المرافق
  area_m2 INTEGER, rooms TEXT, floor TEXT,
  -- محل تجاري: طول الواجهة (م)
  front_m REAL,
  amenities TEXT,                               -- مرافق/تجهيزات JSON: ["water","electricity","gas","furnished","garage","shutter"]
  images TEXT,                                  -- صور الداخل JSON (Telegram file_id أو رابط)
  images_out TEXT,                              -- صور الخارج JSON
  map_lat REAL, map_lng REAL, map_url TEXT,     -- إحداثيات/رابط الخريطة
  -- كراء سيارة
  car_model TEXT, car_year INTEGER, fuel TEXT,  -- الطراز · السنة · الوقود (petrol/diesel)
  ac INTEGER NOT NULL DEFAULT 0,                -- مكيّف
  mileage_mode TEXT,                            -- unlimited | limited
  km_per_day INTEGER,                           -- الكيلومتراج المحدود (كم/يوم)
  min_age INTEGER, min_license_years INTEGER,   -- شروط الكراء
  caution_dzd INTEGER,                          -- قيمة الضمان
  available INTEGER NOT NULL DEFAULT 1,         -- 🟢 متاحة / 🔴 مكريّة حالياً
  return_at INTEGER,                            -- ⏳ وقت عودة سيارة الكراء (unix sec) — عدّاد تنازلي حيّ للزبائن
  owner_code TEXT,                              -- كود بوابة المالك (CAR-XXXX)
  price INTEGER NOT NULL DEFAULT 0,             -- سعر البيع/كراء الشهر/اليوم (دج)
  price_on_talk INTEGER NOT NULL DEFAULT 0,     -- 1 = 💬 السعر عند التحدث
  commission_dzd INTEGER NOT NULL DEFAULT 0,    -- عمولة المنصة المتفق عليها
  owner_name TEXT,                              -- سري: لا يُكشف للزوّار
  contact_phone TEXT NOT NULL,                  -- سري: هاتف المالك (للمدير فقط)
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending','approved','rejected')),
  active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS property_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  property_id INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL, phone TEXT NOT NULL, note TEXT,
  car_days INTEGER,                             -- عدد أيام الكراء (كراء سيارة)
  license_fid TEXT,                             -- صورة رخصة السياقة (file_id — للمدير فقط)
  booking_status TEXT NOT NULL DEFAULT 'new',   -- new | confirmed | declined
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','notified','closed')),
  owner_notified INTEGER NOT NULL DEFAULT 0,    -- هل أُشعر المالك (بدون كشف رقم الزبون)؟
  return_km INTEGER,                            -- ⏱ الكيلومترات المُدخلة عند الإرجاع
  extra_km INTEGER,                             -- 🚨 الكيلومترات الزائدة عن السقف المتفق
  extra_dzd INTEGER,                            -- 💰 المبلغ الإضافي المستحق (دج)
  returned_at INTEGER,                          -- 🏁 وقت الإرجاع الفعلي
  created_at INTEGER NOT NULL
);

-- 💳 محفظة رصيد Go (GO-XXXXXX) + طلبات الشحن
CREATE TABLE IF NOT EXISTS go_cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  phone TEXT, balance_dzd INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS go_topup_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card_code TEXT NOT NULL, phone TEXT NOT NULL, amount_dzd INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at INTEGER NOT NULL
);

-- 💰 تجميد مستحقات الإدارة 20% (تلقائي منتصف الليل)
CREATE TABLE IF NOT EXISTS driver_payouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  payout_date TEXT NOT NULL, dues_dzd INTEGER NOT NULL DEFAULT 0,
  orders_count INTEGER NOT NULL DEFAULT 0, frozen INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL,
  UNIQUE(driver_id, payout_date)
);

-- 👥 المشرفون (24/24) + 🛡️ رقابة الانضباط (offline_strikes · تجميد · حظر)
--   offline_strikes = عدد مرات الخروج/التأخر عن الرد (يُسجَّل تلقائياً عند تفويت الطلبات)
--   frozen          = 1 ⇒ الحساب مجمّد تلقائياً (تجاوز حدّ الانضباط) ويظهر تنبيه للمدير العام
--   banned          = 1 ⇒ حظر نهائي يدوي من المدير العام
--   on_duty         = 1 ⇒ المشرف المناوب المنتظَر ردّه (يُحتسب عليه التأخر تلقائياً)
CREATE TABLE IF NOT EXISTS supervisors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, phone TEXT NOT NULL,
  code TEXT,                                    -- كود المشرف (SVN-XXXX) اختياري
  active INTEGER NOT NULL DEFAULT 1,
  frozen INTEGER NOT NULL DEFAULT 0,            -- 1 = مجمّد تلقائياً
  banned INTEGER NOT NULL DEFAULT 0,            -- 1 = محظور يدوياً
  on_duty INTEGER NOT NULL DEFAULT 0,           -- 1 = مشرف مناوب الآن (الرد مطلوب منه)
  offline_strikes INTEGER NOT NULL DEFAULT 0,   -- عدد مرات الخروج/التأخر عن الرد
  last_strike_at INTEGER,                       -- وقت آخر تسجيل خروج/تأخر
  last_reset_at INTEGER,                        -- وقت آخر تصفير للعدّاد
  note TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_supervisors_state ON supervisors(active, frozen, banned);

-- 🛣️ النقل بين الولايات وسيارات الأجرة (Inter-Wilaya Taxi)
CREATE TABLE IF NOT EXISTS iw_routes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  wilaya TEXT NOT NULL,
  price_oneway INTEGER NOT NULL DEFAULT 0,
  price_round_quick INTEGER NOT NULL DEFAULT 0,
  price_round_wait INTEGER NOT NULL DEFAULT 0,
  meeting_point TEXT,
  depart_time TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS iw_taxies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  car TEXT NOT NULL DEFAULT '',
  telegram_chat_id TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS iw_bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,
  route_id INTEGER REFERENCES iw_routes(id) ON DELETE SET NULL,
  trip_type TEXT NOT NULL CHECK (trip_type IN ('oneway','round_quick','round_wait')),
  smoking TEXT NOT NULL DEFAULT 'no' CHECK (smoking IN ('no','yes')),
  music TEXT NOT NULL DEFAULT 'none' CHECK (music IN ('none','calm')),
  stopover TEXT,
  seats INTEGER NOT NULL DEFAULT 1,
  ac INTEGER NOT NULL DEFAULT 0,
  luggage INTEGER NOT NULL DEFAULT 0,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  price_dzd INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','assigned','done','cancelled')),
  assigned_taxi_id INTEGER REFERENCES iw_taxies(id),
  created_at INTEGER NOT NULL
);

-- 🚖 طاكسي خاص / VTC — أصحاب السيارات المعتمدون + حجوزات مع السائق
CREATE TABLE IF NOT EXISTS vtc_cars (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  car_model TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'comfort' CHECK (category IN ('eco','comfort','family')),
  ac INTEGER NOT NULL DEFAULT 1,
  music INTEGER NOT NULL DEFAULT 1,
  telegram_chat_id TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS vtc_bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,
  booking_type TEXT NOT NULL CHECK (booking_type IN ('oneway','round','full_day')),
  wait_hours INTEGER NOT NULL DEFAULT 0,
  dest_wilaya TEXT NOT NULL,
  depart_date TEXT NOT NULL,
  depart_time TEXT NOT NULL,
  origin_lat REAL, origin_lng REAL, origin_label TEXT,
  category TEXT NOT NULL DEFAULT 'comfort' CHECK (category IN ('eco','comfort','family')),
  ac INTEGER NOT NULL DEFAULT 1,
  music TEXT NOT NULL DEFAULT 'quiet' CHECK (music IN ('quiet','allowed')),
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  price_dzd INTEGER,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','confirmed','cancelled')),
  car_id INTEGER REFERENCES vtc_cars(id),
  confirmed_at INTEGER,
  created_at INTEGER NOT NULL
);

-- 🛍️ رواق المنشورات والسوق (MKT-XXXX) — بيع وشراء بين السكان بوساطة المنصة
--   seller_phone = رقم هاتف البائع (سري: لا يُكشف للمشترين إطلاقاً — للمدير فقط)
CREATE TABLE IF NOT EXISTS market_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL CHECK (category IN ('phones','furniture','vehicles','clothing','misc','animals')),
  title TEXT NOT NULL,
  details TEXT,
  item_condition TEXT NOT NULL DEFAULT 'used' CHECK (item_condition IN ('new','used')),
  price INTEGER NOT NULL DEFAULT 0,             -- السعر بالدج (0 = عند التحدث)
  price_on_talk INTEGER NOT NULL DEFAULT 0,     -- 1 = 💬 السعر عند التحدث
  -- 🐾 قسم بيع الحيوانات: نوع الحيوان + العمر + السلالة
  animal_type TEXT,                             -- نوع الحيوان (قطط/كلاب/أحصنة/طيور/مواشي...)
  animal_age TEXT,                              -- العمر (Age)
  animal_breed TEXT,                            -- السلالة (Breed)
  -- 📱 التوثيق الذكي للهواتف النقالة المستعملة (قسم الهواتف فقط)
  has_box INTEGER,                              -- 1 = تتوفّر علبة الهاتف الأصلية (الباطة) · 0 = بدون باطة
  proof_type TEXT,                              -- invoice = فاتورة شراء (الحالة أ) · idcard = بطاقة تعريف + سيلفي (الحالة ب)
  id_proof_image TEXT,                          -- صورة الوثيقة (file_id): فاتورة الشراء في الحالة (أ) أو بطاقة التعريف في الحالة (ب)
  seller_selfie_image TEXT,                     -- 🤳 صورة شخصية لوجه البائع (Selfie) — الحالة (ب) فقط
  -- 🚗 بيع سيارات ودراجات (قسم المركبات): النوع الفرعي + حقول خاصة
  sub_kind TEXT,                                -- car | moto | bike (فقط لقسم المركبات)
  car_year INTEGER,                             -- السنة (سيارة/دراجة نارية)
  fuel TEXT,                                    -- petrol | diesel (سيارة/دراجة نارية)
  mileage_km INTEGER,                           -- الكيلومتراج بالكم (سيارة/دراجة نارية)
  body_state TEXT,                              -- حالة الهيكل والضربات (شا فيها ضرابي / السبيغة)
  bike_size TEXT,                               -- مقاس العجلات (دراجة هوائية)
  bike_type TEXT,                               -- نوع الدراجة الهوائية
  asking_prev INTEGER NOT NULL DEFAULT 0,       -- 🤝 شحال عطاولو فيها (أعلى سومة وصلته)
  images TEXT,                                  -- صور السلعة من الهاتف JSON (Telegram file_id أو رابط) — حتى 4 صور
  seller_name TEXT,
  seller_phone TEXT NOT NULL,                   -- سري: هاتف البائع (للمدير فقط)
  place_street TEXT,                            -- 📍 اسم الشارع/الحي لمكان الاستلام (يُكشف للزبون في الوضع المجاني فقط)
  place_lat REAL,                               -- 📍 إحداثيات مكان الاستلام (GPS)
  place_lng REAL,
  commission_dzd INTEGER NOT NULL DEFAULT 0,    -- عمولة المنصة المتفق عليها
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  active INTEGER NOT NULL DEFAULT 1,
  sold INTEGER NOT NULL DEFAULT 0,              -- 🏷️ 1 = ✅ تم البيع (تباعت) — يُخفى زرّ الشراء
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_market_posts ON market_posts(status, active, created_at);

-- طلبات المشترين على منشورات السوق (اسم ورقم المشتري سريّان لدى الإدارة)
CREATE TABLE IF NOT EXISTS market_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER REFERENCES market_posts(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,                          -- سري: هاتف المشتري (للمدير فقط)
  note TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','closed')),
  owner_notified INTEGER NOT NULL DEFAULT 0,    -- هل أُشعر البائع (بدون كشف رقم المشتري)؟
  -- 🧠 نافذة الطلب الذكية: استلام/توصيل + الدفع برصيد Go أو نقداً بمهلة
  fulfillment TEXT NOT NULL DEFAULT 'delivery', -- delivery = توصيل لباب المنزل · pickup = استلام مباشر
  address TEXT,                                 -- عنوان التوصيل (عند اختيار التوصيل)
  amount_dzd INTEGER NOT NULL DEFAULT 0,        -- 💰 قيمة الغرض (سعر المنشور)
  pay_mode TEXT NOT NULL DEFAULT 'cash',        -- go = الدفع المضمون برصيد Go · cash = طلب عادي (نقداً)
  delivery_fee_dzd INTEGER NOT NULL DEFAULT 0,  -- رسوم التوصيل (100 دج عند التوصيل · 0 عند الاستلام)
  delivery_ordered INTEGER NOT NULL DEFAULT 0,  -- 1 = أُنشئت طلبية توصيل تلقائية بخصم رصيد Go
  delivery_order_code TEXT,                     -- كود طلبية التوصيل المُنشأة (TH-XXX)
  go_paid_dzd INTEGER NOT NULL DEFAULT 0,       -- 💳 المبلغ المخصوم من رصيد Go (سعر السلعة)
  custody_dzd INTEGER NOT NULL DEFAULT 0,       -- 🏦 المبلغ المسجّل في عهدة مقر Theniet Go (استلام + دفع Go)
  hold_until INTEGER,                           -- ⏱ نهاية مهلة الحجز العادي (unix sec) — يُلغى تلقائياً بعدها
  hold_state TEXT NOT NULL DEFAULT 'none',      -- none | active | expired | confirmed | cancelled
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_market_orders ON market_orders(post_id, created_at);

-- عمولة المنصة الافتراضية على منشورات السوق (تُعدَّل من لوحة الإدارة)
INSERT OR IGNORE INTO settings(key,value) VALUES ('market_commission','0');

-- 👑 محلات VIP وعروض التخفيضات (PROMO) — Theniet Go
--  go_partners = المحلات المتعاقدة (كود دخول صاحب المحل SHP-XXXX)
--  is_vip = 1 ⇒ اشتراك VIP مفعّل (يظهر قسم عروضه في واجهة VIP الرئيسية)
CREATE TABLE IF NOT EXISTS go_partners (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT UNIQUE,                              -- كود دخول صاحب المحل SHP-XXXX
  name TEXT NOT NULL,
  area TEXT,
  pin_hash TEXT,
  quota_dzd INTEGER NOT NULL DEFAULT 0,
  discount_pct INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  is_vip INTEGER NOT NULL DEFAULT 0,            -- 1 = مشترك في باقة VIP للمحلات
  shop_lat REAL,                                -- إحداثيات المحل (GPS)
  shop_lng REAL,
  street TEXT,                                  -- اسم الشارع والحي في ثنية الحد
  owner_name TEXT,                              -- الاسم واللقب لصاحب المحل
  phone TEXT,                                   -- هاتف صاحب المحل
  specialization TEXT,                          -- 🤝 تخصص المحل (من قائمة تخصصات ثنية الحد)
  frozen INTEGER NOT NULL DEFAULT 0,            -- ❄️ 1 = حساب مجمّد (منع الدخول والنشر)
  frozen_reason TEXT,                           -- سبب التجميد (يُعرض لصاحب الحساب)
  profile_set INTEGER NOT NULL DEFAULT 0,       -- 1 = أكمل ملفه (يُطلب مرة واحدة فقط)
  logo_file_id TEXT,                            -- 🎨 شعار المحل الذي رفعه البائع (Telegram file_id) — بديل الشعار الافتراضي
  weekly_due_dzd INTEGER NOT NULL DEFAULT 0,    -- المستحق الأسبوعي على المحل
  last_collected_at INTEGER,                    -- آخر تحصيل أسبوعي مؤكد
  hold_minutes INTEGER NOT NULL DEFAULT 30,     -- ⏱ مهلة الحجز العادي (دقائق) يحدّدها صاحب المحل للطلبات النقدية
  cgo_code TEXT,                                -- 💼 كود محفظة التجار C.Go (CGO-XXXX)
  cgo_balance_dzd INTEGER NOT NULL DEFAULT 0,   -- 💼 رصيد C.Go التجاري (للاشتراكات والترويج فقط)
  sub_expires_at INTEGER,                       -- 💼 تاريخ انتهاء اشتراك المحل (تجاري)
  success_orders INTEGER NOT NULL DEFAULT 0,    -- 💼 عدّاد الطلبيات الناجحة (لميزة C.Go Bonus كل 10)
  debt_dzd INTEGER NOT NULL DEFAULT 0,          -- 📒 دين مستحق للمنصة (سلفة سلفلي غير مسدّدة)
  created_at INTEGER NOT NULL
);

-- =====================================================================
--  🤝 التسجيل الذاتي «ادخل معنا» — التسجيل الذاتي والحصول على الكود فوراً
--  كل متقدّم يختار نوع نشاطه فيحصل فوراً على كود فريد حسب تخصصه:
--   MKT- بائع الرواق · SHP- محل/بيتزيريا · DRV- سائق توصيل · TAX- طاكسي ولايات
--   EST- عقار/كراء سيارات · PHM- صيدلية · BUS- حافلة نقل · AGY- وكالة سياحية · CAM- مصوّر محترف
-- =====================================================================
CREATE TABLE IF NOT EXISTS partner_signups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,                           -- نوع النشاط (market_seller/shop/delivery/taxi/estate/pharmacy/bus/agency/cameraman)
  prefix TEXT NOT NULL,                         -- بادئة الكود (MKT/SHP/DRV/TAX/EST/PHM/BUS/AGY/CAM)
  code TEXT NOT NULL UNIQUE,                    -- الكود الفريد الصادر فوراً (PREFIX-XXXX)
  name TEXT NOT NULL,                           -- الاسم واللقب
  phone TEXT NOT NULL,                          -- رقم الهاتف (إجباري للجميع)
  area TEXT,                                    -- الحي / المدينة
  street TEXT,                                  -- اسم الشارع (للأنشطة الثابتة)
  lat REAL,                                     -- إحداثيات GPS (إجبارية للأنشطة الثابتة فقط)
  lng REAL,
  specialization TEXT,                          -- تخصص المحل (لنشاط «صاحب محل / بيتزيريا»)
  logo_file_id TEXT,                            -- 🎨 شعار البائع/المحل (Telegram file_id) — بديل الشعار الافتراضي
  note TEXT,
  source TEXT,                                  -- مصدر التسجيل (index/partner/market)
  frozen INTEGER NOT NULL DEFAULT 0,            -- ❄️ 1 = حساب مجمّد
  frozen_reason TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  sub_expires_at INTEGER,                       -- 💼 تاريخ انتهاء اشتراك الشريك (epoch) — يُستعمل في القفل الذكي
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_partner_signups ON partner_signups(kind, frozen, created_at);

-- =====================================================================
--  🔑 طلبات استرجاع الكود المنسي (Forgot Code Recovery)
--  يصل الطلب فوراً للإدارة عند إدخال الشريك كوداً خاطئاً 3 مرات أو ضغطه «🔑 نسيت كودي؟»
-- =====================================================================
CREATE TABLE IF NOT EXISTS code_recovery_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,                -- رقم الهاتف المُدخل من الشريك عند طلب الاسترجاع
  code TEXT,                          -- الكود الحقيقي المسجّل في قاعدة البيانات (عند المطابقة)
  name TEXT,                          -- اسم الشريك / المحل
  kind TEXT,                          -- نوع النشاط
  specialization TEXT,                -- التخصص (للمحلات)
  matched INTEGER NOT NULL DEFAULT 0, -- 1 = تم العثور على حساب مطابق للرقم
  handled INTEGER NOT NULL DEFAULT 0, -- 1 = أرسلت الإدارة الكود للشريك
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_code_recovery ON code_recovery_requests(handled, created_at);

-- 💳 باقات الاشتراك وموقع مكتب Theniet Go (تُضبط من لوحة الإدارة)
INSERT OR IGNORE INTO settings(key,value) VALUES
 ('sub_price_once','100'),    -- سعر المرة الواحدة (دج)
 ('sub_price_month','1000'),  -- سعر اشتراك شهر واحد (دج)
 ('sub_price_6m','5000'),     -- سعر اشتراك 6 أشهر (دج)
 ('sub_price_year','9000'),   -- سعر اشتراك سنة كاملة (دج)
 ('go_office_lat','35.8667'), -- إحداثيات موقع مكتب Theniet Go (lat)
 ('go_office_lng','2.0167'),  -- إحداثيات موقع مكتب Theniet Go (lng)
 ('go_office_link',''),       -- رابط موقع المكتب على الخريطة (اختياري)
 ('go_office_name','مكتب Theniet Go — ثنية الحد');  -- اسم نقطة/مكتب Theniet Go

-- عروض التخفيضات (PROMO) لمحلات VIP — قدّمها صاحب المحل وتُنشر بعد اعتماد الإدارة
CREATE TABLE IF NOT EXISTS shop_promos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,
  shop_id INTEGER REFERENCES go_partners(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  details TEXT,
  old_price INTEGER NOT NULL DEFAULT 0,         -- السعر الأصلي
  promo_price INTEGER NOT NULL DEFAULT 0,       -- سعر التخفيض
  discount_pct INTEGER NOT NULL DEFAULT 0,      -- نسبة الخصم المحسوبة
  images TEXT,                                  -- صور السلعة JSON (Telegram file_id) حتى 4 صور
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  active INTEGER NOT NULL DEFAULT 1,
  golden_cup INTEGER NOT NULL DEFAULT 0,        -- 🏆 1 = كأس ذهبية (سومة ممتازة) يمنحها المدير العام
  sold INTEGER NOT NULL DEFAULT 0,              -- 🏷️ 1 = ✅ تم البيع (تباعت) — يُخفي زرّ الطلب ويعرض شريط «تم البيع»
  paid_dzd INTEGER NOT NULL DEFAULT 0,          -- 💵 الرسوم المدفوعة على هذا العرض (تُرجَع لرصيد Go عند إلغائه)
  paid_phone TEXT,                              -- هاتف محفظة صاحب المحل (لإرجاع الرصيد عند إلغاء العرض)
  reject_reason TEXT,                           -- سبب الإلغاء (مثال: السعر غالي)
  audience TEXT NOT NULL DEFAULT 'public',      -- 🌍 public = يراه كل الزوار · 🔒 followers = تخفيض حصري لمتابعي المحل
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shop_promos ON shop_promos(status, active, created_at);

-- طلبات الزبائن على عروض VIP (اسم ورقم الزبون سريّان لدى الإدارة فقط)
CREATE TABLE IF NOT EXISTS promo_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  promo_id INTEGER REFERENCES shop_promos(id) ON DELETE SET NULL,
  shop_id INTEGER,                              -- 🏪 المحل صاحب العرض (go_partners.id)
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,                          -- سري: هاتف الزبون (للمدير فقط)
  address TEXT,
  fulfillment TEXT NOT NULL DEFAULT 'delivery', -- delivery = مع التوصيل · pickup = استلام من المحل
  amount_dzd INTEGER NOT NULL DEFAULT 0,        -- 💰 قيمة المعاملة (سعر العرض)
  routing_mode TEXT,                            -- free = مباشر لصاحب المحل · paid = عبر الإدارة
  shop_notified INTEGER NOT NULL DEFAULT 0,     -- 1 = أُشعر صاحب المحل مباشرة (الوضع المجاني)
  -- 🧠 نافذة الطلب الذكية: الدفع المضمون برصيد Go أو طلب عادي نقداً بمهلة زمنية
  pay_mode TEXT NOT NULL DEFAULT 'cash',        -- go = الدفع المضمون برصيد Go · cash = طلب عادي (نقداً)
  delivery_fee_dzd INTEGER NOT NULL DEFAULT 0,  -- رسوم التوصيل (100 دج عند التوصيل · 0 عند الاستلام)
  delivery_ordered INTEGER NOT NULL DEFAULT 0,  -- 1 = أُنشئت طلبية توصيل تلقائية بخصم رصيد Go
  delivery_order_code TEXT,                     -- كود طلبية التوصيل المُنشأة (TH-XXX)
  go_paid_dzd INTEGER NOT NULL DEFAULT 0,       -- 💳 المبلغ المخصوم من رصيد Go
  custody_dzd INTEGER NOT NULL DEFAULT 0,       -- 🏦 المبلغ المسجّل في عهدة مقر Theniet Go (استلام + دفع Go)
  hold_until INTEGER,                           -- ⏱ نهاية مهلة الحجز العادي (unix sec) — يُلغى تلقائياً بعدها
  hold_state TEXT NOT NULL DEFAULT 'none',      -- none | active | expired | confirmed | cancelled
  note TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','closed')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_promo_orders ON promo_orders(promo_id, created_at);
CREATE INDEX IF NOT EXISTS idx_promo_orders_hold ON promo_orders(hold_state, hold_until);

-- 🏦 عهدة مقر Theniet Go (ماتن) — مبالغ السلع المدفوعة برصيد Go والمراد استلامها نقداً من المقر
CREATE TABLE IF NOT EXISTS go_custody (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,                           -- promo = عرض محل · market = منشور سوق
  order_id INTEGER,                             -- promo_orders.id / market_orders.id
  shop_id INTEGER,                              -- go_partners.id (قد يكون NULL لمنشور سوق)
  shop_name TEXT,
  seller_phone TEXT,
  item_title TEXT,
  customer_name TEXT,
  customer_phone TEXT,
  amount_dzd INTEGER NOT NULL DEFAULT 0,        -- المبلغ المستحق لصاحب المحل/البائع
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','collected')),
  collected_at INTEGER,                         -- وقت استلام المبلغ نقداً من المقر
  note TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_go_custody ON go_custody(status, created_at);

-- 🧠 إعدادات نافذة الطلب الذكية (رسوم التوصيل + المهلة الافتراضية للحجز العادي)
INSERT OR IGNORE INTO settings(key,value) VALUES
 ('promo_delivery_fee','100'),   -- رسوم التوصيل لباب المنزل (دج)
 ('promo_hold_minutes','30');    -- المهلة الافتراضية للحجز العادي (دقائق)

-- طلبات اشتراك VIP من أصحاب المحلات (ترسلها البوابة للإدارة لتفعيل الاشتراك)
CREATE TABLE IF NOT EXISTS shop_vip_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id INTEGER REFERENCES go_partners(id) ON DELETE SET NULL,
  shop_name TEXT,
  shop_ref TEXT,
  phone TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shop_vip_requests ON shop_vip_requests(status, created_at);

-- =====================================================================
--  🆕 الجداول الأساسية المستعملة في worker.js (السائقون · الشفتات · التجميع الليلي · سجل الرصيد · VIP)
-- =====================================================================

-- 🛵 السائقون (يدخلون بالكود فقط — لا حساب ولا كلمة سر)
CREATE TABLE IF NOT EXISTS drivers (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT    NOT NULL,
  phone          TEXT    NOT NULL,
  role           TEXT    NOT NULL DEFAULT 'both' CHECK (role IN ('taxi','delivery','both')),
  pin_hash       TEXT    NOT NULL UNIQUE,
  is_active      INTEGER NOT NULL DEFAULT 1,
  is_online      INTEGER NOT NULL DEFAULT 0,
  active_service TEXT,                          -- taxi | delivery | both (وقت التواجد)
  online_until   INTEGER,
  last_seen_at   INTEGER,
  wallet_dzd     INTEGER NOT NULL DEFAULT 0,    -- 💼 رصيد المحفظة التجارية للسائق (تُخصم منها عمولة الطلبية في الوضع المدفوع)
  debt_dzd       INTEGER NOT NULL DEFAULT 0,    -- 📒 دين مستحق للمنصة (سلفة سلفلي غير مسدّدة)
  salefni_at     INTEGER,                       -- 🤝 آخر مرة أخذ فيها السائق سلفة «سلفلي»
  last_lat       REAL,                          -- 📡 آخر إحداثيات معروفة للسائق (لرادار البحث الذكي عن الأقرب)
  last_lng       REAL,
  last_loc_at    INTEGER,
  gps_frozen     INTEGER NOT NULL DEFAULT 0,    -- ❄️ إجبارية GPS: تجميد تلقائي عند إغلاق/رفض الموقع أثناء الأونلاين
  gps_frozen_at  INTEGER,                       -- وقت التجميد التلقائي (لعرضه في لوحة الإدارة)
  sub_expires_at INTEGER,                       -- 💳 تاريخ انتهاء اشتراك السائق (نظام الاشتراك المدفوع)
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_drivers_pin ON drivers(pin_hash);
CREATE INDEX IF NOT EXISTS idx_drivers_gps ON drivers(gps_frozen, is_online);

-- 📒 دفتر حركات محفظة السائق (عمولات · سلف سلفلي · تسويات)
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

-- 📒 سجل تسوية الديون والمستحقات (تصفير دين حساب بعد الدفع الفعلي)
CREATE TABLE IF NOT EXISTS debt_settlements (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  account_kind TEXT   NOT NULL,                   -- driver | shop
  account_id  INTEGER NOT NULL,
  name        TEXT,
  phone       TEXT,
  amount_dzd  INTEGER NOT NULL DEFAULT 0,
  note        TEXT,
  actor       TEXT,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_debt_settlements ON debt_settlements(account_kind, account_id);

-- 🤝 ديون سلفلي على حسابات أصحاب سيارات الأجرة عبر الولايات (تُعرَّف برقم الهاتف)
CREATE TABLE IF NOT EXISTS partner_debts (
  phone      TEXT PRIMARY KEY,                  -- رقم هاتف صاحب السيارة (0XXXXXXXXX)
  name       TEXT,
  debt_dzd   INTEGER NOT NULL DEFAULT 0,        -- 📒 دين سلفلي مستحق للمنصة (غير مسدّد)
  salefni_at INTEGER,                           -- 🤝 وقت آخر سلفة سلفلي
  updated_at INTEGER NOT NULL
);

-- 🕒 سجل حضور/غياب السائقين اليومي
CREATE TABLE IF NOT EXISTS driver_shifts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id  INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  shift_date TEXT    NOT NULL,
  service    TEXT,
  status     TEXT    NOT NULL DEFAULT 'present' CHECK (status IN ('present','left','absent')),
  started_at INTEGER NOT NULL,
  ended_at   INTEGER,
  note       TEXT
);
CREATE INDEX IF NOT EXISTS idx_driver_shifts ON driver_shifts(driver_id, shift_date);

-- 🚐 التجميع الليلي (مقاعد مشتركة بين الركاب)
CREATE TABLE IF NOT EXISTS night_pools (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  from_name          TEXT    NOT NULL,
  to_name            TEXT    NOT NULL,
  pickup_label       TEXT,
  seat_price         INTEGER NOT NULL DEFAULT 0,
  target_seats       INTEGER NOT NULL DEFAULT 4,
  expires_at         INTEGER NOT NULL,
  status             TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open','ready','dispatched','expired','closed')),
  assigned_driver_id INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
  created_at         INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS night_pool_bookings (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  pool_id         INTEGER NOT NULL REFERENCES night_pools(id) ON DELETE CASCADE,
  customer_name   TEXT    NOT NULL,
  customer_phone  TEXT    NOT NULL,
  seats_requested INTEGER NOT NULL DEFAULT 1,
  status          TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','cancelled')),
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_npb ON night_pool_bookings(pool_id, status);

-- 💳 سجل حركة محفظة «رصيد Go» (إضافة/خصم)
CREATE TABLE IF NOT EXISTS customer_ledger (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  phone      TEXT    NOT NULL,
  amount_dzd INTEGER NOT NULL,                  -- موجب = إضافة · سالب = خصم
  reason     TEXT,
  order_code TEXT,
  partner_id INTEGER,
  agent_id   INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ledger_phone ON customer_ledger(phone, id);

-- ⭐ كتالوج خدمات VIP (تعبئة رصيد · أنترنت · باقات)
CREATE TABLE IF NOT EXISTS vip_catalog (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  kind      TEXT    NOT NULL CHECK (kind IN ('topup','internet','bundle')),
  provider  TEXT    NOT NULL,
  title     TEXT    NOT NULL,
  months    INTEGER,
  price_dzd INTEGER NOT NULL DEFAULT 0,
  active    INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS vip_orders (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  order_code     TEXT    NOT NULL UNIQUE,
  customer_phone TEXT    NOT NULL,
  catalog_id     INTEGER REFERENCES vip_catalog(id) ON DELETE SET NULL,
  target         TEXT    NOT NULL,
  price_dzd      INTEGER NOT NULL DEFAULT 0,
  status         TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','cancelled')),
  note           TEXT,
  created_at     INTEGER NOT NULL,
  done_at        INTEGER
);
CREATE INDEX IF NOT EXISTS idx_vip_orders ON vip_orders(status, id);

-- =====================================================================
--  🛡️ 1+2) أسبقية المدير العام (60 ثانية) + عمّال المناوبة الليلية (6 عمّال)
--  (أعمدة orders: admin_priority_until · admin_taken · assigned_worker_id · forwarded_at — معرّفة أعلاه)
-- =====================================================================

-- 👷 عمّال المناوبة الليلية — عددهم 6، يدخلون بكود تمنحه الإدارة
CREATE TABLE IF NOT EXISTS workers (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT    NOT NULL,
  phone        TEXT    NOT NULL,
  pin_hash     TEXT    UNIQUE,
  is_active    INTEGER NOT NULL DEFAULT 1,
  is_online    INTEGER NOT NULL DEFAULT 0,
  online_until INTEGER,
  last_seen_at INTEGER,
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_workers_pin ON workers(pin_hash);

-- 📅 جدول المناوبة الليلية بالتناوب: عامل واحد فقط لكل ليلة
CREATE TABLE IF NOT EXISTS worker_shifts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  worker_id  INTEGER NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
  shift_date TEXT    NOT NULL UNIQUE,           -- YYYY-MM-DD (توقيت الجزائر)
  source     TEXT    NOT NULL DEFAULT 'auto' CHECK (source IN ('auto','manual')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_worker_shifts ON worker_shifts(shift_date);

-- =====================================================================
--  💰 3) مندوب «رصيد Go» والتحصيل الأسبوعي من المحلات
-- =====================================================================

-- 🧑💼 مندوب رصيد Go (يدخل بكود تمنحه الإدارة)
CREATE TABLE IF NOT EXISTS go_agents (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT    NOT NULL UNIQUE,           -- كود دخول المندوب (مثل AGT-XXXX)
  name       TEXT    NOT NULL,
  phone      TEXT,
  pin_hash   TEXT,
  is_active  INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

-- 🧾 سجل عمليات المندوب (شحن أرصدة · تحصيل أسبوعي)
CREATE TABLE IF NOT EXISTS go_agent_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_id   INTEGER REFERENCES go_agents(id) ON DELETE SET NULL,
  kind       TEXT    NOT NULL DEFAULT 'topup' CHECK (kind IN ('topup','collect')),
  target     TEXT,                              -- GO-XXXXXX أو رقم الهاتف المشحون
  phone      TEXT,
  shop_id    INTEGER REFERENCES go_partners(id) ON DELETE SET NULL,
  amount_dzd INTEGER NOT NULL DEFAULT 0,
  note       TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_log ON go_agent_log(agent_id, created_at);

-- 📆 سجل التحصيل الأسبوعي من المحلات المتعاقدة
CREATE TABLE IF NOT EXISTS weekly_collections (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id      INTEGER NOT NULL REFERENCES go_partners(id) ON DELETE CASCADE,
  amount_dzd   INTEGER NOT NULL DEFAULT 0,
  week_label   TEXT,
  agent_id     INTEGER REFERENCES go_agents(id) ON DELETE SET NULL,
  collected_at INTEGER NOT NULL,
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_weekly_collections ON weekly_collections(shop_id, collected_at);

-- =====================================================================
--  📱 5) الفحص الآلي عبر رقم الهاتف: حساب الزبون + الأسبوع التجريبي + اشتراك VIP
--  (أعمدة customers: balance_dzd · held_dzd · pin_hash · trial_started_at · vip_until — معرّفة أعلاه)
-- =====================================================================
INSERT OR IGNORE INTO settings(key,value) VALUES
 ('publish_fee','100'),        -- خصم نشر منشور واحد من محفظة رصيد Go (دج)
 ('trial_days','7'),           -- مدة الأسبوع التجريبي المجاني (أيام)
 ('vip_month_price','1500'),   -- سعر اشتراك VIP الشهري (دج)
 ('admin_priority_secs','60'); -- أسبقية المدير العام على الطلبات (ثانية)

-- 💵 رسوم نشر عرض تخفيض (Promo) في الوضع المدفوع — 0 = مجاني دائماً (تُرجَع لرصيد Go عند إلغاء العرض)
INSERT OR IGNORE INTO settings(key,value) VALUES ('promo_fee','0');

-- =====================================================================
--  🌲 6) الحظيرة الوطنية المداد — عدسة الزوار (صور يرفعها الزوار ويعتمدها المدير)
--  (شريط الأحوال الجوية يعمل عبر Open-Meteo من الواجهة مباشرة — بلا جدول)
-- =====================================================================
CREATE TABLE IF NOT EXISTS elmedad_photos (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ref          TEXT    NOT NULL UNIQUE,          -- MED-XXXX
  visitor_name TEXT    NOT NULL,                 -- اسم صاحب الصورة (زائر)
  caption      TEXT,                             -- وصف قصير للصورة
  images       TEXT,                             -- صور JSON (Telegram file_id) — صورة واحدة
  status       TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  active       INTEGER NOT NULL DEFAULT 1,       -- 1 = ظاهرة · 0 = محذوفة من الواجهة
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_elmedad_photos ON elmedad_photos(status, active, created_at);

-- =====================================================================
--  🎁 7) وضع النشر المجاني / المدفوع (يقرؤه worker.js من settings)
--  free_mode      : '1' مجاني · '0' مدفوع (الافتراضي مدفوع)
--  free_sections  : 'all' أو قائمة أقسام مفصولة بفاصلة: market,partner,estate
-- =====================================================================
INSERT OR IGNORE INTO settings(key,value) VALUES
 ('free_mode','0'),
 ('free_sections','all');

-- =====================================================================
--  📸 8) مُصوّر المنصة المحترف (CAM-XXXX) + طلبات التصوير + صور المحلات
-- =====================================================================
CREATE TABLE IF NOT EXISTS cameraman (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT    NOT NULL UNIQUE,            -- CAM-XXXX (كود دخول المصوّر)
  name       TEXT    NOT NULL,                   -- اسم المصوّر المعتمد
  phone      TEXT    NOT NULL,                   -- رقم هاتف المصوّر (زرّ الاتصال)
  active     INTEGER NOT NULL DEFAULT 1,         -- 1 = معتمد وظاهر للتجار
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS photo_requests (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant_name  TEXT,                           -- اسم التاجر/المعلن
  merchant_phone TEXT    NOT NULL,               -- رقم التاجر (للاتصال به)
  street         TEXT,                           -- اسم الشارع/الحي
  lat            REAL,                           -- موقع GPS
  lng            REAL,
  note           TEXT,                           -- ملاحظة إضافية
  source         TEXT,                           -- market | estate | partner
  status         TEXT    NOT NULL DEFAULT 'new' CHECK (status IN ('new','done','cancelled')),
  cameraman_id   INTEGER REFERENCES cameraman(id) ON DELETE SET NULL,
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_photo_requests ON photo_requests(status, created_at);

CREATE TABLE IF NOT EXISTS shop_photos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id     INTEGER NOT NULL REFERENCES go_partners(id) ON DELETE CASCADE,
  images      TEXT    NOT NULL,                  -- صور JSON (Telegram file_id) — حتى 4 صور
  uploaded_by TEXT,                              -- كود المصوّر (CAM-XXXX) أو SHP-XXXX
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shop_photos ON shop_photos(shop_id, created_at);

-- =====================================================================
--  💊 9) الصيدليات المناوبة (PHM-XXXX) — دخول الصيدلي + مناوبة بتوقيت انتهاء
-- =====================================================================
CREATE TABLE IF NOT EXISTS pharmacies (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  code         TEXT    NOT NULL UNIQUE,          -- PHM-XXXX (كود دخول الصيدلي)
  name         TEXT    NOT NULL,                 -- اسم الصيدلية
  phone        TEXT,                             -- هاتف الصيدلية
  street       TEXT,                             -- اسم الشارع/الحي (يُثبّت مرة واحدة)
  lat          REAL,                             -- موقع الصيدلية GPS (يُثبّت مرة واحدة)
  lng          REAL,
  location_set INTEGER NOT NULL DEFAULT 0,       -- 1 = ثبّت الموقع والشارع
  on_duty      INTEGER NOT NULL DEFAULT 0,       -- 1 = مناوبة مفعّلة الآن
  duty_end     INTEGER,                          -- وقت انتهاء المناوبة (unix seconds)
  active       INTEGER NOT NULL DEFAULT 1,
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pharmacies_duty ON pharmacies(on_duty, duty_end);

-- =====================================================================
--  🚌 10) الحافلات وسيارات الأجرة الجماعية بين الولايات (BUS-XXXX)
--  bus_drivers : السائقون (كود الدخول + نوع المركبة)
--  bus_trips   : الرحلات الحيّة الجاهزة للانطلاق (لوحة الرئيسية)
-- =====================================================================
CREATE TABLE IF NOT EXISTS bus_drivers (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  code         TEXT    NOT NULL UNIQUE,          -- BUS-XXXX (كود دخول السائق)
  name         TEXT    NOT NULL,                 -- اسم السائق/الناقل
  phone        TEXT,                             -- هاتف السائق
  vehicle_type TEXT    NOT NULL DEFAULT 'bus',   -- bus | taxi
  active       INTEGER NOT NULL DEFAULT 1,
  created_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bus_trips (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id    INTEGER NOT NULL REFERENCES bus_drivers(id) ON DELETE CASCADE,
  destination  TEXT    NOT NULL,                 -- الوجهة (ولاية)
  vehicle_type TEXT    NOT NULL DEFAULT 'bus',   -- bus | taxi
  depart_at    INTEGER,                          -- وقت الانطلاق (unix seconds)
  status       TEXT    NOT NULL DEFAULT 'ready' CHECK (status IN ('ready','departed','cancelled')),
  note         TEXT,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bus_trips_live ON bus_trips(status, depart_at);

-- =====================================================================
--  🚖 11) سيارات الأجرة عبر الولايات (الولايات الـ 58 + الدوائر)
--  vtc_offers          : عروض الرحلات التي ينشرها أصحاب سيارات الأجرة بأنفسهم
--  vtc_offer_bookings  : حجوزات الزوار (وساطة الإدارة — الأرقام لا تُكشف للزوار)
-- =====================================================================
CREATE TABLE IF NOT EXISTS vtc_offers (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  code             TEXT    NOT NULL UNIQUE,       -- TXO-XXXX (كود العرض/صاحبه)
  owner_name       TEXT    NOT NULL,              -- اسم صاحب سيارة الأجرة
  owner_phone      TEXT    NOT NULL,              -- هاتفه (سري — للإدارة فقط)
  wilaya           TEXT    NOT NULL,              -- الولاية (من 58 ولاية)
  daira            TEXT,                          -- الدائرة
  commune          TEXT,                          -- البلدية
  car_type         TEXT,                          -- نوع السيارة (مثال: كليو)
  car_model        TEXT,                          -- الطراز / السنة
  depart_place     TEXT,                          -- مكان الانطلاق في ثنية الحد
  depart_time      TEXT,                          -- ساعة الانطلاق
  price_dzd        INTEGER NOT NULL DEFAULT 0,    -- السعر (دج)
  smoking          TEXT    NOT NULL DEFAULT 'no'  CHECK (smoking IN ('no','yes')),   -- 🚬 التدخين
  music            TEXT    NOT NULL DEFAULT 'none' CHECK (music IN ('none','calm')), -- 🎵 الموسيقى
  ac               INTEGER NOT NULL DEFAULT 0,    -- ❄️ المكيّف/المبرد
  coverage_mode    TEXT    NOT NULL DEFAULT 'all',-- 🌍 نطاق عمل السائق: all = كل الولايات الـ58 · specific = ولايات محددة
  covered_wilayas  TEXT,                          -- 📍 الولايات التي يخدمها السائق (مفصولة بفواصل) عند specific
  cgo_balance_dzd  INTEGER NOT NULL DEFAULT 0,    -- 💼 رصيد C.Go لصاحب سيارة الأجرة (لتغطية عمولة الرحلة عبر الولايات)
  sub_expires_at   INTEGER,                       -- 💳 اشتراك صاحب السيارة (إن وُجد نشطاً تُعفى عمولة الرحلة)
  telegram_chat_id TEXT,
  active           INTEGER NOT NULL DEFAULT 1,
  created_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vtc_offers ON vtc_offers(active, wilaya);

CREATE TABLE IF NOT EXISTS vtc_offer_bookings (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  ref             TEXT    NOT NULL UNIQUE,       -- TXB-XXXX
  offer_id        INTEGER REFERENCES vtc_offers(id) ON DELETE SET NULL,
  wilaya          TEXT,
  daira           TEXT,
  trip_mode       TEXT    NOT NULL DEFAULT 'oneway' CHECK (trip_mode IN ('oneway','full_day','stopover')),
  stopover_wilaya TEXT,                          -- ولاية التوقف بالطريق (عند اختيار stopover)
  customer_name   TEXT    NOT NULL,
  customer_phone  TEXT    NOT NULL,
  price_dzd       INTEGER NOT NULL DEFAULT 0,
  status          TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','notified','confirmed','cancelled')),
  deposit_dzd     INTEGER NOT NULL DEFAULT 0,    -- 💰 العربون المحفوظ في مقر Theniet Go (ماتن)
  deposit_status  TEXT    NOT NULL DEFAULT 'none' CHECK (deposit_status IN ('none','held','completed','noshow_reported','noshow','paid')),
  deposit_commission_dzd INTEGER NOT NULL DEFAULT 0, -- عمولة المنصة المخصومة من العربون
  driver_dues_dzd INTEGER NOT NULL DEFAULT 0,    -- مستحقات السائق في المقر (العربون بعد العمولة أو التعويض الكامل)
  customer_remaining_dzd INTEGER NOT NULL DEFAULT 0, -- المتبقي على الزبون لصاحب السيارة (السعر - العربون)
  deposit_decided_at INTEGER,                    -- وقت تسوية العربون (حضر / لم يحضر)
  deposit_paid_at INTEGER,                       -- وقت تسليم العربون نقداً للسائق في المقر
  -- ⏱ قاعدة الـ30 دقيقة: الطلب يصل المدير/الأدمن أولاً ثم يُسنَد يدوياً أو تلقائياً
  dispatch_state  TEXT    NOT NULL DEFAULT 'admin_window', -- admin_window | assigned | awaiting_charge | cancelled | expired
  dispatch_deadline INTEGER,                     -- نهاية مهلة إسناد المدير العام (created_at + مدة الإسناد)
  assigned_offer_id INTEGER,                     -- 🚕 السائق (vtc_offers.id) المُسنَد إليه الطلب فعلاً
  assigned_at     INTEGER,                       -- وقت الإسناد الفعلي
  auto_assigned   INTEGER NOT NULL DEFAULT 0,    -- 1 = أُسنِد تلقائياً بعد انقضاء مهلة المدير
  -- 💼 قفل عمولة C.Go: لحين شحن رصيد السائق (الوضع المدفوع فقط)
  charge_deadline INTEGER,                       -- نهاية مهلة الشحن (assigned_at + مدة الشحن) قبل التحويل لسائق آخر
  commission_dzd  INTEGER NOT NULL DEFAULT 0,    -- عمولة الرحلة المستحقة على رصيد C.Go
  commission_status TEXT NOT NULL DEFAULT 'none',-- none | sub (اشتراك نشط) | paid (خُصمت) | locked (بانتظار الشحن)
  notified_at     INTEGER,
  confirmed_at    INTEGER,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vtc_offer_bookings ON vtc_offer_bookings(status, created_at);
CREATE INDEX IF NOT EXISTS idx_vtc_offer_bookings_deposit ON vtc_offer_bookings(deposit_status);
CREATE INDEX IF NOT EXISTS idx_vtc_offer_bookings_dispatch ON vtc_offer_bookings(dispatch_state, dispatch_deadline);

-- 💰 إعدادات العربون المحفوظ في مقر Theniet Go (ماتن) لرحلات سيارات الأجرة عبر الولايات
INSERT OR IGNORE INTO settings(key,value) VALUES
 ('taxi58_deposit_enabled','1'),        -- 💳 زرّ التبديل: 1 = تفعيل العربون الإجباري · 0 = إلغاء العربون (حجز بدون عربون)
 ('taxi58_deposit_dzd','500'),          -- قيمة العربون الافتراضية (دج) — 0 = إلغاء نظام العربون
 ('taxi58_deposit_commission_pct','10');-- عمولة المنصة على العربون % (تُخصم قبل تسليم مستحقات السائق)

-- ⏱/💼 إعدادات قاعدة الـ30 دقيقة وقفل عمولة C.Go لسيارات الأجرة عبر الولايات
INSERT OR IGNORE INTO settings(key,value) VALUES
 ('taxi_dispatch_secs','1800'),   -- ⏱ مهلة إسناد المدير العام/الأدمن قبل التحويل التلقائي لسائق (ثانية) — 1800 = 30 دقيقة
 ('taxi_charge_secs','1800'),     -- 💼 مهلة شحن رصيد C.Go للسائق قبل تحويل الرحلة لسائق آخر (ثانية) — 1800 = 30 دقيقة
 ('taxi_commission_pct','10');    -- 💼 نسبة عمولة الرحلة المستحقة على رصيد C.Go (الوضع المدفوع فقط)

-- =====================================================================
--  🚫 12) نظام الحظر الشامل عند إخلاف الوعد (Global Blacklist & Appeal)
--  blocked_users : الأرقام المحظورة + سبب الحظر المسجّل من الإدارة
--  appeals       : توضيحات/طلبات إعادة القبول التي يرسلها المحظور للإدارة
-- =====================================================================
CREATE TABLE IF NOT EXISTS blocked_users (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  phone      TEXT    NOT NULL UNIQUE,            -- الرقم المحظور (بصيغة موحّدة 0XXXXXXXXX)
  reason     TEXT    NOT NULL,                   -- سبب الحظر (يُعرض للشخص عند محاولة الحجز)
  section    TEXT,                               -- الخدمة: delivery | taxi | ps | estate | market
  ref        TEXT,                               -- مرجع الطلب الذي سبّب الحظر (اختياري)
  active     INTEGER NOT NULL DEFAULT 1,         -- 1 = محظور · 0 = أُلغي الحظر
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_blocked_users ON blocked_users(active, phone);

CREATE TABLE IF NOT EXISTS appeals (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  phone       TEXT    NOT NULL,                  -- رقم المُعترض
  name        TEXT,                              -- اسمه (اختياري)
  section     TEXT,                              -- الخدمة المعنية
  reason_text TEXT    NOT NULL,                  -- تبريره / توضيحه للإدارة
  status      TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at  INTEGER NOT NULL,
  decided_at  INTEGER
);
CREATE INDEX IF NOT EXISTS idx_appeals ON appeals(status, created_at);

-- =====================================================================
--  🌲 13) رحلات الحظيرة الوطنية المداد بالدور (queue lock)
--  medad_trips          : رحلة حافلة واحدة مفتوحة نحو المداد في نفس الوقت (الدور الواحد)
--  medad_trip_bookings  : حجوزات الزوار على الرحلة المفتوحة (وساطة الإدارة — بلا كشف الأرقام)
--  • لا يستطيع أي سائق إطلاق رحلة جديدة ما دامت هناك رحلة بحالة 'open'
--  • عند امتلاء المقاعد (seats_taken >= seats_total) تُصبح 'full' ويُفتح الدور تلقائياً
-- =====================================================================
CREATE TABLE IF NOT EXISTS medad_trips (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id    INTEGER NOT NULL REFERENCES bus_drivers(id) ON DELETE CASCADE,
  driver_code  TEXT    NOT NULL,                 -- BUS-XXXX أو MED-XXXX (كود صاحب الحافلة)
  driver_name  TEXT    NOT NULL,                 -- اسم صاحب الحافلة (يُعرض للزوار)
  price_dzd    INTEGER NOT NULL DEFAULT 0,       -- سعر المقعد للمداد (دج)
  family       INTEGER NOT NULL DEFAULT 0,       -- 1 = رحلة عائلية · 0 = رحلة عامة
  seats_total  INTEGER NOT NULL DEFAULT 0,       -- عدد المقاعد الكلي
  seats_taken  INTEGER NOT NULL DEFAULT 0,       -- عدد المقاعد المحجوزة
  depart_at    INTEGER,                          -- ساعة الانطلاق (unix seconds)
  note         TEXT,
  status       TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open','full','done','cancelled')),
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_medad_trips ON medad_trips(status, created_at);

CREATE TABLE IF NOT EXISTS medad_trip_bookings (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  ref            TEXT    NOT NULL UNIQUE,        -- MDT-XXXX
  trip_id        INTEGER NOT NULL REFERENCES medad_trips(id) ON DELETE CASCADE,
  customer_name  TEXT    NOT NULL,
  customer_phone TEXT    NOT NULL,
  seats          INTEGER NOT NULL DEFAULT 1,
  price_dzd      INTEGER NOT NULL DEFAULT 0,
  status         TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','cancelled')),
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_medad_trip_bookings ON medad_trip_bookings(trip_id, status);

-- =====================================================================
--  ✈️ 14) رواق الوكالات السياحية (Travel Agencies — AGY-XXXX)
--  agencies              : الوكالات المعتمدة (كود الدخول + الاسم + الهاتف السري)
--  agency_trips          : عروض رحلات الوكالات (سعر البالغ + سعر الطفل + النوع + الوجبات + حتى 4 صور)
--  agency_trip_bookings  : حجوزات الزوار (وساطة Theniet Go المحمية — تصل الإدارة أولاً)
-- =====================================================================
CREATE TABLE IF NOT EXISTS agencies (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT    NOT NULL UNIQUE,            -- AGY-XXXX (كود دخول الوكالة)
  name       TEXT    NOT NULL,                   -- اسم الوكالة السياحية
  phone      TEXT,                               -- هاتف الوكالة
  active     INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS agency_trips (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  agency_id        INTEGER NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  title            TEXT    NOT NULL,             -- عنوان الرحلة
  trip_type        TEXT    NOT NULL DEFAULT 'day' CHECK (trip_type IN ('day','week','hotel')), -- يوم واحد | أسبوع | مبيت فندق/إقامة
  duration_label   TEXT,                         -- وصف المدة (اختياري: مثال 3 أيام / ليلتان)
  adult_price_dzd  INTEGER NOT NULL DEFAULT 0,   -- سعر الفرد البالغ (دج)
  child_price_dzd  INTEGER NOT NULL DEFAULT 0,   -- سعر الطفل (دج)
  meals            TEXT,                         -- الوجبات المشمولة CSV: breakfast,dinner,full
  images           TEXT,                         -- صور JSON (Telegram file_id) — حتى 4 صور
  details          TEXT,                         -- تفاصيل وبرنامج الرحلة
  depart_at        INTEGER,                      -- موعد الانطلاق (unix seconds)
  status           TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  active           INTEGER NOT NULL DEFAULT 1,   -- 1 = ظاهر · 0 = محذوف
  created_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agency_trips ON agency_trips(status, active);

CREATE TABLE IF NOT EXISTS agency_trip_bookings (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  ref            TEXT    NOT NULL UNIQUE,        -- AGB-XXXX
  trip_id        INTEGER NOT NULL REFERENCES agency_trips(id) ON DELETE CASCADE,
  customer_name  TEXT    NOT NULL,
  customer_phone TEXT    NOT NULL,
  adults         INTEGER NOT NULL DEFAULT 1,
  children       INTEGER NOT NULL DEFAULT 0,
  note           TEXT,
  status         TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','contacted','confirmed','cancelled')),
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agency_trip_bookings ON agency_trip_bookings(trip_id, status);

INSERT OR IGNORE INTO settings(key,value) VALUES ('agency_commission_pct','20');

-- =====================================================================
--  📊 15) المنظومة المالية والرقابية للمدير العام — Theniet Go
--  • حصة المدير العام الثابتة اليومية (تُخصم قبل توزيع الباقي على المشرفين)
--  • نسب عمولة المنصة لكل قسم (تُستعمل لحساب صافي أرباح المنصة)
--  • قيود توزيع الأرباح المحفوظة (سجلّ رقابي)
-- =====================================================================
INSERT OR IGNORE INTO settings(key,value) VALUES
 ('manager_share_dzd','3000'),        -- حصة المدير العام الثابتة يومياً (دج) — تُخصم أولاً
 ('delivery_commission_pct','20'),    -- عمولة المنصة على التوصيل السريع %
 ('estate_commission_pct','0'),       -- عمولة العقارات وكراء/بيع السيارات % (0 = تُستعمل عمولة العرض المتفق عليها)
 ('market_commission_pct','0'),       -- عمولة رواق المنشورات % (0 = تُستعمل عمولة العرض)
 ('vip_share_pct','100'),             -- حصة المنصة من اشتراكات محلات VIP %
 ('strike_limit','3');                -- حدّ الانضباط: تجميد تلقائي عند تجاوزه (عدد مرات الخروج/التأخر)

-- 📆 قيود توزيع الأرباح اليومية (سجلّ رقابي يحفظه المدير العام)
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

-- =====================================================================
--  🔍 16) طلبات الزبائن بالتخصص — «مالقيتش حاجتك؟ كوموندي ونجيبوهالك!»
--  يختار الزبون تخصص المحل المطلوب (بدون مطاعم) مع الصور والحقول الذكية،
--  فيصل الطلب أولاً لإدارة المنصة (pending_admin) ولا يظهر لأي محل إلا بعد موافقة المدير.
--  status: pending_admin = بانتظار موافقة المدير · approved = وُجّه للمحلات المختصة
--          · claimed = التقطه محل · available = «🙋 متوفرة عندي» · unavailable = السلعة مفقودة (إرجاع الضمان)
--          · closed/cancelled = منتهٍ
--  shop_id/shop_ref = المحل الذي التقط الطلب · accept_shop_id/accept_shop_ref = المحل الذي قال «متوفرة عندي»
--  pickup_lat/pickup_lng/pickup_label = موقع الاستلام (GPS المحل أو نقطة يختارها المدير)
-- =====================================================================
CREATE TABLE IF NOT EXISTS shop_requests (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  ref            TEXT    NOT NULL UNIQUE,        -- SRQ-XXXX (مرجع الطلب)
  specialization TEXT    NOT NULL,               -- تخصص المحل المطلوب (من قائمة تخصصات ثنية الحد)
  customer_name  TEXT    NOT NULL,               -- اسم الزبون
  customer_phone TEXT    NOT NULL,               -- هاتف الزبون (يُعرض للمحل صاحب التخصص والإدارة)
  area           TEXT,                           -- الحي / المدينة
  item_text      TEXT    NOT NULL,               -- اسم المنتج / القطعة المطلوبة
  brand          TEXT,                           -- 🧠 الماركة / المواصفات الفنية (الهواتف · الكونكايري)
  size           TEXT,                           -- 🧠 المقاس (الملابس والأحذية: S/M/L/XL/XXL أو مقاس الحذاء)
  color          TEXT,                           -- 🧠 اللون المطلوب (الملابس والأحذية)
  car_type       TEXT,                           -- 🧠 نوع السيارة/الدراجة (قطع الغيار)
  car_year       TEXT,                           -- 🧠 سنة الصنع (قطع الغيار)
  specs          TEXT,                           -- 🧠 مواصفات فنية إضافية
  images         TEXT,                           -- 🖼️ حتى 4 صور (Telegram file_id) JSON
  qty            TEXT,                           -- الكمية (اختياري)
  budget_dzd     INTEGER NOT NULL DEFAULT 0,     -- السعر الأقصى / الميزانية (0 = غير محدّدة)
  note           TEXT,
  shops_count    INTEGER NOT NULL DEFAULT 0,     -- عدد محلات التخصص لحظة الطلب
  routing_mode   TEXT,                           -- free = مجاني · paid = عبر الإدارة
  pay_mode       TEXT    NOT NULL DEFAULT 'free',-- 🟢 free = كوموندي مجاناً · 💳 deposit = يتطلب دفع ضمان مسبق
  deposit_dzd    INTEGER NOT NULL DEFAULT 0,     -- مبلغ الضمان المدفوع مقدماً (دج)
  deposit_phone  TEXT,                           -- هاتف محفظة الزبون التي دفع منها الضمان (لإرجاعه لرصيد Go)
  deposit_refunded INTEGER NOT NULL DEFAULT 0,   -- 1 = أُرجِع الضمان لرصيد Go (زرّ ↩️ السلعة مفقودة)
  shop_id        INTEGER,                        -- المحل الذي التقط الطلب (go_partners.id)
  shop_ref       TEXT,                           -- كود المحل الذي التقط الطلب (SHP-XXXX)
  accept_shop_id INTEGER,                        -- المحل الذي ضغط «🙋 متوفرة عندي»
  accept_shop_ref TEXT,                          -- كود المحل الذي ضغط «🙋 متوفرة عندي»
  pickup_lat     REAL,                           -- موقع الاستلام lat
  pickup_lng     REAL,                           -- موقع الاستلام lng
  pickup_label   TEXT,                           -- وصف نقطة الاستلام
  status         TEXT    NOT NULL DEFAULT 'pending_admin',
  admin_note     TEXT,                           -- ملاحظة المدير عند المراجعة
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shop_requests ON shop_requests(specialization, status, created_at);

-- =====================================================================
--  🛡️ 16-ب) منظومة «تقديم شكوى وحماية الزبون» (Customer Protection)
--  يقدّم الزبون شكوى ضدّ سائق أو محل/تاجر/وكالة/عيادة متعامل مع المنصة،
--  فتصل فوراً للمدير العام للتحقيق، مع إمكانية تجميد/حظر المتعامل المخالف.
--  party_type  : driver = سائق (طاكسي/توصيل) · shop = محل/تاجر/وكالة/عيادة
--  party_ref   : مرجع المتعامل (DRV-<id> للسائق أو كود المحل SHP-XXXX)
--  category    : fraud | theft | insult | price | other
--  status      : pending | resolved | rejected
--  action_taken: frozen | warned | none (الإجراء المتّخذ من الإدارة)
-- =====================================================================
CREATE TABLE IF NOT EXISTS complaints (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  ref            TEXT    NOT NULL UNIQUE,        -- CMP-XXXX (مرجع الشكوى)
  party_type     TEXT    NOT NULL,               -- driver | shop
  party_ref      TEXT,                           -- DRV-<id> أو رمز/كود المتعامل
  party_name     TEXT    NOT NULL,               -- اسم السائق أو المحل المشتكى منه
  party_phone    TEXT,                           -- هاتف المتعامل (يُملأ عند الحظر للتتبّع)
  category       TEXT    NOT NULL,               -- fraud|theft|insult|price|other
  details        TEXT    NOT NULL,               -- تفاصيل الشكوى
  evidence       TEXT,                           -- 🖼 صور دليل (Telegram file_id) JSON
  customer_name  TEXT,                           -- اسم الزبون المشتكي
  customer_phone TEXT    NOT NULL,               -- هاتف الزبون للمتابعة والاعتذار
  status         TEXT    NOT NULL DEFAULT 'pending',
  action_taken   TEXT,                           -- frozen|warned|none
  admin_note     TEXT,                           -- ملاحظة المدير عند المعالجة
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_complaints ON complaints(status, created_at);

-- =====================================================================
--  💼 17) محفظة التجار التجارية المغلقة «رصيد C.Go» (CGO-XXXX)
--  محفظة مستقلة ومغلقة لأصحاب المحلات والتجار فقط — منفصلة تماماً عن «رصيد Go» (GO-XXXXXX).
--  🚫 يُمنع استخدامها في طلب توصيل أو الشراء كزبون عادي أو سحبها نقداً.
--  ✅ تُستخدم حصراً لدفع: اشتراكات المحل (شهرية/سنوية) · ترقية الإعلانات (VIP/Promo) · رسوم النشر.
--  🎁 ميزة C.Go Bonus: عند إتمام المحل كل 10 طلبيات ناجحة يُضاف له تلقائياً +100 دج.
-- =====================================================================
CREATE TABLE IF NOT EXISTS cgo_wallets (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  code           TEXT    NOT NULL UNIQUE,        -- CGO-XXXX (كود محفظة التاجر)
  shop_id        INTEGER,                        -- go_partners.id
  shop_ref       TEXT,                           -- كود المحل SHP-XXXX
  name           TEXT,                           -- اسم المحل / التاجر
  phone          TEXT,                           -- هاتف التاجر
  balance_dzd    INTEGER NOT NULL DEFAULT 0,     -- الرصيد التجاري (دج)
  sub_plan       TEXT,                           -- الباقة المشتراة (مثلاً: باقة 12 شهر)
  sub_expires_at INTEGER,                        -- تاريخ انتهاء الاشتراك (epoch)
  orders_cycle   INTEGER NOT NULL DEFAULT 0,     -- عدّاد الطلبيات في الدورة الحالية (لميزة C.Go Bonus)
  bonus_total_dzd INTEGER NOT NULL DEFAULT 0,    -- إجمالي مكافآت C.Go Bonus الممنوحة
  active         INTEGER NOT NULL DEFAULT 1,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cgo_wallets ON cgo_wallets(shop_ref, code);

-- سجل حركات محفظة C.Go (كل الشحن والتعديلات والمكافآت والخصومات التجارية)
CREATE TABLE IF NOT EXISTS cgo_ledger (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT    NOT NULL,                   -- كود محفظة C.Go
  amount_dzd INTEGER NOT NULL,                   -- موجب = إضافة · سالب = خصم
  kind       TEXT    NOT NULL DEFAULT 'topup',   -- topup/sub/bonus/vip/promo/fee/adjust
  reason     TEXT,
  actor      TEXT,                               -- admin / agent / system
  payment_status TEXT NOT NULL DEFAULT 'paid',   -- 💵 paid = مدفوع نقداً (دراهم جايين) · ⏳ debt = دين كريدي (دراهم غايبين)
  settled_at INTEGER,                            -- تاريخ تسديد الدين (epoch) عند القبض
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cgo_ledger ON cgo_ledger(code, created_at);
-- لترقية قاعدة قائمة (D1 لا يدعم ADD COLUMN IF NOT EXISTS) — نفّذ السطرين يدوياً مرّة واحدة:
-- ALTER TABLE cgo_ledger ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'paid';
-- ALTER TABLE cgo_ledger ADD COLUMN settled_at INTEGER;

-- =====================================================================
--  📰 18) أخبار ثنية الحد وإعلانات الوفيات والدفن (النشر بالكود الخاص)
--  ناشرون معتمدون يُنشئهم المدير العام (كود NWS-XXXX) ينشرون:
--   • 🕊️ إعلان وفاة: اسم الفقيد + وقت الدفن + موقع المقبرة GPS + مكان التعزية GPS + اسم الحيّ
--   • 📢 خبر ومستجدات: صورة + نصّ الخبر
--  تفاعل حيّ: 👁️ مشاهدات · ❤️ إعجاب · 💬 تعليقات (يحذف المسيء المدير العام) · 📤 مشاركة
-- =====================================================================
CREATE TABLE IF NOT EXISTS news_publishers (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT    NOT NULL UNIQUE,             -- NWS-XXXX (كود الناشر المعتمد)
  name       TEXT    NOT NULL,                    -- اسم الناشر
  phone      TEXT,                                -- هاتفه
  active     INTEGER NOT NULL DEFAULT 1,          -- 🟢 معتمد · ❄️ موقوف
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_publishers ON news_publishers(code, active);

CREATE TABLE IF NOT EXISTS news_posts (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  ref                TEXT    NOT NULL UNIQUE,     -- PST-XXXX (مرجع المنشور)
  kind               TEXT    NOT NULL DEFAULT 'news' CHECK (kind IN ('obituary','news')),
  publisher_name     TEXT,                        -- اسم الناشر وقت النشر
  publisher_code     TEXT,                        -- كود الناشر المعتمد NWS-XXXX
  -- 🕊️ حقول إعلان الوفاة
  deceased_name      TEXT,                        -- اسم الفقيد (رحمه الله)
  burial_time        TEXT,                        -- وقت الدفن (بعد صلاة الفجر/الظهر/العصر/المغرب/العشاء)
  burial_time_extra  TEXT,                        -- وقت إضافي اختياري (مثال: الساعة 15:30)
  cemetery_lat       REAL, cemetery_lng REAL,     -- 📍 موقع المقبرة (GPS)
  cemetery_name      TEXT,                        -- 🪦 اسم المقبرة (افتراضياً: مقبرة ثنية الحد)
  condolence_lat     REAL, condolence_lng REAL,   -- 🏠 موقع مكان التعزية (GPS)
  neighborhood       TEXT,                        -- اسم الحيّ / الحومة (مكان التعزية)
  -- 📢 حقول الخبر
  title              TEXT,                        -- عنوان الخبر
  body               TEXT,                        -- نصّ الخبر / كلمة التعزية
  image_file_id      TEXT,                        -- صورة (Telegram file_id)
  status             TEXT    NOT NULL DEFAULT 'published' CHECK (status IN ('published','hidden')),
  views              INTEGER NOT NULL DEFAULT 0,  -- 👁️ عدّاد المشاهدات الحيّ
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_posts ON news_posts(status, kind, created_at);

CREATE TABLE IF NOT EXISTS news_likes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    INTEGER NOT NULL,                    -- news_posts.id
  ip         TEXT    NOT NULL,                    -- بصمة المزوّد (لمنع التكرار بلا تسجيل دخول)
  created_at INTEGER NOT NULL,
  UNIQUE (post_id, ip)
);
CREATE INDEX IF NOT EXISTS idx_news_likes ON news_likes(post_id);

CREATE TABLE IF NOT EXISTS news_comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    INTEGER NOT NULL,                    -- news_posts.id
  name       TEXT    NOT NULL,                    -- اسم المعلّق
  text       TEXT    NOT NULL,                    -- التعزية/الدعاء أو النقاش
  status     TEXT    NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','deleted')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_comments ON news_comments(post_id, status);

-- 📥 اقتراحات الأخبار المحلية من الزوّار — يراجعها المدير العام وينشرها بخبر رسمي
CREATE TABLE IF NOT EXISTS news_suggestions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT,                              -- اسم المُقترِح
  phone         TEXT,                              -- هاتفه (اختياري للتواصل)
  title         TEXT,                              -- عنوان الخبر المقترح
  body          TEXT,                              -- تفاصيل الخبر المقترح
  image_file_id TEXT,                              -- صورة مرفقة (Telegram file_id) — اختيارية
  status        TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','published','rejected')),
  post_id       INTEGER,                           -- news_posts.id بعد النشر
  created_at    INTEGER NOT NULL,
  reviewed_at   INTEGER
);
CREATE INDEX IF NOT EXISTS idx_news_suggestions ON news_suggestions(status, created_at);

-- =====================================================================
--  👁️ 19) عدّاد الزوار الحيّ (Page Views) — يُسجَّل كل دخول لصفحة HTML تلقائياً
-- =====================================================================
CREATE TABLE IF NOT EXISTS page_views (
  day        TEXT    PRIMARY KEY,                 -- YYYY-MM-DD بتوقيت الجزائر
  views      INTEGER NOT NULL DEFAULT 0,          -- عدد زيارات اليوم
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_page_views ON page_views(day);

-- =====================================================================
--  📲 عدّاد تثبيت التطبيق على الهواتف (App Installs) — يُسجَّل عند نجاح التثبيت
--  من المتصفح (حدث appinstalled) عبر المسارين POST /api/analytics/install و /api/app-install
-- =====================================================================
CREATE TABLE IF NOT EXISTS app_installs (
  day        TEXT    PRIMARY KEY,                 -- YYYY-MM-DD بتوقيت الجزائر
  installs   INTEGER NOT NULL DEFAULT 0,          -- عدد التثبيتات الناجحة لهذا اليوم
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_app_installs ON app_installs(day);

-- =====================================================================
--  🏪 22) المتجر الشخصي وإدارة المنتجات والمخزون (Seller Products & Stock)
--  لكل بائع مسجّل (صاحب محل ثابت SHP-XXXX أو بائع الرواق بدون محل MKT-XXXX) متجر شخصي
--  خاص به يعرض فيه منتجاته مع السعر والكمية المتوفرة (stock_qty) — ويظهر للزوار
--  في رواق البيع (shops.html / market.html) مع شعاره واسمه وموقعه على الخريطة (GPS).
-- =====================================================================
CREATE TABLE IF NOT EXISTS seller_products (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_code TEXT    NOT NULL,                  -- كود البائع (SHP-XXXX / MKT-XXXX / ...)
  seller_kind TEXT    NOT NULL DEFAULT 'shop',   -- shop = صاحب محل ثابت · signup = بائع بدون محل ثابت
  name        TEXT    NOT NULL,                  -- اسم المنتج / السلعة
  price_dzd   INTEGER NOT NULL DEFAULT 0,        -- سعر البيع (دج)
  stock_qty   INTEGER NOT NULL DEFAULT 0,        -- الكمية المتوفرة في المخزون (0 = نفدت وتختفي تلقائياً)
  details     TEXT,                              -- وصف / تفاصيل اختيارية
  images      TEXT,                              -- صور المنتج JSON (Telegram file_id) حتى 4 صور
  active      INTEGER NOT NULL DEFAULT 1,        -- 1 = ظاهر للزوار
  -- 🌍/🔒 الجمهور المستهدف ونوع المنشور (منشور عادي · بروموسيون تخفيض)
  audience    TEXT    NOT NULL DEFAULT 'public', -- public = يراه كل الزوار · followers = تخفيض حصري لمتابعي المحل
  promo_price INTEGER NOT NULL DEFAULT 0,        -- 🔥 سعر التخفيض للمتابعين (0 = منشور عادي بلا تخفيض)
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_seller_products_code ON seller_products(seller_code, active, id);

-- =====================================================================
--  🧾 23) الكاشير وحسابات المبيعات اليومية (POS Sales) — منظّمة بالتاريخ
--  source = pos    : بيع مباشر داخل المحل (زرّ ➖ بيع قطعة في الكاشير السريع)
--  source = online : طلبية عن بعد من المنصة أكّدها البائع (كوموند أونلاين)
-- =====================================================================
CREATE TABLE IF NOT EXISTS pos_sales (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_code  TEXT    NOT NULL,                 -- كود البائع
  product_id   INTEGER,                          -- seller_products.id (قد يكون NULL لبضاعة حرة)
  product_name TEXT,                             -- اسم المنتج وقت البيع
  qty          INTEGER NOT NULL DEFAULT 1,       -- الكمية المبيعة
  unit_price   INTEGER NOT NULL DEFAULT 0,       -- سعر الوحدة (دج)
  amount_dzd   INTEGER NOT NULL DEFAULT 0,       -- الإجمالي (qty × unit_price)
  source       TEXT    NOT NULL DEFAULT 'pos',   -- pos | online
  day          TEXT    NOT NULL,                 -- YYYY-MM-DD بتوقيت الجزائر (تُنظّم الحسابات بالتاريخ)
  note         TEXT,
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pos_sales_code_day ON pos_sales(seller_code, day, id);

-- =====================================================================
--  🛒 24) طلبيات واجهة المتجر الفردي للزوار (Storefront Orders)
--  يختار الزائر منتجاً من متجر بائع ثم يرسل كوموند (🏪 استلام من المحل أو 🛵 توصيل للمنزل).
--  عند تأكيد البائع للطلبية: تُخصم الكمية تلقائياً من مخزونه (seller_products.stock_qty)
--  وتُضاف قيمة البيع إلى حساباته (pos_sales.source = online).
-- =====================================================================
CREATE TABLE IF NOT EXISTS storefront_orders (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ref           TEXT    NOT NULL UNIQUE,         -- STO-XXXX (مرجع الطلبية)
  seller_code   TEXT    NOT NULL,                -- كود البائع
  seller_kind   TEXT    NOT NULL DEFAULT 'shop', -- shop | signup
  product_id    INTEGER,                         -- seller_products.id
  product_name  TEXT    NOT NULL,
  qty           INTEGER NOT NULL DEFAULT 1,
  unit_price    INTEGER NOT NULL DEFAULT 0,      -- سعر الوحدة وقت الطلب
  amount_dzd    INTEGER NOT NULL DEFAULT 0,      -- الإجمالي
  fulfillment   TEXT    NOT NULL DEFAULT 'pickup' CHECK (fulfillment IN ('pickup','delivery')),
  customer_name TEXT    NOT NULL,
  phone         TEXT    NOT NULL,
  address       TEXT,
  note          TEXT,
  status        TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','rejected','delivered','cancelled')),
  day           TEXT    NOT NULL,                -- YYYY-MM-DD بتوقيت الجزائر
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_storefront_orders ON storefront_orders(seller_code, status, id);

-- =====================================================================
--  🩺 25) الأطباء ومخابر التحاليل الطبية (رونديفو ذكي — Smart Clinic Queue)
--  clinics      : بطاقة كل طبيب/عيادة أو مخبر تحاليل (نوع، تخصص، أوقات، سعر، موقع GPS، حالة مفتوح/مغلق)
--  clinic_queue : أدوار المرضى (رقم الدور + تذكرة QR + حالة العربون + الحضور/التغيّب)
-- =====================================================================
CREATE TABLE IF NOT EXISTS clinics (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  kind          TEXT    NOT NULL DEFAULT 'doctor',  -- doctor = طبيب/عيادة خاصة · lab = مخبر تحاليل طبية
  code          TEXT    NOT NULL UNIQUE,            -- كود الدخول الفوري: DOC-XXXX | LAB-XXXX
  name          TEXT    NOT NULL,                   -- اسم الطبيب / العيادة / المخبر
  phone         TEXT,                               -- هاتف التواصل
  specialty     TEXT,                               -- التخصص الطبي (طبيب) أو نوع التحاليل (مخبر)
  hours         TEXT,                               -- أوقات العمل الرسمية (نصّ حرّ)
  price         INTEGER NOT NULL DEFAULT 0,         -- سعر الكشف / التحليل (دج)
  lat           REAL,                               -- 📍 موقع العيادة/المخبر (GPS)
  lng           REAL,
  open          INTEGER NOT NULL DEFAULT 0,         -- 🟢 مفتوح الآن (1) / 🔴 مغلق (0) — يبدّله الطبيب/المخبر
  queue_seq     INTEGER NOT NULL DEFAULT 0,         -- عدّاد إصدار أرقام الأدوار (يتصفّر كل يوم)
  queue_day     TEXT,                               -- اليوم الحالي للعدّاد (YYYY-MM-DD بتوقيت الجزائر)
  now_no        INTEGER NOT NULL DEFAULT 0,         -- 🔢 الرقم الحالي المُنادى عند الطبيب/المخبر
  active        INTEGER NOT NULL DEFAULT 1,         -- 1 = ظاهر للزوار
  frozen        INTEGER NOT NULL DEFAULT 0,         -- ❄️ حساب مجمّد من الإدارة
  frozen_reason TEXT,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER
);
CREATE INDEX IF NOT EXISTS idx_clinics_kind ON clinics(kind, active, open);

CREATE TABLE IF NOT EXISTS clinic_queue (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  clinic_id      INTEGER NOT NULL,                 -- clinics.id
  clinic_code    TEXT    NOT NULL,                 -- كود العيادة/المخبر (للاستعلام السريع)
  patient_name   TEXT    NOT NULL,                 -- اسم المريض
  patient_phone  TEXT,                             -- هاتف المريض (متابعة الدور عبر واتساب/SMS)
  ticket_no      INTEGER NOT NULL,                 -- رقم الدور في اليوم
  day            TEXT    NOT NULL,                 -- YYYY-MM-DD بتوقيت الجزائر
  qr             TEXT    NOT NULL UNIQUE,          -- رمز تذكرة QR Code (متابعة الدور)
  status         TEXT    NOT NULL DEFAULT 'waiting', -- waiting|serving|done|noshow|cancelled|auto_skipped
  deposit_dzd    INTEGER NOT NULL DEFAULT 0,       -- 💰 مبلغ العربون المقتطع من محفظة رصيد Go
  deposit_status TEXT    NOT NULL DEFAULT 'none',  -- none|held|settled_visit|forfeited|refunded|paid
  deposit_commission_dzd INTEGER NOT NULL DEFAULT 0, -- عمولة المنصة على العربون (تُخصم قبل تسليم المستحقات)
  clinic_dues_dzd        INTEGER NOT NULL DEFAULT 0, -- مستحقات العيادة/المخبر من العربون (بعد العمولة) تُسلَّم في المقر
  customer_remaining_dzd INTEGER NOT NULL DEFAULT 0, -- الباقي الذي دفعه المريض للعيادة/المخبر نقداً عند الكشف
  deposit_decided_at     INTEGER,                  -- وقت تسوية العربون (حضور/تغيّب)
  deposit_paid_at        INTEGER,                  -- وقت تسليم العربون نقداً في المقر
  source         TEXT    NOT NULL DEFAULT 'app',   -- app = حجز من المنصة · walkin = حضور مباشر للعيادة
  note           TEXT,
  created_at     INTEGER NOT NULL,
  called_at      INTEGER,
  closed_at      INTEGER,
  -- 🎯 قاعدة مراقبة جدّية المريض (Exit Auto-Skip + عدّاد الدقيقة)
  last_seen_at   INTEGER,                           -- ⏱ آخر نبضة بقاء (Heartbeat) من صفحة المريض (كل 5 ثوانٍ)
  left_at        INTEGER,                           -- 🚪 وقت إشعار المغادرة الفوري (sendBeacon /api/clinic/left)
  on_the_way     INTEGER NOT NULL DEFAULT 0,        -- 🚶 1 = أكّد أنه في الطريق للعيادة (معفى من شرط البقاء في الصفحة)
  on_the_way_at  INTEGER,                           -- وقت ضغط زرّ «🗺️ أنا في الطريق للعيادة»
  on_the_way_lat REAL,                              -- 📍 إحداثيات انطلاق المريض (GPS)
  on_the_way_lng REAL,
  alert_deadline INTEGER                            -- ⏱ موعد انتهاء عدّاد الدقيقة (60 ثانية) عند بقاء مريض واحد
);
CREATE INDEX IF NOT EXISTS idx_clinic_queue ON clinic_queue(clinic_id, day, status);
CREATE INDEX IF NOT EXISTS idx_clinic_queue_phone ON clinic_queue(patient_phone, status);

CREATE TABLE IF NOT EXISTS clinic_swaps (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  clinic_id     INTEGER NOT NULL,                  -- clinics.id
  day           TEXT    NOT NULL,                  -- YYYY-MM-DD بتوقيت الجزائر
  requester_qr  TEXT    NOT NULL,                  -- تذكرة طالب التبديل
  target_qr     TEXT    NOT NULL,                  -- تذكرة المريض الذي قبله (صاحب قرار الموافقة)
  status        TEXT    NOT NULL DEFAULT 'pending',-- pending|done|rejected|cancelled
  created_at    INTEGER NOT NULL,
  decided_at    INTEGER
);
CREATE INDEX IF NOT EXISTS idx_clinic_swaps ON clinic_swaps(clinic_id, day, status);

-- ===== إعدادات «ضمان العربون بـ رصيد Go للأطباء والمخابر» =====
--  الافتراضي: مغلق (الوضع المجاني بدون عربون) — يُفعّله المدير العام من لوحة الإدارة
INSERT OR IGNORE INTO settings(key,value) VALUES ('clinic_deposit_enabled','0');             -- 1 = تفعيل ضمان العربون · 0 = الوضع المجاني بدون عربون
INSERT OR IGNORE INTO settings(key,value) VALUES ('clinic_deposit_dzd','100');               -- قيمة العربون (دج)
INSERT OR IGNORE INTO settings(key,value) VALUES ('clinic_deposit_commission_pct','10');     -- عمولة المنصة على العربون (%)

-- =====================================================================
--  ❤️ 27) المنظومة التفاعلية: متابعة المحلات + الستوريات + تفاعل «جادور» + الإشعارات الفورية
--  shop_follows      : متابعو كل محل/بائع (المعرّف = كود المحل seller_code + هاتف الزبون المتابع)
--  shop_stories      : ستوريات المحلات (تختفي تلقائياً بعد 24 ساعة) + عدّاد جادور
--  story_reactions   : تفاعلات «❤️ جادور» على الستوري (بصمة الهاتف لمنع التكرار)
--  app_notifications : إشعارات داخل التطبيق (جرس 🔔) لمتابعي المحل عند نشر منتج/تخفيض/ستوري
-- =====================================================================
CREATE TABLE IF NOT EXISTS shop_follows (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_code    TEXT    NOT NULL,               -- كود المحل/البائع (SHP-XXXX / MKT-XXXX)
  seller_kind    TEXT    NOT NULL DEFAULT 'shop',-- shop | signup
  follower_phone TEXT    NOT NULL,               -- هاتف الزبون المتابع (مفتاح الربط بالإشعارات)
  follower_name  TEXT,                           -- اسم الزبون (يُعرض لصاحب المحل)
  created_at     INTEGER NOT NULL,
  UNIQUE (seller_code, follower_phone)
);
CREATE INDEX IF NOT EXISTS idx_shop_follows_code ON shop_follows(seller_code, id);
CREATE INDEX IF NOT EXISTS idx_shop_follows_phone ON shop_follows(follower_phone, id);

CREATE TABLE IF NOT EXISTS shop_stories (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ref           TEXT    NOT NULL UNIQUE,         -- STR-XXXX (مرجع الستوري)
  seller_code   TEXT    NOT NULL,                -- كود المحل الناشر
  seller_kind   TEXT    NOT NULL DEFAULT 'shop', -- shop | signup
  seller_name   TEXT,                            -- اسم المحل وقت النشر
  caption       TEXT,                            -- نصّ/عرض الستوري
  media_file_id TEXT,                            -- صورة الستوري الأولى (Telegram file_id)
  media_file_ids TEXT,                           -- 🆕 JSON: حتى 3 صور للستوري الواحد [file_id, ...]
  product_id    INTEGER,                         -- 🆕 منتج مرتبط بالستوري (للطلب الفوري 🛍️ من داخل الستوري)
  audience      TEXT    NOT NULL DEFAULT 'public' CHECK (audience IN ('public','followers')),
  jadore_count  INTEGER NOT NULL DEFAULT 0,      -- ❤️ عدد تفاعلات جادور
  views         INTEGER NOT NULL DEFAULT 0,      -- 👁️ عدد المشاهدات
  active        INTEGER NOT NULL DEFAULT 1,      -- 0 = مخفي (انتهى أو حُذف رقابياً)
  deleted_at    INTEGER,                         -- 🆕 وقت الحذف الرقابي من لوحة المدير العام
  deleted_reason TEXT,                           -- 🆕 سبب الحذف (يُرسل تنبيهاً لصاحب المحل)
  deleted_by    TEXT,                            -- 🆕 من حذف الستوري (admin)
  expires_at    INTEGER NOT NULL,                -- ⏱ تختفي الستوري تلقائياً بعد 24 ساعة من النشر
  created_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shop_stories_live ON shop_stories(active, expires_at, id DESC);
CREATE INDEX IF NOT EXISTS idx_shop_stories_code ON shop_stories(seller_code, id DESC);

CREATE TABLE IF NOT EXISTS story_reactions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  story_id   INTEGER NOT NULL,                   -- shop_stories.id
  phone      TEXT    NOT NULL,                   -- هاتف من ضغط ❤️ جادور (لمنع التكرار)
  created_at INTEGER NOT NULL,
  UNIQUE (story_id, phone)
);
CREATE INDEX IF NOT EXISTS idx_story_reactions ON story_reactions(story_id);

CREATE TABLE IF NOT EXISTS app_notifications (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  phone       TEXT    NOT NULL,                  -- مستلم الإشعار (هاتف الزبون المتابع)
  seller_code TEXT,                              -- كود المحل المُشعِر
  seller_name TEXT,                              -- اسم المحل
  kind        TEXT    NOT NULL DEFAULT 'product' CHECK (kind IN ('product','promo','story')),
  title       TEXT,                              -- عنوان الإشعار
  body        TEXT,                              -- نصّ الإشعار
  ref_id      INTEGER,                           -- معرّف العنصر (منتج/عرض/ستوري)
  is_read     INTEGER NOT NULL DEFAULT 0,        -- 0 = غير مقروء · 1 = مقروء
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_app_notifications ON app_notifications(phone, is_read, id);
CREATE INDEX IF NOT EXISTS idx_app_notifications_phone ON app_notifications(phone, id DESC);

-- 🔔 إشعارات صاحب المحل/التاجر داخل حسابه (تنبيهات الإدارة: حذف ستوري، إخلال بمعايير الجودة...)
--    تُعرض في بوابة التاجر /partner.html ولا تختلط بإشعارات الزبائن (app_notifications).
CREATE TABLE IF NOT EXISTS partner_notifications (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_code TEXT    NOT NULL,                  -- كود المحل/البائع المستهدف
  kind        TEXT    NOT NULL DEFAULT 'story',  -- story = حذف ستوري · quality = معايير الجودة · system = عام
  title       TEXT,                              -- عنوان التنبيه
  body        TEXT,                              -- نصّ التنبيه
  ref_id      INTEGER,                           -- معرّف العنصر (shop_stories.id)
  is_read     INTEGER NOT NULL DEFAULT 0,        -- 0 = غير مقروء · 1 = مقروء
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_partner_notifications ON partner_notifications(seller_code, is_read, id DESC);

-- 🔔 28) مركز الإشعارات الذكي للزبون (Notifications Center) — إشعارات مباشرة لرقم الزبون
--  customer_notifications : تأكيد الطلب + زرّ التتبّع (GPS) · التتبّع الحيّ والوصول · عقد كراء السيارة ·
--                            تجاوز الكيلومترات والمبلغ الإضافي المستحق بالدج.
--  تُدمج مع app_notifications في جرس 🔔 نفسه عبر /api/notifications (لا تختلط بإشعارات التاجر).
CREATE TABLE IF NOT EXISTS customer_notifications (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  phone       TEXT    NOT NULL,                  -- هاتف الزبون المستلم
  kind        TEXT    NOT NULL DEFAULT 'order',  -- order=تأكيد الطلب · track=التتبّع الحيّ · arrived=الوصول · rental=عقد الكراء · mileage=تجاوز الكيلومترات · system=عام
  title       TEXT,                              -- عنوان الإشعار
  body        TEXT,                              -- نصّ الإشعار (يشمل رمز الوصول/المبلغ الإضافي عند الحاجة)
  link_url    TEXT,                              -- رابط الإجراء (مثال /track?id=TH-101&k=...)
  ref_id      TEXT,                              -- مرجع العنصر (TH-101 / STO-XXXX / MTN-XXXX)
  is_read     INTEGER NOT NULL DEFAULT 0,        -- 0 = غير مقروء · 1 = مقروء
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_customer_notifications ON customer_notifications(phone, is_read, id DESC);
CREATE INDEX IF NOT EXISTS idx_customer_notifications_phone ON customer_notifications(phone, id DESC);

-- =====================================================================
--  🎨 ترقية قاعدة قائمة: أعمدة المنظومة التفاعلية (نفّذها مرة واحدة على قاعدة موجودة)
--  SQLite/D1 لا يدعم ADD COLUMN IF NOT EXISTS — تجاهل الخطأ إن كان العمود موجوداً.
-- =====================================================================
-- ALTER TABLE shop_promos ADD COLUMN audience TEXT NOT NULL DEFAULT 'public';
-- ALTER TABLE seller_products ADD COLUMN audience TEXT NOT NULL DEFAULT 'public';
-- ALTER TABLE seller_products ADD COLUMN promo_price INTEGER NOT NULL DEFAULT 0;
-- 🆕 الموجة السادسة: ستوريات متعددة الصور (حتى 3) + ربط منتج + حقول الرقابة الإدارية
-- ALTER TABLE shop_stories ADD COLUMN media_file_ids TEXT;
-- ALTER TABLE shop_stories ADD COLUMN product_id INTEGER;
-- ALTER TABLE shop_stories ADD COLUMN deleted_at INTEGER;
-- ALTER TABLE shop_stories ADD COLUMN deleted_reason TEXT;
-- ALTER TABLE shop_stories ADD COLUMN deleted_by TEXT;

-- =====================================================================
--  🛠️ 28) الحرفيون والمهنيون (Artisans & Professionals)
--  artisans          : بطاقة كل حرفيّ (الاسم، الهاتف، الحرفة، الخبرة، أوقات العمل، الموقع، حالة الاعتماد/الحظر)
--  artisan_works     : معرض صور الأعمال السابقة (Portfolio) لكل حرفيّ
--  artisan_requests  : طلبات الزبائن (الاسم، الهاتف، وصف الأشغال، الموقع GPS، الحالة، زرّ تأخير الوقت)
--  category : building | plumbing | electricity | painting | carpentry | hvac | mechanic | appliances
--  approved : 0 = بانتظار اعتماد المدير · 1 = معتمد     ·  blocked : 1 = محظور من المدير
--  مؤشّر التواجد الذكي: 🟢 إذا last_seen في نفس اليوم · ⚪ إذا فات أكثر من 3 أيام (259200 ثانية)
-- =====================================================================
CREATE TABLE IF NOT EXISTS artisans (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  ref              TEXT    NOT NULL UNIQUE,          -- ART-XXXX (مرجع الحرفيّ)
  name             TEXT    NOT NULL,                 -- الاسم واللقب
  phone            TEXT    NOT NULL,                 -- رقم الهاتف
  category         TEXT    NOT NULL,                 -- الحرفة (building|plumbing|electricity|painting|carpentry|hvac|mechanic|appliances)
  experience_years INTEGER NOT NULL DEFAULT 0,       -- سنوات الخبرة
  bio              TEXT,                             -- نبذة/وصف الحرفيّ
  work_start       TEXT,                             -- وقت بداية العمل اليومي (مثال: 08:00)
  work_end         TEXT,                             -- وقت نهاية العمل اليومي (مثال: 17:00)
  avatar_file_id   TEXT,                             -- صورة الحرفيّ (Telegram file_id)
  photos           TEXT,                             -- 🖼 معرض صور الأعمال (JSON file_id[])
  lat              REAL,                             -- موقع ورشة/سكن الحرفيّ
  lng              REAL,
  area             TEXT,                             -- الحي
  street           TEXT,                             -- الشارع/العنوان
  approved         INTEGER NOT NULL DEFAULT 0,       -- 0 = بانتظار الاعتماد · 1 = معتمد
  blocked          INTEGER NOT NULL DEFAULT 0,       -- 1 = محظور من المدير
  active           INTEGER NOT NULL DEFAULT 1,
  free_mode        INTEGER NOT NULL DEFAULT 1,       -- 1 = مجاني (لا رسوم) · 0 = يتطلب رصيد Go
  fee_dzd          INTEGER NOT NULL DEFAULT 0,       -- قيمة الاشتراك/الرسم بالدج عند تفعيل الدفع
  tier             TEXT    NOT NULL DEFAULT 'pro',   -- 🏅 pro = مهني محترف (ضمان المعاينة) · 🆕 new = جديد في المهنة (تخفيض خاص)
  discount_pct     INTEGER NOT NULL DEFAULT 0,       -- نسبة التخفيض التي يقدّمها الحرفي الجديد (0–90)
  rating_up        INTEGER NOT NULL DEFAULT 0,       -- 👍 عدّاد تقييم «خدمة ممتازة»
  rating_down      INTEGER NOT NULL DEFAULT 0,       -- 👎 عدّاد تقييم «غير مرضية»
  logo_requested   INTEGER NOT NULL DEFAULT 0,       -- 1 = طلب الحرفيّ من الإدارة تصميم شعار احترافي له
  rating           REAL    NOT NULL DEFAULT 0,       -- تقييم متوسط (اختياري)
  orders_count     INTEGER NOT NULL DEFAULT 0,       -- عدد الطلبات المستلمة
  last_seen        INTEGER,                          -- آخر ظهور (لحساب مؤشّر التواجد الحيّ)
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_artisans_cat ON artisans(category, approved, blocked, id DESC);
CREATE INDEX IF NOT EXISTS idx_artisans_phone ON artisans(phone);

CREATE TABLE IF NOT EXISTS artisan_works (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  artisan_ref  TEXT    NOT NULL,                     -- مرجع الحرفيّ (artisans.ref)
  images       TEXT,                                 -- 🖼 صور العمل (JSON file_id[])
  caption      TEXT,                                 -- وصف العمل/المكان
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_artisan_works_ref ON artisan_works(artisan_ref, id DESC);

CREATE TABLE IF NOT EXISTS artisan_requests (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ref           TEXT    NOT NULL UNIQUE,             -- ARQ-XXXX (مرجع الطلب)
  artisan_ref   TEXT    NOT NULL,                    -- مرجع الحرفيّ المطلوب (artisans.ref)
  customer_name TEXT    NOT NULL,                    -- الاسم واللقب
  phone         TEXT    NOT NULL,                    -- رقم هاتف الزبون
  description   TEXT    NOT NULL,                    -- وصف مفصّل للأشغال المطلوبة
  photos        TEXT,                                -- 🖼 صورة مكان الأشغال (JSON file_id[])
  lat           REAL,                                -- موقع العمل على الخريطة (GPS)
  lng           REAL,
  area          TEXT,
  status        TEXT    NOT NULL DEFAULT 'pending',  -- pending|accepted|on_the_way|done|cancelled
  delay_minutes INTEGER NOT NULL DEFAULT 0,          -- ⏱ تأخير الحرفيّ (Delay Notice)
  delay_note    TEXT,                                -- سبب التأخير
  artisan_seen  INTEGER NOT NULL DEFAULT 0,          -- 1 = رآه الحرفيّ في فضاءه
  pledge_ok     INTEGER NOT NULL DEFAULT 0,          -- ⚖️ 1 = قبل الحرفيّ المحترف التعهّد فكُشفت له بيانات الزبون
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_artisan_requests_ref ON artisan_requests(artisan_ref, status, id DESC);
CREATE INDEX IF NOT EXISTS idx_artisan_requests_phone ON artisan_requests(phone, id DESC);

-- ⚙️ إعدادات الحرفيين: الوضع المجاني أو الدفع/رصيد Go (يتحكّم بها المدير العام)
INSERT OR IGNORE INTO settings(key,value) VALUES ('artisans_free_mode','1');   -- 1 = الوضع المجاني للحرفيين · 0 = تفعيل الدفع/رصيد Go
INSERT OR IGNORE INTO settings(key,value) VALUES ('artisans_fee_dzd','0');      -- قيمة الاشتراك/الرسم بالدج عند تفعيل الدفع

-- =====================================================================
--  🏅 29) تصنيف الحرفي + تقييم الزبائن + تعهّد المسؤولية + تصميم الشعار
--  artisan_ratings       : تقييم الزبائن الذين طلبوا الحرفيّ (👍 خدمة ممتازة / 👎 غير مرضية)
--  artisan_logo_requests : طلبات الحرفيين لتصميم شعار احترافي من إدارة Theniet Go
--  tier : pro = 🏅 مهني محترف (مشمول بضمان المعاينة) · new = 🆕 جديد في المهنة (تخفيض خاص)
-- =====================================================================
CREATE TABLE IF NOT EXISTS artisan_ratings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  artisan_ref TEXT    NOT NULL,                     -- مرجع الحرفيّ (artisans.ref)
  request_id  INTEGER UNIQUE,                       -- الطلب محل التقييم (تقييم واحد لكل طلب)
  phone       TEXT,                                 -- هاتف الزبون المقيِّم
  value       INTEGER NOT NULL DEFAULT 1,           -- 1 = 👍 خدمة ممتازة · -1 = 👎 غير مرضية
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_artisan_ratings_ref ON artisan_ratings(artisan_ref, value);

CREATE TABLE IF NOT EXISTS artisan_logo_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  artisan_ref TEXT    NOT NULL,                     -- مرجع الحرفيّ (artisans.ref)
  status      TEXT    NOT NULL DEFAULT 'pending',   -- pending (بانتظار تصميم الإدارة) | done (تمّ)
  note        TEXT,                                 -- ملاحظة الحرفيّ (اختياري)
  created_at  INTEGER NOT NULL,
  done_at     INTEGER
);
CREATE INDEX IF NOT EXISTS idx_artisan_logo_reqs ON artisan_logo_requests(status, id DESC);

-- 🔼 ترقية قاعدة بيانات قائمة (D1 لا يدعم ADD COLUMN IF NOT EXISTS — نفّذها يدوياً مرة واحدة):
-- ALTER TABLE artisans ADD COLUMN tier TEXT NOT NULL DEFAULT 'pro';
-- ALTER TABLE artisans ADD COLUMN discount_pct INTEGER NOT NULL DEFAULT 0;
-- ALTER TABLE artisans ADD COLUMN rating_up INTEGER NOT NULL DEFAULT 0;
-- ALTER TABLE artisans ADD COLUMN rating_down INTEGER NOT NULL DEFAULT 0;
-- ALTER TABLE artisans ADD COLUMN logo_requested INTEGER NOT NULL DEFAULT 0;
-- ALTER TABLE artisan_requests ADD COLUMN pledge_ok INTEGER NOT NULL DEFAULT 0;

-- =====================================================================
--  📢 32) مساحة الإشهار الذكية القابلة للتغيير (Smart Editable Ad Banner)
--  إشهار بأعلى الصفحة الرئيسية، يعرض افتراضياً شرائح فخمة (أسود/ذهبي) عند الفراغ،
--  ويمكن للمدير العام تغييره بأحد 3 أوضاع: 🎞️ فيديو · 🖼️ صورة/بانر · ✨ الافتراضي.
--  ad_mode      : default = الإشهار الافتراضي للمنصة · video = فيديو · image = صورة/بانر
--  ad_video_url : رابط فيديو خارجي (MP4) — يُستعمل إن لم يُرفع ملف
--  ad_video_fid : file_id فيديو مرفوع إلى تيليغرام (sendVideo)
--  ad_image_fid : file_id صورة إعلان مرفوعة إلى تيليغرام (sendPhoto)
--  ad_text      : نص البانر (وضع الصورة) · ad_link : رابط عند الضغط
-- =====================================================================
INSERT OR IGNORE INTO settings(key,value) VALUES ('ad_mode','default');
INSERT OR IGNORE INTO settings(key,value) VALUES ('ad_text','');
INSERT OR IGNORE INTO settings(key,value) VALUES ('ad_link','');
INSERT OR IGNORE INTO settings(key,value) VALUES ('ad_video_url','');
INSERT OR IGNORE INTO settings(key,value) VALUES ('ad_video_fid','');
INSERT OR IGNORE INTO settings(key,value) VALUES ('ad_image_fid','');

-- =====================================================================
--  📊 33) إحصائيات المنصة الموحّدة (site_analytics) — زوار اليوم + تثبيتات الهواتف
--  تُسجَّل تلقائياً عبر POST /api/analytics/visit و POST /api/analytics/install
--  وتُقرأ عبر GET /api/analytics/stats و GET /api/admin/analytics.
-- =====================================================================
CREATE TABLE IF NOT EXISTS site_analytics (
  day        TEXT    PRIMARY KEY,                 -- YYYY-MM-DD بتوقيت الجزائر
  views      INTEGER NOT NULL DEFAULT 0,          -- 👁️ عدد زيارات المنصة لهذا اليوم
  installs   INTEGER NOT NULL DEFAULT 0,          -- 📲 عدد تثبيتات المنصة على الهواتف لهذا اليوم
  updated_at INTEGER NOT NULL
);

-- =====================================================================
--  💬 34) طلبات تخفيض السعر (التفاوض الذكي) — Price Negotiation Requests
--  يرسلها الزبون من أي رواق بيع (shop | market | estate | promo) على منتج/سيارة/منزل،
--  فيراها صاحب المحل/البائع في بوابة /partner.html والإدارة، ويقرّر:
--  ❌ لا (السعر نهائي) أو ✅ نعم (موافق على التخفيض) مع كتابة المبلغ بالدج.
-- =====================================================================
CREATE TABLE IF NOT EXISTS price_requests (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  kind           TEXT    NOT NULL DEFAULT 'shop',   -- shop | market | estate | promo
  ref_id         INTEGER,                           -- معرّف المنتج/السيارة/المنزل المعروض
  item_title     TEXT,                              -- اسم المنتج/السيارة/المنزل
  shop_name      TEXT,                              -- اسم المحل/البائع
  seller_code    TEXT,                              -- كود البائع (SHP-XXXX / MKT-XXXX) لعرض الطلب لديه
  list_price     INTEGER NOT NULL DEFAULT 0,        -- السعر المعروض وقت الطلب
  customer_name  TEXT    NOT NULL,                  -- اسم الزبون
  customer_phone TEXT    NOT NULL,                  -- رقم هاتف الزبون (يُشتق منه رابط واتساب)
  status         TEXT    NOT NULL DEFAULT 'pending',-- pending | approved | rejected
  discount_dzd   INTEGER NOT NULL DEFAULT 0,        -- 💰 قيمة التخفيض التي وافق عليها البائع (دج)
  new_price      INTEGER NOT NULL DEFAULT 0,        -- 💵 السعر الجديد بعد التخفيض (يُحسب تلقائياً)
  note           TEXT,                              -- ملاحظة/رد اختياري
  created_at     INTEGER NOT NULL,
  decided_at     INTEGER
);
CREATE INDEX IF NOT EXISTS idx_price_requests_seller ON price_requests(seller_code, status, id DESC);
CREATE INDEX IF NOT EXISTS idx_price_requests_phone  ON price_requests(customer_phone, id DESC);

-- =====================================================================
--  💼 35) منظومة التوظيف وعروض العمل وطلبات الشغل — Jobs & Employment
--   job_offers       : 📢 عروض التوظيف والعمل المتاحة (قطاع الدولة/شركة خاصة/محل تجاري)
--   job_applications : 📝 طلبات الترشّح على عرض (تصل لصاحب العرض والإدارة)
--   job_seekers      : 🙋 طلبات العمل «مطلوب عمل» التي ينشرها الباحثون عن شغل
-- =====================================================================
CREATE TABLE IF NOT EXISTS job_offers (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  ref            TEXT    UNIQUE,                    -- مرجع العرض (JOB-XXXX)
  scope          TEXT    NOT NULL DEFAULT 'commune',-- commune (بلدية ثنية الحد) | wilaya (تيسمسيلت) | national (التراب الوطني)
  issuer         TEXT    NOT NULL DEFAULT 'private',-- public (قطاع الدولة/مسابقة عمومية) | private (شركة خاصة) | shop (محل تجاري/ورشة)
  org_name       TEXT,                              -- الجهة/المؤسسة المُعلِنة
  title          TEXT    NOT NULL,                  -- عنوان المنصب
  description    TEXT,                              -- الشروط والتفاصيل
  image_fid      TEXT,                              -- صورة إعلان التوظيف (Telegram file_id)
  contact        TEXT,                              -- هاتف/جهة الاتصال (اختياري)
  publisher_code TEXT,                              -- كود الناشر المعتمد (إن نُشر بكود أخبار) — يُنشر تلقائياً
  status         TEXT    NOT NULL DEFAULT 'pending',-- pending | published | hidden | rejected
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_job_offers_status ON job_offers(status, id DESC);

CREATE TABLE IF NOT EXISTS job_applications (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id      INTEGER NOT NULL,                     -- job_offers.id
  full_name   TEXT    NOT NULL,                     -- الاسم واللقب
  phone       TEXT    NOT NULL,                     -- رقم الهاتف
  education   TEXT,                                 -- المستوى الدراسي
  experience  TEXT,                                 -- سنوات/نوع الخبرة
  note        TEXT,
  status      TEXT    NOT NULL DEFAULT 'new',       -- new | seen | accepted | rejected
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_job_applications ON job_applications(job_id, id DESC);

CREATE TABLE IF NOT EXISTS job_seekers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name   TEXT    NOT NULL,                     -- الاسم واللقب
  phone       TEXT    NOT NULL,                     -- رقم الهاتف (محمي ومخفي افتراضياً)
  education   TEXT,                                 -- المستوى الدراسي
  skill       TEXT,                                 -- الخبرة / الحرفة المطلوبة
  note        TEXT,
  job_type    TEXT    NOT NULL DEFAULT 'other',     -- 🧰 نوع العمل المطلوب: barber|cook|cleaner|seller|worker|other
  hide_phone  INTEGER NOT NULL DEFAULT 1,           -- 🔒 إخفاء رقم الهاتف (التواصل عبر المحادثة الآمنة) — مفعّل افتراضياً
  cert_fid    TEXT,                                 -- 📎 صورة الشهادة (Telegram file_id) — اختياري
  active      INTEGER NOT NULL DEFAULT 1,           -- 1 = ظاهر لأصحاب المحلات والشركات
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_job_seekers ON job_seekers(active, id DESC);

-- 💬 36) المحادثة الداخلية الآمنة داخل التطبيق (In-App Private Chat)
--   بين صاحب محل/عمل والباحث عن عمل (أو صاحب عرض)، دون إظهار أرقام الهواتف للعموم.
--   thread : مفتاح الخيط الموحّد (ctxTag:S<id>|O<id> + رقمي الطرفين مرتّبين) · يُشتق تلقائياً.
-- =====================================================================
CREATE TABLE IF NOT EXISTS job_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  thread     TEXT    NOT NULL,                      -- مفتاح المحادثة الموحّد بين الطرفين
  ctx_tag    TEXT,                                  -- سياق المحادثة: S<seekerId> (باحث) أو O<offerId> (عرض)
  subject    TEXT,                                  -- عنوان المحادثة المعروض (اسم الباحث/عنوان العرض)
  seeker_id  INTEGER,                               -- job_seekers.id (إن كانت المحادثة حول باحث عن عمل)
  offer_id   INTEGER,                               -- job_offers.id (إن كانت المحادثة حول عرض توظيف)
  from_phone TEXT    NOT NULL,                      -- رقم المُرسِل
  from_name  TEXT,                                  -- اسم المُرسِل
  to_phone   TEXT,                                  -- رقم المستهدف (محمي — لا يُعرض للعموم)
  to_code    TEXT,                                  -- كود صاحب العرض/المحل (إن وُجد)
  body       TEXT    NOT NULL,                      -- نصّ الرسالة
  is_read    INTEGER NOT NULL DEFAULT 0,            -- هل قرأها المستهدف؟
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_job_messages_thread ON job_messages(thread, id DESC);
CREATE INDEX IF NOT EXISTS idx_job_messages_to     ON job_messages(to_phone, is_read, id DESC);
CREATE INDEX IF NOT EXISTS idx_job_messages_from   ON job_messages(from_phone, id DESC);

-- =====================================================================
--  🏛️ 37) عروض التوظيف والمسابقات الرسمية في الجزائر (كاش D1 — ANEM/Wassit · DGFP · مسابقات)
--   يجلبها worker.js تلقائياً (GET /api/jobs/official) ويتجدّد دورياً مع رابط التسجيل الرسمي.
-- =====================================================================
CREATE TABLE IF NOT EXISTS job_official (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  source     TEXT    NOT NULL,                      -- anem | dgfp | concours
  source_ar  TEXT,                                  -- اسم الجهة الرسمية المعروض
  title      TEXT    NOT NULL,                      -- عنوان العرض/المسابقة
  org        TEXT,                                  -- الجهة المُعلِنة
  info       TEXT,                                  -- تفاصيل مختصرة (اختياري)
  url        TEXT    NOT NULL,                      -- 🔗 رابط التسجيل/التفاصيل الرسمي
  deadline   TEXT,                                  -- آخر أجل للترشّح (إن توفّر)
  fetched_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_job_official_source ON job_official(source, id DESC);

-- =====================================================================
--  👥 38) منظومة تواصل الزبائن (حساب شخصي + أصدقاء + محادثة خاصة + حظر وبلاغات)
--   الهوية = رقم الهاتف (phone) كما في باقي المنصة — والرقم محميّ ولا يُعرض للغرباء.
-- =====================================================================
-- 👤 الحساب الشخصي للزبون (صورة شخصية + اسم ظاهر + نبضة حضور أونلاين)
CREATE TABLE IF NOT EXISTS user_profiles (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  phone        TEXT    NOT NULL UNIQUE,            -- معرّف الحساب (رقم الهاتف — محميّ لا يُعرض للغرباء)
  display_name TEXT,                               -- الاسم الظاهر
  avatar_fid   TEXT,                               -- 🖼️ الصورة الشخصية (Telegram file_id)
  avatar       TEXT,                               -- 🖼️ نسخة الحفظ المضمون للصورة (Data URL · 320×320 JPEG) — تمنع اختفاء الصورة عند تعذّر تيليغرام
  bio          TEXT,                               -- نبذة مختصرة (اختياري)
  password_hash TEXT,                              -- 🔑 كلمة السر مُجزَّأة SHA-256 (تسجيل الدخول)
  plain_password TEXT,                             -- 🔐 نسخة نصية لكلمة السر لاسترجاع الحساب — تُعرض للمدير العام فقط في لوحة الإدارة المحميّة
  is_official  INTEGER NOT NULL DEFAULT 0,         -- 👑 1 = الحساب الرسمي الموثّق (Theniet Go 👑)
  gender       TEXT,                               -- ⚧ الجنس: 'm' ذكر · 'f' أنثى (اختياري)
  birthdate    TEXT,                               -- 🎂 تاريخ الميلاد (YYYY-MM-DD)
  show_phone   INTEGER NOT NULL DEFAULT 0,         -- 🔒 0 = إخفاء رقم الهاتف عن الناس (افتراضي) · 1 = إظهاره في حسابي
  show_birthdate INTEGER NOT NULL DEFAULT 0,       -- 🔒 0 = إخفاء تاريخ الميلاد عن الزوار · 1 = إظهاره في حسابي
  go_balance   INTEGER NOT NULL DEFAULT 0,         -- 💰 رصيد Go بالدج (محفظة الحساب الاجتماعي + التحويل للأصدقاء)
  partner_balance INTEGER NOT NULL DEFAULT 0,      -- 🏪 رصيد المحل الشريك (يُعوَّض تلقائياً عند تسليم نقدي لزبون من المحل)
  last_seen    INTEGER NOT NULL DEFAULT 0,         -- 🟢 نبضة الحضور (يُحدّثها POST /api/users/ping كل 30 ثانية)
  is_blocked   INTEGER NOT NULL DEFAULT 0,         -- ⛔ حظر نهائي من المنصة بقرار المدير العام
  blocked_reason TEXT,
  is_moderator INTEGER NOT NULL DEFAULT 0,         -- 🛡️ 1 = مراقب Theniet Go (مشرف مُعيَّن من المدير العام)
  moderated_by TEXT,                               -- 🛡️ مَن عيّن هذا المراقب (رقم المدير العام)
  moderated_at INTEGER,                            -- 🛡️ وقت التعيين
  is_recharge_agent INTEGER NOT NULL DEFAULT 0,    -- 🛡️💳 1 = مسؤول الشحن والرصيد (Recharge Agent)
  recharge_by  TEXT,                               -- 🛡️💳 مَن عيّنه وكيل شحن (رقم المدير العام)
  recharge_at  INTEGER,                            -- 🛡️💳 وقت التعيين وكيل شحن
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_profiles_seen ON user_profiles(last_seen DESC);

-- 👑 الحساب الرسمي الموثّق للمنصة (Theniet Go 👑) — يُثبَّت تلقائياً في قاعدة البيانات.
--   رقم الدخول: 0774748484 · كلمة السر: hamzahamza123 (تُخزَّن مُجزَّأة SHA-256 من الخادم عند أول دخول).
--   يدخل منه المدير العام ليتصفّح كالمستخدمين ويستقبل رسائل ومكالمات الزبائن ويردّ باسم المنصة.
INSERT OR IGNORE INTO user_profiles(phone,display_name,avatar_fid,bio,password_hash,is_official,last_seen,created_at,updated_at)
VALUES('0774748484','Theniet Go 👑',NULL,'الحساب الرسمي الموثّق لمنصة Theniet Go — ثنية الحد · خدمة 24/24',NULL,1,0,
       CAST(strftime('%s','now') AS INTEGER),CAST(strftime('%s','now') AS INTEGER));

-- 👑🖋️ الحساب الشخصي الفخم للمدير العام (hamza matene) — بإطار ذهبي وشارة توثيق رسمية.
--   رقم الدخول: 0771727334 · كلمة السر: hamzahamza123 (تُخزَّن مُجزَّأة SHA-256 من الخادم عند أول دخول).
--   له كل صلاحيات المنصة: النشر العام (Global Broadcast) · صداقة محميّة من الحظر · الحظر الشامل برقم الهاتف · مجوهرات غير محدودة ♾️💎.
INSERT OR IGNORE INTO user_profiles(phone,display_name,avatar_fid,bio,password_hash,is_official,last_seen,created_at,updated_at)
VALUES('0771727334','hamza matene',NULL,'🖋️ matene hamza — المدير العام لمنصة Theniet Go · ثنية الحد',NULL,1,0,
       CAST(strftime('%s','now') AS INTEGER),CAST(strftime('%s','now') AS INTEGER));

-- 🛡️🕐 النيابة المؤقتة (Temporary Acting Manager) — يمنحها المدير العام لأحد مراقبي Theniet Go في غيابه.
--   الاسترجاع التلقائي: بمجرد دخول المدير العام (0771727334 / 0774748484) يُنهى كل سجلّ نشط فوراً ويُعاد كامل التحكّم.
CREATE TABLE IF NOT EXISTS admin_delegates (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  moderator_phone TEXT    NOT NULL,                 -- 🛡️ رقم المراقب النائب
  moderator_name  TEXT,                             -- اسم المراقب الظاهر
  granted_by      TEXT,                             -- مَن فوّضه (رقم المدير العام)
  granted_at      INTEGER NOT NULL,                 -- وقت التفويض
  expires_at      INTEGER,                          -- 🕐 وقت انتهاء النيابة (NULL = مفتوحة حتى استرجاع المدير)
  active          INTEGER NOT NULL DEFAULT 1,       -- 1 = نيابة جارية · 0 = مُنهَاة
  ended_at        INTEGER,                          -- وقت إنهاء النيابة
  ended_reason    TEXT,                             -- سبب الإنهاء (auto_login_revert | manual | expired)
  note            TEXT
);
CREATE INDEX IF NOT EXISTS idx_admin_delegates_active ON admin_delegates(active, id DESC);

-- 🛡️ حسابات مراقبي Theniet Go (نظام النيابة المؤقتة + الرقابة)
--   is_moderator=1 في user_profiles يمنح الشارة الرسمية 🛡️ مراقبو Theniet Go وصلاحيات المراجعة.
CREATE TABLE IF NOT EXISTS moderator_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_phone TEXT    NOT NULL,                     -- 🛡️ رقم المراقب/النائب
  actor_name  TEXT,                                 -- اسم الفاعل الظاهر
  action      TEXT    NOT NULL,                     -- approve_charity | reject_charity | resolve_report | dismiss_report | block_user | grant_delegate | revert_delegate
  target      TEXT,                                 -- هدف الإجراء (معرّف منشور/رقم/سجلّ)
  detail      TEXT,                                 -- تفاصيل الإجراء
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_moderator_logs_actor ON moderator_logs(actor_phone, id DESC);

-- 💳🛡️ طلبات الشحن والرصيد (Top-Up Requests) — من رواق الشحن الموحّد للزبون.
--   kind: 'gems' مجوهرات 💎 | 'go' رصيد Go 💵 · status: pending | located | done | cancelled
--   يُرسل الطلب تلقائياً للمدير العام الرسمي + مسؤول الشحن المناوب + لوحة الإدارة.
CREATE TABLE IF NOT EXISTS topup_requests (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  phone        TEXT    NOT NULL,                      -- 👤 رقم الزبون صاحب الطلب
  name         TEXT,                                  -- اسم الزبون الظاهر
  kind         TEXT    NOT NULL,                      -- gems 💎 | go 💵
  pkg_no       INTEGER,                               -- رقم الباقة المختارة (1..4) لباقات المجوهرات
  amount_dzd   INTEGER NOT NULL DEFAULT 0,            -- 💵 المبلغ المطلوب شحنه بالدج
  gems         INTEGER NOT NULL DEFAULT 0,            -- 💎 عدد المجوهرات المطلوب
  status       TEXT    NOT NULL DEFAULT 'pending',    -- pending | located | done | cancelled
  note         TEXT,                                  -- ملاحظات إضافية من الزبون
  agent_phone  TEXT,                                  -- 🛡️💳 وكيل الشحن الذي عالج الطلب
  agent_name   TEXT,                                  -- اسم وكيل الشحن
  location_text TEXT,                                 -- 📍 نص مكان التوجّه للدفع أُرسل للزبون
  paid_kind    TEXT,                                  -- cash 🟢 دراهم جايين | credit 🔴 دين (دراهم غايبين)
  done_at      INTEGER,                               -- وقت التفعيل/الشحن الفعلي
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_topup_requests_status ON topup_requests(status, id DESC);
CREATE INDEX IF NOT EXISTS idx_topup_requests_phone  ON topup_requests(phone, id DESC);

-- ➕👥 طلبات الإضافة والحظر (status: pending | accepted | rejected | blocked)
--   يُسجَّل الحظر كصفّ status='blocked' بحيث يكون from_phone = الحاظر و to_phone = المحظور.
CREATE TABLE IF NOT EXISTS friend_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  from_phone  TEXT    NOT NULL,                    -- المُرسِل (أو الحاظر عند status='blocked')
  to_phone    TEXT    NOT NULL,                    -- المستقبِل (أو المحظور عند status='blocked')
  status      TEXT    NOT NULL DEFAULT 'pending',  -- pending | accepted | rejected | blocked
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  UNIQUE(from_phone, to_phone)
);
CREATE INDEX IF NOT EXISTS idx_friend_requests_to   ON friend_requests(to_phone, status, id DESC);
CREATE INDEX IF NOT EXISTS idx_friend_requests_from ON friend_requests(from_phone, status, id DESC);

-- 🤝 جدول الصداقة الموحّد (Dual ID & Phone): يضمن وصول طلب الصداقة للمستلم بالمعرّف أو بالرقم دون أن يضيع.
--   يُكتب بالتوازي مع friend_requests ويُقرأ في GET /api/friends/list حيث receiver_id = user.id OR receiver_phone = user.phone
CREATE TABLE IF NOT EXISTS friendships (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id     TEXT,                              -- معرّف المُرسِل (user_profiles.id) — اختياري
  sender_phone  TEXT,                              -- رقم المُرسِل (موحّد التنظيف)
  sender_name   TEXT,                              -- اسم المُرسِل الظاهر
  sender_avatar TEXT,                              -- صورة المُرسِل (file_id أو Data URL)
  receiver_id   TEXT,                              -- معرّف المستقبِل (user_profiles.id) — اختياري
  receiver_phone TEXT,                             -- رقم المستقبِل (موحّد التنظيف)
  receiver_name TEXT,                              -- اسم المستقبِل الظاهر
  status        TEXT DEFAULT 'pending',            -- pending | accepted | rejected | blocked
  created_at    DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_friendships_pair ON friendships(sender_phone, receiver_phone);
CREATE INDEX IF NOT EXISTS idx_friendships_recv ON friendships(receiver_phone, receiver_id, status);
CREATE INDEX IF NOT EXISTS idx_friendships_send ON friendships(sender_phone, status);

-- 💬 المحادثة الخاصة بين الأصدقاء المقبولين (thread = F:min~max متماثل بين الطرفين)
CREATE TABLE IF NOT EXISTS friend_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  thread     TEXT    NOT NULL,                     -- مفتاح الخيط الموحّد بين الطرفين
  from_phone TEXT    NOT NULL,                     -- رقم المُرسِل
  from_name  TEXT,                                 -- اسم المُرسِل الظاهر
  to_phone   TEXT    NOT NULL,                     -- رقم المستهدف (محميّ — لا يُعرض للعموم)
  body       TEXT    NOT NULL,                     -- نصّ الرسالة
  is_read    INTEGER NOT NULL DEFAULT 0,           -- هل قرأها المستهدف؟
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_friend_messages_thread ON friend_messages(thread, id DESC);
CREATE INDEX IF NOT EXISTS idx_friend_messages_to     ON friend_messages(to_phone, is_read, id DESC);
CREATE INDEX IF NOT EXISTS idx_friend_messages_from   ON friend_messages(from_phone, id DESC);

-- 👥 مجموعات الأصدقاء (Group Chats): ينشئها الأصدقاء للتواصل والمحادثة الجماعية
--   الأعضاء يُخزَّنون كمفاتيح أرقام مفصولة بفاصلة في عمود members (مثال: 0551112233,0664445566)
CREATE TABLE IF NOT EXISTS friend_groups (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,                    -- اسم المجموعة
  owner_phone TEXT    NOT NULL,                    -- مُنشئ المجموعة
  members     TEXT    NOT NULL DEFAULT '',         -- قائمة أرقام الأعضاء مفصولة بفواصل
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_friend_groups_owner ON friend_groups(owner_phone, id DESC);

-- 💬 رسائل المجموعات (محادثة جماعية بين أعضاء المجموعة)
CREATE TABLE IF NOT EXISTS group_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id   INTEGER NOT NULL,                     -- معرّف المجموعة
  from_phone TEXT    NOT NULL,                     -- رقم المُرسِل
  from_name  TEXT,                                 -- اسم المُرسِل الظاهر
  body       TEXT    NOT NULL,                     -- نصّ الرسالة
  is_read    INTEGER NOT NULL DEFAULT 0,           -- 1 = قرأها الأعضاء
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_group_messages_group ON group_messages(group_id, id DESC);

-- 🛡️ شكاوى وبلاغات المستخدمين ضد مستخدمين آخرين (تُعرض في لوحة المدير العام)
CREATE TABLE IF NOT EXISTS user_reports (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_phone TEXT,                             -- رقم المُشتكي
  reporter_name  TEXT,                             -- اسم المُشتكي
  reported_phone TEXT    NOT NULL,                 -- رقم المُشتكى منه (المُبلَّغ عنه)
  reported_name  TEXT,                             -- اسم المُشتكى منه
  reason         TEXT    NOT NULL,                 -- سبب الشكوى (إزعاج · كلام غير لائق · احتيال…)
  context        TEXT,                             -- سياق البلاغ (آخر رسالة/نوع الواجهة)
  status         TEXT    NOT NULL DEFAULT 'pending',-- pending | handled | dismissed
  admin_note     TEXT,                             -- ملاحظة المدير العام
  created_at     INTEGER NOT NULL,
  decided_at     INTEGER
);
CREATE INDEX IF NOT EXISTS idx_user_reports_status ON user_reports(status, id DESC);

-- =====================================================================
--  🧱 40) جدار المنشورات الشخصية + التعليقات + التفاعلات الأربعة + المشاركة
-- =====================================================================
CREATE TABLE IF NOT EXISTS user_posts (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  phone          TEXT    NOT NULL,               -- 👤 صاحب المنشور (رقم الهاتف — محميّ)
  author_name    TEXT,                           -- الاسم الظاهر لصاحب المنشور
  author_avatar  TEXT,                           -- 🖼️ صورة صاحب المنشور (file_id وقت النشر)
  body           TEXT    NOT NULL DEFAULT '',    -- نصّ المنشور
  photo_fid      TEXT,                           -- 📷 صورة المنشور (Telegram file_id)
  comment_policy TEXT    NOT NULL DEFAULT 'all', -- all مفتوح للجميع | friends للأصدقاء فقط | none ممنوع
  audience       TEXT    NOT NULL DEFAULT 'public',-- 🌍 public عام للجميع | 👥 friends للأصدقاء المقبولين فقط
  video_url      TEXT,                           -- 🎬 رابط فيديو (فيسبوك/ريلز · يوتيوب · MP4) يُعرض بمشغّل نظيف داخل التطبيق
  is_charity     INTEGER NOT NULL DEFAULT 0,     -- 🤝 1 = منشور مبادرة خيرية/حالة تبرع (يتيح التبرع برصيد Go)
  charity_show_total INTEGER NOT NULL DEFAULT 1, -- 👁️ 1 = إظهار مجموع التبرعات للجميع · 0 = إخفاؤه عن الزوار (يبقى لصاحبه والإدارة)
  charity_total_dzd INTEGER NOT NULL DEFAULT 0,  -- 💰 المبلغ الإجمالي المطلوب للمبادرة الخيرية بالدج
  charity_docs   TEXT,                           -- 📄 صور الوثائق والأدلة الرسمية (JSON array من Telegram file_ids)
  charity_status TEXT    NOT NULL DEFAULT 'approved', -- ⏳ حالة المبادرة: pending قيد المراجعة (بلا وثائق) | approved منشورة | rejected مرفوضة
  charity_reject_reason TEXT,                    -- 🚫 سبب الرفض (إن رُفضت المبادرة من الإدارة/المراقبين)
  charity_reviewed_by TEXT,                       -- 🛡️ مَن راجعها (المدير العام أو أحد مراقبي Theniet Go)
  charity_reviewed_at INTEGER,                    -- وقت المراجعة
  charity_kind   TEXT,                           -- 🤝 نوع الحالة الإنسانية: home_fire حريق منزل | severe_illness مرض شديد | homeless بدون منزل/مأوى
  is_missing     INTEGER NOT NULL DEFAULT 0,     -- 🚨 1 = بلاغ اختفاء / شخص مفقود (إشعار طوارئ عام)
  missing_name   TEXT,                           -- 🚨 اسم الشخص المفقود
  missing_age    TEXT,                           -- 🚨 عمر المفقود
  missing_desc   TEXT,                           -- 🚨 وصف المفقود والملابس التي كان يرتديها
  missing_since  TEXT,                           -- 🚨 تاريخ وساعة الاختفاء
  missing_place  TEXT,                           -- 🚨 مكان الاختفاء
  missing_phone  TEXT,                           -- 📞 رقم هاتف أهل المفقود (اتصال فوري)
  missing_lat    REAL,                           -- 📍 إحداثيات مكان الاختفاء (اختياري)
  missing_lng    REAL,                           -- 📍 إحداثيات مكان الاختفاء (اختياري)
  shared_from_id INTEGER,                        -- 🔁 إن كان مشاركة: معرّف المنشور الأصلي
  shared_from_name TEXT,                         -- 🔁 اسم صاحب المنشور الأصلي
  is_deleted     INTEGER NOT NULL DEFAULT 0,     -- 🗑️ حذف ناعم
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_posts_phone ON user_posts(phone, id DESC);
CREATE INDEX IF NOT EXISTS idx_user_posts_feed  ON user_posts(is_deleted, id DESC);
-- 🔼 ترقية قاعدة قائمة (نفّذها مرة واحدة يدوياً إن كان user_posts موجوداً مسبقاً — D1 لا يدعم ADD COLUMN IF NOT EXISTS):
-- ALTER TABLE user_posts ADD COLUMN audience TEXT NOT NULL DEFAULT 'public';   -- 🌍 عام | 👥 للأصدقاء فقط
-- ALTER TABLE user_posts ADD COLUMN video_url TEXT;                              -- 🎬 رابط فيديو المنشور
-- ALTER TABLE user_posts ADD COLUMN is_charity INTEGER NOT NULL DEFAULT 0;       -- 🤝 نشر كمبادرة خيرية / حالة تبرع
-- ALTER TABLE user_posts ADD COLUMN charity_show_total INTEGER NOT NULL DEFAULT 1; -- 👁️ 1 إظهار مجموع التبرعات للجميع · 0 إخفاؤه عن الزوار
-- ALTER TABLE user_posts ADD COLUMN charity_total_dzd INTEGER NOT NULL DEFAULT 0;  -- 💰 المبلغ الإجمالي المطلوب للمبادرة
-- ALTER TABLE user_posts ADD COLUMN charity_docs TEXT;                          -- 📄 صور الوثائق والأدلة الرسمية (JSON)
-- ALTER TABLE user_posts ADD COLUMN charity_status TEXT NOT NULL DEFAULT 'approved'; -- ⏳ pending/approved/rejected
-- ALTER TABLE user_posts ADD COLUMN charity_reject_reason TEXT;                 -- 🚫 سبب الرفض
-- ALTER TABLE user_posts ADD COLUMN charity_reviewed_by TEXT;                   -- 🛡️ مَن راجعها
-- ALTER TABLE user_posts ADD COLUMN charity_reviewed_at INTEGER;                -- وقت المراجعة
-- ALTER TABLE user_posts ADD COLUMN charity_kind TEXT;                          -- 🤝 نوع الحالة الإنسانية (حريق منزل/مرض شديد/بدون مأوى)
-- ALTER TABLE user_posts ADD COLUMN is_missing INTEGER NOT NULL DEFAULT 0;       -- 🚨 بلاغ شخص مفقود
-- ALTER TABLE user_posts ADD COLUMN missing_name TEXT;                          -- 🚨 اسم المفقود
-- ALTER TABLE user_posts ADD COLUMN missing_age TEXT;                           -- 🚨 عمر المفقود
-- ALTER TABLE user_posts ADD COLUMN missing_desc TEXT;                          -- 🚨 وصف المفقود والملابس
-- ALTER TABLE user_posts ADD COLUMN missing_since TEXT;                         -- 🚨 تاريخ وساعة الاختفاء
-- ALTER TABLE user_posts ADD COLUMN missing_place TEXT;                         -- 🚨 مكان الاختفاء
-- ALTER TABLE user_posts ADD COLUMN missing_phone TEXT;                         -- 📞 رقم هاتف أهل المفقود
-- ALTER TABLE user_posts ADD COLUMN missing_lat REAL;                           -- 📍 إحداثيات مكان الاختفاء
-- ALTER TABLE user_posts ADD COLUMN missing_lng REAL;                           -- 📍 إحداثيات مكان الاختفاء
-- ALTER TABLE user_profiles ADD COLUMN partner_balance INTEGER NOT NULL DEFAULT 0; -- 🏪 رصيد المحل الشريك (تعويض السحب النقدي)
-- ALTER TABLE user_profiles ADD COLUMN is_moderator INTEGER NOT NULL DEFAULT 0;  -- 🛡️ مراقب Theniet Go
-- ALTER TABLE user_profiles ADD COLUMN moderated_by TEXT;                        -- 🛡️ مَن عيّنه
-- ALTER TABLE user_profiles ADD COLUMN moderated_at INTEGER;                     -- 🛡️ وقت التعيين
-- ALTER TABLE user_profiles ADD COLUMN is_recharge_agent INTEGER NOT NULL DEFAULT 0;  -- 🛡️💳 مسؤول الشحن والرصيد
-- ALTER TABLE user_profiles ADD COLUMN recharge_by TEXT;                         -- 🛡️💳 مَن عيّنه وكيل شحن
-- ALTER TABLE user_profiles ADD COLUMN recharge_at INTEGER;                      -- 🛡️💳 وقت تعيينه وكيل شحن
-- ALTER TABLE group_messages ADD COLUMN is_read INTEGER NOT NULL DEFAULT 0;     -- 💬 حالة قراءة رسائل المجموعات

-- 🛡️ بلاغات المنشورات (خاصّة بمنشورات التبرع — سبب التبليغ يصل فوراً للمدير العام ومراقبي Theniet Go)
CREATE TABLE IF NOT EXISTS post_reports (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id        INTEGER NOT NULL,               -- 🧱 معرّف المنشور المُبلَّغ عنه
  post_phone     TEXT,                           -- 👤 صاحب المنشور (لتسهيل المتابعة)
  reporter_phone TEXT,                           -- 🛡️ رقم المُبلِّغ
  reporter_name  TEXT,                           -- اسم المُبلِّغ
  reason         TEXT    NOT NULL,               -- 📝 سبب التبليغ (وثائق غير صحيحة · احتيال · انتحال …)
  details        TEXT,                           -- تفاصيل إضافية
  status         TEXT    NOT NULL DEFAULT 'pending', -- pending | handled | dismissed
  handled_by     TEXT,                           -- 🛡️ مَن عالج البلاغ
  handled_at     INTEGER,                        -- وقت المعالجة
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_post_reports_status ON post_reports(status, id DESC);
CREATE INDEX IF NOT EXISTS idx_post_reports_post   ON post_reports(post_id, id DESC);


CREATE TABLE IF NOT EXISTS post_reactions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    INTEGER NOT NULL,
  phone      TEXT    NOT NULL,
  kind       TEXT    NOT NULL,                   -- love ❤️ | like 👍 | haha 😂 | sad 😢
  created_at INTEGER NOT NULL,
  UNIQUE(post_id, phone)
);
CREATE INDEX IF NOT EXISTS idx_post_reactions_post ON post_reactions(post_id);

CREATE TABLE IF NOT EXISTS post_comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    INTEGER NOT NULL,
  phone      TEXT    NOT NULL,
  name       TEXT,
  avatar_fid TEXT,
  body       TEXT    NOT NULL,
  sighting_lat  REAL,                            -- 📍 خط عرض موقع رؤية المفقود (دبوس الخريطة)
  sighting_lng  REAL,                            -- 📍 خط طول موقع رؤية المفقود (دبوس الخريطة)
  sighting_time TEXT,                            -- 🕒 الوقت الذي رآه الشاهد فيه
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_post_comments_post ON post_comments(post_id, id DESC);
-- 🔼 ترقية قاعدة قائمة (نفّذها مرة واحدة يدوياً إن كان post_comments موجوداً مسبقاً):
-- ALTER TABLE post_comments ADD COLUMN sighting_lat REAL;    -- 📍 موقع رؤية المفقود — خط العرض
-- ALTER TABLE post_comments ADD COLUMN sighting_lng REAL;    -- 📍 موقع رؤية المفقود — خط الطول
-- ALTER TABLE post_comments ADD COLUMN sighting_time TEXT;   -- 🕒 وقت رؤية المفقود

-- =====================================================================
--  💬 41) محادثة الزبون مع البائع/صاحب الإعلان (بلا كشف الأرقام) + صندوق وارد للتجار
--      الوضع المجهول 🛡️ · الموقع على الخريطة 📍 · تسجيل صوتي 🎙️ · صورة 📷
-- =====================================================================
CREATE TABLE IF NOT EXISTS contact_messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_code TEXT    NOT NULL,                  -- كود المحل/الشريك المستهدف
  buyer_phone TEXT    NOT NULL,                  -- رقم الزبون (محميّ — لا يُعرض للبائع)
  sender      TEXT    NOT NULL DEFAULT 'buyer',  -- buyer | seller
  buyer_name  TEXT,                              -- اسم الزبون الظاهر (أو «زبون مجهول» في الوضع المجهول)
  anon        INTEGER NOT NULL DEFAULT 0,        -- 🛡️ 1 = الوضع المجهول (إخفاء الاسم والرقم عن البائع)
  kind        TEXT    NOT NULL DEFAULT 'text',   -- text | image | voice | location
  body        TEXT,                              -- نصّ الرسالة (أو وصف الموقع)
  media_fid   TEXT,                              -- 📷/🎙️ معرّف الوسيط على تيليغرام
  lat         REAL,                              -- 📍 خط العرض (للموقع)
  lng         REAL,                              -- 📍 خط الطول (للموقع)
  is_read     INTEGER NOT NULL DEFAULT 0,        -- هل قرأها الطرف الآخر؟
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contact_messages_pair ON contact_messages(seller_code, buyer_phone, id DESC);
CREATE INDEX IF NOT EXISTS idx_contact_messages_read ON contact_messages(seller_code, is_read, id DESC);

-- =====================================================================
--  💸 42) تحويلات رصيد Go بين الأصدقاء (سجل كامل + إشعار الطرفين)
-- =====================================================================
CREATE TABLE IF NOT EXISTS go_transfers (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  from_phone TEXT    NOT NULL,                   -- المُرسِل
  to_phone   TEXT    NOT NULL,                   -- المُستقبِل
  amount_dzd INTEGER NOT NULL,                   -- المبلغ بالدج
  note       TEXT,                               -- ملاحظة/سبب (اختياري)
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_go_transfers_from ON go_transfers(from_phone, id DESC);
CREATE INDEX IF NOT EXISTS idx_go_transfers_to   ON go_transfers(to_phone, id DESC);


-- =====================================================================
--  📞 39) المكالمات الصوتية المجانية داخل التطبيق (WebRTC) — تبادل الإشارات عبر D1
--   بدون كشف أرقام الهواتف · تعمل مع: الأصدقاء · السائق أثناء التتبع · المتاجر المتابَعة · الحساب الرسمي
-- =====================================================================
CREATE TABLE IF NOT EXISTS calls (
  id           TEXT PRIMARY KEY,               -- معرّف المكالمة الفريد (يُولَّد في الخادم)
  caller_phone TEXT NOT NULL,
  caller_name  TEXT,
  callee_phone TEXT NOT NULL,
  callee_name  TEXT,
  kind         TEXT NOT NULL DEFAULT 'voice',  -- voice
  context      TEXT,                           -- friend | order | shop | artisan | official
  ref_id       TEXT,                           -- مرجع سياق المكالمة (رقم الطلب/كود المحل/الحرفي)
  status       TEXT NOT NULL DEFAULT 'ringing',-- ringing | accepted | ended | rejected | missed | busy
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_calls_callee ON calls(callee_phone, status, id DESC);
CREATE INDEX IF NOT EXISTS idx_calls_caller ON calls(caller_phone, status, id DESC);

-- إشارات الاتصال (offer / answer / ice / end / reject / busy) — كل صفّ موجّه لرقم محدّد
CREATE TABLE IF NOT EXISTS call_signals (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  call_id    TEXT    NOT NULL,
  from_phone TEXT    NOT NULL,
  to_phone   TEXT    NOT NULL,
  type       TEXT    NOT NULL,                 -- offer | answer | ice | end | reject | busy
  payload    TEXT,                             -- JSON (SDP/candidate)
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_call_signals_to   ON call_signals(to_phone, id);
CREATE INDEX IF NOT EXISTS idx_call_signals_call ON call_signals(call_id, id);

-- =====================================================================
--  🎮 43) صالة الألعاب العامة — غرف عامة للمبارزة أونلاين + لاعبوها
--   الألعاب: 🎲 لودو (Ludo) · 🎱 8 بول بلياردو (8 Ball Pool) · 🃏 أونو (UNO)
--   كل غرفة تتّسع للاعبَين · state = حالة اللعب (JSON) تُزامَن بين اللاعبَين · rev = عدّاد النسخ
-- =====================================================================
CREATE TABLE IF NOT EXISTS game_rooms (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  game       TEXT    NOT NULL,                 -- ludo | pool | uno
  room_no    INTEGER NOT NULL,                 -- رقم الغرفة (تصاعدي لكل لعبة)
  state      TEXT,                             -- 🎯 حالة اللعب الحالية (JSON) — تُزامَن بين اللاعبَين
  turn       INTEGER NOT NULL DEFAULT 0,       -- 🎯 دور اللاعب (seat): 0 | 1
  rev        INTEGER NOT NULL DEFAULT 0,       -- 🔄 عدّاد النسخة (لكشف تحديثات الحالة عبر الاقتراع)
  status     TEXT    NOT NULL DEFAULT 'open',  -- open | playing | closed
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_game_rooms_game ON game_rooms(game, updated_at DESC);

CREATE TABLE IF NOT EXISTS game_room_players (
  room_id    INTEGER NOT NULL,                 -- معرّف الغرفة
  phone      TEXT    NOT NULL,                 -- رقم اللاعب (محميّ — لا يُعرض للغرباء)
  name       TEXT,                             -- الاسم الظاهر للاعب
  avatar_fid TEXT,                             -- 🖼️ صورة اللاعب (Telegram file_id)
  seat       INTEGER NOT NULL DEFAULT 0,       -- مقعد اللاعب داخل الغرفة (0 | 1)
  last_seen  INTEGER NOT NULL,                 -- 🟢 نبضة الحضور (يُعتبر حاضراً إن نبض خلال GAME_ROOM_TTL)
  PRIMARY KEY (room_id, phone)
);
CREATE INDEX IF NOT EXISTS idx_game_room_players_room  ON game_room_players(room_id);
CREATE INDEX IF NOT EXISTS idx_game_room_players_phone ON game_room_players(phone);

-- =====================================================================
--  💎 44) محفظة المجوهرات (توقيع matene) + صندوق الهدايا الـ7 + سجل الحركات
--   كل حساب جديد يحصل على رصيد ترحيبي 10,000 💎 · الهدايا تُخصم وتُسجَّل بدقّة
-- =====================================================================
CREATE TABLE IF NOT EXISTS jewel_wallets (
  phone      TEXT PRIMARY KEY,                 -- رقم صاحب المحفظة
  jewels     INTEGER NOT NULL DEFAULT 0,       -- رصيد المجوهرات 💎
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS jewel_ledger (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  phone      TEXT    NOT NULL,                 -- صاحب الحركة
  amount     INTEGER NOT NULL,                 -- موجب=إضافة · سالب=خصم
  kind       TEXT    NOT NULL,                 -- welcome | recharge | gift_sent | gift_recv | admin
  note       TEXT,                             -- وصف الحركة
  ref        TEXT,                             -- مرجع (معرّف الهدية/العملية)
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jewel_ledger_phone ON jewel_ledger(phone, id DESC);

CREATE TABLE IF NOT EXISTS gifts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  from_phone TEXT,                             -- المُهدي (محميّ)
  from_name  TEXT,                             -- اسم المُهدي الظاهر
  to_phone   TEXT,                             -- المُهدى إليه
  to_name    TEXT,                             -- اسم المُهدى إليه
  gift_key   TEXT    NOT NULL,                 -- rose | heart | cedar | coffee | car | lion | crown
  price      INTEGER NOT NULL DEFAULT 0,       -- 💎 السعر المدفوع
  context    TEXT,                             -- chat | room
  game       TEXT,                             -- اللعبة إن كانت الهدية داخل غرفة لعب
  room_no    INTEGER,                          -- رقم الغرفة إن وُجد
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gifts_to   ON gifts(to_phone, id DESC);
CREATE INDEX IF NOT EXISTS idx_gifts_from ON gifts(from_phone, id DESC);

-- =====================================================================
--  🎁 44.1) هدايا المنشورات والفيديوهات — تُضاف قيمة الهدية 💎 لمحفظة صاحب المنشور
--   وتُعرض أيقونات الهدايا أسفل المنشور مع اسم وصورة المُرسِل (تكبير/إعادة عند الضغط)
-- =====================================================================
CREATE TABLE IF NOT EXISTS post_gifts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id     INTEGER NOT NULL,                 -- المنشور/الفيديو المستهدف
  from_phone  TEXT    NOT NULL,                 -- المُهدي (محميّ)
  from_name   TEXT,                             -- اسم المُهدي الظاهر
  from_avatar TEXT,                             -- 🖼️ صورة المُهدي (Telegram file_id)
  to_phone    TEXT,                             -- صاحب المنشور (مستلم المجوهرات)
  gift_key    TEXT    NOT NULL,                 -- rose | heart | cedar | coffee | car | lion | crown
  icon        TEXT,                             -- رمز الهدية
  price       INTEGER NOT NULL DEFAULT 0,       -- 💎 القيمة المضافة لمحفظة صاحب المنشور
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_post_gifts_post ON post_gifts(post_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_post_gifts_to   ON post_gifts(to_phone, id DESC);

-- =====================================================================
--  💝 44.2) تبرعات رصيد Go للمبادرات الخيرية — منشور خيري يستقبل تبرعات برصيد Go
--   يُخصم المبلغ من رصيد المتبرّع ويُضاف فوراً لرصيد صاحب المبادرة (مع التحقّق قبل الإرسال)
-- =====================================================================
CREATE TABLE IF NOT EXISTS post_donations (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id     INTEGER NOT NULL,                 -- منشور المبادرة الخيرية (أو أي منشور مفعّل فيه التبرع)
  from_phone  TEXT    NOT NULL,                 -- المتبرّع (محميّ)
  from_name   TEXT,                             -- اسم المتبرّع الظاهر (أو «متبرّع» مجهول)
  to_phone    TEXT    NOT NULL,                 -- صاحب المبادرة (مستلم التبرّع)
  amount_dzd  INTEGER NOT NULL,                 -- 💰 المبلغ بالدج من رصيد Go
  note        TEXT,                             -- رسالة تشجيعية (اختياري)
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_post_donations_post ON post_donations(post_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_post_donations_to   ON post_donations(to_phone, id DESC);

-- =====================================================================
--  💵 44.3) سجل السحب النقدي الموثّق — تسليم أموال نقدية لصاحب الحساب بتصوير بطاقة التعريف
--   يُخصم المبلغ فوراً من رصيد Go للزبون · وإذا كان التسليم من محل يُضاف لرصيد المحل (تعويض)
--   وثيقة إثبات دائمة (صورة البطاقة + المبلغ + الهاتف + التاريخ والساعة + اسم المُسلِّم)
-- =====================================================================
CREATE TABLE IF NOT EXISTS cashout_proofs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  target_phone  TEXT    NOT NULL,               -- صاحب الحساب (المستلم نقداً) — محميّ
  target_name   TEXT,                           -- اسم صاحب الحساب وقت التسليم
  amount_dzd    INTEGER NOT NULL,               -- 💵 المبلغ المُسلَّم نقداً بالدج
  id_photo_fid  TEXT,                           -- 📸 صورة بطاقة التعريف الوطنية (Telegram file_id)
  operator_kind TEXT    NOT NULL DEFAULT 'admin',-- admin (المدير العام) | partner (محل شريك)
  operator_name TEXT,                           -- اسم المُسلِّم (من سلّم المبلغ نقداً)
  shop_code     TEXT,                           -- كود المحل الشريك (إن كان التسليم من محل)
  shop_phone    TEXT,                           -- رقم/معرّف حساب المحل (لتعويض رصيده — partner_balance)
  balance_after INTEGER,                        -- رصيد Go المتبقي للزبون بعد الخصم (لقطة)
  note          TEXT,                           -- ملاحظة (اختياري)
  created_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cashout_proofs_target ON cashout_proofs(target_phone, id DESC);
CREATE INDEX IF NOT EXISTS idx_cashout_proofs_shop   ON cashout_proofs(shop_code, id DESC);

-- =====================================================================
--  💬 45) محادثة غرفة اللعب + التفاعلات السريعة + المايك + إشارات الصوت WebRTC
--   كل حدث موجّه لغرفة معيّنة ويُقرأ بالاقتراع حسب «منذ آخر معرّف»
-- =====================================================================
CREATE TABLE IF NOT EXISTS game_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id    INTEGER NOT NULL,                 -- معرّف الغرفة
  game       TEXT,                             -- ludo | pool | uno
  from_phone TEXT,                             -- مرسل الحدث
  from_name  TEXT,                             -- اسم المرسل الظاهر
  kind       TEXT    NOT NULL,                 -- chat | react | gift | mic | rtc
  payload    TEXT,                             -- نصّ الرسالة أو الإيموجي أو JSON (إشارة WebRTC)
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_game_events_room ON game_events(room_id, id);

-- =====================================================================
--  🛡️ 46) دليل بلاغ المستخدم — لقطة الشاشة المرفقة مع الشكوى
-- =====================================================================
CREATE TABLE IF NOT EXISTS report_evidence (
  report_id      INTEGER PRIMARY KEY,          -- معرّف البلاغ في user_reports
  screenshot_fid TEXT,                         -- 🖼️ لقطة الشاشة (Telegram file_id)
  created_at     INTEGER NOT NULL
);

-- =====================================================================
--  🎮 47) Theniet Games — ملف اللاعب: ⭐ النيفو (Level) + 🏆 الربح + ❌ الخسارة
--   + خصوصية عرض الهدايا والداعمين (👁️ إظهار / 🔒 إخفاء عن الزوار)
-- =====================================================================
CREATE TABLE IF NOT EXISTS game_player_stats (
  phone      TEXT PRIMARY KEY,                 -- رقم اللاعب (محميّ — لا يُعرض للغرباء)
  name       TEXT,                             -- الاسم الظاهر للاعب
  level      INTEGER NOT NULL DEFAULT 1,       -- ⭐ النيفو (يرتفع تلقائياً مع كل انتصار)
  xp         INTEGER NOT NULL DEFAULT 0,       -- نقاط الخبرة (كل 100 خبرة = مستوى)
  wins       INTEGER NOT NULL DEFAULT 0,       -- 🏆 عدد مرات الربح
  losses     INTEGER NOT NULL DEFAULT 0,       -- ❌ عدد مرات الخسارة
  show_gifts INTEGER NOT NULL DEFAULT 1,       -- 👁️ 1 = إظهار هداياي والداعمين · 0 = إخفاؤهم عن الزوار
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_game_stats_level ON game_player_stats(level DESC, wins DESC);

-- =====================================================================
--  👁️ 48) مشاهدو غرف اللعب الحيّة (Spectators) — يتفرّجون ويرسلون الهدايا دون أن يلعبوا
--   عند انتهاء الجولة ينضمّ المشاهد تلقائياً إلى الجولة الجديدة بصفته لاعباً
-- =====================================================================
CREATE TABLE IF NOT EXISTS game_spectators (
  room_id    INTEGER NOT NULL,                 -- معرّف الغرفة
  phone      TEXT    NOT NULL,                 -- رقم المشاهد
  name       TEXT,                             -- الاسم الظاهر
  avatar_fid TEXT,                             -- 🖼️ صورة المشاهد (Telegram file_id)
  last_seen  INTEGER NOT NULL,                 -- 🟢 نبضة الحضور (يُعتبر حاضراً إن نبض خلال GAME_ROOM_TTL)
  PRIMARY KEY (room_id, phone)
);
CREATE INDEX IF NOT EXISTS idx_game_spectators_room ON game_spectators(room_id, last_seen DESC);

-- =====================================================================
--  🛍️🎁 49) هدايا المنتجات الحقيقية — إرسال هدية حقيقية من محلات المنصة لصديق
--   المُرسِل يشتري منتجاً فعلياً من محل ويُوصَل لصديقه مع خدمة التوصيل (Delivery)
--   وتصل بطاقة احتفالية + إشعار في جرس 🔔 + تتبع مباشر حسب مرحلة الطلبية
-- =====================================================================
CREATE TABLE IF NOT EXISTS product_gifts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT    NOT NULL UNIQUE,        -- كود الهدية GF-XXXX
  order_code    TEXT,                           -- رمز الطلبية المرتبطة TH-xxx (للتتبع الحيّ والسائق)
  from_phone    TEXT    NOT NULL,               -- المُهدي (محميّ)
  from_name     TEXT,                           -- اسم المُهدي الظاهر
  from_avatar   TEXT,                           -- 🖼️ صورة المُهدي (Telegram file_id)
  to_phone      TEXT    NOT NULL,               -- المُهدى إليه (المستلم)
  to_name       TEXT,                           -- اسم المستلم
  product_id    INTEGER,                        -- معرّف المنتج في seller_products (إن كان منتج محل)
  product_name  TEXT    NOT NULL,               -- اسم الهدية
  product_image TEXT,                           -- 🖼️ صورة الهدية (Telegram file_id)
  shop_code     TEXT,                           -- كود المحل المصدر
  shop_ref      TEXT,                           -- معرّف المحل (seller_code) أو ref الرواق
  shop_name     TEXT,                           -- اسم المحل
  price_dzd     INTEGER NOT NULL DEFAULT 0,     -- سعر الوحدة (دج)
  qty           INTEGER NOT NULL DEFAULT 1,     -- الكمية
  delivery      INTEGER NOT NULL DEFAULT 1,     -- 1 = توصيل لباب الدار
  address       TEXT,                           -- عنوان التوصيل (يُجلب من حساب المستلم أو يحدّده المُرسِل)
  gift_note     TEXT,                           -- رسالة الهدية (اختياري)
  status        TEXT    NOT NULL DEFAULT 'preparing'
                CHECK (status IN ('preparing','on_the_way','delivered','cancelled')),
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_product_gifts_to   ON product_gifts(to_phone, id DESC);
CREATE INDEX IF NOT EXISTS idx_product_gifts_from ON product_gifts(from_phone, id DESC);
CREATE INDEX IF NOT EXISTS idx_product_gifts_shop ON product_gifts(shop_ref, id DESC);

-- =====================================================================
--  🔑 50) أكواد التسوية المالية (matene Settlement Code #MTN-XXXX)
--   تُسجَّل مستحقات التاجر/السائق لدى المنصة عند كل بيع أو توصيل،
--   وتُصفّى بإدخال كودها في لوحة المدير العام — ولا يُستعمل الكود مرتين أبداً.
-- =====================================================================
CREATE TABLE IF NOT EXISTS settlement_codes (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT    NOT NULL UNIQUE,        -- كود التسوية #MTN-XXXX
  account_kind  TEXT    NOT NULL,               -- shop | driver
  account_id    TEXT,                           -- كود المحل (SHP-XXXX) أو معرّف السائق
  account_name  TEXT,                           -- اسم التاجر أو السائق
  account_phone TEXT,                           -- رقمه (محميّ — للإدارة فقط)
  order_ref     TEXT,                           -- مرجع الطلبية/العملية (TH-xxx / STO-xxxx / GF-xxxx)
  product_name  TEXT,                           -- اسم السلعة / وصف العملية
  amount_dzd    INTEGER NOT NULL,               -- 💰 المبلغ المستحق لدى matene
  status        TEXT    NOT NULL DEFAULT 'unused'
                CHECK (status IN ('unused','used')),
  used_at       INTEGER,                        -- تاريخ التصفية (NULL = لم تُصفّ بعد)
  created_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_settlement_codes_status  ON settlement_codes(status, id DESC);
CREATE INDEX IF NOT EXISTS idx_settlement_codes_account ON settlement_codes(account_kind, account_id, status, id DESC);

-- =====================================================================
--  ⭐ 51) قائمة المفضّلين المتبادلة (Favorites) — الزبون↔السائق/الطاكسي · السائق/المحل↔الزبون
--   owner = صاحب القائمة · peer = الطرف المفضّل · تُستعمل للتواصل السريع وإرسال الموقع (GPS)
-- =====================================================================
CREATE TABLE IF NOT EXISTS favorite_links (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_kind   TEXT    NOT NULL,                 -- customer | driver | shop
  owner_ref    TEXT    NOT NULL,                 -- customer: هاتف الزبون · driver: معرّف السائق · shop: كود المحل
  owner_phone  TEXT,                             -- هاتف صاحب القائمة إن وُجد (customer)
  peer_kind    TEXT    NOT NULL,                 -- driver | taxi | customer
  peer_ref     TEXT    NOT NULL,                 -- driver/taxi: معرّف السائق · customer: هاتف الزبون
  peer_phone   TEXT,                             -- هاتف الطرف الآخر (محميّ — للاستعمال الداخلي فقط)
  peer_name    TEXT,
  peer_service TEXT,                             -- delivery | taxi
  note         TEXT,
  created_at   INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_favorite_links_uniq  ON favorite_links(owner_kind, owner_ref, peer_kind, peer_ref);
CREATE INDEX IF NOT EXISTS idx_favorite_links_owner ON favorite_links(owner_kind, owner_ref, id DESC);
CREATE INDEX IF NOT EXISTS idx_favorite_links_peer  ON favorite_links(peer_kind, peer_ref, id DESC);

-- =====================================================================
--  🔔 52) إشعارات السائقين (Driver Notifications) — جرس 🔔 في لوحة السائق
--   تُسجَّل عند إسناد طلبية/رحلة جديدة أو وصول رسالة/ملاحظة من زبون
-- =====================================================================
CREATE TABLE IF NOT EXISTS driver_notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id  INTEGER NOT NULL,
  kind       TEXT    NOT NULL DEFAULT 'order',   -- order | message | system
  title      TEXT,
  body       TEXT,
  ref_id     TEXT,
  is_read    INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_driver_notifications ON driver_notifications(driver_id, is_read, id DESC);

-- 💳 تفعيل نظام الاشتراك المدفوع إجبارياً (0 = الوضع المجاني الكامل) — يُضبط من لوحة الإدارة
INSERT OR IGNORE INTO settings(key,value) VALUES ('subscription_required','0');

-- =====================================================================
--  🎙️ 53) الغرف الصوتية المباشرة (Voice Rooms) — دردشة صوتية بمقاعد 8 + شاشة يوتيوب + ألعاب التحدي
--   صاحب الغرفة = المالك (seat 1) · عامة أو خاصة بكود PIN · مسرح قابل للتبديل (يوتيوب/ألعاب)
--   الإدارة والمراقبون يدخلون أي غرفة (حتى المقفلة) بلا كود · زرّ تبليغ فوري
-- =====================================================================
CREATE TABLE IF NOT EXISTS voice_rooms (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,                 -- اسم الغرفة
  topic       TEXT,                             -- 📌 الموضوع المثبّت في الأعلى
  cover_fid   TEXT,                             -- 🖼️ صورة غلاف الغرفة (Telegram file_id)
  cover_image TEXT,                             -- 🖼️ نسخة الحفظ المضمون لغلاف الغرفة (Data URL · 320×320 JPEG) — تمنع اختفاء الغلاف
  is_private  INTEGER NOT NULL DEFAULT 0,       -- 0 عامة | 1 خاصة بكود PIN
  pin         TEXT,                             -- 🔑 الكود السري للغرفة الخاصة
  owner_phone TEXT    NOT NULL,                 -- صاحب الغرفة (المالك)
  owner_name  TEXT,
  stage       TEXT    NOT NULL DEFAULT 'none',  -- none | youtube | games (مسرح الغرفة القابل للتبديل)
  youtube_id  TEXT,                             -- 🎬 معرّف فيديو اليوتيوب المشترك
  youtube_is_playing  INTEGER NOT NULL DEFAULT 0,  -- ⏯️ 1 = الفيديو يعمل الآن للجميع (مزامنة نفس الثانية)
  youtube_current_time REAL   NOT NULL DEFAULT 0,  -- ⏱️ الثانية الحالية للفيديو
  youtube_updated_at  INTEGER,                     -- 🕒 وقت آخر تحديث بالميلي (لزمن السيرفر) — لحساب موضع التشغيل الحيّ
  yt_video_id TEXT,                             -- 🎬 معرّف الفيديو المتزامن (يوتيوب IFrame API)
  yt_is_playing INTEGER NOT NULL DEFAULT 0,     -- ⏯️ 1 = يعمل للجميع في نفس اللحظة
  yt_time     REAL    NOT NULL DEFAULT 0,       -- ⏱️ الثانية الحالية للفيديو
  yt_updated_at INTEGER,                        -- 🕒 زمن آخر تعديل بالميلي (Date.now) للمزامنة الصارمة
  yt_volume   REAL    NOT NULL DEFAULT 100,     -- 🔊 مستوى صوت الفيديو الموحّد للجميع (0-100، يتحكم به صاحب الغرفة والمشرفون)
  game        TEXT,                             -- 🎮 لعبة التحدي الحالية: ludo | pool | uno | jackaroo
  is_locked   INTEGER NOT NULL DEFAULT 0,       -- 🔒 1 = أغلقها المدير العام/المراقبون (دخول الإدارة فقط)
  is_closed   INTEGER NOT NULL DEFAULT 0,       -- 🔚 1 = أُغلقت من صاحبها
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_voice_rooms_open  ON voice_rooms(is_closed, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_voice_rooms_owner ON voice_rooms(owner_phone, id DESC);

CREATE TABLE IF NOT EXISTS voice_room_seats (
  room_id    INTEGER NOT NULL,                 -- معرّف الغرفة
  seat       INTEGER NOT NULL,                 -- رقم المقعد 1..8 (1 = المالك/المضيف)
  phone      TEXT    NOT NULL,                 -- رقم الجالس (محميّ — لا يُعرض للغرباء)
  name       TEXT,                             -- الاسم الظاهر
  avatar_fid TEXT,                             -- 🖼️ الصورة (Telegram file_id)
  is_host    INTEGER NOT NULL DEFAULT 0,       -- 🎙️ المضيف (صاحب الغرفة)
  is_coh     INTEGER NOT NULL DEFAULT 0,       -- 🛡️ مشرف مساعد (Co-Host)
  hand       INTEGER NOT NULL DEFAULT 0,       -- ✋ رفع اليد / طلب المايك
  mic_on     INTEGER NOT NULL DEFAULT 0,       -- 🎙️ المايك مفتوح (متحدّث الآن)
  last_seen  INTEGER NOT NULL,                 -- 🟢 نبضة الحضور
  PRIMARY KEY (room_id, seat)
);
CREATE INDEX IF NOT EXISTS idx_voice_seats_room  ON voice_room_seats(room_id, seat);
CREATE INDEX IF NOT EXISTS idx_voice_seats_phone ON voice_room_seats(phone);

CREATE TABLE IF NOT EXISTS voice_room_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id    INTEGER NOT NULL,                 -- الغرفة
  from_phone TEXT,                             -- المرسل
  from_name  TEXT,                             -- الاسم الظاهر
  kind       TEXT    NOT NULL,                 -- chat | gift | react | sound | sys | rtc
  payload    TEXT,                             -- النصّ أو رمز الهدية أو JSON (إشارة WebRTC موجّهة للمقصود)
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_voice_msgs_room ON voice_room_messages(room_id, id);

-- 🔊 جدول تبادل إشارات الصوت الفعلي بين الأعضاء (WebRTC Signaling) — الغرف الصوتية + المكالمات الخاصة
CREATE TABLE IF NOT EXISTS voice_signals (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  scope      TEXT    NOT NULL DEFAULT 'room',  -- room = غرفة صوتية · call = مكالمة خاصة
  ref_id     TEXT    NOT NULL,                 -- معرّف الغرفة أو المكالمة
  from_phone TEXT    NOT NULL,                 -- المُرسل
  to_phone   TEXT    NOT NULL,                 -- المقصود (إشارة موجّهة)
  kind       TEXT    NOT NULL DEFAULT 'rtc',   -- rtc | sdp | ice | bye
  payload    TEXT,                             -- JSON (SDP/candidate)
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_voice_signals_ref ON voice_signals(scope, ref_id, to_phone, id);

CREATE TABLE IF NOT EXISTS voice_room_reports (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id        INTEGER NOT NULL,             -- الغرفة المُبلَّغ عنها
  room_name      TEXT,
  reporter_phone TEXT,                         -- المُبلِّغ (محميّ)
  reporter_name  TEXT,
  reason         TEXT,                         -- سبب التبليغ
  details        TEXT,                         -- تفاصيل إضافية
  status         TEXT    NOT NULL DEFAULT 'open', -- open | handled | dismissed
  handled_by     TEXT,
  handled_at     INTEGER,
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_voice_reports_status ON voice_room_reports(status, id DESC);
CREATE INDEX IF NOT EXISTS idx_voice_reports_room   ON voice_room_reports(room_id, id DESC);

-- =====================================================================
--  💌 54) بطاقات الدعوة الذكية التفاعلية (Interactive Smart Invitations)
--   خطوبة/عرس · نجاح BAC/BEM · عيد ميلاد · حجة/عمرة · ختان/مناسبة عائلية
--   + اختيار القاعة (ثنية الحد) / المنزل (GPS) / موقع مخصّص على الخريطة
--   + 📵 خيار «ممنوع التصوير» + بطاقة حكّ تفاعلية + توقيع matene hamza — Theniet Go
-- =====================================================================
CREATE TABLE IF NOT EXISTS invitations (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT    NOT NULL UNIQUE,       -- كود الدعوة في الرابط (INV-XXXXXXXX)
  host_phone    TEXT,                          -- 📞 رقم صاحب الدعوة (محميّ — للإشعارات فقط)
  host_name     TEXT    NOT NULL,              -- اسم صاحب الدعوة (يظهر في البطاقة وفي Open Graph)
  guest_name    TEXT,                          -- اسم المدعو (NULL = دعوة عامة)
  is_public     INTEGER NOT NULL DEFAULT 0,    -- 0 = دعوة شخصية · 1 = دعوة عامة
  event_kind    TEXT    NOT NULL DEFAULT 'wedding', -- wedding | bac | bem | birthday | hajj | family
  event_title   TEXT,                          -- عنوان مخصّص للدعوة (اختياري)
  message       TEXT,                          -- كلمة/رسالة الدعوة (قابلة للتعديل)
  event_date    TEXT,                          -- تاريخ الحدث YYYY-MM-DD
  event_day     TEXT,                          -- اسم اليوم + رقمه (مثال: الجمعة 15 أوت 2026)
  event_time    TEXT,                          -- ساعة البدء HH:MM
  event_at      INTEGER,                       -- ⏱️ طابع زمني للحدث (اختياري — للعدّاد)
  venue_kind    TEXT    NOT NULL DEFAULT 'hall', -- hall قاعة | home المنزل (GPS) | custom موقع مخصّص على الخريطة
  venue_key     TEXT,                          -- aziz | chami | misyabis | fasih | home | custom
  venue_name    TEXT,                          -- اسم مكان الحفل
  venue_addr    TEXT,                          -- عنوان نصّي للمكان
  venue_lat     REAL,                          -- 📍 إحداثيات المكان
  venue_lng     REAL,                          -- 📍 إحداثيات المكان
  venue_map_url TEXT,                          -- 🗺️ رابط الخريطة المباشر (Google Maps)
  no_photo      INTEGER NOT NULL DEFAULT 0,    -- 📵 1 = ممنوع التصوير (تظهر عبارة الخصوصية في البطاقة)
  guest_count   INTEGER NOT NULL DEFAULT 0,    -- 🎟️ عدّاد الضيوف المؤكدين (يُحدَّث عند كل تأكيد)
  is_deleted    INTEGER NOT NULL DEFAULT 0,    -- 🗑️ حذف ناعم
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_invitations_code ON invitations(code);
CREATE INDEX IF NOT EXISTS idx_invitations_host ON invitations(host_phone, id DESC);

-- =====================================================================
--  🎟️ 55) تأكيدات حضور الضيوف (Invitation RSVP) — «سأحضر بإذن الله»
--   تُحفظ مرة واحدة لكل مدعو (بالرقم إن سجّل الدخول، أو بالاسم للزوار)،
--   ويصل إشعار فوري لصاحب الدعوة بتأكيد الحضور مع تحديث قائمة الضيوف المؤكدين.
-- =====================================================================
CREATE TABLE IF NOT EXISTS invitation_rsvps (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  invitation_id INTEGER NOT NULL,              -- معرّف الدعوة
  inv_code      TEXT,                          -- كود الدعوة (للدعم السريع)
  guest_phone   TEXT,                          -- 📞 رقم المؤكِّد (محميّ — قد يكون فارغاً للزائر)
  guest_name    TEXT    NOT NULL,              -- ✍️ اسم المؤكِّد (يظهر لصاحب الدعوة لتنظيم الضيافة)
  status        TEXT    NOT NULL DEFAULT 'in', -- in = سأحضر بإذن الله
  note          TEXT,                          -- ملاحظة اختيارية من المدعو
  created_at    INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_inv_rsvps_uniq ON invitation_rsvps(invitation_id, guest_phone);
CREATE INDEX IF NOT EXISTS idx_inv_rsvps_inv ON invitation_rsvps(invitation_id, id DESC);

-- =====================================================================
--  ⚔️ 56) تحدّي الغرف المباشر (Room vs Room PK Battle) — ثنية الحد
--   صاحب غرفة (الفريق الأزرق 🟦) يبرمج تحدّياً بموعد محدّد ويختار مقاعد فريقه
--   ثم يرسل دعوة لقائد الخصم (الفريق الأحمر 🟥) ليملأ مقاعده ويوافق على التحدّي.
--   مؤقّت تنازلي حيّ + 🎚️ شريط قوة مزدوج (أزرق ↔ أحمر) + 🎁 تقسيم هدايا تلقائي
--   على مقاعد الفريق + 👥 «أنا معكم» لعدّاد الجمهور الداعم + Open Graph مشاركة.
-- =====================================================================
CREATE TABLE IF NOT EXISTS pk_challenges (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  code            TEXT    NOT NULL UNIQUE,      -- كود التحدّي في الرابط (PK-XXXXXXXX)
  game            TEXT,                         -- 🎮 لعبة اختيارية للتحدّي
  title           TEXT,                         -- 🏷️ عنوان التحدّي
  cover_fid       TEXT,                         -- 🖼️ صورة غلاف غرفة التحدّي (Telegram file_id)
  host_room_id    INTEGER,                      -- 🟦 غرفة قائد الفريق الأزرق
  host_phone      TEXT,                         -- 📞 قائد الفريق الأزرق (صاحب الغرفة)
  host_name       TEXT,
  opp_room_id     INTEGER,                      -- 🟥 غرفة قائد الفريق الأحمر
  opp_phone       TEXT,                         -- 📞 قائد الفريق الأحمر (الخصم)
  opp_name        TEXT,
  blue_seats      TEXT,                         -- 🟦 مقاعد الفريق الأزرق JSON [{phone,name,avatar_fid}]
  red_seats       TEXT,                         -- 🟥 مقاعد الفريق الأحمر JSON [{phone,name,avatar_fid}]
  blue_power      INTEGER NOT NULL DEFAULT 0,   -- 🎚️ قوة الشريط الأزرق (مجموع قيم الهدايا)
  red_power       INTEGER NOT NULL DEFAULT 0,   -- 🎚️ قوة الشريط الأحمر
  blue_supporters INTEGER NOT NULL DEFAULT 0,   -- 👥 عدد جمهور «أنا معكم» للأزرق
  red_supporters  INTEGER NOT NULL DEFAULT 0,   -- 👥 عدد جمهور «أنا معكم» للأحمر
  status          TEXT    NOT NULL DEFAULT 'pending', -- pending | accepted | live | ended | declined | cancelled
  duration        INTEGER NOT NULL DEFAULT 600, -- ⏱ مدة التحدّي (ثوان) بعد الموعد
  scheduled_at    INTEGER,                      -- ⏰ موعد بدء التحدّي (طابع زمني)
  invited_at      INTEGER,
  accepted_at     INTEGER,
  started_at      INTEGER,
  ended_at        INTEGER,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pk_challenges_code   ON pk_challenges(code);
CREATE INDEX IF NOT EXISTS idx_pk_challenges_status ON pk_challenges(status, id DESC);
CREATE INDEX IF NOT EXISTS idx_pk_challenges_host   ON pk_challenges(host_phone, id DESC);
CREATE INDEX IF NOT EXISTS idx_pk_challenges_opp    ON pk_challenges(opp_phone, id DESC);

-- =====================================================================
--  👥 57) جمهور التحدّي «أنا معكم» (PK Supporters) — داعمو كل فريق
--   صفّ واحد لكل رقم في كل تحدٍّ (فريق أزرق أو أحمر) + مجموع مجوهرات دعمه.
-- =====================================================================
CREATE TABLE IF NOT EXISTS pk_supporters (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  challenge_id INTEGER NOT NULL,                -- معرّف التحدّي
  phone        TEXT,                            -- 📞 رقم الداعم (محميّ — قد يكون فارغاً لزائر)
  name         TEXT,                            -- الاسم الظاهر للداعم
  team         TEXT    NOT NULL,                -- blue | red (الجهة التي يشجّعها)
  gems         INTEGER NOT NULL DEFAULT 0,      -- 💎 مجموع مجوهرات دعمه للفريق
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pk_supporters_uniq ON pk_supporters(challenge_id, phone);
CREATE INDEX IF NOT EXISTS idx_pk_supporters_ch   ON pk_supporters(challenge_id, team, gems DESC);
CREATE INDEX IF NOT EXISTS idx_pk_supporters_phone ON pk_supporters(phone, id DESC);

-- =====================================================================
--  🚫 58) حظر الغرف الصوتية (Voice Room Bans) — لمنع المخالف من العودة للغرفة
--   يملك صاحب الغرفة ومشرفوه (Co-Hosts) الحظر وفكّ الحظر.
--   ⛔ حصانة مطلقة: لا يُحظر أي حساب إدارة/مراقب Theniet Go (يُتجاهل الحظر تلقائياً).
-- =====================================================================
CREATE TABLE IF NOT EXISTS voice_room_bans (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id    INTEGER NOT NULL,                  -- الغرفة
  phone      TEXT    NOT NULL,                  -- 📞 المحظور (محميّ)
  name       TEXT,                              -- الاسم الظاهر
  by_phone   TEXT,                              -- 📞 من قام بالحظر (المالك/المشرف)
  by_name    TEXT,
  reason     TEXT,                              -- سبب الحظر (اختياري)
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_voice_bans_uniq ON voice_room_bans(room_id, phone);
CREATE INDEX IF NOT EXISTS idx_voice_bans_room ON voice_room_bans(room_id, id DESC);

-- =====================================================================
--  👁️ 59) عدّاد المشاهدين/المتواجدين الحيّ (Live Room Viewers) — كل الغرف
--   نبضة حضور واحدة لكل رقم في كل غرفة (صوتية/لعبة/تحدٍّ) — دخول +1 · خروج −1.
-- =====================================================================
CREATE TABLE IF NOT EXISTS room_viewers (
  kind       TEXT    NOT NULL,                  -- voice | game | pk (نوع الغرفة)
  room_id    INTEGER NOT NULL,                  -- معرّف الغرفة
  phone      TEXT    NOT NULL,                  -- 📞 الحاضر (محميّ)
  name       TEXT,                              -- الاسم الظاهر
  avatar_fid TEXT,                              -- 🖼️ الصورة
  role       TEXT    NOT NULL DEFAULT 'viewer', -- host | speaker | viewer | player | spectator | supporter
  team       TEXT,                              -- blue | red (أثناء التحدّي)
  last_seen  INTEGER NOT NULL,                  -- 🟢 نبضة الحضور
  PRIMARY KEY (kind, room_id, phone)
);
CREATE INDEX IF NOT EXISTS idx_room_viewers_live ON room_viewers(kind, room_id, last_seen);
