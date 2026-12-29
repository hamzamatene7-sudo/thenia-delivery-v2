// =====================================================================
//  Theniet Go — خدمات إلكترونية ثنية الحد — Cloudflare Worker (D1 + Telegram + Static Assets)
//  الأسرار المطلوبة: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID,
//                    TELEGRAM_WEBHOOK_SECRET, ADMIN_PASSWORD, DRIVER_PIN_SALT
// =====================================================================

const SERVICES = {
  delivery: '🛵 توصيل عادي',
  parcel: '📦 توصيل طرود',
  taxi: '🚕 تاكسي',
  seat: '💺 حجز مقعد'
};
const TWO_POINT = new Set(['parcel', 'taxi', 'seat']);
const STATUS_AR = {
  pending: '⏳ قيد المراجعة',
  accepted: '✅ تم القبول',
  on_the_way: '🛵 السائق في الطريق',
  delivered: '🏁 تم التوصيل',
  cancelled: '❌ ملغى',
  alt_proposed: '⚠️ المنتج غير متوفر - تم اقتراح بديل',
  alt_approved: '✅ تمت الموافقة على البديل - جاري التوصيل',
  alt_rejected: '🚫 رفض الزبون البديل'
};
const SETTING_KEYS = ['free_delivery_threshold', 'center_lat', 'center_lng', 'base_fee', 'per_km', 'road_factor',
  'taxi_base', 'taxi_per_km', 'seat_base', 'seat_per_km', 'km_extra_price',
  'publish_fee', 'trial_days', 'vip_month_price', 'admin_priority_secs', 'promo_fee',
  'sub_price_once', 'sub_price_month', 'sub_price_6m', 'sub_price_year',
  'go_office_lat', 'go_office_lng', 'sourcing_deposit_dzd',
  'taxi58_deposit_enabled', 'taxi58_deposit_dzd', 'taxi58_deposit_commission_pct',
  'taxi_dispatch_secs', 'taxi_charge_secs', 'taxi_commission_pct',
  'driver_commission_dzd', 'salefni_amount_dzd',
  'local_fee_dzd', 'far_fee_dzd',
  'promo_delivery_fee', 'promo_hold_minutes',
  'clinic_deposit_enabled', 'clinic_deposit_dzd', 'clinic_deposit_commission_pct',
  // 💎 اقتصاد المجوهرات وباقات الشحن (قابلة للتحكم الكامل من لوحة المدير العام)
  'welcome_gems', 'gift_recv_pct',
  'pkg1_dzd', 'pkg1_gems', 'pkg2_dzd', 'pkg2_gems', 'pkg3_dzd', 'pkg3_gems', 'pkg4_dzd', 'pkg4_gems'];
const MAX_PHOTO = 6 * 1024 * 1024;

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (m, s = 400) => new HttpError(s, m);

// ---------------------------------------------------------------- helpers
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'access-control-max-age': '86400'
};
const json = (data, status = 200, h = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS, ...h } });

const now = () => Math.floor(Date.now() / 1000);
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const money = n => `${Math.round(n)} دج`;
const mmss = s => String(Math.floor(Math.max(0, s) / 60)).padStart(2, '0') + ':' + String(Math.max(0, s) % 60).padStart(2, '0');
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

function normPhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('00213')) d = '0' + d.slice(5);
  else if (d.startsWith('213')) d = '0' + d.slice(3);
  else if (/^[567]\d{8}$/.test(d)) d = '0' + d;
  return /^0\d{8,9}$/.test(d) ? d : null;
}
const intl = p => '+213' + p.slice(1);
const gmaps = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
const waLink = (phone, text) => `https://wa.me/213${phone.slice(1)}?text=${encodeURIComponent(text)}`;

// ---------------------------------------------------------------- 🚫 الحظر الشامل (إخلاف الوعد)
// يرجع سجلّ الحظر إن كان الرقم مقيداً، أو null إن كان سليماً
async function isBlocked(env, phone) {
  const p = normPhone(phone);
  if (!p) return null;
  return await env.DB.prepare('SELECT reason FROM blocked_users WHERE phone=? AND active=1').bind(p).first();
}
// بوابة إجبارية قبل قبول أي طلب: تمنع الإرسال وترفق سبب الحظر ليُعرض للشخص
async function blockGuard(env, phone) {
  const b = await isBlocked(env, phone);
  if (b) {
    const e = new HttpError(403, '⛔ تم تقييد رقمك من الحجز في منصة Theniet Go');
    e.blocked = true; e.reason = b.reason || '';
    throw e;
  }
}

function hex(bytes) { return [...bytes].map(b => b.toString(16).padStart(2, '0')).join(''); }
// 🔡 ترميز بايتات إلى Base64 على دفعات (لتضمين صور التوثيق داخل مستند HTML مؤقّت بلا استدعاءات ضخمة)
function b64FromBytes(bytes) {
  let s = ''; const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}
const randHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));
function safeEq(a, b) {
  a = String(a ?? ''); b = String(b ?? '');
  let r = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) r |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return r === 0;
}
const b64u = s => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => atob(s.replace(/-/g, '+').replace(/_/g, '/'));
async function hmac(secret, msg) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg))));
}

// ---------------------------------------------------------------- limiter
async function limit(env, key, max, windowSec) {
  const t = now();
  const r = await env.DB.prepare(
    `INSERT INTO rate_limits(k,n,reset_at) VALUES(?,1,?)
     ON CONFLICT(k) DO UPDATE SET
       n = CASE WHEN reset_at < ? THEN 1 ELSE n+1 END,
       reset_at = CASE WHEN reset_at < ? THEN ? ELSE reset_at END
     RETURNING n`).bind(key, t + windowSec, t, t, t + windowSec).first();
  return r.n <= max;
}
const ipOf = req => req.headers.get('cf-connecting-ip') || 'local';

// ---------------------------------------------------------------- admin auth
async function adminToken(env) {
  const exp = now() + 12 * 3600;
  const p = b64u(JSON.stringify({ exp }));
  return p + '.' + await hmac(env.ADMIN_PASSWORD, 'admin:' + p);
}
async function requireAdmin(req, env) {
  const h = req.headers.get('authorization') || '';
  const [p, sig] = h.replace(/^Bearer\s+/i, '').split('.');
  if (!p || !sig || !env.ADMIN_PASSWORD) throw bad('غير مصرح', 401);
  if (!safeEq(sig, await hmac(env.ADMIN_PASSWORD, 'admin:' + p))) throw bad('غير مصرح', 401);
  let d; try { d = JSON.parse(unb64u(p)); } catch { throw bad('غير مصرح', 401); }
  if (!d.exp || d.exp < now()) throw bad('انتهت الجلسة، سجّل الدخول من جديد', 401);
}

// ---------------------------------------------------------------- settings / pricing
async function getSettings(env) {
  const rows = (await env.DB.prepare('SELECT key,value FROM settings').all()).results || [];
  const S = {}; for (const r of rows) S[r.key] = r.value;
  const out = { site_url: S.site_url || '' };
  for (const k of SETTING_KEYS) out[k] = num(S[k]);
  if (!out.road_factor) out.road_factor = 1.3;
  // 💳 العربون الإجباري لرحلات سيارات الأجرة مفعّل افتراضياً إن لم يُضبط الإعداد بعد
  if (!('taxi58_deposit_enabled' in S)) out.taxi58_deposit_enabled = 1;
  // ⏱/💼 قاعدة الـ30 دقيقة لقفل عمولة C.Go — قيم افتراضية إن لم تُضبط بعد
  if (!('taxi_dispatch_secs' in S)) out.taxi_dispatch_secs = 1800;   // مهلة إسناد المدير العام (ثانية)
  if (!('taxi_charge_secs' in S)) out.taxi_charge_secs = 1800;       // مهلة شحن رصيد C.Go للسائق (ثانية)
  if (!('taxi_commission_pct' in S)) out.taxi_commission_pct = 10;   // نسبة عمولة الرحلة على رصيد C.Go
  // 💼 عمولة ثابتة على كل طلبية توصيل/طاكسي محلي في الوضع المدفوع + 🤝 قيمة سلفلي
  if (!('driver_commission_dzd' in S)) out.driver_commission_dzd = 20;   // عمولة الطلبية (دج)
  if (!('salefni_amount_dzd' in S)) out.salefni_amount_dzd = 100;        // سلفة سلفلي القصوى (دج)
  // 🛵🚖 تسعيرة التوصيل/الطاكسي الموحّدة القابلة للتحكم من الإدارة (بدل حساب المسافة المعقّد)
  if (!('local_fee_dzd' in S)) out.local_fee_dzd = 100;                  // داخل ثنية الحد (حي إلى حي)
  if (!('far_fee_dzd' in S)) out.far_fee_dzd = 200;                      // المناطق / المسافات البعيدة
  // 🧠 نافذة الطلب الذكية: رسوم التوصيل لباب المنزل + المهلة الافتراضية للحجز العادي
  if (!('promo_delivery_fee' in S)) out.promo_delivery_fee = 100;        // رسوم التوصيل (دج)
  if (!('promo_hold_minutes' in S)) out.promo_hold_minutes = 30;         // مهلة الحجز العادي (دقائق)
  // 🎁 وضع النشر المجاني/المدفوع (مفتاحان نصّيان خارج SETTING_KEYS الرقمية)
  out.free_mode = num(S.free_mode) ? 1 : 0;
  out.free_sections = String(S.free_sections || 'all');
  // 💳 باقات الاشتراك وموقع مكتب Theniet Go (مفاتيح نصّية)
  out.go_office_link = String(S.go_office_link || '');
  out.go_office_name = String(S.go_office_name || 'مكتب Theniet Go — ثنية الحد');
  // 🔍 وضع خدمة التوريد الخاصة «مالقيتش حاجتك؟»: free = كوموندي مجاناً · deposit = يتطلّب دفع ضمان مسبق
  out.sourcing_pay_mode = (String(S.sourcing_pay_mode || 'free') === 'deposit') ? 'deposit' : 'free';
  // 🩺 ضمان العربون بـ رصيد Go للأطباء والمخابر — مغلق افتراضياً (الوضع المجاني بدون عربون)
  if (!('clinic_deposit_enabled' in S)) out.clinic_deposit_enabled = 0;         // 1 = مفعّل · 0 = الوضع المجاني
  if (!('clinic_deposit_dzd' in S)) out.clinic_deposit_dzd = 100;               // قيمة العربون الافتراضية (دج)
  if (!('clinic_deposit_commission_pct' in S)) out.clinic_deposit_commission_pct = 10; // عمولة المنصة على العربون (%)
  // 🛠️ الحرفيون والمهنيون: الوضع المجاني (1) أو تفعيل الدفع/رصيد Go (0) + قيمة الاشتراك بالدج
  out.artisans_free_mode = num(S.artisans_free_mode ?? 1) ? 1 : 0;
  out.artisans_fee_dzd = Math.max(0, Math.floor(num(S.artisans_fee_dzd)));
  // 💳 تفعيل نظام الاشتراك المدفوع إجبارياً (0 = الوضع المجاني الكامل — لا رسوم على المنصة)
  out.subscription_required = num(S.subscription_required) ? 1 : 0;
  // 📢 الإشهار العلوي القابل للتغيير (Smart Editable Ad Banner) — أوضاع: default | video | image
  out.ad_mode = (S.ad_mode === 'video' || S.ad_mode === 'image') ? S.ad_mode : 'default';
  out.ad_text = String(S.ad_text || '');
  out.ad_link = String(S.ad_link || '');
  out.ad_video_url = String(S.ad_video_url || '');
  out.ad_video_set = S.ad_video_fid ? 1 : 0;
  out.ad_image_set = S.ad_image_fid ? 1 : 0;
  // 💎 اقتصاد المجوهرات: الرصيد الترحيبي + نسبة وصول الهدية للمُستلِم (منع التحايل)
  if (!('welcome_gems' in S)) out.welcome_gems = 10000;                 // 🎁 المجوهرات المجانية للحساب الجديد
  if (!('gift_recv_pct' in S)) out.gift_recv_pct = 60;                  // 💎 نسبة ما يصل للمُستلِم من قيمة الهدية (%)
  // 💳 باقات الشحن الـ4 الرسمية (السعر بالدج + عدد المجوهرات) — قيم افتراضية إن لم تُضبط
  const _pkgDef = [[500, 500], [1000, 1000], [1500, 1500], [2000, 2000]];
  for (let i = 0; i < 4; i++) {
    const dk = 'pkg' + (i + 1) + '_dzd', gk = 'pkg' + (i + 1) + '_gems';
    if (!(dk in S)) out[dk] = _pkgDef[i][0];
    if (!(gk in S)) out[gk] = _pkgDef[i][1];
  }
  // 🔄 مناوبة المنصة اليومية (مفتاحان نصّيان: رقم المناوب + تاريخ اليوم)
  out.platform_duty_phone = normPhone(S.platform_duty_phone) || '';
  out.platform_duty_date = String(S.platform_duty_date || '');
  return out;
}
// 💳 باقات الشحن الأربع (تُقرأ من الإعدادات وتُعاد كمصفوفة موحّدة)
function topupPackages(S) {
  const out = [];
  for (let i = 1; i <= 4; i++) {
    const dzd = Math.max(0, Math.floor(num(S['pkg' + i + '_dzd'])));
    const gems = Math.max(0, Math.floor(num(S['pkg' + i + '_gems'])));
    if (dzd > 0 || gems > 0) out.push({ n: i, dzd, gems });
  }
  return out;
}

// 📢 الإشهار العلوي العام — يُقرأ من الإعدادات ويعود للافتراضي دائماً عند الفراغ (لا تبقى المساحة فارغة)
async function getAd(env) {
  const rows = (await env.DB.prepare('SELECT key,value FROM settings').all()).results || [];
  const S = {}; for (const r of rows) S[r.key] = r.value;
  const mode = (S.ad_mode === 'video' || S.ad_mode === 'image') ? S.ad_mode : 'default';
  return {
    mode,
    video: S.ad_video_fid ? '/api/ad-media?k=video' : String(S.ad_video_url || ''),
    image: S.ad_image_fid ? '/api/ad-media?k=image' : '',
    text: String(S.ad_text || ''),
    link: String(S.ad_link || '')
  };
}

// 📢 تحديث الإشهار العلوي من لوحة المدير (3 أوضاع: 🎞️ فيديو · 🖼️ صورة · ✨ افتراضي)
//  • يقبل JSON أو multipart (رفع ملف فيديو advid / صورة adimg إلى تيليغرام).
async function adminAdUpdate(req, env) {
  const { b, files } = await parseBody(req);
  const put = (k, v) => env.DB.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(k, String(v == null ? '' : v));
  const st = [];
  // 🎞️ رفع ملف فيديو جديد (MP4) → تيليغرام
  const vid = (files.advid || [])[0];
  if (vid && vid.size > 0) {
    if (vid.size > 19 * 1024 * 1024) throw bad('حجم الفيديو كبير جداً (الحد 19 ميغا عبر تيليغرام) — استعمل رابط فيديو خارجي (MP4) للأحجام الأكبر');
    const fid = await uploadVideoToTg(env, vid, vid.name || 'ad.mp4');
    if (fid) st.push(put('ad_video_fid', fid));
  }
  // 🖼️ رفع صورة إعلان جديدة → تيليغرام
  const img = (files.adimg || [])[0];
  if (img && img.size > 0) {
    const fid = await uploadToTg(env, img, img.name || 'ad.jpg');
    if (fid) st.push(put('ad_image_fid', fid));
  }
  // 🗑️ إزالة الوسائط المرفوعة عند الطلب
  if ('clear_video' in b && num(b.clear_video)) st.push(put('ad_video_fid', ''));
  if ('clear_image' in b && num(b.clear_image)) st.push(put('ad_image_fid', ''));
  // 🔗 رابط فيديو خارجي (يُستعمل إن لم يُرفع ملف)
  if ('video_url' in b) {
    const u = String(b.video_url || '').trim();
    if (u && !/^https?:\/\/[^\s]+$/i.test(u)) throw bad('رابط الفيديو غير صالح (يجب أن يبدأ بـ http)');
    st.push(put('ad_video_url', u));
  }
  // 📝 نص البانر (وضع الصورة)
  if ('text' in b) st.push(put('ad_text', String(b.text || '').trim().slice(0, 200)));
  // 🔗 رابط عند الضغط على البانر
  if ('link' in b) {
    const u = String(b.link || '').trim();
    if (u && !/^https?:\/\/[^\s]+$/i.test(u) && !/^\//.test(u)) throw bad('الرابط غير صالح');
    st.push(put('ad_link', u));
  }
  // 🎛️ الوضع المختار
  if ('mode' in b) st.push(put('ad_mode', ['video', 'image', 'default'].includes(String(b.mode)) ? String(b.mode) : 'default'));
  if (st.length) await env.DB.batch(st);
  const S = await getSettings(env);
  return json({
    ok: true,
    ad: await getAd(env),
    settings: {
      ad_mode: S.ad_mode, ad_text: S.ad_text, ad_link: S.ad_link, ad_video_url: S.ad_video_url,
      ad_video_set: S.ad_video_set, ad_image_set: S.ad_image_set
    }
  });
}

// 💳 باقات الاشتراك + موقع مكتب Theniet Go — تُبنى من الإعدادات وتُرسَل للواجهات
function subsPayload(S) {
  return {
    free_mode: num(S.free_mode) ? 1 : 0,
    prices: {
      once: Math.max(0, Math.floor(num(S.sub_price_once, 0))),
      month: Math.max(0, Math.floor(num(S.sub_price_month, 0))),
      m6: Math.max(0, Math.floor(num(S.sub_price_6m, 0))),
      year: Math.max(0, Math.floor(num(S.sub_price_year, 0)))
    },
    office: {
      name: S.go_office_name || 'مكتب Theniet Go — ثنية الحد',
      lat: (S.go_office_lat != null && S.go_office_lat !== '' ? num(S.go_office_lat) : null),
      lng: (S.go_office_lng != null && S.go_office_lng !== '' ? num(S.go_office_lng) : null),
      link: S.go_office_link || ''
    }
  };
}

// 🟢 هل القسم مشمول بالوضع المجاني؟ (S.free_mode مفعّل) — يشمل كل خدمات المنصة
//    ما عدا 🎮 البلاي ستيشن الذي يبقى دائماً تحت إدارة المنصة حصراً.
function freeFor(S, section) {
  if (!num(S.free_mode)) return false;
  if (section === 'ps') return false;
  return true;
}

// 🔒 قفل الاشتراك الذكي (Paywall): يُطبَّق فقط عند تفعيل نظام الاشتراك المدفوع من الإدارة
//    subscription_required=1 + لم يُضبط تاريخ انتهاء (أو انتهى) ⇒ الحساب مقفل (تُموّه بيانات الزبون).
//    استمرار وصول الإشعارات مضمون — لكن هوية الزبون وتفاصيل رسالته تبقى مموّهة حتى التجديد.
function subLockFor(S, expiresAt) {
  const required = num(S.subscription_required) ? 1 : 0;
  if (!required) return { required: 0, locked: 0, expires_at: null };
  const exp = (expiresAt != null && expiresAt !== '') ? Math.floor(num(expiresAt)) : null;
  const locked = !(exp && exp > now()) ? 1 : 0;
  return { required: 1, locked, expires_at: exp };
}
const SUB_LOCK_MSG = '🔒 لديك إشعار/رسالة جديدة من زبون! يُرجى تجديد اشتراكك في Theniet Go لكشف هوية الزبون والردّ على طلبيته فوراً.';
// تمويه هوية الزبون داخل تفاصيل الطلبيات/الرسائل عند القفل
const lockName = n => '🔒 «زبون مقفل»';
const lockPhone = p => '🔒 ••••••' + String(p || '').slice(-2);
// توجيه الطلبيات: مجاني → مباشرة للمزوّد/صاحب المحل (مع سجلّ كامل للإدارة) · مدفوع → عبر المدير ثم المشرفين
const freeRoute = (S, service) => freeFor(S, service);
function km(a, b, S) {
  const R = 6371, r = x => x * Math.PI / 180;
  const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h)) * (S.road_factor || 1.3);
}
const r10 = n => Math.max(0, Math.round(n / 10) * 10);

// نفس هذه الدالة موجودة في الواجهة (public/js/common.js) للعرض الفوري — الخادم هو المرجع
function baseFee(S, service, pickup, drop, seats) {
  const center = { lat: S.center_lat, lng: S.center_lng };
  if (service === 'delivery') return drop.fee != null ? drop.fee : r10(S.base_fee + S.per_km * km(center, drop, S));
  const d = km(pickup, drop, S);
  if (service === 'parcel') return r10(S.base_fee + S.per_km * d);
  if (service === 'taxi') return r10(S.taxi_base + S.taxi_per_km * d);
  return r10(S.seat_base + S.seat_per_km * d) * seats;
}
function totals(o, S, items = o.items_total) {
  const free = o.service === 'delivery' && S.free_delivery_threshold > 0 && items >= S.free_delivery_threshold;
  const fee = o.fee_override != null ? o.fee_override : (free ? 0 : o.fee_base);
  return { items_total: items, free_delivery: free ? 1 : 0, fee, total: items + fee };
}

// ---------------------------------------------------------------- telegram
async function tg(env, method, body) {
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error('TELEGRAM_BOT_TOKEN missing');
  const isFD = body instanceof FormData;
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: isFD ? {} : { 'content-type': 'application/json' },
    body: isFD ? body : JSON.stringify(body)
  });
  const d = await r.json().catch(() => ({}));
  if (!d.ok) throw new Error(`Telegram ${method}: ${d.description || r.status}`);
  return d.result;
}
const siteBase = (env, S, req) => (S.site_url || env.SITE_URL || new URL(req.url).origin).replace(/\/+$/, '');
const trackUrl = (base, o) => `${base}/track?id=${o.code}&k=${o.track_token}`;

function orderText(o, S, base, max) {
  const t = totals(o, S);
  const L = [];
  L.push(`🆕 <b>طلب ${esc(o.code)}</b> — ${SERVICES[o.service]}`);
  L.push(`📌 ${STATUS_AR[o.status]}`);
  // 🛡️ أسبقية المدير العام: عدّاد تنازلي واضح أثناء نافذة الـ60 ثانية
  if (!o.admin_taken && o.admin_priority_until && o.admin_priority_until > now()) {
    L.push(`🛡️ <b>أسبقية المدير العام: ${mmss(o.admin_priority_until - now())}</b> — الطلب لك وحدك قبل تحويله تلقائياً للعامل المناوب.`);
    if (o.assigned_worker_id) L.push('👷 محوَّل إلى العامل المناوب');
  } else if (o.admin_taken) {
    L.push('🛡️ <b>الطلب مغلق لصالح المدير العام</b> (يخدمه بنفسه)');
  } else if (o.assigned_worker_id) {
    L.push('👷 <b>محوَّل إلى العامل المناوب</b> — رقم الزبون متاح له في الواجهة الليلية.');
  }
  L.push(`👤 ${esc(o.customer_name)}`);
  L.push(`📞 ${intl(o.customer_phone)}`);
  if (o.service === 'seat') L.push(`💺 عدد المقاعد: ${o.seats}`);
  else if (o.service === 'taxi' && o.seats) L.push(`👥 عدد الركاب: ${o.seats}`);
  if (o.pickup_label) L.push(`📍 من: ${esc(o.pickup_label)}`);
  if (o.drop_label) L.push(`🏁 إلى: ${esc(o.drop_label)}`);
  if (o.note) L.push(`📝 ${esc(o.note.length > 300 ? o.note.slice(0, 300) + '…' : o.note)}`);
  if (o.service === 'delivery') L.push(`🛍 المنتجات: ${money(t.items_total)}`);
  L.push(`🚚 ${o.service === 'delivery' ? 'التوصيل' : 'الأجرة'}: ${t.free_delivery && o.fee_override == null ? 'مجاني 🎉' : money(t.fee)}${o.fee_override != null ? ' (معدّل يدوياً)' : ''}`);
  L.push(`💰 <b>الإجمالي: ${money(t.total)}</b>`);
  if (o.alt_state === 'proposed' || o.alt_state === 'approved' || o.alt_state === 'rejected') {
    L.push(`🔄 البديل: ${esc(o.alt_name || '')}${o.alt_price != null ? ' — ' + money(o.alt_price) : ''} (${{ proposed: 'بانتظار الزبون', approved: 'وافق الزبون', rejected: 'رفض الزبون' }[o.alt_state]})`);
  }
  L.push(`🔗 ${trackUrl(base, o)}`);
  L.push('');
  L.push('⚠️ <i>تذكير للسائقين: شغّلوا الـ GPS في هاتفكم قبل الضغط على أزرار التوجيه.</i>');
  const s = L.join('\n');
  return max && s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function waCustomerText(o, S, base) {
  const t = totals(o, S);
  return `مرحباً ${o.customer_name} 👋\nطلبك رقم ${o.code} (${SERVICES[o.service].replace(/^\S+\s/, '')})\nالحالة: ${STATUS_AR[o.status]}\nالإجمالي: ${money(t.total)}\nتتبع طلبك مباشرة من هنا:\n${trackUrl(base, o)}`;
}

function orderKeyboard(o, S, base) {
  const kb = [];
  // 🛡️ أسبقية المدير العام: زرّ بارز يظهر للمدير أثناء نافذة الـ60 ثانية فقط
  if (!o.admin_taken && o.admin_priority_until && o.admin_priority_until > now()) {
    kb.push([{ text: `🛡️ موافق — أخدم هذا الطلب بنفسي (المدير) ${mmss(o.admin_priority_until - now())}`, callback_data: `m:${o.code}` }]);
  }
  if (TWO_POINT.has(o.service)) {
    if (o.pickup_lat != null) kb.push([{ text: '📍 1. التوجه لنقطة الاستلام / الانطلاق', url: gmaps(o.pickup_lat, o.pickup_lng) }]);
    if (o.drop_lat != null) kb.push([{ text: '🏁 2. التوجه لنقطة التسليم / الوجهة', url: gmaps(o.drop_lat, o.drop_lng) }]);
  } else if (o.drop_lat != null) {
    kb.push([{ text: '🚀 ابدأ التوجيه نحو الزبون (GPS)', url: gmaps(o.drop_lat, o.drop_lng) }]);
  }
  kb.push([
    { text: '✅ قبول', callback_data: `s:${o.code}:accepted` },
    { text: '🛵 في الطريق', callback_data: `s:${o.code}:on_the_way` },
    { text: '🏁 تم', callback_data: `s:${o.code}:delivered` }
  ]);
  const row = [{ text: '❌ إلغاء', callback_data: `s:${o.code}:cancelled` }];
  if (o.service === 'delivery' || o.service === 'parcel') row.unshift({ text: '⚠️ غير متوفر / بديل', callback_data: `a:${o.code}` });
  kb.push(row);
  kb.push([{ text: '📲 إرسال رابط التتبع للزبون (واتساب)', url: waLink(o.customer_phone, waCustomerText(o, S, base)) }]);
  return { inline_keyboard: kb };
}

async function tgConfigured(env) { return !!(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID); }

// ---------------------------------------------------------------- 🤖 توجيه تلقرام الذكي — 5 بوتات مستقلة حسب القسم
// السروس: TG_ADMIN (المدير العام — رقابة مالية كاملة) · TG_STAFF (فريق الإدارة — تقرير ليلي بلا حصة المدير)
// TG_DRIVERS (طلبيات التوصيل + VIP مخفي) · TG_PS (بلايستيشن) · TG_PARTNERS (محلات thenya go)
const maskDz = p => /^0\d{8,9}$/.test(p) ? p.slice(0, 2) + '••••••' + p.slice(-2) : p;
const BOT_DEFS = {
  admin:   { token: 'TG_ADMIN_TOKEN',    chat: 'TG_ADMIN_CHAT_ID' },
  staff:   { token: 'TG_STAFF_TOKEN',    chat: 'TG_STAFF_CHAT_ID' },
  drivers: { token: 'TG_DRIVERS_TOKEN',  chat: 'TG_DRIVERS_CHAT_ID' },
  ps:      { token: 'TG_PS_TOKEN',       chat: 'TG_PS_CHAT_ID' },
  partners:{ token: 'TG_PARTNERS_TOKEN', chat: 'TG_PARTNERS_CHAT_ID' }
};
// الإرسال غير مُعطِّل دائماً: fallback للبوت الرئيسي عند غياب السر المخصص
async function bot(env, name) {
  const d = BOT_DEFS[name];
  if (d && env[d.token] && env[d.chat]) return { token: env[d.token], chat: env[d.chat] };
  return (await tgConfigured(env)) ? { token: env.TELEGRAM_BOT_TOKEN, chat: env.TELEGRAM_CHAT_ID } : null;
}
async function botSend(env, name, text, opts = {}) {
  try {
    const b = await bot(env, name);
    if (!b) return false;
    await tg(env, 'sendMessage', { chat_id: b.chat, parse_mode: 'HTML', disable_web_page_preview: true, ...opts, text });
    return true;
  } catch (e) { console.log('botSend[' + name + ']', e.message); return false; }
}
// إرسال صورة عبر بوت محدّد (يُستعمل لصورة المكان التي يقف فيها الزبون مع إحداثياته)
async function botSendPhoto(env, name, photo, caption, opts = {}) {
  try {
    const b = await bot(env, name);
    if (!b) return false;
    const fd = new FormData();
    fd.append('chat_id', b.chat);
    fd.append('caption', String(caption || '').slice(0, 1024));
    fd.append('parse_mode', 'HTML');
    if (opts.reply_markup) fd.append('reply_markup', JSON.stringify(opts.reply_markup));
    fd.append('photo', photo, 'place.jpg');
    await tg(env, 'sendPhoto', fd);
    return true;
  } catch (e) { console.log('botSendPhoto[' + name + ']', e.message); return false; }
}
// الطلبات التجارية للسائقين: أرقام الزبائن مقنّعة 06••••••90
const driversText = t => String(t || '').replace(/0\d{8,9}/g, m => maskDz(m));

async function sendOrderToTelegram(env, o, S, base, photo) {
  // شارة أولوية ×2 على الطلب أثناء ليلة برمانوس النشطة
  const bn = await bermanosActiveNight(env);
  const prio = bn ? '⚡ <b>أولوية برمانوس ×2</b> — يُسنَد هذا الطلب لأحد سائقي البرمانوس أولاً (تُحتسب الطلبية ×2 له)\n\n' : '';
  const kb = orderKeyboard(o, S, base);
  if (photo) {
    const fd = new FormData();
    fd.append('chat_id', env.TELEGRAM_CHAT_ID);
    fd.append('caption', prio + orderText(o, S, base, 1000));
    fd.append('parse_mode', 'HTML');
    fd.append('reply_markup', JSON.stringify(kb));
    fd.append('photo', photo, 'order.jpg');
    const m = await tg(env, 'sendPhoto', fd);
    const best = (m.photo || []).slice(-1)[0];
    return { message_id: m.message_id, file_id: best ? best.file_id : null, has_photo: 1 };
  }
  const m = await tg(env, 'sendMessage', {
    chat_id: env.TELEGRAM_CHAT_ID, text: prio + orderText(o, S, base), parse_mode: 'HTML',
    reply_markup: kb, disable_web_page_preview: true
  });
  return { message_id: m.message_id, file_id: null, has_photo: 0 };
}

async function refreshTg(env, o, S, base) {
  if (!o.tg_message_id || !(await tgConfigured(env))) return;
  const kb = orderKeyboard(o, S, base);
  try {
    if (o.tg_has_photo) {
      await tg(env, 'editMessageCaption', { chat_id: env.TELEGRAM_CHAT_ID, message_id: o.tg_message_id, caption: orderText(o, S, base, 1000), parse_mode: 'HTML', reply_markup: kb });
    } else {
      await tg(env, 'editMessageText', { chat_id: env.TELEGRAM_CHAT_ID, message_id: o.tg_message_id, text: orderText(o, S, base), parse_mode: 'HTML', reply_markup: kb, disable_web_page_preview: true });
    }
  } catch (e) { if (!/not modified/i.test(e.message)) console.log('refreshTg', e.message); }
}

async function notifyTg(env, o, text, markup) {
  if (!(await tgConfigured(env))) return;
  try {
    await tg(env, 'sendMessage', {
      chat_id: env.TELEGRAM_CHAT_ID, text, parse_mode: 'HTML',
      reply_to_message_id: o.tg_message_id || undefined, allow_sending_without_reply: true,
      reply_markup: markup, disable_web_page_preview: true
    });
  } catch (e) { console.log('notifyTg', e.message); }
}

// ---------------------------------------------------------------- orders core
const getOrder = (env, code) => env.DB.prepare('SELECT * FROM orders WHERE code=?').bind(String(code || '').toUpperCase()).first();
const ev = (env, id, actor, event, detail) =>
  env.DB.prepare('INSERT INTO order_events(order_id,actor,event,detail,created_at) VALUES(?,?,?,?,?)').bind(id, actor, event, detail ?? null, now()).run();

async function setStatus(env, o, status, actor) {
  if (!STATUS_AR[status]) throw bad('حالة غير صالحة');
  const altState = (o.alt_state === 'proposed' && status !== 'alt_proposed') ? 'withdrawn' : o.alt_state;
  await env.DB.prepare('UPDATE orders SET status=?, alt_state=?, updated_at=? WHERE id=?').bind(status, altState, now(), o.id).run();
  await ev(env, o.id, actor, 'status', status);
  // 🔔 إشعارات التتبّع الحيّ والوصول للزبون (توصيل / طاكسي)
  try {
    if (status === 'on_the_way' && o.status !== 'on_the_way' && o.customer_phone) {
      await pushCustomer(env, o.customer_phone, 'track', '🚖 السائق/الطاكسي في الطريق إليك',
        `طلبك ${o.code} انطلق مع السائق الآن — اضغط هنا للتتبّع المباشر على الخريطة (GPS).`, orderTrackLink(o), o.code);
    } else if (status === 'delivered' && o.status !== 'delivered' && o.customer_phone) {
      const rcode = '#' + String(o.code || '').replace(/\D/g, '');
      await pushCustomer(env, o.customer_phone, 'arrived', '📍 وصل السائق/الطاكسي إلى موقعك الآن',
        `طلبك ${o.code} وصل — الرمز: ${rcode}. شكراً لاستعمالك Theniet Go.`, orderTrackLink(o), o.code);
    }
  } catch { }
  // 🎁 مكافأة C.Go Bonus: عند إتمام كل طلبية ناجحة لمحل (يُمنح +100 دج كل 10 طلبيات)
  if (status === 'delivered' && o.status !== 'delivered' && o.shop_id) {
    try { await cgoOnOrderDelivered(env, o.shop_id); } catch (e) { console.log('cgo bonus', e.message); }
  }
  // 🛍️🎁 مزامنة حالة هدية المنتج المرتبطة بهذه الطلبية (تجهيز → سائق في الطريق → تسليم)
  try { await syncGiftFromOrder(env, o.id, status); } catch (e) { console.log('gift sync', e.message); }
  return getOrder(env, o.code);
}

async function applyAlt(env, o, { name, price, note, file_id }, actor) {
  await env.DB.prepare(`UPDATE orders SET status='alt_proposed', alt_state='proposed', alt_name=?, alt_price=?, alt_note=?, alt_file_id=?, updated_at=? WHERE id=?`)
    .bind(name || 'بديل', price, note || null, file_id || null, now(), o.id).run();
  await ev(env, o.id, actor, 'alt_proposed', `${name || ''} | ${price ?? ''}`);
  return getOrder(env, o.code);
}

function publicOrder(o, S, withToken) {
  const t = totals(o, S);
  const pt = (lat, lng, label) => lat == null ? null : { lat, lng, label };
  const altT = (o.alt_state === 'proposed' && o.alt_price != null) ? totals(o, S, o.alt_price) : null;
  return {
    code: o.code, k: withToken ? o.track_token : undefined,
    service: o.service, status: o.status, name: o.customer_name, phone: o.customer_phone, seats: o.seats,
    pickup: pt(o.pickup_lat, o.pickup_lng, o.pickup_label), drop: pt(o.drop_lat, o.drop_lng, o.drop_label),
    shop_name: o.shop_name || null, item_type: o.item_type || null, drop_text: o.drop_label || null,
    customer_loc: (o.customer_lat != null && o.customer_lng != null)
      ? { lat: o.customer_lat, lng: o.customer_lng, at: o.customer_loc_at || null } : null,
    note: o.note, items_total: t.items_total, fee: t.fee, fee_base: o.fee_base, fee_overridden: o.fee_override != null,
    free_delivery: !!t.free_delivery && o.fee_override == null, total: t.total,
    has_photo: !!o.photo_file_id,
    alt: { state: o.alt_state, name: o.alt_name, price: o.alt_price, note: o.alt_note, has_photo: !!o.alt_file_id, new_total: altT ? altT.total : null, new_fee: altT ? altT.fee : null },
    driver_loc: (o.assigned_driver_id && o.status === 'on_the_way' && o.driver_lat != null)
      ? { lat: o.driver_lat, lng: o.driver_lng, at: o.driver_loc_at } : null,
    can_edit: o.status === 'pending', created_at: o.created_at, updated_at: o.updated_at
  };
}

function resolvePoint(pt, hoods, required, what) {
  if (!pt || (pt.hood_id == null && pt.lat == null)) { if (required) throw bad(`حدّد ${what}`); return null; }
  if (pt.hood_id != null && pt.hood_id !== '') {
    const h = hoods.get(Number(pt.hood_id));
    if (!h) throw bad('الحي المختار غير متوفر، اختر حياً آخر');
    return { lat: h.lat, lng: h.lng, hood_id: h.id, label: h.name, fee: h.fee };
  }
  const lat = Number(pt.lat), lng = Number(pt.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw bad(`إحداثيات ${what} غير صالحة`);
  return { lat, lng, hood_id: null, label: String(pt.label || '').trim().slice(0, 80) || null, fee: null };
}

async function loadHoods(env, activeOnly = true) {
  const rows = (await env.DB.prepare(`SELECT * FROM neighborhoods ${activeOnly ? 'WHERE active=1' : ''} ORDER BY sort_order, name`).all()).results || [];
  return rows;
}

async function createOrder(req, env, url) {
  if (!(await limit(env, 'order:' + ipOf(req), 8, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  let data, photo = null, placePhoto = null;
  const ct = req.headers.get('content-type') || '';
  try {
    if (ct.includes('multipart/form-data')) {
      const fd = await req.formData();
      data = JSON.parse(fd.get('data') || '{}');
      const f = fd.get('photo');
      if (f && typeof f === 'object' && f.size) photo = f;
      const fp = fd.get('place_photo');
      if (fp && typeof fp === 'object' && fp.size) placePhoto = fp;
    } else data = await req.json();
  } catch { throw bad('بيانات غير صالحة'); }
  if (photo) {
    if (!String(photo.type).startsWith('image/')) throw bad('الملف المرفق ليس صورة');
    if (photo.size > MAX_PHOTO) throw bad('الصورة كبيرة جداً');
  }
  if (placePhoto) {
    if (!String(placePhoto.type).startsWith('image/')) throw bad('صورة المكان ليست صورة صالحة');
    if (placePhoto.size > MAX_PHOTO) throw bad('صورة المكان كبيرة جداً');
  }

  const service = data.service;
  if (!SERVICES[service]) throw bad('نوع الخدمة غير صالح');
  const phone = normPhone(data.phone);
  if (!phone) throw bad('رقم الهاتف غير صالح');
  await blockGuard(env, phone); // 🚫 فحص الحظر الشامل قبل قبول الطلب
  const name = String(data.name || '').trim().slice(0, 60);
  if (name.length < 2) throw bad('اكتب اسمك');
  const note = String(data.note || '').trim().slice(0, 1000);
  const seats = service === 'seat' ? Math.min(4, Math.max(1, Math.floor(num(data.seats, 1))))
    : service === 'taxi' ? Math.min(4, Math.max(1, Math.floor(num(data.seats, 1)))) : 1;
  const itemsIn = service === 'delivery' ? Math.floor(num(data.items_total)) : 0;
  if (itemsIn < 0 || itemsIn > 1e7) throw bad('قيمة المنتجات غير صالحة');

  const S = await getSettings(env);
  const hoods = new Map((await loadHoods(env)).map(h => [h.id, h]));
  const two = TWO_POINT.has(service);
  const drop = resolvePoint(data.drop, hoods, true, two ? 'نقطة التسليم / الوجهة' : 'موقعك');
  const pickup = resolvePoint(data.pickup, hoods, two, 'نقطة الاستلام / الانطلاق');
  const pickupLabel = two ? pickup.label : String(data.pickup_label || '').trim().slice(0, 80) || null;

  // 🛵🚖 تسعيرة موحّدة قابلة للتحكم من الإدارة: داخل المدينة (local) أو منطقة/مسافة بعيدة (far)
  //    يُلغي حساب المسافة المعقّد في التوصيل/الطاكسي/الطرود، ويُرجع السعر الثابت الذي يختاره الزبون بوضوح.
  const zone = (service === 'delivery' || service === 'parcel' || service === 'taxi') && (data.zone === 'far' || data.zone === 'local')
    ? data.zone : null;
  const fee_base = zone
    ? Math.max(0, Math.floor(num(zone === 'far' ? S.far_fee_dzd : S.local_fee_dzd, zone === 'far' ? 200 : 100)))
    : baseFee(S, service, pickup, drop, seats);
  const o0 = { service, items_total: itemsIn, fee_base, fee_override: null };
  const t = totals(o0, S);
  const ts = now();

  const ins = await env.DB.prepare(
    `INSERT INTO orders(code,track_token,service,customer_phone,customer_name,seats,
       pickup_lat,pickup_lng,pickup_label,pickup_hood_id,drop_lat,drop_lng,drop_label,drop_hood_id,
       note,items_total,fee_base,free_delivery,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind('TMP-' + randHex(6), randHex(12), service, phone, name, seats,
      pickup ? pickup.lat : null, pickup ? pickup.lng : null, pickupLabel, pickup ? pickup.hood_id : null,
      drop.lat, drop.lng, drop.label, drop.hood_id,
      note, itemsIn, fee_base, t.free_delivery, ts, ts).run();
  const id = ins.meta.last_row_id;
  const code = 'TH-' + (100 + id);
  await env.DB.prepare('UPDATE orders SET code=? WHERE id=?').bind(code, id).run();

  // 📡 طلب الرادار الذكي: الزبون اختار سائقاً بعينه من قائمة الأقرب → إرسال مباشر فوري له + نسخة كاملة للإدارة
  const radarDriverId = Math.floor(num(data.driver_id, 0));
  let radarDriver = null;
  if (radarDriverId) radarDriver = await env.DB.prepare('SELECT id,name FROM drivers WHERE id=? AND is_active=1').bind(radarDriverId).first();

  // 🛡️ أسبقية المدير العام: نافذة 60 ثانية حصرية قبل تحويل الطلب للعامل المناوب
  // 🟢 في «الوضع المجاني»: تمرّ الطلبية مباشرة للمزوّد/السائق مع سجلّ رقابي كامل للإدارة (بلا أسبقية).
  const freeR = freeRoute(S, service);
  const prioSecs = Math.max(30, Math.min(600, Math.floor(num(S.admin_priority_secs, 60)) || 60));
  if (radarDriver) {
    // 📡 إسناد فوري مباشر للسائق الذي اختاره الزبون من دائرة الرادار
    await env.DB.prepare(`UPDATE orders SET routing_mode='radar', assigned_driver_id=?, status='accepted' WHERE id=?`).bind(radarDriver.id, id).run();
    // 🔔 جرس السائق: طلبية/رحلة جديدة أُسندت إليه مباشرة من الرادار
    try { await driverNotify(env, radarDriver.id, 'order', '🛵 طلبية/رحلة جديدة أُسندت إليك', `الطلبية ${code} — ${SERVICES[service]} · توجّه نحو الزبون الآن.`, code); } catch { }
  } else if (freeR) {
    await env.DB.prepare(`UPDATE orders SET routing_mode='free' WHERE id=?`).bind(id).run();
  } else {
    await env.DB.prepare(`UPDATE orders SET routing_mode='paid', admin_priority_until=? WHERE id=?`).bind(ts + prioSecs, id).run();
  }

  // سجل الزبائن: نحفظ نقطة الزبون الأساسية (التسليم في التوصيل العادي، والانطلاق في غيره)
  const me = service === 'delivery' ? drop : pickup;
  await env.DB.prepare(
    `INSERT INTO customers(phone,name,neighborhood_id,last_lat,last_lng,orders_count,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?)
     ON CONFLICT(phone) DO UPDATE SET name=excluded.name, neighborhood_id=excluded.neighborhood_id,
       last_lat=excluded.last_lat, last_lng=excluded.last_lng, orders_count=orders_count+1, updated_at=excluded.updated_at`)
    .bind(phone, name, me.hood_id, me.lat, me.lng, ts, ts).run();
  await ev(env, id, 'customer', 'created', service);

  let o = await getOrder(env, code);
  // 🔔 إشعار تأكيد الطلبية + زرّ التتبّع المباشر على الخريطة (GPS) — يصل فور تسجيل أي طلبية
  try { await pushCustomer(env, phone, 'order', '✅ تم تسجيل طلبيتك بنجاح',
    `طلبك ${code} (${SERVICES[service]}) قيد المعالجة — اضغط هنا لتتبّع موقع الطلبية على الخريطة (GPS).`,
    orderTrackLink(o), code); } catch { }
  const base = siteBase(env, S, req);
  let tgOk = false;
  if (await tgConfigured(env)) {
    try {
      const r = await sendOrderToTelegram(env, o, S, base, photo);
      await env.DB.prepare('UPDATE orders SET tg_message_id=?, photo_file_id=?, tg_has_photo=?, tg_ok=1 WHERE id=?').bind(r.message_id, r.file_id, r.has_photo, id).run();
      tgOk = true;
      if (freeR) {
        // 🟢 الوضع المجاني: نسخة رقابية كاملة للمدير (بلا أسبقية) + إرسال مباشر للمزوّد/السائقين فوراً
        await botSend(env, 'admin',
          `🎁 <b>طلب جديد ${esc(code)}</b> — ${SERVICES[service]} (الوضع المجاني)\n` +
          `👤 ${esc(name)} — ${intl(phone)}\n💰 الإجمالي: ${money(t.total)}\n📍 ${esc(drop.label || 'ثنية الحد')}\n` +
          `📌 وُجّه مباشرة للمزوّد/السائق — مسجّل كاملاً لديك. 🔗 ${trackUrl(base, o)}`);
        await botSend(env, 'drivers', driversText(`🛵 <b>طلبية جاهزة ${esc(code)}</b> — ${SERVICES[service]} 🎁 (وضع مجاني — مباشرة)\n📍 ${esc(drop.label || 'ثنية الحد')}\n💰 الأجرة: ${money(t.fee)}\n📞 الزبون: ${maskDz(phone)}\n🔗 ${trackUrl(base, o)}`));
        await botSend(env, 'staff', `🎁 طلبية ${esc(code)} — ${SERVICES[service]} — ${money(t.total)} — وضع مجاني (وصلت المزوّد مباشرة).`);
      } else {
        // بوت المدير العام: نسخة رقابية بأرقام كاملة + زرّ الأسبقية (🛡️) مع عدّاد الدقيقة
        await botSend(env, 'admin',
          `🛡️ <b>طلب جديد ${esc(code)}</b> — ${SERVICES[service]}\n` +
          `⏱ <b>أسبقيتك ${mmss(prioSecs)}</b> — الطلب لك وحدك الآن قبل تحويله تلقائياً للعامل المناوب.\n` +
          `👤 ${esc(name)} — ${intl(phone)}\n💰 الإجمالي: ${money(t.total)}\n📍 ${esc(drop.label || 'ثنية الحد')}\n🔗 ${trackUrl(base, o)}`,
          { reply_markup: { inline_keyboard: [[{ text: '🛡️ موافق — أخدم هذا الطلب بنفسي (المدير)', callback_data: `m:${code}` }]] } });
        // بوت السائقين: نسخة العمل بأرقام مقنّعة (06••••••90)
        await botSend(env, 'drivers', driversText(`🛵 <b>طلبية جاهزة ${esc(code)}</b> — ${SERVICES[service]}\n📍 ${esc(drop.label || 'ثنية الحد')}\n💰 الأجرة: ${money(t.fee)}\n📞 الزبون: ${maskDz(phone)}\n🔗 ${trackUrl(base, o)}`));
      }
    } catch (e) {
      console.log('sendOrderToTelegram failed', e.message);
      await ev(env, id, 'system', 'telegram_failed', e.message.slice(0, 200));
    }
  }
  // 📡 إشعار الرادار: نسخة كاملة للإدارة + إعلان للسائقين بأن الطلبية أُسندت مباشرة
  if (radarDriver) {
    await botSend(env, 'admin',
      `📡 <b>طلب رادار ${esc(code)}</b> — ${SERVICES[service]}\n🛡️ أسبقيتك: الطلب أُرسل مباشرة للسائق الذي اختاره الزبون من دائرة البحث الذكي.\n` +
      `👤 ${esc(name)} — ${intl(phone)}\n🚗 السائق المختار: ${esc(radarDriver.name)}\n💰 الإجمالي: ${money(t.total)}\n📍 ${esc(drop.label || 'ثنية الحد')}\n🔗 ${trackUrl(base, o)}`).catch(() => {});
    await botSend(env, 'drivers', `📡 <b>طلبية رادار ${esc(code)}</b> — ${SERVICES[service]}\n✅ أُسندت مباشرة للسائق: ${esc(radarDriver.name)}\n📍 ${esc(drop.label || 'ثنية الحد')}\n💰 الأجرة: ${money(t.fee)}`).catch(() => {});
  }
  // 📷 صورة المكان التي يقف فيها الزبون (مع إحداثيات GPS) → تُرسل للإدارة والسائقين لتسهيل الوصول
  if (placePhoto && (await tgConfigured(env))) {
    const pt = service === 'delivery' ? drop : pickup;
    const cap =
      `📷 <b>صورة المكان التي يقف فيها الزبون</b> — ${esc(code)}\n` +
      `👤 ${esc(name)} — ${intl(phone)}\n` +
      `📍 ${esc((pt && pt.label) || drop.label || 'ثنية الحد')}` +
      ((pt && pt.lat != null && pt.lng != null) ? `\n🗺 <a href="${gmaps(pt.lat, pt.lng)}">فتح موقع الزبون على الخريطة (GPS)</a>` : '') +
      `\n🔗 ${trackUrl(base, o)}`;
    try { await botSendPhoto(env, 'admin', placePhoto, cap); } catch (e) { console.log('placePhoto admin', e.message); }
    try { await botSendPhoto(env, 'drivers', placePhoto, cap); } catch (e) { console.log('placePhoto drivers', e.message); }
  }
  return json({ ok: true, code, k: o.track_token, track_url: trackUrl(base, o), total: t.total, fee: t.fee, free_delivery: !!t.free_delivery, radar: radarDriver ? 1 : 0, telegram: tgOk });
}

// ---------------------------------------------------------------- customer-side order access
async function customerOrder(env, req, code, k, phone) {
  const o = await getOrder(env, code);
  if (!o) throw bad('الطلب غير موجود', 404);
  if (k && safeEq(k, o.track_token)) return o;
  if (phone) {
    if (!(await limit(env, 'trk:' + ipOf(req), 15, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
    if (normPhone(phone) === o.customer_phone) return o;
  }
  throw bad(phone ? 'رقم الهاتف لا يطابق الطلب' : 'رابط التتبع غير صالح', 403);
}

async function customerUpdate(req, env) {
  const b = await req.json().catch(() => ({}));
  let o = await customerOrder(env, req, b.id, b.k, b.phone);
  const S = await getSettings(env), base = siteBase(env, S, req);
  const act = b.action;

  if (act === 'edit') {
    if (o.status !== 'pending') throw bad('لا يمكن تعديل الطلب بعد مراجعته');
    const note = b.note != null ? String(b.note).trim().slice(0, 1000) : o.note;
    let items = o.items_total;
    if (o.service === 'delivery' && b.items_total != null) {
      items = Math.floor(num(b.items_total, -1));
      if (items < 0 || items > 1e7) throw bad('قيمة المنتجات غير صالحة');
    }
    const t = totals(o, S, items);
    await env.DB.prepare('UPDATE orders SET note=?, items_total=?, free_delivery=?, updated_at=? WHERE id=?').bind(note, items, t.free_delivery, now(), o.id).run();
    await ev(env, o.id, 'customer', 'edited', note.slice(0, 200));
    o = await getOrder(env, o.code);
    await notifyTg(env, o, `✏️ <b>الزبون عدّل الطلب ${esc(o.code)}</b>\n📝 ${esc(note || '—')}\n${o.service === 'delivery' ? `🛍 المنتجات: ${money(items)}\n` : ''}💰 الإجمالي الجديد: ${money(t.total)}`);
    await refreshTg(env, o, S, base);
  } else if (act === 'cancel') {
    if (o.status !== 'pending') throw bad('لا يمكن إلغاء الطلب بعد قبوله، اتصل بنا');
    o = await setStatus(env, o, 'cancelled', 'customer');
    await notifyTg(env, o, `❌ <b>الزبون ألغى الطلب ${esc(o.code)}</b> (${esc(o.customer_name)} — ${intl(o.customer_phone)})`);
    await refreshTg(env, o, S, base);
  } else if (act === 'alt_accept' || act === 'alt_reject') {
    if (o.alt_state !== 'proposed' || o.status !== 'alt_proposed') throw bad('لا يوجد بديل بانتظار قرارك');
    if (act === 'alt_accept') {
      const items = o.alt_price != null ? o.alt_price : o.items_total;
      const t = totals(o, S, items);
      await env.DB.prepare(`UPDATE orders SET status='alt_approved', alt_state='approved', items_total=?, free_delivery=?, updated_at=? WHERE id=?`).bind(items, t.free_delivery, now(), o.id).run();
      await ev(env, o.id, 'customer', 'alt_approved', String(items));
      o = await getOrder(env, o.code);
      await notifyTg(env, o, `✅ <b>الزبون وافق على البديل — ${esc(o.code)}</b>\n🔄 ${esc(o.alt_name || '')}\n💰 الإجمالي الجديد: ${money(t.total)}\nيرجى إتمام الشراء والتوصيل.`);
    } else {
      await env.DB.prepare(`UPDATE orders SET status='alt_rejected', alt_state='rejected', updated_at=? WHERE id=?`).bind(now(), o.id).run();
      await ev(env, o.id, 'customer', 'alt_rejected', null);
      o = await getOrder(env, o.code);
      await notifyTg(env, o, `🚫 <b>الزبون رفض البديل — ${esc(o.code)}</b>\n🔄 ${esc(o.alt_name || '')}\nالمنتج الأصلي ملغى لهذا الطلب، اتخذوا الإجراء المناسب (اتصال بالزبون: ${intl(o.customer_phone)}).`);
    }
    await refreshTg(env, o, S, base);
  } else throw bad('إجراء غير معروف');
  return json({ ok: true, order: publicOrder(o, S, true) });
}

// 📍 الزبون يشارك موقعه الدقيق (GPS) من صفحة التتبع → يظهر فوراً في لوحة السائق
async function customerLocate(req, env) {
  if (!(await limit(env, 'loc:' + ipOf(req), 30, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const o = await customerOrder(env, req, b.id, b.k, b.phone);
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) throw bad('إحداثيات غير صالحة');
  const t = now();
  await env.DB.prepare('UPDATE orders SET customer_lat=?, customer_lng=?, customer_loc_at=? WHERE id=?').bind(lat, lng, t, o.id).run();
  await ev(env, o.id, 'customer', 'located', `${lat.toFixed(5)},${lng.toFixed(5)}`);
  return json({ ok: true, customer_loc: { lat, lng, at: t } });
}

async function servePhoto(req, env, url) {
  const o = await customerOrder(env, req, url.searchParams.get('id'), url.searchParams.get('k'), null);
  const fid = url.searchParams.get('w') === 'alt' ? o.alt_file_id : o.photo_file_id;
  if (!fid) throw bad('لا توجد صورة', 404);
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذر جلب الصورة', 502);
  return new Response(r.body, { headers: { 'content-type': /\.png$/i.test(f.file_path) ? 'image/png' : 'image/jpeg', 'cache-control': 'private, max-age=3600', ...CORS } });
}

// ---------------------------------------------------------------- telegram webhook
async function webhook(req, env, ctx) {
  if (!env.TELEGRAM_WEBHOOK_SECRET || !safeEq(req.headers.get('x-telegram-bot-api-secret-token'), env.TELEGRAM_WEBHOOK_SECRET)) return new Response('forbidden', { status: 403 });
  const update = await req.json().catch(() => null);
  if (update) ctx.waitUntil(handleUpdate(env, update, req).catch(e => console.log('handleUpdate', e.stack || e.message)));
  return new Response('ok');
}

function parseAltCaption(cap) {
  cap = String(cap || '').trim();
  const m = cap.match(/(\d[\d.,]*)\s*(?:دج|دينار|da|dzd)?\s*$/i);
  let price = null, name = cap;
  if (m) { price = Math.round(Number(m[1].replace(/,/g, ''))); name = cap.slice(0, m.index); }
  name = name.replace(/[\s\-–—|:،,]+$/g, '').trim().slice(0, 100);
  return { name: name || 'بديل', price: Number.isFinite(price) ? price : null };
}

async function handleUpdate(env, u, req) {
  // محادثات الإدارة المصرّح لها بالتحكم: المحادثة الرئيسية + محادثة المدير العام
  const adminChats = [String(env.TELEGRAM_CHAT_ID || ''), String(env.TG_ADMIN_CHAT_ID || '')].filter(Boolean);
  const S = await getSettings(env), base = siteBase(env, S, req);

  if (u.callback_query) {
    const cq = u.callback_query;
    if (!adminChats.includes(String(cq.message?.chat?.id))) { await tg(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'غير مصرح', show_alert: true }); return; }
    const [kind, code, arg] = String(cq.data || '').split(':');
    const o = await getOrder(env, code);
    if (!o) { await tg(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'الطلب غير موجود' }); return; }
    const who = cq.from?.first_name || 'telegram';
    if (kind === 's' && ['accepted', 'on_the_way', 'delivered', 'cancelled'].includes(arg)) {
      const n = await setStatus(env, o, arg, 'telegram:' + who);
      if (arg === 'accepted') ctx.waitUntil(bermanosCredit(env, 'telegram:' + who, o.code));
      await tg(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: STATUS_AR[arg] });
      await refreshTg(env, n, S, base);
    } else if (kind === 'm') {
      // 🛡️ المدير العام أخذ الطلب بنفسه — يُغلق لصالحه نهائياً ولا ينتقل لأي عامل
      if (o.admin_taken) { await tg(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'الطلب لك بالفعل ✅', show_alert: true }); return; }
      const n = await adminTakeOrder(env, o, 'telegram:' + who);
      await tg(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: '✅ الطلب أُغلق لصالح المدير العام', show_alert: true });
      await refreshTg(env, n, S, base);
      await botSend(env, 'staff', `🛡️ <b>المدير العام أخذ الطلب ${esc(o.code)} بنفسه</b>\n${SERVICES[o.service]}\n👤 ${esc(o.customer_name)} — ${intl(o.customer_phone)}\n💰 الإجمالي: ${money(totals(o, S).total)}`);
    } else if (kind === 'a') {
      await tg(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'أرسل صورة البديل كرد' });
      await notifyTg(env, o, `⚠️ <b>اقتراح بديل للطلب ${esc(o.code)}</b>\nردّ على <u>هذه الرسالة أو رسالة الطلب</u> بصورة المنتج البديل، واكتب في وصف الصورة:\n<code>اسم البديل - السعر الجديد للمنتجات</code>\nمثال: <code>حليب بديل 500 غ - 2600</code>`);
    } else await tg(env, 'answerCallbackQuery', { callback_query_id: cq.id });
    return;
  }

  const m = u.message;
  if (m && adminChats.includes(String(m.chat?.id)) && m.photo && m.reply_to_message) {
    const rep = m.reply_to_message;
    let o = await env.DB.prepare('SELECT * FROM orders WHERE tg_message_id=?').bind(rep.message_id).first();
    if (!o) { const c = String(rep.caption || rep.text || '').match(/TH-\d+/); if (c) o = await getOrder(env, c[0]); }
    if (!o) return;
    if (['delivered', 'cancelled'].includes(o.status)) { await notifyTg(env, o, `⛔ الطلب ${esc(o.code)} منتهٍ، لا يمكن اقتراح بديل.`); return; }
    const { name, price } = parseAltCaption(m.caption);
    const file_id = m.photo[m.photo.length - 1].file_id;
    o = await applyAlt(env, o, { name, price, file_id, note: null }, 'telegram');
    await refreshTg(env, o, S, base);
    const wa = waLink(o.customer_phone, `مرحباً ${o.customer_name} 👋\nالمنتج الذي طلبته غير متوفر في طلبك ${o.code}، ولدينا بديل: ${name}${price != null ? ' — السعر الجديد ' + price + ' دج' : ''}.\nشاهد الصورة ووافق أو ارفض من هنا:\n${trackUrl(base, o)}`);
    await notifyTg(env, o, `📤 تم اقتراح البديل للطلب ${esc(o.code)}: <b>${esc(name)}</b>${price != null ? ' — ' + money(price) : ''}\nسيظهر للزبون في صفحة التتبع.`,
      { inline_keyboard: [[{ text: '📲 أبلغ الزبون بالبديل (واتساب)', url: wa }]] });
  }
}

// ---------------------------------------------------------------- admin API
async function adminOrders(req, env, url) {
  const st = url.searchParams.get('status');
  const rows = (st && STATUS_AR[st]
    ? await env.DB.prepare('SELECT * FROM orders WHERE status=? ORDER BY id DESC LIMIT 150').bind(st).all()
    : await env.DB.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 150').all()).results || [];
  const S = await getSettings(env);
  const ratings = rows.length ? ((await env.DB.prepare(
    `SELECT r.*, d.name AS driver_name FROM driver_ratings r LEFT JOIN drivers d ON d.id=r.driver_id
      WHERE r.order_id IN (${rows.map(() => '?').join(',')})`).bind(...rows.map(r => r.id)).all()).results || []) : [];
  const rateByOrder = new Map(ratings.map(r => [r.order_id, r]));
  return json({
    orders: rows.map(o => {
      const r = rateByOrder.get(o.id);
      return { ...publicOrder(o, S, true), tg_ok: !!o.tg_ok, assigned_driver_id: o.assigned_driver_id || null,
        admin_taken: !!o.admin_taken, admin_priority_until: o.admin_priority_until || null,
        assigned_worker_id: o.assigned_worker_id || null, forwarded_at: o.forwarded_at || null, priority_secs: Math.max(30, Math.floor(num(S.admin_priority_secs, 60)) || 60),
        routing_mode: o.routing_mode || null, shop_id: o.shop_id || null,
        rating: r ? { manners: r.manners, speed: r.speed, item_match: r.item_match, comment: r.comment, driver_name: r.driver_name } : null };
    }),
    base: siteBase(env, S, req)
  });
}

async function adminPatchOrder(req, env, code) {
  const b = await req.json().catch(() => ({}));
  let o = await getOrder(env, code);
  if (!o) throw bad('الطلب غير موجود', 404);
  const S = await getSettings(env), base = siteBase(env, S, req);
  if (b.status && b.status !== o.status) o = await setStatus(env, o, b.status, 'admin');
  let items = o.items_total, override = o.fee_override;
  if (b.items_total != null) { items = Math.floor(num(b.items_total, -1)); if (items < 0 || items > 1e7) throw bad('قيمة المنتجات غير صالحة'); }
  if ('fee_override' in b) {
    if (b.fee_override === null || b.fee_override === '') override = null;
    else { override = Math.floor(num(b.fee_override, -1)); if (override < 0 || override > 1e6) throw bad('سعر التوصيل غير صالح'); }
  }
  const t = totals({ ...o, fee_override: override }, S, items);
  await env.DB.prepare('UPDATE orders SET items_total=?, fee_override=?, free_delivery=?, updated_at=? WHERE id=?').bind(items, override, t.free_delivery, now(), o.id).run();
  if (b.items_total != null || 'fee_override' in b) await ev(env, o.id, 'admin', 'price', `items=${items} fee_override=${override}`);
  o = await getOrder(env, o.code);
  await refreshTg(env, o, S, base);
  return json({ ok: true, order: publicOrder(o, S, true) });
}

async function adminAlt(req, env, code) {
  let o = await getOrder(env, code);
  if (!o) throw bad('الطلب غير موجود', 404);
  if (['delivered', 'cancelled'].includes(o.status)) throw bad('الطلب منتهٍ');
  const fd = await req.formData().catch(() => null);
  if (!fd) throw bad('بيانات غير صالحة');
  const name = String(fd.get('name') || '').trim().slice(0, 100);
  if (!name) throw bad('اكتب اسم البديل');
  const pr = String(fd.get('price') || '').trim();
  const price = pr === '' ? null : Math.floor(num(pr, -1));
  if (price !== null && (price < 0 || price > 1e7)) throw bad('السعر غير صالح');
  const note = String(fd.get('note') || '').trim().slice(0, 300);
  const photo = fd.get('photo');
  let file_id = null;
  const S = await getSettings(env), base = siteBase(env, S, req);
  if (photo && typeof photo === 'object' && photo.size) {
    if (!String(photo.type).startsWith('image/') || photo.size > MAX_PHOTO) throw bad('صورة غير صالحة');
    // نرسلها لتيليغرام للحصول على file_id (ويرى السائق البديل أيضاً)
    const f = new FormData();
    f.append('chat_id', env.TELEGRAM_CHAT_ID);
    f.append('caption', `🔄 بديل مقترح للطلب ${o.code}\n${name}${price != null ? ' — ' + money(price) : ''}`);
    if (o.tg_message_id) { f.append('reply_to_message_id', String(o.tg_message_id)); f.append('allow_sending_without_reply', 'true'); }
    f.append('photo', photo, 'alt.jpg');
    try { const m = await tg(env, 'sendPhoto', f); file_id = m.photo.slice(-1)[0].file_id; }
    catch (e) { throw bad('تعذر رفع الصورة عبر تيليغرام: ' + e.message, 502); }
  }
  o = await applyAlt(env, o, { name, price, note, file_id }, 'admin');
  await refreshTg(env, o, S, base);
  return json({ ok: true, order: publicOrder(o, S, true) });
}

// ---------------------------------------------------------------- إسناد الطلبية للسائق (من الإدارة)
async function adminAssignOrder(req, env, code) {
  const b = await req.json().catch(() => ({}));
  const driverId = Number(b.driver_id);
  if (!Number.isInteger(driverId)) throw bad('اختر السائق');
  const o = await getOrder(env, code);
  if (!o) throw bad('الطلب غير موجود', 404);
  if (['delivered', 'cancelled'].includes(o.status)) throw bad('الطلب منتهٍ، لا يمكن إسناده');
  const t = now();
  const drv = await env.DB.prepare(
    'SELECT id,name,phone FROM drivers WHERE id=? AND is_active=1 AND is_online=1 AND online_until > ?').bind(driverId, t).first();
  if (!drv) throw bad('هذا السائق غير متصل الآن — حدّث القائمة', 409);
  const u = await env.DB.prepare(
    `UPDATE orders SET assigned_driver_id=?, assigned_at=?, status='on_the_way', updated_at=?
      WHERE id=? AND status NOT IN ('delivered','cancelled')`).bind(drv.id, t, t, o.id).run();
  if (!u.meta.changes) throw bad('تعذر الإسناد — حالة الطلب تغيّرت', 409);
  await ev(env, o.id, 'admin', 'assigned', `driver=${drv.name} (#${drv.id})`);
  // 🔔 جرس السائق: طلبية/رحلة جديدة أُسندت إليه
  try { await driverNotify(env, drv.id, 'order', '🛵 طلبية/رحلة جديدة أُسندت إليك', `الطلبية ${o.code} — توجّه نحو الزبون الآن.`, o.code); } catch { }
  const S = await getSettings(env), base = siteBase(env, S, req);
  const fresh = await getOrder(env, o.code);
  await refreshTg(env, fresh, S, base);
  // 🔔 إشعار الزبون بتعيين السائق والانطلاق نحو موقعه (مع رابط التتبّع المباشر)
  try { if (fresh.customer_phone) await pushCustomer(env, fresh.customer_phone, 'track', '🚖 السائق/الطاكسي في الطريق إليك',
    `طلبك ${fresh.code} أُسند للسائق وانطلق نحوك — اضغط هنا للتتبّع المباشر على الخريطة (GPS).`, orderTrackLink(fresh), fresh.code); } catch { }
  if (await tgConfigured(env)) {
    await tg(env, 'sendMessage', {
      chat_id: env.TELEGRAM_CHAT_ID, parse_mode: 'HTML', disable_web_page_preview: true,
      text: `📤 <b>تم إسناد الطلب ${esc(fresh.code)} للسائق ${esc(drv.name)}</b>\n🛵 الحالة: في الطريق مع السائق\n🔗 ${trackUrl(base, fresh)}`
    }).catch(() => {});
  }
  return json({ ok: true, order: publicOrder(fresh, S, true) });
}

// ---------------------------------------------------------------- حساب السائق + طلبياته + التتبع الحيّ + التسليم
const DRIVER_SHARE = 0.8;   // نصيب السائق 80% — مستحقات الإدارة 20%
const orderFee = (o, S) => {
  const t = totals(o, S);
  return t.fee;
};

async function driverDashboard(req, env) {
  const b = await req.json().catch(() => ({}));
  const d = await driverByPin(req, env, b.pin);
  const t = now(), today = algiers(t).date;
  const S = await getSettings(env);
  const feeOf = o => orderFee(o, S);
  const cols = `id, code, service, status, items_total, fee_base, fee_override, free_delivery, seats,
            pickup_lat, pickup_lng, pickup_label, drop_lat, drop_lng, drop_label, note, driver_lat, driver_lng,
            shop_name, item_type, customer_phone, customer_name, customer_lat, customer_lng, customer_loc_at, created_at`;
  const done = (await env.DB.prepare(
    `SELECT ${cols} FROM orders WHERE assigned_driver_id=? AND status='delivered'
       AND updated_at >= COALESCE((SELECT MIN(started_at) FROM driver_shifts WHERE driver_id=? AND shift_date=?), ?)
       ORDER BY id DESC LIMIT 100`).bind(d.id, d.id, today, t - 86400).all()).results || [];
  const active = (await env.DB.prepare(
    `SELECT ${cols} FROM orders WHERE assigned_driver_id=? AND status IN ('accepted','on_the_way')
       ORDER BY id DESC LIMIT 20`).bind(d.id).all()).results || [];
  const pub = o => ({ code: o.code, service: o.service, status: o.status, seats: o.seats,
    pickup: o.pickup_lat != null ? { lat: o.pickup_lat, lng: o.pickup_lng, label: o.pickup_label } : null,
    drop: o.drop_lat != null ? { lat: o.drop_lat, lng: o.drop_lng, label: o.drop_label } : null,
    drop_text: o.drop_label || null, shop_name: o.shop_name || null, item_type: o.item_type || null,
    customer_loc: (o.customer_lat != null && o.customer_lng != null) ? { lat: o.customer_lat, lng: o.customer_lng, at: o.customer_loc_at || null } : null,
    note: o.note, fee: feeOf(o), share: Math.round(feeOf(o) * DRIVER_SHARE), driver_loc: o.driver_lat != null ? { lat: o.driver_lat, lng: o.driver_lng } : null });
  // 🔒 قفل الاشتراك الذكي: عند تفعيل الاشتراك المدفوع وانتهائه تُموّه هوية الزبون في الطلبيات المنجزة
  const sub = subLockFor(S, d.sub_expires_at);
  const pubDone = o => ({ ...pub(o),
    customer_name: sub.locked ? lockName(o.customer_name) : (o.customer_name || null),
    customer_phone: sub.locked ? null : (o.customer_phone || null), locked: sub.locked });
  const earned = done.reduce((s, o) => s + feeOf(o) * DRIVER_SHARE, 0);
  const dues = done.reduce((s, o) => s + feeOf(o) * (1 - DRIVER_SHARE), 0);
  const rate = (await env.DB.prepare(
    'SELECT AVG((manners + speed) / 2.0) AS avg FROM driver_ratings WHERE driver_id=?').bind(d.id).first()).avg;
  // 💼 محفظة السائق التجارية + 📒 الدين (سلفلي) في الوضع المدفوع
  const paid = !num(S.free_mode);
  const comm = Math.max(0, Math.floor(num(S.driver_commission_dzd, 20)));
  const salefniDzd = Math.max(0, Math.floor(num(S.salefni_amount_dzd, 100)));
  const wallet = Math.max(0, Math.floor(num(d.wallet_dzd, 0)));
  const debt = Math.max(0, Math.floor(num(d.debt_dzd, 0)));
  const ledger = (await env.DB.prepare('SELECT amount_dzd,kind,reason,created_at FROM driver_ledger WHERE driver_id=? ORDER BY id DESC LIMIT 20').bind(d.id).all()).results || [];
  // 🔑 مستحقّات السائق لدى matene + أكواد التسوية #MTN-XXXX
  let settleDues = [], settleTotal = 0, settleEnabled = 0;
  try {
    const ff = await flags(env);
    if (ff.settlementCodes) {
      settleEnabled = 1;
      const srows = (await safeAll(env,
        `SELECT code,order_ref,product_name,amount_dzd,created_at FROM settlement_codes
           WHERE account_kind='driver' AND account_id=? AND status='unused' ORDER BY id DESC LIMIT 200`, String(d.id))) || [];
      settleDues = srows.map(r => ({ code: r.code, order_ref: r.order_ref || '', product_name: r.product_name || '', amount_dzd: num(r.amount_dzd), created_at: r.created_at }));
      settleTotal = settleDues.reduce((a, r) => a + r.amount_dzd, 0);
    }
  } catch { }
  // 🔔 مركز الإشعارات والرسائل في لوحة السائق (جرس 🔔 + 💬 رسائل)
  let notifItems = [], notifUnread = 0, msgItems = [], msgUnread = 0;
  try {
    const f = await flags(env);
    if (f.driverNotifs) {
      notifItems = (await safeAll(env, 'SELECT id,kind,title,body,ref_id,is_read,created_at FROM driver_notifications WHERE driver_id=? ORDER BY id DESC LIMIT 40', d.id)) || [];
      notifUnread = num((await safeFirst(env, 'SELECT COUNT(*) AS n FROM driver_notifications WHERE driver_id=? AND is_read=0', d.id) || {}).n);
      msgItems = notifItems.filter(x => x.kind === 'message');
      msgUnread = msgItems.filter(x => !x.is_read).length;
    }
  } catch { }
  // 🔒 قفل الاشتراك الذكي: يبقى استلام الإشعارات حيّاً وتُموّه هوية الزبون عند الانتهاء
  const platformDues = paid ? Math.round(dues) : 0;   // 💎 مستحقات المنصة = 0 في الوضع المجاني
  return json({
    ok: true, name: d.name, phone: d.phone, today, free_mode: paid ? 0 : 1,
    gps_frozen: d.gps_frozen === 1, gps_frozen_at: d.gps_frozen ? (d.gps_frozen_at || null) : null,
    summary: { done_count: done.length, earned_dzd: Math.round(earned), dues_dzd: Math.round(dues), platform_dues_dzd: platformDues, rating: rate ? Math.round(rate * 10) / 10 : null },
    sub,
    notifications: { items: notifItems.map(x => ({ id: x.id, kind: x.kind, title: x.title, body: x.body, ref_id: x.ref_id, is_read: x.is_read, created_at: x.created_at })), unread: notifUnread },
    messages: { items: msgItems.map(x => ({ id: x.id, title: x.title, body: x.body, ref_id: x.ref_id, is_read: x.is_read, created_at: x.created_at })), unread: msgUnread },
    wallet: {
      paid_mode: paid ? 1 : 0, balance_dzd: wallet, debt_dzd: debt, commission_dzd: comm,
      salefni_dzd: salefniDzd, low: wallet < comm,
      can_salefni: paid && debt === 0,          // 🤝 مسموح فقط إذا لا يوجد دين سابق غير مسدّد
      ledger: ledger.map(r => ({ amount_dzd: r.amount_dzd, kind: r.kind, reason: r.reason, created_at: r.created_at }))
    },
    settlement: { enabled: settleEnabled, dues: settleDues, total_dzd: settleTotal },   // 🔑 مستحقات matene + أكواد التسوية
    active_orders: active.map(pub),
    done_orders: done.slice(0, 20).map(pubDone)
  });
}

// تحديث موقع السائق الحيّ (كل 10 ثوانٍ من هاتفه) — للطلبية الجارية فقط
async function driverLocate(req, env) {
  const b = await req.json().catch(() => ({}));
  const d = await driverByPin(req, env, b.pin);
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) throw bad('إحداثيات غير صالحة');
  const t = now();
  // 📡 تُحدَّث إحداثيات الطلبية الجارية + 📡 آخر موقع معروف للسائق (لرادار البحث الذكي عن الأقرب)
  // ❄️ وصول إحداثيات GPS حيّة ⇒ إلغاء التجميد التلقائي فوراً وإعادة إظهار السائق في رادار الزبائن
  const wasFrozen = d.gps_frozen === 1;
  await env.DB.batch([
    env.DB.prepare(`UPDATE orders SET driver_lat=?, driver_lng=?, driver_loc_at=? WHERE assigned_driver_id=? AND status='on_the_way'`).bind(lat, lng, t, d.id),
    env.DB.prepare('UPDATE drivers SET last_lat=?, last_lng=?, last_loc_at=?, gps_frozen=0, gps_frozen_at=NULL WHERE id=?').bind(lat, lng, t, d.id)
  ]);
  if (wasFrozen) { try { await botSend(env, 'admin', `✅ <b>عاد السائق ${esc(d.name)} وأرسل GPS حيّاً</b>\n📡 أُلغي التجميد تلقائياً — وأصبح ظاهراً في رادار الزبائن من جديد.`); } catch { } }
  return json({ ok: true, gps_frozen: false });
}

// ❄️ إجبارية الـ GPS الحيّ: تجميد تلقائي لكل سائق توصيل/طاكسي (أونلاين) توقّف عن إرسال إحداثياته الحيّة
//    (أغلق الـ GPS أو رفض/سحب إذن الموقع) — يُخفى فوراً من رادار الزبائن ويُرسل تنبيه للإدارة.
async function gpsFreezeSweep(env) {
  const t = now();
  const rows = (await env.DB.prepare(
    `SELECT id,name,phone,active_service,last_loc_at FROM drivers
       WHERE is_active=1 AND is_online=1 AND online_until>? AND gps_frozen=0
         AND (last_loc_at IS NULL OR last_loc_at < ?)`).bind(t, t - GPS_STALE).all()).results || [];
  if (!rows.length) return;
  await env.DB.batch(rows.map(r =>
    env.DB.prepare('UPDATE drivers SET gps_frozen=1, gps_frozen_at=?, last_seen_at=? WHERE id=?').bind(t, t, r.id)
  ));
  const svc = s => s === 'taxi' ? '🚖 طاكسي محلي' : s === 'delivery' ? '🛵 توصيل سريع' : '🛵🚖 توصيل وطاكسي';
  try {
    const lines = rows.map(r => `• <b>${esc(r.name)}</b> — ${svc(r.active_service)}${r.last_loc_at ? '' : ' (لم يرسل GPS بعد)'}`).join('\n');
    await botSend(env, 'admin',
      `❄️ <b>تجميد تلقائي: سائق أغلق الـ GPS أثناء العمل</b>\n${lines}\n\n👤 عددهم: ${rows.length}\n⏱ توقّف الـ GPS أقدم من ${Math.round(GPS_STALE / 60)} دقيقة — تمّ إخفاؤهم فوراً من رادار الزبائن.\n🔄 يعود الحساب تلقائياً بمجرد فتح الـ GPS في هاتفه.`);
  } catch (e) { console.log('gpsFreezeSweep notify', e.message); }
}

// تسليم السائق واستلام المبلغ (زر ✅ من صفحة السائق)
async function driverDeliver(req, env) {
  const b = await req.json().catch(() => ({}));
  const d = await driverByPin(req, env, b.pin);
  const o = await getOrder(env, b.code);
  if (!o || o.assigned_driver_id !== d.id) throw bad('هذه الطلبية غير مسندة إليك', 404);
  if (o.status === 'delivered') return json({ ok: true, already: true });
  if (o.status !== 'on_the_way' && o.status !== 'accepted') throw bad('لا يمكن تسليم طلب بحالته الحالية', 409);
  const S = await getSettings(env), base = siteBase(env, S, req);
  const n = await setStatus(env, o, 'delivered', 'driver:' + d.name);
  await refreshTg(env, n, S, base);
  // 🔑 تسجيل مستحقّات السائق لدى matene + توليد كود التسوية #MTN-XXXX (نصيبه من أجرة الطلبية)
  try {
    const share = Math.round(orderFee(n, S) * DRIVER_SHARE);
    if (share > 0) await createSettlementCode(env, { kind: 'driver', accountId: d.id, accountName: d.name, accountPhone: d.phone, orderRef: n.code, productName: 'توصيل ' + (SERVICES[n.service] || n.service), amount: share });
  } catch (e) { console.log('driver settle', e.message); }
  // 💼 الوضع المدفوع: تُخصم عمولة ثابتة (20 دج افتراضياً) على كل طلبية توصيل/طاكسي محلي من محفظة السائق
  const comm = Math.max(0, Math.floor(num(S.driver_commission_dzd, 20)));
  let walletAfter = null;
  if (!num(S.free_mode) && comm > 0) walletAfter = await applyDriverCommission(env, d, comm, n);
  if (await tgConfigured(env)) {
    await tg(env, 'sendMessage', {
      chat_id: env.TELEGRAM_CHAT_ID, parse_mode: 'HTML',
      text: `🏁 <b>السائق ${esc(d.name)} سلّم الطلب ${esc(n.code)} واستلم المبلغ</b>\\n💰 الإجمالي: ${money(totals(n, S).total)}`
    }).catch(() => {});
  }
  return json({ ok: true, order: publicOrder(n, S, true), wallet: walletAfter });
}

// 💼 الوضع المدفوع: خصم عمولة الطلبية (20 دج افتراضياً) من محفظة السائق التجارية + تسجيلها في دفتر الحركات.
//    إن فرغ الرصيد يصبح سالباً ويُحتسب «عمولة متراكمة» مستحقّة للمنصة حتى يعبّئ السائق عبر سلفلي أو التسوية.
async function applyDriverCommission(env, d, amt, order) {
  const a = Math.max(0, Math.floor(num(amt, 0)));
  const cur = await env.DB.prepare('SELECT wallet_dzd,debt_dzd FROM drivers WHERE id=?').bind(d.id).first();
  const raw = Math.floor(num(cur ? cur.wallet_dzd : 0, 0)) - a;
  const debt = Math.max(0, Math.floor(num(cur ? cur.debt_dzd : 0, 0)));
  const ts = now();
  await env.DB.batch([
    env.DB.prepare('UPDATE drivers SET wallet_dzd=?, last_seen_at=? WHERE id=?').bind(raw, ts, d.id),
    env.DB.prepare('INSERT INTO driver_ledger(driver_id,amount_dzd,kind,reason,actor,created_at) VALUES(?,?,?,?,?,?)')
      .bind(d.id, -a, 'commission', order ? ('عمولة الطلبية ' + order.code) : 'عمولة الطلبية', 'system', ts)
  ]);
  return { paid_mode: 1, balance_dzd: Math.max(0, raw), raw_dzd: raw, debt_dzd: debt, commission_dzd: a, low: raw < a };
}

// 📡 الرادار الذكي: أقرب السائقين/الطاكسيات المتصلة (is_online=1) إلى موقع الزبون، مرتّبين بالمسافة (بالأمتار)
async function radarNearby(req, env, url) {
  if (!(await limit(env, 'radar:' + ipOf(req), 120, 60))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const lat = Number(url.searchParams.get('lat')), lng = Number(url.searchParams.get('lng'));
  const service = String(url.searchParams.get('service') || 'delivery') === 'taxi' ? 'taxi' : 'delivery';
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) throw bad('حدّد موقعك أولاً لتشغيل الرادار');
  const S = await getSettings(env), t = now(), wantTaxi = service === 'taxi';
  const rows = (await env.DB.prepare(
    `SELECT id,name,active_service,last_lat,last_lng,last_loc_at FROM drivers
       WHERE is_active=1 AND is_online=1 AND online_until>? AND gps_frozen=0
         AND last_lat IS NOT NULL AND last_lng IS NOT NULL
         AND last_loc_at IS NOT NULL AND last_loc_at >= ?`).bind(t, t - GPS_STALE).all()).results || [];
  const me = { lat, lng };
  const list = rows
    .filter(d => !d.active_service || d.active_service === 'both' || (wantTaxi ? d.active_service === 'taxi' : d.active_service === 'delivery'))
    .map(d => ({
      id: d.id, name: d.name, service: d.active_service || 'both', lat: d.last_lat, lng: d.last_lng, loc_at: d.last_loc_at || null,
      distance_m: Math.max(0, Math.round(km(me, { lat: d.last_lat, lng: d.last_lng }, S) * 1000))
    }))
    .sort((a, b) => a.distance_m - b.distance_m)
    .slice(0, 20);
  return json({ ok: true, count: list.length, service, center: me, drivers: list });
}

// 🤝 «سلفلي» للسائق: سلفة رصيد فورية (100 دج افتراضياً) تُسجَّل ديناً — ممنوعة تماماً إن وُجد دين سابق غير مسدّد
async function driverSalefni(req, env) {
  const b = await req.json().catch(() => ({}));
  const d = await driverByPin(req, env, b.pin);
  const S = await getSettings(env);
  if (num(S.free_mode)) throw bad('زرّ سلفلي متاح في الوضع المدفوع/الاشتراكات فقط', 409);
  const amount = Math.max(0, Math.floor(num(S.salefni_amount_dzd, 100)));
  if (amount <= 0) throw bad('قيمة سلفلي غير مضبوطة من الإدارة', 409);
  const fresh = await env.DB.prepare('SELECT wallet_dzd,debt_dzd FROM drivers WHERE id=?').bind(d.id).first();
  const debt = Math.max(0, Math.floor(num(fresh ? fresh.debt_dzd : 0, 0)));
  if (debt > 0) throw bad('عليك دين سابق غير مسدّد (' + money(debt) + ') — لا يمكن أخذ سلفة جديدة قبل تسويته في مقر Theniet Go', 409);
  const ts = now();
  const raw = Math.floor(num(fresh ? fresh.wallet_dzd : 0, 0)) + amount;
  await env.DB.batch([
    env.DB.prepare('UPDATE drivers SET wallet_dzd=?, debt_dzd=?, salefni_at=?, last_seen_at=? WHERE id=?').bind(raw, amount, ts, ts, d.id),
    env.DB.prepare('INSERT INTO driver_ledger(driver_id,amount_dzd,kind,reason,actor,created_at) VALUES(?,?,?,?,?,?)')
      .bind(d.id, amount, 'salefni', 'سلفة سلفلي — تُسجَّل ديناً مستحقاً للمنصة', 'driver', ts)
  ]);
  try {
    await botSend(env, 'admin',
      `🤝 <b>سلفة سلفلي جديدة</b>\n👤 السائق: ${esc(d.name)}\n💰 السلفة: ${money(amount)}\n📒 الدين المسجّل عليه: ${money(amount)}\n💼 رصيد محفظته الآن: ${money(Math.max(0, raw))}\n⚠️ لا تُمنح له سلفة جديدة حتى يصفّي دينه في المقر.`);
  } catch { }
  return json({ ok: true, amount_dzd: amount, balance_dzd: Math.max(0, raw), debt_dzd: amount });
}

// 🤝 «سلفلي» لصاحب سيارة الأجرة عبر الولايات (بوابة /partner.html): سلفة رصيد C.Go تُسجَّل ديناً على رقمه
async function partnerSalefni(req, env) {
  const b = await req.json().catch(() => ({}));
  const p = normPhone(b.phone);
  if (!p) throw bad('رقم هاتف غير صالح');
  const S = await getSettings(env);
  if (freeFor(S, 'taxi')) throw bad('زرّ سلفلي متاح في الوضع المدفوع/الاشتراكات فقط', 409);
  const amount = Math.max(0, Math.floor(num(S.salefni_amount_dzd, 100)));
  if (amount <= 0) throw bad('قيمة سلفلي غير مضبوطة من الإدارة', 409);
  const offers = (await env.DB.prepare('SELECT id,owner_name FROM vtc_offers WHERE owner_phone=?').bind(p).all()).results || [];
  if (!offers.length) throw bad('لا يوجد عرض سيارة أجرة مسجّل بهذا الرقم', 404);
  const name = offers[0].owner_name || null;
  const cur = await env.DB.prepare('SELECT debt_dzd FROM partner_debts WHERE phone=?').bind(p).first();
  const debt = Math.max(0, Math.floor(num(cur ? cur.debt_dzd : 0, 0)));
  if (debt > 0) throw bad('عليك دين سابق غير مسدّد (' + money(debt) + ') — لا يمكن أخذ سلفة جديدة قبل تسويته في مقر Theniet Go', 409);
  const ts = now(), ids = offers.map(o => o.id), ph = ids.map(() => '?').join(',');
  await env.DB.batch([
    env.DB.prepare(`UPDATE vtc_offers SET cgo_balance_dzd = cgo_balance_dzd + ? WHERE id IN (${ph})`).bind(amount, ...ids),
    env.DB.prepare(
      `INSERT INTO partner_debts(phone,name,debt_dzd,salefni_at,updated_at) VALUES(?,?,?,?,?)
       ON CONFLICT(phone) DO UPDATE SET name=excluded.name, debt_dzd=excluded.debt_dzd, salefni_at=excluded.salefni_at, updated_at=excluded.updated_at`
    ).bind(p, name, amount, ts, ts)
  ]);
  try {
    await botSend(env, 'admin',
      `🤝 <b>سلفة سلفلي — سائق ولايات</b>\n👤 ${esc(name || '—')}\n📞 ${intl(p)}\n💰 السلفة: ${money(amount)} (رصيد C.Go)\n📒 الدين المسجّل عليه: ${money(amount)}`);
  } catch { }
  return json({ ok: true, amount_dzd: amount, debt_dzd: amount });
}

// =====================================================================
//  الخدمات الموحّدة: 🎮 بلاي ستيشن · 🏠 عقارات وسيارات · 💳 محفظة Go
// =====================================================================
const REF = {
  ps: () => 'PS-' + randHex(4).toUpperCase(),
  mtn: () => 'MTN-' + (1000 + Math.floor(Math.random() * 9000)),
  go: () => 'GO-' + String(Math.floor(100000 + Math.random() * 900000)),
  mkt: () => 'MKT-' + randHex(3).toUpperCase(),
  prm: () => 'PRM-' + randHex(3).toUpperCase(),
  blood: () => 'BLD-' + randHex(3).toUpperCase()
};

// ---------- 🎮 بلاي ستيشن ----------
async function psPublic(env) {
  const consoles = (await env.DB.prepare('SELECT * FROM ps_consoles ORDER BY id').all()).results || [];
  const t = now();
  const busyCount = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ps_bookings WHERE status='confirmed' AND created_at + hours * 3600 > ?`).bind(t).first()).n;
  return json({
    consoles: consoles.map(c => ({ id: c.id, label: c.label, games: c.games ? c.games.split('|') : [], price_hour: c.price_hour, status: c.status })),
    available_count: consoles.filter(c => c.status === 'available').length,
    busy_count: busyCount
  });
}

async function psBook(req, env) {
  if (!(await limit(env, 'psb:' + ipOf(req), 6, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60);
  if (name.length < 2) throw bad('اكتب اسمك');
  const phone = normPhone(b.phone); if (!phone) throw bad('رقم الهاتف غير صالح');
  await blockGuard(env, phone); // 🚫 فحص الحظر الشامل قبل قبول حجز البلاي ستيشن
  const hours = Math.min(6, Math.max(1, Math.floor(num(b.hours, 1))));
  const game = String(b.game || '').trim().slice(0, 60) || null;
  // 🚚 خيار التوصيل: داخل المقر (افتراضي) أو التوصيل للمنزل + العنوان
  const fulfillment = b.fulfillment === 'home' ? 'home' : 'in_place';
  const address = fulfillment === 'home' ? String(b.address || '').trim().slice(0, 200) : null;
  if (fulfillment === 'home' && address.length < 4) throw bad('اكتب عنوان التوصيل للمنزل');
  const c = await env.DB.prepare('SELECT * FROM ps_consoles WHERE id=? AND status=\'available\'').bind(Number(b.console_id)).first();
  if (!c) throw bad('اختر جهازاً متوفراً', 409);
  const total = c.price_hour * hours;
  const ref = REF.ps();
  const r = await env.DB.prepare(
    `INSERT INTO ps_bookings(ref,console_id,customer_name,customer_phone,game,hours,total,fulfillment,address,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .bind(ref, c.id, name, phone, game, hours, total, fulfillment, address, now()).run();
  await env.DB.prepare(`UPDATE ps_consoles SET status='busy' WHERE id=?`).bind(c.id).run();
  if (await tgConfigured(env)) {
    await botSend(env, 'ps', `🎮 <b>حجز بلاي ستيشن ${esc(ref)}</b>\n🕹 الجهاز: ${esc(c.label)}\n👤 ${esc(name)} — ${intl(phone)}\n⏱ ${hours} سا — 💰 ${money(total)}${fulfillment === 'home' ? '\n🚚 التوصيل للمنزل: ' + esc(address) : '\n🏠 الاستلام في المقر'}${game ? '\n🎮 اللعبة: ' + esc(game) : ''}`);
  }
  return json({
    ok: true, ref, total, hours, console: c.label, game, fulfillment, address,
    receipt: { ref, name, phone, device: c.label, hours, total, game, fulfillment, address, serial: 'MTN-PS-' + r.meta.last_row_id, created_at: now() }
  }, 201);
}

async function psAsk(req, env) {
  if (!(await limit(env, 'psq:' + ipOf(req), 5, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60), q = String(b.question || '').trim().slice(0, 300);
  const phone = normPhone(b.phone);
  if (name.length < 2 || !phone || q.length < 3) throw bad('اكتب اسمك وسؤالك ورقم هاتفك');
  await env.DB.prepare('INSERT INTO ps_questions(customer_name,phone,question,created_at) VALUES(?,?,?,?)').bind(name, phone, q, now()).run();
  await botSend(env, 'ps', `❓ <b>سؤال بلاي ستيشن</b>\n👤 ${esc(name)} — ${intl(phone)}\n💬 ${esc(q)}`);
  return json({ ok: true });
}

// ---------- 🏠 عقارات وسيارات — منصة عرض بنظام الوساطة المحمي ----------
const PROP_KIND = { sale_home: '🏠 بيع سكن', rent_home: '🔑 كراء سكن', rent_shop: '🏪 كراء محل', car_rent: '🚗 كراء سيارة' };
const AMENITY_AR = { water: 'ماء', electricity: 'كهرباء', gas: 'غاز', furnished: 'مفروش', garage: 'مرآب', shutter: 'ستار حديدي', ac: 'مكيّف' };
const FUEL_AR = { petrol: 'بنزين', diesel: 'مازوت' };
const JSON_ARR = v => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
const cleanImgList = v => (Array.isArray(v) ? v : []).map(x => String(x || '').trim()).filter(x => x && x.length <= 400).slice(0, 4);
const normAmenities = v => (Array.isArray(v) ? v : []).map(x => String(x)).filter(k => AMENITY_AR[k]).slice(0, 12);
const propRef = id => 'MTN-' + (1000 + id);

// قراءة جسم الطلب: JSON عادي أو multipart (حقول + ملفات صور مرفوعة من الهاتف)
async function parseBody(req) {
  const ct = req.headers.get('content-type') || '';
  if (!ct.includes('multipart/form-data')) {
    const b = await req.json().catch(() => ({}));
    return { b, files: { in: [], out: [], license: [], market: [], promo: [], medad: [], cam: [], cy: [], srq: [], logo: [], simgs: [], cmp: [], art: [], avt: [], story: [], advid: [], adimg: [], proof_invoice: [], id_proof: [], seller_selfie: [] } };
  }
  const fd = await req.formData();
  const b = {}, files = { in: [], out: [], license: [], market: [], promo: [], medad: [], cam: [], cy: [], srq: [], logo: [], simgs: [], cmp: [], art: [], avt: [], story: [], advid: [], adimg: [], proof_invoice: [], id_proof: [], seller_selfie: [] }, amens = [];
  for (const [k, v] of fd.entries()) {
    if (typeof v === 'string') {
      if (k === 'amenities') amens.push(v);
      else if (k === 'images' || k === 'images_out') { try { b[k] = JSON.parse(v); } catch { b[k] = v ? [v] : []; } }
      else b[k] = v;
    } else if (k === 'img_in') files.in.push(v);
    else if (k === 'img_out') files.out.push(v);
    else if (k === 'license') files.license.push(v);
    else if (k === 'imgs') files.market.push(v);
    else if (k === 'promo') files.promo.push(v);
    else if (k === 'medad') files.medad.push(v);
    else if (k === 'cam') files.cam.push(v);
    else if (k === 'cy') files.cy.push(v);
    else if (k === 'srq') files.srq.push(v);
    else if (k === 'logo') files.logo.push(v);
    else if (k === 'simgs') files.simgs.push(v);
    else if (k === 'cmp') files.cmp.push(v);
    else if (k === 'art') files.art.push(v);
    else if (k === 'avt') files.avt.push(v);
    else if (k === 'story') files.story.push(v);
    else if (k === 'advid') files.advid.push(v);
    else if (k === 'adimg') files.adimg.push(v);
    else if (k === 'proof_invoice') files.proof_invoice.push(v);
    else if (k === 'id_proof') files.id_proof.push(v);
    else if (k === 'seller_selfie') files.seller_selfie.push(v);
  }
  if (amens.length) b.amenities = amens;
  return { b, files };
}

// رفع صورة إلى تيليغرام (مخزن الوسائط) واسترجاع file_id — بلا إزعاج (disable_notification)
async function uploadToTg(env, blob, name = 'img.jpg') {
  if (!env.TELEGRAM_CHAT_ID) return null;
  const fd = new FormData();
  fd.append('chat_id', env.TELEGRAM_CHAT_ID);
  fd.append('disable_notification', 'true');
  fd.append('photo', blob, name);
  const m = await tg(env, 'sendPhoto', fd);
  const best = (m.photo || []).slice(-1)[0];
  return best ? best.file_id : null;
}
async function uploadMany(env, files, name = 'img.jpg') {
  const out = [];
  for (const f of (files || []).slice(0, 4)) {
    try { const fid = await uploadToTg(env, f, name); if (fid) out.push(fid); } catch (e) { console.log('upload', e.message); }
  }
  return out;
}

// 🎞️ رفع فيديو الإشهار إلى تيليغرام (مخزن الوسائط) واسترجاع file_id — يدعم البثّ (supports_streaming)
async function uploadVideoToTg(env, blob, name = 'ad.mp4') {
  if (!env.TELEGRAM_CHAT_ID) return null;
  const fd = new FormData();
  fd.append('chat_id', env.TELEGRAM_CHAT_ID);
  fd.append('disable_notification', 'true');
  fd.append('supports_streaming', 'true');
  fd.append('video', blob, name);
  const m = await tg(env, 'sendVideo', fd);
  return (m && m.video && m.video.file_id) ? m.video.file_id : null;
}

// 📢 تقديم وسائط الإشهار العلوي (فيديو/صورة) المرفوعة إلى تيليغرام — بثّ مباشر مع نوع المحتوى الصحيح
async function adMedia(req, env, url) {
  if (!(await limit(env, 'admed:' + ipOf(req), 600, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const k = url.searchParams.get('k') === 'video' ? 'video' : 'image';
  const row = await env.DB.prepare('SELECT value FROM settings WHERE key=?').bind(k === 'video' ? 'ad_video_fid' : 'ad_image_fid').first();
  const fid = row ? String(row.value || '') : '';
  if (!fid || fid.length > 400) throw bad('لا توجد وسائط إشهار', 404);
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذّر جلب وسائط الإشهار', 502);
  const p = String(f.file_path || '');
  const ct = /\.mp4$/i.test(p) ? 'video/mp4'
    : /\.png$/i.test(p) ? 'image/png'
      : /\.webp$/i.test(p) ? 'image/webp'
        : /\.gif$/i.test(p) ? 'image/gif'
          : /\.(jpe?g)$/i.test(p) ? 'image/jpeg'
            : (/video\//.test(f.mime_type || '') ? (f.mime_type || 'video/mp4') : 'image/jpeg');
  return new Response(r.body, { headers: { 'content-type': ct, 'cache-control': 'public, max-age=3600', ...CORS } });
}

// عرض عام للعقار — بلا أي بيانات تخصّ المالك إطلاقاً (وساطة محمية)
function publicPropView(p) {
  return {
    id: p.id, ref: p.ref, kind: p.kind, kind_ar: PROP_KIND[p.kind] || p.kind,
    title: p.title, details: p.details, location_label: p.location_label,
    hood: p.hood || null,                         // 🏘️ الحي (للفلترة في estate.html)
    area_m2: p.area_m2, rooms: p.rooms, floor: p.floor, front_m: p.front_m,
    amenity_keys: JSON_ARR(p.amenities), amenities: JSON_ARR(p.amenities).map(k => AMENITY_AR[k] || k),
    images: JSON_ARR(p.images), images_out: JSON_ARR(p.images_out),
    map_lat: p.map_lat, map_lng: p.map_lng, map_url: p.map_url,
    car_model: p.car_model, car_year: p.car_year, fuel: p.fuel, fuel_ar: FUEL_AR[p.fuel] || null,
    ac: p.ac, mileage_mode: p.mileage_mode, km_per_day: p.km_per_day,
    min_age: p.min_age, min_license_years: p.min_license_years, caution_dzd: p.caution_dzd,
    available: p.kind === 'car_rent' ? (p.available ? 1 : 0) : 1,
    return_at: (p.kind === 'car_rent' && p.return_at) ? p.return_at : null,
    price: p.price, price_on_talk: p.price_on_talk, created_at: p.created_at,
    // 💬 كود المحادثة العام (مرجع العرض) — يُمكّن زرّ «💬 محادثة» في بطاقة العرض بلا كشف أي بيانات خاصة
    contact_code: p.ref || p.owner_code || null
  };
}

// توحيد والتحقّق من حقول العرض (يُستعمل من صاحب الملك والمدير)
function propFields(b, { owner = false, price = false } = {}) {
  const kind = b.kind, title = String(b.title || '').trim().slice(0, 120);
  if (!PROP_KIND[kind]) throw bad('فئة العرض غير صالحة');
  if (title.length < 3) throw bad('اكتب عنواناً واضحاً للعرض');
  const price_on_talk = b.price_on_talk ? 1 : 0;
  let p = Math.max(0, Math.floor(num(b.price, 0)));
  if (price_on_talk) p = 0;
  else if (price && !p) throw bad('حدّد السعر أو اختر «السعر عند التحدث»');
  const map_lat = b.map_lat != null && b.map_lat !== '' ? Number(b.map_lat) : null;
  const map_lng = b.map_lng != null && b.map_lng !== '' ? Number(b.map_lng) : null;
  if ((map_lat != null && (!Number.isFinite(map_lat) || Math.abs(map_lat) > 90)) ||
    (map_lng != null && (!Number.isFinite(map_lng) || Math.abs(map_lng) > 180))) throw bad('إحداثيات الخريطة غير صالحة');
  const owner_name = String(b.owner_name || '').trim().slice(0, 60) || null;
  const owner_phone = normPhone(b.owner_phone);
  if (owner && !owner_name) throw bad('اكتب اسمك الكامل');
  if (owner && !owner_phone) throw bad('رقم هاتفك غير صالح');
  const isHome = kind === 'sale_home' || kind === 'rent_home', isShop = kind === 'rent_shop', isCar = kind === 'car_rent';
  const fnum = v => (v != null && v !== '') ? Math.max(0, Math.floor(num(v))) : null;
  const freal = v => (v != null && v !== '') ? Math.max(0, num(v)) : null;
  const strs = (v, n) => String(v || '').trim().slice(0, n) || null;
  const avail = b.available === undefined ? 1 : (b.available ? 1 : 0);
  return {
    kind, title,
    details: String(b.details || '').trim().slice(0, 1200) || null,
    location_label: strs(b.location_label, 120),
    area_m2: (isHome || isShop) ? fnum(b.area_m2) : null,
    rooms: isHome ? strs(b.rooms, 20) : null,
    floor: isHome ? strs(b.floor, 20) : null,
    front_m: isShop ? freal(b.front_m) : null,
    amenities: JSON.stringify(normAmenities(isCar ? [] : b.amenities)),
    images: JSON.stringify(cleanImgList(b.images)),
    images_out: JSON.stringify(cleanImgList(b.images_out)),
    map_lat, map_lng, map_url: strs(b.map_url, 300),
    car_model: isCar ? strs(b.car_model, 80) : null,
    car_year: isCar ? fnum(b.car_year) : null,
    fuel: isCar ? (['petrol', 'diesel'].includes(b.fuel) ? b.fuel : null) : null,
    ac: (isCar && b.ac) ? 1 : 0,
    mileage_mode: isCar ? (['unlimited', 'limited'].includes(b.mileage_mode) ? b.mileage_mode : 'unlimited') : null,
    km_per_day: (isCar && b.mileage_mode === 'limited') ? fnum(b.km_per_day) : null,
    min_age: isCar ? fnum(b.min_age) : null,
    min_license_years: isCar ? fnum(b.min_license_years) : null,
    caution_dzd: isCar ? fnum(b.caution_dzd) : null,
    available: avail,
    // ⏳ وقت عودة سيارة الكراء (unix sec) — يُبقى فقط عندما تكون السيارة 🔴 غير متاحة
    return_at: (isCar && !avail && b.return_at) ? Math.max(0, Math.floor(num(b.return_at, 0))) : null,
    price: p, price_on_talk, owner_name, owner_phone
  };
}

// أعمدة مشتركة بين الإدراج والتحديث (kind .. price_on_talk = 27 قيمة)
const propArgs = v => [v.kind, v.title, v.details, v.location_label, v.area_m2, v.rooms, v.floor, v.front_m, v.amenities, v.images, v.images_out,
  v.map_lat, v.map_lng, v.map_url, v.car_model, v.car_year, v.fuel, v.ac, v.mileage_mode, v.km_per_day,
  v.min_age, v.min_license_years, v.caution_dzd, v.available, v.return_at, v.price, v.price_on_talk];
const PROP_INSERT = `INSERT INTO properties(ref,kind,title,details,location_label,area_m2,rooms,floor,front_m,amenities,images,images_out,map_lat,map_lng,map_url,car_model,car_year,fuel,ac,mileage_mode,km_per_day,min_age,min_license_years,caution_dzd,available,return_at,price,price_on_talk,commission_dzd,owner_name,contact_phone,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
const PROP_UPDATE = `UPDATE properties SET kind=?,title=?,details=?,location_label=?,area_m2=?,rooms=?,floor=?,front_m=?,amenities=?,images=?,images_out=?,map_lat=?,map_lng=?,map_url=?,car_model=?,car_year=?,fuel=?,ac=?,mileage_mode=?,km_per_day=?,min_age=?,min_license_years=?,caution_dzd=?,available=?,return_at=?,price=?,price_on_talk=?,commission_dzd=?,owner_name=?,contact_phone=?,status=?,active=? WHERE id=?`;

// عرض عام: العروض المعتمدة فقط — بدون كشف اسم/رقم المالك إطلاقاً
async function propPublic(env) {
  const S = await getSettings(env);
  const rows = (await env.DB.prepare(
    `SELECT id,ref,kind,title,details,location_label,area_m2,rooms,floor,front_m,amenities,images,images_out,map_lat,map_lng,map_url,
            car_model,car_year,fuel,ac,mileage_mode,km_per_day,min_age,min_license_years,caution_dzd,available,return_at,price,price_on_talk,created_at
     FROM properties WHERE active=1 AND status='approved' ORDER BY id DESC LIMIT 200`).all()).results || [];
  // 🏘️ تحديد الحي لكل عقار (فلترة حسب الحيّ): أولاً مطابقة نص الموقع/العنوان، ثم أقرب حيّ بالإحداثيات
  const hoods = (await loadHoods(env)).filter(h => h.lat != null && h.lng != null);
  const hoodName = p => {
    const txt = ((p.location_label || '') + ' ' + (p.title || ''));
    for (const h of hoods) if (h.name && txt.includes(h.name)) return h.name;
    if (p.map_lat != null && p.map_lng != null) {
      let best = null, bd = Infinity;
      for (const h of hoods) { const d = km({ lat: p.map_lat, lng: p.map_lng }, { lat: h.lat, lng: h.lng }, S); if (d < bd) { bd = d; best = h.name; } }
      return best;
    }
    return null;
  };
  const props = rows.map(r => publicPropView({ ...r, hood: hoodName(r) }));
  return json({ km_extra_price: num(S.km_extra_price, 0), hoods: hoods.map(h => h.name), properties: props });
}

// زبون يطلب عرضاً محدّداً — يُرسل للإدارة فقط، ورقمه لا يُكشف للمالك إطلاقاً
async function propRequest(req, env) {
  if (!(await limit(env, 'prq:' + ipOf(req), 8, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b, files } = await parseBody(req);
  const name = String(b.name || '').trim().slice(0, 60), phone = normPhone(b.phone), note = String(b.note || '').trim().slice(0, 300) || null;
  if (name.length < 2 || !phone) throw bad('اكتب اسمك ورقم هاتفك');
  await blockGuard(env, phone); // 🚫 فحص الحظر الشامل قبل قبول طلب العقار
  const pid = b.property_id ? Number(b.property_id) : null;
  if (!pid) throw bad('اختر العرض المطلوب');
  const p = await env.DB.prepare(`SELECT id,ref,kind,title,car_model FROM properties WHERE id=? AND active=1 AND status='approved'`).bind(pid).first();
  if (!p) throw bad('هذا العرض غير متوفر', 404);
  const carDays = (p.kind === 'car_rent' && b.car_days) ? Math.min(60, Math.max(1, Math.floor(num(b.car_days, 1)))) : null;
  let license_fid = null;
  if (files.license && files.license.length) license_fid = (await uploadMany(env, files.license, 'license.jpg'))[0] || null;
  const r = await env.DB.prepare('INSERT INTO property_requests(property_id,customer_name,phone,note,car_days,license_fid,created_at) VALUES(?,?,?,?,?,?,?)')
    .bind(pid, name, phone, note, carDays, license_fid, now()).run();
  const isCar = p.kind === 'car_rent';
  await botSend(env, 'admin',
    `${isCar ? '🚗' : '🏠'} <b>طلب جديد على عرض ${esc(p.ref)}</b>${isCar && p.car_model ? ' — ' + esc(p.car_model) : ''}\n` +
    `👤 ${esc(name)} — ${intl(phone)}${carDays ? `\n📅 عدد أيام الكراء: ${carDays}` : ''}` +
    `${license_fid ? '\n📸 صورة رخصة السياقة: مرفقة (في لوحة الإدارة)' : ''}${note ? '\n💬 ' + esc(note) : ''}\n` +
    `📩 راجع لوحة الإدارة — رقم الزبون محفوظ عند الإدارة ولا يُكشف للمالك.`);
  return json({ ok: true, ref: p.ref, request_id: r.meta.last_row_id });
}

// صاحب ملك/سيارة يعرضها معنا — تُحفظ بحالة pending بانتظار اعتماد الإدارة
async function propSubmit(req, env) {
  if (!(await limit(env, 'prs:' + ipOf(req), 4, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b, files } = await parseBody(req);
  const inImgs = [...cleanImgList(b.images), ...(await uploadMany(env, files.in))];
  const outImgs = [...cleanImgList(b.images_out), ...(await uploadMany(env, files.out))];
  const v = propFields({ ...b, images: inImgs, images_out: outImgs }, { owner: true, price: true });
  const r = await env.DB.prepare(PROP_INSERT)
    .bind('MTN-TMP-' + randHex(4), ...propArgs(v), 0, v.owner_name, v.owner_phone, 'pending', now()).run();
  const id = r.meta.last_row_id, ref = propRef(id);
  await env.DB.prepare('UPDATE properties SET ref=? WHERE id=?').bind(ref, id).run();
  await botSend(env, 'admin', `🆕 <b>عرض جديد بانتظار الاعتماد — ${esc(ref)}</b>\n${PROP_KIND[v.kind]}\n🏷 ${esc(v.title)}${v.car_model ? ' — ' + esc(v.car_model) : ''}\n👤 المالك: ${esc(v.owner_name)} — ${intl(v.owner_phone)}\n📩 راجع لوحة الإدارة لاعتماده ونشره.`);
  return json({ ok: true, ref }, 201);
}

// تقديم صور العقارات ورخصة السياقة: صور العقار عامة · رخصة السياقة للمدير فقط
async function propPhoto(req, env, url) {
  if (!(await limit(env, 'pph:' + ipOf(req), 200, 300))) throw bad('محاولات كثيرة', 429);
  const fid = String(url.searchParams.get('fid') || '');
  if (!fid || fid.length > 400) throw bad('لا توجد صورة', 404);
  const lic = await env.DB.prepare('SELECT 1 AS x FROM property_requests WHERE license_fid=? LIMIT 1').bind(fid).first();
  if (lic) {
    const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('t') || '';
    if (!safeEq(t, await adminToken(env))) throw bad('غير مصرح', 403);
  } else {
    const own = await env.DB.prepare('SELECT 1 AS x FROM properties WHERE images LIKE ? OR images_out LIKE ? LIMIT 1').bind('%' + fid + '%', '%' + fid + '%').first();
    if (!own) throw bad('لا توجد صورة', 404);
  }
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذر جلب الصورة', 502);
  return new Response(r.body, { headers: { 'content-type': /\.png$/i.test(f.file_path) ? 'image/png' : 'image/jpeg', 'cache-control': 'private, max-age=3600', ...CORS } });
}

// بوابة صاحب السيارة (الكراي): يدخل بكود CAR-XXXX — بلا اسم/رقم الزبون نهائياً
async function carPartner(req, env) {
  if (!(await limit(env, 'cp:' + ipOf(req), 20, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!/^CAR-[0-9A-F]{4}$/.test(code)) throw bad('اكتب كود الدخول بالشكل CAR-XXXX');
  const p = await env.DB.prepare(
    `SELECT id,ref,title,car_model,car_year,fuel,ac,price,commission_dzd,available,return_at,owner_name
     FROM properties WHERE owner_code=? AND kind='car_rent' AND active=1`).bind(code).first();
  if (!p) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  const reqs = (await env.DB.prepare(
    `SELECT id,car_days,note,booking_status,status,created_at FROM property_requests
      WHERE property_id=? ORDER BY id DESC LIMIT 50`).bind(p.id).all()).results || [];
  const gross = reqs.filter(r => r.booking_status === 'confirmed').reduce((s, r) => s + (r.car_days || 1) * (p.price || 0), 0);
  // 📊 تقارير المعاملات (يومي/شهري) + 💡 مساعد الذكاء التجاري لصاحب كراء السيارة
  const today = dayKey(), month = today.slice(0, 7), tNow = now();
  const conf = reqs.filter(r => r.booking_status === 'confirmed');
  const rentOf = r => (r.car_days || 1) * (p.price || 0);
  const sameDay = r => { try { return algiers(r.created_at).date === today; } catch { return false; } };
  const sameMonth = r => { try { return algiers(r.created_at).date.slice(0, 7) === month; } catch { return false; } };
  const dayR = conf.filter(sameDay), monR = conf.filter(sameMonth);
  const recent14 = conf.filter(r => (r.created_at || 0) >= tNow - 14 * 86400).length;
  let advAlert = 0, advReason = '';
  if (conf.length > 0 && recent14 === 0) { advAlert = 1; advReason = 'لا توجد كراءات جديدة خلال الأسبوعين الأخيرين'; }
  else if (reqs.length > 0 && conf.length === 0) { advAlert = 1; advReason = 'لم يتم تأكيد أي كراء لسيارتك بعد'; }
  return json({
    car: {
      ref: p.ref, title: p.title, car_model: p.car_model, car_year: p.car_year, fuel: p.fuel,
      fuel_ar: FUEL_AR[p.fuel] || null, ac: p.ac, price: p.price, available: p.available ? 1 : 0,
      return_at: (p.available ? null : (p.return_at || null)),
      owner_name: p.owner_name
    },
    requests: reqs.map(r => ({
      id: r.id, label: `زبون منصة Theniet Go (طلب #${r.id})`, car_days: r.car_days || 1,
      note: r.note, booking_status: r.booking_status, status: r.status,
      estimate_dzd: (r.car_days || 1) * (p.price || 0)
    })),
    reports: {
      day_count: dayR.length, day_amount: dayR.reduce((s, r) => s + rentOf(r), 0),
      month_count: monR.length, month_amount: monR.reduce((s, r) => s + rentOf(r), 0),
      total_count: conf.length, gross_dzd: gross
    },
    advisor: {
      alert: advAlert, reason: advReason, title: '💡 تنبيه لزيادة كراءاتك',
      message: advAlert
        ? `${advReason ? advReason + '! ' : ''}ننصحك بنشر سيارة جديدة أو إطلاق تخفيض (بروموسيون) لجذب الزبائن والمتابعين.`
        : 'أداء سيارتك مستقرّ — واصل التحديث والعروض لجذب المزيد من الكراءات! 🚀'
    },
    gross_dzd: gross, commission_dzd: p.commission_dzd || 0, net_dzd: Math.max(0, gross - (p.commission_dzd || 0))
  });
}
async function carPartnerToggle(req, env) {
  if (!(await limit(env, 'cpt:' + ipOf(req), 30, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!/^CAR-[0-9A-F]{4}$/.test(code)) throw bad('كود غير صالح');
  const p = await env.DB.prepare(`SELECT id,available,return_at FROM properties WHERE owner_code=? AND kind='car_rent' AND active=1`).bind(code).first();
  if (!p) throw bad('كود غير صالح', 404);
  const av = b.available !== undefined ? (b.available ? 1 : 0) : (p.available ? 0 : 1);
  // ⏳ عند جعلها 🔴 غير متاحة: المالك يحدّد وقت العودة (unix sec أو عدد أيام/ساعات) · وعند إعادتها 🟢 يُصفّى العدّاد
  let retAt = null;
  if (av === 0) {
    if (b.return_at) retAt = Math.max(0, Math.floor(num(b.return_at, 0)));
    else if (b.return_hours) retAt = now() + Math.min(24 * 90, Math.max(1, Math.floor(num(b.return_hours, 1)))) * 3600;
    else if (b.return_days) retAt = now() + Math.min(90, Math.max(1, Math.floor(num(b.return_days, 1)))) * 86400;
    else retAt = p.return_at || null;
  }
  await env.DB.prepare('UPDATE properties SET available=?, return_at=? WHERE id=?').bind(av, retAt, p.id).run();
  return json({ ok: true, available: av, return_at: retAt });
}

// ---------- 💳 محفظة رصيد Go ----------
async function goBalance(req, env) {
  if (!(await limit(env, 'gob:' + ipOf(req), 15, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  // ⛔ حماية منع التحايل: «رصيد C.Go» محفظة تجارية للتجار — لا تُستعمل كرصيد Go للزبائن
  if (code.startsWith('CGO-')) throw bad('⛔ هذا كود محفظة تجارية C.Go — لا يمكن استعماله كرصيد Go للزبائن', 403);
  if (!/^GO-\d{6}$/.test(code)) throw bad('اكتب رمز البطاقة بالشكل GO-XXXXXX');
  const c = await env.DB.prepare('SELECT code, phone, balance_dzd, active FROM go_cards WHERE code=?').bind(code).first();
  if (!c || !c.active) throw bad('البطاقة غير موجودة أو موقوفة', 404);
  const shops = (await env.DB.prepare('SELECT ref, name, area, discount_pct FROM go_partners WHERE active=1 ORDER BY name').all()).results || [];
  return json({ code: c.code, phone: c.phone ? c.phone.slice(0, 4) + '****' + c.phone.slice(-2) : null, balance_dzd: c.balance_dzd, shops });
}

async function goTopupRequest(req, env) {
  if (!(await limit(env, 'got:' + ipOf(req), 5, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase(), phone = normPhone(b.phone);
  const amount = Math.floor(num(b.amount_dzd));
  if (code.startsWith('CGO-')) throw bad('⛔ رصيد C.Go محفظة تجارية مغلقة — تُشحن وتُدار من إدارة المنصة فقط', 403);
  if (!/^GO-\d{6}$/.test(code)) throw bad('اكتب رمز البطاقة بالشكل GO-XXXXXX');
  if (!phone) throw bad('رقم الهاتف غير صالح');
  if (amount < 100 || amount > 10000) throw bad('مبلغ الشحن بين 100 و 10000 دج');
  if (!(await env.DB.prepare('SELECT 1 AS x FROM go_cards WHERE code=? AND active=1').bind(code).first())) throw bad('البطاقة غير موجودة أو موقوفة', 404);
  await env.DB.prepare('INSERT INTO go_topup_requests(card_code,phone,amount_dzd,created_at) VALUES(?,?,?,?)').bind(code, phone, amount, now()).run();
  await botSend(env, 'admin', `💳 <b>طلب شحن رصيد Go</b>\n🎫 ${esc(code)}\n👤 ${intl(phone)}\n💰 المبلغ: ${money(amount)}`);
  await botSend(env, 'partners', `💳 <b>طلب شحن رصيد Go</b>\n🎫 ${esc(code)}\n👤 ${intl(phone)}\n💰 المبلغ: ${money(amount)}`);
  return json({ ok: true, message: 'تم تسجيل طلب شحنك — سيتصل بك المدير لتأكيده.' });
}

// ---------- 🛍️ رواق المنشورات والسوق — بيع وشراء بين السكان بوساطة المنصة المحمية ----------
const MKT_CAT = { phones: '📱 هواتف وإلكترونيات', vehicles: '🚗 بيع سيارات ودراجات', furniture: '🛋️ أثاث ومنزل', clothing: '👕 ملابس وإكسسوارات', animals: '🐾 بيع الحيوانات', misc: '📦 أغراض متنوعة' };
const MKT_COND = { new: 'جديد', used: 'مستعمل نظيف' };
const MKT_SUBKIND = { car: '🚗 سيارة', moto: '🏍️ دراجة نارية', bike: '🚲 دراجة هوائية' };
// 🐾 تصنيفات قسم بيع الحيوانات (نوع الحيوان)
const MKT_ANIMALS = { cats: '🐱 قطط', dogs: '🐶 كلاب', horses: '🐎 أحصنة', rabbits: '🐇 أرانب', birds: '🦅 صقور وطيور', rodents: '🐹 هامستر وفئران الزينة', poultry: '🐓 دجاج وحمام ودواجن', livestock: '🐑 مواشي', other: '🐾 حيوانات أخرى' };
const mktRef = id => 'MKT-' + (1000 + id);

// 🐾 حقول قسم بيع الحيوانات فقط — تُهمَل في باقي الأقسام
function mktAnimalFields(b) {
  const isAn = b.category === 'animals';
  const strs = (v, n) => String(v || '').trim().slice(0, n) || null;
  const at = isAn && MKT_ANIMALS[b.animal_type] ? b.animal_type : null;
  return { animal_type: at, animal_age: isAn ? strs(b.animal_age, 40) : null, animal_breed: isAn ? strs(b.animal_breed, 60) : null };
}

// حقول قسم «بيع سيارات ودراجات» فقط — تُهمَل في باقي الأقسام
function mktVehicleFields(b) {
  const isVeh = b.category === 'vehicles';
  const sub = isVeh && MKT_SUBKIND[b.sub_kind] ? b.sub_kind : (isVeh ? 'car' : null);
  const isMotorized = sub === 'car' || sub === 'moto';
  const fint = v => (v != null && v !== '') ? Math.max(0, Math.floor(num(v))) : null;
  const strs = (v, n) => String(v || '').trim().slice(0, n) || null;
  return {
    sub_kind: sub,
    car_year: isMotorized ? fint(b.car_year) : null,
    fuel: isMotorized ? (['petrol', 'diesel'].includes(b.fuel) ? b.fuel : null) : null,
    mileage_km: isMotorized ? fint(b.mileage_km) : null,
    body_state: isMotorized ? strs(b.body_state, 200) : null,
    bike_size: (sub === 'bike') ? strs(b.bike_size, 40) : null,
    bike_type: (sub === 'bike') ? strs(b.bike_type, 60) : null,
    asking_prev: isVeh ? fint(b.asking_prev) || 0 : 0
  };
}

// عرض عام للمنشور — بلا أي بيانات تخصّ البائع (وساطة محمية)
function publicMarketView(p) {
  return {
    id: p.id, ref: p.ref, category: p.category, category_ar: MKT_CAT[p.category] || p.category,
    title: p.title, details: p.details,
    item_condition: p.item_condition, condition_ar: MKT_COND[p.item_condition] || p.item_condition,
    price: p.price, price_on_talk: p.price_on_talk,
    sub_kind: p.sub_kind || null, sub_kind_ar: p.sub_kind ? (MKT_SUBKIND[p.sub_kind] || null) : null,
    car_year: p.car_year, fuel: p.fuel, mileage_km: p.mileage_km, body_state: p.body_state,
    bike_size: p.bike_size, bike_type: p.bike_type,
    animal_type: p.animal_type || null, animal_age: p.animal_age || null, animal_breed: p.animal_breed || null,
    asking_prev: p.asking_prev || 0,
    sold: p.sold ? 1 : 0,
    seller_code: p.seller_code || null, seller_logo: p.seller_logo || null,
    images: JSON_ARR(p.images), created_at: p.created_at
  };
}

// منشورات السوق المعتمدة فقط — أحدثها أولاً (للواجهة الرئيسية: limit=6..8)
async function marketPublic(req, env, url) {
  const limit = Math.min(200, Math.max(1, Math.floor(num(url.searchParams.get('limit'), 200))));
  const rows = (await env.DB.prepare(
    `SELECT m.id,m.ref,m.category,m.title,m.details,m.item_condition,m.price,m.price_on_talk,m.images,m.created_at,
            m.sub_kind,m.car_year,m.fuel,m.mileage_km,m.body_state,m.bike_size,m.bike_type,m.asking_prev,m.sold,
            m.animal_type,m.animal_age,m.animal_breed,
            ps.code AS seller_code, ps.logo_file_id AS seller_logo
     FROM market_posts m
     LEFT JOIN partner_signups ps ON ps.phone = m.seller_phone AND ps.active=1
     WHERE m.active=1 AND m.status='approved' ORDER BY m.id DESC LIMIT ?`).bind(limit).all()).results || [];
  return json({ posts: rows.map(publicMarketView), categories: Object.entries(MKT_CAT).map(([k, label]) => ({ k, label })) });
}

// ---------- 🔍 محرك البحث الذكي الشامل عبر جميع الرواقات والأقسام ----------
const SEARCH_SCOPE = { all: 'الكل', cars: '🚗 سيارات', phones: '📱 هواتف وإلكترونيات', houses: '🏠 سكن وعقارات', shops: '🏪 رواق المحلات' };
async function globalSearch(req, env, url) {
  if (!(await limit(env, 'gsrch:' + ipOf(req), 80, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const q = String(url.searchParams.get('q') || '').trim().slice(0, 60).replace(/[%_]/g, '');
  const sc = url.searchParams.get('scope') || 'all';
  const scope = SEARCH_SCOPE[sc] ? sc : 'all';
  const max = Math.max(0, Math.floor(num(url.searchParams.get('max_price'), 0)));
  const has = q.length >= 1, like = '%' + q + '%', out = [];

  // 🛍️ رواق المنشورات والسوق (هواتف · سيارات ودراجات · بقية الأقسام)
  const wantMarket = scope === 'all' || scope === 'cars' || scope === 'phones';
  if (wantMarket) {
    const cats = scope === 'cars' ? ['vehicles'] : scope === 'phones' ? ['phones'] : null;
    const conds = ["active=1", "status='approved'"], args = [];
    if (cats) { conds.push('category IN (' + cats.map(() => '?').join(',') + ')'); args.push(...cats); }
    if (has) { conds.push('(title LIKE ? OR details LIKE ?)'); args.push(like, like); }
    if (max) conds.push('price<=? AND price_on_talk=0');
    if (max) args.push(max);
    const rows = (await env.DB.prepare(
      `SELECT id,ref,category,title,price,price_on_talk,images,sub_kind,car_year,mileage_km,sold
       FROM market_posts WHERE ${conds.join(' AND ')} ORDER BY sold ASC, id DESC LIMIT 30`).bind(...args).all()).results || [];
    for (const p of rows) out.push({
      type: 'market', section: 'market', section_ar: '🛍️ رواق المنشورات والسوق',
      id: p.id, ref: p.ref, title: p.title, price: p.price, price_on_talk: p.price_on_talk, sold: p.sold ? 1 : 0,
      image: JSON_ARR(p.images)[0] || null,
      sub: [MKT_CAT[p.category] || '', p.sub_kind ? (MKT_SUBKIND[p.sub_kind] || '') : '', p.car_year ? 'سنة ' + p.car_year : '', p.mileage_km != null ? p.mileage_km + ' كم' : ''].filter(Boolean).join(' · '),
      url: '/market#p-' + p.id
    });
  }

  // 🏠 العقارات وكراء السيارات (حسب المكان/العنوان)
  const wantProps = scope === 'all' || scope === 'cars' || scope === 'houses';
  if (wantProps) {
    const kinds = scope === 'cars' ? ['car_rent'] : scope === 'houses' ? ['sale_home', 'rent_home', 'rent_shop'] : null;
    const conds = ["active=1", "status='approved'"], args = [];
    if (kinds) { conds.push('kind IN (' + kinds.map(() => '?').join(',') + ')'); args.push(...kinds); }
    if (has) { conds.push('(title LIKE ? OR details LIKE ? OR location_label LIKE ?)'); args.push(like, like, like); }
    if (max) conds.push('price<=? AND price_on_talk=0');
    if (max) args.push(max);
    const rows = (await env.DB.prepare(
      `SELECT id,ref,kind,title,location_label,area_m2,rooms,car_model,car_year,fuel,available,return_at,price,price_on_talk,images,images_out
       FROM properties WHERE ${conds.join(' AND ')} ORDER BY id DESC LIMIT 30`).bind(...args).all()).results || [];
    for (const p of rows) out.push({
      type: 'property', section: 'estate', section_ar: p.kind === 'car_rent' ? '🚗 كراء السيارات' : '🏠 العقارات',
      id: p.id, ref: p.ref, title: p.title, price: p.price, price_on_talk: p.price_on_talk, sold: 0,
      available: p.kind === 'car_rent' ? (p.available ? 1 : 0) : 1,
      return_at: (p.kind === 'car_rent' && p.return_at) ? p.return_at : null,
      image: (JSON_ARR(p.images).concat(JSON_ARR(p.images_out))[0]) || null,
      sub: [PROP_KIND[p.kind] || '', p.location_label || '', p.car_model ? p.car_model + (p.car_year ? ' ' + p.car_year : '') : ''].filter(Boolean).join(' · '),
      url: '/estate#e-' + p.id
    });
  }

  // 🏪 رواق المحلات (العروض الخاصة والتخفيضات)
  const wantShops = scope === 'all' || scope === 'shops';
  if (wantShops) {
    const conds = ['p.active=1', "p.status='approved'", 's.active=1'], args = [];
    if (has) { conds.push('(p.title LIKE ? OR p.details LIKE ? OR s.name LIKE ?)'); args.push(like, like, like); }
    if (max) conds.push('p.promo_price<=?');
    if (max) args.push(max);
    const rows = (await env.DB.prepare(
      `SELECT p.id,p.ref,p.title,p.promo_price,p.old_price,p.discount_pct,p.images,p.golden_cup,p.sold,s.name AS shop_name
       FROM shop_promos p JOIN go_partners s ON s.id=p.shop_id WHERE ${conds.join(' AND ')}
       ORDER BY p.golden_cup DESC, p.id DESC LIMIT 30`).bind(...args).all()).results || [];
    for (const p of rows) out.push({
      type: 'promo', section: 'shops', section_ar: '🏪 رواق المحلات',
      id: p.id, ref: p.ref, title: p.title, price: p.promo_price, price_on_talk: 0, sold: p.sold ? 1 : 0,
      image: JSON_ARR(p.images)[0] || null,
      sub: ['🏪 ' + (p.shop_name || 'محل شريك'), p.discount_pct > 0 ? 'خصم ' + p.discount_pct + '%' : '', p.golden_cup ? '🏆 كأس ذهبية' : ''].filter(Boolean).join(' · '),
      url: '/shops#s-' + p.id
    });
  }

  return json({ q, scope, scopes: Object.entries(SEARCH_SCOPE).map(([k, label]) => ({ k, label })), count: out.length, results: out.slice(0, 60) });
}

// 🏷️ البائع يعلّم منشوره «✅ تم البيع (تباعت)» — يُتحقّق من رقم هاتفه السري قبل الإخفاء
async function marketMarkSold(req, env) {
  if (!(await limit(env, 'mksold:' + ipOf(req), 12, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const id = Number(b.post_id), ref = String(b.ref || '').trim().toUpperCase(), phone = normPhone(b.phone);
  if (!id && !ref) throw bad('لا يوجد منشور محدّد', 400);
  const post = id
    ? await env.DB.prepare('SELECT id,seller_phone FROM market_posts WHERE id=?').bind(id).first()
    : await env.DB.prepare('SELECT id,seller_phone FROM market_posts WHERE ref=?').bind(ref).first();
  if (!post) throw bad('المنشور غير موجود', 404);
  if (!phone || phone !== post.seller_phone) throw bad('رقم الهاتف لا يطابق صاحب المنشور — تواصل مع إدارة Theniet Go على 0774748484', 403);
  const sold = b.sold === undefined ? 1 : (b.sold ? 1 : 0);
  await env.DB.prepare('UPDATE market_posts SET sold=? WHERE id=?').bind(sold, post.id).run();
  return json({ ok: true, sold });
}

// 🏷️ صاحب المحل يعلّم عرضه «✅ تم البيع (تباعت)» — يُتحقّق من ملكية الكود SHP-XXXX للعرض قبل الإخفاء
async function shopPromoMarkSold(req, env) {
  if (!(await limit(env, 'spms:' + ipOf(req), 20, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!SHOP_CODE.test(code)) throw bad('كود المحل غير صالح');
  const s = await env.DB.prepare('SELECT id FROM go_partners WHERE ref=? AND active=1').bind(code).first();
  if (!s) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go على 0774748484', 404);
  const id = Number(b.id);
  if (!id) throw bad('لا يوجد عرض محدّد', 400);
  const p = await env.DB.prepare('SELECT id,shop_id FROM shop_promos WHERE id=?').bind(id).first();
  if (!p || p.shop_id !== s.id) throw bad('العرض غير موجود', 404);
  const sold = b.sold === undefined ? 1 : (b.sold ? 1 : 0);
  await env.DB.prepare('UPDATE shop_promos SET sold=? WHERE id=?').bind(sold, p.id).run();
  return json({ ok: true, sold });
}

// بائع ينشر غرضه للبيع مجاناً — تُحفظ بحالة pending بانتظار اعتماد الإدارة
async function marketSubmit(req, env) {
  if (!(await limit(env, 'mks:' + ipOf(req), 5, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b, files } = await parseBody(req);
  const title = String(b.title || '').trim().slice(0, 120);
  if (!MKT_CAT[b.category]) throw bad('اختر قسم الغرض');
  if (title.length < 3) throw bad('اكتب عنواناً واضحاً للغرض');
  const item_condition = b.item_condition === 'new' ? 'new' : 'used';
  // ملاحظة: الحقل يصل من multipart كنص ('0'/'1')، لذا لا نعتمد على صحّة النص
  const price_on_talk = (b.price_on_talk === true || b.price_on_talk === 1 || b.price_on_talk === '1') ? 1 : 0;
  let price = Math.max(0, Math.floor(num(b.price, 0)));
  if (price_on_talk) price = 0;
  else if (!price) throw bad('حدّد السعر أو اختر «السعر عند التحدث»');
  const seller_name = String(b.seller_name || b.name || '').trim().slice(0, 60) || null;
  const seller_phone = normPhone(b.seller_phone || b.phone);
  if (!seller_name) throw bad('اكتب اسمك');
  if (!seller_phone) throw bad('رقم هاتفك غير صالح');
  // 📍 اسم الشارع/الحي + إحداثيات مكان الاستلام (اختياري عند النشر — يُكشف للزبون في الوضع المجاني فقط)
  const place_street = String(b.place_street || '').trim().slice(0, 160) || null;
  const pLat = Number(b.place_lat), pLng = Number(b.place_lng);
  const place_lat = (Number.isFinite(pLat) && Math.abs(pLat) <= 90) ? pLat : null;
  const place_lng = (Number.isFinite(pLng) && Math.abs(pLng) <= 180) ? pLng : null;
  // 📱 الفحص الآلي: وضع مجاني للقسم أو تجربة/اشتراك نشط ⇒ مجاني · وإلا خصم رسوم النشر من محفظة «رصيد Go»
  const gate = await publishGate(env, seller_phone, 'market');
  const vf = mktVehicleFields(b);
  const af = mktAnimalFields(b);
  const remote = cleanImgList(b.images);
  const imgs = [...remote, ...(await uploadMany(env, files.market, 'market.jpg'))].slice(0, 4);   // معرض 4 صور كحدّ أقصى
  if (!imgs.length) throw bad('أضف صورة واحدة على الأقل للغرض');
  const details = String(b.details || '').trim().slice(0, 1000) || null;
  // 📱 التوثيق الذكي للهواتف المستعملة: الباطة + نوع الوثيقة (فاتورة الشراء / بطاقة التعريف + سيلفي)
  const sf = await flags(env);
  const isPhone = b.category === 'phones';
  const has_box = isPhone ? ((b.has_box === '0' || b.has_box === 0) ? 0 : 1) : null;
  let proof_type = null, id_proof_image = null, seller_selfie_image = null, phoneNote = '';
  if (isPhone && has_box === 0) {
    proof_type = b.proof_type === 'idcard' ? 'idcard' : 'invoice';
    if (proof_type === 'invoice') {
      id_proof_image = (await uploadMany(env, files.proof_invoice, 'invoice.jpg'))[0] || null;
      if (!id_proof_image) throw bad('📄 تعذّر رفع صورة الفاتورة — أعد المحاولة');
      phoneNote = ' · 🧾 بدون باطة — فاتورة شراء موثّقة';
    } else {
      id_proof_image = (await uploadMany(env, files.id_proof, 'idcard.jpg'))[0] || null;
      seller_selfie_image = (await uploadMany(env, files.seller_selfie, 'selfie.jpg'))[0] || null;
      if (!id_proof_image) throw bad('🪪 تعذّر رفع صورة بطاقة التعريف — أعد المحاولة');
      if (!seller_selfie_image) throw bad('🤳 تعذّر رفع الصورة الشخصية (Selfie) — أعد المحاولة');
      phoneNote = ' · 🪪 بدون باطة — توثيق ببطاقة التعريف + سيلفي';
    }
  } else if (isPhone) {
    phoneNote = ' · 📦 مع الباطة الأصلية';
  }
  const proofCols = sf.phoneProofCols;
  const sql = `INSERT INTO market_posts(ref,category,title,details,item_condition,price,price_on_talk,images,seller_name,seller_phone,status,
       sub_kind,car_year,fuel,mileage_km,body_state,bike_size,bike_type,asking_prev,animal_type,animal_age,animal_breed,place_street,place_lat,place_lng,created_at${proofCols ? ',has_box,proof_type,id_proof_image,seller_selfie_image' : ''})
     VALUES(?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?${proofCols ? ',?,?,?,?' : ''})`;
  const args = [REF.mkt(), b.category, title, details, item_condition, price, price_on_talk, JSON.stringify(imgs), seller_name, seller_phone,
    vf.sub_kind, vf.car_year, vf.fuel, vf.mileage_km, vf.body_state, vf.bike_size, vf.bike_type, vf.asking_prev,
    af.animal_type, af.animal_age, af.animal_breed,
    place_street, place_lat, place_lng, now()];
  if (proofCols) args.push(has_box, proof_type, id_proof_image, seller_selfie_image);
  const r = await env.DB.prepare(sql).bind(...args).run();
  const id = r.meta.last_row_id, ref = mktRef(id);
  await env.DB.prepare('UPDATE market_posts SET ref=? WHERE id=?').bind(ref, id).run();
  const vInfo = vf.sub_kind ? '\n' + MKT_SUBKIND[vf.sub_kind] +
    (vf.car_year ? ' · سنة ' + vf.car_year : '') + (vf.mileage_km != null ? ' · ' + vf.mileage_km + ' كم' : '') +
    (vf.bike_size ? ' · مقاس ' + vf.bike_size : '') : '';
  await botSend(env, 'admin',
    `🛍️ <b>منشور سوق جديد بانتظار الاعتماد — ${esc(ref)}</b>\n${MKT_CAT[b.category]} · ${MKT_COND[item_condition]}${vInfo}${phoneNote}\n🏷 ${esc(title)}\n` +
    `💰 ${price_on_talk ? 'السعر عند التحدث 💬' : money(price)}${vf.asking_prev ? ' · 🤝 عطاولو فيها ' + money(vf.asking_prev) : ''}\n` +
    `👤 البائع: ${esc(seller_name)} — ${intl(seller_phone)}\n` +
    `📸 ${imgs.length} صورة — ${gate.mode === 'paid' ? 'خُصم ' + money(gate.charged_dzd) + ' من رصيد Go' : (gate.mode === 'free' ? '🎁 النشر مجاني حالياً هدية من إدارة Theniet Go' : 'نشر مجاني (تجربة/اشتراك نشط)')} — راجع لوحة الإدارة.`);
  return json({ ok: true, ref, gate }, 201);
}

// مشترٍ يطلب غرضاً (أعجبني — أريد الشراء) — يُرسل للإدارة فقط، ورقمه لا يُكشف للبائع
async function marketOrder(req, env) {
  if (!(await limit(env, 'mko:' + ipOf(req), 10, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b } = await parseBody(req);
  const name = String(b.name || b.customer_name || '').trim().slice(0, 60);
  const phone = normPhone(b.phone);
  const address = String(b.address || '').trim().slice(0, 160) || null;
  const note = String(b.note || '').trim().slice(0, 300) || null;
  if (name.length < 2 || !phone) throw bad('اكتب اسمك ورقم هاتفك');
  await blockGuard(env, phone); // 🚫 فحص الحظر الشامل قبل قبول طلب السوق
  const pid = Number(b.post_id);
  if (!pid) throw bad('اختر المنشور المطلوب');
  const mkoFlags = await flags(env);
  const pcols = mkoFlags.phoneProofCols
    ? ',has_box,proof_type,id_proof_image,seller_selfie_image'
    : ',NULL AS has_box,NULL AS proof_type,NULL AS id_proof_image,NULL AS seller_selfie_image';
  const p = await env.DB.prepare(
    `SELECT id,ref,title,price,price_on_talk,seller_name,seller_phone,place_street,place_lat,place_lng,category${pcols}
     FROM market_posts WHERE id=? AND active=1 AND status='approved'`).bind(pid).first();
  if (!p) throw bad('هذا المنشور غير متوفر', 404);
  const S = await getSettings(env);
  const free = freeFor(S, 'market');
  // 🧠 نافذة الطلب الذكية: استلام/توصيل + الدفع المضمون برصيد Go أو طلب عادي نقداً بمهلة
  const hasPrice = !p.price_on_talk && p.price != null && Math.floor(num(p.price, 0)) > 0;
  const fulfillment = b.fulfillment === 'pickup' ? 'pickup' : 'delivery';
  let pay_mode = b.pay_mode === 'go' ? 'go' : 'cash';
  if (!hasPrice) pay_mode = 'cash';   // لا يمكن الدفع برصيد Go بلا سعر محدّد (السعر عند التحدث)
  const amount = hasPrice ? Math.max(0, Math.floor(num(p.price, 0))) : 0;
  const delivery_fee = fulfillment === 'delivery' ? Math.max(0, Math.floor(num(S.promo_delivery_fee, 100))) : 0;
  const routing = free ? 'free' : 'paid';
  const fullfillAr = fulfillment === 'pickup' ? '🏪 استلام مباشر' : '🛵 توصيل لباب الدار';
  const payAr = pay_mode === 'go' ? '💳 الدفع المضمون عبر رصيد Go' : '💵 طلب عادي (دفع نقدي عند الاستلام)';
  const holdMin = Math.max(5, Math.min(1440, Math.floor(num(S.promo_hold_minutes, 30)) || 30));

  // 💳 الدفع برصيد Go: خصم فوري (سعر السلعة + التوصيل) من محفظة الزبون
  let go_paid = 0, hold_until = null, hold_state = 'none';
  if (pay_mode === 'go') {
    const totalGo = amount + delivery_fee;
    const acc = await customerAccess(env, phone, S, true);
    if (acc.available_dzd < totalGo) throw bad(`💳 رصيد Go غير كافٍ — المطلوب ${money(totalGo)} (السلعة ${money(amount)}${delivery_fee ? ' + توصيل ' + money(delivery_fee) : ''}) والمتاح ${money(acc.available_dzd)}. اشحن رصيدك أو اختر «طلب عادي».`, 402);
    const ok = await goWalletDebit(env, phone, totalGo, `💳 مشترى منشور سوق ${p.ref} — ${fulfillment === 'pickup' ? 'استلام' : 'توصيل'} (${p.title})`);
    if (!ok) throw bad('تعذّر خصم رصيد Go — حدّث الصفحة وحاول مجدداً', 402);
    go_paid = totalGo; hold_state = 'confirmed';   // ✅ السلعة محجوزة ومدفوعة نهائياً ولا تُلغى
  } else {
    hold_until = now() + holdMin * 60; hold_state = 'active';   // ⏱ مهلة الحجز العادي (عدّاد تنازلي للزبون)
  }

  let r;
  try {
    r = await env.DB.prepare(
      `INSERT INTO market_orders(post_id,customer_name,phone,address,note,fulfillment,amount_dzd,pay_mode,delivery_fee_dzd,go_paid_dzd,hold_until,hold_state,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(pid, name, phone, address, note, fulfillment, amount, pay_mode, delivery_fee, go_paid, hold_until, hold_state, now()).run();
  } catch (e) {
    if (go_paid) await goWalletDebit(env, phone, -go_paid, `↩️ إرجاع: تعذّر إنشاء طلب سوق ${p.ref}`);  // إرجاع فوري عند الفشل
    throw e;
  }
  const orderId = r.meta.last_row_id;

  // 🛵 توصيل لباب المنزل ⇒ طلبية توصيل تلقائية · 🏦 استلام مباشر ⇒ عهدة مقر Theniet Go (ماتن)
  let delivery_code = null, custody = 0;
  if (pay_mode === 'go') {
    if (fulfillment === 'delivery') {
      const o = await autoDeliveryOrder(env, S, req, {
        name, phone, dropLabel: address || 'ثنية الحد', itemsTotal: amount, fee: delivery_fee,
        shopName: p.seller_name, itemTitle: p.title, note: `منشور سوق ${p.ref}`
      });
      delivery_code = o.code;
      await env.DB.prepare('UPDATE market_orders SET delivery_ordered=1, delivery_order_code=? WHERE id=?').bind(delivery_code, orderId).run();
    } else {
      custody = amount;
      await custodyRecord(env, {
        kind: 'market', order_id: orderId, shop_name: p.seller_name, seller_phone: p.seller_phone,
        item_title: p.title, customer_name: name, customer_phone: phone, amount,
        note: `منشور سوق ${p.ref} — استلام مباشر مع الدفع برصيد Go`
      });
      await env.DB.prepare('UPDATE market_orders SET custody_dzd=? WHERE id=?').bind(custody, orderId).run();
    }
  }

  // 💬 إشعارات تيليغرام
  let payLine;
  if (pay_mode === 'go') {
    payLine = `💳 الدفع: <b>رصيد Go مدفوع مسبقاً</b> — ${money(go_paid)}` +
      (delivery_fee ? ` (سلعة ${money(amount)} + توصيل ${money(delivery_fee)})` : '') +
      (delivery_code ? `\n🛵 طلبية توصيل تلقائية: <b>${esc(delivery_code)}</b> (مدفوعة — لا تحصيل نقدي)` : `\n🏦 المبلغ في عهدة مقر Theniet Go (ماتن) — ${money(custody)}`);
  } else {
    payLine = `💵 الدفع: طلب عادي (نقداً عند الاستلام) — مهلة الحجز <b>${holdMin} دقيقة</b>` +
      (hasPrice ? '' : ' (السعر عند التحدث)') + `\n⏳ يُلغى الحجز تلقائياً إن لم يحضر المشتري قبل انتهاء المهلة.`;
  }
  await botSend(env, 'admin',
    `🛒 <b>طلب شراء جديد على منشور السوق ${esc(p.ref)}</b> ${free ? '🎁 (الوضع المجاني)' : '💳 (الوضع المدفوع)'}\n` +
    `🏷 ${esc(p.title)}\n${hasPrice ? '💰 ' + money(amount) : '💰 السعر عند التحدث'}\n📦 ${fullfillAr}\n${payAr}\n${payLine}\n` +
    `👤 المشتري: ${esc(name)} — ${intl(phone)}${address ? '\n📍 ' + esc(address) : ''}${note ? '\n💬 ' + esc(note) : ''}\n` +
    (free ? '🎁 الوضع المجاني: كُشفت بيانات البائع للزبون للتوجه إليه مباشرة.' : '📩 راجع لوحة الإدارة لتنسيق البيع وضمان عمولة المنصة — رقم المشتري محفوظ عند الإدارة ولا يُكشف للبائع.'));
  if (pay_mode === 'go' && fulfillment === 'pickup') {
    // 💰 إشعار بارز لصاحب/بائع المنشور: المبلغ في عهدة مقر Theniet Go (ماتن) + نسخة رقابية للإدارة
    const sellerTag = p.seller_phone ? `\n👤 البائع: ${esc(p.seller_name || '')} — ${intl(p.seller_phone)}` : '';
    await botSend(env, 'admin',
      `🏦 <b>عهدة مقر Theniet Go (ماتن) — منشور سوق ${esc(p.ref)}</b>\n${custodyNoticeText(p.title, custody)}${sellerTag}`);
    if (p.seller_phone) {
      const msg = `مرحباً ${p.seller_name || ''} 👋\n💰 تم دفع سعر «${p.title}» عبر رصيد Go (${money(custody)}).\n🏦 تفضّل باستلام مبلغك نقداً من محل/مقر Theniet Go (ماتن).\n📌 السلعة محجوزة باسم المشتري نهائياً.`;
      await botSend(env, 'partners', `${custodyNoticeText(p.title, custody)}\n📞 البائع: ${esc(p.seller_name || '')} — ${intl(p.seller_phone)}`).catch(() => {});
    }
  }
  // 🎁 الوضع المجاني: نُعيد بيانات البائع (الاسم + الرقم + الموقع) لتُعرض للزبون في بطاقة التأكيد مباشرة
  const seller_out = free ? {
    name: p.seller_name || null, phone: p.seller_phone || null, street: p.place_street || null,
    lat: (p.place_lat != null ? p.place_lat : null), lng: (p.place_lng != null ? p.place_lng : null)
  } : null;
  // 🛡️ التوثيق الذكي للهواتف المستعملة (بدون باطة): إشعار أمان للشاري بأزرار تحميل مستند التوثيق PDF
  let proof_out = null;
  try {
    if (p.category === 'phones' && Number(p.has_box) === 0 && p.id_proof_image) {
      const secret = env.DRIVER_PIN_SALT || env.ADMIN_PASSWORD || 'mkt-proof';
      const tok = await hmac(secret, 'mktproof:' + p.id + '|' + phone);
      const purl = `/api/market/proof?id=${p.id}&p=${encodeURIComponent(phone)}&t=${tok}`;
      if (p.proof_type === 'idcard' && p.seller_selfie_image) {
        await pushCustomer(env, phone, 'market_proof_id', '🛡️ إشعار أمان (1/2) — توثيق الهاتف المستعمل',
          `تمّ الاتفاق على شراء «${p.title}». 📄 حمّل PDF 1: بطاقة التعريف الوطنية. 🛡️ عند استلام الهاتف، قارن صورتي PDF (بطاقة التعريف والصورة الشخصية) مع وجه البائع وتأكّد من مطابقتهما لحماية حقك.`, purl + '&k=id', p.ref);
        await pushCustomer(env, phone, 'market_proof_selfie', '🛡️ إشعار أمان (2/2) — توثيق الهاتف المستعمل',
          `📄 حمّل PDF 2: الصورة الشخصية للبائع (Selfie). 🛡️ قارنها مع وجه البائع عند الاستلام وتأكّد من مطابقتها لحماية حقك.`, purl + '&k=selfie', p.ref);
        proof_out = 'idcard';
      } else {
        await pushCustomer(env, phone, 'market_proof_inv', '🧾 توثيق أمان — توثيق الهاتف المستعمل',
          `تمّ الاتفاق على شراء «${p.title}». حمّل ملف PDF واحد يحوي صورة فاتورة الشراء وتفاصيل الهاتف.`, purl + '&k=invoice', p.ref);
        proof_out = 'invoice';
      }
    }
  } catch (e) { proof_out = null; }
  return json({
    ok: true, ref: p.ref, order_id: orderId, fulfillment, pay_mode, routing, amount, delivery_fee,
    go_paid, custody_dzd: custody, hold_until, hold_minutes: holdMin, delivery_order_code: delivery_code,
    free: free ? 1 : 0, seller: seller_out, item_title: p.title, proof: proof_out
  }, 201);
}

// تقديم صور منشورات السوق: المنشورات المعتمدة عامة · غير المعتمدة للمدير فقط
async function marketPhoto(req, env, url) {
  if (!(await limit(env, 'mph:' + ipOf(req), 300, 300))) throw bad('محاولات كثيرة', 429);
  const fid = String(url.searchParams.get('fid') || '');
  if (!fid || fid.length > 400) throw bad('لا توجد صورة', 404);
  const p = await env.DB.prepare('SELECT status, active FROM market_posts WHERE images LIKE ? LIMIT 1').bind('%' + fid + '%').first();
  if (!p) throw bad('لا توجد صورة', 404);
  if (!(p.status === 'approved' && p.active === 1)) {
    const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('t') || '';
    if (!safeEq(t, await adminToken(env))) throw bad('غير مصرح', 403);
  }
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذر جلب الصورة', 502);
  return new Response(r.body, { headers: { 'content-type': /\.png$/i.test(f.file_path) ? 'image/png' : 'image/jpeg', 'cache-control': 'public, max-age=3600', ...CORS } });
}

// 🛡️ مستند توثيق الهاتف المستعمل (فاتورة الشراء · بطاقة التعريف · الصورة الشخصية) — للشاري وحده برمز سرّي
//    يُقدَّم صفحة جاهزة للطباعة/الحفظ كملف PDF (بلا مكتبات خارجية) — الحماية برمز HMAC مشتق من المنشور+هاتف الشاري
async function marketProof(req, env, url) {
  if (!(await limit(env, 'mkpr:' + ipOf(req), 80, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const id = Number(url.searchParams.get('id'));
  const phone = normPhone(url.searchParams.get('p'));
  const t = String(url.searchParams.get('t') || '');
  if (!id || !phone) throw bad('رابط غير صالح', 400);
  const secret = env.DRIVER_PIN_SALT || env.ADMIN_PASSWORD || 'mkt-proof';
  const tok = await hmac(secret, 'mktproof:' + id + '|' + phone);
  if (!safeEq(t, tok)) throw bad('غير مصرّح بعرض هذا المستند', 403);
  const ord = await env.DB.prepare('SELECT 1 AS x FROM market_orders WHERE post_id=? AND phone=? LIMIT 1').bind(id, phone).first();
  if (!ord) throw bad('لا يوجد طلب شراء مطابق لهذا المستند', 403);
  const f = await flags(env);
  if (!f.phoneProofCols) throw bad('منظومة التوثيق الذكي غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const p = await env.DB.prepare(
    'SELECT id,ref,title,category,has_box,proof_type,id_proof_image,seller_selfie_image,price,price_on_talk,created_at FROM market_posts WHERE id=?').bind(id).first();
  if (!p || p.category !== 'phones' || !p.id_proof_image) throw bad('لا يوجد مستند توثيق لهذا المنشور', 404);
  let k = String(url.searchParams.get('k') || '');
  if (!['invoice', 'id', 'selfie'].includes(k)) k = (p.proof_type === 'idcard') ? 'id' : 'invoice';
  if (k === 'selfie' && !p.seller_selfie_image) throw bad('لا توجد صورة شخصية لهذا المنشور', 404);
  const fid = (k === 'selfie') ? p.seller_selfie_image : p.id_proof_image;
  const gf = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${gf.file_path}`);
  if (!r.ok) throw bad('تعذّر جلب صورة المستند', 502);
  const bytes = new Uint8Array(await r.arrayBuffer());
  const mime = /\.png$/i.test(gf.file_path || '') ? 'image/png' : 'image/jpeg';
  const b64 = b64FromBytes(bytes);
  const titles = { invoice: '🧾 فاتورة / ورقة شراء الهاتف', id: '🪪 بطاقة التعريف الوطنية للبائع', selfie: '🤳 الصورة الشخصية للبائع (Selfie)' };
  const condAr = Number(p.has_box) === 0 ? '📭 بدون باطة' : '📦 مع الباطة الأصلية';
  const priceAr = p.price_on_talk ? '💬 السعر عند التحدث' : money(num(p.price, 0));
  const warn = (k === 'id' || k === 'selfie')
    ? `<div class="warn">🛡️ عند استلام الهاتف، قارن صورتي PDF (بطاقة التعريف والصورة الشخصية) مع وجه البائع وتأكّد من مطابقتهما لحماية حقك.</div>`
    : `<div class="warn">🛡️ هذا المستند مرجعي لتوثيق سعر ومواصفات الهاتف. تحقّق من مطابقة الجهاز عند الاستلام.</div>`;
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${titles[k]} — ${esc(p.ref)}</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;background:#f2f4f7;font-family:'Segoe UI',Tahoma,Arial,sans-serif;color:#111}
  .doc{max-width:760px;margin:18px auto;background:#fff;border:1px solid #d7dde6;border-radius:14px;padding:22px}
  .hd{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #d4af37;padding-bottom:10px;margin-bottom:14px}
  .br{font-weight:900;font-size:20px;color:#8a6d1c}
  .sb{font-size:12px;color:#667}
  h1{font-size:19px;margin:6px 0 12px;color:#1a1408}
  .meta{display:grid;grid-template-columns:1fr 1fr;gap:6px 14px;font-size:13.5px;background:#faf7ee;border:1px solid #eadfc4;border-radius:10px;padding:12px;margin-bottom:14px}
  .meta b{color:#8a6d1c}
  .imgbox{border:1px solid #d7dde6;border-radius:12px;overflow:hidden;background:#000}
  .imgbox img{display:block;width:100%;height:auto;max-height:78vh;object-fit:contain;margin:0 auto}
  .warn{margin-top:14px;background:#fff6e5;border:1px solid #e8cf9a;border-radius:10px;padding:10px 12px;font-size:13px;line-height:1.9;color:#5c4708}
  .sign{margin-top:16px;text-align:center;font-size:12.5px;color:#556;font-weight:800}
  .pr{margin-top:14px;width:100%;border:0;border-radius:12px;padding:13px;background:linear-gradient(135deg,#d4af37,#b8912a);color:#161206;font:inherit;font-weight:900;font-size:15px;cursor:pointer}
  @media print{body{background:#fff}.doc{border:0;margin:0;max-width:none;border-radius:0}.pr{display:none}}
</style></head><body>
<div class="doc">
  <div class="hd"><div class="br">👑 Theniet Go</div><div class="sb">ثنية الحد — منصة الخدمات الإلكترونية</div></div>
  <h1>${titles[k]}</h1>
  <div class="meta">
    <div><b>رقم المنشور:</b> ${esc(p.ref)}</div>
    <div><b>الغرض:</b> ${esc(p.title || '')}</div>
    <div><b>الحالة:</b> ${condAr}</div>
    <div><b>السعر:</b> ${esc(priceAr)}</div>
    <div><b>تاريخ التوثيق:</b> ${new Date(num(p.created_at, 0) * 1000).toLocaleDateString('fr-DZ')}</div>
    <div><b>نوع المستند:</b> ${k === 'invoice' ? 'فاتورة شراء' : k === 'id' ? 'بطاقة التعريف' : 'صورة شخصية'}</div>
  </div>
  <div class="imgbox"><img src="data:${mime};base64,${b64}" alt="مستند التوثيق"></div>
  ${warn}
  <div class="sign">توقيع: matene hamza · Theniet Go 👑</div>
  <button class="pr" type="button" onclick="window.print()">📄 حفظ / تحميل كملف PDF</button>
</div>
<script>window.addEventListener('load',function(){setTimeout(function(){try{window.print()}catch(e){}},450)})<\/script>
</body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...CORS } });
}

// ---------- 👑 محلات VIP وعروض التخفيضات (PROMO) — واجهة VIP الرئيسية ----------
const SHOP_CODE = /^SHP-[0-9A-F]{4}$/;
const promoRef = id => 'PRM-' + (1000 + id);

// ❄️ هل حساب المحل (SHP-XXXX) مجمّد؟ — يمنع صاحبه من الدخول والنشر برسالة واضحة
async function frozenShopMsg(env, code) {
  const r = await env.DB.prepare('SELECT frozen, frozen_reason FROM go_partners WHERE ref=?').bind(code).first();
  return (r && r.frozen) ? ('❄️ حسابك مجمّد من إدارة Theniet Go' + (r.frozen_reason ? ' — ' + r.frozen_reason : '') + '. تواصل مع إدارة المنصة لإعادة تفعيله.') : null;
}

// عرض عام لعرض VIP — يُظهر اسم المحل المتعاقد فقط (بلا أي بيانات خاصة)
//   freeMode = true (الوضع المجاني): يُكشف رقم هاتف المحل للزبون ليتواصل معه مباشرة · false: يبقى محمياً لدى الإدارة
function publicPromoView(p, freeMode, following) {
  const isFollowers = (p.audience === 'followers');
  const locked = isFollowers && !following;   // 🔒 عرض حصري لمتابعي المحل — لغير المتابعين يظهر مقفلاً
  const v = {
    id: p.id, ref: p.ref, shop_id: p.shop_id,
    shop_code: p.shop_code || null, shop_logo: p.shop_logo || null,
    shop_name: p.shop_name || 'محل شريك', shop_area: p.shop_area || null,
    shop_street: p.shop_street || null, shop_lat: (p.shop_lat != null ? p.shop_lat : null), shop_lng: (p.shop_lng != null ? p.shop_lng : null),
    shop_vip: p.shop_is_vip != null ? (p.shop_is_vip ? 1 : 0) : (p.shop_vip ? 1 : 0),
    title: p.title, details: p.details,
    old_price: p.old_price, promo_price: p.promo_price, discount_pct: p.discount_pct,
    golden_cup: p.golden_cup ? 1 : 0,
    sold: p.sold ? 1 : 0,
    audience: isFollowers ? 'followers' : 'public',
    locked: locked ? 1 : 0,
    images: JSON_ARR(p.images), status: p.status, active: p.active, created_at: p.created_at
  };
  if (locked) { v.promo_price = null; v.old_price = null; v.discount_pct = 0; }
  // 📞 كشف رقم المحل + اسم صاحبه في «الوضع المجاني» فقط لتوجيه الزبون مباشرة للمحل
  if (freeMode) {
    if (p.shop_phone) v.shop_phone = p.shop_phone;
    if (p.shop_owner) v.shop_owner = p.shop_owner;
  }
  return v;
}

// عروض VIP المعتمدة فقط لمحلات اشتراكها VIP مفعّل — أحدثها أولاً (للواجهة الرئيسية)
async function promosPublic(req, env, url) {
  const lim = Math.min(60, Math.max(1, Math.floor(num(url.searchParams.get('limit'), 30))));
  const rows = (await env.DB.prepare(
    `SELECT p.*, s.name AS shop_name, s.area AS shop_area, s.street AS shop_street,
            s.shop_lat AS shop_lat, s.shop_lng AS shop_lng, s.is_vip AS shop_is_vip,
            s.phone AS shop_phone, s.owner_name AS shop_owner,
            s.ref AS shop_code, s.logo_file_id AS shop_logo
     FROM shop_promos p JOIN go_partners s ON s.id = p.shop_id
     WHERE p.active=1 AND p.status='approved' AND s.is_vip=1 AND s.active=1
     ORDER BY p.golden_cup DESC, p.id DESC LIMIT ?`).bind(lim).all()).results || [];
  const S = await getSettings(env);
  const freeMode = freeFor(S, 'partner') ? 1 : 0;
  const fset = await followedSet(env, url.searchParams.get('phone'));
  return json({ promos: rows.map(r => publicPromoView(r, freeMode, fset.has(r.shop_code))), free_mode: freeMode });
}

// 🏪 رواق المحلات: كل العروض الخاصة المعتمدة (VIP أو مجانية في الوضع المجاني) — الكأس الذهبية أولاً
//    هذه هي البيانات التي تغذّي قسم «🔥 العروض الخاصة والتخفيضات» في صفحة /shops.html
async function shopsPromosPublic(req, env, url) {
  const lim = Math.min(120, Math.max(1, Math.floor(num(url.searchParams.get('limit'), 60))));
  const rows = (await env.DB.prepare(
    `SELECT p.*, s.name AS shop_name, s.area AS shop_area, s.street AS shop_street,
            s.shop_lat AS shop_lat, s.shop_lng AS shop_lng, s.is_vip AS shop_is_vip,
            s.phone AS shop_phone, s.owner_name AS shop_owner,
            s.ref AS shop_code, s.logo_file_id AS shop_logo
     FROM shop_promos p JOIN go_partners s ON s.id = p.shop_id
     WHERE p.active=1 AND p.status='approved' AND s.active=1
     ORDER BY p.golden_cup DESC, p.id DESC LIMIT ?`).bind(lim).all()).results || [];
  const S = await getSettings(env);
  const freeMode = freeFor(S, 'partner') ? 1 : 0;
  const fset = await followedSet(env, url.searchParams.get('phone'));
  return json({ promos: rows.map(r => publicPromoView(r, freeMode, fset.has(r.shop_code))), free_mode: freeMode });
}

// بوابة صاحب المحل: دخول بكود SHP-XXXX — يعرض حالة VIP وعروضه
async function shopPartner(req, env) {
  if (!(await limit(env, 'shp:' + ipOf(req), 20, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!SHOP_CODE.test(code)) throw bad('اكتب كود الدخول بالشكل SHP-XXXX');
  const s = await env.DB.prepare('SELECT id,ref,name,area,discount_pct,is_vip,active,frozen,frozen_reason,specialization,street,shop_lat,shop_lng,owner_name,phone,profile_set,weekly_due_dzd,last_collected_at,hold_minutes FROM go_partners WHERE ref=? AND active=1').bind(code).first();
  if (!s) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  if (s.frozen) throw new HttpError(403, '❄️ حسابك مجمّد من إدارة Theniet Go' + (s.frozen_reason ? ' — ' + s.frozen_reason : '') + '. تواصل مع إدارة المنصة لإعادة تفعيله.');
  const promos = (await env.DB.prepare(
    'SELECT id,ref,shop_id,title,details,old_price,promo_price,discount_pct,images,status,active,golden_cup,sold,created_at FROM shop_promos WHERE shop_id=? ORDER BY id DESC LIMIT 50'
  ).bind(s.id).all()).results || [];
  const S = await getSettings(env);
  const freePromo = freeFor(S, 'partner'); // 🎁 الوضع المجاني: نشر العروض متاح مجاناً لكل المحلات بلا اشتراك VIP
  return json({
    shop: {
      ref: s.ref, name: s.name, area: s.area, discount_pct: s.discount_pct,
      street: s.street, lat: s.shop_lat, lng: s.shop_lng,
      owner_name: s.owner_name || null, phone: s.phone || null,
      specialization: s.specialization ? (SHOP_SPECIALIZATIONS[s.specialization] || s.specialization) : null,
      location_set: !!(s.street && s.shop_lat != null && s.shop_lng != null),
      profile_set: s.profile_set ? 1 : 0,
      weekly_due_dzd: s.weekly_due_dzd || 0, last_collected_at: s.last_collected_at,
      hold_minutes: Math.max(5, Math.min(1440, Math.floor(num(s.hold_minutes, num(S.promo_hold_minutes, 30))) || 30))
    },
    is_vip: s.is_vip ? 1 : 0,
    free_mode: num(S.free_mode) ? 1 : 0,
    free_promo: freePromo ? 1 : 0,
    promo_fee: freePromo ? 0 : Math.max(0, Math.floor(num(S.promo_fee, 0))),
    hold_minutes_default: Math.max(5, Math.min(1440, Math.floor(num(S.promo_hold_minutes, 30)) || 30)),
    promo_delivery_fee: Math.max(0, Math.floor(num(S.promo_delivery_fee, 100))),
    subs: subsPayload(S),
    promos: promos.map(x => publicPromoView(x))
  });
}

// 🏪 أنواع طلبيات المحل (🍕 بيتزا/وجبات · 👕 ملابس وأحذية · 📦 بضاعة أخرى)
const SHOP_ITEM_TYPES = { food: '🍕 بيتزا / وجبات', clothes: '👕 ملابس وأحذية', goods: '📦 بضاعة أخرى' };

// 🏪 حساب التاجر: تثبيت ملف صاحب المحل مرة واحدة فقط (اسم المحل + الاسم واللقب + الهاتف + الشارع + موقع GPS)
async function shopProfileSave(req, env) {
  if (!(await limit(env, 'shpp:' + ipOf(req), 20, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!SHOP_CODE.test(code)) throw bad('كود المحل غير صالح');
  const s = await env.DB.prepare('SELECT id,ref,name FROM go_partners WHERE ref=? AND active=1').bind(code).first();
  if (!s) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  { const fz = await frozenShopMsg(env, code); if (fz) throw bad(fz, 403); }
  const shopName = String(b.name || '').trim().slice(0, 80);
  if (shopName.length < 2) throw bad('اكتب اسم المحل');
  const ownerName = String(b.owner_name || '').trim().slice(0, 80);
  if (ownerName.length < 3) throw bad('اكتب الاسم واللقب');
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم الهاتف غير صالح');
  const street = String(b.street || '').trim().slice(0, 160);
  if (street.length < 3) throw bad('اكتب اسم الشارع والحي في ثنية الحد');
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) throw bad('لم يُلتقط موقع المحل — اضغط زرّ 📍 من داخل المحل');
  await env.DB.prepare('UPDATE go_partners SET name=?, owner_name=?, phone=?, street=?, shop_lat=?, shop_lng=?, profile_set=1 WHERE id=?')
    .bind(shopName, ownerName, phone, street, lat, lng, s.id).run();
  await botSend(env, 'admin',
    `🏪 <b>ملف صاحب محل مكتمل — تثبيت مرة واحدة</b>\n🏪 ${esc(shopName)} (${esc(s.ref)})\n👤 ${esc(ownerName)} — ${intl(phone)}\n🛣 ${esc(street)}\n🗺 https://maps.google.com/?q=${lat},${lng}`);
  return json({ ok: true, name: shopName, owner_name: ownerName, phone, street, shop_lat: lat, shop_lng: lng, profile_set: 1 });
}

// ⏱ صاحب المحل يحدّد مهلة الحجز العادي (نقداً) — العدّاد التنازلي للزبون يُلغى تلقائياً بعدها إن لم يحضر
async function shopHoldSave(req, env) {
  if (!(await limit(env, 'shph:' + ipOf(req), 20, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!SHOP_CODE.test(code)) throw bad('كود المحل غير صالح');
  const s = await env.DB.prepare('SELECT id,ref,name FROM go_partners WHERE ref=? AND active=1').bind(code).first();
  if (!s) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  { const fz = await frozenShopMsg(env, code); if (fz) throw bad(fz, 403); }
  const mins = Math.max(5, Math.min(1440, Math.floor(num(b.hold_minutes, 30)) || 30));
  await env.DB.prepare('UPDATE go_partners SET hold_minutes=? WHERE id=?').bind(mins, s.id).run();
  return json({ ok: true, hold_minutes: mins });
}

// 💰 إشعار عهدة مقر Theniet Go (ماتن) لصاحب المحل — المبالغ المدفوعة مسبقاً برصيد Go والمستحقة نقداً
async function shopCustody(req, env) {
  if (!(await limit(env, 'shpc:' + ipOf(req), 20, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!SHOP_CODE.test(code)) throw bad('كود المحل غير صالح');
  const s = await env.DB.prepare('SELECT id,ref,name,phone FROM go_partners WHERE ref=? AND active=1').bind(code).first();
  if (!s) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  const rows = (await env.DB.prepare(
    `SELECT id,kind,order_id,item_title,customer_name,amount_dzd,status,note,created_at
       FROM go_custody WHERE status='pending' AND (shop_id=? OR (seller_phone IS NOT NULL AND seller_phone=?))
       ORDER BY id DESC LIMIT 50`).bind(s.id, s.phone || '').all()).results || [];
  const pending_total = rows.reduce((a, r) => a + (Math.floor(num(r.amount_dzd, 0)) || 0), 0);
  return json({ ok: true, custodies: rows, pending_total });
}

// 🛵 صاحب المحل يطلب سائق توصيل — تُسجّل الطلبية في orders مربوطة بموقع المحل (pickup_lat/pickup_lng/shop_name)
async function shopOrderRequest(req, env) {
  if (!(await limit(env, 'shpo:' + ipOf(req), 12, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!SHOP_CODE.test(code)) throw bad('كود المحل غير صالح');
  const s = await env.DB.prepare('SELECT id,ref,name,street,shop_lat,shop_lng,profile_set FROM go_partners WHERE ref=? AND active=1').bind(code).first();
  if (!s) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  { const fz = await frozenShopMsg(env, code); if (fz) throw bad(fz, 403); }
  if (!s.profile_set || s.shop_lat == null || s.shop_lng == null) throw bad('أكمل ملف محلك وثبّت موقع المحل أولاً', 409);
  const item = SHOP_ITEM_TYPES[b.item_type] ? b.item_type : 'goods';
  const phone = normPhone(b.customer_phone);
  if (!phone) throw bad('رقم هاتف الزبون غير صالح');
  await blockGuard(env, phone); // 🚫 فحص الحظر الشامل قبل قبول الطلب
  const dropText = String(b.drop_text || '').trim().slice(0, 160);
  if (dropText.length < 3) throw bad('اكتب الحي / مكان التوصيل');
  const amount = Math.max(0, Math.floor(num(b.amount, 0)));
  if (amount > 1e7) throw bad('المبلغ غير صالح');
  const customerName = String(b.customer_name || '').trim().slice(0, 60) || 'زبون المحل';

  const S = await getSettings(env);
  const hoods = await loadHoods(env);
  const hood = hoods.find(h => h.name && (h.name === dropText || dropText.includes(h.name) || h.name.includes(dropText)));
  const dropLat = hood ? hood.lat : null, dropLng = hood ? hood.lng : null, dropLabel = hood ? hood.name : dropText;
  const fee_base = hood ? Math.max(0, Math.floor(num(hood.fee, 0))) : r10(num(S.base_fee, 0));
  const o0 = { service: 'delivery', items_total: amount, fee_base, fee_override: null };
  const t = totals(o0, S);
  const ts = now();
  const note = `🛵 طلبية من ${s.name}\n📦 النوع: ${SHOP_ITEM_TYPES[item]}\n📍 التوصيل: ${dropText}\n💰 المبلغ المطلوب تحصيله من الزبون: ${money(amount)}`;

  const ins = await env.DB.prepare(
    `INSERT INTO orders(code,track_token,service,customer_phone,customer_name,seats,
       pickup_lat,pickup_lng,pickup_label,drop_lat,drop_lng,drop_label,
       note,items_total,fee_base,free_delivery,shop_name,item_type,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind('TMP-' + randHex(6), randHex(12), 'delivery', phone, customerName, 1,
      s.shop_lat, s.shop_lng, (s.name || '') + (s.street ? ' — ' + s.street : ''),
      dropLat, dropLng, dropLabel,
      note, amount, fee_base, t.free_delivery, s.name, item, ts, ts).run();
  const id = ins.meta.last_row_id;
  const orderCode = 'TH-' + (100 + id);
  await env.DB.prepare('UPDATE orders SET code=? WHERE id=?').bind(orderCode, id).run();

  // 🆓/💳 توجيه الطلبية حسب الوضع:
  //   مجاني ⇒ مباشر لصاحب المحل (بلا أسبقية المدير) + تسجيل كامل للإدارة والمشرفين.
  //   مدفوع ⇒ أسبقية المدير العام (الدقيقة) ثم المشرفين كالمعتاد.
  const isFree = freeFor(S, 'partner');
  const routing = isFree ? 'free' : 'paid';
  const prioSecs = Math.max(30, Math.min(600, Math.floor(num(S.admin_priority_secs, 60)) || 60));
  if (isFree) {
    await env.DB.prepare('UPDATE orders SET routing_mode=?, shop_id=?, shop_owner_notified=1 WHERE id=?').bind(routing, s.id, id).run();
  } else {
    await env.DB.prepare('UPDATE orders SET routing_mode=?, shop_id=?, admin_priority_until=? WHERE id=?').bind(routing, s.id, ts + prioSecs, id).run();
  }

  await env.DB.prepare(
    `INSERT INTO customers(phone,name,neighborhood_id,last_lat,last_lng,orders_count,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?)
     ON CONFLICT(phone) DO UPDATE SET name=excluded.name, neighborhood_id=excluded.neighborhood_id,
       last_lat=excluded.last_lat, last_lng=excluded.last_lng, orders_count=orders_count+1, updated_at=excluded.updated_at`)
    .bind(phone, customerName, hood ? hood.id : null, dropLat, dropLng, ts, ts).run();
  await ev(env, id, 'partner', 'shop_order', `shop=${s.ref}`);

  let o = await getOrder(env, orderCode);
  const base = siteBase(env, S, req);
  let tgOk = false;
  if (await tgConfigured(env)) {
    try {
      const r = await sendOrderToTelegram(env, o, S, base, null);
      await env.DB.prepare('UPDATE orders SET tg_message_id=?, tg_ok=1 WHERE id=?').bind(r.message_id, id).run();
      tgOk = true;
      const drvTxt = driversText(`🛵 <b>طلبية محل جاهزة ${esc(orderCode)}</b> — ${SHOP_ITEM_TYPES[item]}\n🏪 ${esc(s.name)}\n📍 ${esc(dropLabel)}\n💰 التحصيل: ${money(amount)}\n📞 الزبون: ${maskDz(phone)}\n🔗 ${trackUrl(base, o)}`);
      if (isFree) {
        // 🆓 الوضع المجاني: مباشرة لصاحب المحل + نسخة كاملة للمدير العام والمشرفين + بثّ للسائقين
        await botSend(env, 'partners',
          `🛵 <b>طلبية محل جديدة مباشرة — ${esc(orderCode)}</b> ${SHOP_ITEM_TYPES[item]}\n🏪 ${esc(s.name)}${s.street ? ' — ' + esc(s.street) : ''}\n` +
          `👤 الزبون: ${esc(customerName)} — ${intl(phone)}\n📍 ${esc(dropLabel)}\n💰 قيمة المعاملة: ${money(amount)}\n🚀 باشرها فوراً (الوضع المجاني).`);
        await botSend(env, 'admin',
          `🛵 <b>طلبية محل ${esc(orderCode)} 🎁 (الوضع المجاني — مباشرة لصاحب المحل)</b>\n🏪 ${esc(s.name)} (${esc(s.ref)})\n` +
          `👤 ${esc(customerName)} — ${intl(phone)}\n📍 ${esc(dropLabel)}\n💰 قيمة المعاملة: ${money(amount)}\n🔗 ${trackUrl(base, o)}`);
        await botSend(env, 'staff', `🛵 طلبية محل مباشرة (🎁 مجاني) ${esc(orderCode)} — ${esc(s.name)} — ${money(amount)}`);
        await botSend(env, 'drivers', drvTxt);
      } else {
        // 💳 الوضع المدفوع: المدير أولاً (أولوية الدقيقة) ثم المشرفين ثم السائقين
        await botSend(env, 'admin',
          `🛡️ <b>طلبية محل جديدة ${esc(orderCode)}</b> — ${SHOP_ITEM_TYPES[item]}\n` +
          `🏪 ${esc(s.name)}${s.street ? ' — ' + esc(s.street) : ''}\n` +
          `⏱ <b>أسبقيتك ${mmss(prioSecs)}</b> — الطلب لك وحدك الآن قبل تحويله تلقائياً للعامل المناوب.\n` +
          `👤 الزبون: ${esc(customerName)} — ${intl(phone)}\n📍 ${esc(dropLabel)}\n💰 المطلوب تحصيله: ${money(amount)}\n🔗 ${trackUrl(base, o)}`,
          { reply_markup: { inline_keyboard: [[{ text: '🛡️ موافق — أخدم هذا الطلب بنفسي (المدير)', callback_data: `m:${orderCode}` }]] } });
        await botSend(env, 'staff', `🛵 طلبية محل ${esc(orderCode)} — ${esc(s.name)} — ${money(amount)} — بانتظار المناوبة.`);
        await botSend(env, 'drivers', drvTxt);
      }
    } catch (e) {
      console.log('shopOrderRequest telegram failed', e.message);
      await ev(env, id, 'system', 'telegram_failed', e.message.slice(0, 200));
    }
  }
  return json({ ok: true, code: orderCode, k: o.track_token, track_url: trackUrl(base, o), total: t.total, fee: t.fee, routing }, 201);
}

// 🏪 صاحب المحل ينشر عرض تخفيض (Promo) — يظهر تلقائياً في قسم «🔥 العروض الخاصة»
//   الوضع المدفوع: شرط اشتراك VIP + رسوم البروموسيو المعتادة (تُحفظ لإرجاعها عند إلغاء العرض).
//   الوضع المجاني: تُعطَّل الشروط والرسوم تماماً ويمرّ العرض مجاناً لصاحب المحل.
async function shopPromoSubmit(req, env) {
  if (!(await limit(env, 'shps:' + ipOf(req), 8, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b, files } = await parseBody(req);
  const code = String(b.code || '').trim().toUpperCase();
  if (!SHOP_CODE.test(code)) throw bad('كود المحل غير صالح');
  const s = await env.DB.prepare('SELECT id,ref,name,is_vip,active,phone FROM go_partners WHERE ref=? AND active=1').bind(code).first();
  if (!s) throw bad('كود المحل غير صالح — تواصل مع الإدارة', 404);
  { const fz = await frozenShopMsg(env, code); if (fz) throw bad(fz, 403); }
  const S = await getSettings(env);
  const freePromo = freeFor(S, 'partner'); // 🎁 الوضع المجاني: تتعطّل شروط ورسوم الاشتراك تلقائياً
  if (!s.is_vip && !freePromo) throw bad('نشر عروض PROMO في الوضع المدفوع متاح لمحلات VIP فقط — اطلب باقة VIP أو انتظر تفعيل الوضع المجاني.', 403);
  const title = String(b.title || '').trim().slice(0, 120);
  if (title.length < 3) throw bad('اكتب اسم المنتج / العرض');
  const old_price = Math.max(0, Math.floor(num(b.old_price, 0)));
  const promo_price = Math.max(0, Math.floor(num(b.promo_price, 0)));
  if (!old_price || !promo_price) throw bad('حدّد السعر الأصلي وسعر التخفيض');
  if (promo_price >= old_price) throw bad('سعر التخفيض يجب أن يكون أقل من السعر الأصلي');
  const discount_pct = Math.round((1 - promo_price / old_price) * 100);
  const imgs = [...cleanImgList(b.images), ...(await uploadMany(env, files.promo, 'promo.jpg'))].slice(0, 4);
  if (!imgs.length) throw bad('أضف صورة واحدة على الأقل للسلعة (حتى 4 صور)');
  const details = String(b.details || '').trim().slice(0, 600) || null;
  const audience = b.audience === 'followers' ? 'followers' : 'public';   // 🌍 عام · 🔒 تخفيض حصري لمتابعي المحل

  // 💵 رسوم البروموسيو المعتادة (الوضع المدفوع فقط) — تُحفظ لإرجاعها لرصيد Go عند إلغاء العرض
  let charged = 0, paidPhone = null;
  const promoFee = Math.max(0, Math.floor(num(S.promo_fee, 0)));
  if (!freePromo && promoFee > 0 && s.phone) {
    const a = await customerAccess(env, s.phone, S, true);
    if (a.available_dzd < promoFee) throw bad(`رسوم نشر عرض التخفيض ${money(promoFee)} — رصيد «رصيد Go» لمحلك غير كافٍ (${money(a.available_dzd)}). اشحن رصيدك.`, 402);
    const t = now();
    await env.DB.prepare('UPDATE customers SET balance_dzd = balance_dzd - ?, updated_at=? WHERE phone=?').bind(promoFee, t, s.phone).run();
    await env.DB.prepare('INSERT INTO customer_ledger(phone,amount_dzd,reason,created_at) VALUES(?,?,?,?)')
      .bind(s.phone, -promoFee, 'رسوم نشر عرض تخفيض (Promo) في رواق المحلات', t).run();
    await goMoneyReport(env, `🏪 <b>حركة رصيد Go — رسوم نشر عرض تخفيض لمحل</b>`,
      [`🏪 المحل: ${esc(s.name)} (${esc(s.ref)})`, `👤 ${intl(s.phone)}`,
       `💵 قيمة العملية: <b>${money(promoFee)}</b> (رسوم عرض Promo — قابل للإرجاع عند إلغاء العرض)`], { shopId: s.id });
    charged = promoFee; paidPhone = s.phone;
  }

  // يُنشر تلقائياً في قسم «🔥 العروض الخاصة» فوراً (status=approved) ويمكن للمدير إلغاؤه أو منحه الكأس
  const pf = await flags(env);
  const audCol = pf.promoAudience ? ',audience' : '';
  const audVal = pf.promoAudience ? ',?' : '';
  const audBind = pf.promoAudience ? [audience] : [];
  const r = await env.DB.prepare(
    `INSERT INTO shop_promos(ref,shop_id,title,details,old_price,promo_price,discount_pct,images,status,active,golden_cup,paid_dzd,paid_phone,created_at${audCol})
     VALUES(?,?,?,?,?,?,?,?,'approved',1,0,?,?,?${audVal})`
  ).bind('PTMP-' + randHex(4), s.id, title, details, old_price, promo_price, discount_pct, JSON.stringify(imgs), charged, paidPhone, now(), ...audBind).run();
  const id = r.meta.last_row_id, ref = promoRef(id);
  await env.DB.prepare('UPDATE shop_promos SET ref=? WHERE id=?').bind(ref, id).run();
  await botSend(env, 'admin',
    `🏪 <b>عرض تخفيض جديد — ${esc(ref)}</b>${freePromo ? ' 🎁 (الوضع المجاني — بلا رسوم)' : ''}\n🏪 ${esc(s.name)} (${esc(s.ref)})\n🏷 ${esc(title)}\n` +
    `💰 ${money(old_price)} → <b>${money(promo_price)}</b> (-${discount_pct}%)\n📸 ${imgs.length} صورة — نُشر تلقائياً في «🔥 العروض الخاصة». راجعه لمنح 🏆 الكأس أو ⚠️ إلغاء السعر الغالي.` +
    (charged ? `\n💵 رسوم محصّلة: ${money(charged)} (تُرجَع تلقائياً عند إلغاء العرض).` : '') +
    (audience === 'followers' ? '\n🔒 الجمهور: تخفيض حصري لمتابعي المحل فقط.' : '\n🌍 الجمهور: عام لكل الزوار.'));
  await botSend(env, 'partners',
    `🏪 <b>تم نشر عرضك — ${esc(ref)}</b>\n🏷 ${esc(title)}\n💰 ${money(old_price)} → <b>${money(promo_price)}</b> (-${discount_pct}%)\n✅ ظهر الآن في «🔥 العروض الخاصة والتخفيضات» برواق المحلات.`);
  // 🔔 إشعار فوري لمتابعي المحل بالتخفيض الجديد
  try {
    await notifyFollowers(env, { code: s.ref, name: s.name }, 'promo', `🔔 جديد من ${s.name}`,
      audience === 'followers' ? 'تم نشر 🔥 تخفيض حصري لمتابعيك — اضغط للمشاهدة!' : 'تم نشر 🔥 تخفيض جديد الآن — اضغط للمشاهدة!', id);
  } catch { }
  return json({ ok: true, ref, discount_pct, audience, free: freePromo ? 1 : 0, charged_dzd: charged }, 201);
}

// ---------- 🧠 نافذة الطلب الذكية (استلام/توصيل + رصيد Go/نقداً) ----------

// 💳 خصم مبلغ من محفظة «رصيد Go» للزبون (customers.balance_dzd = المحفظة المرتبطة برقم الهاتف، نظير بطاقات go_cards)
//    يقبل مبلغاً سالباً للإرجاع · يُرجِع false إذا كان الرصيد المتاح غير كافٍ
async function goWalletDebit(env, phone, amount, reason) {
  const amt = Math.floor(amount || 0);
  if (!amt) return true;
  const t = now();
  const r = await env.DB.prepare(
    'UPDATE customers SET balance_dzd = balance_dzd - ?, updated_at=? WHERE phone=? AND (balance_dzd - held_dzd) >= ?'
  ).bind(amt, t, phone, amt).run();
  if (!r.meta.changes) return false;
  await env.DB.prepare('INSERT INTO customer_ledger(phone,amount_dzd,reason,created_at) VALUES(?,?,?,?)')
    .bind(phone, -amt, reason, t).run();
  return true;
}

// 🛵 إنشاء طلبية توصيل تلقائية لباب منزل الزبون (مدفوعة مسبقاً من رصيد Go) — تُسند كطلب توصيل عادي مع سجلّ كامل
async function autoDeliveryOrder(env, S, req, d) {
  const ts = now();
  const ins = await env.DB.prepare(
    `INSERT INTO orders(code,track_token,service,status,customer_phone,customer_name,seats,
       pickup_label,drop_label,note,items_total,fee_base,free_delivery,shop_name,created_at,updated_at)
     VALUES(?,?,'delivery','pending',?,?,1,?,?,?,?,?,0,?,?,?)`)
    .bind('TMP-' + randHex(6), randHex(12), d.phone, d.name, d.pickupLabel || null, d.dropLabel || null,
      d.note || '', Math.max(0, Math.floor(d.itemsTotal || 0)), Math.max(0, Math.floor(d.fee || 0)),
      d.shopName || null, ts, ts).run();
  const id = ins.meta.last_row_id, code = 'TH-' + (100 + id);
  await env.DB.prepare('UPDATE orders SET code=? WHERE id=?').bind(code, id).run();
  const routing = freeRoute(S, 'delivery') ? 'free' : 'paid';
  const prioSecs = Math.max(30, Math.min(600, Math.floor(num(S.admin_priority_secs, 60)) || 60));
  await env.DB.prepare('UPDATE orders SET routing_mode=?, admin_priority_until=? WHERE id=?')
    .bind(routing, routing === 'paid' ? ts + prioSecs : null, id).run();
  await env.DB.prepare(
    `INSERT INTO customers(phone,name,orders_count,created_at,updated_at) VALUES(?,?,1,?,?)
     ON CONFLICT(phone) DO UPDATE SET name=excluded.name, orders_count=orders_count+1, updated_at=excluded.updated_at`)
    .bind(d.phone, d.name, ts, ts).run();
  await ev(env, id, 'customer', 'created', 'delivery');
  const o = await env.DB.prepare('SELECT id,code,track_token FROM orders WHERE id=?').bind(id).first();
  const base = siteBase(env, S, req);
  await botSend(env, 'admin',
    `🛵 <b>طلبية توصيل مدفوعة مسبقاً — ${esc(code)}</b>\n🏪 ${esc(d.shopName || '')}\n📦 ${esc(d.itemTitle || 'طلب')}\n` +
    `👤 ${esc(d.name)} — ${intl(d.phone)}\n📍 ${esc(d.dropLabel || 'ثنية الحد')}\n` +
    `💳 مدفوعة من رصيد Go (${money((d.itemsTotal || 0) + (d.fee || 0))}) — لا تحصيل نقدي من الزبون.\n🔗 ${trackUrl(base, o)}`).catch(() => {});
  await botSend(env, 'drivers', driversText(
    `🛵 <b>طلبية توصيل مدفوعة مسبقاً ${esc(code)}</b>\n📍 ${esc(d.dropLabel || 'ثنية الحد')}\n` +
    `💰 أجرة التوصيل: ${money(d.fee || 0)}\n📞 الزبون: ${maskDz(d.phone)}\n🔗 ${trackUrl(base, o)}`)).catch(() => {});
  return o;
}

// 🏦 تسجيل مبلغ في عهدة مقر Theniet Go (ماتن) — يستلمه صاحب المحل/البائع نقداً من المقر
async function custodyRecord(env, c) {
  const r = await env.DB.prepare(
    `INSERT INTO go_custody(kind,order_id,shop_id,shop_name,seller_phone,item_title,customer_name,customer_phone,amount_dzd,status,note,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,'pending',?,?)`)
    .bind(c.kind || null, c.order_id || null, c.shop_id || null, c.shop_name || null, c.seller_phone || null,
      c.item_title || null, c.customer_name || null, c.customer_phone || null,
      Math.max(0, Math.floor(c.amount || 0)), c.note || null, now()).run();
  return r.meta.last_row_id;
}

// رسالة إشعار العهدة البارزة (تُرسل لصاحب المحل وللإدارة)
function custodyNoticeText(item, amount) {
  return `💰 <b>تم دفع سعر السلعة عبر رصيد Go!</b>\n🏷 ${esc(item || 'سلعة')}\n` +
    `💵 المبلغ المستحق لك: <b>${money(amount)}</b>\n` +
    `🏦 تفضّل باستلام مبلغك نقداً من محل/مقر Theniet Go (ماتن).\n` +
    `📌 السلعة محجوزة باسم الزبون نهائياً ولا تُلغى أبداً.`;
}

// ⏳ إلغاء الحجوزات العادية (دفع نقدي) التي انتهت مهلتها دون حضور الزبون — تُعاد السلعة متاحة تلقائياً
async function promoHoldSweep(env) {
  const t = now();
  const rows = (await env.DB.prepare(
    `SELECT id,promo_id,shop_id,customer_name,phone FROM promo_orders
      WHERE hold_state='active' AND hold_until IS NOT NULL AND hold_until<=? ORDER BY id LIMIT 30`).bind(t).all()).results || [];
  const mrows = (await env.DB.prepare(
    `SELECT id,post_id,customer_name,phone FROM market_orders
      WHERE hold_state='active' AND hold_until IS NOT NULL AND hold_until<=? ORDER BY id LIMIT 30`).bind(t).all()).results || [];
  let n = 0;
  for (const o of rows) {
    const u = await env.DB.prepare(`UPDATE promo_orders SET hold_state='expired', status='closed' WHERE id=? AND hold_state='active'`).bind(o.id).run();
    if (!u.meta.changes) continue; n++;
    const p = await env.DB.prepare('SELECT p.ref,p.title,s.name AS shop_name FROM shop_promos p LEFT JOIN go_partners s ON s.id=p.shop_id WHERE p.id=?').bind(o.promo_id).first();
    const txt = `⌛ <b>انتهت مهلة الحجز العادي — ${esc(p ? p.ref : 'عرض')}</b>\n🏷 ${esc(p ? p.title : '')}\n👤 ${esc(o.customer_name)} — ${intl(o.phone)}\nبتات السلعة متاحة الآن لزبون آخر تلقائياً.`;
    await botSend(env, 'admin', txt).catch(() => {});
    await botSend(env, 'partners', `⌛ <b>انتهت مهلة الحجز — ${esc(p ? p.ref : 'عرض')}</b>\n🏷 ${esc(p ? p.title : '')}\nلم يحضر الزبون ${esc(o.customer_name)} في الوقت المحدّد — أُلغي الحجز وعادت السلعة متاحة للبيع.`).catch(() => {});
  }
  for (const o of mrows) {
    const u = await env.DB.prepare(`UPDATE market_orders SET hold_state='expired', status='closed' WHERE id=? AND hold_state='active'`).bind(o.id).run();
    if (!u.meta.changes) continue; n++;
    const p = await env.DB.prepare('SELECT ref,title FROM market_posts WHERE id=?').bind(o.post_id).first();
    await botSend(env, 'admin', `⌛ <b>انتهت مهلة حجز السوق — ${esc(p ? p.ref : 'منشور')}</b>\n🏷 ${esc(p ? p.title : '')}\n👤 ${esc(o.customer_name)} — ${intl(o.phone)} — أُلغي الحجز وتحرّر المنشور.`).catch(() => {});
  }
  return n;
}

// زبون يطلب منتجاً من عرض في رواق المحلات (مع التوصيل أو استلام من المحل) — نافذة الطلب الذكية
//   💳 الدفع المضمون برصيد Go: خصم فوري من محفظة الزبون (+ توصيل إن اختاره) + حفظ السلعة نهائياً
//   💵 الطلب العادي (نقداً): حجز بمهلة زمنية يحدّدها صاحب المحل — يُلغى تلقائياً إن لم يحضر الزبون
async function promoOrder(req, env) {
  if (!(await limit(env, 'prmo:' + ipOf(req), 10, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b } = await parseBody(req);
  const name = String(b.name || b.customer_name || '').trim().slice(0, 60);
  const phone = normPhone(b.phone);
  const address = String(b.address || '').trim().slice(0, 160) || null;
  const note = String(b.note || '').trim().slice(0, 300) || null;
  if (name.length < 2 || !phone) throw bad('اكتب اسمك ورقم هاتفك');
  await blockGuard(env, phone); // 🚫 فحص الحظر الشامل قبل قبول طلب عرض
  const pid = Number(b.promo_id);
  if (!pid) throw bad('اختر العرض المطلوب');
  const p = await env.DB.prepare(
    `SELECT p.id,p.ref,p.title,p.old_price,p.promo_price,p.sold,
            s.id AS shop_id,s.name AS shop_name,s.phone AS shop_phone,s.street AS shop_street,
            s.shop_lat AS shop_lat,s.shop_lng AS shop_lng,s.hold_minutes AS shop_hold_minutes
     FROM shop_promos p JOIN go_partners s ON s.id=p.shop_id
     WHERE p.id=? AND p.active=1 AND p.status='approved' AND s.active=1`).bind(pid).first();
  if (!p) throw bad('هذا العرض غير متوفر', 404);
  if (p.sold) throw bad('هذا العرض تم بيعه (تباعت) 🏷️', 409);
  const S = await getSettings(env);
  const free = freeFor(S, 'partner');
  const fulfillment = b.fulfillment === 'pickup' ? 'pickup' : 'delivery';
  const pay_mode = b.pay_mode === 'go' ? 'go' : 'cash';
  const amount = Math.max(0, Math.floor(num(p.promo_price, 0)));   // السعر من الخادم (مرجع موثوق)
  const delivery_fee = fulfillment === 'delivery' ? Math.max(0, Math.floor(num(S.promo_delivery_fee, 100))) : 0;
  const routing = free ? 'free' : 'paid';
  const fullfillAr = fulfillment === 'pickup' ? '🏪 استلام من المحل' : '🛵 مع التوصيل لباب الدار';
  const payAr = pay_mode === 'go' ? '💳 الدفع المضمون عبر رصيد Go' : '💵 طلب عادي (دفع نقدي عند الاستلام)';
  const holdMin = Math.max(5, Math.min(1440, Math.floor(num(p.shop_hold_minutes, num(S.promo_hold_minutes, 30))) || 30));

  // 💳 الدفع برصيد Go: خصم فوري (سعر السلعة + التوصيل) من محفظة الزبون
  let go_paid = 0, hold_until = null, hold_state = 'none';
  if (pay_mode === 'go') {
    const totalGo = amount + delivery_fee;
    const acc = await customerAccess(env, phone, S, true);
    if (acc.available_dzd < totalGo) throw bad(`💳 رصيد Go غير كافٍ — المطلوب ${money(totalGo)} (السلعة ${money(amount)}${delivery_fee ? ' + توصيل ' + money(delivery_fee) : ''}) والمتاح ${money(acc.available_dzd)}. اشحن رصيدك أو اختر «طلب عادي».`, 402);
    const ok = await goWalletDebit(env, phone, totalGo, `💳 مشترى عرض محل ${p.ref} — ${fulfillment === 'pickup' ? 'استلام' : 'توصيل'} (${p.title})`);
    if (!ok) throw bad('تعذّر خصم رصيد Go — حدّث الصفحة وحاول مجدداً', 402);
    go_paid = totalGo; hold_state = 'confirmed';   // ✅ السلعة محجوزة ومدفوعة نهائياً ولا تُلغى
  } else {
    hold_until = now() + holdMin * 60; hold_state = 'active';   // ⏱ مهلة الحجز العادي (عدّاد تنازلي للزبون)
  }

  let r;
  try {
    r = await env.DB.prepare(
      `INSERT INTO promo_orders(promo_id,shop_id,customer_name,phone,address,fulfillment,amount_dzd,routing_mode,shop_notified,
         pay_mode,delivery_fee_dzd,go_paid_dzd,hold_until,hold_state,note,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(pid, p.shop_id, name, phone, address, fulfillment, amount, routing, free ? 1 : 0,
      pay_mode, delivery_fee, go_paid, hold_until, hold_state, note, now()).run();
  } catch (e) {
    if (go_paid) await goWalletDebit(env, phone, -go_paid, `↩️ إرجاع: تعذّر إنشاء طلب عرض ${p.ref}`);  // إرجاع فوري عند الفشل
    throw e;
  }
  const orderId = r.meta.last_row_id;

  // 🛵 توصيل لباب المنزل ⇒ طلبية توصيل تلقائية · 🏦 استلام من المحل ⇒ عهدة مقر Theniet Go (ماتن)
  let delivery_code = null, custody = 0;
  if (pay_mode === 'go') {
    if (fulfillment === 'delivery') {
      const o = await autoDeliveryOrder(env, S, req, {
        name, phone, dropLabel: address || 'ثنية الحد', itemsTotal: amount, fee: delivery_fee,
        shopName: p.shop_name, itemTitle: p.title, note: `عرض ${p.ref}`
      });
      delivery_code = o.code;
      await env.DB.prepare('UPDATE promo_orders SET delivery_ordered=1, delivery_order_code=? WHERE id=?').bind(delivery_code, orderId).run();
    } else {
      custody = amount;
      await custodyRecord(env, {
        kind: 'promo', order_id: orderId, shop_id: p.shop_id, shop_name: p.shop_name, seller_phone: p.shop_phone,
        item_title: p.title, customer_name: name, customer_phone: phone, amount,
        note: `طلب عرض ${p.ref} — استلام من المحل مع الدفع برصيد Go`
      });
      await env.DB.prepare('UPDATE promo_orders SET custody_dzd=? WHERE id=?').bind(custody, orderId).run();
    }
  }

  // 💬 إشعارات تيليغرام
  let payLine;
  if (pay_mode === 'go') {
    payLine = `💳 الدفع: <b>رصيد Go مدفوع مسبقاً</b> — ${money(go_paid)}` +
      (delivery_fee ? ` (سلعة ${money(amount)} + توصيل ${money(delivery_fee)})` : '') +
      (delivery_code ? `\n🛵 طلبية توصيل تلقائية: <b>${esc(delivery_code)}</b> (مدفوعة — لا تحصيل نقدي)` : `\n🏦 المبلغ في عهدة مقر Theniet Go (ماتن) — ${money(custody)}`);
  } else {
    payLine = `💵 الدفع: طلب عادي (نقداً عند الاستلام) — مهلة الحجز <b>${holdMin} دقيقة</b>\n⏳ يُلغى الحجز تلقائياً إن لم يحضر الزبون قبل انتهاء المهلة.`;
  }
  const adminTxt = `🛒 <b>طلبية منتج من رواق المحلات — ${esc(p.ref)}</b> ${free ? '🎁 (الوضع المجاني)' : '💳 (الوضع المدفوع)'}\n` +
    `🏪 ${esc(p.shop_name)}\n🏷 ${esc(p.title)}\n💰 قيمة المعاملة: <b>${money(amount)}</b>\n📦 ${fullfillAr}\n${payAr}\n${payLine}\n` +
    `👤 ${esc(name)} — ${intl(phone)}${address ? '\n📍 ' + esc(address) : ''}${note ? '\n💬 ' + esc(note) : ''}\n` +
    (free ? '📌 وُجّهت مباشرة لصاحب المحل (الوضع المجاني) — مسجّلة كاملة لديك.' : '⏱ تنتظر أولوية المدير العام (الدقيقة) ثم المشرفين.');
  await botSend(env, 'admin', adminTxt);
  if (free) {
    await botSend(env, 'partners',
      `🛒 <b>طلبية جديدة مباشرة — ${esc(p.ref)}</b>\n🏷 ${esc(p.title)}\n💰 ${money(amount)}\n📦 ${fullfillAr}\n${payLine}\n` +
      `👤 ${esc(name)} — ${intl(phone)}${address ? '\n📍 ' + esc(address) : ''}\n🚀 باشرها فوراً — طلبيات الوضع المجاني تصلك مباشرة.`);
  } else {
    await botSend(env, 'staff', `🛒 طلبية عرض ${esc(p.ref)} — ${esc(p.shop_name)} — ${money(amount)} — ${pay_mode === 'go' ? 'مدفوعة برصيد Go' : 'طلب عادي بمهلة'} — بانتظار المناوبة.`);
  }
  if (pay_mode === 'go' && fulfillment === 'pickup') {
    // 💰 إشعار بارز لصاحب المحل: المبلغ في عهدة مقر Theniet Go (ماتن) + نسخة رقابية للإدارة
    await botSend(env, 'partners', custodyNoticeText(p.title, custody));
    await botSend(env, 'admin',
      `🏦 <b>عهدة مقر Theniet Go (ماتن) — طلب عرض ${esc(p.ref)}</b>\n${custodyNoticeText(p.title, custody)}\n` +
      `🏪 صاحب المحل: ${esc(p.shop_name || '')}${p.shop_phone ? ' — ' + intl(p.shop_phone) : ''}`);
  }
  // 🎁 الوضع المجاني: نُعيد بيانات المحل لتُعرض للزبون في بطاقة التأكيد مباشرة
  const shop_out = free ? {
    name: p.shop_name || null, phone: p.shop_phone || null, street: p.shop_street || null,
    lat: (p.shop_lat != null ? p.shop_lat : null), lng: (p.shop_lng != null ? p.shop_lng : null)
  } : null;
  return json({
    ok: true, ref: p.ref, order_id: orderId, fulfillment, pay_mode, routing, amount, delivery_fee,
    go_paid, custody_dzd: custody, hold_until, hold_minutes: holdMin, delivery_order_code: delivery_code,
    free: free ? 1 : 0, shop: shop_out, item_title: p.title
  }, 201);
}

// تقديم صور عروض VIP: المعتمدة عامة · غير المعتمدة للمدير فقط
async function promoPhoto(req, env, url) {
  if (!(await limit(env, 'pmh:' + ipOf(req), 300, 300))) throw bad('محاولات كثيرة', 429);
  const fid = String(url.searchParams.get('fid') || '');
  if (!fid || fid.length > 400) throw bad('لا توجد صورة', 404);
  const p = await env.DB.prepare('SELECT status, active FROM shop_promos WHERE images LIKE ? LIMIT 1').bind('%' + fid + '%').first();
  if (!p) throw bad('لا توجد صورة', 404);
  if (!(p.status === 'approved' && p.active === 1)) {
    const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('t') || '';
    if (!safeEq(t, await adminToken(env))) throw bad('غير مصرح', 403);
  }
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذر جلب الصورة', 502);
  return new Response(r.body, { headers: { 'content-type': /\.png$/i.test(f.file_path) ? 'image/png' : 'image/jpeg', 'cache-control': 'public, max-age=3600', ...CORS } });
}

// ---------- 🌲 الحظيرة الوطنية المداد — عدسة الزوار (صور يراجعها المدير ويعتمدها) ----------
const medadRef = id => 'MED-' + (1000 + id);

// عرض عام لصورة معتمدة من الحظيرة — اسم صاحب الصورة ووصفها فقط (بلا أي بيانات خاصة)
function publicMedadView(p) {
  return { id: p.id, ref: p.ref, visitor_name: p.visitor_name, caption: p.caption, images: JSON_ARR(p.images), created_at: p.created_at };
}

// صور الحظيرة المعتمدة فقط — أحدثها أولاً (للواجهة الرئيسية)
async function medadPublic(req, env, url) {
  const lim = Math.min(60, Math.max(1, Math.floor(num(url.searchParams.get('limit'), 12))));
  const rows = (await env.DB.prepare(
    `SELECT id,ref,visitor_name,caption,images,created_at FROM elmedad_photos
     WHERE active=1 AND status='approved' ORDER BY id DESC LIMIT ?`).bind(lim).all()).results || [];
  return json({ photos: rows.map(publicMedadView) });
}

// زائر يرفع صورة من الحظيرة الوطنية المداد (مع اسمه ووصف قصير) — تُحفظ pending بانتظار اعتماد الإدارة
async function medadSubmit(req, env) {
  if (!(await limit(env, 'mdp:' + ipOf(req), 5, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b, files } = await parseBody(req);
  const visitor_name = String(b.visitor_name || b.name || '').trim().slice(0, 60);
  const caption = String(b.caption || b.title || '').trim().slice(0, 140) || null;
  if (visitor_name.length < 2) throw bad('اكتب اسمك');
  const imgs = [...cleanImgList(b.images), ...(await uploadMany(env, files.medad, 'medad.jpg'))].slice(0, 1);
  if (!imgs.length) throw bad('أضف صورة واحدة من الحظيرة الوطنية المداد');
  const r = await env.DB.prepare(
    `INSERT INTO elmedad_photos(ref,visitor_name,caption,images,status,created_at) VALUES(?,?,?,?,'pending',?)`
  ).bind('MTMP-' + randHex(4), visitor_name, caption, JSON.stringify(imgs), now()).run();
  const id = r.meta.last_row_id, ref = medadRef(id);
  await env.DB.prepare('UPDATE elmedad_photos SET ref=? WHERE id=?').bind(ref, id).run();
  await botSend(env, 'admin',
    `🌲 <b>صورة جديدة من الحظيرة الوطنية المداد — عدسة الزوار — ${esc(ref)}</b>\n👤 ${esc(visitor_name)}` +
    `${caption ? '\n🏷 ' + esc(caption) : ''}\n📸 راجع لوحة الإدارة لاعتمادها ونشرها في الواجهة الرئيسية.`);
  return json({ ok: true, ref }, 201);
}

// تقديم صور الحظيرة: المعتمدة عامة · غير المعتمدة للمدير فقط
async function medadPhoto(req, env, url) {
  if (!(await limit(env, 'mdph:' + ipOf(req), 300, 300))) throw bad('محاولات كثيرة', 429);
  const fid = String(url.searchParams.get('fid') || '');
  if (!fid || fid.length > 400) throw bad('لا توجد صورة', 404);
  const p = await env.DB.prepare('SELECT status, active FROM elmedad_photos WHERE images LIKE ? LIMIT 1').bind('%' + fid + '%').first();
  if (!p) throw bad('لا توجد صورة', 404);
  if (!(p.status === 'approved' && p.active === 1)) {
    const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('t') || '';
    if (!safeEq(t, await adminToken(env))) throw bad('غير مصرح', 403);
  }
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذر جلب الصورة', 502);
  return new Response(r.body, { headers: { 'content-type': /\.png$/i.test(f.file_path) ? 'image/png' : 'image/jpeg', 'cache-control': 'public, max-age=3600', ...CORS } });
}

// =====================================================================
//  🩸 نداءات التبرع بالدم في ثنية الحد (BLD-XXXX)
//  • ينشر بلا تسجيل دخول: الفصيلة المطلوبة + هاتف التواصل + مكان اختياري
//  • يبقى ظاهراً في الواجهة حتى يغلقه المدير العام بعد اكتمال التبرع
// =====================================================================
const BLOOD_TYPES = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];
// القائمة العامة — النداءات المفتوحة فقط (الأحدث أولاً)
async function bloodPublic(env) {
  const rows = (await env.DB.prepare(
    `SELECT id,ref,blood_type,phone,place,created_at FROM blood_requests WHERE status='open' ORDER BY id DESC LIMIT 60`
  ).all()).results || [];
  return json({ calls: rows, now: now() });
}
// نشر نداء تبرع جديد (زائر/عائلة — بلا كود)
async function bloodCreate(req, env) {
  if (!(await limit(env, 'bld:' + ipOf(req), 6, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const blood_type = String(b.blood_type || '').trim().toUpperCase();
  if (!BLOOD_TYPES.includes(blood_type)) throw bad('اختر فصيلة الدم المطلوبة');
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم الهاتف غير صالح');
  await blockGuard(env, phone); // 🚫 فحص الحظر الشامل قبل قبول النداء
  const place = String(b.place || '').trim().slice(0, 120) || null;
  const r = await env.DB.prepare(
    `INSERT INTO blood_requests(ref,blood_type,phone,place,status,created_at) VALUES(?,?,?,?, 'open', ?)`
  ).bind('TMP-' + randHex(6), blood_type, phone, place, now()).run();
  const id = r.meta.last_row_id, ref = REF.blood();
  await env.DB.prepare('UPDATE blood_requests SET ref=? WHERE id=?').bind(ref, id).run();
  await botSend(env, 'admin',
    `🩸 <b>نداء تبرع بالدم جديد (${esc(ref)})</b>\nالفصيلة المطلوبة: <b>${esc(blood_type)}</b>${place ? '\n📍 ' + esc(place) : ''}\n📞 ${intl(phone)}\nيظهر الآن في الواجهة الرئيسية — أوقفه من لوحة الإدارة بعد اكتمال التبرع.`);
  return json({ ok: true, id, ref, blood_type, place, created_at: now() }, 201);
}

// صاحب محل غير مشترك يطلب الانضمام لباقة VIP (يُرسل للإدارة للتفعيل)
async function shopVipRequest(req, env) {
  if (!(await limit(env, 'shpv:' + ipOf(req), 6, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!SHOP_CODE.test(code)) throw bad('اكتب كود المحل بالشكل SHP-XXXX');
  const s = await env.DB.prepare('SELECT id,ref,name,is_vip,active FROM go_partners WHERE ref=? AND active=1').bind(code).first();
  if (!s) throw bad('كود المحل غير صالح — تواصل مع الإدارة', 404);
  if (s.is_vip) return json({ ok: true, already_vip: true });
  const phone = normPhone(b.phone);
  const note = String(b.note || '').trim().slice(0, 200) || null;
  const dup = await env.DB.prepare(`SELECT 1 AS x FROM shop_vip_requests WHERE shop_id=? AND status='pending' LIMIT 1`).bind(s.id).first();
  if (dup) return json({ ok: true, pending: true });
  await env.DB.prepare(
    'INSERT INTO shop_vip_requests(shop_id,shop_name,shop_ref,phone,note,created_at) VALUES(?,?,?,?,?,?)'
  ).bind(s.id, s.name, s.ref, phone, note, now()).run();
  await botSend(env, 'admin',
    `⭐ <b>طلب اشتراك VIP جديد — ${esc(s.name)} (${esc(s.ref)})</b>\nفعّل اشتراك المحل من لوحة الإدارة ليظهر قسمه في واجهة VIP الرئيسية.${phone ? '\n📞 ' + intl(phone) : ''}${note ? '\n💬 ' + esc(note) : ''}`);
  return json({ ok: true, message: 'تم إرسال طلب الاشتراك للإدارة — سيتم التواصل معك لتفعيل باقة VIP.' }, 201);
}

// ---------- 🛣️ النقل بين الولايات وسيارات الأجرة ----------
const IW_TRIP_AR = { oneway: 'ذهاب فقط', round_quick: 'ذهاب وإياب (ثام ثام — عودة فورية)', round_wait: 'ذهاب وإياب (تطوّل — مع انتظار السائق)' };
const iwPrice = (r, t) => t === 'oneway' ? r.price_oneway : t === 'round_quick' ? r.price_round_quick : r.price_round_wait;

async function iwRoutesPublic(env) {
  const rows = (await env.DB.prepare('SELECT id, wilaya, price_oneway, price_round_quick, price_round_wait, meeting_point, depart_time FROM iw_routes WHERE active=1 ORDER BY wilaya').all()).results || [];
  return json({ routes: rows });
}

async function iwSettings(env) {
  const row = await env.DB.prepare(`SELECT value FROM settings WHERE key='iw_commission_pct'`).first();
  return Math.min(90, Math.max(0, Math.floor(num(row && row.value, 20))));
}

async function iwBook(req, env) {
  if (!(await limit(env, 'iwb:' + ipOf(req), 5, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60), phone = normPhone(b.phone);
  if (name.length < 2 || !phone) throw bad('اكتب اسمك ولقبك ورقم هاتفك');
  await blockGuard(env, phone); // 🚫 فحص الحظر الشامل قبل قبول حجز النقل
  const trip = IW_TRIP_AR[b.trip_type] ? b.trip_type : null;
  if (!trip) throw bad('اختر نوع الرحلة');
  const r = await env.DB.prepare('SELECT * FROM iw_routes WHERE id=? AND active=1').bind(Number(b.route_id)).first();
  if (!r) throw bad('اختر الولاية المقصودة', 404);
  const seats = Math.min(6, Math.max(1, Math.floor(num(b.seats, 1))));
  const ac = b.ac ? 1 : 0, luggage = Math.min(10, Math.max(0, Math.floor(num(b.luggage, 0))));
  const smoking = b.smoking === 'yes' ? 'yes' : 'no';
  const music = b.music === 'calm' ? 'calm' : 'none';
  const stopover = String(b.stopover || '').trim().slice(0, 200) || null;
  const price = iwPrice(r, trip) * seats;
  const ref = 'IW-' + randHex(4).toUpperCase();
  const ins = await env.DB.prepare(
    `INSERT INTO iw_bookings(ref,route_id,trip_type,smoking,music,stopover,seats,ac,luggage,customer_name,customer_phone,price_dzd,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(ref, r.id, trip, smoking, music, stopover, seats, ac, luggage, name, phone, price, now()).run();
  if (await tgConfigured(env)) {
    await tg(env, 'sendMessage', {
      chat_id: env.TELEGRAM_CHAT_ID, parse_mode: 'HTML',
      text: `🛣️ <b>حجز رحلة بين الولايات ${esc(ref)}</b>\n🗺 الولاية: ${esc(r.wilaya)}\n🚕 ${IW_TRIP_AR[trip]}\n📍 التلاقي: ${esc(r.meeting_point || '—')}\n⏰ الانطلاق: ${esc(r.depart_time || '—')}\n👤 ${esc(name)} — ${intl(phone)}\n💺 ${seats} — ❄️ ${ac ? 'مع مكيف' : 'بدون'} — 🧳 ${luggage}\n🚬 ${smoking === 'yes' ? 'مسموح التدخين' : 'ممنوع التدخين'}\n🎵 ${music === 'calm' ? 'موسيقى هادئة' : 'بدون موسيقى'}${stopover ? '\n🛑 توقف: ' + esc(stopover) : '\n🛑 رحلة مباشرة'}\n💰 <b>${money(price)}</b>`
    }).catch(() => {});
  }
  return json({
    ok: true, ref, price_dzd: price,
    agreement: {
      ref, wilaya: r.wilaya, trip: IW_TRIP_AR[trip], meeting_point: r.meeting_point, depart_time: r.depart_time,
      smoking, music, stopover, seats, ac, luggage, name, phone, price_dzd: price
    }
  }, 201);
}

// بوابة السائق: كل الرحلات المسندة إليه (يتعرف بالهاتف)
async function iwPartner(env, phone) {
  const p = normPhone(phone);
  if (!p) throw bad('رقم هاتف غير صالح');
  const tx = await env.DB.prepare('SELECT * FROM iw_taxies WHERE phone=? AND active=1').bind(p).first();
  if (!tx) throw bad('لست مسجلاً كسائق سيارة أجرة — تواصل مع الإدارة', 404);
  const pct = await iwSettings(env);
  const rows = (await env.DB.prepare(
    `SELECT b.*, r.wilaya, r.meeting_point, r.depart_time FROM iw_bookings b LEFT JOIN iw_routes r ON r.id=b.route_id
      WHERE b.assigned_taxi_id=? AND b.status IN ('assigned','done') ORDER BY b.id DESC LIMIT 30`).bind(tx.id).all()).results || [];
  return json({
    taxi: { name: tx.name, car: tx.car, phone: tx.phone },
    commission_pct: pct,
    trips: rows.map(b => ({
      ref: b.ref, wilaya: b.wilaya, trip: IW_TRIP_AR[b.trip_type], meeting_point: b.meeting_point, depart_time: b.depart_time,
      smoking: b.smoking, music: b.music, stopover: b.stopover, seats: b.seats, ac: b.ac, luggage: b.luggage,
      customer_name: b.customer_name, customer_phone: b.customer_phone, status: b.status,
      price_dzd: b.price_dzd, net_dzd: Math.max(0, b.price_dzd - Math.round(b.price_dzd * pct / 100))
    }))
  });
}

async function adminIwData(env) {
  const routes = (await env.DB.prepare('SELECT * FROM iw_routes ORDER BY wilaya').all()).results || [];
  const taxies = (await env.DB.prepare('SELECT * FROM iw_taxies ORDER BY id DESC').all()).results || [];
  const bookings = (await env.DB.prepare(
    `SELECT b.*, r.wilaya, t.name AS taxi_name FROM iw_bookings b
      LEFT JOIN iw_routes r ON r.id=b.route_id LEFT JOIN iw_taxies t ON t.id=b.assigned_taxi_id
      ORDER BY b.id DESC LIMIT 80`).all()).results || [];
  return json({ routes, taxies, bookings, commission_pct: await iwSettings(env) });
}

function iwRouteBody(b) {
  const wilaya = String(b.wilaya || '').trim().slice(0, 60);
  if (!wilaya) throw bad('اكتب اسم الولاية');
  const chk = v => Math.max(0, Math.floor(num(v, 0)));
  return {
    wilaya, price_oneway: chk(b.price_oneway), price_round_quick: chk(b.price_round_quick), price_round_wait: chk(b.price_round_wait),
    meeting_point: String(b.meeting_point || '').trim().slice(0, 120) || null,
    depart_time: String(b.depart_time || '').trim().slice(0, 40) || null,
    active: b.active === 0 || b.active === false ? 0 : 1
  };
}

async function adminIwAssign(req, env, id) {
  const b = await req.json().catch(() => ({}));
  const t = await env.DB.prepare('SELECT * FROM iw_taxies WHERE id=? AND active=1').bind(Number(b.taxi_id)).first();
  if (!t) throw bad('اختر سائق سيارة أجرة', 404);
  const bk = await env.DB.prepare(
    `SELECT b.*, r.wilaya, r.meeting_point, r.depart_time FROM iw_bookings b LEFT JOIN iw_routes r ON r.id=b.route_id WHERE b.id=?`).bind(Number(id)).first();
  if (!bk) throw bad('الحجز غير موجود', 404);
  if (bk.status !== 'pending') throw bad('هذا الحجز مُسند مسبقاً', 409);
  const pct = await iwSettings(env);
  const net = Math.max(0, bk.price_dzd - Math.round(bk.price_dzd * pct / 100));
  const u = await env.DB.prepare(`UPDATE iw_bookings SET status='assigned', assigned_taxi_id=? WHERE id=? AND status='pending'`).bind(t.id, bk.id).run();
  if (!u.meta.changes) throw bad('هذا الحجز مُسند مسبقاً', 409);
  if (t.telegram_chat_id && (await tgConfigured(env))) {
    await tg(env, 'sendMessage', {
      chat_id: t.telegram_chat_id, parse_mode: 'HTML',
      text: `🛣️ <b>رحلة جديدة مُسندة إليك ${esc(bk.ref)}</b>\n🗺 الولاية: ${esc(bk.wilaya)}\n🚕 ${IW_TRIP_AR[bk.trip_type]}\n📍 التلاقي: ${esc(bk.meeting_point || '—')}\n⏰ الانطلاق: ${esc(bk.depart_time || '—')}\n👤 ${esc(bk.customer_name)} — ${intl(bk.customer_phone)}\n💺 ${bk.seats}\n🚬 ${bk.smoking === 'yes' ? 'مسموح التدخين' : 'ممنوع التدخين'}\n🎵 ${bk.music === 'calm' ? 'موسيقى هادئة' : 'بدون موسيقى'}${bk.stopover ? '\n🛑 توقف مطلوب: ' + esc(bk.stopover) : '\n🛑 رحلة مباشرة بدون توقف'}\n💰 أجرة الرحلة: ${money(bk.price_dzd)}\n💵 <b>صافي أجرك: ${money(net)}</b> (بعد عمولة الإدارة ${pct}%)`
    }).catch(() => {});
  }
  if (await tgConfigured(env)) {
    await tg(env, 'sendMessage', {
      chat_id: env.TELEGRAM_CHAT_ID, parse_mode: 'HTML',
      text: `📤 أُسندت الرحلة ${esc(bk.ref)} إلى السائق ${esc(t.name)} (${esc(t.car)}) — ${intl(t.phone)}`
    }).catch(() => {});
  }
  return json({ ok: true, net_dzd: net, whatsapp_url: waLink(t.phone, `رحلة ${bk.ref} — ${bk.wilaya} — ${IW_TRIP_AR[bk.trip_type]} — التلاقي: ${bk.meeting_point || '—'} — صافي أجرك ${net} دج`) });
}

async function adminIwSaveCommission(req, env) {
  const b = await req.json().catch(() => ({}));
  const pct = Math.floor(num(b.commission_pct, -1));
  if (pct < 0 || pct > 90) throw bad('النسبة بين 0 و 90');
  await env.DB.prepare(`INSERT INTO settings(key,value) VALUES('iw_commission_pct',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`).bind(String(pct)).run();
  return json({ ok: true, commission_pct: pct });
}

async function adminIwAddTaxi(req, env) {
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60), phone = normPhone(b.phone);
  if (name.length < 2 || !phone) throw bad('اكتب اسم السائق ورقم هاتفه');
  const r = await env.DB.prepare('INSERT INTO iw_taxies(name,phone,car,telegram_chat_id,created_at) VALUES(?,?,?,?,?)')
    .bind(name, phone, String(b.car || '').trim().slice(0, 60), String(b.telegram_chat_id || '').trim().slice(0, 40) || null, now()).run();
  return json({ ok: true, id: r.meta.last_row_id }, 201);
}

// ---------- 🚖 طاكسي خاص / VTC — نقل بين الولايات مع السائق (حجز نهار كامل) ----------
const VTC_TYPE_AR = {
  oneway: '🚖 ذهاب فقط (Aller)',
  round: '🔁 ذهاب وإياب (Aller-Retour)',
  full_day: '📅 حجز سيارة بسائق نهار كامل'
};
const VTC_CAT_AR = { eco: '🏷 اقتصادية', comfort: '🛋 مريحة', family: '👨‍👩‍👧‍👦 عائلية (7 مقاعد)' };
const vtcHours = b => b.booking_type === 'full_day' ? Math.min(12, Math.max(1, Math.floor(num(b.wait_hours, 1)))) : 0;

function vtcStage(bk, t) {
  if (bk.status === 'confirmed') return { stage: 3, ar: '✅ تم تأكيد حجزك — بيانات صاحب السيارة ورقم هاتفه ظاهران الآن' };
  if (bk.status === 'cancelled') return { stage: 0, ar: '❌ تم إلغاء هذا الحجز' };
  const left = bk.created_at + 7200 - t;
  if (left <= 0) return { stage: 2, seconds_left: 0, ar: '⏳ جارِ تعيين سيارتك — سيتصل بك صاحب السيارة في أقرب وقت' };
  return { stage: 2, seconds_left: left, ar: '⏳ بعد ساعتين كحد أقصى سيصلك رقم هاتف صاحب السيارة المخصّص لرحلتك' };
}

async function vtcTrack(env, ref) {
  const bk = await env.DB.prepare('SELECT * FROM vtc_bookings WHERE ref=?').bind(String(ref || '').trim().toUpperCase()).first();
  if (!bk) return json({ found: false });
  const car = bk.car_id ? await env.DB.prepare('SELECT name, phone, car_model, category FROM vtc_cars WHERE id=?').bind(bk.car_id).first() : null;
  return json({
    found: true, ref: bk.ref, status: bk.status, booking_type: bk.booking_type, wait_hours: bk.wait_hours,
    dest_wilaya: bk.dest_wilaya, depart_date: bk.depart_date, depart_time: bk.depart_time,
    category: bk.category, ac: bk.ac, music: bk.music, price_dzd: bk.price_dzd, created_at: bk.created_at,
    stage: vtcStage(bk, now()),
    driver: bk.status === 'confirmed' && car
      ? { name: car.name, phone: car.phone, car_model: car.car_model, category: car.category } : null
  });
}

async function vtcBook(req, env) {
  if (!(await limit(env, 'vtcb:' + ipOf(req), 5, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60), phone = normPhone(b.phone);
  if (name.length < 2 || !phone) throw bad('اكتب اسمك ولقبك ورقم هاتفك');
  await blockGuard(env, phone); // 🚫 فحص الحظر الشامل قبل قبول حجز الطاكسي
  if (!VTC_TYPE_AR[b.booking_type]) throw bad('اختر نوع الحجز');
  const dest = String(b.dest_wilaya || '').trim().slice(0, 60);
  if (!dest) throw bad('اكتب الولاية أو الوجهة المقصودة');
  const depart_date = String(b.depart_date || '').trim(), depart_time = String(b.depart_time || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(depart_date)) throw bad('حدّد تاريخ الانطلاق');
  if (!/^\d{2}:\d{2}$/.test(depart_time)) throw bad('حدّد ساعة الانطلاق');
  let lat = null, lng = null;
  if (b.origin_lat != null && b.origin_lat !== '') {
    lat = Number(b.origin_lat); lng = Number(b.origin_lng);
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) throw bad('موقع الانطلاق غير صالح');
  }
  const cat = VTC_CAT_AR[b.category] ? b.category : 'comfort';
  const wait = vtcHours(b);
  const ref = 'VTC-' + randHex(4).toUpperCase();
  const ts = now();
  await env.DB.prepare(
    `INSERT INTO vtc_bookings(ref,booking_type,wait_hours,dest_wilaya,depart_date,depart_time,origin_lat,origin_lng,origin_label,
       category,ac,music,customer_name,customer_phone,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(ref, b.booking_type, wait, dest, depart_date, depart_time, lat, lng,
      String(b.origin_label || '').trim().slice(0, 120) || null, cat, b.ac ? 1 : 0,
      b.music === 'allowed' ? 'allowed' : 'quiet', name, phone, ts).run();

  // 🚨 أولوية المدير العام: الطلب يصله فوراً — بمحادثة المدير الخاصة إن وُجد السر GM_TELEGRAM_CHAT_ID
  const lines = [
    '🚖 <b>حجز طاكسي خاص / VTC ' + esc(ref) + '</b>',
    '🆕 <i>يصل للمدير العام أولاً — أولوية التصرّف المباشر وإرسال السعر وتعيين السيارة</i>',
    '🚕 ' + VTC_TYPE_AR[b.booking_type] + (wait ? ` — ⏳ ${wait} سا انتظار` : ''),
    '🗺 الوجهة: ' + esc(dest),
    '📅 الانطلاق: ' + esc(depart_date) + ' — ' + esc(depart_time),
    '🚙 الفئة: ' + VTC_CAT_AR[cat] + ' — ❄️ ' + (b.ac ? 'سيارة مكيّفة' : 'بدون مكيف') +
      ' — 🎵 ' + (b.music === 'allowed' ? 'الموسيقى مسموحة' : 'رحلة هادئة بدون موسيقى') + ' — 🚬 ممنوع التدخين',
    '👤 ' + esc(name) + ' — ' + intl(phone)
  ];
  if (lat != null) lines.push('📍 موقع الانطلاق في ثنية الحد (GPS): ' + gmaps(lat, lng));
  if (await tgConfigured(env)) {
    const gm = String(env.GM_TELEGRAM_CHAT_ID || '').trim();
    await tg(env, 'sendMessage', { chat_id: gm || env.TELEGRAM_CHAT_ID, parse_mode: 'HTML', text: lines.join('\n'), disable_web_page_preview: true }).catch(() => {});
  }
  return json({
    ok: true, ref, created_at: ts,
    stage: { stage: 1, ar: '🎯 تم استلام طلبك بنجاح! بعد قليل سيصلك السعر النهائي وتفاصيل الرحلة.' }
  }, 201);
}

async function adminVtcData(env) {
  const cars = (await env.DB.prepare('SELECT * FROM vtc_cars ORDER BY id DESC').all()).results || [];
  const bookings = (await env.DB.prepare(
    `SELECT b.*, c.name AS car_owner, c.phone AS car_phone, c.car_model, c.category AS car_cat
       FROM vtc_bookings b LEFT JOIN vtc_cars c ON c.id=b.car_id ORDER BY b.id DESC LIMIT 80`).all()).results || [];
  return json({ cars, bookings, available_cars: cars.filter(c => c.active === 1) });
}

async function adminVtcAddCar(req, env) {
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60), phone = normPhone(b.phone);
  if (name.length < 2 || !phone) throw bad('اكتب اسم صاحب السيارة ورقم هاتفه');
  if (!VTC_CAT_AR[b.category]) throw bad('اختر فئة السيارة');
  const r = await env.DB.prepare('INSERT INTO vtc_cars(name,phone,car_model,category,ac,music,telegram_chat_id,active,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .bind(name, phone, String(b.car_model || '').trim().slice(0, 80), b.category, b.ac ? 1 : 0, b.music === false ? 0 : 1,
      String(b.telegram_chat_id || '').trim().slice(0, 40) || null, 1, now()).run();
  return json({ ok: true, id: r.meta.last_row_id }, 201);
}

async function adminVtcDeleteCar(env, id) {
  await env.DB.prepare('UPDATE vtc_cars SET active=0 WHERE id=?').bind(Number(id)).run();
  return json({ ok: true });
}

async function adminVtcConfirm(req, env, id) {
  const b = await req.json().catch(() => ({}));
  const car = await env.DB.prepare('SELECT * FROM vtc_cars WHERE id=? AND active=1').bind(Number(b.car_id)).first();
  if (!car) throw bad('اختر صاحب السيارة المعتمد', 404);
  const price = b.price_dzd === '' || b.price_dzd == null ? null : Math.floor(num(b.price_dzd, -1));
  if (price !== null && (price < 0 || price > 1e7)) throw bad('السعر غير صالح');
  const bk = await env.DB.prepare('SELECT * FROM vtc_bookings WHERE id=?').bind(Number(id)).first();
  if (!bk) throw bad('الحجز غير موجود', 404);
  const t = now();
  const u = price !== null
    ? await env.DB.prepare(`UPDATE vtc_bookings SET status='confirmed', car_id=?, confirmed_at=?, price_dzd=? WHERE id=? AND status='new'`).bind(car.id, t, price, bk.id).run()
    : await env.DB.prepare(`UPDATE vtc_bookings SET status='confirmed', car_id=?, confirmed_at=? WHERE id=? AND status='new'`).bind(car.id, t, bk.id).run();
  if (!u.meta.changes) throw bad('تم تأكيد هذا الحجز مسبقاً', 409);

  // إشعار فوري لصاحب السيارة: الزبون + الموعد + GPS للوصول لباب منزله
  if (car.telegram_chat_id && (await tgConfigured(env))) {
    const L = [
      '🚖 <b>رحلة جديدة مخصّصة إليك ' + esc(bk.ref) + '</b>',
      '👤 ' + esc(bk.customer_name) + ' — ' + intl(bk.customer_phone),
      '📅 الانطلاق: ' + esc(bk.depart_date) + ' — ' + esc(bk.depart_time),
      '🗺 الوجهة: ' + esc(bk.dest_wilaya),
      '🚙 ' + VTC_CAT_AR[car.category] + (car.car_model ? ' — ' + esc(car.car_model) : '')
    ];
    if (bk.origin_lat != null) L.push('📍 موقع الزبون (GPS — للوصول لباب منزله في ثنية الحد): ' + gmaps(bk.origin_lat, bk.origin_lng));
    await tg(env, 'sendMessage', { chat_id: car.telegram_chat_id, parse_mode: 'HTML', text: L.join('\n'), disable_web_page_preview: true }).catch(() => {});
  }
  const welcome = '✨ تم تأكيد حجزكم بنجاح مع منصة Theniet Go! نشكركم جزيل الشكر على حسن تعاملكم وتفاهمكم، ويسعدنا دائماً خدمتكم في ثنية الحد. نتمنى لكم رحلة مريحة وطريق السلامة إن شاء الله 🙏';
  return json({
    ok: true,
    customer_phone: bk.customer_phone,
    driver: { name: car.name, phone: car.phone, car_model: car.car_model, category: car.category },
    whatsapp_url: waLink(bk.customer_phone, welcome + '\n\n🚙 صاحب السيارة: ' + car.name + '\n📞 هاتفه: ' + intl(car.phone) + (car.car_model ? '\n🚘 ' + car.car_model : '') + '\n📅 موعد الانطلاق: ' + bk.depart_date + ' — ' + bk.depart_time)
  });
}

async function adminVtcCancel(env, id) {
  await env.DB.prepare(`UPDATE vtc_bookings SET status='cancelled' WHERE id=? AND status='new'`).bind(Number(id)).run();
  return json({ ok: true });
}

// =====================================================================
//  🚖 سيارات الأجرة عبر الولايات (الولايات الـ 58 + الدوائر)
//  صاحب السيارة ينشر عرضه بنفسه · الإدارة وسيط (الأرقام لا تُكشف للزوار)
// =====================================================================
const WILAYAS_58 = ['أدرار','الشلف','الأغواط','أم البواقي','باتنة','بجاية','بسكرة','بشار','البليدة','البويرة','تمنراست','تبسة','تلمسان','تيارت','تيزي وزو','الجزائر','الجلفة','جيجل','سطيف','سعيدة','سكيكدة','سيدي بلعباس','عنابة','قالمة','قسنطينة','المدية','مستغانم','المسيلة','معسكر','ورقلة','وهران','البيض','إليزي','برج بوعريريج','بومرداس','الطارف','تندوف','تيسمسيلت','الوادي','خنشلة','سوق أهراس','تيبازة','ميلة','عين الدفلى','النعامة','عين تموشنت','غرداية','غليزان','تيميمون','برج باجي مختار','أولاد جلال','بني عباس','عين صالح','عين قزام','تقرت','جانت','المغير','المنيعة'];
const TAXI_TRIP_AR = { oneway: '🚖 ذهاب فقط', full_day: '📅 يوم كامل (مع السائق)', stopover: '🛑 توقف في ولاية أخرى بالطريق' };
const OFFER_ST_AR = { pending: '⏳ بانتظار إشعار الإدارة', notified: '📩 أُشعر صاحب السيارة', confirmed: '✅ مؤكّد', cancelled: '❌ ملغى' };

// عرض عام للسيارة — بلا رقم صاحبها (وساطة محمية)
const publicOffer = o => ({
  id: o.id, code: o.code, wilaya: o.wilaya, daira: o.daira, commune: o.commune,
  owner_label: String(o.owner_name || '').trim().split(/\s+/)[0] || 'صاحب السيارة',
  car_type: o.car_type, car_model: o.car_model, depart_place: o.depart_place, depart_time: o.depart_time,
  price_dzd: o.price_dzd, smoking: o.smoking, music: o.music, ac: o.ac, created_at: o.created_at,
  coverage_mode: o.coverage_mode || 'all', covered_wilayas: o.covered_wilayas || null
});

async function taxiWilayas() { return json({ wilayas: WILAYAS_58 }); }

// 💰 إعدادات «العربون المحفوظ في مقر Theniet Go (ماتن)» لرحلات سيارات الأجرة عبر الولايات
function taxiDepositCfg(S) {
  // 💳 زرّ التبديل في لوحة الإدارة: 0 = إلغاء العربون (حجز بدون عربون) · 1 = تفعيل العربون الإجباري للرحلات البعيدة
  const enabled = ('taxi58_deposit_enabled' in S) ? !!num(S.taxi58_deposit_enabled) : true;
  const deposit = enabled ? Math.max(0, Math.floor(num(S.taxi58_deposit_dzd, 0))) : 0;
  const pct = Math.min(100, Math.max(0, num(S.taxi58_deposit_commission_pct, 0)));
  return { deposit, pct, enabled };
}

// ⏱/💼 إعدادات قاعدة الـ30 دقيقة + قفل عمولة C.Go لسيارات الأجرة عبر الولايات
function taxiDispatchCfg(S) {
  const dispatch = Math.max(60, Math.floor(num(S.taxi_dispatch_secs, 1800)));  // مهلة إسناد المدير العام (ثانية) — 1800 = 30 دقيقة
  const charge = Math.max(60, Math.floor(num(S.taxi_charge_secs, 1800)));      // مهلة شحن رصيد C.Go للسائق (ثانية) — 1800 = 30 دقيقة
  const pct = Math.min(100, Math.max(0, num(S.taxi_commission_pct, 10)));      // 💼 نسبة عمولة الرحلة على رصيد C.Go
  return { dispatch, charge, pct };
}

// 💼 عمولة الرحلة المستحقة على رصيد C.Go (تُطبَّق في الوضع المدفوع فقط)
const taxiCommissionDzd = (S, price) =>
  Math.max(0, Math.round(Math.max(0, Math.floor(num(price, 0))) * taxiDispatchCfg(S).pct / 100));

// 🌍 هل يغطّي عرض السائق هذه الولاية؟ (all = كل الولايات الـ58 · specific = قائمة الولايات المخدومة فقط)
function taxiOfferCovers(offer, wilaya) {
  if (!wilaya) return true;
  if (!offer) return false;
  if ((offer.coverage_mode || 'all') !== 'specific') return true;
  const list = String(offer.covered_wilayas || '').split(',').map(s => s.trim());
  return offer.wilaya === wilaya || list.includes(wilaya);
}

// 💳 هل اشتراك صاحب السيارة نشط؟ (إن كان نشطاً يُعفى من عمولة الرحلة)
const taxiSubActive = (offer, t = now()) => !!(offer && offer.sub_expires_at && Number(offer.sub_expires_at) > t);

// 💼 هل رصيد C.Go للسائق يكفي لتغطية عمولة الرحلة؟
const taxiBalanceOk = (offer, commission) =>
  Math.max(0, Math.floor(num(offer && offer.cgo_balance_dzd, 0))) >= Math.max(0, Math.floor(num(commission, 0)));

const TX_DISPATCH_AR = { admin_window: '⏳ عند المدير العام', assigned: '✅ مُسنَد لسائق', awaiting_charge: '💼 بانتظار شحن عمولة C.Go', cancelled: '❌ ملغى', expired: '⌛ منتهٍ' };

// 🚕 إسناد الطلب لسائق محدّد: يفحص اشتراكه/رصيده في C.Go (الوضع المدفوع) ثم يفتح الطلب أو يقفله بانتظار الشحن
//    Visa return: { state, commission, commStatus, chargeDeadline, offer }
async function taxiAssignTo(env, bk, offer, { auto = false } = {}) {
  if (!offer) throw bad('السائق غير متاح', 404);
  const S = await getSettings(env);
  const t = now();
  const paidMode = !freeFor(S, 'taxi');                   // 💼 قفل العمولة يُطبَّق في الوضع المدفوع (الاشتراكات) فقط
  const commission = paidMode ? taxiCommissionDzd(S, bk.price_dzd) : 0;
  // 🔄 عند تغيير السائق: إن كانت العمولة قد خُصمت سابقاً من سائق آخر تُردّ إليه قبل خصمها من السائق الجديد
  if (paidMode && bk.commission_status === 'paid' && bk.assigned_offer_id && Number(bk.assigned_offer_id) !== Number(offer.id)) {
    const refund = Math.max(0, Math.floor(num(bk.commission_dzd, 0)));
    if (refund > 0) await env.DB.prepare('UPDATE vtc_offers SET cgo_balance_dzd = cgo_balance_dzd + ? WHERE id=?').bind(refund, bk.assigned_offer_id).run().catch(() => {});
  }
  let state = 'assigned', commStatus = paidMode ? 'none' : 'none', chargeDeadline = null;
  if (paidMode && commission > 0) {
    if (taxiSubActive(offer, t)) {
      commStatus = 'sub';                                 // 💳 اشتراك نشط ⇒ عمولة مغطّاة
    } else if (taxiBalanceOk(offer, commission)) {
      await env.DB.prepare('UPDATE vtc_offers SET cgo_balance_dzd = MAX(0, cgo_balance_dzd - ?) WHERE id=?').bind(commission, offer.id).run();
      commStatus = 'paid';                                // 💼 خُصمت العمولة من رصيد C.Go
    } else {
      state = 'awaiting_charge'; commStatus = 'locked';   // 💼 رصيد غير كافٍ ⇒ قفل الطلب ورقم الزبون مخفي
      chargeDeadline = t + taxiDispatchCfg(S).charge;
    }
  }
  await env.DB.prepare(
    `UPDATE vtc_offer_bookings SET offer_id=?, assigned_offer_id=?, assigned_at=?, auto_assigned=?,
       dispatch_state=?, commission_dzd=?, commission_status=?, charge_deadline=?, status='notified', notified_at=COALESCE(notified_at,?)
     WHERE id=?`
  ).bind(offer.id, offer.id, t, auto ? 1 : 0, state, commission, commStatus, chargeDeadline, t, bk.id).run();
  const r = { state, commission, commStatus, chargeDeadline, offer };
  await taxiNotifyAssign(env, { ...bk, offer_id: offer.id, dispatch_state: state, commission_dzd: commission, commission_status: commStatus }, offer, r, auto);
  return r;
}

// 📩 إشعار المدير العام + صاحب السيارة بعملية الإسناد (مع إخفاء رقم الزبون عن السائق عند قفل C.Go)
async function taxiNotifyAssign(env, bk, offer, r, auto) {
  const locked = r.state === 'awaiting_charge';
  const mins = Math.floor((r.chargeDeadline ? r.chargeDeadline - now() : 0) / 60);
  try {
    await botSend(env, 'admin', [
      (auto ? '🤖 <b>إسناد تلقائي لرحلة سيارات الأجرة ' : '🚕 <b>إسناد رحلة سيارات الأجرة ') + esc(bk.ref) + '</b>',
      '🗺 ' + esc(bk.wilaya || '') + (bk.daira ? ' — ' + esc(bk.daira) : ''),
      '🚕 ' + esc([offer.car_type, offer.car_model].filter(Boolean).join(' ') || 'سيارة أجرة') + ' — ' + esc(offer.code || ''),
      '👤 السائق: ' + esc(offer.owner_name || '—') + ' — ' + intl(offer.owner_phone),
      '👤 الزبون: ' + esc(bk.customer_name) + ' — ' + intl(bk.customer_phone),
      '💰 ' + money(bk.price_dzd) + (r.commission > 0 ? ' · عمولة الرحلة C.Go: ' + money(r.commission) : ''),
      locked
        ? '💼 رصيد C.Go للسائق غير كافٍ — الطلب مقيد لديك ولم يُكشف رقم الزبون للسائق. مهلة الشحن ' + mins + ' دقيقة ثم يُحوَّل تلقائياً لسائق آخر.'
        : (auto ? '🤖 انقضت مهلة المدير العام (30 دقيقة) فنُقل الطلب تلقائياً لهذا السائق.'
                : '✅ أُسنِد الطلب لهذا السائق' + (r.commStatus === 'sub' ? ' (اشتراكه نشط — عمولة مغطّاة)' : r.commStatus === 'paid' ? ' (خُصمت عمولة C.Go)' : '') + '.')
    ].join('\n')).catch(() => {});
  } catch (e) { console.log('taxiNotifyAssign admin', e.message); }
  if (offer.telegram_chat_id && (await tgConfigured(env))) {
    const body = locked
      ? '⚠️ <b>رحلة جديدة عبر الولايات ' + esc(bk.ref) + '</b>\nرصيدك في C.Go غير كافٍ لدفع العمولة (' + money(r.commission) + ')\nلديك ' + mins + ' دقيقة للشحن وتأكيد الطلب وإلا ستُحوّل الرحلة تلقائياً لسائق آخر.\nافتح بوابة صاحب السيارة للتأكيد.'
      : '🚖 <b>رحلة جديدة أُسنِدت إليك ' + esc(bk.ref) + '</b>\n👤 ' + esc(bk.customer_name) + ' — ' + intl(bk.customer_phone) + '\n💰 ' + money(bk.price_dzd);
    await tg(env, 'sendMessage', { chat_id: offer.telegram_chat_id, parse_mode: 'HTML', text: body }).catch(() => {});
  }
}

// 🤖 اختيار سائق تلقائي يغطّي الولاية (يفضّل صاحب العرض المطلوب أولاً) — يتحقّق من كفاية رصيد C.Go/الاشتراك
async function taxiPickDriver(env, bk, S, excludeIds = []) {
  const paidMode = !freeFor(S, 'taxi');
  const commission = paidMode ? taxiCommissionDzd(S, bk.price_dzd) : 0;
  const rows = (await env.DB.prepare(
    `SELECT * FROM vtc_offers WHERE active=1 AND (wilaya=? OR coverage_mode IS NULL OR coverage_mode='all'
       OR (','||COALESCE(covered_wilayas,'')||',' LIKE ?)) ORDER BY (id=?) DESC, id ASC LIMIT 100`
  ).bind(bk.wilaya || '', '%,' + (bk.wilaya || '') + ',%', Number(bk.assigned_offer_id || bk.offer_id) || 0).all()).results || [];
  const excl = new Set(excludeIds.map(Number));
  const candidates = rows.filter(o => !excl.has(Number(o.id)) && taxiOfferCovers(o, bk.wilaya));
  if (!candidates.length) return null;
  if (!paidMode || commission <= 0) return candidates[0];
  // 💼 في الوضع المدفوع يُرجَّح سائق رصيده/اشتراكه يغطّي العمولة أولاً
  const ready = candidates.find(o => taxiSubActive(o) || taxiBalanceOk(o, commission));
  return ready || candidates[0];
}

// ⏱/💼 مهمة دورية: (1) تحويل طلبات انتهت مهلة المدير العام (30 دقيقة) لسائق تلقائياً
//                    (2) إعادة تحويل الرحلات التي انتهت مهلة شحن عمولة C.Go لسائق آخر
async function taxiDispatchSweep(env) {
  const t = now();
  const S = await getSettings(env);
  let n = 0;
  // (1) انتهت مهلة المدير العام ⇒ إسناد تلقائي للسائق
  const due = (await env.DB.prepare(
    `SELECT * FROM vtc_offer_bookings
      WHERE dispatch_state='admin_window' AND status='pending' AND dispatch_deadline IS NOT NULL AND dispatch_deadline<=?
      ORDER BY id LIMIT 30`).bind(t).all()).results || [];
  for (const bk of due) {
    const off = await taxiPickDriver(env, bk, S);
    if (!off) continue;                                  // لا سائق متاح ⇒ يبقى بانتظار المدير
    try { await taxiAssignTo(env, bk, off, { auto: true }); n++; }
    catch (e) { console.log('taxiDispatchSweep assign', e.message); }
  }
  // (2) الرحلات المقفلة بانتظار عمولة C.Go: تُفتح تلقائياً إن شُحن الرصيد، وتُحوَّل لسائق آخر إن انتهت المهلة
  const lockedRows = (await env.DB.prepare(
    `SELECT * FROM vtc_offer_bookings WHERE dispatch_state='awaiting_charge' ORDER BY id LIMIT 60`).all()).results || [];
  for (const bk of lockedRows) {
    const off = bk.assigned_offer_id
      ? await env.DB.prepare('SELECT * FROM vtc_offers WHERE id=?').bind(bk.assigned_offer_id).first()
      : null;
    const commission = Math.max(0, Math.floor(num(bk.commission_dzd, 0)));
    const subOk = taxiSubActive(off);
    // (2-أ) شُحن الرصيد أو اشتراكه صار نشطاً ⇒ تُخصم العمولة ويُفتح الطلب تلقائياً
    if (off && (subOk || taxiBalanceOk(off, commission))) {
      try {
        if (!subOk) await env.DB.prepare('UPDATE vtc_offers SET cgo_balance_dzd = MAX(0, cgo_balance_dzd - ?) WHERE id=?').bind(commission, off.id).run();
        await env.DB.prepare(
          `UPDATE vtc_offer_bookings SET dispatch_state='assigned', commission_status=?, charge_deadline=NULL, status='notified', notified_at=COALESCE(notified_at,?) WHERE id=?`
        ).bind(subOk ? 'sub' : 'paid', t, bk.id).run();
        await botSend(env, 'admin', `✅ <b>فُتح طلب سيارات الأجرة ${esc(bk.ref)}</b> تلقائياً بعد تسوية عمولة C.Go لصاحب السيارة ${esc(off.owner_name || '')}.`).catch(() => {});
        n++;
      } catch (e) { console.log('taxiDispatchSweep open', e.message); }
      continue;
    }
    // (2-ب) انتهت مهلة الشحن دون تسوية ⇒ يُحوَّل الطلب لسائق آخر يغطّي نفس الولاية
    if (bk.charge_deadline && Number(bk.charge_deadline) <= t) {
      const alt = await taxiPickDriver(env, bk, S, [bk.assigned_offer_id]);
      if (!alt) {
        // لا سائق بديل: أرجعه لمهلة المدير العام مرة أخرى حتى يتدخّل يدوياً
        await env.DB.prepare(
          `UPDATE vtc_offer_bookings SET dispatch_state='admin_window', dispatch_deadline=?, charge_deadline=NULL, commission_status='none', status='pending' WHERE id=?`
        ).bind(t + taxiDispatchCfg(S).dispatch, bk.id).run().catch(() => {});
        continue;
      }
      try {
        await botSend(env, 'admin', `🔄 <b>تحويل رحلة سيارات الأجرة ${esc(bk.ref)}</b>\nانتهت مهلة شحن عمولة C.Go للسائق السابق — حُوّلت تلقائياً لسائق آخر يغطّي ${esc(bk.wilaya || '')}.`).catch(() => {});
        await taxiAssignTo(env, bk, alt, { auto: true }); n++;
      } catch (e) { console.log('taxiDispatchSweep charge', e.message); }
    }
  }
  return n;
}

async function vtcOffersPublic(req, env, url) {
  const S = await getSettings(env);
  const { deposit, enabled } = taxiDepositCfg(S);
  const wilaya = String(url.searchParams.get('wilaya') || '').trim();
  const daira = String(url.searchParams.get('daira') || '').trim();
  let sql = 'SELECT * FROM vtc_offers WHERE active=1';
  const binds = [];
  if (wilaya) {
    // 📍 فلترة نطاق عمل السائق: يظهر العرض لزبائن وجهة معيّنة إذا كانت وجهة العرض نفسها،
    //    أو كان السائق يعمل على جميع الولايات الـ58، أو كانت هذه الولاية ضمن الولايات التي يخدمها.
    sql += " AND (wilaya=? OR coverage_mode IS NULL OR coverage_mode='all' OR (','||COALESCE(covered_wilayas,'')||',' LIKE ?))";
    binds.push(wilaya, '%,' + wilaya + ',%');
  }
  if (daira) { sql += ' AND (daira LIKE ? OR commune LIKE ?)'; binds.push('%' + daira + '%', '%' + daira + '%'); }
  sql += ' ORDER BY id DESC LIMIT 200';
  const rows = (await env.DB.prepare(sql).bind(...binds).all()).results || [];
  return json({ offers: rows.map(publicOffer), total: rows.length, deposit_dzd: deposit, deposit_enabled: enabled });
}

async function vtcOfferBook(req, env) {
  if (!(await limit(env, 'txb:' + ipOf(req), 6, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60), phone = normPhone(b.phone);
  if (name.length < 2 || !phone) throw bad('اكتب اسمك ولقبك ورقم هاتفك');
  await blockGuard(env, phone); // 🚫 فحص الحظر الشامل قبل قبول حجز سيارة الأجرة
  const mode = TAXI_TRIP_AR[b.trip_mode] ? b.trip_mode : 'oneway';
  const stop = mode === 'stopover' ? String(b.stopover_wilaya || '').trim().slice(0, 60) : null;
  if (mode === 'stopover' && !stop) throw bad('اكتب اسم الولاية التي ستتوقف فيها بالطريق');
  const off = await env.DB.prepare('SELECT * FROM vtc_offers WHERE id=? AND active=1').bind(Number(b.offer_id)).first();
  if (!off) throw bad('هذه السيارة لم تعد متاحة', 404);
  const ref = 'TXB-' + randHex(4).toUpperCase();
  const ts = now();
  // 💰 العربون المحفوظ في مقر Theniet Go (ماتن): يُسجّل محفوظاً مع الحجز إن كان النظام مفعّلاً
  const { deposit: depCfg } = taxiDepositCfg(await getSettings(env));
  const depDzd = depCfg > 0 ? depCfg : 0;
  const depStatus = depDzd > 0 ? 'held' : 'none';
  // ⏱ قاعدة الـ30 دقيقة: الطلب يصل المدير العام/الأدمن أولاً ثم يُسنَد يدوياً أو تلقائياً بعد انقضاء المهلة
  const dcfg = taxiDispatchCfg(await getSettings(env));
  const dispatchDeadline = ts + dcfg.dispatch;
  await env.DB.prepare(
    `INSERT INTO vtc_offer_bookings(ref,offer_id,wilaya,daira,trip_mode,stopover_wilaya,customer_name,customer_phone,price_dzd,status,deposit_dzd,deposit_status,dispatch_state,dispatch_deadline,commission_status,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(ref, off.id, off.wilaya, off.daira, mode, stop, name, phone, off.price_dzd, 'pending', depDzd, depStatus, 'admin_window', dispatchDeadline, 'none', ts).run();
  // 🚨 الحجز يصل للإدارة أولاً (وسيط حصري) — دون كشف أي رقم — مع عدّاد 30 دقيقة للإسناد
  await botSend(env, 'admin', [
    '🚖 <b>حجز سيارة أجرة عبر الولايات ' + esc(ref) + '</b>',
    '🗺 ' + esc(off.wilaya) + (off.daira ? ' — ' + esc(off.daira) : ''),
    '🚕 ' + esc([off.car_type, off.car_model].filter(Boolean).join(' ') || 'سيارة أجرة'),
    '🧭 ' + TAXI_TRIP_AR[mode] + (stop ? ' — توقف في: ' + esc(stop) : ''),
    '📍 الانطلاق: ' + esc(off.depart_place || 'ثنية الحد') + (off.depart_time ? ' — ⏰ ' + esc(off.depart_time) : ''),
    '🚬 ' + (off.smoking === 'yes' ? 'التدخين مسموح' : 'التدخين ممنوع') + ' — 🎵 ' + (off.music === 'calm' ? 'الموسيقى مسموحة' : 'بدون موسيقى') + ' — ❄️ ' + (off.ac ? 'مكيّف' : 'بدون مكيّف'),
    '👤 الزبون: ' + esc(name) + ' — ' + intl(phone),
    '💰 ' + money(off.price_dzd),
    (depDzd > 0 ? '💰 عربون محفوظ في مقر Theniet Go (ماتن): ' + money(depDzd) : ''),
    '⏱ <b>لديك ' + mmss(dcfg.dispatch) + ' دقيقة</b> لإسناد الطلب لسائق يدوياً من لوحة الإدارة (زرّ 🚕 إسناد لسائق) — وبعدها يُحوَّل تلقائياً لأحد أصحاب سيارات الأجرة النشطين الذين يغطّون الولاية.'
  ].filter(Boolean).join('\n')).catch(() => {});
  return json({ ok: true, ref, offer: publicOffer(off), trip_mode: mode, trip_ar: TAXI_TRIP_AR[mode], price_dzd: off.price_dzd, deposit_dzd: depDzd, dispatch_secs: dcfg.dispatch, dispatch_deadline: dispatchDeadline }, 201);
}

// بوابة صاحب سيارة الأجرة (يتعرّف برقم هاتفه): عرضاته + الحجوزات المؤكّدة له + محفظته C.Go
async function taxiOwnerData(env, phone) {
  const p = normPhone(phone);
  if (!p) throw bad('رقم هاتف غير صالح');
  const S = await getSettings(env);
  const t = now();
  const offers = (await env.DB.prepare('SELECT * FROM vtc_offers WHERE owner_phone=? ORDER BY id DESC LIMIT 50').bind(p).all()).results || [];
  const ids = offers.map(o => o.id);
  let bookings = [];
  if (ids.length) {
    const ph = ids.map(() => '?').join(',');
    bookings = (await env.DB.prepare(
      `SELECT b.*, o.car_type, o.car_model FROM vtc_offer_bookings b LEFT JOIN vtc_offers o ON o.id=b.offer_id
        WHERE b.offer_id IN (${ph}) AND b.status IN ('notified','confirmed') ORDER BY b.id DESC LIMIT 40`).bind(...ids).all()).results || [];
  }
  const paidMode = !freeFor(S, 'taxi');
  // 🤝 بيانات «سلفلي» لصاحب سيارة الأجرة (سلفة C.Go فورية تُسجَّل ديناً — ممنوعة إن وُجد دين سابق غير مسدّد)
  const pd = await env.DB.prepare('SELECT debt_dzd FROM partner_debts WHERE phone=?').bind(p).first();
  const pDebt = Math.max(0, Math.floor(num(pd ? pd.debt_dzd : 0, 0)));
  const salefniDzd = Math.max(0, Math.floor(num(S.salefni_amount_dzd, 100)));
  return json({
    owner_phone: p,
    paid_mode: paidMode ? 1 : 0,
    wallet: {
      cgo_balance_dzd: Math.max(0, Math.floor(num(offers[0] && offers[0].cgo_balance_dzd, 0))),
      sub_expires_at: (offers[0] && offers[0].sub_expires_at) || null,
      sub_active: taxiSubActive(offers[0], t) ? 1 : 0,
      commission_pct: taxiDispatchCfg(S).pct,
      debt_dzd: pDebt,
      salefni_dzd: salefniDzd,
      can_salefni: paidMode && pDebt === 0 ? 1 : 0
    },
    offers: offers.map(o => ({ ...publicOffer(o), active: o.active, wallet_balance_dzd: Math.max(0, Math.floor(num(o.cgo_balance_dzd, 0))), sub_expires_at: o.sub_expires_at || null, sub_active: taxiSubActive(o, t) ? 1 : 0 })),
    bookings: bookings.map(b => {
      // 💼 في الوضع المدفوع: يبقى رقم الزبون مخفياً عن السائق حتى تسوية عمولة C.Go
      const locked = b.dispatch_state === 'awaiting_charge' || b.commission_status === 'locked';
      return {
        id: b.id, ref: b.ref, wilaya: b.wilaya, daira: b.daira, trip_ar: TAXI_TRIP_AR[b.trip_mode], stopover_wilaya: b.stopover_wilaya,
        customer_name: b.customer_name, customer_phone: locked ? null : b.customer_phone, phone_locked: locked ? 1 : 0,
        price_dzd: b.price_dzd, status: b.status,
        dispatch_state: b.dispatch_state || 'admin_window', auto_assigned: b.auto_assigned || 0,
        commission_dzd: b.commission_dzd || 0, commission_status: b.commission_status || 'none',
        charge_deadline: b.charge_deadline || null, charge_secs_left: b.charge_deadline ? Math.max(0, Number(b.charge_deadline) - t) : 0,
        deposit_dzd: b.deposit_dzd || 0, deposit_status: b.deposit_status || 'none',
        customer_remaining_dzd: b.customer_remaining_dzd || 0, driver_dues_dzd: b.driver_dues_dzd || 0
      };
    })
  });
}

// ✅ صاحب السيارة يشحن/يؤكّد عمولة C.Go لتُفتح له بيانات الزبون (خلال مهلة الشحن)
async function taxiOwnerAccept(req, env) {
  const b = await req.json().catch(() => ({}));
  const p = normPhone(b.phone);
  if (!p) throw bad('رقم غير صالح');
  const bk = await env.DB.prepare('SELECT * FROM vtc_offer_bookings WHERE id=?').bind(Number(b.id)).first();
  if (!bk) throw bad('الحجز غير موجود', 404);
  const off = bk.assigned_offer_id ? await env.DB.prepare('SELECT * FROM vtc_offers WHERE id=?').bind(bk.assigned_offer_id).first()
    : (bk.offer_id ? await env.DB.prepare('SELECT * FROM vtc_offers WHERE id=?').bind(bk.offer_id).first() : null);
  if (!off || off.owner_phone !== p) throw bad('هذا الحجز ليس لك', 403);
  if (bk.dispatch_state !== 'awaiting_charge') return json({ ok: true, opened: 1, dispatch_state: bk.dispatch_state, customer_phone: bk.customer_phone });
  const S = await getSettings(env);
  const commission = Math.max(0, Math.floor(num(bk.commission_dzd, 0)));
  const t = now();
  const subOk = taxiSubActive(off, t);
  if (!subOk && !taxiBalanceOk(off, commission)) {
    const left = bk.charge_deadline ? Math.max(0, Number(bk.charge_deadline) - t) : 0;
    throw bad('⚠️ رصيد C.Go غير كافٍ بعد لدفع العمولة (' + money(commission) + '). تبقّى لك ' + mmss(left) + ' للشحن — راجع مقر Theniet Go للشحن ثم أعد المحاولة.', 402);
  }
  if (!subOk) {
    await env.DB.prepare('UPDATE vtc_offers SET cgo_balance_dzd = MAX(0, cgo_balance_dzd - ?) WHERE id=?').bind(commission, off.id).run();
  }
  await env.DB.prepare(
    `UPDATE vtc_offer_bookings SET dispatch_state='assigned', commission_status=?, charge_deadline=NULL, status='notified', notified_at=COALESCE(notified_at,?) WHERE id=?`
  ).bind(subOk ? 'sub' : 'paid', t, bk.id).run();
  await botSend(env, 'admin', [
    '✅ <b>أكّد السائق رحلة سيارات الأجرة ' + esc(bk.ref) + '</b> بعد تسوية عمولة C.Go.',
    '👤 السائق: ' + esc(off.owner_name || '') + ' — ' + intl(off.owner_phone),
    '👤 الزبون: ' + esc(bk.customer_name) + ' — ' + intl(bk.customer_phone),
    (subOk ? '💳 اشتراكه نشط — عمولة مغطّاة.' : '💼 خُصمت العمولة (' + money(commission) + ') من رصيد C.Go.')
  ].join('\n')).catch(() => {});
  return json({ ok: true, opened: 1, dispatch_state: 'assigned', commission_status: subOk ? 'sub' : 'paid', commission_dzd: commission, customer_phone: bk.customer_phone });
}

// ✅ تأكيد صاحب السيارة: حضر الزبون وتمّت الرحلة — خصم العربون من السعر وحساب المتبقي والمستحقات
async function taxiOwnerBookingDone(req, env) {
  const b = await req.json().catch(() => ({}));
  const p = normPhone(b.phone);
  if (!p) throw bad('رقم غير صالح');
  const bk = await env.DB.prepare('SELECT * FROM vtc_offer_bookings WHERE id=?').bind(Number(b.id)).first();
  if (!bk) throw bad('الحجز غير موجود', 404);
  const off = bk.offer_id ? await env.DB.prepare('SELECT owner_phone FROM vtc_offers WHERE id=?').bind(bk.offer_id).first() : null;
  if (!off || off.owner_phone !== p) throw bad('هذا الحجز ليس لك', 403);
  if (bk.deposit_status !== 'held') throw bad('لا يوجد عربون محفوظ مؤهّل للتسوية لهذا الحجز');
  const { pct } = taxiDepositCfg(await getSettings(env));
  const dep = Math.max(0, Math.floor(num(bk.deposit_dzd, 0)));
  const commission = Math.round(dep * pct / 100);
  const driverDues = Math.max(0, dep - commission);
  const remaining = Math.max(0, Math.floor(num(bk.price_dzd, 0)) - dep);
  const t = now();
  await env.DB.prepare(
    `UPDATE vtc_offer_bookings SET deposit_status='completed', deposit_commission_dzd=?, driver_dues_dzd=?, customer_remaining_dzd=?, deposit_decided_at=? WHERE id=?`)
    .bind(commission, driverDues, remaining, t, bk.id).run();
  await botSend(env, 'admin', [
    '✅ <b>تمّت الرحلة — سيارات الأجرة عبر الولايات ' + esc(bk.ref) + '</b>',
    '👤 ' + esc(bk.customer_name) + ' — ' + intl(bk.customer_phone),
    '💰 السعر الإجمالي: ' + money(bk.price_dzd),
    '💵 العربون المحفوظ في المقر: ' + money(dep),
    '🧾 المتبقي على الزبون لصاحب السيارة: ' + money(remaining),
    '💰 مستحقات السائق في مقر Theniet Go (ماتن) بعد عمولة ' + pct + '%: ' + money(driverDues),
    '📩 سلّم المستحقات نقداً في المقر ثم اضغط «💵 تم تسليم العربون للسائق في المقر».'
  ].join('\n')).catch(() => {});
  return json({ ok: true, deposit_dzd: dep, deposit_status: 'completed', commission_dzd: commission, driver_dues_dzd: driverDues, customer_remaining_dzd: remaining });
}

// ❌ إبلاغ صاحب السيارة بعدم حضور الزبون — ينتظر تأكيد المدير العام في لوحة الإدارة
async function taxiOwnerBookingNoshow(req, env) {
  const b = await req.json().catch(() => ({}));
  const p = normPhone(b.phone);
  if (!p) throw bad('رقم غير صالح');
  const bk = await env.DB.prepare('SELECT * FROM vtc_offer_bookings WHERE id=?').bind(Number(b.id)).first();
  if (!bk) throw bad('الحجز غير موجود', 404);
  const off = bk.offer_id ? await env.DB.prepare('SELECT owner_phone FROM vtc_offers WHERE id=?').bind(bk.offer_id).first() : null;
  if (!off || off.owner_phone !== p) throw bad('هذا الحجز ليس لك', 403);
  if (bk.deposit_status !== 'held') throw bad('لا يوجد عربون محفوظ مؤهّل لهذا الحجز');
  const dep = Math.max(0, Math.floor(num(bk.deposit_dzd, 0)));
  await env.DB.prepare(`UPDATE vtc_offer_bookings SET deposit_status='noshow_reported' WHERE id=?`).bind(bk.id).run();
  await botSend(env, 'admin', [
    '⚠️ <b>إبلاغ بعدم حضور الزبون — ' + esc(bk.ref) + '</b>',
    '👤 ' + esc(bk.customer_name) + ' — ' + intl(bk.customer_phone),
    '💰 العربون المحفوظ في المقر: ' + money(dep),
    '📩 اضغط «✅ تأكيد إخلاف الموعد» في لوحة الإدارة لتسجيل كامل العربون تعويضاً للسائق وحظر الزبون تلقائياً.'
  ].join('\n')).catch(() => {});
  return json({ ok: true, deposit_status: 'noshow_reported' });
}

async function taxiOwnerSave(req, env) {
  if (!(await limit(env, 'txs:' + ipOf(req), 20, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const p = normPhone(b.phone);
  if (!p) throw bad('اكتب رقم هاتفك');
  const name = String(b.name || '').trim().slice(0, 60);
  if (name.length < 2) throw bad('اكتب اسمك ولقبك');
  const wilaya = String(b.wilaya || '').trim().slice(0, 40);
  if (!WILAYAS_58.includes(wilaya)) throw bad('اختر الولاية من قائمة الولايات الـ 58');
  const daira = String(b.daira || '').trim().slice(0, 60) || null;
  const commune = String(b.commune || '').trim().slice(0, 60) || null;
  const car_type = String(b.car_type || '').trim().slice(0, 40) || null;
  const car_model = String(b.car_model || '').trim().slice(0, 60) || null;
  const depart_place = String(b.depart_place || '').trim().slice(0, 120) || null;
  const depart_time = String(b.depart_time || '').trim().slice(0, 40) || null;
  const price = Math.min(1e7, Math.max(0, Math.floor(num(b.price_dzd, 0))));
  const smoking = b.smoking === 'yes' ? 'yes' : 'no';
  const music = b.music === 'calm' ? 'calm' : 'none';
  const ac = b.ac ? 1 : 0;
  // 📍 نطاق عمل السائق: all = كل الولايات الـ58 · specific = ولايات محددة فقط
  const coverage_mode = b.coverage_mode === 'specific' ? 'specific' : 'all';
  let covered = Array.isArray(b.covered_wilayas) ? b.covered_wilayas : String(b.covered_wilayas || '').split(',');
  covered = covered.map(w => String(w || '').trim()).filter(w => WILAYAS_58.includes(w));
  const covered_wilayas = coverage_mode === 'specific' ? [...new Set(covered)].join(',') : null;
  if (coverage_mode === 'specific' && !covered_wilayas) throw bad('اختر ولاية واحدة على الأقل تخدمها');
  const id = Number(b.id) || 0;
  if (id) {
    const own = await env.DB.prepare('SELECT owner_phone FROM vtc_offers WHERE id=?').bind(id).first();
    if (!own || own.owner_phone !== p) throw bad('هذا العرض ليس لك', 403);
    await env.DB.prepare(
      `UPDATE vtc_offers SET owner_name=?,wilaya=?,daira=?,commune=?,car_type=?,car_model=?,depart_place=?,depart_time=?,price_dzd=?,smoking=?,music=?,ac=?,coverage_mode=?,covered_wilayas=? WHERE id=?`)
      .bind(name, wilaya, daira, commune, car_type, car_model, depart_place, depart_time, price, smoking, music, ac, coverage_mode, covered_wilayas, id).run();
    return json({ ok: true, id });
  }
  const code = await genCode(env, 'vtc_offers', 'TXO');
  const r = await env.DB.prepare(
    `INSERT INTO vtc_offers(code,owner_name,owner_phone,wilaya,daira,commune,car_type,car_model,depart_place,depart_time,price_dzd,smoking,music,ac,coverage_mode,covered_wilayas,active,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(code, name, p, wilaya, daira, commune, car_type, car_model, depart_place, depart_time, price, smoking, music, ac, coverage_mode, covered_wilayas, 1, now()).run();
  await botSend(env, 'admin', `🚖 <b>عرض سيارة أجرة جديد ${esc(code)}</b>\n👤 ${esc(name)} — ${intl(p)}\n🗺 ${esc(wilaya)}${daira ? ' — ' + esc(daira) : ''}\n🚕 ${esc([car_type, car_model].filter(Boolean).join(' ') || '—')}\n💰 ${money(price)}\n${coverage_mode === 'specific' ? '📍 ولايات محددة: ' + esc(covered_wilayas) : '🌍 جميع الولايات الـ58'}\n🚬 ${smoking === 'yes' ? 'مسموح' : 'ممنوع'} · 🎵 ${music === 'calm' ? 'مسموحة' : 'بدون'} · ❄️ ${ac ? 'مكيّف' : 'بدون'}`).catch(() => {});
  return json({ ok: true, id: r.meta.last_row_id, code }, 201);
}

async function taxiOwnerToggle(req, env) {
  const b = await req.json().catch(() => ({}));
  const p = normPhone(b.phone);
  if (!p) throw bad('رقم غير صالح');
  const o = await env.DB.prepare('SELECT * FROM vtc_offers WHERE id=?').bind(Number(b.id)).first();
  if (!o || o.owner_phone !== p) throw bad('هذا العرض ليس لك', 403);
  const nv = o.active ? 0 : 1;
  await env.DB.prepare('UPDATE vtc_offers SET active=? WHERE id=?').bind(nv, o.id).run();
  return json({ ok: true, active: nv });
}

async function taxiOwnerDelete(req, env) {
  const b = await req.json().catch(() => ({}));
  const p = normPhone(b.phone);
  if (!p) throw bad('رقم غير صالح');
  const o = await env.DB.prepare('SELECT * FROM vtc_offers WHERE id=?').bind(Number(b.id)).first();
  if (!o || o.owner_phone !== p) throw bad('هذا العرض ليس لك', 403);
  await env.DB.prepare('DELETE FROM vtc_offers WHERE id=?').bind(o.id).run();
  return json({ ok: true });
}

async function adminVtcOffers(env) {
  const S = await getSettings(env);
  const t = now();
  const dcfg = taxiDispatchCfg(S);
  const offers = (await env.DB.prepare('SELECT * FROM vtc_offers ORDER BY id DESC LIMIT 200').all()).results || [];
  const bookings = (await env.DB.prepare(
    `SELECT b.*, o.owner_name, o.owner_phone, o.car_type, o.car_model, o.telegram_chat_id, o.code AS offer_code
       FROM vtc_offer_bookings b LEFT JOIN vtc_offers o ON o.id=b.offer_id ORDER BY b.id DESC LIMIT 100`).all()).results || [];
  return json({
    offers: offers.map(o => ({ ...o, sub_active: taxiSubActive(o, t) ? 1 : 0, wallet_balance_dzd: Math.max(0, Math.floor(num(o.cgo_balance_dzd, 0))) })),
    bookings: bookings.map(b => ({ ...b, dispatch_left: b.dispatch_deadline ? Math.max(0, Number(b.dispatch_deadline) - t) : 0, charge_left: b.charge_deadline ? Math.max(0, Number(b.charge_deadline) - t) : 0 })),
    dispatch_secs: dcfg.dispatch, charge_secs: dcfg.charge, commission_pct: dcfg.pct,
    free_mode: num(S.free_mode) ? 1 : 0
  });
}

// 🚕 إسناد الطلب لسائق محدّد يدوياً (خلال مهلة المدير العام) أو 🔄 تغيير السائق المكلّف
async function adminVtcOfferAssign(req, env, id) {
  const b = await req.json().catch(() => ({}));
  const bk = await env.DB.prepare('SELECT * FROM vtc_offer_bookings WHERE id=?').bind(Number(id)).first();
  if (!bk) throw bad('الحجز غير موجود', 404);
  const offerId = Number(b.offer_id);
  if (!offerId) throw bad('اختر السائق المكلّف بالرحلة');
  const off = await env.DB.prepare('SELECT * FROM vtc_offers WHERE id=? AND active=1').bind(offerId).first();
  if (!off) throw bad('السائق غير متاح (عرضه مخفي أو محذوف)', 404);
  const r = await taxiAssignTo(env, bk, off, { auto: false });
  return json({ ok: true, dispatch_state: r.state, commission_dzd: r.commission, commission_status: r.commStatus, charge_deadline: r.chargeDeadline, owner_phone: off.owner_phone, customer_phone: r.state === 'awaiting_charge' ? null : bk.customer_phone });
}

// 🗑️ حذف/إلغاء الطلبية نهائياً (صلاحية المدير العام)
async function adminVtcOfferDelete(req, env, id) {
  const bk = await env.DB.prepare('SELECT * FROM vtc_offer_bookings WHERE id=?').bind(Number(id)).first();
  if (!bk) throw bad('الحجز غير موجود', 404);
  await env.DB.prepare(`UPDATE vtc_offer_bookings SET status='cancelled', dispatch_state='cancelled', charge_deadline=NULL WHERE id=?`).bind(bk.id).run();
  await botSend(env, 'admin', `🗑️ <b>حذف/إلغاء طلبية سيارات الأجرة ${esc(bk.ref)}</b> نهائياً من لوحة المدير العام.\n👤 ${esc(bk.customer_name)} — ${intl(bk.customer_phone)}`).catch(() => {});
  return json({ ok: true });
}

// 💼 شحن رصيد C.Go لصاحب سيارة الأجرة (المدير العام) + تمديد/تفعيل اشتراكه
async function adminTaxiWalletAdjust(req, env) {
  const b = await req.json().catch(() => ({}));
  const offerId = Number(b.offer_id);
  const delta = Math.floor(num(b.amount_dzd, 0));
  if (!offerId) throw bad('حدّد صاحب السيارة');
  const off = await env.DB.prepare('SELECT * FROM vtc_offers WHERE id=?').bind(offerId).first();
  if (!off) throw bad('صاحب السيارة غير موجود', 404);
  const cur = Math.max(0, Math.floor(num(off.cgo_balance_dzd, 0)));
  const next = Math.max(0, cur + delta);
  const st = [env.DB.prepare('UPDATE vtc_offers SET cgo_balance_dzd=? WHERE id=?').bind(next, off.id)];
  let subExp = off.sub_expires_at || null;
  const months = Math.max(0, Math.floor(num(b.sub_months, 0)));
  if (months > 0) {
    const base = Math.max(now(), Number(off.sub_expires_at) || 0);
    subExp = base + months * 30 * 86400;
    st.push(env.DB.prepare('UPDATE vtc_offers SET sub_expires_at=? WHERE id=?').bind(subExp, off.id));
  }
  await env.DB.batch(st);
  await botSend(env, 'admin', `💼 <b>تعديل محفظة C.Go لصاحب سيارة أجرة</b>\n👤 ${esc(off.owner_name || '')} — ${esc(off.code || '')}\n${delta >= 0 ? '➕' : '➖'} ${money(Math.abs(delta))}\n💰 الرصيد الجديد: ${money(next)}${months > 0 ? '\n💳 فُعّل/مُدّد الاشتراك ' + months + ' شهر' : ''}`).catch(() => {});
  return json({ ok: true, cgo_balance_dzd: next, sub_expires_at: subExp });
}

// 📤 إرسال إشعار لصاحب السيارة بوجود زبون + إسناد الطلب له (وساطة الإدارة مع بوابة عمولة C.Go)
async function adminVtcOfferNotify(req, env, id) {
  const bk = await env.DB.prepare('SELECT * FROM vtc_offer_bookings WHERE id=?').bind(Number(id)).first();
  if (!bk) throw bad('الحجز غير موجود', 404);
  const off = bk.assigned_offer_id
    ? await env.DB.prepare('SELECT * FROM vtc_offers WHERE id=?').bind(bk.assigned_offer_id).first()
    : (bk.offer_id ? await env.DB.prepare('SELECT * FROM vtc_offers WHERE id=?').bind(bk.offer_id).first() : null);
  if (!off) throw bad('لا يوجد سائق مرتبط بهذا الحجز — استخدم زرّ 🚕 إسناد لسائق لاختيار السائق', 404);
  // 🚕 إسناد رسمي مع بوابة عمولة C.Go (تخصم تلقائياً إن كفى الرصيد، وإلا تُقفل الطلب وتُخفي الرقم عن السائق)
  const r = await taxiAssignTo(env, bk, off, { auto: false });
  const locked = r.state === 'awaiting_charge';
  const info =
    '🚖 طلب زبون جديد عبر منصة Theniet Go\n' +
    '🎫 ' + bk.ref + '\n' +
    '🗺 ' + (bk.wilaya || '') + (bk.daira ? ' — ' + bk.daira : '') + '\n' +
    '🧭 ' + (TAXI_TRIP_AR[bk.trip_mode] || bk.trip_mode) + (bk.stopover_wilaya ? ' — توقف في: ' + bk.stopover_wilaya : '') + '\n' +
    (locked ? '👤 زبون منصة Theniet Go (طلب ' + bk.ref + ')\n' : '👤 ' + bk.customer_name + '\n📞 ' + intl(bk.customer_phone) + '\n') +
    '💰 ' + money(bk.price_dzd) + '\n✅ أكّد الحجز مع الإدارة.';
  return json({
    ok: true, status: 'notified',
    dispatch_state: r.state, commission_dzd: r.commission, commission_status: r.commStatus, charge_deadline: r.chargeDeadline,
    owner_phone: off.owner_phone,
    customer_phone: locked ? null : bk.customer_phone,
    whatsapp_url: waLink(off.owner_phone, info)
  });
}

async function adminVtcOfferBookStatus(req, env, id, st) {
  if (st === 'confirm') {
    await env.DB.prepare(`UPDATE vtc_offer_bookings SET status='confirmed', confirmed_at=? WHERE id=? AND status IN ('pending','notified')`).bind(now(), Number(id)).run();
  } else {
    await env.DB.prepare(`UPDATE vtc_offer_bookings SET status='cancelled' WHERE id=? AND status IN ('pending','notified')`).bind(Number(id)).run();
  }
  return json({ ok: true });
}

// ✅ تأكيد إخلاف الموعد (المدير العام): كامل العربون تعويض مستحق للسائق + حظر الزبون غير الجاد تلقائياً
async function adminVtcOfferNoshowConfirm(env, id) {
  const bk = await env.DB.prepare('SELECT * FROM vtc_offer_bookings WHERE id=?').bind(Number(id)).first();
  if (!bk) throw bad('الحجز غير موجود', 404);
  if (bk.deposit_status !== 'noshow_reported') throw bad('لا يوجد إبلاغ بعدم حضور بانتظار التأكيد');
  const dep = Math.max(0, Math.floor(num(bk.deposit_dzd, 0)));
  const t = now();
  await env.DB.prepare(
    `UPDATE vtc_offer_bookings SET deposit_status='noshow', deposit_commission_dzd=0, driver_dues_dzd=?, customer_remaining_dzd=0, deposit_decided_at=? WHERE id=?`)
    .bind(dep, t, bk.id).run();
  // 🚫 حظر الزبون غير الجاد تلقائياً من كل الخدمات
  const phone = normPhone(bk.customer_phone);
  if (phone) {
    await env.DB.prepare(
      `INSERT INTO blocked_users(phone,reason,section,ref,active,created_at,updated_at) VALUES(?,?,?,?,1,?,?)
       ON CONFLICT(phone) DO UPDATE SET reason=excluded.reason, section=excluded.section, ref=excluded.ref, active=1, updated_at=excluded.updated_at`)
      .bind(phone, 'إخلاف موعد محجوز (العربون المحفوظ في مقر Theniet Go (ماتن))', 'taxi', bk.ref, t, t).run();
  }
  await botSend(env, 'admin', [
    '🚫 <b>تأكيد إخلاف الموعد — حظر الزبون ' + esc(bk.ref) + '</b>',
    '👤 ' + esc(bk.customer_name) + ' — ' + intl(bk.customer_phone),
    '💰 العربون تعويض مستحق للسائق في المقر: ' + money(dep),
    '📩 سلّم العربون نقداً للسائق في المقر ثم اضغط «💵 تم تسليم العربون للسائق في المقر».'
  ].join('\n')).catch(() => {});
  return json({ ok: true, deposit_status: 'noshow', driver_dues_dzd: dep });
}

// 💵 تمّ تسليم العربون نقداً للسائق في المقر — تصفية الحساب المالي لهذه الرحلة
async function adminVtcOfferDepositPaid(env, id) {
  const bk = await env.DB.prepare('SELECT * FROM vtc_offer_bookings WHERE id=?').bind(Number(id)).first();
  if (!bk) throw bad('الحجز غير موجود', 404);
  if (bk.deposit_status !== 'completed' && bk.deposit_status !== 'noshow') throw bad('لا يوجد عربون مستحق للتسليم لهذه الرحلة');
  const t = now();
  await env.DB.prepare(`UPDATE vtc_offer_bookings SET deposit_status='paid', deposit_paid_at=? WHERE id=?`).bind(t, bk.id).run();
  return json({ ok: true, deposit_status: 'paid' });
}

// =====================================================================
//  🚫 إدارة الحظر الشامل + طلبات المراجعة (توضيح/إعادة القبول)
// =====================================================================
async function adminBlockedData(env) {
  const blocked = (await env.DB.prepare('SELECT * FROM blocked_users WHERE active=1 ORDER BY id DESC LIMIT 300').all()).results || [];
  const appeals = (await env.DB.prepare(
    `SELECT a.*, b.reason AS block_reason FROM appeals a
      LEFT JOIN blocked_users b ON b.phone=a.phone AND b.active=1 ORDER BY a.id DESC LIMIT 200`).all()).results || [];
  return json({ blocked, appeals });
}

async function adminBlockUser(req, env) {
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم الهاتف غير صالح');
  const reason = String(b.reason || '').trim().slice(0, 300);
  if (reason.length < 3) throw bad('اكتب سبب الحظر (3 أحرف على الأقل)');
  const section = String(b.section || '').trim().slice(0, 30) || null;
  const ref = String(b.ref || '').trim().slice(0, 30) || null;
  const t = now();
  await env.DB.prepare(
    `INSERT INTO blocked_users(phone,reason,section,ref,active,created_at,updated_at) VALUES(?,?,?,?,1,?,?)
     ON CONFLICT(phone) DO UPDATE SET reason=excluded.reason, section=excluded.section, ref=excluded.ref, active=1, updated_at=excluded.updated_at`)
    .bind(phone, reason, section, ref, t, t).run();
  return json({ ok: true, phone });
}

async function adminUnblock(env, id) {
  await env.DB.prepare('UPDATE blocked_users SET active=0, updated_at=? WHERE id=?').bind(now(), Number(id)).run();
  return json({ ok: true });
}

async function adminUnblockByPhone(req, env) {
  const b = await req.json().catch(() => ({}));
  const p = normPhone(b.phone);
  if (!p) throw bad('رقم غير صالح');
  await env.DB.prepare('UPDATE blocked_users SET active=0, updated_at=? WHERE phone=?').bind(now(), p).run();
  return json({ ok: true });
}

async function adminAppealDecide(req, env, id) {
  const b = await req.json().catch(() => ({}));
  const action = b.action === 'approve' ? 'approved' : b.action === 'reject' ? 'rejected' : null;
  if (!action) throw bad('اختر قراراً (approve أو reject)');
  const a = await env.DB.prepare('SELECT * FROM appeals WHERE id=?').bind(Number(id)).first();
  if (!a) throw bad('الطلب غير موجود', 404);
  await env.DB.prepare('UPDATE appeals SET status=?, decided_at=? WHERE id=?').bind(action, now(), a.id).run();
  if (action === 'approved') await env.DB.prepare('UPDATE blocked_users SET active=0, updated_at=? WHERE phone=?').bind(now(), a.phone).run();
  return json({ ok: true });
}

// يفحص رقم هاتف قبل الحجز (تستعمله الواجهة لعرض التوضيح فوراً)
async function blockCheck(req, env) {
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) return json({ blocked: false });
  const row = await isBlocked(env, phone);
  return json({ blocked: !!row, reason: row ? (row.reason || '') : null });
}

// تقديم توضيح/طلب إعادة القبول من شخص محظور
async function appealCreate(req, env) {
  if (!(await limit(env, 'appeal:' + ipOf(req), 5, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) throw bad('اكتب رقم هاتفك');
  const text = String(b.reason_text || b.text || '').trim().slice(0, 600);
  if (text.length < 5) throw bad('اكتب توضيحك للإدارة (5 أحرف على الأقل)');
  const name = String(b.name || '').trim().slice(0, 60) || null;
  const section = ['delivery', 'taxi', 'ps', 'estate', 'market', 'other'].includes(b.section) ? b.section : 'other';
  const r = await env.DB.prepare('INSERT INTO appeals(phone,name,section,reason_text,status,created_at) VALUES(?,?,?,?,?,?)')
    .bind(phone, name, section, text, 'pending', now()).run();
  await botSend(env, 'admin', `✍️ <b>طلب إعادة قبول جديد</b>\n📞 ${intl(phone)}${name ? '\n👤 ' + esc(name) : ''}\n📝 ${esc(text)}`).catch(() => {});
  return json({ ok: true, id: r.meta.last_row_id }, 201);
}

// ---------- 🧊 تجميد مستحقات الإدارة (يُستدعى منتهية الليل — cron أو يدوياً) ----------
async function freezeDues(env) {
  const t = now(), today = algiers(t).date;
  const rows = (await env.DB.prepare(
    `SELECT assigned_driver_id AS id, COUNT(*) AS n, COALESCE(SUM(COALESCE(fee_override, fee_base)),0) AS fees
       FROM orders WHERE status='delivered' AND assigned_driver_id IS NOT NULL AND updated_at >= ?
       AND NOT EXISTS (SELECT 1 FROM driver_payouts dp WHERE dp.driver_id=orders.assigned_driver_id AND dp.payout_date=?)
       GROUP BY assigned_driver_id`).bind(t - 86400, today).all()).results || [];
  for (const r of rows) {
    await env.DB.prepare(
      `INSERT INTO driver_payouts(driver_id,payout_date,dues_dzd,orders_count,frozen,created_at) VALUES(?,?,?,?,1,?)
       ON CONFLICT(driver_id,payout_date) DO UPDATE SET dues_dzd=excluded.dues_dzd, orders_count=excluded.orders_count, frozen=1`)
      .bind(r.id, today, Math.round(r.fees * 0.2), r.n, t).run();
  }
  return json({ ok: true, frozen_drivers: rows.length });
}

async function supervisorAdd(req, env) {
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60), phone = normPhone(b.phone);
  if (name.length < 2 || !phone) throw bad('اكتب اسم المشرف ورقم هاتفه');
  let code = String(b.code || '').trim().toUpperCase() || null;
  if (!code) code = 'SVN-' + randHex(2).toUpperCase();
  const r = await env.DB.prepare(
    'INSERT INTO supervisors(name,phone,code,active,on_duty,created_at) VALUES(?,?,?,1,?,?)'
  ).bind(name, phone, code, b.on_duty ? 1 : 0, now()).run();
  return json({ ok: true, id: r.meta.last_row_id, code }, 201);
}

async function supervisorDelete(env, id) {
  await env.DB.prepare('DELETE FROM supervisors WHERE id=?').bind(Number(id)).run();
  return json({ ok: true });
}

// حدّ الانضباط: تجميد تلقائي عند تجاوزه (افتراضي 3 مرات خروج/تأخر)
async function strikeLimit(env) {
  const row = await env.DB.prepare(`SELECT value FROM settings WHERE key='strike_limit'`).first();
  const n = Math.floor(num(row && row.value, 3));
  return Math.min(20, Math.max(1, n || 3));
}

async function supervisorList(env) {
  const rows = (await env.DB.prepare(
    'SELECT id,name,phone,code,active,frozen,banned,on_duty,offline_strikes,last_strike_at,last_reset_at,note,created_at FROM supervisors ORDER BY id DESC'
  ).all()).results || [];
  const limit = await strikeLimit(env);
  const active = rows.filter(s => s.active && !s.frozen && !s.banned).length;
  const frozen = rows.filter(s => s.frozen && !s.banned).length;
  return json({ supervisors: rows, strike_limit: limit, active_count: active, frozen_count: frozen });
}

// 🛡️ تسجيل خروج/تأخر عن الرد تلقائياً أو يدوياً + التجميد التلقائي عند تجاوز الحدّ
async function supervisorStrike(env, sv, limit, reason) {
  const t = now();
  await env.DB.prepare(
    'UPDATE supervisors SET offline_strikes = offline_strikes + 1, last_strike_at=? WHERE id=?'
  ).bind(t, sv.id).run();
  const fresh = await env.DB.prepare('SELECT id,name,phone,offline_strikes,frozen FROM supervisors WHERE id=?').bind(sv.id).first();
  if (fresh && fresh.offline_strikes > limit && !fresh.frozen) {
    await env.DB.prepare('UPDATE supervisors SET frozen=1 WHERE id=?').bind(fresh.id).run();
    await botSend(env, 'admin',
      `🚨 <b>تجميد تلقائي لمشرف — تجاوز حدّ الانضباط</b>\n👤 ${esc(fresh.name)} — ${intl(fresh.phone)}\n` +
      `❌ عدد مرات الخروج/التأخر: <b>${fresh.offline_strikes}</b> (الحدّ ${limit})\n` +
      `📌 السبب: ${esc(reason || 'تكرّر الخروج/التأخر عن الرد')}\n` +
      `⚙️ من لوحة المدير العام: 🚫 حظر المشرف · 🗑️ حذفه · ➕ إضافة مشرف جديد مكانه.`);
    return true;
  }
  return false;
}

// 🔄 إجراءات رقابة المشرفين من لوحة المدير العام
async function supervisorAction(req, env, id, action) {
  const sv = await env.DB.prepare('SELECT * FROM supervisors WHERE id=?').bind(id).first();
  if (!sv) throw bad('المشرف غير موجود', 404);
  const b = await req.json().catch(() => ({}));
  if (action === 'strike') {
    const limit = await strikeLimit(env);
    const froze = await supervisorStrike(env, sv, limit, String(b.note || '').slice(0, 120) || 'تسجيل يدوي من المدير العام');
    return json({ ok: true, frozen: froze });
  }
  if (action === 'reset') {
    await env.DB.prepare('UPDATE supervisors SET offline_strikes=0, frozen=0, last_reset_at=? WHERE id=?').bind(now(), id).run();
    return json({ ok: true });
  }
  if (action === 'ban') {
    const ban = b.banned === undefined ? (sv.banned ? 0 : 1) : (b.banned ? 1 : 0);
    await env.DB.prepare('UPDATE supervisors SET banned=?, frozen=?, on_duty=0 WHERE id=?').bind(ban, ban ? 1 : sv.frozen, id).run();
    await botSend(env, 'admin', `${ban ? '🚫 <b>حظر مشرف</b>' : '↩ <b>إلغاء حظر مشرف</b>'}\n👤 ${esc(sv.name)} — ${intl(sv.phone)}`);
    return json({ ok: true, banned: ban });
  }
  if (action === 'freeze') {
    const fz = b.frozen === undefined ? (sv.frozen ? 0 : 1) : (b.frozen ? 1 : 0);
    await env.DB.prepare('UPDATE supervisors SET frozen=? WHERE id=?').bind(fz, id).run();
    return json({ ok: true, frozen: fz });
  }
  if (action === 'duty') {
    const on = b.on_duty === undefined ? (sv.on_duty ? 0 : 1) : (b.on_duty ? 1 : 0);
    await env.DB.prepare('UPDATE supervisors SET on_duty=? WHERE id=?').bind(on, id).run();
    return json({ ok: true, on_duty: on });
  }
  throw bad('إجراء غير معروف');
}

// ➕ إضافة مشرف جديد مكان المشرف المستبدَل (يحذف القديم ويسجّل الجديد بنفس الرقم إن لم يُحدَّد)
async function supervisorReplace(req, env, id) {
  const old = await env.DB.prepare('SELECT * FROM supervisors WHERE id=?').bind(id).first();
  if (!old) throw bad('المشرف غير موجود', 404);
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60);
  if (name.length < 2) throw bad('اكتب اسم المشرف الجديد');
  const phone = normPhone(b.phone) || old.phone;
  let code = String(b.code || '').trim().toUpperCase() || null;
  if (!code) code = 'SVN-' + randHex(2).toUpperCase();
  const r = await env.DB.prepare(
    'INSERT INTO supervisors(name,phone,code,active,on_duty,created_at) VALUES(?,?,?,1,0,?)'
  ).bind(name, phone, code, now()).run();
  await env.DB.prepare('DELETE FROM supervisors WHERE id=?').bind(id).run();
  await botSend(env, 'admin',
    `➕ <b>استبدال مشرف فوري</b>\n🗑️ المشرف السابق: ${esc(old.name)} — ${intl(old.phone)}\n` +
    `✅ المشرف الجديد: ${esc(name)} — ${intl(phone)} (كود ${esc(code)})`);
  return json({ ok: true, id: r.meta.last_row_id, code, replaced: old.name }, 201);
}

// 🛡️ الفاحص التلقائي لانضباط المشرفين: يُسجّل «الخروج/التأخر عن الرد» عند تفويت الطلبات
async function supervisorDisciplineSweep(env) {
  const t = now();
  const rows = (await env.DB.prepare(
    `SELECT id, code FROM orders
      WHERE status='pending' AND admin_taken=0 AND assigned_worker_id IS NULL
        AND admin_priority_until IS NOT NULL AND admin_priority_until <= ? AND strike_counted=0
      ORDER BY id LIMIT 50`).bind(t - 600).all()).results || [];
  if (!rows.length) return 0;
  const duty = (await env.DB.prepare(
    'SELECT id,name,phone FROM supervisors WHERE on_duty=1 AND active=1 AND banned=0 AND frozen=0').all()).results || [];
  if (!duty.length) return 0;                    // لا مشرف مناوب ⇒ لا يُحتسب على أحد
  const limit = await strikeLimit(env);
  let n = 0;
  for (const r of rows) {
    await env.DB.prepare('UPDATE orders SET strike_counted=1 WHERE id=?').bind(r.id).run();
    for (const sv of duty) await supervisorStrike(env, sv, limit, `تفويت الطلب ${r.code} دون رد خلال 10 دقائق`);
    n++;
  }
  return n;
}

// =====================================================================
//  📊 المنظومة المالية والرقابية للمدير العام — المداخيل و«رصيد Go»
// =====================================================================

// 🔎 لقطة إجمالية لأرصدة «رصيد Go» (الزبائن + المحلات + البطاقات) — تُرفَق بكل تقرير حسّاس
async function goMoneySnapshot(env) {
  const [cust, shops, cards] = await Promise.all([
    env.DB.prepare('SELECT COALESCE(SUM(balance_dzd),0) AS bal, COALESCE(SUM(held_dzd),0) AS held, COUNT(*) AS n FROM customers').first(),
    env.DB.prepare('SELECT COALESCE(SUM(quota_dzd),0) AS quota, COUNT(*) AS n FROM go_partners WHERE active=1').first(),
    env.DB.prepare('SELECT COALESCE(SUM(balance_dzd),0) AS bal, COUNT(*) AS n FROM go_cards WHERE active=1').first()
  ]);
  return { cust: cust || { bal: 0, held: 0, n: 0 }, shops: shops || { quota: 0, n: 0 }, cards: cards || { bal: 0, n: 0 } };
}
function goMoneySummaryText(s) {
  return `📊 <b>ملخص إجمالي أرصدة «رصيد Go»</b>\n` +
    `👥 الزبائن: ${s.cust.n} حساب — الإجمالي <b>${money(s.cust.bal)}</b> (محجوز ${money(s.cust.held)})\n` +
    `🏪 المحلات المتعاقدة: ${s.shops.n} محل — إجمالي السقوف <b>${money(s.shops.quota)}</b>\n` +
    `💳 بطاقات Go: ${s.cards.n} بطاقة — <b>${money(s.cards.bal)}</b>`;
}

// 💰 تقرير مال حسّاس مفصّل يُرسَل فوراً إلى تيليغرام المدير العام (TELEGRAM_CHAT_ID)
//   target = { phone } لحساب زبون · { shopId } لحساب محل متعاقد
async function goMoneyReport(env, title, lines, target = {}) {
  try {
    const snap = await goMoneySnapshot(env);
    let acc = '';
    if (target.phone) {
      const c = await env.DB.prepare('SELECT name, balance_dzd, held_dzd FROM customers WHERE phone=?').bind(target.phone).first();
      acc += `\n\n👤 <b>الرصيد الحالي الدقيق للحساب:</b>\n${c ? esc(c.name || 'زبون') : 'زبون'} — ${intl(target.phone)}\n` +
        `💰 الرصيد: <b>${money(c ? c.balance_dzd : 0)}</b> · المتاح: ${money(c ? Math.max(0, (c.balance_dzd || 0) - (c.held_dzd || 0)) : 0)}`;
    }
    if (target.shopId) {
      const s = await env.DB.prepare('SELECT name, ref, quota_dzd FROM go_partners WHERE id=?').bind(target.shopId).first();
      if (s) acc += `\n\n🏪 <b>الرصيد الحالي الدقيق للمحل:</b>\n${esc(s.name)} (${esc(s.ref || '')})\n💳 سقف المحل: <b>${money(s.quota_dzd)}</b>`;
    }
    await botSend(env, 'admin', `${title}\n${lines.filter(Boolean).join('\n')}${acc}\n\n──────────\n${goMoneySummaryText(snap)}`);
  } catch (e) { console.log('goMoneyReport', e.message); }
}

// 📊 صافي أرباح المنصة لكل قسم (اليومي + الإجمالي) بالدينار الجزائري
async function platformProfits(env) {
  const t = now();
  const day0 = (t + TZ_OFFSET) - ((t + TZ_OFFSET) % 86400) - TZ_OFFSET;
  const raw = (await env.DB.prepare(
    `SELECT key,value FROM settings WHERE key IN
      ('delivery_commission_pct','estate_commission_pct','market_commission_pct','vip_share_pct','iw_commission_pct','vip_month_price')`
  ).all()).results || [];
  const kv = {}; for (const r of raw) kv[r.key] = num(r.value);
  const P = (k, d) => (kv[k] === undefined ? d : kv[k]);
  const pctDelivery = P('delivery_commission_pct', 20);
  const pctEstate = P('estate_commission_pct', 0);
  const pctMarket = P('market_commission_pct', 0);
  const pctVip = P('vip_share_pct', 100);
  const pctIw = P('iw_commission_pct', 20);
  const vipMonth = P('vip_month_price', 1500);

  const [ps, dl, iw, vob, vb, es, mk, wc, vr] = await Promise.all([
    env.DB.prepare(`SELECT COALESCE(SUM(total),0) AS a, COALESCE(SUM(CASE WHEN created_at>=? THEN total ELSE 0 END),0) AS d
      FROM ps_bookings WHERE status IN ('confirmed','done')`).bind(day0).first(),
    env.DB.prepare(`SELECT COALESCE(SUM(COALESCE(fee_override,fee_base)),0) AS a, COALESCE(SUM(CASE WHEN updated_at>=? THEN COALESCE(fee_override,fee_base) ELSE 0 END),0) AS d
      FROM orders WHERE service='delivery' AND status='delivered'`).bind(day0).first(),
    env.DB.prepare(`SELECT COALESCE(SUM(price_dzd),0) AS a, COALESCE(SUM(CASE WHEN created_at>=? THEN price_dzd ELSE 0 END),0) AS d
      FROM iw_bookings WHERE status='done'`).bind(day0).first(),
    env.DB.prepare(`SELECT COALESCE(SUM(price_dzd),0) AS a, COALESCE(SUM(CASE WHEN created_at>=? THEN price_dzd ELSE 0 END),0) AS d
      FROM vtc_offer_bookings WHERE status='confirmed'`).bind(day0).first(),
    env.DB.prepare(`SELECT COALESCE(SUM(COALESCE(price_dzd,0)),0) AS a, COALESCE(SUM(CASE WHEN created_at>=? THEN COALESCE(price_dzd,0) ELSE 0 END),0) AS d
      FROM vtc_bookings WHERE status='confirmed'`).bind(day0).first(),
    env.DB.prepare(`SELECT COALESCE(SUM(p.price),0) AS pa, COALESCE(SUM(CASE WHEN r.created_at>=? THEN p.price ELSE 0 END),0) AS pd,
        COALESCE(SUM(p.commission_dzd),0) AS ca, COALESCE(SUM(CASE WHEN r.created_at>=? THEN p.commission_dzd ELSE 0 END),0) AS cd
      FROM property_requests r JOIN properties p ON p.id=r.property_id WHERE r.booking_status='confirmed'`).bind(day0, day0).first(),
    env.DB.prepare(`SELECT COALESCE(SUM(mp.commission_dzd),0) AS a, COALESCE(SUM(CASE WHEN mo.created_at>=? THEN mp.commission_dzd ELSE 0 END),0) AS d
      FROM market_orders mo JOIN market_posts mp ON mp.id=mo.post_id WHERE mo.status='closed'`).bind(day0).first(),
    env.DB.prepare(`SELECT COALESCE(SUM(amount_dzd),0) AS a, COALESCE(SUM(CASE WHEN collected_at>=? THEN amount_dzd ELSE 0 END),0) AS d
      FROM weekly_collections`).bind(day0).first(),
    env.DB.prepare(`SELECT COUNT(*) AS a, COALESCE(SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END),0) AS d
      FROM shop_vip_requests WHERE status='approved'`).bind(day0).first()
  ]);
  const R = n => Math.round(Number(n) || 0);
  const dlA = R(Number(dl.a) * pctDelivery / 100), dlD = R(Number(dl.d) * pctDelivery / 100);
  const taxiA = R((Number(iw.a) + Number(vob.a) + Number(vb.a)) * pctIw / 100);
  const taxiD = R((Number(iw.d) + Number(vob.d) + Number(vb.d)) * pctIw / 100);
  const estateA = pctEstate > 0 ? R(Number(es.pa) * pctEstate / 100) : R(es.ca);
  const estateD = pctEstate > 0 ? R(Number(es.pd) * pctEstate / 100) : R(es.cd);
  const vipA = R(Number(vr.a) * vipMonth * pctVip / 100), vipD = R(Number(vr.d) * vipMonth * pctVip / 100);
  const marketA = R(mk.a) + R(wc.a) + vipA, marketD = R(mk.d) + R(wc.d) + vipD;
  return [
    { key: 'ps', icon: '🎮', label: 'أرباح البلاي ستيشن', today_dzd: R(ps.d), total_dzd: R(ps.a) },
    { key: 'delivery', icon: '🛵', label: 'أرباح التوصيل السريع', today_dzd: dlD, total_dzd: dlA },
    { key: 'taxi', icon: '🚖', label: 'أرباح سيارات الأجرة عبر الولايات', today_dzd: taxiD, total_dzd: taxiA },
    { key: 'estate', icon: '🏠', label: 'أرباح العقارات وكراء/بيع السيارات', today_dzd: estateD, total_dzd: estateA },
    { key: 'market', icon: '🛍️', label: 'أرباح رواق المنشورات واشتراكات محلات VIP', today_dzd: marketD, total_dzd: marketA }
  ];
}

// 📊 لوحة المداخيل وتقسيم الأرباح اليومية للمدير العام
async function adminFinance(env) {
  const t = now(), date = algiers(t).date;
  const sections = await platformProfits(env);
  const totalToday = sections.reduce((s, x) => s + x.today_dzd, 0);
  const totalAll = sections.reduce((s, x) => s + x.total_dzd, 0);
  const sRow = await env.DB.prepare(`SELECT value FROM settings WHERE key='manager_share_dzd'`).first();
  const managerShare = Math.max(0, Math.floor(num(sRow && sRow.value, 3000)));
  const supervisors = (await env.DB.prepare(
    'SELECT id,name,phone,code,frozen,banned,on_duty,offline_strikes FROM supervisors WHERE active=1 ORDER BY id').all()).results || [];
  const activeAdmins = supervisors.filter(a => !a.frozen && !a.banned);
  const remaining = Math.max(0, totalToday - managerShare);
  const perAdmin = activeAdmins.length ? Math.floor(remaining / activeAdmins.length) : 0;
  const saved = await env.DB.prepare('SELECT * FROM finance_distributions WHERE dist_date=?').bind(date).first();
  return json({
    date,
    sections, total_today_dzd: totalToday, total_all_dzd: totalAll,
    manager_share_dzd: managerShare,
    strike_limit: await strikeLimit(env),
    distribution: {
      total_today_dzd: totalToday, manager_share_dzd: managerShare, remaining_dzd: remaining,
      admins_count: activeAdmins.length, per_admin_dzd: perAdmin,
      admins: activeAdmins.map(a => ({ id: a.id, name: a.name, phone: a.phone, offline_strikes: a.offline_strikes, share_dzd: perAdmin }))
    },
    supervisors,
    frozen_supervisors: supervisors.filter(a => a.frozen && !a.banned),
    saved: saved || null
  });
}

// 💾 حفظ حصة المدير العام + قيد توزيع الأرباح اليومية
async function adminFinanceSave(req, env) {
  const b = await req.json().catch(() => ({}));
  const t = now(), date = algiers(t).date;
  const share = Math.max(0, Math.floor(num(b.manager_share_dzd, 3000)));
  await env.DB.prepare(
    `INSERT INTO settings(key,value) VALUES('manager_share_dzd',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`
  ).bind(String(share)).run();
  const sections = await platformProfits(env);
  const totalToday = sections.reduce((s, x) => s + x.today_dzd, 0);
  const admins = (await env.DB.prepare(
    'SELECT id,name FROM supervisors WHERE active=1 AND frozen=0 AND banned=0').all()).results || [];
  const remaining = Math.max(0, totalToday - share);
  const perAdmin = admins.length ? Math.floor(remaining / admins.length) : 0;
  await env.DB.prepare(
    `INSERT INTO finance_distributions(dist_date,total_revenue_dzd,manager_share_dzd,remaining_dzd,admins_count,per_admin_dzd,note,created_at)
     VALUES(?,?,?,?,?,?,?,?)
     ON CONFLICT(dist_date) DO UPDATE SET total_revenue_dzd=excluded.total_revenue_dzd, manager_share_dzd=excluded.manager_share_dzd,
       remaining_dzd=excluded.remaining_dzd, admins_count=excluded.admins_count, per_admin_dzd=excluded.per_admin_dzd,
       note=excluded.note, created_at=excluded.created_at`
  ).bind(date, totalToday, share, remaining, admins.length, perAdmin, String(b.note || '').trim().slice(0, 200) || null, t).run();
  await botSend(env, 'admin',
    `📊 <b>قيد توزيع الأرباح — ${date}</b>\n💵 إجمالي أرباح اليوم: ${money(totalToday)}\n` +
    `🛡️ حصة المدير العام (تُخصم أولاً): ${money(share)}\n➗ المبلغ المتبقي: ${money(remaining)}\n` +
    `👥 المشرفون النشطون المنضبطون: ${admins.length}\n💰 نصيب كل مشرف بالتساوي: <b>${money(perAdmin)}</b>`);
  return json({ ok: true, date, total_today_dzd: totalToday, manager_share_dzd: share, remaining_dzd: remaining, admins_count: admins.length, per_admin_dzd: perAdmin });
}

// 📇 الدليل الشامل للزبائن والشركاء (للمدير العام) — بحث موحّد بالاسم/الهاتف/الكود
async function adminDirectory(env, url) {
  const q = String(url.searchParams.get('q') || '').trim();
  const ql = q.toLowerCase(), qd = q.replace(/\D/g, '');
  const [cust, shops, drv, vtcOffers, vtcCars, iwTaxi, agy, cam, bus, phm, svn, wk] = await Promise.all([
    env.DB.prepare('SELECT phone,name FROM customers ORDER BY updated_at DESC LIMIT 3000').all(),
    env.DB.prepare('SELECT ref,name,owner_name,phone FROM go_partners WHERE active=1 ORDER BY name').all(),
    env.DB.prepare('SELECT name,phone,role FROM drivers WHERE is_active=1 ORDER BY name').all(),
    env.DB.prepare('SELECT owner_name,owner_phone FROM vtc_offers WHERE active=1').all(),
    env.DB.prepare('SELECT name,phone FROM vtc_cars WHERE active=1').all(),
    env.DB.prepare('SELECT name,phone FROM iw_taxies WHERE active=1').all(),
    env.DB.prepare('SELECT code,name,phone FROM agencies WHERE active=1').all(),
    env.DB.prepare('SELECT code,name,phone FROM cameraman WHERE active=1').all(),
    env.DB.prepare('SELECT code,name,phone FROM bus_drivers WHERE active=1').all(),
    env.DB.prepare('SELECT code,name,phone FROM pharmacies WHERE active=1').all(),
    env.DB.prepare('SELECT code,name,phone FROM supervisors WHERE active=1').all(),
    env.DB.prepare('SELECT name,phone FROM workers WHERE is_active=1').all()
  ]);
  const rows = [];
  const add = (name, phone, role, code) => { if (name || phone || code) rows.push({ name: name || '—', phone: phone || '', role, code: code || '' }); };
  (cust.results || []).forEach(c => add(c.name, c.phone, 'زبون', ''));
  (shops.results || []).forEach(s => add(s.owner_name || s.name, s.phone, 'صاحب محل', s.ref));
  (drv.results || []).forEach(d => add(d.name, d.phone,
    d.role === 'delivery' ? 'سائق توصيل' : d.role === 'taxi' ? 'سائق طاكسي' : 'سائق توصيل وطاكسي', ''));
  (vtcOffers.results || []).forEach(v => add(v.owner_name, v.owner_phone, 'سائق طاكسي ولايات', ''));
  (vtcCars.results || []).forEach(v => add(v.name, v.phone, 'سائق طاكسي خاص (VTC)', ''));
  (iwTaxi.results || []).forEach(v => add(v.name, v.phone, 'سائق طاكسي ولايات', ''));
  (agy.results || []).forEach(a => add(a.name, a.phone, 'وكالة سياحية', a.code));
  (cam.results || []).forEach(c => add(c.name, c.phone, 'مصوّر', c.code));
  (bus.results || []).forEach(b => add(b.name, b.phone, 'سائق حافلة', b.code));
  (phm.results || []).forEach(p => add(p.name, p.phone, 'صيدلي', p.code));
  (svn.results || []).forEach(s => add(s.name, s.phone, 'مشرف', s.code));
  (wk.results || []).forEach(w => add(w.name, w.phone, 'عامل مناوبة', ''));
  const items = rows.filter(r => {
    if (!q) return true;
    return String(r.name).toLowerCase().includes(ql) || String(r.code).toLowerCase().includes(ql)
      || (qd && String(r.phone).replace(/\D/g, '').includes(qd)) || String(r.phone).includes(q);
  });
  return json({ q, count: items.length, items });
}

async function customerRate(req, env) {
  const b = await req.json().catch(() => ({}));
  const o = await customerOrder(env, req, b.id, b.k, b.phone);
  if (o.status !== 'delivered') throw bad('يمكن التقييم بعد التسليم فقط');
  const clamp = v => Math.min(5, Math.max(1, Math.round(Number(v))));
  const manners = clamp(b.manners), speed = clamp(b.speed);
  if (!Number.isFinite(Number(b.manners)) || !Number.isFinite(Number(b.speed))) throw bad('قيّم بالنجوم من 1 إلى 5');
  const item_match = b.item_match === 'note' ? 'note' : 'yes';
  const comment = String(b.comment || '').trim().slice(0, 500) || null;
  const dup = await env.DB.prepare('SELECT 1 AS x FROM driver_ratings WHERE order_id=?').bind(o.id).first();
  if (dup) throw bad('قيّمت هذا الطلب من قبل، شكراً لك');
  await env.DB.prepare(
    `INSERT INTO driver_ratings(order_id, driver_id, manners, speed, item_match, comment, created_at) VALUES(?,?,?,?,?,?,?)`)
    .bind(o.id, o.assigned_driver_id || null, manners, speed, item_match, comment, now()).run();
  await ev(env, o.id, 'customer', 'rated', `${manners}/${speed}/${item_match}`);
  if (await tgConfigured(env)) {
    await tg(env, 'sendMessage', {
      chat_id: env.TELEGRAM_CHAT_ID, parse_mode: 'HTML',
      text: `⭐ <b>تقييم جديد للطلب ${esc(o.code)}</b>${o.assigned_driver_id ? ' (سائق #' + o.assigned_driver_id + ')' : ''}\\n🤝 التعامل: ${'⭐'.repeat(manners)}\\n⚡ السرعة: ${'⭐'.repeat(speed)}\\n📦 المطابقة: ${item_match === 'yes' ? '✅ مطابقة 100%' : '⚠️ ملاحظة'}${comment ? '\\n💬 ' + esc(comment) : ''}`
    }).catch(() => {});
  }
  return json({ ok: true });
}

function hoodBody(b) {
  const name = String(b.name || '').trim().slice(0, 60);
  const lat = Number(b.lat), lng = Number(b.lng), fee = Math.floor(num(b.fee, -1));
  if (!name) throw bad('اسم الحي مطلوب');
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw bad('إحداثيات غير صالحة');
  if (fee < 0 || fee > 1e6) throw bad('سعر التوصيل غير صالح');
  return { name, lat, lng, fee, active: b.active === 0 || b.active === false ? 0 : 1, sort: Math.floor(num(b.sort_order, 0)) };
}

// =====================================================================
//  📒 سجل الديون والمستحقات: كل الحسابات/المحلات المدينة للمنصة + الإجمالي الكلي
// =====================================================================
async function adminDebts(env) {
  const S = await getSettings(env);
  const drivers = (await env.DB.prepare(
    'SELECT id,name,phone,is_active,wallet_dzd,debt_dzd,salefni_at FROM drivers ORDER BY id DESC LIMIT 500').all()).results || [];
  const shops = (await env.DB.prepare(
    'SELECT id,ref,name,phone,cgo_balance_dzd,debt_dzd,weekly_due_dzd FROM go_partners ORDER BY id DESC LIMIT 500').all()).results || [];
  const owners = (await env.DB.prepare('SELECT phone,name,debt_dzd,salefni_at,updated_at FROM partner_debts ORDER BY updated_at DESC LIMIT 500').all()).results || [];
  const ownerBal = (await env.DB.prepare('SELECT owner_phone AS phone, SUM(MAX(0,cgo_balance_dzd)) AS bal FROM vtc_offers GROUP BY owner_phone').all()).results || [];
  const balOf = {}; for (const o of ownerBal) balOf[o.phone] = Math.max(0, Math.floor(num(o.bal, 0)));

  const rows = [];
  for (const d of drivers) {
    const w = Math.floor(num(d.wallet_dzd, 0));
    const sal = Math.max(0, Math.floor(num(d.debt_dzd, 0)));
    const comm = Math.max(0, -w);
    rows.push({ kind: 'driver', id: d.id, ref: null, name: d.name, phone: d.phone || null,
      balance_dzd: Math.max(0, w), salefni_dzd: sal, commission_dzd: comm, weekly_dzd: 0, total_dzd: sal + comm, salefni_at: d.salefni_at || null });
  }
  for (const s of shops) {
    const sal = Math.max(0, Math.floor(num(s.debt_dzd, 0)));
    const wk = Math.max(0, Math.floor(num(s.weekly_due_dzd, 0)));
    rows.push({ kind: 'shop', id: s.id, ref: s.ref || null, name: s.name, phone: s.phone || null,
      balance_dzd: Math.max(0, Math.floor(num(s.cgo_balance_dzd, 0))), salefni_dzd: sal, commission_dzd: 0, weekly_dzd: wk, total_dzd: sal + wk, salefni_at: null });
  }
  for (const o of owners) {
    const sal = Math.max(0, Math.floor(num(o.debt_dzd, 0)));
    rows.push({ kind: 'owner', id: 0, ref: null, name: o.name || '—', phone: o.phone || null,
      balance_dzd: balOf[o.phone] || 0, salefni_dzd: sal, commission_dzd: 0, weekly_dzd: 0, total_dzd: sal, salefni_at: o.salefni_at || null });
  }
  const debtors = rows.filter(r => r.total_dzd > 0);
  const sum = k => debtors.reduce((a, r) => a + r[k], 0);
  const settlements = (await env.DB.prepare('SELECT * FROM debt_settlements ORDER BY id DESC LIMIT 60').all()).results || [];
  return json({
    ok: true, free_mode: num(S.free_mode) ? 1 : 0, salefni_amount_dzd: Math.max(0, Math.floor(num(S.salefni_amount_dzd, 100))),
    totals: { accounts: debtors.length, total_dzd: sum('total_dzd'), salefni_dzd: sum('salefni_dzd'), commission_dzd: sum('commission_dzd'), weekly_dzd: sum('weekly_dzd') },
    rows, settlements
  });
}

// ✅ تأكيد التسديد: تصفير دين الحساب (سائق · محل · سائق ولايات) بعد الدفع الفعلي للمندوب/الإدارة
async function adminDebtSettle(req, env) {
  const b = await req.json().catch(() => ({}));
  const kind = String(b.kind || ''), id = Math.floor(num(b.id, 0)), phone = normPhone(b.phone);
  const ts = now();
  let name = null, ph = phone, amount = 0, accountId = id;
  if (kind === 'driver') {
    const d = await env.DB.prepare('SELECT id,name,phone,wallet_dzd,debt_dzd FROM drivers WHERE id=?').bind(id).first();
    if (!d) throw bad('السائق غير موجود', 404);
    name = d.name; ph = d.phone;
    amount = Math.max(0, Math.floor(num(d.debt_dzd, 0))) + Math.max(0, -Math.floor(num(d.wallet_dzd, 0)));
    await env.DB.batch([
      env.DB.prepare('UPDATE drivers SET debt_dzd=0, wallet_dzd=? WHERE id=?').bind(Math.max(0, Math.floor(num(d.wallet_dzd, 0))), d.id),
      env.DB.prepare('INSERT INTO driver_ledger(driver_id,amount_dzd,kind,reason,actor,created_at) VALUES(?,?,?,?,?,?)')
        .bind(d.id, 0, 'settle', 'تسوية وتصفير الدين في مقر Theniet Go', 'admin', ts)
    ]);
  } else if (kind === 'shop') {
    const s = await env.DB.prepare('SELECT id,name,phone,debt_dzd,weekly_due_dzd FROM go_partners WHERE id=?').bind(id).first();
    if (!s) throw bad('المحل غير موجود', 404);
    name = s.name; ph = s.phone;
    amount = Math.max(0, Math.floor(num(s.debt_dzd, 0))) + Math.max(0, Math.floor(num(s.weekly_due_dzd, 0)));
    await env.DB.prepare('UPDATE go_partners SET debt_dzd=0, weekly_due_dzd=0 WHERE id=?').bind(s.id).run();
  } else if (kind === 'owner') {
    if (!ph) throw bad('رقم غير صالح');
    const o = await env.DB.prepare('SELECT * FROM partner_debts WHERE phone=?').bind(ph).first();
    if (!o) throw bad('الحساب غير موجود', 404);
    name = o.name; amount = Math.max(0, Math.floor(num(o.debt_dzd, 0)));
    await env.DB.prepare('UPDATE partner_debts SET debt_dzd=0, updated_at=? WHERE phone=?').bind(ts, ph).run();
    accountId = 0;
  } else throw bad('نوع الحساب غير صالح');
  await env.DB.prepare('INSERT INTO debt_settlements(account_kind,account_id,name,phone,amount_dzd,note,actor,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .bind(kind, accountId, name, ph || null, amount, String(b.note || '').trim().slice(0, 200) || null, 'admin', ts).run();
  try { await botSend(env, 'admin', `✅ <b>تسوية دين/مستحقات</b>\n🧾 النوع: ${esc(kind)}\n👤 ${esc(name || '—')}${ph ? ' — ' + intl(ph) : ''}\n💰 المبلغ المسدَّد: ${money(amount)}\n📒 صُفّر الدين بالكامل.`); } catch { }
  return json({ ok: true, kind, id: accountId, name, phone: ph || null, settled_dzd: amount });
}

// =====================================================================
//  🏪 المتجر الشخصي للبائع + الكاشير وإدارة المخزون (Seller Storefront & POS)
//  يشمل: كل بائع مسجّل (صاحب محل ثابت SHP-XXXX أو بائع رواق بدون محل MKT-XXXX)
//  · إدارة المنتجات والمخزون (stock_qty) + شارة «⚠️ بقي أقل من 3 قطع»
//  · كاشير سريع (بيع قطعة داخل المحل) + حساب المبيعات اليومية منظّماً بالتاريخ
//  · ربط طلبيات المنصة بالمخزون (خصم تلقائي عند تأكيد البائع)
//  · الشعار الشخصي + إلزامية الموقع (GPS) + تغيير كود الدخول
// =====================================================================
const STORE_LOW_STOCK = 3;                 // ⚠️ شارة التنبيه عند اقتراب نفاد السلعة
const CODE_CHANGE_RE = /^[A-Z]{2,4}-[0-9A-F]{4}$/;

// 🇩🇿 مفتاح اليوم بتوقيت الجزائر (YYYY-MM-DD) — تُنظَّم به حسابات المبيعات
const dayKey = (t = now()) => algiers(t).date;

// تحديد هوية البائع من كوده: صاحب محل ثابت (go_partners) أو بائع مسجّل (partner_signups)
async function sellerResolve(env, code) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) return null;
  const shop = await env.DB.prepare(
    'SELECT id,ref,name,area,street,shop_lat,shop_lng,phone,owner_name,specialization,logo_file_id,frozen,active,sub_expires_at FROM go_partners WHERE ref=?').bind(c).first();
  if (shop) return {
    table: 'go_partners', id: shop.id, code: shop.ref, kind: 'shop', name: shop.name,
    phone: shop.phone || null, area: shop.area || null, street: shop.street || null,
    lat: shop.shop_lat, lng: shop.shop_lng, specialization: shop.specialization || null,
    logo_file_id: shop.logo_file_id || null, frozen: shop.frozen ? 1 : 0, active: shop.active ? 1 : 0,
    sub_expires_at: shop.sub_expires_at != null ? shop.sub_expires_at : null,
    owner_name: shop.owner_name || null
  };
  const su = await env.DB.prepare(
    'SELECT id,code,kind,prefix,name,phone,area,street,lat,lng,specialization,logo_file_id,frozen,active,sub_expires_at FROM partner_signups WHERE code=?').bind(c).first();
  if (su) return {
    table: 'partner_signups', id: su.id, code: su.code, kind: su.kind, prefix: su.prefix, name: su.name,
    phone: su.phone || null, area: su.area || null, street: su.street || null,
    lat: su.lat, lng: su.lng, specialization: su.specialization || null,
    logo_file_id: su.logo_file_id || null, frozen: su.frozen ? 1 : 0, active: su.active ? 1 : 0,
    sub_expires_at: su.sub_expires_at != null ? su.sub_expires_at : null
  };
  // 🏠 عرض عقاري/كراء سيارة (بلا حساب تاجر): يُحلّ بمرجع العرض (MTN-XXXX) لدعم «💬 محادثة» في رواق العقارات
  const prop = await env.DB.prepare(
    'SELECT id,ref,title,owner_name,contact_phone,kind,active FROM properties WHERE (ref=? OR owner_code=?)').bind(c, c).first();
  if (prop) return {
    table: 'properties', id: prop.id, code: prop.ref, kind: 'estate', name: prop.owner_name || prop.title || null,
    phone: prop.contact_phone || null, area: null, street: null, lat: null, lng: null,
    specialization: prop.kind || null, logo_file_id: null, frozen: 0, active: prop.active ? 1 : 0,
    owner_name: prop.owner_name || null
  };
  return null;
}

// عرض عام لهوية البائع (بلا أي بيانات خاصة) — يُستعمل في واجهة الزوار
function sellerPublicView(s) {
  return {
    code: s.code, kind: s.kind, name: s.name,
    area: s.area || null, street: s.street || null,
    lat: (s.lat != null ? s.lat : null), lng: (s.lng != null ? s.lng : null),
    has_location: (s.lat != null && s.lng != null),
    logo: s.logo_file_id || null, logo_set: s.logo_file_id ? 1 : 0,
    specialization: s.specialization || null
  };
}

// عرض عام لمنتج: السعر + الكمية المتوفرة + شارة نفاد المخزون
function productPublicView(p, following) {
  const isFollowers = (p.audience === 'followers');
  const locked = isFollowers && !following;   // 🔒 تخفيض حصري للمتابعين — يظهر مقفلاً لغير المتابعين
  const promo = Math.max(0, Math.floor(num(p.promo_price, 0)));
  const v = {
    id: p.id, name: p.name, price: p.price_dzd, stock_qty: p.stock_qty,
    details: p.details || null, images: JSON_ARR(p.images),
    low_stock: (p.stock_qty > 0 && p.stock_qty < STORE_LOW_STOCK) ? 1 : 0,
    sold_out: p.stock_qty <= 0 ? 1 : 0,
    audience: isFollowers ? 'followers' : 'public',
    promo_price: (promo > 0 && !locked) ? promo : 0,
    locked: locked ? 1 : 0
  };
  return v;
}

// 🛡️ التحقّق من حساب البائع (نشط + غير مجمّد) — كلمة المرور هي الكود نفسه
async function sellerAuth(env, code) {
  const s = await sellerResolve(env, code);
  if (!s) throw bad('كود البائع غير صالح — تواصل مع إدارة Theniet Go', 404);
  if (!s.active) throw bad('الحساب غير مفعّل', 403);
  if (s.frozen) throw bad('❄️ حسابك مجمّد من إدارة Theniet Go. تواصل مع إدارة المنصة لإعادة تفعيله.', 403);
  return s;
}

// 🧾 ملخّص حسابات المبيعات: اليوم + الإجمالي + الأيام (منظّمة بالتاريخ)
async function posSummary(env, code) {
  const day = dayKey();
  const today = await env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(amount_dzd),0) AS amt FROM pos_sales WHERE seller_code=? AND day=?").bind(code, day).first();
  const tot = await env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(amount_dzd),0) AS amt FROM pos_sales WHERE seller_code=?").bind(code).first();
  const days = (await env.DB.prepare("SELECT day, COUNT(*) AS n, COALESCE(SUM(amount_dzd),0) AS amt FROM pos_sales WHERE seller_code=? GROUP BY day ORDER BY day DESC LIMIT 30").bind(code).all()).results || [];
  return {
    today: day, today_count: today ? today.n : 0, today_amount: today ? today.amt : 0,
    total_count: tot ? tot.n : 0, total_amount: tot ? tot.amt : 0,
    days: days.map(d => ({ day: d.day, count: d.n, amount: d.amt }))
  };
}

// 🧾 تسجيل عملية بيع في الكاشير (source = pos بيع في المحل · online كوموند من المنصة)
async function posRecord(env, code, p, qty, source, note) {
  const q = Math.max(1, Math.floor(qty || 1));
  const price = Math.max(0, Math.floor(num(p.price_dzd, 0)));
  const amount = price * q;
  await env.DB.prepare('INSERT INTO pos_sales(seller_code,product_id,product_name,qty,unit_price,amount_dzd,source,day,note,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .bind(code, p.id || null, p.name || null, q, price, amount, source, dayKey(), note || null, now()).run();
  return amount;
}

// 🧾 لوحة الكاشير والمخزون والطلبيات للبائع (تُغذّي تبويب partner.html)
async function partnerStore(req, env) {
  if (!(await limit(env, 'pst:' + ipOf(req), 90, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const s = await sellerAuth(env, b.code);
  const f = await flags(env);
  const products = (await env.DB.prepare('SELECT * FROM seller_products WHERE seller_code=? AND active=1 ORDER BY id DESC LIMIT 300').bind(s.code).all()).results || [];
  const orders = (await env.DB.prepare("SELECT * FROM storefront_orders WHERE seller_code=? AND status IN ('pending','confirmed') ORDER BY (status='pending') DESC, id DESC LIMIT 100").bind(s.code).all()).results || [];
  const summary = await posSummary(env, s.code);
  // 🎁 هدايا المنتجات الواردة للمحل (مع وسم 🎁 طلبية هدية لصديق)
  const gifts = (await partnerGiftsRows(env, s.code)).map(g => ({
    code: g.code, order_code: g.order_code, from_name: g.from_name, to_name: g.to_name,
    product_name: g.product_name, product_image: g.product_image, price_dzd: g.price_dzd, qty: g.qty,
    address: g.address, gift_note: g.gift_note, status: g.status, created_at: g.created_at
  }));
  // 💰 مستحقّات المحل لدى matene + أكواد التسوية #MTN-XXXX
  let dues = [], dues_total = 0, settle_enabled = 0;
  if (f.settlementCodes) {
    settle_enabled = 1;
    const srows = (await safeAll(env,
      `SELECT code,order_ref,product_name,amount_dzd,status,created_at FROM settlement_codes
         WHERE account_kind='shop' AND account_id=? AND status='unused' ORDER BY id DESC LIMIT 300`, s.code)) || [];
    dues = srows.map(r => ({ code: r.code, order_ref: r.order_ref || '', product_name: r.product_name || '', amount_dzd: num(r.amount_dzd), created_at: r.created_at }));
    dues_total = dues.reduce((a, r) => a + r.amount_dzd, 0);
  }
  // 🔒 قفل الاشتراك الذكي + 💎 مستحقات المنصة (0 في الوضع المجاني)
  const S = await getSettings(env);
  const sub = subLockFor(S, s.sub_expires_at);
  const platformDues = num(S.free_mode) ? 0 : (settle_enabled ? dues_total : 0);
  return json({
    seller: sellerPublicView(s),
    location_set: (s.lat != null && s.lng != null),
    low_stock_threshold: STORE_LOW_STOCK,
    products: products.map(productPublicView),
    orders: orders.map(o => ({
      id: o.id, ref: o.ref, product_name: o.product_name, qty: o.qty, amount_dzd: o.amount_dzd,
      fulfillment: o.fulfillment,
      customer_name: sub.locked ? lockName(o.customer_name) : o.customer_name,
      phone: sub.locked ? lockPhone(o.phone) : o.phone,
      address: sub.locked ? null : o.address,
      note: sub.locked ? null : o.note,
      status: o.status, day: o.day, created_at: o.created_at
    })),
    gifts: gifts.map(g => sub.locked
      ? { ...g, from_name: lockName(), to_name: lockName(), address: null, gift_note: null }
      : g),
    settlement: { enabled: settle_enabled, dues, total_dzd: dues_total },
    sub,
    platform_dues_dzd: platformDues,
    free_mode: num(S.free_mode) ? 1 : 0,
    summary
  });
}

// ➕ إضافة / ✏️ تعديل منتج في مخزون البائع
async function partnerStoreProductSave(req, env) {
  if (!(await limit(env, 'psp:' + ipOf(req), 80, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b, files } = await parseBody(req);
  const s = await sellerAuth(env, b.code);
  const name = String(b.name || '').trim().slice(0, 120);
  if (name.length < 2) throw bad('اكتب اسم المنتج');
  const price = Math.max(0, Math.floor(num(b.price, 0)));
  const stock = Math.max(0, Math.floor(num(b.stock, 0)));
  const details = String(b.details || '').trim().slice(0, 600) || null;
  const audience = b.audience === 'followers' ? 'followers' : 'public';   // 🌍 عام · 🔒 للمتابعين فقط
  const promo_price = Math.max(0, Math.floor(num(b.promo_price, 0)));     // 🔥 سعر التخفيض (حصري للمتابعين)
  const imgs = [...cleanImgList(b.images), ...(await uploadMany(env, files.simgs, 'product.jpg'))].slice(0, 4);
  const t = now();
  const id = Number(b.id);
  const f = await flags(env);
  const audCol = f.prodAudience ? ',audience' : '';
  const audVal = f.prodAudience ? ',?' : '';
  const promoCol = f.prodPromo ? ',promo_price' : '';
  const promoVal = f.prodPromo ? ',?' : '';
  const audBinds = f.prodAudience ? [audience] : [];
  const promoBinds = f.prodPromo ? [promo_price] : [];
  if (id) {
    const old = await env.DB.prepare('SELECT * FROM seller_products WHERE id=? AND seller_code=?').bind(id, s.code).first();
    if (!old) throw bad('المنتج غير موجود', 404);
    const images = imgs.length ? JSON.stringify(imgs) : old.images;
    await env.DB.prepare(`UPDATE seller_products SET name=?, price_dzd=?, stock_qty=?, details=?, images=?${audCol}${promoCol}, updated_at=? WHERE id=?`)
      .bind(name, price, stock, details, images, ...audBinds, ...promoBinds, t, id).run();
    return json({ ok: true, id });
  }
  const r = await env.DB.prepare(`INSERT INTO seller_products(seller_code,seller_kind,name,price_dzd,stock_qty,details,images,active${audCol}${promoCol},created_at,updated_at) VALUES(?,?,?,?,?,?,?,1${audVal}${promoVal},?,?)`)
    .bind(s.code, s.kind, name, price, stock, details, imgs.length ? JSON.stringify(imgs) : null, ...audBinds, ...promoBinds, t, t).run();
  // 🔔 إشعار فوري لمتابعي المحل بالمنشور الجديد (📦 منتج عادي أو 🔥 تخفيض حصري)
  try {
    const isPromo = (audience === 'followers' && promo_price > 0);
    await notifyFollowers(env, s, isPromo ? 'promo' : 'product', `🔔 جديد من ${s.name}`,
      isPromo ? 'تم نشر 🔥 تخفيض جديد الآن — اضغط للمشاهدة!' : 'تم نشر 📦 منتج جديد الآن — اضغط للمشاهدة!', r.meta.last_row_id);
  } catch { }
  return json({ ok: true, id: r.meta.last_row_id }, 201);
}

// 🗑️ إخفاء منتج من متجر البائع
async function partnerStoreProductDelete(req, env) {
  if (!(await limit(env, 'psd:' + ipOf(req), 80, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const s = await sellerAuth(env, b.code);
  const id = Number(b.id);
  if (!id) throw bad('حدّد المنتج', 400);
  await env.DB.prepare('UPDATE seller_products SET active=0, updated_at=? WHERE id=? AND seller_code=?').bind(now(), id, s.code).run();
  return json({ ok: true });
}

// 🧾➖ الكاشير السريع: بيع قطعة داخل المحل — ينقص المخزون ويُضاف لحساب المبيعات اليومية
async function partnerPosSale(req, env) {
  if (!(await limit(env, 'pos:' + ipOf(req), 200, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const s = await sellerAuth(env, b.code);
  const id = Number(b.id), qty = Math.max(1, Math.min(999, Math.floor(num(b.qty, 1))));
  if (!id) throw bad('حدّد المنتج', 400);
  const p = await env.DB.prepare('SELECT * FROM seller_products WHERE id=? AND seller_code=?').bind(id, s.code).first();
  if (!p) throw bad('المنتج غير موجود', 404);
  if (p.stock_qty < qty) throw bad(`⚠️ المخزون لا يكفي — المتوفر ${p.stock_qty} قطعة فقط`, 409);
  const t = now();
  const upd = await env.DB.prepare('UPDATE seller_products SET stock_qty=stock_qty-?, updated_at=? WHERE id=? AND stock_qty>=?').bind(qty, t, id, qty).run();
  if (!upd.meta.changes) throw bad('تغيّر المخزون — حدّث الصفحة وحاول مجدداً', 409);
  const amount = await posRecord(env, s.code, p, qty, 'pos', 'بيع مباشر في المحل');
  // 🔑 تسجيل مستحقّات المحل لدى matene + توليد كود التسوية #MTN-XXXX لهذه العملية
  try { await createSettlementCode(env, { kind: 'shop', accountId: s.code, accountName: s.name, accountPhone: s.phone, orderRef: null, productName: p.name + ' × ' + qty, amount }); } catch (e) { console.log('pos settle', e.message); }
  const after = p.stock_qty - qty;
  return json({ ok: true, stock_qty: after, amount_dzd: amount, low_stock: (after > 0 && after < STORE_LOW_STOCK) ? 1 : 0, sold_out: after <= 0 ? 1 : 0 });
}

// 🛒 تأكيد/رفض طلبية زائر من متجر البائع — التأكيد يخصم المخزون ويُضاف لحساب المبيعات
async function partnerStoreOrder(req, env) {
  if (!(await limit(env, 'stoc:' + ipOf(req), 90, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const s = await sellerAuth(env, b.code);
  const id = Number(b.order_id);
  if (!id) throw bad('حدّد الطلبية', 400);
  const o = await env.DB.prepare('SELECT * FROM storefront_orders WHERE id=? AND seller_code=?').bind(id, s.code).first();
  if (!o) throw bad('الطلبية غير موجودة', 404);
  if (b.action === 'reject') {
    if (o.status === 'pending') await env.DB.prepare("UPDATE storefront_orders SET status='rejected', updated_at=? WHERE id=?").bind(now(), id).run();
    return json({ ok: true, status: 'rejected' });
  }
  if (o.status !== 'pending') throw bad('الطلبية مُعالجة مسبقاً', 409);
  if (!o.product_id) throw bad('المنتج غير مرتبط بالمخزون', 409);
  const p = await env.DB.prepare('SELECT * FROM seller_products WHERE id=? AND seller_code=?').bind(o.product_id, s.code).first();
  if (!p) throw bad('المنتج غير موجود في متجرك', 404);
  if (p.stock_qty < o.qty) throw bad(`⚠️ المخزون لا يكفي لتأكيد هذه الطلبية — المتوفر ${p.stock_qty} قطعة فقط. حدّث المخزون أولاً.`, 409);
  const t = now();
  const upd = await env.DB.prepare('UPDATE seller_products SET stock_qty=stock_qty-?, updated_at=? WHERE id=? AND stock_qty>=?').bind(o.qty, t, p.id, o.qty).run();
  if (!upd.meta.changes) throw bad('تغيّر المخزون — حدّث الصفحة وحاول مجدداً', 409);
  await env.DB.prepare("UPDATE storefront_orders SET status='confirmed', updated_at=? WHERE id=?").bind(t, id).run();
  const amt = await posRecord(env, s.code, p, o.qty, 'online', 'كوموند أونلاين ' + o.ref);
  // 🔑 تسجيل مستحقّات المحل لدى matene + توليد كود التسوية #MTN-XXXX لهذه الطلبية
  try { await createSettlementCode(env, { kind: 'shop', accountId: s.code, accountName: s.name, accountPhone: s.phone, orderRef: o.ref, productName: p.name + ' × ' + o.qty, amount: amt }); } catch (e) { console.log('store order settle', e.message); }
  // 🔔 إشعار الزبون بتأكيد طلبيته من صاحب المحل (يظهر في جرس 🔔)
  try { await pushCustomer(env, o.phone, 'order', '✅ تم تأكيد طلبيتك',
    `طلبية ${o.ref} (${p.name} × ${o.qty} = ${money(o.amount_dzd)}) تم تأكيدها من ${s.name} — ${o.fulfillment === 'delivery' ? 'سيتواصل معك فريق التوصيل 🛵' : 'يمكنك استلامها من المحل 🏪'}.`, null, o.ref); } catch { }
  const after = p.stock_qty - o.qty;
  try { await botSend(env, 'admin', `✅ <b>أكّد البائع طلبية متجره — ${esc(o.ref)}</b>\n🏪 ${esc(s.name)} (${esc(s.code)})\n🏷 ${esc(p.name)} × ${o.qty} = ${money(o.amount_dzd)}\n📦 ${o.fulfillment === 'delivery' ? '🛵 توصيل لباب الدار' : '🏪 استلام من المتجر'}\n👤 ${esc(o.customer_name)} — ${intl(o.phone)}\n📉 المخزون المتبقّي: ${after}`); } catch { }
  return json({ ok: true, status: 'confirmed', stock_qty: after, low_stock: (after > 0 && after < STORE_LOW_STOCK) ? 1 : 0, sold_out: after <= 0 ? 1 : 0 });
}

// 🎨 رفع الشعار الخاص للبائع (يُستبدل به الشعار الافتراضي المؤقت Theniet Go)
async function partnerLogoUpload(req, env) {
  if (!(await limit(env, 'logo:' + ipOf(req), 30, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b, files } = await parseBody(req);
  const s = await sellerAuth(env, b.code);
  const f = (files.logo || [])[0];
  if (!f) throw bad('اختر صورة الشعار أولاً');
  const fid = await uploadToTg(env, f, 'logo.jpg');
  if (!fid) throw bad('تعذّر رفع الشعار — حاول مجدداً', 502);
  const tbl = s.table === 'go_partners' ? 'go_partners' : 'partner_signups';
  await env.DB.prepare(`UPDATE ${tbl} SET logo_file_id=? WHERE id=?`).bind(fid, s.id).run();
  try { await botSend(env, 'admin', `🎨 <b>رفع بائع شعاره الخاص</b>\n🏪 ${esc(s.name)} (${esc(s.code)})\n✅ سيظهر شعاره لكل الزوار في واجهة متجره وبطاقات منتجاته.`); } catch { }
  return json({ ok: true, logo: fid });
}

// 🔑 تغيير كود الدخول الخاص بالبائع (يُدخل الكود الحالي ثم الجديد) — يبقى ظاهراً للمدير
async function partnerChangeCode(req, env) {
  if (!(await limit(env, 'chc:' + ipOf(req), 12, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const s = await sellerAuth(env, b.code);
  const nc = String(b.new_code || '').trim().toUpperCase();
  if (!CODE_CHANGE_RE.test(nc)) throw bad('الكود الجديد غير صالح — اكتبه بالشكل PREFIX-XXXX (مثال: SHP-1A2B أو MKT-9F3C)');
  if (nc === s.code) throw bad('الكود الجديد مطابق للكود الحالي');
  const prefix = String(s.code.split('-')[0] || '');
  if (prefix && nc.split('-')[0] !== prefix) throw bad(`يجب أن يبدأ الكود الجديد بنفس البادئة «${prefix}-»`);
  const clash1 = await env.DB.prepare('SELECT 1 AS x FROM go_partners WHERE ref=? AND ref<>?').bind(nc, s.code).first();
  const clash2 = await env.DB.prepare('SELECT 1 AS x FROM partner_signups WHERE code=? AND code<>?').bind(nc, s.code).first();
  if (clash1 || clash2) throw bad('هذا الكود مستعمل من طرف حساب آخر — اختر كوداً مختلفاً', 409);
  const old = s.code, t = now();
  if (s.table === 'go_partners') {
    await env.DB.prepare('UPDATE go_partners SET ref=? WHERE id=?').bind(nc, s.id).run();
    await env.DB.prepare('UPDATE partner_signups SET code=? WHERE code=?').bind(nc, old).run();
  } else {
    await env.DB.prepare('UPDATE partner_signups SET code=? WHERE id=?').bind(nc, s.id).run();
  }
  // نقل بيانات المتجر ومحفظة C.Go إلى الكود الجديد
  await env.DB.prepare('UPDATE seller_products SET seller_code=?, updated_at=? WHERE seller_code=?').bind(nc, t, old).run();
  await env.DB.prepare('UPDATE pos_sales SET seller_code=? WHERE seller_code=?').bind(nc, old).run();
  await env.DB.prepare('UPDATE storefront_orders SET seller_code=? WHERE seller_code=?').bind(nc, old).run();
  await env.DB.prepare('UPDATE cgo_wallets SET shop_ref=? WHERE shop_ref=?').bind(nc, old).run().catch(() => { });
  try { await botSend(env, 'admin', `🔑 <b>تغيير كود دخول شريك</b>\n👤 ${esc(s.name)}\nالقديم: <b>${esc(old)}</b>\nالجديد: <b>${esc(nc)}</b>\n✅ الكود الجديد ظاهر ومسجّل عند الإدارة.`); } catch { }
  return json({ ok: true, code: nc, old_code: old });
}

// 📍 تثبيت موقع البائع على الخريطة (إلزامي للظهور للزوار — للبائع بدون محل ثابت)
async function partnerLocationSave(req, env) {
  if (!(await limit(env, 'sloc:' + ipOf(req), 30, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const s = await sellerAuth(env, b.code);
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) throw bad('لم يُلتقط موقعك — اضغط زرّ 📍 واسمح للمتصفح بالوصول للموقع');
  const area = String(b.area || '').trim().slice(0, 80) || s.area || null;
  const street = String(b.street || '').trim().slice(0, 160) || s.street || null;
  if (s.table === 'go_partners') {
    await env.DB.prepare('UPDATE go_partners SET shop_lat=?, shop_lng=?, area=?, street=? WHERE id=?').bind(lat, lng, area, street, s.id).run();
  } else {
    await env.DB.prepare('UPDATE partner_signups SET lat=?, lng=?, area=?, street=? WHERE id=?').bind(lat, lng, area, street, s.id).run();
  }
  return json({ ok: true, lat, lng, area, street });
}

// 🏪 قائمة المتاجر العامة (البائعون الذين يملكون منتجات + موقع GPS + منتج متوفر)
async function sellersPublic(req, env, url) {
  if (!(await limit(env, 'sellers:' + ipOf(req), 150, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const kind = url.searchParams.get('kind');
  const rows = (await env.DB.prepare(
    `SELECT seller_code AS code, COUNT(*) AS n, SUM(CASE WHEN stock_qty>0 THEN 1 ELSE 0 END) AS avail
       FROM seller_products WHERE active=1 GROUP BY seller_code ORDER BY n DESC LIMIT 150`).all()).results || [];
  const out = [];
  for (const r of rows) {
    if (!r.avail) continue;                                   // لا منتجات متوفرة
    const s = await sellerResolve(env, r.code);
    if (!s || !s.active || s.frozen) continue;
    if (s.lat == null || s.lng == null) continue;             // 📍 إلزامية الموقع: لا يظهر للزوار بلا موقع
    if (kind === 'shop' && s.kind !== 'shop') continue;
    if (kind === 'signup' && s.kind === 'shop') continue;
    out.push({ ...sellerPublicView(s), product_count: r.n, available_count: r.avail });
  }
  return json({ sellers: out, count: out.length });
}

// 🏪 واجهة المتجر الفردي للزوار: شعار البائع + اسمه + موقعه + كل منتجاته بالكمية
async function sellerStorefront(req, env, url) {
  if (!(await limit(env, 'store:' + ipOf(req), 300, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const s = await sellerResolve(env, url.searchParams.get('code'));
  if (!s || !s.active || s.frozen) throw bad('هذا المتجر غير متوفر حالياً', 404);
  const products = (await env.DB.prepare('SELECT * FROM seller_products WHERE seller_code=? AND active=1 ORDER BY (stock_qty>0) DESC, id DESC LIMIT 200').bind(s.code).all()).results || [];
  const fset = await followedSet(env, url.searchParams.get('phone'));
  return json({ seller: sellerPublicView(s), products: products.map(p => productPublicView(p, fset.has(s.code))) });
}

// 🛒 كوموند زائر من متجر بائع (🏪 استلام من المتجر أو 🛵 توصيل للمنزل)
async function storefrontOrder(req, env) {
  if (!(await limit(env, 'sto:' + ipOf(req), 15, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b } = await parseBody(req);
  const s = await sellerResolve(env, b.code);
  if (!s || !s.active || s.frozen) throw bad('هذا المتجر غير متوفر حالياً', 404);
  const name = String(b.customer_name || b.name || '').trim().slice(0, 60);
  const phone = normPhone(b.phone);
  if (name.length < 2 || !phone) throw bad('اكتب اسمك ورقم هاتفك');
  await blockGuard(env, phone);   // 🚫 فحص الحظر الشامل قبل قبول الطلب
  const pid = Number(b.product_id), qty = Math.max(1, Math.min(99, Math.floor(num(b.qty, 1))));
  const p = await env.DB.prepare('SELECT * FROM seller_products WHERE id=? AND seller_code=? AND active=1').bind(pid, s.code).first();
  if (!p) throw bad('المنتج غير متوفر', 404);
  if (p.stock_qty <= 0) throw bad('⚠️ نفدت هذه السلعة من المخزون', 409);
  if (p.stock_qty < qty) throw bad(`⚠️ الكمية المطلوبة غير متوفرة — المتوفر ${p.stock_qty} قطعة فقط`, 409);
  const fulfillment = b.fulfillment === 'delivery' ? 'delivery' : 'pickup';
  const address = String(b.address || '').trim().slice(0, 160) || null;
  if (fulfillment === 'delivery' && (!address || address.length < 3)) throw bad('اكتب الحي / عنوان التوصيل');
  const note = String(b.note || '').trim().slice(0, 300) || null;
  const amount = Math.max(0, Math.floor(num(p.price_dzd, 0))) * qty;
  const ref = 'STO-' + randHex(4).toUpperCase(), ts = now();
  await env.DB.prepare('INSERT INTO storefront_orders(ref,seller_code,seller_kind,product_id,product_name,qty,unit_price,amount_dzd,fulfillment,customer_name,phone,address,note,status,day,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,\'pending\',?,?,?)')
    .bind(ref, s.code, s.kind, p.id, p.name, qty, p.price_dzd, amount, fulfillment, name, phone, address, note, dayKey(ts), ts, ts).run();
  // 🔔 إشعار تأكيد الطلبية للزبون (يظهر في جرس 🔔 بمركز الإشعارات)
  try { await pushCustomer(env, phone, 'order', '✅ تم تسجيل طلبيتك بنجاح',
    `طلبك ${ref} من ${s.name} (${p.name} × ${qty}) قيد المراجعة — ستصلك تحديثات الحالة هنا.`, null, ref); } catch { }
  try { await botSend(env, 'admin', `🛒 <b>كوموند جديد من متجر ${esc(s.name)} — ${esc(ref)}</b>\n🏷 ${esc(p.name)} × ${qty} = ${money(amount)}\n📦 ${fulfillment === 'delivery' ? '🛵 توصيل لباب الدار' : '🏪 استلام من المتجر'}\n👤 ${esc(name)} — ${intl(phone)}${address ? '\n📍 ' + esc(address) : ''}${note ? '\n💬 ' + esc(note) : ''}\n🛡️ بانتظار تأكيد البائع من تبويب الكاشير.`); } catch { }
  return json({ ok: true, ref, seller: sellerPublicView(s), product: p.name, qty, amount_dzd: amount, fulfillment, has_location: (s.lat != null && s.lng != null) }, 201);
}

// 🖼 تقديم صور منتجات المتجر وشعارات البائعين (عامة — الشعار ظاهر للزوار)
async function storefrontPhoto(req, env, url) {
  if (!(await limit(env, 'stph:' + ipOf(req), 600, 300))) throw bad('محاولات كثيرة', 429);
  const fid = String(url.searchParams.get('fid') || '');
  if (!fid || fid.length > 400) throw bad('لا توجد صورة', 404);
  const p = await env.DB.prepare('SELECT 1 AS x FROM seller_products WHERE images LIKE ? LIMIT 1').bind('%' + fid + '%').first();
  const s1 = p ? null : await env.DB.prepare('SELECT 1 AS x FROM go_partners WHERE logo_file_id=?').bind(fid).first();
  const s2 = (p || s1) ? null : await env.DB.prepare('SELECT 1 AS x FROM partner_signups WHERE logo_file_id=?').bind(fid).first();
  if (!p && !s1 && !s2) throw bad('لا توجد صورة', 404);
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذّر جلب الصورة', 502);
  return new Response(r.body, { headers: { 'content-type': /\.png$/i.test(f.file_path) ? 'image/png' : 'image/jpeg', 'cache-control': 'public, max-age=3600', ...CORS } });
}

// =====================================================================
//  ❤️ المنظومة التفاعلية: متابعة المحلات + الستوريات (24h) + تفاعل «جادور» + الإشعارات الفورية
// =====================================================================
const STORY_TTL = 86400;                 // ⏱ عمر الستوري: 24 ساعة
const STORY_MAX = 3;                     // 📸 أقصى عدد صور في الستوري الواحد (حتى 3 صور)
const SCHEMA_FLAGS = { loaded: false };  // 🛡️ كشف توفّر جداول/أعمدة المنظومة (تدرّج آمن بلا تعطيل الميزات الحالية)

async function tableOk(env, t) { try { await env.DB.prepare('SELECT 1 AS x FROM ' + t + ' LIMIT 1').all(); return true; } catch { return false; } }
async function colOk(env, t, c) { try { await env.DB.prepare('SELECT ' + c + ' FROM ' + t + ' LIMIT 1').all(); return true; } catch { return false; } }
async function flags(env) {
  if (SCHEMA_FLAGS.loaded) return SCHEMA_FLAGS;
  SCHEMA_FLAGS.follows = await tableOk(env, 'shop_follows');
  SCHEMA_FLAGS.stories = await tableOk(env, 'shop_stories');
  SCHEMA_FLAGS.reactions = await tableOk(env, 'story_reactions');
  SCHEMA_FLAGS.notif = await tableOk(env, 'app_notifications');
  SCHEMA_FLAGS.prodAudience = await colOk(env, 'seller_products', 'audience');
  SCHEMA_FLAGS.prodPromo = await colOk(env, 'seller_products', 'promo_price');
  SCHEMA_FLAGS.promoAudience = await colOk(env, 'shop_promos', 'audience');
  SCHEMA_FLAGS.artisans = await tableOk(env, 'artisans');
  SCHEMA_FLAGS.artisanWorks = await tableOk(env, 'artisan_works');
  SCHEMA_FLAGS.artisanReqs = await tableOk(env, 'artisan_requests');
  SCHEMA_FLAGS.artisanRatings = await tableOk(env, 'artisan_ratings');
  SCHEMA_FLAGS.artisanLogoReqs = await tableOk(env, 'artisan_logo_requests');
  SCHEMA_FLAGS.artTier = await colOk(env, 'artisans', 'tier');
  SCHEMA_FLAGS.artPledge = await colOk(env, 'artisan_requests', 'pledge_ok');
  SCHEMA_FLAGS.artLogoCol = await colOk(env, 'artisans', 'logo_requested');
  SCHEMA_FLAGS.storyMulti = await colOk(env, 'shop_stories', 'media_file_ids');   // 📸 ستوري متعدد الصور (حتى 3)
  SCHEMA_FLAGS.storyProd = await colOk(env, 'shop_stories', 'product_id');        // 🛍️ منتج مرتبط بالستوري
  SCHEMA_FLAGS.storyMod = await colOk(env, 'shop_stories', 'deleted_reason');     // 🗑️ حقول الرقابة الإدارية
  SCHEMA_FLAGS.partnerNotif = await tableOk(env, 'partner_notifications');        // 🔔 إشعارات صاحب المحل
  SCHEMA_FLAGS.jobSeekCols = await colOk(env, 'job_seekers', 'job_type');         // 🧰 نوع العمل + الخصوصية + الشهادة
  SCHEMA_FLAGS.jobMsgs = await tableOk(env, 'job_messages');                      // 💬 المحادثة الداخلية الآمنة
  SCHEMA_FLAGS.jobOfficial = await tableOk(env, 'job_official');                  // 🏛️ كاش عروض التوظيف الرسمية
  SCHEMA_FLAGS.userProfiles = await tableOk(env, 'user_profiles');               // 👤 الحساب الشخصي (صورة + اسم + حضور)
  SCHEMA_FLAGS.userPass = await colOk(env, 'user_profiles', 'password_hash');    // 🔑 كلمة السر (تسجيل الدخول/إنشاء الحساب) — SHA-256
  SCHEMA_FLAGS.userOfficial = await colOk(env, 'user_profiles', 'is_official');  // 👑 الحساب الرسمي الموثّق (Theniet Go 👑)
  SCHEMA_FLAGS.userMeta = await colOk(env, 'user_profiles', 'gender');           // ⚧ الجنس + 🎂 الميلاد + خصوصية الرقم/الميلاد
  SCHEMA_FLAGS.userGoBal = await colOk(env, 'user_profiles', 'go_balance');      // 💰 رصيد Go بالدج (محفظة الحساب)
  SCHEMA_FLAGS.userPlainPass = await colOk(env, 'user_profiles', 'plain_password'); // 🔐 استرجاع الحساب (كلمة السر النصية للمدير العام فقط)
  SCHEMA_FLAGS.userBlocked = await colOk(env, 'user_profiles', 'is_blocked');    // ⛔ حظر/تفعيل الحساب من لوحة الإدارة
  SCHEMA_FLAGS.gameRooms = await tableOk(env, 'game_rooms');                     // 🎮 صالة الألعاب العامة — الغرف
  SCHEMA_FLAGS.gamePlayers = await tableOk(env, 'game_room_players');            // 🎮 لاعبو الغرف العامة (الحضور والمقاعد)
  SCHEMA_FLAGS.userPosts = await tableOk(env, 'user_posts');                     // 🧱 جدار المنشورات الشخصية
  SCHEMA_FLAGS.postAudience = await colOk(env, 'user_posts', 'audience');        // 🌍/👥 جمهور المنشور (عام/أصدقاء)
  SCHEMA_FLAGS.postVideo = await colOk(env, 'user_posts', 'video_url');          // 🎬 رابط فيديو المنشور (مشغّل نظيف)
  SCHEMA_FLAGS.friendGroups = await tableOk(env, 'friend_groups');               // 👥 مجموعات الأصدقاء
  SCHEMA_FLAGS.groupMsgs = await tableOk(env, 'group_messages');                 // 💬 رسائل المجموعات
  SCHEMA_FLAGS.postReact = await tableOk(env, 'post_reactions');                 // ❤️👍😂😢 تفاعلات المنشورات
  SCHEMA_FLAGS.postComments = await tableOk(env, 'post_comments');               // 💬 تعليقات المنشورات
  SCHEMA_FLAGS.contactMsgs = await tableOk(env, 'contact_messages');             // 💬 محادثة الزبون مع البائع/صاحب الإعلان
  SCHEMA_FLAGS.goTransfers = await tableOk(env, 'go_transfers');                 // 💸 تحويلات رصيد Go بين الأصدقاء
  SCHEMA_FLAGS.friendReqs = await tableOk(env, 'friend_requests');               // ➕👥 طلبات الإضافة والحظر
  SCHEMA_FLAGS.friendMsgs = await tableOk(env, 'friend_messages');               // 💬 المحادثة الخاصة بين الأصدقاء
  SCHEMA_FLAGS.userReports = await tableOk(env, 'user_reports');                 // 🛡️ شكاوى وبلاغات المستخدمين
  SCHEMA_FLAGS.calls = await tableOk(env, 'calls');                              // 📞 المكالمات الصوتية (WebRTC)
  SCHEMA_FLAGS.callSignals = await tableOk(env, 'call_signals');                 // 📡 إشارات الاتصال (offer/answer/ice)
  SCHEMA_FLAGS.jewelWallets = await tableOk(env, 'jewel_wallets');             // 💎 محفظة المجوهرات
  SCHEMA_FLAGS.jewelLedger  = await tableOk(env, 'jewel_ledger');              // 💎 سجل حركات المجوهرات
  SCHEMA_FLAGS.giftsTable   = await tableOk(env, 'gifts');                     // 🎁 صندوق الهدايا الـ7
  SCHEMA_FLAGS.postGifts    = await tableOk(env, 'post_gifts');                // 🎁 هدايا المنشورات والفيديوهات
  SCHEMA_FLAGS.postDonations = await tableOk(env, 'post_donations');           // 💝 تبرعات رصيد Go للمبادرات الخيرية
  SCHEMA_FLAGS.cashoutProofs = await tableOk(env, 'cashout_proofs');           // 💵 سجل السحب النقدي الموثّق (بطاقة التعريف)
  SCHEMA_FLAGS.postCharity  = await colOk(env, 'user_posts', 'is_charity');     // 🤝 منشور مبادرة خيرية
  SCHEMA_FLAGS.postCharShow = await colOk(env, 'user_posts', 'charity_show_total'); // 👁️ إظهار/إخفاء حصيلة التبرعات
  SCHEMA_FLAGS.userPartnerBal = await colOk(env, 'user_profiles', 'partner_balance'); // 🏪 رصيد المحل الشريك
  SCHEMA_FLAGS.cgoLedgerPay = await colOk(env, 'cgo_ledger', 'payment_status');    // 💵 تصنيف شحن C.Go (مدفوع نقداً / دين كريدي)
  SCHEMA_FLAGS.gameEvents   = await tableOk(env, 'game_events');               // 💬 أحداث غرفة اللعب (دردشة/تفاعل/مايك/WebRTC)
  SCHEMA_FLAGS.reportEvidence = await tableOk(env, 'report_evidence');         // 🛡️ لقطة الشاشة كدليل بلاغ
  SCHEMA_FLAGS.gameStats    = await tableOk(env, 'game_player_stats');         // ⭐ Theniet Games — ملف اللاعب (نيفو/ربح/خسارة + خصوصية الهدايا)
  SCHEMA_FLAGS.gameSpectators = await tableOk(env, 'game_spectators');         // 👁️ مشاهدو غرف اللعب الحيّة
  SCHEMA_FLAGS.productGifts  = await tableOk(env, 'product_gifts');            // 🛍️🎁 هدايا المنتجات الحقيقية لصديق
  SCHEMA_FLAGS.settlementCodes = await tableOk(env, 'settlement_codes');       // 🔑 أكواد تسوية المستحقات (matene #MTN-XXXX)
  SCHEMA_FLAGS.favoriteLinks  = await tableOk(env, 'favorite_links');          // ⭐ المفضّلون المتبادلون (زبون↔سائق/طاكسي · سائق/محل↔زبون)
  SCHEMA_FLAGS.driverNotifs   = await tableOk(env, 'driver_notifications');    // 🔔 إشعارات السائق
  SCHEMA_FLAGS.driverSub      = await colOk(env, 'drivers', 'sub_expires_at'); // 💳 تاريخ انتهاء اشتراك السائق
  SCHEMA_FLAGS.animalCols     = await colOk(env, 'market_posts', 'animal_type'); // 🐾 حقول قسم الحيوانات
  SCHEMA_FLAGS.phoneProofCols = await colOk(env, 'market_posts', 'has_box');     // 📱 حقول التوثيق الذكي للهواتف (الباطة + نوع الوثيقة)
  SCHEMA_FLAGS.userModerator   = await colOk(env, 'user_profiles', 'is_moderator'); // 🛡️ مراقبو Theniet Go
  SCHEMA_FLAGS.adminDelegates  = await tableOk(env, 'admin_delegates');           // 🕐 النيابة المؤقتة (Temporary Acting Manager)
  SCHEMA_FLAGS.moderatorLogs   = await tableOk(env, 'moderator_logs');            // 🛡️ سجلّ إجراءات المراقبين
  SCHEMA_FLAGS.postReports     = await tableOk(env, 'post_reports');              // 🛡️ بلاغات المنشورات
  SCHEMA_FLAGS.postCharityTotal = await colOk(env, 'user_posts', 'charity_total_dzd'); // 💰 المبلغ الإجمالي المطلوب
  SCHEMA_FLAGS.postCharityDocs  = await colOk(env, 'user_posts', 'charity_docs');      // 📄 صور الوثائق والأدلة
  SCHEMA_FLAGS.postCharityStatus = await colOk(env, 'user_posts', 'charity_status');   // ⏳ حالة المراجعة
  SCHEMA_FLAGS.postCharityKind  = await colOk(env, 'user_posts', 'charity_kind');      // 🤝 نوع الحالة الإنسانية (حريق منزل/مرض شديد/بدون مأوى)
  SCHEMA_FLAGS.postMissing      = await colOk(env, 'user_posts', 'is_missing');        // 🚨 بلاغ شخص مفقود
  SCHEMA_FLAGS.postMissingPhone = await colOk(env, 'user_posts', 'missing_phone');     // 📞 رقم هاتف أهل المفقود
  SCHEMA_FLAGS.postSighting     = await colOk(env, 'post_comments', 'sighting_lat');   // 📍 تعليقات رؤية المفقود على الخريطة
  SCHEMA_FLAGS.voiceRooms       = await tableOk(env, 'voice_rooms');             // 🎙️ الغرف الصوتية المباشرة
  SCHEMA_FLAGS.voiceSeats       = await tableOk(env, 'voice_room_seats');        // 🎙️ مقاعد الغرف الصوتية (8)
  SCHEMA_FLAGS.voiceMsgs        = await tableOk(env, 'voice_room_messages');     // 💬 رسائل الغرف الصوتية
  SCHEMA_FLAGS.voiceReports     = await tableOk(env, 'voice_room_reports');      // 🛡️ بلاغات الغرف الصوتية
  SCHEMA_FLAGS.userRechargeAgent = await colOk(env, 'user_profiles', 'is_recharge_agent'); // 🛡️💳 وكلاء الشحن والرصيد
  SCHEMA_FLAGS.topupRequests     = await tableOk(env, 'topup_requests');         // 💳 طلبات الشحن (مجوهرات/رصيد Go)
  SCHEMA_FLAGS.invitations      = await tableOk(env, 'invitations');           // 💌 بطاقات الدعوة الذكية التفاعلية
  SCHEMA_FLAGS.inviteRsvps      = await tableOk(env, 'invitation_rsvps');      // 🎟️ تأكيدات حضور الضيوف (RSVP)
  SCHEMA_FLAGS.loaded = true;
  return SCHEMA_FLAGS;
}
async function safeAll(env, sql, ...binds) { try { return (await env.DB.prepare(sql).bind(...binds).all()).results || []; } catch { return []; } }
async function safeFirst(env, sql, ...binds) { try { return await env.DB.prepare(sql).bind(...binds).first(); } catch { return null; } }

// 👥 عدد متابعي محل + هل يتابعه رقم الزبون المعطى
async function followInfo(env, code, phone) {
  const c = await safeFirst(env, 'SELECT COUNT(*) AS n FROM shop_follows WHERE seller_code=?', code);
  let following = 0;
  const p = normPhone(phone);
  if (p) {
    const f = await safeFirst(env, 'SELECT 1 AS x FROM shop_follows WHERE seller_code=? AND follower_phone=?', code, p);
    following = f ? 1 : 0;
  }
  return { followers: c ? (c.n || 0) : 0, following };
}

// مجموعة أكواد المحلات التي يتابعها رقم معيّن (لاستعمالها في تصفية العرض العام)
async function followedSet(env, phone) {
  const p = normPhone(phone);
  if (!p) return new Set();
  const rows = await safeAll(env, 'SELECT seller_code FROM shop_follows WHERE follower_phone=?', p);
  return new Set(rows.map(r => r.seller_code));
}

// 🔔 إرسال إشعار فوري داخل التطبيق (جرس 🔔) لكل متابعي المحل عند نشر منتج/تخفيض/ستوري
async function notifyFollowers(env, seller, kind, title, body, refId) {
  if (!seller || !seller.code) return 0;
  const rows = await safeAll(env, 'SELECT follower_phone AS phone FROM shop_follows WHERE seller_code=?', seller.code);
  if (!rows.length) return 0;
  const t = now();
  const stmts = [];
  for (const r of rows) {
    if (!r.phone) continue;
    stmts.push(env.DB.prepare('INSERT INTO app_notifications(phone,seller_code,seller_name,kind,title,body,ref_id,is_read,created_at) VALUES(?,?,?,?,?,?,?,0,?)')
      .bind(r.phone, seller.code, seller.name || null, kind, title || null, body || null, refId || null, t));
  }
  if (!stmts.length) return 0;
  try { await env.DB.batch(stmts); } catch { return 0; }
  return stmts.length;
}

// 🔔 مركز الإشعارات الذكي للزبون — إشعار مباشر لرقم الزبون
//    (تأكيد الطلب + زرّ التتبّع · التتبّع الحيّ والوصول · عقد كراء السيارة · تجاوز الكيلومترات)
//    يُخزَّن في جدول customer_notifications ويُدمج مع إشعارات المتابعة في جرس 🔔 نفسه.
async function pushCustomer(env, phone, kind, title, body, linkUrl, refId) {
  const p = normPhone(phone);
  if (!p) return 0;
  try {
    await env.DB.prepare('INSERT INTO customer_notifications(phone,kind,title,body,link_url,ref_id,is_read,created_at) VALUES(?,?,?,?,?,?,0,?)')
      .bind(p, kind || 'system', title || null, body || null, linkUrl || null, refId != null ? String(refId) : null, now()).run();
    return 1;
  } catch { return 0; }
}
// 🔗 رابط التتبّع المباشر لطلبية (يفتح الخريطة مباشرة بلا إدخال يدوي — يحتوي مرجع الطلب ورمزه السرّي)
const orderTrackLink = o => (o && o.code) ? `/track?id=${encodeURIComponent(o.code)}${o.track_token ? '&k=' + encodeURIComponent(o.track_token) : ''}` : null;

// ❤️ متابعة / إلغاء متابعة محل — المعرّف = كود المحل + هاتف الزبون
async function shopFollow(req, env) {
  if (!(await limit(env, 'flw:' + ipOf(req), 90, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const s = await sellerResolve(env, b.code);
  if (!s || !s.active || s.frozen) throw bad('هذا المحل غير متوفر حالياً', 404);
  const phone = normPhone(b.phone);
  if (!phone) throw bad('اكتب رقم هاتفك حتى تصلك إشعارات المحل');
  await blockGuard(env, phone);
  const name = String(b.name || '').trim().slice(0, 60) || null;
  const act = b.action === 'unfollow' ? 'unfollow' : 'follow';
  try {
    if (act === 'unfollow') {
      await env.DB.prepare('DELETE FROM shop_follows WHERE seller_code=? AND follower_phone=?').bind(s.code, phone).run();
    } else {
      await env.DB.prepare('INSERT INTO shop_follows(seller_code,seller_kind,follower_phone,follower_name,created_at) VALUES(?,?,?,?,?) ' +
        'ON CONFLICT(seller_code,follower_phone) DO UPDATE SET follower_name=COALESCE(excluded.follower_name,follower_name)')
        .bind(s.code, s.kind, phone, name, now()).run();
    }
  } catch { throw bad('المنظومة التفاعلية غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503); }
  const info = await followInfo(env, s.code, phone);
  return json({ ok: true, action: act, following: info.following, followers: info.followers, seller: sellerPublicView(s) });
}

// 📊 حالة المتابعة لمحل معيّن (عام — تُستعمل في بطاقات المحلات)
async function shopFollowStatus(req, env, url) {
  const code = String(url.searchParams.get('code') || '').trim().toUpperCase();
  if (!code) throw bad('حدّد المحل');
  const info = await followInfo(env, code, url.searchParams.get('phone'));
  return json({ ok: true, code, ...info });
}

// ❤️ متابَعاتي: قائمة المحلات التي يتابعها الزبون
async function myFollows(req, env) {
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) return json({ ok: true, shops: [], count: 0 });
  const rows = await safeAll(env, 'SELECT seller_code, created_at FROM shop_follows WHERE follower_phone=? ORDER BY id DESC LIMIT 200', phone);
  const out = [];
  for (const r of rows) {
    const s = await sellerResolve(env, r.seller_code);
    if (!s || !s.active || s.frozen) continue;
    const fi = await followInfo(env, s.code, phone);
    out.push({ ...sellerPublicView(s), followed_at: r.created_at, followers: fi.followers, following: 1 });
  }
  return json({ ok: true, shops: out, count: out.length });
}

// ❤️ متابَعاتي (الجديد): كل منشورات/عروض/ستوريات المحلات التي يتابعها الزبون — الأحدث أولاً
async function followsFeed(req, env) {
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) return json({ ok: true, items: [], email: null });
  const frows = await safeAll(env, 'SELECT seller_code FROM shop_follows WHERE follower_phone=?', phone);
  const codes = frows.map(r => r.seller_code).filter(Boolean);
  if (!codes.length) return json({ ok: true, items: [] });
  const ph = codes.map(() => '?').join(',');
  const items = [];
  // 🔥 عروض المحلات المتابَعة (shop_promos)
  const promos = await safeAll(env,
    `SELECT p.*, s.name AS shop_name, s.ref AS shop_code, s.logo_file_id AS shop_logo, s.area AS shop_area,
            s.street AS shop_street, s.shop_lat AS shop_lat, s.shop_lng AS shop_lng, s.is_vip AS shop_is_vip
       FROM shop_promos p JOIN go_partners s ON s.id=p.shop_id
      WHERE p.active=1 AND p.status='approved' AND s.active=1 AND s.ref IN (${ph})
      ORDER BY p.id DESC LIMIT 40`, ...codes);
  for (const r of promos) {
    const v = publicPromoView(r, false, true);
    items.push({ type: 'promo', created_at: r.created_at, promo: v });
  }
  // 📦 منتجات البائعين المتابَعين (seller_products)
  const f = await flags(env);
  const prodCols = f.prodAudience ? 'id,seller_code,seller_kind,name,price_dzd,stock_qty,details,images,active,audience' + (f.prodPromo ? ',promo_price' : '') : 'id,seller_code,seller_kind,name,price_dzd,stock_qty,details,images,active';
  const prods = await safeAll(env,
    `SELECT ${prodCols} FROM seller_products WHERE active=1 AND stock_qty>0 AND seller_code IN (${ph}) ORDER BY id DESC LIMIT 40`, ...codes);
  for (const p of prods) {
    const s = await sellerResolve(env, p.seller_code);
    if (!s || !s.active || s.frozen) continue;
    if (p.audience === 'followers') { /* يتابعه فعلاً ⇒ مسموح */ }
    items.push({
      type: 'product', created_at: p.created_at || 0, code: s.code,
      seller: sellerPublicView(s), product: productPublicView(p, true)
    });
  }
  // 🎬 ستوريات المحلات المتابَعة (shop_stories)
  if (f.stories) {
    const stories = await safeAll(env,
      `SELECT id,ref,seller_code,seller_name,caption,media_file_id,audience,jadore_count,created_at FROM shop_stories
        WHERE active=1 AND expires_at>? AND seller_code IN (${ph}) ORDER BY id DESC LIMIT 40`, now(), ...codes);
    for (const st of stories) {
      items.push({ type: 'story', created_at: st.created_at, story: { id: st.id, ref: st.ref, seller_code: st.seller_code, seller_name: st.seller_name, caption: st.caption, has_media: st.media_file_id ? 1 : 0, fid: st.media_file_id || null, jadore_count: st.jadore_count || 0 } });
    }
  }
  items.sort((x, y) => (y.created_at || 0) - (x.created_at || 0));
  return json({ ok: true, items: items.slice(0, 80) });
}

// 🎬 الستوريات الحيّة (آخر 24 ساعة) — مجمّعة حسب المحل
async function storiesPublic(req, env, url) {
  const f = await flags(env);
  if (!f.stories) return json({ ok: true, stories: [], shops: [] });
  const phone = normPhone(url.searchParams.get('phone'));
  const extraCols = (f.storyMulti ? ',st.media_file_ids' : '') + (f.storyProd ? ',st.product_id' : '');
  const rows = await safeAll(env,
    `SELECT st.id,st.ref,st.seller_code,st.seller_name,st.caption,st.media_file_id${extraCols},st.audience,st.jadore_count,st.created_at,st.expires_at,
            s.name AS shop_name, s.logo_file_id AS shop_logo, s.area AS shop_area, s.street AS shop_street, s.shop_lat AS shop_lat, s.shop_lng AS shop_lng
       FROM shop_stories st LEFT JOIN go_partners s ON s.ref=st.seller_code
      WHERE st.active=1 AND st.expires_at>? ORDER BY st.id DESC LIMIT 200`, now());
  // 🛍️ منتجات الستوريات المرتبطة بالطلب الفوري (Instant Order from Story)
  const pids = f.storyProd ? [...new Set(rows.map(r => Number(r.product_id) || 0).filter(Boolean))] : [];
  const pmap = new Map();
  if (pids.length) {
    const ph = pids.map(() => '?').join(',');
    const prods = await safeAll(env, `SELECT id,seller_code,name,price_dzd,stock_qty,images FROM seller_products WHERE id IN (${ph})`, ...pids);
    for (const p of prods) pmap.set(p.id, p);
  }
  const fset = await followedSet(env, phone);
  let reacted = new Set();
  if (phone) {
    const rr = await safeAll(env, 'SELECT story_id FROM story_reactions WHERE phone=?', phone);
    reacted = new Set(rr.map(x => x.story_id));
  }
  const list = [];
  for (const st of rows) {
    const following = fset.has(st.seller_code);
    if (st.audience === 'followers' && !following) continue;   // 🔒 ستوري حصري للمتابعين
    const fids = f.storyMulti ? JSON_ARR(st.media_file_ids) : [];
    if (!fids.length && st.media_file_id) fids.push(st.media_file_id);
    let product = null;
    if (f.storyProd && st.product_id) {
      const p = pmap.get(Number(st.product_id));
      if (p && p.seller_code === st.seller_code && Number(p.stock_qty) > 0) {
        const imgs = JSON_ARR(p.images);
        product = { id: p.id, name: p.name, price_dzd: p.price_dzd, image: imgs[0] || null };
      }
    }
    list.push({
      id: st.id, ref: st.ref, seller_code: st.seller_code,
      seller_name: st.seller_name || st.shop_name || null, seller_logo: st.shop_logo || null,
      seller_area: st.shop_area || null, seller_street: st.shop_street || null,
      seller_lat: (st.shop_lat != null ? st.shop_lat : null), seller_lng: (st.shop_lng != null ? st.shop_lng : null),
      caption: st.caption || null, has_media: fids.length ? 1 : 0,
      fid: fids[0] || null, fids, product,
      audience: st.audience || 'public', jadore_count: st.jadore_count || 0,
      reacted: reacted.has(st.id) ? 1 : 0, created_at: st.created_at, expires_at: st.expires_at
    });
  }
  const map = new Map();
  for (const s of list) {
    if (!map.has(s.seller_code)) map.set(s.seller_code, { seller_code: s.seller_code, seller_name: s.seller_name, seller_logo: s.seller_logo, seller_area: s.seller_area, following: fset.has(s.seller_code) ? 1 : 0, count: 0, latest: s.created_at });
    map.get(s.seller_code).count++;
  }
  return json({ ok: true, stories: list, shops: [...map.values()] });
}

// 🎬 نشر ستوري جديد من صاحب المحل (يختفي تلقائياً بعد 24 ساعة)
async function storyCreate(req, env) {
  if (!(await limit(env, 'str:' + ipOf(req), 30, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.stories) throw bad('المنظومة التفاعلية غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const { b, files } = await parseBody(req);
  const s = await sellerAuth(env, b.code);
  const caption = String(b.caption || '').trim().slice(0, 200) || null;
  const audience = b.audience === 'followers' ? 'followers' : 'public';
  // 📸 دعم حتى 3 صور في الستوري الواحد (media_file_ids = JSON)
  const shots = (files.story || []).slice(0, STORY_MAX);
  const fids = [];
  for (const ff of shots) { try { const id = await uploadToTg(env, ff, 'story.jpg'); if (id) fids.push(id); } catch (e) { console.log('story upload', e.message); } }
  if (!fids.length && !caption) throw bad('أضف صورة (حتى 3) أو نصّاً للستوري');
  // 🛍️ منتج مرتبط اختياري (للطلب الفوري من داخل الستوري)
  let pid = null;
  if (f.storyProd && b.product_id) {
    const p = await safeFirst(env, 'SELECT id FROM seller_products WHERE id=? AND seller_code=? AND active=1', Number(b.product_id), s.code);
    if (p) pid = p.id;
  }
  const ref = 'STR-' + randHex(4).toUpperCase(), t = now();
  let r;
  if (f.storyMulti) {
    if (f.storyProd) {
      r = await env.DB.prepare('INSERT INTO shop_stories(ref,seller_code,seller_kind,seller_name,caption,media_file_id,media_file_ids,product_id,audience,jadore_count,views,active,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,0,0,1,?,?)')
        .bind(ref, s.code, s.kind, s.name, caption, fids[0] || null, JSON.stringify(fids), pid, audience, t + STORY_TTL, t).run();
    } else {
      r = await env.DB.prepare('INSERT INTO shop_stories(ref,seller_code,seller_kind,seller_name,caption,media_file_id,media_file_ids,audience,jadore_count,views,active,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?,0,0,1,?,?)')
        .bind(ref, s.code, s.kind, s.name, caption, fids[0] || null, JSON.stringify(fids), audience, t + STORY_TTL, t).run();
    }
  } else {
    r = await env.DB.prepare('INSERT INTO shop_stories(ref,seller_code,seller_kind,seller_name,caption,media_file_id,audience,jadore_count,views,active,expires_at,created_at) VALUES(?,?,?,?,?,?,?,0,0,1,?,?)')
      .bind(ref, s.code, s.kind, s.name, caption, fids[0] || null, audience, t + STORY_TTL, t).run();
  }
  await notifyFollowers(env, s, 'story', `🔔 جديد من ${s.name}`, 'تم نشر 📸 ستوري جديد الآن — اضغط للمشاهدة!', r.meta.last_row_id);
  return json({ ok: true, id: r.meta.last_row_id, images: fids.length, expires_at: t + STORY_TTL }, 201);
}

// ❤️ جادور: تفاعل على الستوري (تبديل إعجاب) + عدّاد حيّ
async function storyJadore(req, env) {
  if (!(await limit(env, 'jad:' + ipOf(req), 180, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.stories) throw bad('المنظومة التفاعلية غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const id = Number(b.story_id);
  const phone = normPhone(b.phone);
  if (!id || !phone) throw bad('تعذّر تسجيل التفاعل');
  const st = await safeFirst(env, 'SELECT id,jadore_count,expires_at,active FROM shop_stories WHERE id=?', id);
  if (!st || !st.active || st.expires_at <= now()) throw bad('انتهت هذه الستوري', 404);
  let reacted = 1;
  const ex = await safeFirst(env, 'SELECT 1 AS x FROM story_reactions WHERE story_id=? AND phone=?', id, phone);
  if (ex) {
    await env.DB.prepare('DELETE FROM story_reactions WHERE story_id=? AND phone=?').bind(id, phone).run();
    await env.DB.prepare('UPDATE shop_stories SET jadore_count=MAX(0,jadore_count-1) WHERE id=?').bind(id).run();
    reacted = 0;
  } else {
    await env.DB.prepare('INSERT INTO story_reactions(story_id,phone,created_at) VALUES(?,?,?)').bind(id, phone, now()).run();
    await env.DB.prepare('UPDATE shop_stories SET jadore_count=jadore_count+1 WHERE id=?').bind(id).run();
  }
  const c = await safeFirst(env, 'SELECT jadore_count FROM shop_stories WHERE id=?', id);
  return json({ ok: true, reacted, jadore_count: c ? (c.jadore_count || 0) : 0 });
}

// 🖼 تقديم صورة الستوري (عامة) — تدعم الصور الثلاث للستوري الواحد
async function storyPhoto(req, env, url) {
  if (!(await limit(env, 'stp:' + ipOf(req), 600, 300))) throw bad('محاولات كثيرة', 429);
  const fid = String(url.searchParams.get('fid') || '');
  if (!fid || fid.length > 400) throw bad('لا توجد صورة', 404);
  const fl = await flags(env);
  const ok = fl.storyMulti
    ? await safeFirst(env, 'SELECT 1 AS x FROM shop_stories WHERE media_file_id=? OR media_file_ids LIKE ? LIMIT 1', fid, '%' + fid + '%')
    : await safeFirst(env, 'SELECT 1 AS x FROM shop_stories WHERE media_file_id=? LIMIT 1', fid);
  if (!ok) throw bad('لا توجد صورة', 404);
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذّر جلب الصورة', 502);
  return new Response(r.body, { headers: { 'content-type': /\.png$/i.test(f.file_path) ? 'image/png' : 'image/jpeg', 'cache-control': 'public, max-age=3600', ...CORS } });
}

// 🛍️ الطلب الفوري من داخل الستوري (Instant Order from Story) —
//    يختار الزبون الكمية، ثم 🏪 استلام من المحل أو 🛵 توصيل لباب الدار؛ فيصل الطلب للتاجر ولنظام التوصيل فوراً.
async function storyOrder(req, env) {
  if (!(await limit(env, 'sto:' + ipOf(req), 15, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.stories) throw bad('المنظومة التفاعلية غير مفعّلة بعد', 503);
  const { b } = await parseBody(req);
  const sid = Number(b.story_id);
  const story = await safeFirst(env, 'SELECT * FROM shop_stories WHERE id=? AND active=1 AND expires_at>?', sid, now());
  if (!story) throw bad('هذه الستوري لم تعد متوفرة', 404);
  const s = await sellerResolve(env, story.seller_code);
  if (!s || !s.active || s.frozen) throw bad('هذا المتجر غير متوفر حالياً', 404);
  const name = String(b.customer_name || b.name || '').trim().slice(0, 60);
  const phone = normPhone(b.phone);
  if (name.length < 2 || !phone) throw bad('اكتب اسمك ورقم هاتفك');
  await blockGuard(env, phone);
  const pid = Number(b.product_id || (f.storyProd ? story.product_id : 0));
  const p = await env.DB.prepare('SELECT * FROM seller_products WHERE id=? AND seller_code=? AND active=1').bind(pid, s.code).first();
  if (!p) throw bad('المنتج غير متوفر', 404);
  const qty = Math.max(1, Math.min(99, Math.floor(num(b.qty, 1))));
  if (p.stock_qty <= 0) throw bad('⚠️ نفدت هذه السلعة من المخزون', 409);
  if (p.stock_qty < qty) throw bad(`⚠️ الكمية المطلوبة غير متوفرة — المتوفر ${p.stock_qty} قطعة فقط`, 409);
  const fulfillment = b.fulfillment === 'delivery' ? 'delivery' : 'pickup';
  const address = String(b.address || '').trim().slice(0, 160) || null;
  if (fulfillment === 'delivery' && (!address || address.length < 3)) throw bad('اكتب الحي / عنوان التوصيل');
  const noteExtra = '🎬 من الستوري ' + story.ref;
  const note = (String(b.note || '').trim().slice(0, 240) ? String(b.note).trim().slice(0, 240) + ' — ' + noteExtra : noteExtra);
  const amount = Math.max(0, Math.floor(num(p.price_dzd, 0))) * qty;
  const ref = 'STO-' + randHex(4).toUpperCase(), ts = now();
  await env.DB.prepare('INSERT INTO storefront_orders(ref,seller_code,seller_kind,product_id,product_name,qty,unit_price,amount_dzd,fulfillment,customer_name,phone,address,note,status,day,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,\'pending\',?,?,?)')
    .bind(ref, s.code, s.kind, p.id, p.name, qty, p.price_dzd, amount, fulfillment, name, phone, address, note, dayKey(ts), ts, ts).run();
  // 🛵 التوصيل للمنزل ⇒ إنشاء طلبية توصيل فورية في نظام التوصيل
  let delivery_code = null, delivery_link = null;
  if (fulfillment === 'delivery') {
    try {
      const S = await getSettings(env);
      const fee = Math.max(0, Math.floor(num(S.local_fee_dzd, 100)));
      const o = await autoDeliveryOrder(env, S, req, {
        name, phone, dropLabel: address || (s.area || 'ثنية الحد'), itemsTotal: amount, fee,
        shopName: s.name, itemTitle: p.name, note: '🎬 كوموند من ستوري ' + s.name
      });
      delivery_code = o ? o.code : null;
      delivery_link = o ? orderTrackLink(o) : null;
    } catch (e) { console.log('story delivery', e.message); }
  }
  // 🔔 إشعار تأكيد الطلبية للزبون (مع زرّ التتبّع على الخريطة عند اختيار التوصيل)
  try { await pushCustomer(env, phone, 'order', '✅ تم تسجيل طلبيتك بنجاح',
    delivery_code
      ? `طلبك ${ref} من ${s.name} — طلبية توصيل ${delivery_code} قيد المعالجة. اضغط هنا لتتبّع موقع الطلبية على الخريطة (GPS).`
      : `طلبك ${ref} من ${s.name} (${p.name} × ${qty}) قيد المراجعة — ستصلك تحديثات الحالة هنا.`,
    delivery_link, ref); } catch { }
  try {
    await botSend(env, 'admin', `🛍️ <b>طلب فوري من ستوري ${esc(s.name)} — ${esc(ref)}</b>\n🏷 ${esc(p.name)} × ${qty} = ${money(amount)}\n📦 ${fulfillment === 'delivery' ? '🛵 توصيل لباب الدار' : '🏪 استلام من المحل'}\n👤 ${esc(name)} — ${intl(phone)}${address ? '\n📍 ' + esc(address) : ''}\n🎬 من الستوري ${esc(story.ref)}${delivery_code ? '\n🛵 طلبية التوصيل: ' + esc(delivery_code) : ''}\n🛡️ بانتظار تأكيد صاحب المحل.`);
  } catch { }
  return json({ ok: true, ref, delivery_code, seller: sellerPublicView(s), product: p.name, qty, amount_dzd: amount, fulfillment, has_location: (s.lat != null && s.lng != null) }, 201);
}

// 📊 لوحة التاجر: 👥 المتابعون + 🛍️ الزبائن الأوفياء + ❤️ إجمالي جادور
async function partnerInsights(req, env) {
  if (!(await limit(env, 'pin:' + ipOf(req), 90, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const s = await sellerAuth(env, b.code);
  const f = await flags(env);
  const followers = f.follows
    ? (await safeAll(env, 'SELECT follower_phone AS phone, follower_name AS name, created_at FROM shop_follows WHERE seller_code=? ORDER BY id DESC LIMIT 300', s.code))
    : [];
  const loyal = await safeAll(env,
    `SELECT phone, MAX(customer_name) AS name, COUNT(*) AS orders, COALESCE(SUM(amount_dzd),0) AS amount
       FROM storefront_orders WHERE seller_code=? AND status IN ('pending','confirmed','delivered')
      GROUP BY phone ORDER BY orders DESC, amount DESC LIMIT 200`, s.code);
  const jadore = f.stories ? await safeFirst(env, 'SELECT COALESCE(SUM(jadore_count),0) AS n, COUNT(*) AS c FROM shop_stories WHERE seller_code=?', s.code) : null;
  const liveStories = f.stories ? await safeFirst(env, 'SELECT COUNT(*) AS n FROM shop_stories WHERE seller_code=? AND active=1 AND expires_at>?', s.code, now()) : null;
  return json({
    ok: true,
    seller: sellerPublicView(s),
    follower_count: followers.length,
    followers: followers.map(x => ({ name: x.name || 'زبون', phone: x.phone, created_at: x.created_at })),
    loyal_count: loyal.length,
    loyal: loyal.map(x => ({ name: x.name || 'زبون', phone: x.phone, orders: x.orders, amount: x.amount })),
    jadore_total: jadore ? (jadore.n || 0) : 0,
    stories_count: jadore ? (jadore.c || 0) : 0,
    live_stories: liveStories ? (liveStories.n || 0) : 0
  });
}

// 📊 تقارير المعاملات والأداء الذكي للتاجر (لوحة partner.html): سجل يومي/شهري + مساعد الذكاء التجاري
async function partnerReports(req, env) {
  if (!(await limit(env, 'prp:' + ipOf(req), 90, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const s = await sellerAuth(env, b.code);
  const today = dayKey(), month = today.slice(0, 7);
  const one = async (sql, ...a) => { const r = await safeFirst(env, sql, ...a); return { count: r ? (r.n || 0) : 0, amount: r ? (r.amt || 0) : 0 }; };
  // 💵 سجل المعاملات: اليوم (إجمالي المداخيل + عدد العمليات)
  const dayS = await one('SELECT COUNT(*) AS n, COALESCE(SUM(amount_dzd),0) AS amt FROM pos_sales WHERE seller_code=? AND day=?', s.code, today);
  const dayO = await one("SELECT COUNT(*) AS n, COALESCE(SUM(amount_dzd),0) AS amt FROM storefront_orders WHERE seller_code=? AND day=? AND status IN ('pending','confirmed','delivered')", s.code, today);
  // 📆 سجل المعاملات الشهري
  const monS = await one("SELECT COUNT(*) AS n, COALESCE(SUM(amount_dzd),0) AS amt FROM pos_sales WHERE seller_code=? AND day LIKE ?", s.code, month + '%');
  const monO = await one("SELECT COUNT(*) AS n, COALESCE(SUM(amount_dzd),0) AS amt FROM storefront_orders WHERE seller_code=? AND day LIKE ? AND status IN ('pending','confirmed','delivered')", s.code, month + '%');
  // 📈 إجمالي كل الفترات
  const totS = await one('SELECT COUNT(*) AS n, COALESCE(SUM(amount_dzd),0) AS amt FROM pos_sales WHERE seller_code=?', s.code);
  // 🔎 اتجاه المبيعات: آخر 7 أيام مقابل الـ7 السابقة (لكشف التراجع وإطلاق التنبيه التحفيزي)
  const t = now();
  const d0 = t - 7 * 86400, d1 = t - 14 * 86400;
  const last7 = await safeFirst(env, 'SELECT COALESCE(SUM(amount_dzd),0) AS amt FROM pos_sales WHERE seller_code=? AND created_at>=?', s.code, d0);
  const prev7 = await safeFirst(env, 'SELECT COALESCE(SUM(amount_dzd),0) AS amt FROM pos_sales WHERE seller_code=? AND created_at>=? AND created_at<?', s.code, d1, d0);
  const last3 = await safeFirst(env, 'SELECT COUNT(*) AS n FROM pos_sales WHERE seller_code=? AND created_at>=?', s.code, t - 3 * 86400);
  const prodA = await safeFirst(env, 'SELECT COUNT(*) AS n FROM seller_products WHERE seller_code=? AND active=1', s.code);
  const products_active = prodA ? (prodA.n || 0) : 0;
  const last7amt = last7 ? (last7.amt || 0) : 0, prev7amt = prev7 ? (prev7.amt || 0) : 0;
  const sellers = { today: dayS.count, today_amount: dayS.amount, month: monS.count, month_amount: monS.amount,
    orders_today: dayO.count, orders_month: monO.count, total: totS.count, total_amount: totS.amount };
  // 💡 مساعد الذكاء التجاري: يراقب الحركة ويقترح إجراءً تحفيزياً عند التراجع
  let alert = 0, pct = 0, reason = '';
  if (!products_active) { alert = 1; reason = 'لا توجد أي منتجات منشورة في متجرك بعد'; }
  else if (prev7amt > 0 && last7amt < prev7amt * 0.7) { alert = 1; pct = Math.round((1 - last7amt / prev7amt) * 100); reason = `تراجع المبيعات بنسبة ${pct}% مقارنة بالأسبوع الماضي`; }
  else if (prev7amt > 0 && last7amt === 0) { alert = 1; reason = 'لا توجد أي مبيعات خلال الأسبوع الأخير'; }
  else if (totS.count > 0 && (!last3 || (last3.n || 0) === 0)) { alert = 1; reason = 'لا توجد مبيعات خلال آخر 3 أيام'; }
  const advisor = {
    alert,
    pct,
    reason,
    title: '💡 تنبيه لزيادة مبيعاتك',
    message: alert
      ? `${reason ? reason + '! ' : ''}ننصحك بنشر سلعة/سيارة جديدة الآن أو إطلاق تخفيض (بروموسيون) لجذب الزبائن والمتابعين.`
      : 'أداؤك مستقرّ — واصل النشر والعروض لجذب المزيد من الزبائن! 🚀'
  };
  return json({ ok: true, seller: sellerPublicView(s), stats: sellers, advisor, last7_amount: last7amt, prev7_amount: prev7amt });
}

// 🔔 قائمة الإشعارات داخل التطبيق لزبون (جرس 🔔) — إشعارات المتابعة + إشعارات الطلبات الذكية
async function notificationsList(req, env, url) {
  const phone = normPhone(url.searchParams.get('phone'));
  if (!phone) return json({ ok: true, items: [], unread: 0 });
  const follow = await safeAll(env, 'SELECT id,seller_code,seller_name,kind,title,body,ref_id,is_read,created_at FROM app_notifications WHERE phone=? ORDER BY id DESC LIMIT 40', phone);
  const smart = await safeAll(env, 'SELECT id,kind,title,body,link_url,ref_id,is_read,created_at FROM customer_notifications WHERE phone=? ORDER BY id DESC LIMIT 40', phone);
  const items = follow
    .concat(smart.map(x => ({ id: 'c' + x.id, kind: x.kind, title: x.title, body: x.body, link: x.link_url, ref_id: x.ref_id, is_read: x.is_read, created_at: x.created_at })))
    .sort((a, b) => (b.created_at || 0) - (a.created_at || 0)).slice(0, 40);
  const ua = await safeFirst(env, 'SELECT COUNT(*) AS n FROM app_notifications WHERE phone=? AND is_read=0', phone);
  const uc = await safeFirst(env, 'SELECT COUNT(*) AS n FROM customer_notifications WHERE phone=? AND is_read=0', phone);
  return json({ ok: true, items, unread: (ua ? (ua.n || 0) : 0) + (uc ? (uc.n || 0) : 0) });
}

// ✅ تعليم كل إشعارات الزبون كمقروءة (المتابعة + الطلبات الذكية)
async function notificationsRead(req, env) {
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) return json({ ok: true });
  await env.DB.prepare('UPDATE app_notifications SET is_read=1 WHERE phone=? AND is_read=0').bind(phone).run().catch(() => { });
  await env.DB.prepare('UPDATE customer_notifications SET is_read=1 WHERE phone=? AND is_read=0').bind(phone).run().catch(() => { });
  return json({ ok: true });
}

// 🔔 تنبيهات الإدارة لصاحب المحل داخل حسابه (بوابة التاجر /partner.html)
async function partnerNotifications(req, env) {
  const b = await req.json().catch(() => ({}));
  const s = await sellerAuth(env, b.code);
  const f = await flags(env);
  if (!f.partnerNotif) return json({ ok: true, items: [], unread: 0 });
  const items = await safeAll(env, 'SELECT id,kind,title,body,ref_id,is_read,created_at FROM partner_notifications WHERE seller_code=? ORDER BY id DESC LIMIT 40', s.code);
  const u = await safeFirst(env, 'SELECT COUNT(*) AS n FROM partner_notifications WHERE seller_code=? AND is_read=0', s.code);
  return json({ ok: true, items, unread: u ? (u.n || 0) : 0 });
}
async function partnerNotificationsRead(req, env) {
  const b = await req.json().catch(() => ({}));
  const s = await sellerAuth(env, b.code);
  const f = await flags(env);
  if (f.partnerNotif) await env.DB.prepare('UPDATE partner_notifications SET is_read=1 WHERE seller_code=? AND is_read=0').bind(s.code).run().catch(() => { });
  return json({ ok: true });
}

// 📸 لوحة المدير: مراقبة كل الستوريات المنشورة (النشطة + المحذوفة رقابياً) مع بيانات الناشر
async function adminStories(env) {
  const f = await flags(env);
  if (!f.stories) return json({ ok: true, stories: [] });
  const multCols = f.storyMulti ? ',st.media_file_ids' : '';
  const modCols = f.storyMod ? ',st.deleted_at,st.deleted_reason,st.deleted_by' : '';
  const rows = await safeAll(env,
    `SELECT st.id,st.ref,st.seller_code,st.seller_name,st.seller_kind,st.caption,st.media_file_id${multCols},st.jadore_count,st.views,st.active,st.expires_at,st.created_at${modCols},
            s.phone AS shop_phone, s.logo_file_id AS shop_logo
       FROM shop_stories st LEFT JOIN go_partners s ON s.ref=st.seller_code
      ORDER BY st.id DESC LIMIT 400`);
  const t0 = now();
  return json({
    ok: true, stories: (rows || []).map(st => {
      const fids = f.storyMulti ? JSON_ARR(st.media_file_ids) : [];
      if (!fids.length && st.media_file_id) fids.push(st.media_file_id);
      return {
        id: st.id, ref: st.ref, seller_code: st.seller_code, seller_name: st.seller_name || null,
        seller_kind: st.seller_kind || 'shop', seller_phone: st.shop_phone || null, seller_logo: st.shop_logo || null,
        caption: st.caption || null, fids, has_media: fids.length ? 1 : 0, fid: fids[0] || null,
        jadore_count: st.jadore_count || 0, views: st.views || 0,
        active: st.active ? 1 : 0, expired: (st.expires_at && st.expires_at <= t0) ? 1 : 0,
        deleted_at: st.deleted_at || null, deleted_reason: st.deleted_reason || null, deleted_by: st.deleted_by || null,
        created_at: st.created_at, expires_at: st.expires_at
      };
    })
  });
}

// 🗑️ حذف ستوري رقابياً من لوحة المدير + إرسال تنبيه فوري لصاحب المحل في حسابه
async function adminStoryDelete(req, env) {
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id || b.story_id);
  if (!id) throw bad('حدّد الستوري المطلوب حذفه');
  const f = await flags(env);
  if (!f.stories) throw bad('المنظومة التفاعلية غير مفعّلة بعد', 503);
  const st = await safeFirst(env, 'SELECT id,ref,seller_code,seller_name FROM shop_stories WHERE id=?', id);
  if (!st) throw bad('الستوري غير موجودة', 404);
  const reason = String(b.reason || '').trim().slice(0, 300) || 'عدم مطابقة الصورة لمعايير الجودة (وضوح/أناقة/ملاءمة).';
  const t = now();
  if (f.storyMod) {
    await env.DB.prepare('UPDATE shop_stories SET active=0, deleted_at=?, deleted_reason=?, deleted_by=? WHERE id=?').bind(t, reason, 'admin', id).run();
  } else {
    await env.DB.prepare('UPDATE shop_stories SET active=0 WHERE id=?').bind(id).run();
  }
  if (f.partnerNotif) {
    try {
      await env.DB.prepare('INSERT INTO partner_notifications(seller_code,kind,title,body,ref_id,is_read,created_at) VALUES(?,?,?,?,?,0,?)')
        .bind(st.seller_code, 'story', '🗑️ حُذفت إحدى ستورياتك', `تم حذف ستوري (${st.ref}) من طرف إدارة Theniet Go لعدم مطابقته معايير الجودة. السبب: ${reason}`, id, t).run();
    } catch (e) { console.log('partner notif', e.message); }
  }
  try { await botSend(env, 'admin', `🗑️ <b>حذف ستوري رقابياً — ${esc(st.ref)}</b>\n🏪 ${esc(st.seller_name || st.seller_code)} (${esc(st.seller_code)})\n📝 ${esc(reason)}\n🔔 أُرسل تنبيه لصاحب المحل في حسابه.`); } catch { }
  return json({ ok: true });
}

// =====================================================================
//  🛠️ الحرفيون والمهنيون: تسجيل الحرفيّ + معرض أعماله + طلبات الزبائن بالخريطة + إدارة المدير
//  آراء: 🟢 متاح اليوم (آخر ظهور = اليوم) · ⚪ غير متصل منذ مدة (غاب أكثر من 3 أيام)
// =====================================================================
const ARTISAN_CATS = ['building', 'plumbing', 'electricity', 'painting', 'carpentry', 'hvac', 'mechanic', 'appliances'];
const ARTISAN_CAT_AR = {
  building: 'البناء', plumbing: 'السباكة والترصيص', electricity: 'الكهرباء المعمارية', painting: 'الدهان والديكور',
  carpentry: 'النجارة والألمنيوم', hvac: 'التبريد والتكييف', mechanic: 'الميكانيك وكهرباء السيارات', appliances: 'تصليح الأجهزة الكهرومنزلية'
};
const ARTISAN_OFFLINE_SECS = 3 * 86400;      // ⚪ غير متصل منذ مدة (أكثر من 3 أيام)
// 🏅 تصنيف الحرفي: pro = مهني محترف (مشمول بضمان المعاينة) · new = 🆕 جديد في المهنة (تخفيض خاص)
const ARTISAN_TIER_AR = { pro: '🏅 مهني محترف', new: '🆕 جديد في المهنة' };
const artTierOf = a => (String(a && a.tier) === 'new') ? 'new' : 'pro';
const artDiscOf = a => Math.max(0, Math.min(90, Math.floor(num(a && a.discount_pct))));
const numOrNull = v => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };

// مؤشّر التواجد الذكي الحيّ: 🟢 online (ظهور اليوم) · 🟡 recent (خلال 3 أيام) · ⚪ away (غاب أكثر من 3 أيام)
function artisanPresence(a) {
  const t = now();
  const ls = numOrNull(a.last_seen);
  const online = ls ? (dayKey(ls) === dayKey(t)) : false;
  const away = !ls || (t - ls) > ARTISAN_OFFLINE_SECS;
  return {
    presence: online ? 'online' : (away ? 'away' : 'recent'),
    online_today: online ? 1 : 0, away: away ? 1 : 0, last_seen: ls || null
  };
}

async function artisanResolve(env, code) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) return null;
  return await safeFirst(env, 'SELECT * FROM artisans WHERE ref=?', c);
}
async function artisanAuth(env, code) {
  const a = await artisanResolve(env, code);
  if (!a) throw bad('كود الحرفيّ غير صالح — تواصل مع إدارة Theniet Go', 404);
  if (a.blocked) throw bad('🚫 حسابك محظور من إدارة Theniet Go. تواصل مع إدارة المنصة.', 403);
  if (!a.active) throw bad('الحساب غير مفعّل', 403);
  return a;
}
async function artisanSettingsView(env) {
  const st = await getSettings(env);
  return { free_mode: num(st.artisans_free_mode ?? 1) ? 1 : 0, fee_dzd: Math.max(0, Math.floor(num(st.artisans_fee_dzd))) };
}
function artisanWorksView(rows) {
  return (rows || []).map(w => ({ id: w.id, images: JSON_ARR(w.images), caption: w.caption || null, created_at: w.created_at }));
}
function artisanRequestView(r) {
  return {
    id: r.id, ref: r.ref, customer_name: r.customer_name, phone: r.phone,
    description: r.description, photos: JSON_ARR(r.photos),
    lat: r.lat, lng: r.lng, area: r.area || null, status: r.status,
    delay_minutes: r.delay_minutes || 0, delay_note: r.delay_note || null,
    pledge_ok: r.pledge_ok || 0,
    created_at: r.created_at, updated_at: r.updated_at
  };
}
// ⚖️ الحرفيّ المحترف لا تُكشف له بيانات الزبون (الاسم/الهاتف/GPS) حتى يقبل التعهّد القانوني
function artisanReqForArtisan(r, a) {
  const v = artisanRequestView(r);
  if (artTierOf(a) === 'new' || num(r.pledge_ok)) return { ...v, locked: 0 };
  return { ...v, customer_name: null, phone: null, lat: null, lng: null, locked: 1 };
}
// عرض عام لبطاقة الحرفيّ (بلا بيانات خاصة) — يُستعمل في واجهة الزوار
function artisanPublicView(a, works) {
  const fee = Math.max(0, Math.floor(num(a.fee_dzd)));
  return {
    ref: a.ref, name: a.name, category: a.category, category_ar: ARTISAN_CAT_AR[a.category] || a.category,
    experience_years: a.experience_years || 0, bio: a.bio || null,
    work_start: a.work_start || null, work_end: a.work_end || null,
    avatar: a.avatar_file_id || null, photos: JSON_ARR(a.photos),
    area: a.area || null, street: a.street || null, lat: a.lat, lng: a.lng,
    has_location: (a.lat != null && a.lng != null),
    rating: a.rating || 0, orders_count: a.orders_count || 0,
    tier: artTierOf(a), tier_ar: ARTISAN_TIER_AR[artTierOf(a)], discount_pct: artDiscOf(a),
    rating_up: num(a.rating_up) || 0, rating_down: num(a.rating_down) || 0,
    logo_requested: num(a.logo_requested) || 0,
    free_mode: num(a.free_mode) ? 1 : 0, fee_dzd: fee,
    works: works || [],
    ...artisanPresence(a)
  };
}
function artisanAdminView(a) {
  return {
    ref: a.ref, name: a.name, phone: a.phone, category: a.category, category_ar: ARTISAN_CAT_AR[a.category] || a.category,
    experience_years: a.experience_years || 0, bio: a.bio || null,
    work_start: a.work_start || null, work_end: a.work_end || null,
    avatar: a.avatar_file_id || null, photos: JSON_ARR(a.photos),
    area: a.area || null, street: a.street || null, lat: a.lat, lng: a.lng,
    approved: a.approved ? 1 : 0, blocked: a.blocked ? 1 : 0, active: a.active ? 1 : 0,
    free_mode: num(a.free_mode) ? 1 : 0, fee_dzd: Math.max(0, Math.floor(num(a.fee_dzd))),
    rating: a.rating || 0, orders_count: a.orders_count || 0,
    tier: artTierOf(a), tier_ar: ARTISAN_TIER_AR[artTierOf(a)], discount_pct: artDiscOf(a),
    rating_up: num(a.rating_up) || 0, rating_down: num(a.rating_down) || 0,
    logo_requested: num(a.logo_requested) || 0,
    created_at: a.created_at, ...artisanPresence(a)
  };
}

// 🛠️ تسجيل حرفيّ جديد (يُنشأ بكود ART-XXXX ثم يعتمده المدير) — الاسم/اللقب + الهاتف + الحرفة + الخبرة + الأوقات + الصور
async function artisanRegister(req, env) {
  if (!(await limit(env, 'areg:' + ipOf(req), 12, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.artisans) throw bad('قسم الحرفيين غير مفعّل بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const { b, files } = await parseBody(req);
  const name = String(b.name || '').trim().slice(0, 80);
  if (name.length < 3) throw bad('اكتب الاسم واللقب');
  const phone = normPhone(b.phone);
  if (!phone) throw bad('اكتب رقم هاتفك بشكل صحيح');
  await blockGuard(env, phone);
  const category = String(b.category || '').trim();
  if (!ARTISAN_CATS.includes(category)) throw bad('اختر الحرفة من القائمة');
  const ex = await safeFirst(env, 'SELECT ref FROM artisans WHERE phone=?', phone);
  if (ex) throw bad('هذا الرقم مسجّل مسبقاً — استعمل كود الدخول الخاص بك (ART-XXXX)', 409);
  const exp = Math.max(0, Math.min(80, Math.floor(num(b.experience_years, 0))));
  const bio = String(b.bio || '').trim().slice(0, 400) || null;
  const ws = /^\d{1,2}:\d{2}$/.test(String(b.work_start || '')) ? String(b.work_start) : null;
  const we = /^\d{1,2}:\d{2}$/.test(String(b.work_end || '')) ? String(b.work_end) : null;
  const lat = numOrNull(b.lat), lng = numOrNull(b.lng);
  const area = String(b.area || '').trim().slice(0, 80) || null;
  const street = String(b.street || '').trim().slice(0, 120) || null;
  const imgs = await uploadMany(env, files.art, 'artwork.jpg');
  const avatar = (files.avt && files.avt[0]) ? await uploadToTg(env, files.avt[0], 'artisan.jpg') : null;
  // 🏅 تصنيف الحرفي: مهني محترف (pro) أو جديد في المهنة (new) مع نسبة تخفيضه
  const tier = (String(b.tier || '') === 'new') ? 'new' : 'pro';
  const disc = (tier === 'new') ? Math.max(0, Math.min(90, Math.floor(num(b.discount_pct, 0)))) : 0;
  const st = await artisanSettingsView(env);
  const t = now();
  const ref = 'ART-' + randHex(4).toUpperCase();
  let cols = 'ref,name,phone,category,experience_years,bio,work_start,work_end,avatar_file_id,photos,lat,lng,area,street,approved,blocked,active,free_mode,fee_dzd,rating,orders_count,last_seen,created_at,updated_at';
  let ph = '?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,0,1,?,?,0,0,?,?,?';
  const binds = [ref, name, phone, category, exp, bio, ws, we, avatar, JSON.stringify(imgs), lat, lng, area, street, st.free_mode, st.fee_dzd, t, t, t];
  if (f.artTier) { cols += ',tier,discount_pct'; ph += ',?,?'; binds.push(tier, disc); }
  await env.DB.prepare(`INSERT INTO artisans(${cols}) VALUES(${ph})`).bind(...binds).run();
  return json({ ok: true, ref, approved: 0, pending: 1, tier, discount_pct: disc, message: 'تم تسجيلك بنجاح ✅ — حسابك بانتظار اعتماد الإدارة' }, 201);
}

// 🛠️ دخول الحرفيّ بكوْده (ART-XXXX) — يُحدِّث مؤشّر التواجد الحيّ ويعيد بطاقته + طلباته + أعماله
async function artisanLogin(req, env) {
  if (!(await limit(env, 'algn:' + ipOf(req), 90, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.artisans) throw bad('قسم الحرفيين غير مفعّل بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const b = await req.json().catch(() => ({}));
  const a = await artisanResolve(env, b.code);
  if (!a) throw bad('كود الحرفيّ غير صالح', 404);
  if (a.blocked) throw bad('🚫 حسابك محظور من إدارة Theniet Go', 403);
  const t = now();
  await env.DB.prepare('UPDATE artisans SET last_seen=?, updated_at=? WHERE id=?').bind(t, t, a.id).run().catch(() => { });
  a.last_seen = t;
  const works = await safeAll(env, 'SELECT id,images,caption,created_at FROM artisan_works WHERE artisan_ref=? ORDER BY id DESC LIMIT 60', a.ref);
  const requests = await safeAll(env, 'SELECT * FROM artisan_requests WHERE artisan_ref=? ORDER BY (status=\'pending\') DESC, id DESC LIMIT 100', a.ref);
  return json({
    ok: true,
    artisan: artisanPublicView(a, artisanWorksView(works)),
    owner_phone: a.phone || null,
    requests: (requests || []).map(r => artisanReqForArtisan(r, a)),
    settings: await artisanSettingsView(env),
    approved: a.approved ? 1 : 0, blocked: a.blocked ? 1 : 0, active: a.active ? 1 : 0
  });
}

// 🛠️ تعديل بطاقة الحرفيّ: أوقات العمل + نبذة + الموقع + الصورة الشخصية (ويُحدِّث ظهوره الحيّ)
async function artisanProfileSave(req, env) {
  const f = await flags(env);
  if (!f.artisans) throw bad('قسم الحرفيين غير مفعّل بعد', 503);
  const { b, files } = await parseBody(req);
  const a = await artisanAuth(env, b.code);
  const sets = [], binds = [];
  if ('name' in b) { const n = String(b.name || '').trim().slice(0, 80); if (n.length >= 3) { sets.push('name=?'); binds.push(n); } }
  if ('experience_years' in b) { sets.push('experience_years=?'); binds.push(Math.max(0, Math.min(80, Math.floor(num(b.experience_years, 0))))); }
  if ('bio' in b) { sets.push('bio=?'); binds.push(String(b.bio || '').trim().slice(0, 400) || null); }
  if ('work_start' in b) { sets.push('work_start=?'); binds.push(/^\d{1,2}:\d{2}$/.test(String(b.work_start || '')) ? String(b.work_start) : null); }
  if ('work_end' in b) { sets.push('work_end=?'); binds.push(/^\d{1,2}:\d{2}$/.test(String(b.work_end || '')) ? String(b.work_end) : null); }
  if ('area' in b) { sets.push('area=?'); binds.push(String(b.area || '').trim().slice(0, 80) || null); }
  if ('street' in b) { sets.push('street=?'); binds.push(String(b.street || '').trim().slice(0, 120) || null); }
  if ('category' in b && ARTISAN_CATS.includes(String(b.category))) { sets.push('category=?'); binds.push(String(b.category)); }
  const la = numOrNull(b.lat), ln = numOrNull(b.lng);
  if (la != null && ln != null) { sets.push('lat=?'); binds.push(la); sets.push('lng=?'); binds.push(ln); }
  const av = (files.avt && files.avt[0]) ? await uploadToTg(env, files.avt[0], 'artisan.jpg') : null;
  if (av) { sets.push('avatar_file_id=?'); binds.push(av); }
  const t = now();
  sets.push('last_seen=?'); binds.push(t);
  sets.push('updated_at=?'); binds.push(t);
  await env.DB.prepare(`UPDATE artisans SET ${sets.join(',')} WHERE id=?`).bind(...binds, a.id).run();
  return json({ ok: true });
}

// 🖼 إضافة صورة من أعمال الحرفيّ السابقة إلى معرضه (Portfolio)
async function artisanWorkAdd(req, env) {
  const f = await flags(env);
  if (!f.artisans) throw bad('قسم الحرفيين غير مفعّل بعد', 503);
  const { b, files } = await parseBody(req);
  const a = await artisanAuth(env, b.code);
  const imgs = await uploadMany(env, files.art, 'artwork.jpg');
  if (!imgs.length) throw bad('اختر صورة من أعمالك السابقة');
  const caption = String(b.caption || '').trim().slice(0, 200) || null;
  const t = now();
  const r = await env.DB.prepare('INSERT INTO artisan_works(artisan_ref,images,caption,created_at) VALUES(?,?,?,?)')
    .bind(a.ref, JSON.stringify(imgs), caption, t).run();
  await env.DB.prepare('UPDATE artisans SET last_seen=?, updated_at=? WHERE id=?').bind(t, t, a.id).run().catch(() => { });
  return json({ ok: true, id: r.meta.last_row_id }, 201);
}

// 🗑 حذف صورة من معرض أعمال الحرفيّ
async function artisanWorkDelete(req, env) {
  const b = await req.json().catch(() => ({}));
  const a = await artisanAuth(env, b.code);
  const id = Number(b.id);
  if (!id) throw bad('حدّد الصورة');
  await env.DB.prepare('DELETE FROM artisan_works WHERE id=? AND artisan_ref=?').bind(id, a.ref).run();
  return json({ ok: true });
}

// 📩 طلب خدمة من الزبون لحرفيّ: الاسم واللقب + الهاتف + وصف الأشغال + الموقع على الخريطة (GPS) + صورة مكان الأشغال
async function artisanRequestCreate(req, env) {
  if (!(await limit(env, 'arq:' + ipOf(req), 30, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.artisans) throw bad('قسم الحرفيين غير مفعّل بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const { b, files } = await parseBody(req);
  const a = await artisanResolve(env, b.ref);
  if (!a || !a.approved || a.blocked || !a.active) throw bad('هذا الحرفيّ غير متوفر حالياً', 404);
  const name = String(b.name || '').trim().slice(0, 80);
  if (name.length < 3) throw bad('اكتب اسمك ولقبك');
  const phone = normPhone(b.phone);
  if (!phone) throw bad('اكتب رقم هاتفك بشكل صحيح');
  await blockGuard(env, phone);
  const desc = String(b.description || '').trim().slice(0, 800);
  if (desc.length < 5) throw bad('اكتب وصفاً مفصّلاً للأشغال التي تريد إنجازها');
  const lat = numOrNull(b.lat), lng = numOrNull(b.lng);
  if (lat == null || lng == null) throw bad('حدّد مكان العمل على الخريطة (GPS)');
  const imgs = await uploadMany(env, files.art, 'worksite.jpg');
  const area = String(b.area || '').trim().slice(0, 80) || null;
  const t = now();
  const ref = 'ARQ-' + randHex(4).toUpperCase();
  const r = await env.DB.prepare('INSERT INTO artisan_requests(ref,artisan_ref,customer_name,phone,description,photos,lat,lng,area,status,delay_minutes,artisan_seen,created_at,updated_at) ' +
    'VALUES(?,?,?,?,?,?,?,?,?,?,0,0,?,?)')
    .bind(ref, a.ref, name, phone, desc, JSON.stringify(imgs), lat, lng, area, 'pending', t, t).run();
  await env.DB.prepare('UPDATE artisans SET orders_count=orders_count+1 WHERE id=?').bind(a.id).run().catch(() => { });
  return json({
    ok: true, ref, id: r.meta.last_row_id,
    message: '🤝 تم إرسال طلبك بنجاح! تنبيه هام: اتّفقوا على السعر النهائي بوضوح قبل بداية الخدمة. وفي حال واجهت أي مشكل أو إخلال بالاتفاق، تفضل بإرسال شكوى في التطبيق لنحفظ حقك!'
  }, 201);
}

// 🔄 تحديث حالة الطلب من طرف الحرفيّ (قبول / في الطريق / منجز / إلغاء)
async function artisanRequestStatus(req, env) {
  const b = await req.json().catch(() => ({}));
  const a = await artisanAuth(env, b.code);
  const id = Number(b.id);
  const status = String(b.status || '');
  if (!id) throw bad('حدّد الطلب');
  if (!['pending', 'accepted', 'on_the_way', 'done', 'cancelled'].includes(status)) throw bad('حالة غير صالحة');
  await env.DB.prepare('UPDATE artisan_requests SET status=?, artisan_seen=1, updated_at=? WHERE id=? AND artisan_ref=?').bind(status, now(), id, a.ref).run();
  await env.DB.prepare('UPDATE artisans SET last_seen=?, updated_at=? WHERE id=?').bind(now(), now(), a.id).run().catch(() => { });
  return json({ ok: true });
}

// ⏱ زرّ تعديل الوقت عند التأخر (Delay Notice): يحدّد الحرفيّ مدة التأخير وسببها
async function artisanRequestDelay(req, env) {
  const b = await req.json().catch(() => ({}));
  const a = await artisanAuth(env, b.code);
  const id = Number(b.id);
  if (!id) throw bad('حدّد الطلب');
  const mins = Math.max(5, Math.min(600, Math.floor(num(b.delay_minutes, 15))));
  const note = String(b.delay_note || '').trim().slice(0, 200) || null;
  await env.DB.prepare('UPDATE artisan_requests SET delay_minutes=?, delay_note=?, artisan_seen=1, updated_at=? WHERE id=? AND artisan_ref=?')
    .bind(mins, note, now(), id, a.ref).run();
  await env.DB.prepare('UPDATE artisans SET last_seen=?, updated_at=? WHERE id=?').bind(now(), now(), a.id).run().catch(() => { });
  return json({ ok: true, delay_minutes: mins, delay_note: note });
}

// ⚖️ تعهّد الحرفيّ المحترف بتحمّل المسؤولية — وبعد قبوله تُكشف له بيانات الزبون (الاسم/الهاتف/GPS) كاملة
async function artisanPledge(req, env) {
  const f = await flags(env);
  if (!f.artisans || !f.artPledge) throw bad('الميزة غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const b = await req.json().catch(() => ({}));
  const a = await artisanAuth(env, b.code);
  const id = Number(b.id);
  if (!id) throw bad('حدّد الطلب');
  const t = now();
  await env.DB.prepare('UPDATE artisan_requests SET pledge_ok=1, artisan_seen=1, updated_at=? WHERE id=? AND artisan_ref=?')
    .bind(t, id, a.ref).run();
  await env.DB.prepare('UPDATE artisans SET last_seen=?, updated_at=? WHERE id=?').bind(t, t, a.id).run().catch(() => { });
  const row = await safeFirst(env, 'SELECT * FROM artisan_requests WHERE id=? AND artisan_ref=?', id, a.ref);
  return json({ ok: true, request: row ? artisanReqForArtisan(row, a) : null });
}

// 👍/👎 تقييم الزبون للحرفيّ بعد التعامل معه — تقييم واحد لكل طلب (upsert بحسب request_id)
async function artisanRate(req, env) {
  if (!(await limit(env, 'artrate:' + ipOf(req), 60, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.artisans || !f.artisanRatings) throw bad('الميزة غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id);
  if (!id) throw bad('حدّد الطلب');
  const phone = normPhone(b.phone);
  if (!phone) throw bad('اكتب رقم هاتفك بشكل صحيح');
  const value = num(b.value) > 0 ? 1 : (num(b.value) < 0 ? -1 : 0);
  if (!value) throw bad('اختر تقييمك (👍 خدمة ممتازة أو 👎 غير مرضية)');
  const r = await safeFirst(env, 'SELECT id, artisan_ref, phone FROM artisan_requests WHERE id=?', id);
  if (!r) throw bad('الطلب غير موجود', 404);
  if (r.phone !== phone) throw bad('يمكنك تقييم هذا الحرفيّ فقط بعد أن يطلبك', 403);
  const t = now();
  await env.DB.prepare('INSERT INTO artisan_ratings(artisan_ref,request_id,phone,value,created_at,updated_at) VALUES(?,?,?,?,?,?) ' +
    'ON CONFLICT(request_id) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at')
    .bind(r.artisan_ref, id, phone, value, t, t).run();
  const up = await safeFirst(env, 'SELECT COUNT(*) AS n FROM artisan_ratings WHERE artisan_ref=? AND value=1', r.artisan_ref);
  const dn = await safeFirst(env, 'SELECT COUNT(*) AS n FROM artisan_ratings WHERE artisan_ref=? AND value=-1', r.artisan_ref);
  const rating_up = up ? (up.n || 0) : 0;
  const rating_down = dn ? (dn.n || 0) : 0;
  await env.DB.prepare('UPDATE artisans SET rating_up=?, rating_down=?, updated_at=? WHERE ref=?').bind(rating_up, rating_down, t, r.artisan_ref).run();
  return json({ ok: true, rating_up, rating_down, my_value: value });
}

// 🎨 طلب الحرفيّ من إدارة Theniet Go تصميم شعار احترافي له (يظهر فوراً في لوحة المدير — قسم الحرفيين)
async function artisanLogoRequest(req, env) {
  if (!(await limit(env, 'artlogo:' + ipOf(req), 20, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.artisans || !f.artisanLogoReqs) throw bad('الميزة غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const b = await req.json().catch(() => ({}));
  const a = await artisanAuth(env, b.code);
  const note = String(b.note || '').trim().slice(0, 300) || null;
  const t = now();
  const ex = await safeFirst(env, "SELECT id FROM artisan_logo_requests WHERE artisan_ref=? AND status='pending'", a.ref);
  if (!ex) await env.DB.prepare('INSERT INTO artisan_logo_requests(artisan_ref,status,note,created_at) VALUES(?,?,?,?)').bind(a.ref, 'pending', note, t).run();
  else if (note) await env.DB.prepare('UPDATE artisan_logo_requests SET note=? WHERE id=?').bind(note, ex.id).run();
  if (f.artLogoCol) await env.DB.prepare('UPDATE artisans SET logo_requested=1, last_seen=?, updated_at=? WHERE id=?').bind(t, t, a.id).run();
  else await env.DB.prepare('UPDATE artisans SET last_seen=?, updated_at=? WHERE id=?').bind(t, t, a.id).run().catch(() => { });
  return json({ ok: true, message: '🎨 تم إرسال طلبك لإدارة Theniet Go — سنصمّم لك شعاراً احترافياً في أقرب وقت' });
}

// 🔎 قائمة الحرفيين المعتمدين (عامة) — مع الفلترة بالحرفة والبحث
async function artisansPublic(req, env, url) {
  const f = await flags(env);
  if (!f.artisans) return json({ ok: true, artisans: [], categories: ARTISAN_CAT_AR });
  const cat = String(url.searchParams.get('cat') || '').trim();
  const q = String(url.searchParams.get('q') || '').trim().slice(0, 40);
  let sql = 'SELECT * FROM artisans WHERE active=1 AND approved=1 AND blocked=0';
  const binds = [];
  if (ARTISAN_CATS.includes(cat)) { sql += ' AND category=?'; binds.push(cat); }
  if (q) { sql += ' AND (name LIKE ? OR area LIKE ? OR street LIKE ?)'; binds.push('%' + q + '%', '%' + q + '%', '%' + q + '%'); }
  sql += ' ORDER BY (last_seen IS NULL), last_seen DESC, id DESC LIMIT 200';
  const rows = await safeAll(env, sql, ...binds);
  const list = [];
  for (const a of rows) {
    const works = await safeAll(env, 'SELECT id,images,caption,created_at FROM artisan_works WHERE artisan_ref=? ORDER BY id DESC LIMIT 12', a.ref);
    list.push(artisanPublicView(a, artisanWorksView(works)));
  }
  return json({ ok: true, artisans: list, categories: ARTISAN_CAT_AR });
}

// 🔎 بطاقة حرفيّ واحدة مع كل معرض أعماله (عامة)
async function artisanDetail(req, env, url) {
  const f = await flags(env);
  if (!f.artisans) throw bad('قسم الحرفيين غير مفعّل بعد', 503);
  const a = await artisanResolve(env, url.searchParams.get('ref'));
  if (!a || !a.approved || a.blocked || !a.active) throw bad('هذا الحرفيّ غير متوفر حالياً', 404);
  const works = await safeAll(env, 'SELECT id,images,caption,created_at FROM artisan_works WHERE artisan_ref=? ORDER BY id DESC LIMIT 80', a.ref);
  return json({ ok: true, artisan: artisanPublicView(a, artisanWorksView(works)) });
}

// 🖼 تقديم صور الحرفيين/الأعمال/الطلبات (عامة)
async function artisanPhoto(req, env, url) {
  if (!(await limit(env, 'arp:' + ipOf(req), 900, 300))) throw bad('محاولات كثيرة', 429);
  const fid = String(url.searchParams.get('fid') || '');
  if (!fid || fid.length > 400) throw bad('لا توجد صورة', 404);
  const like = '%' + fid.replace(/[%_\\]/g, '') + '%';
  let ok = await safeFirst(env, 'SELECT 1 AS x FROM artisans WHERE avatar_file_id=? OR photos LIKE ? LIMIT 1', fid, like);
  if (!ok) ok = await safeFirst(env, 'SELECT 1 AS x FROM artisan_works WHERE images LIKE ? LIMIT 1', like);
  if (!ok) ok = await safeFirst(env, 'SELECT 1 AS x FROM artisan_requests WHERE photos LIKE ? LIMIT 1', like);
  if (!ok) throw bad('لا توجد صورة', 404);
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذّر جلب الصورة', 502);
  return new Response(r.body, { headers: { 'content-type': /\.png$/i.test(f.file_path) ? 'image/png' : 'image/jpeg', 'cache-control': 'public, max-age=3600', ...CORS } });
}

// 👑 إدارة الحرفيين (المدير العام): قائمة + إعدادات الوضع المجاني/الدفع
async function adminArtisans(env) {
  const f = await flags(env);
  const settings = await artisanSettingsView(env);
  if (!f.artisans) return json({ ok: true, artisans: [], settings, enabled: 0 });
  const rows = await safeAll(env, 'SELECT * FROM artisans ORDER BY (approved=0) DESC, (blocked=1) DESC, id DESC LIMIT 500');
  const list = [];
  for (const a of rows) {
    const wc = await safeFirst(env, 'SELECT COUNT(*) AS n FROM artisan_works WHERE artisan_ref=?', a.ref);
    const rc = await safeFirst(env, "SELECT COUNT(*) AS n FROM artisan_requests WHERE artisan_ref=? AND status='pending'", a.ref);
    list.push({ ...artisanAdminView(a), works_count: wc ? (wc.n || 0) : 0, pending_requests: rc ? (rc.n || 0) : 0 });
  }
  return json({ ok: true, artisans: list, settings, enabled: 1 });
}

// 👑 إجراء المدير العام على حرفيّ: اعتماد ✅ · حظر 🚫 · إلغاء حظر · تفعيل/تعطيل · حذف · ضبط الوضع المجاني/الرسوم
//    + 🏅 ضبط التصنيف/التخفيض (tier) · 🎨 رفع وتعيين شعار للحرفيّ (logo)
async function adminArtisanAction(req, env) {
  const f = await flags(env);
  if (!f.artisans) throw bad('قسم الحرفيين غير مفعّل بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const { b, files } = await parseBody(req);
  const a = await artisanResolve(env, b.ref);
  if (!a) throw bad('الحرفيّ غير موجود', 404);
  const action = String(b.action || '');
  const t = now();
  if (action === 'approve') await env.DB.prepare('UPDATE artisans SET approved=1, blocked=0, updated_at=? WHERE id=?').bind(t, a.id).run();
  else if (action === 'block') await env.DB.prepare('UPDATE artisans SET blocked=1, updated_at=? WHERE id=?').bind(t, a.id).run();
  else if (action === 'unblock') await env.DB.prepare('UPDATE artisans SET blocked=0, updated_at=? WHERE id=?').bind(t, a.id).run();
  else if (action === 'activate') await env.DB.prepare('UPDATE artisans SET active=1, updated_at=? WHERE id=?').bind(t, a.id).run();
  else if (action === 'deactivate') await env.DB.prepare('UPDATE artisans SET active=0, updated_at=? WHERE id=?').bind(t, a.id).run();
  else if (action === 'delete') {
    await env.DB.prepare('DELETE FROM artisan_works WHERE artisan_ref=?').bind(a.ref).run();
    await env.DB.prepare('DELETE FROM artisan_requests WHERE artisan_ref=?').bind(a.ref).run();
    if (f.artisanRatings) await env.DB.prepare('DELETE FROM artisan_ratings WHERE artisan_ref=?').bind(a.ref).run();
    if (f.artisanLogoReqs) await env.DB.prepare('DELETE FROM artisan_logo_requests WHERE artisan_ref=?').bind(a.ref).run();
    await env.DB.prepare('DELETE FROM artisans WHERE id=?').bind(a.id).run();
  }
  else if (action === 'fee') {
    const fm = num(b.free_mode) ? 1 : 0;
    const fee = Math.max(0, Math.floor(num(b.fee_dzd)));
    await env.DB.prepare('UPDATE artisans SET free_mode=?, fee_dzd=?, updated_at=? WHERE id=?').bind(fm, fee, t, a.id).run();
  }
  else if (action === 'tier') {
    if (!f.artTier) throw bad('الميزة غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
    const tier = (String(b.tier || '') === 'new') ? 'new' : 'pro';
    const disc = (tier === 'new') ? Math.max(0, Math.min(90, Math.floor(num(b.discount_pct, 0)))) : 0;
    await env.DB.prepare('UPDATE artisans SET tier=?, discount_pct=?, updated_at=? WHERE id=?').bind(tier, disc, t, a.id).run();
  }
  else if (action === 'logo') {
    const av = (files.logo && files.logo[0]) ? await uploadToTg(env, files.logo[0], 'logo.jpg') : null;
    if (!av) throw bad('اختر صورة الشعار أولاً');
    await env.DB.prepare('UPDATE artisans SET avatar_file_id=?, updated_at=? WHERE id=?').bind(av, t, a.id).run();
    if (f.artLogoCol) await env.DB.prepare('UPDATE artisans SET logo_requested=0 WHERE id=?').bind(a.id).run();
    if (f.artisanLogoReqs) await env.DB.prepare("UPDATE artisan_logo_requests SET status='done', done_at=? WHERE artisan_ref=? AND status='pending'").bind(t, a.ref).run();
  }
  else throw bad('إجراء غير معروف');
  return json({ ok: true });
}

// 👑 طلبات تصميم الشعار من الحرفيين (لوحة المدير — قسم الحرفيين): الاسم + الحرفة + الرقم + الحالة
async function adminArtisanLogos(env) {
  const f = await flags(env);
  if (!f.artisans || !f.artisanLogoReqs) return json({ ok: true, requests: [] });
  const rows = await safeAll(env, "SELECT l.*, a.name AS artisan_name, a.phone AS artisan_phone, a.category AS artisan_category, a.avatar_file_id AS artisan_avatar FROM artisan_logo_requests l LEFT JOIN artisans a ON a.ref=l.artisan_ref ORDER BY (l.status='pending') DESC, l.id DESC LIMIT 300");
  return json({
    ok: true, requests: (rows || []).map(x => ({
      id: x.id, artisan_ref: x.artisan_ref, status: x.status, note: x.note || null,
      created_at: x.created_at, done_at: x.done_at || null,
      artisan_name: x.artisan_name || null, artisan_phone: x.artisan_phone || null,
      artisan_category_ar: ARTISAN_CAT_AR[x.artisan_category] || x.artisan_category || null,
      artisan_avatar: x.artisan_avatar || null
    }))
  });
}

// 👑 إدارة المدير العام: كل طلبات الزبائن على الحرفيين (للمراقبة) — مع اسم الحرفيّ وحرفته
async function adminArtisanRequests(env) {
  const f = await flags(env);
  if (!f.artisans || !f.artisanReqs) return json({ ok: true, requests: [] });
  const rows = await safeAll(env, "SELECT r.*, a.name AS artisan_name, a.category AS artisan_category FROM artisan_requests r LEFT JOIN artisans a ON a.ref=r.artisan_ref ORDER BY (r.status='pending') DESC, r.id DESC LIMIT 500");
  return json({ ok: true, requests: (rows || []).map(x => ({ ...artisanRequestView(x), artisan_name: x.artisan_name || null, artisan_category_ar: ARTISAN_CAT_AR[x.artisan_category] || x.artisan_category || null })) });
}

async function adminRoutes(req, env, url, path) {
  await requireAdmin(req, env);
  const method = req.method;
  let m;
  if (path === '/api/admin/orders' && method === 'GET') return adminOrders(req, env, url);
  if ((m = path.match(/^\/api\/admin\/orders\/([A-Za-z0-9-]+)$/)) && method === 'PATCH') return adminPatchOrder(req, env, m[1]);
  if ((m = path.match(/^\/api\/admin\/orders\/([A-Za-z0-9-]+)\/alt$/)) && method === 'POST') return adminAlt(req, env, m[1]);
  // 🛡️ المدير العام يأخذ الطلب بنفسه خلال دقيقة الأسبقية — يُغلق لصالحه نهائياً
  if ((m = path.match(/^\/api\/admin\/orders\/([A-Za-z0-9-]+)\/take$/)) && method === 'POST') {
    const o = await getOrder(env, m[1]);
    if (!o) throw bad('الطلب غير موجود', 404);
    const taken = await adminTakeOrder(env, o, 'admin');
    const S = await getSettings(env);
    return json({ ok: true, order: publicOrder(taken, S, true) });
  }

  if (path === '/api/admin/neighborhoods') {
    if (method === 'GET') return json({ neighborhoods: await loadHoods(env, false) });
    if (method === 'POST') {
      const h = hoodBody(await req.json().catch(() => ({})));
      const r = await env.DB.prepare('INSERT INTO neighborhoods(name,lat,lng,fee,active,sort_order) VALUES(?,?,?,?,?,?)').bind(h.name, h.lat, h.lng, h.fee, h.active, h.sort).run();
      return json({ ok: true, id: r.meta.last_row_id });
    }
  }
  if ((m = path.match(/^\/api\/admin\/neighborhoods\/(\d+)$/))) {
    if (method === 'PUT') {
      const h = hoodBody(await req.json().catch(() => ({})));
      await env.DB.prepare('UPDATE neighborhoods SET name=?,lat=?,lng=?,fee=?,active=?,sort_order=? WHERE id=?').bind(h.name, h.lat, h.lng, h.fee, h.active, h.sort, m[1]).run();
      return json({ ok: true });
    }
    if (method === 'DELETE') { await env.DB.prepare('DELETE FROM neighborhoods WHERE id=?').bind(m[1]).run(); return json({ ok: true }); }
  }
  // 📢 إدارة الإشهار العلوي القابل للتغيير (Main Ad Banner) — 🎞️ فيديو · 🖼️ صورة · ✨ افتراضي
  if (path === '/api/admin/ad' && (method === 'PUT' || method === 'POST')) return await adminAdUpdate(req, env);
  if (path === '/api/admin/settings') {
    if (method === 'GET') return json({ settings: await getSettings(env) });
    if (method === 'PUT') {
      const b = await req.json().catch(() => ({}));
      const st = [];
      for (const k of SETTING_KEYS) if (k in b) {
        const v = Number(b[k]);
        if (!Number.isFinite(v) || v < 0) throw bad(`قيمة غير صالحة: ${k}`);
        st.push(env.DB.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(k, String(v)));
      }
      if ('site_url' in b) {
        const u = String(b.site_url || '').trim();
        if (u && !/^https?:\/\/[^\s]+$/.test(u)) throw bad('رابط الموقع غير صالح');
        st.push(env.DB.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('site_url', u));
      }
      // 🎁 وضع النشر المجاني/المدفوع + الأقسام المشمولة
      if ('free_mode' in b) {
        st.push(env.DB.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('free_mode', num(b.free_mode) ? '1' : '0'));
      }
      if ('free_sections' in b) {
        const raw = Array.isArray(b.free_sections) ? b.free_sections.join(',') : String(b.free_sections || '');
        const okKeys = raw.split(',').map(x => x.trim()).filter(x => ['market', 'partner', 'estate', 'all'].includes(x));
        const val = (okKeys.includes('all') || !okKeys.length) ? 'all' : [...new Set(okKeys)].join(',');
        st.push(env.DB.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('free_sections', val));
      }
      // 💳 تفعيل نظام الاشتراك المدفوع إجبارياً للحسابات (0 = الوضع المجاني الكامل — لا رسوم) — يتحكّم بقفل التمويه عند انتهاء الاشتراك
      if ('subscription_required' in b) {
        st.push(env.DB.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('subscription_required', num(b.subscription_required) ? '1' : '0'));
      }
      // 💳 موقع مكتب Theniet Go (رابط + اسم نصّيان — بجانب إحداثياته الرقمية في SETTING_KEYS)
      if ('go_office_link' in b) {
        const u = String(b.go_office_link || '').trim();
        if (u && !/^https?:\/\/[^\s]+$/.test(u)) throw bad('رابط موقع المكتب غير صالح');
        st.push(env.DB.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('go_office_link', u));
      }
      if ('go_office_name' in b) {
        st.push(env.DB.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('go_office_name', String(b.go_office_name || '').trim().slice(0, 120)));
      }
      // 🔍 وضع خدمة التوريد الخاصة «مالقيتش حاجتك؟»: 🟢 free (كوموندي مجاناً) · 💳 deposit (دفع ضمان مسبق)
      if ('sourcing_pay_mode' in b) {
        const v = (String(b.sourcing_pay_mode || 'free') === 'deposit') ? 'deposit' : 'free';
        st.push(env.DB.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('sourcing_pay_mode', v));
      }
      // 🛠️ الحرفيون والمهنيون: 🟢 الوضع المجاني أو 💳 تفعيل الدفع/رصيد Go + قيمة الاشتراك بالدج
      if ('artisans_free_mode' in b) {
        st.push(env.DB.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('artisans_free_mode', num(b.artisans_free_mode) ? '1' : '0'));
      }
      if ('artisans_fee_dzd' in b) {
        const v = Math.max(0, Math.floor(num(b.artisans_fee_dzd)));
        st.push(env.DB.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('artisans_fee_dzd', String(v)));
      }
      if (st.length) await env.DB.batch(st);
      return json({ ok: true, settings: await getSettings(env) });
    }
  }
  // 🛠️ إدارة الحرفيين والمهنيين: اعتماد ✅ · حظر 🚫 · الوضع المجاني 🟢 أو الدفع 💳 + قيمة الاشتراك
  if (path === '/api/admin/artisans' && method === 'GET') return await adminArtisans(env);
  if (path === '/api/admin/artisan-requests' && method === 'GET') return await adminArtisanRequests(env);
  if (path === '/api/admin/artisan-logos' && method === 'GET') return await adminArtisanLogos(env);
  if (path === '/api/admin/artisan' && method === 'POST') return await adminArtisanAction(req, env);
  // 📸 مراقبة الستوريات: عرض كل الستوريات المنشورة + 🗑️ حذف رقابي مع تنبيه صاحب المحل
  if (path === '/api/admin/stories' && method === 'GET') return await adminStories(env);
  if (path === '/api/admin/story/delete' && method === 'POST') return await adminStoryDelete(req, env);
  // 🤝 التسجيل الذاتي «ادخل معنا» — قائمة الشركاء والحسابات المسجّلة + ❄️ تجميد/✅ إعادة تفعيل
  if (path === '/api/admin/signups' && method === 'GET') return await adminSignups(env);
  if ((m = path.match(/^\/api\/admin\/signups\/(\d+)\/freeze$/)) && method === 'POST') return await adminSignupFreeze(req, env, 'signup', Number(m[1]));
  if ((m = path.match(/^\/api\/admin\/partner\/(\d+)\/freeze$/)) && method === 'POST') return await adminSignupFreeze(req, env, 'go', Number(m[1]));
  // 🔑 طلبات استرجاع الكود المنسي (Forgot Code Recovery)
  if (path === '/api/admin/recoveries' && method === 'GET') return await adminRecoveries(env);
  if ((m = path.match(/^\/api\/admin\/recoveries\/(\d+)\/handled$/)) && method === 'POST') return await adminRecoveryHandled(req, env, Number(m[1]));
  // 🩺 إدارة الأطباء ومخابر التحاليل الطبية (DOC-XXXX | LAB-XXXX) + طابور العربون
  if (path === '/api/admin/clinics' && (method === 'GET' || method === 'POST')) return await adminClinics(req, env, url, null);
  if (path === '/api/admin/clinics/queue' && method === 'GET') return await adminClinicQueue(env);
  if ((m = path.match(/^\/api\/admin\/clinics\/queue\/(\d+)\/deposit-paid$/)) && method === 'POST') return await adminClinicDepositPaid(env, Number(m[1]));
  if ((m = path.match(/^\/api\/admin\/clinics\/(\d+)$/))) return await adminClinics(req, env, url, Number(m[1]));
  // 📸 إدارة مُصوّر المنصة (CAM-XXXX)
  if (path === '/api/admin/cameraman') return adminCameraman(req, env, url, null);
  if ((m = path.match(/^\/api\/admin\/cameraman\/(\d+)$/))) return adminCameraman(req, env, url, Number(m[1]));
  // 💊 إدارة الصيدليات (PHM-XXXX)
  if (path === '/api/admin/pharmacies') return adminPharmacies(req, env, url, null);
  if ((m = path.match(/^\/api\/admin\/pharmacies\/(\d+)$/))) return adminPharmacies(req, env, url, Number(m[1]));
  // 🚌 إدارة الحافلات وسيارات الأجرة (BUS-XXXX)
  if (path === '/api/admin/bus-drivers') return adminBusDrivers(req, env, url, null);
  if ((m = path.match(/^\/api\/admin\/bus-drivers\/(\d+)$/))) return adminBusDrivers(req, env, url, Number(m[1]));
  // 🌲 إدارة رحلات الحظيرة الوطنية المداد بالدور (Queue Lock)
  if (path === '/api/admin/medad-trips' && method === 'GET') return await adminMedadTrips(env);
  if ((m = path.match(/^\/api\/admin\/medad-trips\/(\d+)$/)) && (method === 'PATCH' || method === 'PUT')) return await adminMedadTripStatus(req, env, Number(m[1]));
  // ✈️ إدارة الوكالات السياحية (AGY-XXXX)
  if (path === '/api/admin/agencies' && method === 'GET') return await adminAgencies(env);
  if (path === '/api/admin/agencies' && method === 'POST') return await adminCreateAgency(req, env);
  if ((m = path.match(/^\/api\/admin\/agencies\/(\d+)$/)) && (method === 'PATCH' || method === 'PUT')) return await adminAgencyPatch(req, env, Number(m[1]));
  if ((m = path.match(/^\/api\/admin\/agencies\/(\d+)$/)) && method === 'DELETE') return await adminAgencyDelete(env, Number(m[1]));
  if ((m = path.match(/^\/api\/admin\/agency-trips\/(\d+)$/)) && (method === 'PATCH' || method === 'PUT')) return await adminAgencyTripPatch(req, env, Number(m[1]));
  if ((m = path.match(/^\/api\/admin\/agency-trips\/(\d+)$/)) && method === 'DELETE') return await adminAgencyDeleteTrip(env, Number(m[1]));
  if ((m = path.match(/^\/api\/admin\/agency-bookings\/(\d+)\/status$/)) && method === 'POST') return await adminAgencyBookingStatus(req, env, Number(m[1]));
  // 📸 طلبات التصوير الواردة
  if (path === '/api/admin/photo-requests') return adminPhotoRequests(req, env, url, null);
  if ((m = path.match(/^\/api\/admin\/photo-requests\/(\d+)$/))) return adminPhotoRequests(req, env, url, Number(m[1]));
  if (path === '/api/admin/customers' && method === 'GET') {
    const rows = (await env.DB.prepare(
      `SELECT c.*, n.name AS hood FROM customers c LEFT JOIN neighborhoods n ON n.id=c.neighborhood_id ORDER BY c.updated_at DESC LIMIT 300`).all()).results || [];
    return json({ customers: rows });
  }
  // 👑 إدارة المستخدمين: كل الحسابات المسجّلة (الصورة، الاسم، الجنس، الرقم، تاريخ الميلاد، رصيد Go) + شحن/تعديل الرصيد
  if (path === '/api/admin/users' && method === 'GET') return await adminUsers(env);
  if (path === '/api/admin/users/balance' && method === 'POST') return await adminUserBalance(req, env);
  if (path === '/api/admin/users/block' && method === 'POST') return await adminUserBlock(req, env);
  // 🛡️ مراقبو Theniet Go + 🕐 النيابة المؤقتة (للمدير العام فقط عبر توكن الإدارة)
  if (path === '/api/admin/moderators' && method === 'GET') return await adminModeratorsList(env);
  if (path === '/api/admin/moderator' && method === 'POST') return await adminModeratorSet(req, env);
  if (path === '/api/admin/delegate' && method === 'POST') return await adminDelegateAction(req, env);
  // 🛡️💳 وكلاء الشحن والرصيد + 🔄 مناوبة المنصة اليومية (للمدير العام فقط)
  if (path === '/api/admin/recharge-agents' && method === 'GET') return await adminRechargeAgents(env);
  if (path === '/api/admin/recharge-agent' && method === 'POST') return await adminRechargeAgentSet(req, env);
  if (path === '/api/admin/platform-duty' && method === 'POST') return await adminPlatformDuty(req, env);
  if (path === '/api/admin/telegram/setup' && method === 'POST') {
    if (!env.TELEGRAM_WEBHOOK_SECRET) throw bad('أضف السر TELEGRAM_WEBHOOK_SECRET أولاً');
    const hook = new URL(req.url).origin + '/telegram/webhook';
    const r = await tg(env, 'setWebhook', { url: hook, secret_token: env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ['message', 'callback_query'] });
    // ربط بوتات الأقسام الخمسة على نفس الـ Webhook (تحديثاتها تُتجاهل بأمان إن لم تكن للقناة الرئيسية)
    const extra = [];
    for (const [name, d] of Object.entries(BOT_DEFS)) {
      if (env[d.token] && env[d.chat]) {
        try { await tg(env, 'setWebhook', { url: hook, secret_token: env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ['message', 'callback_query'] }); extra.push(name + ':✅'); }
        catch (e) { extra.push(name + ':❌'); }
      }
    }
    let test = null;
    try { await tg(env, 'sendMessage', { chat_id: env.TELEGRAM_CHAT_ID, text: '✅ تم ربط بوت Theniet Go بنجاح' }); test = true; } catch (e) { test = e.message; }
    return json({ ok: !!r, webhook: hook, test_message: test, bots: extra });
  }

  // ---- حضور السائقين
  if (path === '/api/admin/drivers' && method === 'POST') return adminAddDriver(req, env);
  if ((m = path.match(/^\/api\/admin\/drivers\/(\d+)$/)) && method === 'PATCH') {
    const before = await env.DB.prepare('SELECT is_active FROM drivers WHERE id=?').bind(Number(m[1])).first();
    return await adminPatchDriver(req, env, Number(m[1]), { wasActive: !!before && before.is_active === 1 });
  }
  if (path === '/api/admin/shifts' && method === 'GET') return adminShifts(env);
  // ---- التجميع الليلي
  if (path === '/api/admin/night-pools') {
    if (method === 'GET') return adminNightPools(env);
    if (method === 'POST') return adminCreateNightPool(req, env);
  }
  // ---- البرمانوس
  if (path === '/api/admin/bermanos' && method === 'GET') return adminBermanos(env);
  if ((m = path.match(/^\/api\/admin\/orders\/([A-Za-z0-9-]+)\/assign$/)) && method === 'POST') return adminAssignOrder(req, env, m[1]);
  // ---- الخدمات الموحّدة: بلاي ستيشن · عقارات · محفظة Go · مشرفون · تجميد
  if (path === '/api/admin/ps/consoles' && method === 'GET') {
    const consoles = (await env.DB.prepare('SELECT * FROM ps_consoles ORDER BY id').all()).results || [];
    const bks = (await env.DB.prepare(`SELECT * FROM ps_bookings ORDER BY id DESC LIMIT 60`).all()).results || [];
    const qs2 = (await env.DB.prepare('SELECT * FROM ps_questions ORDER BY id DESC LIMIT 40').all()).results || [];
    return json({ consoles, bookings: bks, questions: qs2 });
  }
  if (path === '/api/admin/ps/consoles' && method === 'POST') {
    const b = await req.json().catch(() => ({}));
    const label = String(b.label || '').trim().slice(0, 60), games = String(b.games || '').trim().slice(0, 400), price = Math.floor(num(b.price_hour, 200));
    if (!label) throw bad('اكتب اسم الجهاز');
    if (price < 0 || price > 1e6) throw bad('السعر غير صالح');
    const r = await env.DB.prepare('INSERT INTO ps_consoles(label,games,price_hour,created_at) VALUES(?,?,?,?)').bind(label, games.split(/[،,]/).map(s => s.trim()).filter(Boolean).join('|'), price, now()).run();
    return json({ ok: true, id: r.meta.last_row_id }, 201);
  }
  if ((m = path.match(/^\/api\/admin\/ps\/consoles\/(\d+)$/)) && method === 'PATCH') {
    const b = await req.json().catch(() => ({}));
    const st = b.status;
    if (!['available', 'busy', 'maintenance'].includes(st)) throw bad('حالة غير صالحة');
    await env.DB.prepare('UPDATE ps_consoles SET status=? WHERE id=?').bind(st, Number(m[1])).run();
    return json({ ok: true });
  }
  if ((m = path.match(/^\/api\/admin\/ps\/bookings\/(\d+)$/)) && method === 'PATCH') {
    const b = await req.json().catch(() => ({}));
    const st = b.status;
    if (!['pending', 'confirmed', 'done', 'cancelled'].includes(st)) throw bad('حالة غير صالحة');
    await env.DB.prepare('UPDATE ps_bookings SET status=? WHERE id=?').bind(st, Number(m[1])).run();
    if (st === 'done' || st === 'cancelled') {
      const bk = (await env.DB.prepare('SELECT console_id FROM ps_bookings WHERE id=?').bind(Number(m[1])).first());
      if (bk && bk.console_id) await env.DB.prepare(`UPDATE ps_consoles SET status='available' WHERE id=?`).bind(bk.console_id).run();
    }
    return json({ ok: true });
  }
  if ((m = path.match(/^\/api\/admin\/ps\/bookings\/(\d+)\/late-alert$/)) && method === 'POST') return adminPsLateAlert(req, env, m[1]);
  if ((m = path.match(/^\/api\/admin\/ps\/questions\/(\d+)\/answer$/)) && method === 'POST') {
    await env.DB.prepare('UPDATE ps_questions SET answered=1 WHERE id=?').bind(Number(m[1])).run();
    return json({ ok: true });
  }
  // ---- 🏠 العقارات والسيارات (الوساطة المحمية)
  if (path === '/api/admin/properties' && method === 'GET') {
    const props = (await env.DB.prepare('SELECT * FROM properties ORDER BY id DESC LIMIT 200').all()).results || [];
    const reqs = (await env.DB.prepare(
      `SELECT r.id,r.property_id,r.customer_name,r.phone,r.note,r.status,r.owner_notified,r.car_days,r.license_fid,r.booking_status,r.created_at,
              p.ref AS prop_ref,p.title AS prop_title,p.kind AS prop_kind,p.owner_name,p.contact_phone AS owner_phone,p.commission_dzd,p.owner_code
       FROM property_requests r LEFT JOIN properties p ON p.id=r.property_id ORDER BY r.id DESC LIMIT 150`).all()).results || [];
    const S = await getSettings(env);
    return json({ properties: props, requests: reqs, km_extra_price: num(S.km_extra_price, 0) });
  }
  if (path === '/api/admin/properties' && method === 'POST') {
    const { b, files } = await parseBody(req);
    const inImgs = [...cleanImgList(b.images), ...(await uploadMany(env, files.in))];
    const outImgs = [...cleanImgList(b.images_out), ...(await uploadMany(env, files.out))];
    const v = propFields({ ...b, images: inImgs, images_out: outImgs }, { owner: true });
    const commission = Math.max(0, Math.floor(num(b.commission_dzd, 0)));
    const status = ['pending', 'approved', 'rejected'].includes(b.status) ? b.status : 'approved';
    const r = await env.DB.prepare(PROP_INSERT)
      .bind('MTN-TMP-' + randHex(4), ...propArgs(v), commission, v.owner_name, v.owner_phone, status, now()).run();
    const id = r.meta.last_row_id, ref = propRef(id);
    await env.DB.prepare('UPDATE properties SET ref=? WHERE id=?').bind(ref, id).run();
    return json({ ok: true, id, ref }, 201);
  }
  if ((m = path.match(/^\/api\/admin\/properties\/requests\/(\d+)\/notify-owner$/)) && method === 'POST') {
    const rq = await env.DB.prepare(
      `SELECT r.id,r.customer_name,r.phone,p.ref AS prop_ref,p.owner_name,p.contact_phone AS owner_phone,p.commission_dzd
       FROM property_requests r LEFT JOIN properties p ON p.id=r.property_id WHERE r.id=?`).bind(Number(m[1])).first();
    if (!rq) throw bad('الطلب غير موجود', 404);
    if (!rq.owner_phone) throw bad('لا يوجد رقم هاتف للمالك في هذا العرض');
    // نصّ الإشعار للمالك — باسم المنصة وبدون اسم/رقم الزبون نهائياً (حماية العمولة)
    const msg = `مرحباً، معك إدارة منصة Theniet Go بخصوص عرضك رقم ${rq.prop_ref}. لدينا زبون جاد مهتم بعرضك عبر المنصة، ومبلغ عمولة المنصة المتفق عليه هو ${Math.round(rq.commission_dzd || 0)} دج. يُرجى التواصل مع الإدارة لتنسيق الموعد (ملاحظة: بيانات الزبون محفوظة لدى الإدارة لحين إتمام الاتفاق).`;
    const sent = await botSend(env, 'admin',
      `📩 <b>إشعار المالك — ${esc(rq.prop_ref)}</b>\n👤 المالك: ${esc(rq.owner_name || '')} — ${intl(rq.owner_phone)}\n💰 عمولة المنصة: ${money(rq.commission_dzd || 0)}\n────────\n${esc(msg)}`);
    await env.DB.prepare(`UPDATE property_requests SET owner_notified=1, status='notified' WHERE id=?`).bind(rq.id).run();
    return json({ ok: true, telegram_sent: sent, whatsapp: waLink(rq.owner_phone, msg), message: msg });
  }
  if ((m = path.match(/^\/api\/admin\/properties\/requests\/(\d+)\/booking$/)) && method === 'POST') {
    const id = Number(m[1]);
    const b = await req.json().catch(() => ({}));
    const st = ['new', 'confirmed', 'declined'].includes(b.booking_status) ? b.booking_status : null;
    if (!st) throw bad('حالة حجز غير صالحة');
    const rq = await env.DB.prepare(
      `SELECT r.id,r.property_id,r.car_days,r.phone,r.customer_name,p.kind,p.ref AS prop_ref,p.title,
              p.car_model,p.price,p.mileage_mode,p.km_per_day,p.caution_dzd
         FROM property_requests r LEFT JOIN properties p ON p.id=r.property_id WHERE r.id=?`).bind(id).first();
    if (!rq) throw bad('الطلب غير موجود', 404);
    await env.DB.prepare('UPDATE property_requests SET booking_status=? WHERE id=?').bind(st, id).run();
    // اعتماد حجز سيارة ⇒ تصبح السيارة غير متاحة (🔴 مكريّة) تلقائياً + حساب ⏳ وقت العودة من عدد أيام الكراء
    if (st === 'confirmed' && rq.kind === 'car_rent') {
      const days = Math.min(90, Math.max(1, Math.floor(num(rq.car_days, 1))));
      if (rq.property_id) {
        const retAt = now() + days * 86400;
        await env.DB.prepare('UPDATE properties SET available=0, return_at=? WHERE id=?').bind(retAt, rq.property_id).run();
      }
      // 📝 إشعار عقد كراء السيارة: ملخّص الاتفاقية الكاملة (السيارة · المدة · السعر · سقف الكيلومترات) — إشعار دائم للزبون
      try {
        const limited = (rq.mileage_mode === 'limited' && num(rq.km_per_day, 0) > 0);
        const cap = limited ? Math.floor(num(rq.km_per_day, 0)) * days : 0;
        const kmTxt = limited ? `🛣️ سقف الكيلومترات: ${cap} كم (${rq.km_per_day} كم/يوم × ${days} يوم)` : '🛣️ الكيلومترات: غير محدودة (Unlimited)';
        const priceTxt = rq.price ? `💰 السعر المتفق عليه: ${money(rq.price)}${limited ? ' / يوم' : ''}` : '💰 السعر: يُتفق عليه عند الاستلام';
        await pushCustomer(env, rq.phone, 'rental', '📝 عقد كراء السيارة — ملخّص الاتفاقية',
          `🚗 السيارة: ${rq.car_model || rq.title || ''}\n⏱ مدة الكراء: ${days} يوم\n${priceTxt}\n${kmTxt}\n🔒 الضمان: ${money(rq.caution_dzd || 0)}\n📄 مرجع العرض: ${rq.prop_ref || ''}`,
          null, rq.prop_ref || ('RENT-' + rq.id));
      } catch { }
    }
    return json({ ok: true, booking_status: st });
  }
  // 🚗 تسجيل إرجاع سيارة الكراء + احتساب تجاوز الكيلومترات وإشعار الزبون تلقائياً
  if ((m = path.match(/^\/api\/admin\/properties\/requests\/(\d+)\/return$/)) && method === 'POST') {
    const id = Number(m[1]);
    const b = await req.json().catch(() => ({}));
    const km = Math.max(0, Math.floor(num(b.km, 0)));   // 📏 عدد الكيلومترات المقطوعة الفعليّة (عدّاد العودة)
    const rq = await env.DB.prepare(
      `SELECT r.id,r.property_id,r.car_days,r.phone,r.customer_name,p.kind,p.ref AS prop_ref,p.title,
              p.car_model,p.mileage_mode,p.km_per_day
         FROM property_requests r LEFT JOIN properties p ON p.id=r.property_id WHERE r.id=?`).bind(id).first();
    if (!rq) throw bad('الطلب غير موجود', 404);
    const days = Math.min(90, Math.max(1, Math.floor(num(rq.car_days, 1))));
    const limited = (rq.kind === 'car_rent' && rq.mileage_mode === 'limited' && num(rq.km_per_day, 0) > 0);
    const cap = limited ? Math.floor(num(rq.km_per_day, 0)) * days : 0;
    const S = await getSettings(env);
    const perKm = Math.max(0, Math.floor(num(S.km_extra_price, 0)));   // 💵 سعر الكيلومتر الإضافي (دج/كم) — يتحكّم به المدير
    const extraKm = (limited && km > cap) ? (km - cap) : 0;
    const extraDzd = extraKm * perKm;
    const t = now();
    try {
      await env.DB.prepare('UPDATE property_requests SET return_km=?, extra_km=?, extra_dzd=?, returned_at=? WHERE id=?')
        .bind(km, extraKm, extraDzd, t, id).run();
    } catch { /* تجاهل إن لم تُطبَّق الترقية بعد */ }
    // 🔄 إعادة السيارة إلى 🟢 متاحة للكراء
    if (rq.property_id) await env.DB.prepare('UPDATE properties SET available=1, return_at=NULL WHERE id=?').bind(rq.property_id).run();
    // ⚠️ إشعار الزبون بتجاوز الكيلومترات والمبلغ الإضافي المستحق بالدج
    try {
      if (extraKm > 0) {
        await pushCustomer(env, rq.phone, 'mileage', '⚠️ تجاوز الكيلومترات المتفق عليها',
          `🚗 ${rq.car_model || rq.title || 'سيارة الكراء'}\n🛣️ السقف المتفق: ${cap} كم · المقطوع فعليّاً: ${km} كم\n➕ الكيلومترات الزائدة: ${extraKm} كم\n💵 المبلغ الإضافي المستحق: ${money(extraDzd)} (بسعر ${perKm} دج/كم)\n📄 مرجع العرض: ${rq.prop_ref || ''}`,
          null, rq.prop_ref || ('RENT-' + id));
      } else {
        await pushCustomer(env, rq.phone, 'rental', '✅ تم إرجاع سيارة الكراء بنجاح',
          limited
            ? `🚗 ${rq.car_model || rq.title || ''}\n🛣️ المقطوع: ${km} كم من أصل سقف ${cap} كم — لا توجد أي مبالغ إضافية. شكراً لك!`
            : `🚗 ${rq.car_model || rq.title || ''}\n🛣️ المقطوع: ${km} كم — لا توجد قيود على الكيلومترات. شكراً لك!`,
          null, rq.prop_ref || ('RENT-' + id));
      }
    } catch { }
    return json({ ok: true, km, cap, extra_km: extraKm, extra_dzd: extraDzd, per_km: perKm });
  }
  if ((m = path.match(/^\/api\/admin\/properties\/(\d+)\/toggle$/)) && method === 'POST') {
    const id = Number(m[1]);
    const b = await req.json().catch(() => ({}));
    const cur = await env.DB.prepare('SELECT id,available,return_at FROM properties WHERE id=?').bind(id).first();
    if (!cur) throw bad('العرض غير موجود', 404);
    const av = b.available !== undefined ? (b.available ? 1 : 0) : (cur.available ? 0 : 1);
    // ⏳ عند جعله 🔴 غير متاح: المدير يحدّد وقت العودة (unix sec أو عدد أيام/ساعات) · وعند إعادته 🟢 يُصفّى العدّاد
    let retAt = null;
    if (av === 0) {
      if (b.return_at) retAt = Math.max(0, Math.floor(num(b.return_at, 0)));
      else if (b.return_hours) retAt = now() + Math.min(24 * 90, Math.max(1, Math.floor(num(b.return_hours, 1)))) * 3600;
      else if (b.return_days) retAt = now() + Math.min(90, Math.max(1, Math.floor(num(b.return_days, 1)))) * 86400;
      else retAt = cur.return_at || null;
    }
    await env.DB.prepare('UPDATE properties SET available=?, return_at=? WHERE id=?').bind(av, retAt, id).run();
    return json({ ok: true, available: av, return_at: retAt });
  }
  if ((m = path.match(/^\/api\/admin\/properties\/(\d+)\/owner-code$/)) && method === 'POST') {
    const id = Number(m[1]);
    const cur = await env.DB.prepare('SELECT id,ref,owner_code FROM properties WHERE id=?').bind(id).first();
    if (!cur) throw bad('العرض غير موجود', 404);
    let code = cur.owner_code;
    if (!code) {
      for (let i = 0; i < 5 && !code; i++) {
        const c = 'CAR-' + randHex(2).toUpperCase();
        if (!(await env.DB.prepare('SELECT 1 AS x FROM properties WHERE owner_code=?').bind(c).first())) code = c;
      }
      if (!code) throw bad('تعذّر توليد الكود، أعد المحاولة', 500);
      await env.DB.prepare('UPDATE properties SET owner_code=? WHERE id=?').bind(code, id).run();
    }
    return json({ ok: true, code });
  }
  if ((m = path.match(/^\/api\/admin\/properties\/(\d+)$/)) && (method === 'PATCH' || method === 'PUT')) {
    const id = Number(m[1]);
    const cur = await env.DB.prepare('SELECT * FROM properties WHERE id=?').bind(id).first();
    if (!cur) throw bad('العرض غير موجود', 404);
    const { b, files } = await parseBody(req);
    const g = (k, d) => b[k] !== undefined ? b[k] : d;
    const inImgs = [...cleanImgList(b.images !== undefined ? b.images : JSON_ARR(cur.images)), ...(await uploadMany(env, files.in))];
    const outImgs = [...cleanImgList(b.images_out !== undefined ? b.images_out : JSON_ARR(cur.images_out)), ...(await uploadMany(env, files.out))];
    const merged = {
      kind: g('kind', cur.kind), title: g('title', cur.title), details: g('details', cur.details),
      location_label: g('location_label', cur.location_label), area_m2: g('area_m2', cur.area_m2), rooms: g('rooms', cur.rooms),
      floor: g('floor', cur.floor), front_m: g('front_m', cur.front_m),
      amenities: b.amenities !== undefined ? b.amenities : JSON_ARR(cur.amenities),
      images: inImgs, images_out: outImgs,
      map_lat: g('map_lat', cur.map_lat), map_lng: g('map_lng', cur.map_lng), map_url: g('map_url', cur.map_url),
      car_model: g('car_model', cur.car_model), car_year: g('car_year', cur.car_year), fuel: g('fuel', cur.fuel),
      ac: g('ac', cur.ac), mileage_mode: g('mileage_mode', cur.mileage_mode), km_per_day: g('km_per_day', cur.km_per_day),
      min_age: g('min_age', cur.min_age), min_license_years: g('min_license_years', cur.min_license_years), caution_dzd: g('caution_dzd', cur.caution_dzd),
      available: g('available', cur.available),
      return_at: g('return_at', cur.return_at),
      price: g('price', cur.price), price_on_talk: g('price_on_talk', cur.price_on_talk) ? 1 : 0,
      owner_name: g('owner_name', cur.owner_name), owner_phone: g('owner_phone', cur.contact_phone)
    };
    const v = propFields(merged);
    const commission = Math.max(0, Math.floor(num(g('commission_dzd', cur.commission_dzd), 0)));
    const status = ['pending', 'approved', 'rejected'].includes(b.status) ? b.status : cur.status;
    const active = b.active !== undefined ? (b.active ? 1 : 0) : cur.active;
    await env.DB.prepare(PROP_UPDATE)
      .bind(...propArgs(v), commission, v.owner_name, v.owner_phone || cur.contact_phone, status, active, id).run();
    return json({ ok: true, id, status });
  }
  if ((m = path.match(/^\/api\/admin\/properties\/(\d+)$/)) && method === 'DELETE') {
    await env.DB.prepare('UPDATE properties SET active=0 WHERE id=?').bind(Number(m[1])).run();
    return json({ ok: true });
  }
  // ---- 🛍️ رواق المنشورات والسوق (اعتماد · عمولة · طلبات المشترين بسرية كاملة)
  if (path === '/api/admin/market' && method === 'GET') {
    const posts = (await env.DB.prepare('SELECT * FROM market_posts ORDER BY id DESC LIMIT 250').all()).results || [];
    const orders = (await env.DB.prepare(
      `SELECT o.id,o.post_id,o.customer_name,o.phone,o.address,o.note,o.status,o.owner_notified,o.created_at,
              o.fulfillment,o.amount_dzd,o.pay_mode,o.delivery_fee_dzd,o.delivery_order_code,o.go_paid_dzd,o.custody_dzd,o.hold_until,o.hold_state,
              p.ref AS post_ref,p.title AS post_title,p.category,p.seller_name,p.seller_phone,p.commission_dzd
       FROM market_orders o LEFT JOIN market_posts p ON p.id=o.post_id ORDER BY o.id DESC LIMIT 150`).all()).results || [];
    const S = await getSettings(env);
    return json({ posts, orders, commission_default: num(S.market_commission, 0) });
  }
  // 🏦 عهدة مقر Theniet Go (ماتن) — مبالغ السلع المدفوعة برصيد Go (استلام من المحل/البائع) ومتابعة تسليمها نقداً
  if (path === '/api/admin/custody' && method === 'GET') {
    const rows = (await env.DB.prepare(
      `SELECT * FROM go_custody ORDER BY (status='pending') DESC, id DESC LIMIT 300`).all()).results || [];
    const tot = await env.DB.prepare(`SELECT
        COALESCE(SUM(CASE WHEN status='pending' THEN amount_dzd ELSE 0 END),0) AS pending,
        COALESCE(SUM(CASE WHEN status='collected' THEN amount_dzd ELSE 0 END),0) AS collected
      FROM go_custody`).first();
    return json({ custody: rows, pending_total: num(tot && tot.pending, 0), collected_total: num(tot && tot.collected, 0) });
  }
  if ((m = path.match(/^\/api\/admin\/custody\/(\d+)\/collect$/)) && method === 'POST') {
    const id = Number(m[1]);
    const cur = await env.DB.prepare('SELECT * FROM go_custody WHERE id=?').bind(id).first();
    if (!cur) throw bad('سجل العهدة غير موجود', 404);
    if (cur.status === 'collected') return json({ ok: true, already: true });
    await env.DB.prepare(`UPDATE go_custody SET status='collected', collected_at=? WHERE id=? AND status='pending'`).bind(now(), id).run();
    await botSend(env, 'admin',
      `✅ <b>تم تسليم عهدة مقر Theniet Go (ماتن)</b>\n🏷 ${esc(cur.item_title || 'سلعة')}\n💵 ${money(cur.amount_dzd)}\n` +
      `🏪 ${esc(cur.shop_name || 'البائع')}${cur.seller_phone ? ' — ' + intl(cur.seller_phone) : ''}\n💰 استُلم المبلغ نقداً من المقر بنجاح.`).catch(() => {});
    if (cur.seller_phone) await botSend(env, 'partners',
      `✅ <b>استلمت عهدة مقر Theniet Go (ماتن)</b>\n🏷 ${esc(cur.item_title || 'سلعة')}\n💵 ${money(cur.amount_dzd)} نقداً.\nشكراً لك — تم تسجيل الاستلام لدينا.`).catch(() => {});
    return json({ ok: true });
  }
  if ((m = path.match(/^\/api\/admin\/market\/posts\/(\d+)$/)) && (method === 'PATCH' || method === 'PUT')) {
    const id = Number(m[1]);
    const cur = await env.DB.prepare('SELECT * FROM market_posts WHERE id=?').bind(id).first();
    if (!cur) throw bad('المنشور غير موجود', 404);
    const { b } = await parseBody(req);
    const g = (k, d) => b[k] !== undefined ? b[k] : d;
    const title = String(g('title', cur.title) || '').trim().slice(0, 120);
    if (title.length < 3) throw bad('اكتب عنواناً واضحاً للغرض');
    const category = MKT_CAT[b.category] ? b.category : cur.category;
    const item_condition = (b.item_condition === 'new' || b.item_condition === 'used') ? b.item_condition : cur.item_condition;
    const price_on_talk = b.price_on_talk !== undefined ? (b.price_on_talk ? 1 : 0) : cur.price_on_talk;
    let price = Math.max(0, Math.floor(num(g('price', cur.price), 0)));
    if (price_on_talk) price = 0;
    const commission = Math.max(0, Math.floor(num(g('commission_dzd', cur.commission_dzd), 0)));
    const status = ['pending', 'approved', 'rejected'].includes(b.status) ? b.status : cur.status;
    const active = b.active !== undefined ? (b.active ? 1 : 0) : cur.active;
    const sold = b.sold !== undefined ? (b.sold ? 1 : 0) : (cur.sold ? 1 : 0);
    const details = String(g('details', cur.details) || '').trim().slice(0, 1000) || null;
    await env.DB.prepare(
      'UPDATE market_posts SET title=?,category=?,details=?,item_condition=?,price=?,price_on_talk=?,commission_dzd=?,status=?,active=?,sold=? WHERE id=?')
      .bind(title, category, details, item_condition, price, price_on_talk, commission, status, active, sold, id).run();
    return json({ ok: true, id, status, active, sold });
  }
  if ((m = path.match(/^\/api\/admin\/market\/posts\/(\d+)$/)) && method === 'DELETE') {
    await env.DB.prepare('UPDATE market_posts SET active=0 WHERE id=?').bind(Number(m[1])).run();
    return json({ ok: true });
  }
  if ((m = path.match(/^\/api\/admin\/market\/orders\/(\d+)\/status$/)) && method === 'POST') {
    const id = Number(m[1]);
    const b = await req.json().catch(() => ({}));
    const st = ['new', 'contacted', 'closed'].includes(b.status) ? b.status : null;
    if (!st) throw bad('حالة غير صالحة');
    await env.DB.prepare('UPDATE market_orders SET status=? WHERE id=?').bind(st, id).run();
    return json({ ok: true, status: st });
  }
  if ((m = path.match(/^\/api\/admin\/market\/orders\/(\d+)\/notify-seller$/)) && method === 'POST') {
    const id = Number(m[1]);
    const rq = await env.DB.prepare(
      `SELECT o.id,o.customer_name,o.phone,p.ref AS post_ref,p.title,p.seller_name,p.seller_phone,p.commission_dzd
       FROM market_orders o LEFT JOIN market_posts p ON p.id=o.post_id WHERE o.id=?`).bind(id).first();
    if (!rq) throw bad('الطلب غير موجود', 404);
    if (!rq.seller_phone) throw bad('لا يوجد رقم هاتف للبائع في هذا المنشور');
    // نصّ الإشعار للبائع — باسم المنصة وبدون اسم/رقم المشتري نهائياً (حماية العمولة)
    const msg = `مرحباً، معك إدارة منصة Theniet Go بخصوص منشورك في السوق رقم ${rq.post_ref} (${rq.title}). لدينا مشترٍ جاد عبر المنصة، ومبلغ عمولة المنصة المتفق عليه هو ${Math.round(rq.commission_dzd || 0)} دج. يُرجى التواصل مع الإدارة لتنسيق البيع والتسليم (ملاحظة: بيانات المشتري محفوظة لدى الإدارة لحين إتمام الاتفاق).`;
    const sent = await botSend(env, 'admin',
      `📩 <b>إشعار البائع — ${esc(rq.post_ref)}</b>\n👤 البائع: ${esc(rq.seller_name || '')} — ${intl(rq.seller_phone)}\n💰 عمولة المنصة: ${money(rq.commission_dzd || 0)}\n────────\n${esc(msg)}`);
    await env.DB.prepare(`UPDATE market_orders SET owner_notified=1, status='contacted' WHERE id=?`).bind(id).run();
    return json({ ok: true, telegram_sent: sent, whatsapp: waLink(rq.seller_phone, msg), message: msg });
  }
  // ---- 🌲 صور الحظيرة الوطنية المداد — مراجعة واعتماد ونشر
  if (path === '/api/admin/medad' && method === 'GET') {
    const photos = (await env.DB.prepare('SELECT * FROM elmedad_photos ORDER BY id DESC LIMIT 250').all()).results || [];
    return json({ photos });
  }
  if ((m = path.match(/^\/api\/admin\/medad\/photos\/(\d+)$/)) && (method === 'PATCH' || method === 'PUT')) {
    const id = Number(m[1]);
    const cur = await env.DB.prepare('SELECT * FROM elmedad_photos WHERE id=?').bind(id).first();
    if (!cur) throw bad('الصورة غير موجودة', 404);
    const { b } = await parseBody(req);
    const g = (k, d) => b[k] !== undefined ? b[k] : d;
    const visitor_name = String(g('visitor_name', cur.visitor_name) || '').trim().slice(0, 60);
    if (visitor_name.length < 2) throw bad('اكتب اسم صاحب الصورة');
    const caption = String(g('caption', cur.caption) || '').trim().slice(0, 140) || null;
    const status = ['pending', 'approved', 'rejected'].includes(b.status) ? b.status : cur.status;
    const active = b.active !== undefined ? (b.active ? 1 : 0) : cur.active;
    await env.DB.prepare('UPDATE elmedad_photos SET visitor_name=?,caption=?,status=?,active=? WHERE id=?')
      .bind(visitor_name, caption, status, active, id).run();
    return json({ ok: true, id, status, active });
  }
  if ((m = path.match(/^\/api\/admin\/medad\/photos\/(\d+)$/)) && method === 'DELETE') {
    await env.DB.prepare('UPDATE elmedad_photos SET active=0 WHERE id=?').bind(Number(m[1])).run();
    return json({ ok: true });
  }
  if (path === '/api/admin/go' && method === 'GET') {
    const cards = (await env.DB.prepare('SELECT id, code, phone, balance_dzd, active, created_at FROM go_cards ORDER BY id DESC LIMIT 100').all()).results || [];
    const reqs = (await env.DB.prepare('SELECT * FROM go_topup_requests ORDER BY id DESC LIMIT 60').all()).results || [];
    const shops = (await env.DB.prepare('SELECT id, ref, name, area, owner_name, phone, specialization, frozen, quota_dzd, discount_pct, active, is_vip FROM go_partners ORDER BY id DESC').all()).results || [];
    return json({ cards, requests: reqs, shops });
  }
  if (path === '/api/admin/go/cards' && method === 'POST') {
    const b = await req.json().catch(() => ({}));
    const balance = Math.max(0, Math.floor(num(b.balance_dzd, 0)));
    const code = REF.go();
    const r = await env.DB.prepare('INSERT INTO go_cards(code,phone,balance_dzd,created_at) VALUES(?,?,?,?)').bind(code, normPhone(b.phone), balance, now()).run();
    return json({ ok: true, code, id: r.meta.last_row_id }, 201);
  }
  if ((m = path.match(/^\/api\/admin\/go\/topup\/(\d+)\/(approve|reject)$/)) && method === 'POST') {
    const id = Number(m[1]);
    const rq = await env.DB.prepare('SELECT * FROM go_topup_requests WHERE id=?').bind(id).first();
    if (!rq) throw bad('الطلب غير موجود', 404);
    if (rq.status !== 'pending') throw bad('الطلب مقفول مسبقاً', 409);
    if (m[2] === 'reject') {
      await env.DB.prepare(`UPDATE go_topup_requests SET status='rejected' WHERE id=?`).bind(id).run();
      return json({ ok: true });
    }
    const u = await env.DB.prepare('UPDATE go_cards SET balance_dzd = balance_dzd + ? WHERE code=? AND active=1').bind(rq.amount_dzd, rq.card_code).run();
    if (!u.meta.changes) throw bad('البطاقة غير موجودة أو موقوفة', 409);
    await env.DB.prepare(`UPDATE go_topup_requests SET status='approved' WHERE id=?`).bind(id).run();
    const card = await env.DB.prepare('SELECT code, balance_dzd FROM go_cards WHERE code=?').bind(rq.card_code).first();
    await goMoneyReport(env, `💳 <b>حركة رصيد Go — اعتماد شحن بطاقة</b>`,
      [`🎫 البطاقة: ${esc(rq.card_code)}`,
       `👤 ${rq.phone ? intl(rq.phone) : '—'}`,
       `💵 قيمة العملية: <b>${money(rq.amount_dzd)}</b> (شحن)`,
       card ? `💰 رصيد البطاقة بعد العملية: ${money(card.balance_dzd)}` : ''],
      rq.phone ? { phone: rq.phone } : {});
    return json({ ok: true });
  }
  // ---- 👑 محلات VIP وعروض التخفيضات (PROMO)
  if (path === '/api/admin/promos' && method === 'GET') {
    const promos = (await env.DB.prepare(
      `SELECT p.*, s.name AS shop_name, s.ref AS shop_ref, s.phone AS shop_phone, s.is_vip AS shop_is_vip
       FROM shop_promos p LEFT JOIN go_partners s ON s.id=p.shop_id ORDER BY p.golden_cup DESC, p.id DESC LIMIT 250`).all()).results || [];
    const orders = (await env.DB.prepare(
      `SELECT o.id,o.promo_id,o.shop_id,o.customer_name,o.phone,o.address,o.note,o.status,o.fulfillment,o.amount_dzd,o.routing_mode,o.created_at,
              o.pay_mode,o.delivery_fee_dzd,o.delivery_order_code,o.go_paid_dzd,o.custody_dzd,o.hold_until,o.hold_state,
              p.ref AS promo_ref,p.title AS promo_title,p.promo_price,p.old_price,s.name AS shop_name
       FROM promo_orders o LEFT JOIN shop_promos p ON p.id=o.promo_id
       LEFT JOIN go_partners s ON s.id=p.shop_id ORDER BY o.id DESC LIMIT 150`).all()).results || [];
    const vip_requests = (await env.DB.prepare('SELECT * FROM shop_vip_requests ORDER BY id DESC LIMIT 120').all()).results || [];
    return json({ promos, orders, vip_requests });
  }
  if ((m = path.match(/^\/api\/admin\/promos\/(\d+)$/)) && (method === 'PATCH' || method === 'PUT')) {
    const id = Number(m[1]);
    const cur = await env.DB.prepare('SELECT * FROM shop_promos WHERE id=?').bind(id).first();
    if (!cur) throw bad('العرض غير موجود', 404);
    const { b } = await parseBody(req);
    const g = (k, d) => b[k] !== undefined ? b[k] : d;
    const title = String(g('title', cur.title) || '').trim().slice(0, 120);
    if (title.length < 3) throw bad('اكتب عنواناً واضحاً للعرض');
    const old_price = Math.max(0, Math.floor(num(g('old_price', cur.old_price), 0)));
    const promo_price = Math.max(0, Math.floor(num(g('promo_price', cur.promo_price), 0)));
    if (!old_price || !promo_price) throw bad('حدّد السعر الأصلي وسعر التخفيض');
    if (promo_price >= old_price) throw bad('سعر التخفيض يجب أن يكون أقل من السعر الأصلي');
    const discount_pct = Math.round((1 - promo_price / old_price) * 100);
    const status = ['pending', 'approved', 'rejected'].includes(b.status) ? b.status : cur.status;
    const active = b.active !== undefined ? (b.active ? 1 : 0) : cur.active;
    const details = String(g('details', cur.details) || '').trim().slice(0, 600) || null;
    await env.DB.prepare(
      'UPDATE shop_promos SET title=?,details=?,old_price=?,promo_price=?,discount_pct=?,status=?,active=? WHERE id=?'
    ).bind(title, details, old_price, promo_price, discount_pct, status, active, id).run();
    if (status === 'approved' && cur.status !== 'approved') {
      const s = await env.DB.prepare('SELECT s.name FROM go_partners s JOIN shop_promos p ON p.shop_id=s.id WHERE p.id=?').bind(id).first();
      await botSend(env, 'partners', `👑 <b>تم نشر عرض VIP — ${esc(cur.ref)}</b>\n🏪 ${esc(s ? s.name : '')}\n🏷 ${esc(title)}\n💰 ${money(old_price)} → ${money(promo_price)} (-${discount_pct}%)`);
    }
    return json({ ok: true, id, status, active, discount_pct });
  }
  if ((m = path.match(/^\/api\/admin\/promos\/(\d+)$/)) && method === 'DELETE') {
    await env.DB.prepare('UPDATE shop_promos SET active=0 WHERE id=?').bind(Number(m[1])).run();
    return json({ ok: true });
  }
  // 🏆 منح/سحب «الكأس الذهبية» — سومة ممتازة ليبرز العرض كأفضل فرصة في رواق المحلات
  if ((m = path.match(/^\/api\/admin\/promos\/(\d+)\/golden-cup$/)) && method === 'POST') {
    const id = Number(m[1]);
    const cur = await env.DB.prepare(
      `SELECT p.id,p.ref,p.title,p.golden_cup,s.name AS shop_name FROM shop_promos p LEFT JOIN go_partners s ON s.id=p.shop_id WHERE p.id=?`
    ).bind(id).first();
    if (!cur) throw bad('العرض غير موجود', 404);
    const b = await req.json().catch(() => ({}));
    const give = b.golden_cup !== undefined ? (b.golden_cup ? 1 : 0) : (cur.golden_cup ? 0 : 1);
    await env.DB.prepare('UPDATE shop_promos SET golden_cup=? WHERE id=?').bind(give, id).run();
    await botSend(env, 'admin',
      `${give ? '🏆 <b>منح الكأس الذهبية — سومة ممتازة</b>' : '↩️ <b>سحب الكأس الذهبية</b>'}\n` +
      `🏪 ${esc(cur.shop_name || '')}\n🏷 ${esc(cur.title || '')} (${esc(cur.ref || '')})` +
      (give ? '\n🥇 يظهر الآن في صدارة «🔥 العروض الخاصة» بوسام: 🏆 كأس ذهبية — سومة أقل بزاف ما تراطيش الفرصة!' : ''));
    if (give && cur.ref) await botSend(env, 'partners',
      `🏆 <b>مبروك! نلت الكأس الذهبية — ${esc(cur.ref)}</b>\n🏷 ${esc(cur.title || '')}\n🎉 عرضك اختير كأفضل سومة في رواق المحلات وظهر في صدارة «🔥 العروض الخاصة».`);
    return json({ ok: true, golden_cup: give });
  }
  // ⚠️ السعر غالي — إلغاء العرض الخاص وإرجاع الرصيد لصاحب المحل (في الوضع المدفوع)
  if ((m = path.match(/^\/api\/admin\/promos\/(\d+)\/reject-price$/)) && method === 'POST') {
    const id = Number(m[1]);
    const cur = await env.DB.prepare('SELECT * FROM shop_promos WHERE id=?').bind(id).first();
    if (!cur) throw bad('العرض غير موجود', 404);
    const b = await req.json().catch(() => ({}));
    const reason = String(b.reason || '').trim().slice(0, 200) || 'السعر غالي — لم يُعتمد العرض الخاص';
    // سحب فوري من قسم «🔥 العروض الخاصة» (يُبقى كمنشور ملغى غير مفعّل)
    await env.DB.prepare(`UPDATE shop_promos SET active=0, status='rejected', golden_cup=0, reject_reason=? WHERE id=?`)
      .bind(reason, id).run();
    // 💵 إرجاع رسوم البروموسيو المحصّلة إلى محفظة «رصيد Go» لصاحب المحل (الوضع المدفوع فقط)
    let refunded = 0;
    const fee = Math.max(0, Math.floor(num(cur.paid_dzd, 0)));
    const refPhone = normPhone(cur.paid_phone);
    if (fee > 0 && refPhone) {
      const t = now();
      await env.DB.prepare('UPDATE customers SET balance_dzd = balance_dzd + ?, updated_at=? WHERE phone=?').bind(fee, t, refPhone).run();
      await env.DB.prepare('INSERT INTO customer_ledger(phone,amount_dzd,reason,created_at) VALUES(?,?,?,?)')
        .bind(refPhone, fee, `إرجاع رسوم عرض تخفيض ملغى (${cur.ref || ''})`, t).run();
      refunded = fee;
      await goMoneyReport(env, `↩️ <b>حركة رصيد Go — إرجاع رسوم عرض تخفيض ملغى</b>`,
        [`🏪 قيمة الإرجاع: <b>${money(fee)}</b>`, `👤 ${intl(refPhone)}`, `📝 ${esc(reason)}`], { phone: refPhone, shopId: cur.shop_id });
    }
    const s = await env.DB.prepare('SELECT name FROM go_partners WHERE id=?').bind(cur.shop_id).first();
    await botSend(env, 'admin',
      `⚠️ <b>إلغاء عرض خاص — السعر غالي</b>\n🏪 ${esc(s ? s.name : '')}\n🏷 ${esc(cur.title || '')} (${esc(cur.ref || '')})\n` +
      `📝 ${esc(reason)}\n🗑 أُزيل فوراً من «🔥 العروض الخاصة».` + (refunded ? `\n💵 أُرجِع ${money(refunded)} إلى «رصيد Go» لصاحب المحل.` : '\n💰 (الوضع المجاني — لا رسوم لإرجاعها).'));
    if (cur.ref) await botSend(env, 'partners',
      `⚠️ <b>أُلغي عرضك الخاص — ${esc(cur.ref)}</b>\n🏷 ${esc(cur.title || '')}\n📝 ${esc(reason)}` +
      (refunded ? `\n💵 أُرجِع ${money(refunded)} إلى رصيد «رصيد Go» لمحلك.` : ''));
    return json({ ok: true, refunded_dzd: refunded, active: 0, status: 'rejected' });
  }
  if ((m = path.match(/^\/api\/admin\/promo-orders\/(\d+)\/status$/)) && method === 'POST') {
    const id = Number(m[1]);
    const b = await req.json().catch(() => ({}));
    const st = ['new', 'contacted', 'closed'].includes(b.status) ? b.status : null;
    if (!st) throw bad('حالة غير صالحة');
    await env.DB.prepare('UPDATE promo_orders SET status=? WHERE id=?').bind(st, id).run();
    return json({ ok: true, status: st });
  }
  if ((m = path.match(/^\/api\/admin\/partners\/(\d+)\/vip$/)) && method === 'POST') {
    const id = Number(m[1]);
    const b = await req.json().catch(() => ({}));
    const cur = await env.DB.prepare('SELECT id,name,ref,is_vip FROM go_partners WHERE id=?').bind(id).first();
    if (!cur) throw bad('المحل غير موجود', 404);
    const is_vip = b.is_vip !== undefined ? (b.is_vip ? 1 : 0) : (cur.is_vip ? 0 : 1);
    await env.DB.prepare('UPDATE go_partners SET is_vip=? WHERE id=?').bind(is_vip, id).run();
    if (is_vip) await env.DB.prepare(`UPDATE shop_vip_requests SET status='approved' WHERE shop_id=? AND status='pending'`).bind(id).run();
    await botSend(env, 'admin', `${is_vip ? '👑 <b>تفعيل اشتراك VIP</b>' : '⛔ <b>إيقاف اشتراك VIP</b>'}\n🏪 ${esc(cur.name)} (${esc(cur.ref || '')})`);
    return json({ ok: true, is_vip });
  }
  if ((m = path.match(/^\/api\/admin\/vip-shops\/requests\/(\d+)\/(approve|reject)$/)) && method === 'POST') {
    const id = Number(m[1]);
    const rq = await env.DB.prepare('SELECT * FROM shop_vip_requests WHERE id=?').bind(id).first();
    if (!rq) throw bad('الطلب غير موجود', 404);
    if (rq.status !== 'pending') throw bad('الطلب مقفول مسبقاً', 409);
    if (m[2] === 'reject') {
      await env.DB.prepare(`UPDATE shop_vip_requests SET status='rejected' WHERE id=?`).bind(id).run();
      return json({ ok: true });
    }
    if (rq.shop_id) await env.DB.prepare('UPDATE go_partners SET is_vip=1 WHERE id=?').bind(rq.shop_id).run();
    await env.DB.prepare(`UPDATE shop_vip_requests SET status='approved' WHERE id=?`).bind(id).run();
    await botSend(env, 'admin', `✅ <b>تمت الموافقة على اشتراك VIP</b>\n🏪 ${esc(rq.shop_name || '')} (${esc(rq.shop_ref || '')})`);
    const vipRow = await env.DB.prepare(`SELECT value FROM settings WHERE key='vip_month_price'`).first();
    const vipAmt = Math.floor(num(vipRow && vipRow.value, 1500));
    await goMoneyReport(env, `👑 <b>حركة Go — اعتماد اشتراك VIP لمحل</b>`,
      [`🏪 المحل: ${esc(rq.shop_name || '')} (${esc(rq.shop_ref || '')})`,
       `💵 قيمة العملية: <b>${money(vipAmt)}</b> (اشتراك VIP شهري)`],
      rq.shop_id ? { shopId: rq.shop_id } : {});
    return json({ ok: true, is_vip: 1 });
  }
  if (path === '/api/admin/supervisors' && method === 'GET') return supervisorList(env);
  if (path === '/api/admin/supervisors' && method === 'POST') return supervisorAdd(req, env);
  if ((m = path.match(/^\/api\/admin\/supervisors\/(\d+)$/)) && method === 'DELETE') return supervisorDelete(env, m[1]);
  // 🛡️ رقابة انضباط المشرفين: تسجيل مخالفة / تصفير · حظر / تجميد / مناوبة / استبدال فوري
  if ((m = path.match(/^\/api\/admin\/supervisors\/(\d+)\/action$/)) && method === 'POST') return supervisorAction(req, env, Number(m[1]), String(url.searchParams.get('a') || ''));
  if ((m = path.match(/^\/api\/admin\/supervisors\/(\d+)\/(strike|reset|ban|freeze|duty)$/)) && method === 'POST') return supervisorAction(req, env, Number(m[1]), m[2]);
  if ((m = path.match(/^\/api\/admin\/supervisors\/(\d+)\/replace$/)) && method === 'POST') return supervisorReplace(req, env, Number(m[1]));
  // 📊 المنظومة المالية: المداخيل وتقسيم الأرباح اليومية + الدليل الشامل للزبائن والشركاء
  if (path === '/api/admin/finance' && method === 'GET') return adminFinance(env);
  if (path === '/api/admin/finance/save' && method === 'POST') return adminFinanceSave(req, env);
  if (path === '/api/admin/directory' && method === 'GET') return adminDirectory(env, url);
  if (path === '/api/admin/freeze-dues' && method === 'POST') return freezeDues(env);
  // ---- 🛣️ النقل بين الولايات
  if (path === '/api/admin/iw' && method === 'GET') return adminIwData(env);
  if (path === '/api/admin/iw/routes' && method === 'POST') {
    const r0 = iwRouteBody(await req.json().catch(() => ({})));
    const r = await env.DB.prepare('INSERT INTO iw_routes(wilaya,price_oneway,price_round_quick,price_round_wait,meeting_point,depart_time,active,created_at) VALUES(?,?,?,?,?,?,?,?)')
      .bind(r0.wilaya, r0.price_oneway, r0.price_round_quick, r0.price_round_wait, r0.meeting_point, r0.depart_time, r0.active, now()).run();
    return json({ ok: true, id: r.meta.last_row_id }, 201);
  }
  if ((m = path.match(/^\/api\/admin\/iw\/routes\/(\d+)$/))) {
    const id = Number(m[1]);
    if (method === 'PUT') {
      const r0 = iwRouteBody(await req.json().catch(() => ({})));
      await env.DB.prepare('UPDATE iw_routes SET wilaya=?,price_oneway=?,price_round_quick=?,price_round_wait=?,meeting_point=?,depart_time=?,active=? WHERE id=?')
        .bind(r0.wilaya, r0.price_oneway, r0.price_round_quick, r0.price_round_wait, r0.meeting_point, r0.depart_time, r0.active, id).run();
      return json({ ok: true });
    }
    if (method === 'DELETE') { await env.DB.prepare('UPDATE iw_routes SET active=0 WHERE id=?').bind(id).run(); return json({ ok: true }); }
  }
  if (path === '/api/admin/iw/commission' && method === 'POST') return adminIwSaveCommission(req, env);
  if (path === '/api/admin/iw/taxies' && method === 'POST') return adminIwAddTaxi(req, env);
  if ((m = path.match(/^\/api\/admin\/iw\/taxies\/(\d+)$/)) && method === 'DELETE') {
    await env.DB.prepare('UPDATE iw_taxies SET active=0 WHERE id=?').bind(Number(m[1])).run();
    return json({ ok: true });
  }
  if ((m = path.match(/^\/api\/admin\/iw\/bookings\/(\d+)\/assign$/)) && method === 'POST') return adminIwAssign(req, env, m[1]);
  if ((m = path.match(/^\/api\/admin\/iw\/bookings\/(\d+)\/(done|cancel)$/)) && method === 'POST') {
    await env.DB.prepare('UPDATE iw_bookings SET status=? WHERE id=?').bind(m[2] === 'done' ? 'done' : 'cancelled', Number(m[1])).run();
    return json({ ok: true });
  }
  // ---- 🚖 طاكسي خاص / VTC
  if (path === '/api/admin/vtc' && method === 'GET') return adminVtcData(env);
  if (path === '/api/admin/vtc/cars' && method === 'POST') return adminVtcAddCar(req, env);
  if ((m = path.match(/^\/api\/admin\/vtc\/cars\/(\d+)$/)) && method === 'DELETE') return adminVtcDeleteCar(env, m[1]);
  if ((m = path.match(/^\/api\/admin\/vtc\/bookings\/(\d+)\/confirm$/)) && method === 'POST') return adminVtcConfirm(req, env, m[1]);
  if ((m = path.match(/^\/api\/admin\/vtc\/bookings\/(\d+)\/cancel$/)) && method === 'POST') return adminVtcCancel(env, m[1]);
  // ---- 🚖 سيارات الأجرة عبر الولايات (عروض أصحاب السيارات + الحجوزات)
  if (path === '/api/admin/vtc-offers' && method === 'GET') return adminVtcOffers(env);
  if ((m = path.match(/^\/api\/admin\/vtc-offers\/(\d+)\/(hide|show)$/)) && method === 'POST') {
    await env.DB.prepare('UPDATE vtc_offers SET active=? WHERE id=?').bind(m[2] === 'show' ? 1 : 0, Number(m[1])).run();
    return json({ ok: true });
  }
  if ((m = path.match(/^\/api\/admin\/vtc-offers\/bookings\/(\d+)\/notify$/)) && method === 'POST') return adminVtcOfferNotify(req, env, m[1]);
  if ((m = path.match(/^\/api\/admin\/vtc-offers\/bookings\/(\d+)\/(confirm|cancel)$/)) && method === 'POST') return adminVtcOfferBookStatus(req, env, m[1], m[2]);
  // ⏱ قاعدة الـ30 دقيقة: 🚕 إسناد/🔄 تغيير السائق المكلّف + 🗑️ حذف/إلغاء الطلبية نهائياً
  if ((m = path.match(/^\/api\/admin\/vtc-offers\/bookings\/(\d+)\/assign$/)) && method === 'POST') return adminVtcOfferAssign(req, env, m[1]);
  if ((m = path.match(/^\/api\/admin\/vtc-offers\/bookings\/(\d+)$/)) && method === 'DELETE') return adminVtcOfferDelete(req, env, m[1]);
  // 💼 شحن رصيد C.Go لصاحب سيارة الأجرة + تمديد اشتراكه
  if (path === '/api/admin/taxi-wallet/adjust' && method === 'POST') return adminTaxiWalletAdjust(req, env);
  // 💰 إدارة العربون المحفوظ في مقر Theniet Go (ماتن): تأكيد إخلاف الموعد (حظر الزبون) + تسليم العربون للسائق
  if ((m = path.match(/^\/api\/admin\/vtc-offers\/bookings\/(\d+)\/noshow-confirm$/)) && method === 'POST') return adminVtcOfferNoshowConfirm(env, m[1]);
  if ((m = path.match(/^\/api\/admin\/vtc-offers\/bookings\/(\d+)\/deposit-paid$/)) && method === 'POST') return adminVtcOfferDepositPaid(env, m[1]);
  // ---- 🚫 الحظر الشامل + طلبات المراجعة
  if (path === '/api/admin/blocked') {
    if (method === 'GET') return adminBlockedData(env);
    if (method === 'POST') return adminBlockUser(req, env);
  }
  if (path === '/api/admin/blocked/unblock-phone' && method === 'POST') return adminUnblockByPhone(req, env);
  if ((m = path.match(/^\/api\/admin\/blocked\/(\d+)$/)) && method === 'DELETE') return adminUnblock(env, m[1]);
  if ((m = path.match(/^\/api\/admin\/appeals\/(\d+)\/decide$/)) && method === 'POST') return adminAppealDecide(req, env, m[1]);
  if (path === '/api/admin/bermanos/announce' && method === 'POST') return json({ ok: true, open: await bermanosAnnounce(env, 'admin', null) });
  if (path === '/api/admin/bermanos/close' && method === 'POST') {
    await env.DB.prepare(`UPDATE bermanos_nights SET status='closed', closed_at=? WHERE status='open'`).bind(now()).run();
    return json({ ok: true });
  }
  if ((m = path.match(/^\/api\/admin\/night-pools\/bookings\/(\d+)\/(confirm|cancel)$/)) && method === 'POST')
    return m[2] === 'confirm' ? adminConfirmBooking(env, Number(m[1])) : adminCancelBooking(env, Number(m[1]));
  if ((m = path.match(/^\/api\/admin\/night-pools\/(\d+)\/dispatch$/)) && method === 'POST') return adminDispatchPool(req, env, Number(m[1]));
  // ---- 👷 عمّال المناوبة الليلية (6 عمّال)
  if (path === '/api/admin/workers') {
    if (method === 'GET') return adminWorkers(env);
    if (method === 'POST') return adminWorkerSave(req, env);
  }
  if (path === '/api/admin/workers/override' && method === 'POST') return adminWorkerOverride(req, env);
  if ((m = path.match(/^\/api\/admin\/workers\/(\d+)$/))) {
    if (method === 'PATCH') return adminWorkerPatch(req, env, Number(m[1]));
    if (method === 'DELETE') return adminWorkerDelete(env, Number(m[1]));
  }
  // ---- 💰 مندوب «رصيد Go» والتحصيل الأسبوعي
  if (path === '/api/admin/agents') {
    if (method === 'GET') return adminAgents(env);
    if (method === 'POST') return adminAgentSave(req, env);
  }
  if ((m = path.match(/^\/api\/admin\/agents\/(\d+)$/)) && method === 'PATCH') return adminAgentPatch(req, env, Number(m[1]));
  if (path === '/api/admin/collections' && method === 'GET') return adminCollections(env);
  // ---- 🔍 خدمة التوريد «مالقيتش حاجتك؟» (مراجعة المدير · توجيه · ضمان · السلعة مفقودة · تحديد موقع الاستلام)
  if (path === '/api/admin/shop-requests' && method === 'GET') return adminShopRequests(env);
  if ((m = path.match(/^\/api\/admin\/shop-requests\/(\d+)\/decide$/)) && method === 'POST') return adminShopRequestDecide(req, env, Number(m[1]));
  if ((m = path.match(/^\/api\/admin\/shop-requests\/(\d+)\/pickup$/)) && method === 'POST') return adminShopRequestPickup(req, env, Number(m[1]));
  // ---- 🛡️ شكاوى الزبائن والرقابة (عرض/تحقيق · 🚫 تجميد المخالف · 📞 متابعة الزبون)
  if (path === '/api/admin/complaints' && method === 'GET') return adminComplaints(env);
  if (path === '/api/admin/complaints/action' && method === 'POST') return adminComplaintAction(req, env);
  // ---- 🛡️ شكاوى وبلاغات المستخدمين (منظومة تواصل الزبائن) — عرض + ⛔ حظر الحساب المخالف نهائياً
  if (path === '/api/admin/reports' && method === 'GET') return adminUserReports(env);
  if (path === '/api/admin/reports/action' && method === 'POST') return adminUserReportAction(req, env);
  // ---- 💎 محفظة المجوهرات وصندوق الهدايا: عرض الأرصدة + شحن إداري (توقيع matene)
  if (path === '/api/admin/jewels' && method === 'GET') return adminJewelsData(req, env, url);
  if (path === '/api/admin/jewels/recharge' && method === 'POST') return adminJewelRecharge(req, env);
  // 💵 سجل السحب النقدي الموثّق (تسليم نقدي بتصوير بطاقة التعريف)
  if (path === '/api/admin/cashouts' && method === 'GET') return adminCashoutProofs(req, env, url);
  // ---- 👑 رسائل الحساب الرسمي Theniet Go (عرض كل محادثات + قراءة + الرد باسم المنصة)
  if (path === '/api/admin/official/conversations' && method === 'GET') return adminOfficialConversations(env);
  if (path === '/api/admin/official/messages' && method === 'GET') return adminOfficialMessages(req, env, url);
  if (path === '/api/admin/official/reply' && method === 'POST') return adminOfficialReply(req, env);
  if (path === '/api/admin/official/block' && method === 'POST') return adminOfficialBlock(req, env);
  // ---- 💼 محفظة التجار C.Go (شحن/تعديل + كشف الحركات)
  if (path === '/api/admin/cgo' && method === 'GET') return adminCgoList(env);
  if (path === '/api/admin/cgo/adjust' && method === 'POST') return adminCgoAdjust(req, env);
  if (path === '/api/admin/cgo/settle' && method === 'POST') return adminCgoSettle(req, env);
  // ---- 🔑 منظومة تسوية مستحقات التاجر/التوصيل بالكود السري (matene Code #MTN-XXXX)
  if (path === '/api/admin/settlements' && method === 'GET') return adminSettlementsList(env);
  if (path === '/api/admin/settlement/verify' && method === 'POST') return adminSettlementVerify(req, env);
  if (path === '/api/admin/settlement/settle' && method === 'POST') return adminSettlementSettle(req, env);
  // ---- 📒 سجل الديون والمستحقات (شحال نسال لكل محل وحساب) + ✅ تأكيد التسديد
  if (path === '/api/admin/debts' && method === 'GET') return adminDebts(env);
  if (path === '/api/admin/debt/settle' && method === 'POST') return adminDebtSettle(req, env);
  // ---- 👁️ عدّاد الزوار الحيّ (Page Views)
  if (path === '/api/admin/views' && method === 'GET') return adminViews(env);
  // ---- 📊 إحصائيات المنصة الموحّدة (زوار اليوم + الإجمالي + تثبيتات الهواتف)
  if (path === '/api/admin/analytics' && method === 'GET') return adminAnalytics(env);
  // ---- 💬 طلبات التخفيض (التفاوض الذكي) — مراقبة المدير العام
  if (path === '/api/admin/price-requests' && method === 'GET') return adminPriceRequests(env);
  // ---- 💼 التوظيف وعروض العمل وطلبات الشغل — إشراف المدير العام
  if (path === '/api/admin/jobs' && method === 'GET') return adminJobs(env);
  if (path === '/api/admin/jobs/moderate' && method === 'POST') return adminJobModerate(req, env);
  // ---- 📰 أخبار ثنية الحد وإعلانات الوفيات (النشر بالكود الخاص + النشر المباشر + الإشراف)
  if (path === '/api/admin/news' && method === 'GET') return adminNews(env);
  if (path === '/api/admin/news/create' && method === 'POST') return adminNewsCreate(req, env);
  if (path === '/api/admin/news/suggestions' && method === 'GET') return adminNewsSuggestions(env);
  if (path === '/api/admin/news/suggestion' && method === 'POST') return adminNewsSuggestion(req, env);
  if (path === '/api/admin/news/publisher' && method === 'POST') return adminNewsPublisher(req, env);
  if (path === '/api/admin/news/moderate' && method === 'POST') return adminNewsModerate(req, env);
  if (path === '/api/admin/news/comment' && method === 'POST') return adminNewsComment(req, env);
  // ---- 🩸 نداءات التبرع بالدم (إغلاق/إعادة فتح/حذف)
  if (path === '/api/admin/blood' && method === 'GET') {
    const calls = (await env.DB.prepare('SELECT * FROM blood_requests ORDER BY status=\'open\' DESC, id DESC LIMIT 250').all()).results || [];
    return json({ calls });
  }
  if ((m = path.match(/^\/api\/admin\/blood\/(\d+)$/)) && (method === 'PATCH' || method === 'PUT')) {
    const id = Number(m[1]);
    const cur = await env.DB.prepare('SELECT id,status FROM blood_requests WHERE id=?').bind(id).first();
    if (!cur) throw bad('النداء غير موجود', 404);
    const { b } = await parseBody(req);
    const status = ['open', 'closed'].includes(b.status) ? b.status : (cur.status === 'open' ? 'closed' : 'open');
    await env.DB.prepare('UPDATE blood_requests SET status=?, closed_at=? WHERE id=?')
      .bind(status, status === 'closed' ? now() : null, id).run();
    return json({ ok: true, id, status });
  }
  if ((m = path.match(/^\/api\/admin\/blood\/(\d+)$/)) && method === 'DELETE') {
    await env.DB.prepare('DELETE FROM blood_requests WHERE id=?').bind(Number(m[1])).run();
    return json({ ok: true });
  }
  throw bad('مسار غير موجود', 404);
}

// =====================================================================
//  حضور السائقين + التجميع الليلي  (إضافة — لا تمسّ تيليغرام ولا الـ Webhook)
//  سر إضافي مطلوب: DRIVER_PIN_SALT  (ملح ثابت لتجزئة أكواد السائقين SHA-256)
// =====================================================================
const DRIVER_ROLES = ['taxi', 'delivery', 'both'];
const ONLINE_TTL = 7200;                 // كل تفعيل "أونلاين" صالح ساعتين
const GPS_STALE = 120;                   // ❄️ أقصى عمر لآخر إحداثيات GPS قبل التجميد التلقائي (ثانية)
const TZ_OFFSET = 3600;                  // Africa/Algiers = UTC+1 ثابت (بلا توقيت صيفي)
const PIN_RE = /^[A-Za-z0-9]{6,32}$/;
const PIN_MAX_FAILS = 5, PIN_WINDOW = 600;
const NIGHT_FROM = 20, NIGHT_TO = 7;     // 20:00 → 07:00

const algiers = t => { const d = new Date((t + TZ_OFFSET) * 1000); return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours() }; };
const isNightWindow = t => { const h = algiers(t).hour; return h >= NIGHT_FROM || h < NIGHT_TO; };
function nightWindowEnd(t) {             // أقرب 07:00 (الجزائر) بعد t
  const local = t + TZ_OFFSET, s = local % 86400, day0 = local - s;
  return (s < NIGHT_TO * 3600 ? day0 : day0 + 86400) + NIGHT_TO * 3600 - TZ_OFFSET;
}
const isLive = (d, t) => d.is_active === 1 && d.is_online === 1 && d.online_until != null && d.online_until > t;
const nightErr = 'التجميع الليلي متاح بين 20:00 و07:00 (توقيت الجزائر) فقط';

async function pinHash(env, pin) {
  if (!env.DRIVER_PIN_SALT) throw new HttpError(500, 'ميزة السائقين غير مفعّلة: أضف السر DRIVER_PIN_SALT ثم أعد النشر');
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(env.DRIVER_PIN_SALT + ':' + pin));
  return hex(new Uint8Array(buf));
}

// ---------------------------------------------------------------- السائق (بالكود فقط)
async function driverByPin(req, env, pinIn) {
  const ip = ipOf(req), key = 'pin:' + ip, t = now();
  const lk = await env.DB.prepare('SELECT n,reset_at FROM rate_limits WHERE k=?').bind(key).first();
  if (lk && lk.reset_at >= t && lk.n >= PIN_MAX_FAILS) throw bad(`محاولات خاطئة كثيرة، حاول بعد ${Math.max(1, Math.ceil((lk.reset_at - t) / 60))} دقيقة`, 429);
  const pin = String(pinIn ?? '').trim();
  let d = null;
  if (PIN_RE.test(pin)) d = await env.DB.prepare('SELECT * FROM drivers WHERE pin_hash=?').bind(await pinHash(env, pin)).first();
  if (!d || d.is_active !== 1) {         // نفس الرسالة للكود الخاطئ والحساب الموقوف (لا تسريب)
    await limit(env, key, PIN_MAX_FAILS, PIN_WINDOW);   // لا يُحتسب إلا الفشل
    throw bad('الكود غير صحيح', 403);
  }
  return d;
}

const driverState = (d, t) => ({
  ...(isLive(d, t)
    ? { is_online: true, active_service: d.active_service, online_until: d.online_until, seconds_left: d.online_until - t }
    : { is_online: false, active_service: null, online_until: null, seconds_left: 0 }),
  gps_frozen: d.gps_frozen === 1,          // ❄️ إجبارية GPS: مجمّد تلقائياً حتى يعود الـ GPS الحيّ
  gps_frozen_at: d.gps_frozen ? (d.gps_frozen_at || null) : null
});

async function driverShift(req, env) {
  const b = await req.json().catch(() => ({}));
  const action = b.action;
  if (!['status', 'start', 'renew', 'leave', 'absent'].includes(action)) throw bad('إجراء غير معروف');
  const d = await driverByPin(req, env, b.pin);
  const t = now(), today = algiers(t).date, live = isLive(d, t);
  const note = String(b.note ?? '').trim().slice(0, 300) || null;
  const lapsed = (d.online_until != null && d.online_until <= t) ? d.online_until : t;   // وقت انتهاء الصلاحية إن سقط تلقائياً
  const endAt = live ? t : lapsed;
  const DB = env.DB, st = [];
  const closeStale = () => DB.prepare(`UPDATE driver_shifts SET status='left', ended_at=?, note=COALESCE(note,?) WHERE driver_id=? AND status='present' AND ended_at IS NULL`)
    .bind(lapsed, 'انتهت الصلاحية تلقائياً (لم يجدّد السائق)', d.id);
  const closeLeft = () => DB.prepare(`UPDATE driver_shifts SET status='left', ended_at=?, note=COALESCE(?,note) WHERE driver_id=? AND status='present' AND ended_at IS NULL`)
    .bind(endAt, note, d.id);
  const goOffline = () => DB.prepare('UPDATE drivers SET is_online=0, online_until=NULL, gps_frozen=0, gps_frozen_at=NULL, last_seen_at=? WHERE id=?').bind(t, d.id);

  if (action === 'start') {
    const service = String(b.service ?? '').trim() || d.role;           // بلا اختيار ⇒ دوره
    if (!DRIVER_ROLES.includes(service)) throw bad('الخدمة غير صالحة (taxi / delivery / both)');
    if (d.role !== 'both' && service !== d.role) throw bad('دورك لا يسمح بهذه الخدمة', 403);
    // ❄️ إجبارية الـ GPS: لا أونلاين بلا إحداثيات حيّة من هاتف السائق
    const lat = Number(b.lat), lng = Number(b.lng);
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180)
      throw bad('⚠️ يجب فتح موقع GPS في هاتفك والسماح به قبل التسجيل — لا يمكن تفعيل الاتصال واستقبال الطلبيات بدون GPS حيّ.');
    const until = t + ONLINE_TTL;
    const setGps = 'last_lat=?, last_lng=?, last_loc_at=?, gps_frozen=0, gps_frozen_at=NULL';
    if (live) {                                                          // أونلاين أصلاً: تغيير الخدمة + تمديد + تحديث GPS
      st.push(DB.prepare(`UPDATE drivers SET active_service=?, online_until=?, last_seen_at=?, ${setGps} WHERE id=?`).bind(service, until, t, lat, lng, t, d.id));
      st.push(DB.prepare(`UPDATE driver_shifts SET service=? WHERE driver_id=? AND status='present' AND ended_at IS NULL`).bind(service, d.id));
    } else {
      st.push(closeStale());                                             // شفت قديم لم يُغلق
      st.push(DB.prepare(`INSERT INTO driver_shifts(driver_id,shift_date,service,status,started_at,note) VALUES(?,?,?,'present',?,?)`).bind(d.id, today, service, t, note));
      st.push(DB.prepare(`UPDATE drivers SET is_online=1, active_service=?, online_until=?, last_seen_at=?, ${setGps} WHERE id=?`).bind(service, until, t, lat, lng, t, d.id));
    }
  } else if (action === 'renew') {
    if (!live) throw bad('انتهى تفعيلك أو لم تسجّل حضورك بعد — اضغط «حاضر وأونلاين»', 409);
    const lat = Number(b.lat), lng = Number(b.lng);
    const hasGps = Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180;
    st.push(hasGps
      ? DB.prepare('UPDATE drivers SET online_until=?, last_seen_at=?, last_lat=?, last_lng=?, last_loc_at=?, gps_frozen=0, gps_frozen_at=NULL WHERE id=?').bind(t + ONLINE_TTL, t, lat, lng, t, d.id)
      : DB.prepare('UPDATE drivers SET online_until=?, last_seen_at=? WHERE id=?').bind(t + ONLINE_TTL, t, d.id));
  } else if (action === 'leave') {
    const open = await DB.prepare(`SELECT id FROM driver_shifts WHERE driver_id=? AND status='present' AND ended_at IS NULL`).bind(d.id).first();
    if (!live && !open) throw bad('لست مسجّلاً أونلاين حالياً', 409);
    st.push(closeLeft(), goOffline());
  } else if (action === 'absent') {
    if (!note) throw bad('اكتب سبب الغياب');
    st.push(closeLeft(), goOffline());
    const ab = await DB.prepare(`SELECT id FROM driver_shifts WHERE driver_id=? AND shift_date=? AND status='absent'`).bind(d.id, today).first();
    st.push(ab ? DB.prepare('UPDATE driver_shifts SET note=?, started_at=? WHERE id=?').bind(note, t, ab.id)
      : DB.prepare(`INSERT INTO driver_shifts(driver_id,shift_date,service,status,started_at,note) VALUES(?,?,NULL,'absent',?,?)`).bind(d.id, today, t, note));
  }
  if (st.length) await DB.batch(st);
  const fresh = await DB.prepare('SELECT * FROM drivers WHERE id=?').bind(d.id).first();
  return json({ ok: true, name: fresh.name, role: fresh.role, ...driverState(fresh, t), bermanos: await driverBermanos(env, fresh.id) });
}

// ---------------------------------------------------------------- التوفّر العام: أعداد فقط
async function availability(env) {
  const t = now();
  const r = await env.DB.prepare(
    `SELECT COALESCE(SUM(CASE WHEN active_service IN ('taxi','both') THEN 1 ELSE 0 END),0) AS taxi,
            COALESCE(SUM(CASE WHEN active_service IN ('delivery','both') THEN 1 ELSE 0 END),0) AS delivery,
            MAX(last_seen_at) AS seen
       FROM drivers WHERE is_active = 1 AND is_online = 1 AND online_until > ? AND gps_frozen = 0`).bind(t).first();
  return json({ taxi_online: r.taxi, delivery_online: r.delivery, updated_at: r.seen != null ? r.seen : t });
}

// ---------------------------------------------------------------- إدارة السائقين
async function adminAddDriver(req, env) {
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60);
  if (name.length < 2) throw bad('اكتب اسم السائق');
  const phone = normPhone(b.phone); if (!phone) throw bad('رقم الهاتف غير صالح');
  if (!DRIVER_ROLES.includes(b.role)) throw bad('الدور غير صالح (taxi / delivery / both)');
  const pin = String(b.pin ?? '').trim();
  if (!PIN_RE.test(pin)) throw bad('الكود: من 6 إلى 32 حرفاً/رقماً (A-Z a-z 0-9)');
  const h = await pinHash(env, pin);
  const dup = bad('هذا الكود مستعمل عند سائق آخر، اختر كوداً مختلفاً', 409);
  if (await env.DB.prepare('SELECT 1 AS x FROM drivers WHERE pin_hash=?').bind(h).first()) throw dup;
  let r;
 try { r= await env.DB.prepare('INSERT INTO drivers(name,phone,role,pin_hash,created_at) VALUES(?,?,?,?,?)').bind(name, phone, b.role, h, now()).run(); }
    
  catch (e) { if (/UNIQUE/i.test(e.message)) throw dup; throw e; }
  return json({ ok: true, id: r.meta.last_row_id });
}

async function adminPatchDriver(req, env, id, ctx0 = null) {
  const b = await req.json().catch(() => ({}));
  const d = await env.DB.prepare('SELECT id FROM drivers WHERE id=?').bind(id).first();
  if (!d) throw bad('السائق غير موجود', 404);
  const t = now(), sets = [], vals = [];
  let off = false, why = null;
  if (b.phone !== undefined) { const p = normPhone(b.phone); if (!p) throw bad('رقم الهاتف غير صالح'); sets.push('phone=?'); vals.push(p); }
  if (b.is_active !== undefined) {
    const a = (b.is_active === true || b.is_active === 1 || b.is_active === '1') ? 1 : 0;
    sets.push('is_active=?'); vals.push(a);
    if (!a) { off = true; why = 'أُوقف الحساب من الإدارة'; }
  }
  if (b.force_offline === true) { off = true; why = why || 'أُطفئ من الإدارة'; }
  if (b.pin !== undefined) {
    const pin = String(b.pin ?? '').trim();
    if (!PIN_RE.test(pin)) throw bad('الكود: من 6 إلى 32 حرفاً/رقماً (A-Z a-z 0-9)');
    const h = await pinHash(env, pin);
    const other = await env.DB.prepare('SELECT id FROM drivers WHERE pin_hash=? AND id<>?').bind(h, id).first();
    if (other) throw bad('هذا الكود مستعمل عند سائق آخر، اختر كوداً مختلفاً', 409);
    sets.push('pin_hash=?'); vals.push(h);
  }
  if (b.gps_frozen !== undefined) {
    const f = (b.gps_frozen === true || b.gps_frozen === 1 || b.gps_frozen === '1') ? 1 : 0;
    sets.push('gps_frozen=?', 'gps_frozen_at=?'); vals.push(f, f ? t : null);
  }
  if (!sets.length && !off) throw bad('لا يوجد ما يُعدَّل');
  if (off) sets.push('is_online=0', 'online_until=NULL');
  const st = [env.DB.prepare(`UPDATE drivers SET ${sets.join(',')} WHERE id=?`).bind(...vals, id)];
  if (off) st.push(env.DB.prepare(`UPDATE driver_shifts SET status='left', ended_at=?, note=COALESCE(note,?) WHERE driver_id=? AND status='present' AND ended_at IS NULL`).bind(t, why, id));
  try { await env.DB.batch(st); }
  catch (e) { if (/UNIQUE/i.test(e.message)) throw bad('هذا الكود مستعمل عند سائق آخر، اختر كوداً مختلفاً', 409); throw e; }
  // تجميد سائق كان نشطاً ⇒ إطلاق إعلان برمانوس تلقائياً (مقعد شغر في القائمة)
  if (ctx0 && ctx0.wasActive && off && env.DRIVER_PIN_SALT) { try { await bermanosAnnounce(env, 'auto', null); } catch (e) { console.log('bermanosAnnounce', e.message); } }
  return json({ ok: true });
}

async function adminShifts(env) {
  const t = now(), today = algiers(t).date;
  const drivers = (await env.DB.prepare('SELECT id,name,phone,role,is_active,is_online,active_service,online_until,last_seen_at,last_loc_at,gps_frozen,gps_frozen_at FROM drivers ORDER BY is_active DESC, name').all()).results || [];
  // سجل اليوم + أي شفت ما زال مفتوحاً (بدأ قبل منتصف الليل وما زال حاضراً) خلال آخر 24 ساعة
  const shifts = (await env.DB.prepare(
    `SELECT id,driver_id,shift_date,service,status,started_at,ended_at,note FROM driver_shifts
      WHERE shift_date=? OR (status='present' AND ended_at IS NULL AND started_at > ?) ORDER BY id`).bind(today, t - 86400).all()).results || [];
  return json({
    now: t, today,
    gps_frozen_count: drivers.filter(d => d.gps_frozen === 1).length,
    drivers: drivers.map(d => {
      const live = isLive(d, t);
      return {
        id: d.id, name: d.name, phone: d.phone, role: d.role, is_active: d.is_active,
        is_online: live,                                   // الحقيقي: is_active AND is_online AND online_until > الآن
        active_service: live ? d.active_service : null,
        minutes_left: live ? Math.ceil((d.online_until - t) / 60) : 0,
        last_seen_at: d.last_seen_at,
        last_loc_at: d.last_loc_at || null,
        gps_frozen: d.gps_frozen === 1,                    // ❄️ مجمّد تلقائياً لأن الـ GPS مغلق
        gps_frozen_at: d.gps_frozen ? (d.gps_frozen_at || null) : null,
        today: shifts.filter(s => s.driver_id === d.id)
      };
    })
  });
}

// ---------------------------------------------------------------- التجميع الليلي
const confirmedSeats = async (env, poolId) =>
  (await env.DB.prepare(`SELECT COALESCE(SUM(seats_requested),0) AS n FROM night_pool_bookings WHERE pool_id=? AND status='confirmed'`).bind(poolId).first()).n;

async function nightPoolsPublic(env) {
  const t = now();
  if (!isNightWindow(t)) return json({ is_night_window: false, pools: [] });
  const rows = (await env.DB.prepare(
    `SELECT p.id, p.from_name, p.to_name, p.pickup_label, p.seat_price, p.target_seats, p.expires_at,
            COALESCE((SELECT SUM(b.seats_requested) FROM night_pool_bookings b WHERE b.pool_id=p.id AND b.status='confirmed'),0) AS confirmed
       FROM night_pools p WHERE p.status='open' AND p.expires_at > ? ORDER BY p.expires_at`).bind(t).all()).results || [];
  // لا أسماء ولا هواتف ركاب أو سائقين هنا (id فقط لإتمام الحجز)
  return json({
    is_night_window: true,
    pools: rows.map(p => ({
      id: p.id, from_name: p.from_name, to_name: p.to_name, pickup_label: p.pickup_label, seat_price: p.seat_price,
      confirmed_seats: p.confirmed, remaining_seats: Math.max(0, p.target_seats - p.confirmed), expires_at: p.expires_at
    }))
  });
}

async function bookNightPool(req, env, id) {
  if (!(await limit(env, 'nbook:' + ipOf(req), 6, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const t = now();
  if (!isNightWindow(t)) throw bad(nightErr);
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60);
  if (name.length < 2) throw bad('اكتب اسمك');
  const phone = normPhone(b.phone); if (!phone) throw bad('رقم الهاتف غير صالح');
  const seats = Number(b.seats ?? 1);
  if (!Number.isInteger(seats) || seats < 1 || seats > 4) throw bad('عدد المقاعد من 1 إلى 4');
  const p = await env.DB.prepare('SELECT * FROM night_pools WHERE id=?').bind(id).first();
  if (!p || p.status !== 'open' || p.expires_at <= t) throw bad('هذه المجموعة لم تعد متاحة', 409);
  const remaining = p.target_seats - await confirmedSeats(env, id);
  if (seats > remaining) throw bad(remaining > 0 ? `المقاعد المتبقية ${remaining} فقط` : 'اكتملت المقاعد', 409);
  const dup = await env.DB.prepare(`SELECT 1 AS x FROM night_pool_bookings WHERE pool_id=? AND customer_phone=? AND status IN ('pending','confirmed')`).bind(id, phone).first();
  if (dup) throw bad('لديك طلب حجز في هذه المجموعة بالفعل', 409);
  await env.DB.prepare(`INSERT INTO night_pool_bookings(pool_id,customer_name,customer_phone,seats_requested,status) VALUES(?,?,?,?,'pending')`).bind(id, name, phone, seats).run();
  return json({ ok: true, status: 'pending', message: 'تم تسجيل طلبك. سيتصل بك المدير لتأكيد المقعد — المقعد لا يُحتسب إلا بعد التأكيد.' });
}

async function adminNightPools(env) {
  const t = now();
  await env.DB.prepare(`UPDATE night_pools SET status='expired' WHERE status='open' AND expires_at <= ?`).bind(t).run();
  const pools = (await env.DB.prepare(
    `SELECT p.*, d.name AS driver_name FROM night_pools p LEFT JOIN drivers d ON d.id=p.assigned_driver_id
      WHERE p.status IN ('open','ready') OR p.created_at >= datetime('now','-1 day') ORDER BY p.id DESC LIMIT 40`).all()).results || [];
  const ids = pools.map(p => p.id);
  const bks = ids.length ? ((await env.DB.prepare(
    `SELECT id,pool_id,customer_name,customer_phone,seats_requested,status,created_at FROM night_pool_bookings
      WHERE pool_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`).bind(...ids).all()).results || []) : [];
  const taxis = (await env.DB.prepare(
    `SELECT id,name,phone,active_service,online_until FROM drivers
      WHERE is_active = 1 AND is_online = 1 AND online_until > ? AND active_service IN ('taxi','both') ORDER BY name`).bind(t).all()).results || [];
  return json({
    is_night_window: isNightWindow(t), now: t,
    pools: pools.map(p => {
      const mine = bks.filter(x => x.pool_id === p.id);
      const confirmed = mine.filter(x => x.status === 'confirmed').reduce((s, x) => s + x.seats_requested, 0);
      return {
        id: p.id, from_name: p.from_name, to_name: p.to_name, pickup_label: p.pickup_label, target_seats: p.target_seats,
        seat_price: p.seat_price, status: p.status, expires_at: p.expires_at, driver_name: p.driver_name || null,
        confirmed_seats: confirmed, remaining_seats: Math.max(0, p.target_seats - confirmed), bookings: mine
      };
    }),
    online_taxis: taxis.map(x => ({ id: x.id, name: x.name, phone: x.phone, active_service: x.active_service, minutes_left: Math.ceil((x.online_until - t) / 60) }))
  });
}

async function adminCreateNightPool(req, env) {
  const t = now();
  if (!isNightWindow(t)) throw bad(nightErr);
  const b = await req.json().catch(() => ({}));
  const fromId = Number(b.from_neighborhood_id || NaN), toId = Number(b.to_neighborhood_id || NaN);
  if (!Number.isInteger(fromId) || !Number.isInteger(toId)) throw bad('اختر حيّ الانطلاق وحيّ الوصول');
  if (fromId === toId) throw bad('حيّ الانطلاق وحيّ الوصول يجب أن يختلفا');
  const from = await env.DB.prepare('SELECT id,name FROM neighborhoods WHERE id=? AND active=1').bind(fromId).first();
  const to = await env.DB.prepare('SELECT id,name FROM neighborhoods WHERE id=? AND active=1').bind(toId).first();
  if (!from || !to) throw bad('أحد الحيّين غير موجود أو غير ظاهر للزبائن');
  const pickup = String(b.pickup_label || '').trim().slice(0, 80);
  if (pickup.length < 2) throw bad('اكتب نقطة التجمع بوضوح');
  const target = b.target_seats == null || b.target_seats === '' ? 4 : Number(b.target_seats);
  if (!Number.isInteger(target) || target < 1 || target > 8) throw bad('عدد المقاعد المستهدف من 1 إلى 8');
  const price = Number(b.seat_price);
  if (!Number.isInteger(price) || price < 1 || price > 1e6) throw bad('سعر المقعد غير صالح');
  const dur = b.duration_minutes == null || b.duration_minutes === '' ? 45 : Number(b.duration_minutes);
  if (!Number.isInteger(dur) || dur < 5 || dur > 240) throw bad('المهلة من 5 إلى 240 دقيقة');
  const expires = Math.min(t + dur * 60, nightWindowEnd(t));          // لا تتجاوز نهاية نافذة الليل 07:00
  const r = await env.DB.prepare(
    `INSERT INTO night_pools(from_neighborhood_id,to_neighborhood_id,from_name,to_name,pickup_label,target_seats,seat_price,expires_at) VALUES(?,?,?,?,?,?,?,?)`)
    .bind(from.id, to.id, from.name, to.name, pickup, target, price, expires).run();
  return json({ ok: true, id: r.meta.last_row_id, expires_at: expires });
}

async function adminConfirmBooking(env, bookingId) {
  const t = now();
  const bk = await env.DB.prepare('SELECT * FROM night_pool_bookings WHERE id=?').bind(bookingId).first();
  if (!bk) throw bad('الحجز غير موجود', 404);
  const pool = await env.DB.prepare('SELECT * FROM night_pools WHERE id=?').bind(bk.pool_id).first();
  if (bk.status === 'confirmed') return json({ ok: true, already: true, confirmed_seats: await confirmedSeats(env, bk.pool_id), pool_status: pool.status });
  if (bk.status !== 'pending') throw bad('هذا الحجز ملغى', 409);
  if (pool.status === 'ready' || pool.status === 'dispatched') throw bad('اكتمل عدد المقاعد لهذه المجموعة', 409);
  if (pool.status !== 'open' || pool.expires_at <= t) throw bad('انتهت مهلة هذه المجموعة', 409);
  // تأكيد ذرّي: لا يتجاوز المؤكَّد target_seats حتى مع طلبين متزامنين
  const r = await env.DB.prepare(
    `UPDATE night_pool_bookings SET status='confirmed'
      WHERE id=? AND status='pending'
        AND (SELECT COALESCE(SUM(seats_requested),0) FROM night_pool_bookings WHERE pool_id=? AND status='confirmed') + seats_requested
            <= (SELECT target_seats FROM night_pools WHERE id=? AND status='open')`).bind(bookingId, bk.pool_id, bk.pool_id).run();
  if (!r.meta.changes) throw bad('لا يمكن تأكيد هذا الحجز: عدد مقاعده يتجاوز المقاعد المتبقية', 409);
  const confirmed = await confirmedSeats(env, bk.pool_id);
  let ready = false;
  if (confirmed >= pool.target_seats) {
    const u = await env.DB.prepare(`UPDATE night_pools SET status='ready' WHERE id=? AND status='open'`).bind(bk.pool_id).run();
    ready = u.meta.changes === 1;        // الانتقال يحدث مرة واحدة ⇒ إشعار واحد فقط
  }
  if (ready) {
    await notifyTg(env, {}, `🌙 <b>تجميع ليلي جاهز</b>\n🚕 من ${esc(pool.from_name)} ← إلى ${esc(pool.to_name)}\n📍 نقطة التجمع: ${esc(pool.pickup_label)}\n💺 المقاعد المؤكدة: ${confirmed}/${pool.target_seats}\n💰 الإجمالي: ${money(confirmed * pool.seat_price)}\nافتح /admin ← 🌙 التجميع الليلي، واتصل بطاكسي أونلاين ثم أكّد الإرسال.`);
  }
  return json({ ok: true, confirmed_seats: confirmed, remaining_seats: Math.max(0, pool.target_seats - confirmed), pool_status: ready ? 'ready' : 'open' });
}

async function adminCancelBooking(env, bookingId) {
  const bk = await env.DB.prepare('SELECT * FROM night_pool_bookings WHERE id=?').bind(bookingId).first();
  if (!bk) throw bad('الحجز غير موجود', 404);
  if (bk.status === 'cancelled') return json({ ok: true });
  if (bk.status === 'confirmed') {
    const pool = await env.DB.prepare('SELECT status FROM night_pools WHERE id=?').bind(bk.pool_id).first();
    if (!pool || pool.status !== 'open') throw bad('لا يمكن إلغاء حجز مؤكَّد بعد اكتمال المجموعة أو إرسالها', 409);
  }
  await env.DB.prepare(`UPDATE night_pool_bookings SET status='cancelled' WHERE id=?`).bind(bookingId).run();
  return json({ ok: true });
}

// ---------------------------------------------------------------- البرمانوس (قائمة سائقين الليل — 4 مقاعد بالسبق)
const BERMANOS_SEATS = 4;

// آخر ليلة برمانوس مفتوحة (إن وجدت) + عدد المنضمّين إليها
async function bermanosOpen(env, t) {
  const n = await env.DB.prepare(`SELECT * FROM bermanos_nights WHERE status='open' ORDER BY id DESC LIMIT 1`).first();
  if (!n) return null;
  const c = await env.DB.prepare(`SELECT COUNT(*) AS n FROM bermanos_joins WHERE night_id=?`).bind(n.id).first();
  return { ...n, joined: c.n, remaining: Math.max(0, BERMANOS_SEATS - c.n) };
}

// الليلة النشطة (مفتوحة أو مكتملة 4/4) — أولوية ×2 سارية حتى الإغلاق
const bermanosActiveNight = env =>
  env.DB.prepare(`SELECT * FROM bermanos_nights WHERE status IN ('open','full') ORDER BY id DESC LIMIT 1`).first();

// حالة البرمانوس للسائق: هل الإعلان ظاهر؟ وهل انضم هو؟
async function driverBermanos(env, driverId) {
  const t = now();
  const n = await bermanosOpen(env, t);
  if (!n) return { active: false, joined: false, joined_count: 0, remaining: BERMANOS_SEATS, orders_taken: 0 };
  const mine = await env.DB.prepare('SELECT orders_taken FROM bermanos_joins WHERE night_id=? AND driver_id=?').bind(n.id, driverId).first();
  return { active: true, joined: !!mine, joined_count: n.joined, remaining: n.remaining, orders_taken: mine ? mine.orders_taken : 0 };
}

// احتساب طلبيات سائق برمانوس (×2) عند قبوله طلباً أثناء ليلة نشطة — عبر اسمه من تيليغرام
async function bermanosCredit(env, actor, code) {
  try {
    if (!String(actor || '').startsWith('telegram:')) return;
    const name = String(actor).slice(9).trim();
    if (!name) return;
    const bn = await bermanosActiveNight(env);
    if (!bn) return;
    const d = await env.DB.prepare('SELECT id FROM drivers WHERE name=?').bind(name).first();
    if (!d) return;
    const r = await env.DB.prepare(
      `UPDATE bermanos_joins SET orders_taken = orders_taken + 2 WHERE night_id=? AND driver_id=?`).bind(bn.id, d.id).run();
    if (r.meta.changes) {
      const ord = await env.DB.prepare('SELECT id FROM orders WHERE code=?').bind(code).first();
      await ev(env, ord ? ord.id : 0, 'bermanos', 'x2_credit', `${code}|${name}`);
    }
  } catch (e) { console.log('bermanosCredit', e.message); }
}

// إغلاق الإعلان تلقائياً عند اكتمال 4 سائقين (يُستدعى بعد كل انضمام ناجح)
async function bermanosMaybeClose(env, nightId) {
  const c = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM bermanos_joins WHERE night_id=?`).bind(nightId).first()).n;
  if (c < BERMANOS_SEATS) return { full: false, joined: c };
  const u = await env.DB.prepare(`UPDATE bermanos_nights SET status='full', closed_at=? WHERE id=? AND status='open'`).bind(now(), nightId).run();
  return { full: u.meta.changes === 1, joined: c };
}

// إطلاق إعلان برمانوس (يدوي من الإدارة أو تلقائي عند تجميد سائق من القائمة)
async function bermanosAnnounce(env, by, reason) {
  const t = now();
  const open = await bermanosOpen(env, t);
  if (open) return open;                       // يوجد إعلان قائم — لا تُكرّر
  const r = await env.DB.prepare(`INSERT INTO bermanos_nights(status,announced_by,created_at) VALUES('open',?,?)`).bind(by, t).run();
  const id = r.meta.last_row_id;
  if (await tgConfigured(env)) {
    await tg(env, 'sendMessage', {
      chat_id: env.TELEGRAM_CHAT_ID, parse_mode: 'HTML', disable_web_page_preview: true,
      text: `📢 <b>إطلاق إعلان برمانوس الليل!</b> (4 مقاعد)${reason ? '\n' + esc(reason) : ''}\n⚡ <b>الأول 4 سائقين يضغطون «انضم الآن» في صفحة السائق /driver يحصلون على أولوية توزيع مضاعفة (×2) طوال الليل.</b>`
    }).catch(() => {});
  }
  return { id, joined: 0, remaining: BERMANOS_SEATS };
}

// انضمام السائق (أولوية السبق — ذرّي: لا يتجاوز 4 حتى مع ضغط متزامن)
async function driverJoinBermanos(req, env) {
  const b = await req.json().catch(() => ({}));
  const d = await driverByPin(req, env, b.pin);
  const t = now();
  if (!isLive(d, t)) throw bad('سجّل حضورك أونلاين أولاً ثم انضم للبرمانوس', 409);
  const n = await bermanosOpen(env, t);
  if (!n) throw bad('لا يوجد إعلان برمانوس حالياً', 404);
  const mine = await env.DB.prepare('SELECT 1 AS x FROM bermanos_joins WHERE night_id=? AND driver_id=?').bind(n.id, d.id).first();
  if (mine) return json({ ok: true, already: true, joined_count: n.joined, remaining: n.remaining, priority: 'x2' });
  const r = await env.DB.prepare(
    `INSERT INTO bermanos_joins(night_id,driver_id,joined_at)
     SELECT ?,?,? WHERE (SELECT COUNT(*) FROM bermanos_joins WHERE night_id=?) < ?`)
    .bind(n.id, d.id, t, n.id, BERMANOS_SEATS).run();
  if (!r.meta.changes) throw bad('اكتملت المقاعد — حظاً موفقاً في الإعلان القادم 🙏', 409);
  const res = await bermanosMaybeClose(env, n.id);
  const pos = res.full ? BERMANOS_SEATS : ((await env.DB.prepare('SELECT COUNT(*) AS n FROM bermanos_joins WHERE night_id=?').bind(n.id).first()).n);
  const txt = res.full
    ? `🌙✅ <b>اكتملت قائمة برمانوس!</b> (4/4)\n🎉 حظاً موفقاً للسائقين الأربعة — أولوية توزيع مضاعفة (×2) طوال الليل.`
    : `⚡ انضم سائق لقائمة برمانوس (${pos}/${BERMANOS_SEATS}) — المتبقي ${BERMANOS_SEATS - pos} مقعد.`;
  if (await tgConfigured(env)) await tg(env, 'sendMessage', { chat_id: env.TELEGRAM_CHAT_ID, parse_mode: 'HTML', text: txt }).catch(() => {});
  return json({ ok: true, position: pos, joined_count: pos, remaining: Math.max(0, BERMANOS_SEATS - pos), full: res.full, priority: 'x2' });
}

// إدارة: قائمة البرمانوس (الحالية + آخر 10 ليالٍ مع أسماء المنضمّين)
async function adminBermanos(env) {
  const t = now();
  const open = await bermanosOpen(env, t);
  const nights = (await env.DB.prepare('SELECT * FROM bermanos_nights ORDER BY id DESC LIMIT 10').all()).results || [];
  const ids = nights.map(n => n.id);
  const joins = ids.length ? ((await env.DB.prepare(
    `SELECT j.night_id, j.driver_id, j.joined_at, j.orders_taken, d.name FROM bermanos_joins j LEFT JOIN drivers d ON d.id=j.driver_id
      WHERE j.night_id IN (${ids.map(() => '?').join(',')}) ORDER BY j.joined_at`).bind(...ids).all()).results || []) : [];
  return json({
    now: t,
    open: open ? { id: open.id, announced_by: open.announced_by, joined_count: open.joined, remaining: open.remaining, created_at: open.created_at,
      drivers: joins.filter(j => j.night_id === open.id).map(j => ({ name: j.name || '—', joined_at: j.joined_at, orders_taken: j.orders_taken || 0 })) } : null,
    history: nights.map(n => ({ id: n.id, status: n.status, announced_by: n.announced_by, created_at: n.created_at, closed_at: n.closed_at,
      drivers: joins.filter(j => j.night_id === n.id).map(j => ({ name: j.name || '—', joined_at: j.joined_at, orders_taken: j.orders_taken || 0 })) }))
  });
}

async function adminDispatchPool(req, env, poolId) {
  const t = now();
  const b = await req.json().catch(() => ({}));
  const driverId = Number(b.driver_id);
  if (!Number.isInteger(driverId)) throw bad('اختر سائق التاكسي');
  const p = await env.DB.prepare('SELECT * FROM night_pools WHERE id=?').bind(poolId).first();
  if (!p) throw bad('المجموعة غير موجودة', 404);
  if (p.status === 'dispatched') throw bad('تم إرسال طاكسي لهذه المجموعة من قبل', 409);
  if (p.status !== 'ready') throw bad('المجموعة لم تكتمل بعد (يجب أن تكون جاهزة)', 409);
  const drv = await env.DB.prepare(
    `SELECT id,name,phone FROM drivers WHERE id=? AND is_active = 1 AND is_online = 1 AND online_until > ? AND active_service IN ('taxi','both')`).bind(driverId, t).first();
  if (!drv) throw bad('هذا السائق ليس أونلاين للتاكسي الآن — اختر سائقاً آخر', 409);
  const u = await env.DB.prepare(`UPDATE night_pools SET assigned_driver_id=?, status='dispatched' WHERE id=? AND status='ready'`).bind(drv.id, poolId).run();
  if (!u.meta.changes) throw bad('تم إرسال طاكسي لهذه المجموعة من قبل', 409);
  const seats = await confirmedSeats(env, poolId), total = seats * p.seat_price;
  const text = `🚕 تجميع ليلي\nمن ${p.from_name} ← إلى ${p.to_name}\n📍 نقطة التجمع: ${p.pickup_label}\n👥 عدد الركاب: ${seats}\n💰 السعر الإجمالي: ${money(total)}`;
  return json({ ok: true, driver: { id: drv.id, name: drv.name }, passengers: seats, total, whatsapp_text: text, whatsapp_url: waLink(drv.phone, text), tel: 'tel:' + drv.phone });
}async function adminTopupGoRasidi(req, env) {
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم الهاتف غير صالح');
  const amount = Math.floor(num(b.amount_dzd));
  if (amount < 0 || amount > 5000) throw bad('المبلغ بين 0 و 5000 دج');
  const pin = String(b.pin || '').trim();
  if (pin && (pin.length < 6 || pin.length > 32 || !/^[A-Za-z0-9]+$/.test(pin))) {
    throw bad('الكود من 6 إلى 32 حرفاً أو رقماً إنجليزياً');
  }
  if (!amount && !pin) throw bad('اكتب مبلغ الشحن أو كوداً جديداً');
  const ts = now();
  const ref = String(b.ref || '').trim().slice(0, 60) || null;
  const pinHash = pin ? await hmac(env.DRIVER_PIN_SALT, `cust:${phone}:${pin}`) : null;
  const stmts = [
    env.DB.prepare(`
      INSERT INTO customers(phone, name, orders_count, balance_dzd, pin_hash, created_at, updated_at)
      VALUES(?, ?, 0, ?, ?, ?, ?)
      ON CONFLICT(phone) DO UPDATE SET
        balance_dzd = balance_dzd + excluded.balance_dzd,
        pin_hash = COALESCE(excluded.pin_hash, customers.pin_hash),
        updated_at = excluded.updated_at
    `).bind(phone, String(b.name || 'زبون').trim().slice(0, 60), amount, pinHash, ts, ts)
  ];
  if (amount > 0) {
    stmts.push(env.DB.prepare(
      'INSERT INTO customer_ledger(phone, amount_dzd, reason, order_code, created_at) VALUES(?,?,?,?,?)'
    ).bind(phone, amount, ref ? `go rasidi (${ref})` : 'go rasidi — محل Theniet Go', ref, ts));
  }
  await env.DB.batch(stmts);
  await botSend(env, 'admin', `💰 <b>شحن Go Rasidi (من الإدارة)</b>\n👤 ${esc(String(b.name || 'زبون').trim().slice(0, 60))} — ${intl(phone)}\n💵 المبلغ: ${money(amount)}${pin ? '\n🔑 تم تحديث كود الحساب' : ''}${ref ? '\n📄 المرجع: ' + esc(ref) : ''}`);
  await goMoneyReport(env, `💰 <b>حركة رصيد Go — شحن من الإدارة</b>`,
    [`👤 ${esc(String(b.name || 'زبون').trim().slice(0, 60))} — ${intl(phone)}`,
     `💵 قيمة العملية: <b>${money(amount)}</b> (شحن رصيد)`,
     ref ? `📄 المرجع: ${esc(ref)}` : ''], { phone });
  return json({ ok: true, phone, added_dzd: amount, pin_updated: !!pinHash });
}

async function partnerGoRasidiTopup(req, env) {
  const b = await req.json().catch(() => ({}));
  const partnerId = Number(b.partner_id);
  if (!(await limit(env, `gp:${partnerId}:${ipOf(req)}`, 10, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const p = await env.DB.prepare('SELECT id, name, ref, pin_hash, quota_dzd, active FROM go_partners WHERE id=?').bind(partnerId).first();
  if (!p || !p.active) throw bad('المحل غير مفعّل', 403);
  const pin = String(b.pin || '').trim();
  if (!safeEq(p.pin_hash, await hmac(env.DRIVER_PIN_SALT, `partner:${p.id}:${pin}`))) throw bad('كود المحل غير صحيح', 401);
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم الزبون غير صالح');
  const amount = Math.floor(num(b.amount_dzd));
  if (amount < 100 || amount > 5000) throw bad('المبلغ بين 100 و 5000 دج');
  const take = await env.DB.prepare(
    'UPDATE go_partners SET quota_dzd = quota_dzd - ? WHERE id=? AND active=1 AND quota_dzd >= ?'
  ).bind(amount, p.id, amount).run();
  if (!take.meta.changes) throw bad('سقف المحل غير كافٍ — تواصل مع Theniet Go');
  const ts = now();
  try {
    await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO customers(phone, name, orders_count, balance_dzd, created_at, updated_at)
        VALUES(?, 'زبون', 0, ?, ?, ?)
        ON CONFLICT(phone) DO UPDATE SET balance_dzd = balance_dzd + excluded.balance_dzd, updated_at = excluded.updated_at
      `).bind(phone, amount, ts, ts),
      env.DB.prepare(
        'INSERT INTO customer_ledger(phone, amount_dzd, reason, partner_id, created_at) VALUES(?,?,?,?,?)'
      ).bind(phone, amount, `go rasidi — ${p.name}`, p.id, ts)
    ]);
  } catch (e) {
    await env.DB.prepare('UPDATE go_partners SET quota_dzd = quota_dzd + ? WHERE id=?').bind(amount, p.id).run();
    throw e;
  }
  await botSend(env, 'admin', `🏪 <b>تزويد بالرصيد من محل شريك</b>\n🏷 ${esc(p.name)}\n👤 ${intl(phone)}\n💵 المبلغ: ${money(amount)}\n📉 سقف المحل المتبقي: ${money(p.quota_dzd - amount)}`);
  const lowQuota = p.quota_dzd - amount;
  if (lowQuota < 500) await botSend(env, 'partners', `⚠️ <b>سقف منخفض — محل ${esc(p.name)}</b>\nالسقف المتبقي: ${money(lowQuota)} فقط (أقل من 500 دج)\nيرجى طلب تزويد جديد من الإدارة.`);
  await goMoneyReport(env, `🏪 <b>حركة رصيد Go — تزويد من محل متعاقد</b>`,
    [`🏷 المحل: ${esc(p.name)} (${esc(p.ref || '')})`,
     `👤 ${intl(phone)}`, `💵 قيمة العملية: <b>${money(amount)}</b> (شحن رصيد)`,
     `📉 سقف المحل المتبقي: ${money(lowQuota)}`], { phone, shopId: p.id });
  return json({ ok: true, phone, added_dzd: amount, quota_left_dzd: lowQuota });
}

async function listVipCatalog(env) {
  const rows = (await env.DB.prepare('SELECT id, kind, provider, title, months, price_dzd FROM vip_catalog WHERE active=1 ORDER BY kind, price_dzd').all()).results || [];
  return json({ ok: true, items: rows });
}

async function createVipOrder(req, env) {
  if (!(await limit(env, 'vip:' + ipOf(req), 12, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم الحساب غير صالح');
  if (!(await limit(env, 'vip-pin:' + phone, 5, 600))) throw bad('محاولات كود كثيرة، انتظر 10 دقائق', 429);
  const c = await env.DB.prepare('SELECT pin_hash FROM customers WHERE phone=?').bind(phone).first();
  if (!c || !c.pin_hash) throw bad('فعّل كود الحساب في محل Theniet Go أولاً', 403);
  const pin = String(b.pin || '').trim();
  if (!safeEq(c.pin_hash, await hmac(env.DRIVER_PIN_SALT, `cust:${phone}:${pin}`))) throw bad('كود الحساب غير صحيح', 401);
  const item = await env.DB.prepare('SELECT * FROM vip_catalog WHERE id=? AND active=1').bind(Number(b.catalog_id)).first();
  if (!item) throw bad('الخدمة غير متوفرة');
  let target = String(b.target || '').trim().slice(0, 80);
  if (item.kind === 'topup') { target = normPhone(target) || ''; if (!target) throw bad('اكتب رقم الهاتف المراد تعبئته'); }
  else if (target.length < 4) throw bad(item.kind === 'internet' ? 'اكتب رقم خط ADSL / 4G' : 'اكتب وسيلة التواصل أو البريد');
  const hold = await env.DB.prepare(
    'UPDATE customers SET held_dzd = held_dzd + ? WHERE phone=? AND (balance_dzd - held_dzd) >= ?'
  ).bind(item.price_dzd, phone, item.price_dzd).run();
  if (!hold.meta.changes) throw bad('الرصيد المتاح غير كافٍ');
  const ts = now(), tmp = 'VTMP-' + randHex(5);
  let code = tmp;
  try {
    const ins = await env.DB.prepare(`
      INSERT INTO vip_orders(order_code, customer_phone, catalog_id, target, price_dzd, status, note, created_at)
      VALUES(?,?,?,?,?,'pending',?,?)
    `).bind(tmp, phone, item.id, target, item.price_dzd, String(b.note || '').trim().slice(0, 200), ts).run();
    code = 'VIP-' + ins.meta.last_row_id;
    await env.DB.prepare('UPDATE vip_orders SET order_code=? WHERE id=?').bind(code, ins.meta.last_row_id).run();
  } catch (e) {
    await env.DB.prepare('UPDATE customers SET held_dzd = MAX(0, held_dzd - ?) WHERE phone=?').bind(item.price_dzd, phone).run();
    throw e;
  }
  if (await tgConfigured(env)) {
    await botSend(env, 'admin', `⭐ <b>[VIP] ${esc(code)}</b>\n📦 ${esc(item.provider)} — ${esc(item.title)}\n🎯 ${esc(target)}\n👤 ${intl(phone)}\n💰 محجوز: ${money(item.price_dzd)}`);
    await botSend(env, 'drivers', `⭐ <b>[VIP] ${esc(code)}</b>\n📦 ${esc(item.provider)} — ${esc(item.title)}\n🎯 ${esc(item.kind === 'topup' ? maskDz(target) : esc(target))}\n👤 ${maskDz(phone)}\n💰 محجوز: ${money(item.price_dzd)}`);
  }
  return json({ ok: true, order_code: code, held_dzd: item.price_dzd }, 201);
}

async function resolveVipOrder(req, env) {
  const b = await req.json().catch(() => ({}));
  const action = b.action;
  if (action !== 'done' && action !== 'cancelled') throw bad('إجراء غير صالح');
  const o = await env.DB.prepare('SELECT * FROM vip_orders WHERE id=?').bind(Number(b.id)).first();
  if (!o) throw bad('الطلب غير موجود', 404);
  if (o.status !== 'pending') throw bad('الطلب مقفول مسبقاً', 409);
  const ts = now();
  const lock = await env.DB.prepare('UPDATE vip_orders SET status=?, done_at=? WHERE id=? AND status=\'pending\'').bind(action, ts, o.id).run();
  if (!lock.meta.changes) throw bad('الطلب مقفول مسبقاً', 409);
  if (action === 'done') {
    await env.DB.batch([
      env.DB.prepare('UPDATE customers SET balance_dzd = balance_dzd - ?, held_dzd = MAX(0, held_dzd - ?) WHERE phone=?').bind(o.price_dzd, o.price_dzd, o.customer_phone),
      env.DB.prepare('INSERT INTO customer_ledger(phone, amount_dzd, reason, order_code, created_at) VALUES(?,?,?,?,?)').bind(o.customer_phone, -o.price_dzd, `VIP ${o.order_code}`, o.order_code, ts)
    ]);
    await goMoneyReport(env, `⭐ <b>حركة رصيد Go — تنفيذ اشتراك VIP (خصم)</b>`,
      [`👤 ${intl(o.customer_phone)}`,
       `💵 قيمة العملية: <b>${money(o.price_dzd)}</b> (خصم اشتراك VIP)`,
       `🎯 الوجهة: ${esc(o.target || '—')}`,
       `📄 الطلب: ${esc(o.order_code)}`], { phone: o.customer_phone });
  } else {
    await env.DB.prepare('UPDATE customers SET held_dzd = MAX(0, held_dzd - ?) WHERE phone=?').bind(o.price_dzd, o.customer_phone).run();
  }
    return json({ ok: true, status: action });
}

async function adminSavePartner(req, env) {

  const b = await req.json().catch(() => ({}));
  const id = Number(b.id);
  const ts = now();
  if (id > 0) {
    const addQuota = Math.floor(num(b.add_quota_dzd));
    if (addQuota < 0 || addQuota > 100000) throw bad('المبلغ غير صالح');
    const active = b.active == null ? null : (b.active ? 1 : 0);
    const pin = String(b.pin || '').trim();
    const pinHash = pin ? await hmac(env.DRIVER_PIN_SALT, `partner:${id}:${pin}`) : null;
    await env.DB.prepare(`
      UPDATE go_partners SET
        quota_dzd = quota_dzd + ?,
        active = COALESCE(?, active),
        pin_hash = COALESCE(?, pin_hash)
      WHERE id=?
    `).bind(addQuota, active, pinHash, id).run();
    return json({ ok: true, id });
  }
  const name = String(b.name || '').trim().slice(0, 60);
  if (name.length < 2) throw bad('اكتب اسم المحل');
  const pin = String(b.pin || '').trim();
  if (pin.length < 6 || pin.length > 32 || !/^[A-Za-z0-9]+$/.test(pin)) {
    throw bad('كود المحل من 6 إلى 32 حرفاً أو رقماً إنجليزياً');
  }
  const quota = Math.floor(num(b.quota_dzd));
  if (quota < 0 || quota > 100000) throw bad('السقف غير صالح');
  const ins = await env.DB.prepare(
    'INSERT INTO go_partners(name, area, pin_hash, quota_dzd, active, created_at) VALUES(?,?,?,0,1,?)'
  ).bind(name, String(b.area || '').trim().slice(0, 60), 'tmp', ts).run();
  const newId = ins.meta.last_row_id;
  let ref = null;
  for (let i = 0; i < 5 && !ref; i++) {
    const c = 'SHP-' + randHex(2).toUpperCase();
    if (!(await env.DB.prepare('SELECT 1 AS x FROM go_partners WHERE ref=?').bind(c).first())) ref = c;
  }
  if (!ref) ref = 'SHP-' + randHex(2).toUpperCase();
  const pinHash = await hmac(env.DRIVER_PIN_SALT, `partner:${newId}:${pin}`);
  await env.DB.prepare('UPDATE go_partners SET ref=?, pin_hash=?, quota_dzd=? WHERE id=?').bind(ref, pinHash, quota, newId).run();
  await botSend(env, 'admin', `🏪 <b>محل شريك جديد</b>\n🏷 ${esc(name)} — ${esc(String(b.area || '').trim().slice(0, 60))}\n🔑 كود بوابة المحل (SHP): ${esc(ref)}\n💳 السقف الابتدائي: ${money(quota)}`);
  return json({ ok: true, id: newId, ref }, 201);
}

async function adminSaveCatalog(req, env) {
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id);
  const price = Math.floor(num(b.price_dzd));
  if (price < 50 || price > 200000) throw bad('السعر غير صالح');
  if (id > 0) {
    const active = b.active == null ? 1 : (b.active ? 1 : 0);
    await env.DB.prepare('UPDATE vip_catalog SET price_dzd=?, title=COALESCE(NULLIF(?,\'\'),title), active=? WHERE id=?')
      .bind(price, String(b.title || '').trim().slice(0, 80), active, id).run();
    return json({ ok: true, id });
  }
  const kind = b.kind;
  if (!['topup', 'internet', 'bundle'].includes(kind)) throw bad('نوع الخدمة غير صالح');
  const provider = String(b.provider || '').trim().slice(0, 40);
  const title = String(b.title || '').trim().slice(0, 80);
  if (!provider || !title) throw bad('اكتب المتعامل وعنوان الباقة');
  const months = b.months ? Math.floor(num(b.months)) : null;
  const ins = await env.DB.prepare(
    'INSERT INTO vip_catalog(kind, provider, title, months, price_dzd, active) VALUES(?,?,?,?,?,1)'
  ).bind(kind, provider, title, months, price).run();
  return json({ ok: true, id: ins.meta.last_row_id }, 201);
}

// =====================================================================
//  🤖 التوجيه الذكي: التقرير الليلي لفريق الإدارة + تذكيرات البلايستيشن
// =====================================================================
// 🌙 تقرير المداخيل الليلي لفريق الإدارة — بلا أي إشارة لحصة المدير العام (سرية تامة)
async function staffNightlyReport(env) {
  const t = now(), today = algiers(t).date;
  const day0 = (t + TZ_OFFSET) - ((t + TZ_OFFSET) % 86400) - TZ_OFFSET;
  const done = (await env.DB.prepare(
    `SELECT COUNT(*) AS n, COALESCE(SUM(COALESCE(fee_override, fee_base)),0) AS fees
       FROM orders WHERE status='delivered' AND updated_at >= ?`).bind(day0).first()) || { n: 0, fees: 0 };
  const svc = (await env.DB.prepare(
    `SELECT service, COUNT(*) AS n, COALESCE(SUM(COALESCE(fee_override, fee_base)),0) AS fees
       FROM orders WHERE status='delivered' AND updated_at >= ? GROUP BY service`).bind(day0).all()).results || [];
  const vip = (await env.DB.prepare(
    `SELECT COUNT(*) AS n, COALESCE(SUM(price_dzd),0) AS v FROM vip_orders WHERE status='done' AND done_at >= ?`).bind(day0).first()) || { n: 0, v: 0 };
  const present = (await env.DB.prepare(
    `SELECT DISTINCT d.name FROM driver_shifts s JOIN drivers d ON d.id=s.driver_id
       WHERE s.shift_date=? AND s.status='present' ORDER BY d.name`).bind(today).all()).results || [];
  const teamPool = Math.round(Number(done.fees) * 0.8);   // نصيب فريق الإدارة 80% من الأجور — حصة المدير لا تُذكر أبداً
  const share = present.length ? Math.floor(teamPool / present.length) : 0;
  const L = ['🌙 <b>التقرير الليلي — مداخيل فريق الإدارة</b>', `📅 ${today}`, '',
    `📦 الطلبيات المسلَّمة اليوم: ${done.n}`, `💵 أجور التوصيل: ${money(Number(done.fees))}`,
    ...svc.map(s => `　· ${SERVICES[s.service] || s.service}: ${s.n} طلبية — ${money(Number(s.fees))}`),
    vip.n ? `⭐ خدمات VIP المنجزة: ${vip.n} — ${money(Number(vip.v))}` : '', '',
    `👥 المسؤولون الحاضرون: ${present.length ? present.map(x => esc(x.name)).join('، ') : '—'}`,
    present.length ? `💰 <b>حصة كل مسؤول بالتساوي: ${money(share)}</b> (من مجمّع الفريق ${money(teamPool)})` : 'لا حضور مسجّل اليوم'];
  await botSend(env, 'staff', L.filter(Boolean).join('\n'));
}

// ⏰ تذكير استرجاع أجهزة البلايستيشن قبل 30 دقيقة من انتهاء الكراء + تنبيه الغياب
async function psReturnReminders(env) {
  const t = now();
  const rows = (await env.DB.prepare(
    `SELECT b.id, b.ref, b.customer_name, b.customer_phone, b.hours, b.created_at, c.label
       FROM ps_bookings b JOIN ps_consoles c ON c.id=b.console_id
      WHERE b.status='confirmed' AND b.created_at + b.hours * 3600 BETWEEN ? AND ?`).bind(t + 25 * 60, t + 30 * 60).all()).results || [];
  for (const b of rows) {
    await botSend(env, 'ps', `⏰ <b>تذكير استرجاع — ${esc(b.ref)}</b>\n🕹 ${esc(b.label)}\n👤 ${esc(b.customer_name)} — ${maskDz(b.customer_phone)}\n⌛ ينتهي الكراء خلال 30 دقيقة — يرجى التحضير للاسترجاع أو التمديد.`);
  }
  const overdue = (await env.DB.prepare(
    `SELECT b.id, b.ref, b.customer_name, b.customer_phone, c.label
       FROM ps_bookings b JOIN ps_consoles c ON c.id=b.console_id
      WHERE b.status='confirmed' AND b.created_at + b.hours * 3600 < ?`).bind(t).all()).results || [];
  for (const b of overdue) {
    await botSend(env, 'ps', `🚨 <b>تأخر استرجاع — ${esc(b.ref)}</b>\n🕹 ${esc(b.label)}\n👤 ${esc(b.customer_name)} — ${maskDz(b.customer_phone)}\n⌛ انتهى وقت الكراء والجهاز لم يُرجَع بعد — اتصل بالزبون فوراً.`);
  }
  return json({ ok: true, reminded: rows.length, overdue: overdue.length });
}

// 🚨 زر تبليغ تأخر إرجاع الجهاز — بطاقة كاملة للإدارة + بوت البلايستيشن مع GPS مباشر
async function adminPsLateAlert(req, env, id) {
  const b = await env.DB.prepare(
    `SELECT b.ref, b.customer_name, b.customer_phone, b.hours, b.created_at, c.label
       FROM ps_bookings b JOIN ps_consoles c ON c.id=b.console_id WHERE b.id=?`).bind(Number(id)).first();
  if (!b) throw bad('الحجز غير موجود', 404);
  const cust = await env.DB.prepare('SELECT name, last_lat, last_lng FROM customers WHERE phone=?').bind(b.customer_phone).first();
  const addr = cust && cust.last_lat != null ? `https://maps.google.com/?q=${cust.last_lat},${cust.last_lng}` : null;
  const L = ['🚨 <b>تبليغ تأخر إرجاع جهاز بلايستيشن</b>', `🎫 ${esc(b.ref)} — 🕹 ${esc(b.label)}`,
    '👤 الاسم واللقب: <b>' + esc(b.customer_name) + '</b>', `📞 الهاتف الكامل: ${intl(b.customer_phone)}`,
    `⏱ مدة الكراء: ${b.hours} سا — بدأت: ${hhmmTs(b.created_at)}`, addr ? `🏠 عنوان السكن / الموقع المباشر للتحرك الميداني:\n${addr}` : '🏠 لا يوجد عنوان GPS مسجّل للزبون'];
  await botSend(env, 'staff', L.join('\n'));
  await botSend(env, 'ps', L.join('\n'));
  return json({ ok: true, gps_url: addr });
}
const hhmmTs = t => new Date(t * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Algiers' });

// 📣 إشعار انخفاض سقف محل شريك (يُستدعى بعد كل تزويد إداري)
async function partnerLowQuotaCheck(env, partnerId, name, quota) {
  if (quota < 500) await botSend(env, 'partners', `⚠️ <b>سقف منخفض — ${esc(name)}</b>\nالسقف المتبقي: ${money(quota)} (أقل من 500 دج)\nيرجى التزويد قريباً.`);
}

async function adminVipData(env) {
  const [partners, catalog, orders, totalsRow] = await Promise.all([
    env.DB.prepare('SELECT id, name, area, quota_dzd, active, created_at FROM go_partners ORDER BY id DESC').all(),
    env.DB.prepare('SELECT * FROM vip_catalog ORDER BY kind, price_dzd').all(),
    env.DB.prepare(`
      SELECT v.*, c.provider, c.title FROM vip_orders v
      LEFT JOIN vip_catalog c ON c.id = v.catalog_id
      ORDER BY CASE v.status WHEN 'pending' THEN 0 ELSE 1 END, v.id DESC LIMIT 60
    `).all(),
    env.DB.prepare('SELECT COALESCE(SUM(balance_dzd),0) AS bal, COALESCE(SUM(held_dzd),0) AS held FROM customers').first()
  ]);
  return json({
    ok: true,
    partners: partners.results || [],
    catalog: catalog.results || [],
    orders: orders.results || [],
    box: totalsRow || { bal: 0, held: 0 }
  });
}

async function vipCustomerMe(req, env) {
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم الهاتف غير صالح');
  if (!(await limit(env, 'vip-pin:' + phone, 5, 600))) throw bad('محاولات كثيرة، انتظر 10 دقائق', 429);
  const c = await env.DB.prepare('SELECT name, balance_dzd, held_dzd, pin_hash FROM customers WHERE phone=?').bind(phone).first();
  if (!c || !c.pin_hash) throw bad('الحساب غير مفعّل — راجع محل Theniet Go', 403);
  const pin = String(b.pin || '').trim();
  if (!safeEq(c.pin_hash, await hmac(env.DRIVER_PIN_SALT, `cust:${phone}:${pin}`))) throw bad('كود الحساب غير صحيح', 401);
  const [ledger, orders] = await Promise.all([
    env.DB.prepare('SELECT amount_dzd, reason, order_code, created_at FROM customer_ledger WHERE phone=? ORDER BY id DESC LIMIT 10').bind(phone).all(),
    env.DB.prepare(`
      SELECT v.order_code, v.target, v.price_dzd, v.status, v.created_at, c.provider, c.title
      FROM vip_orders v LEFT JOIN vip_catalog c ON c.id = v.catalog_id
      WHERE v.customer_phone=? ORDER BY v.id DESC LIMIT 10
    `).bind(phone).all()
  ]);
  return json({
    ok: true,
    name: c.name,
    balance_dzd: c.balance_dzd,
    held_dzd: c.held_dzd,
    available_dzd: Math.max(0, c.balance_dzd - c.held_dzd),
    ledger: ledger.results || [],
    orders: orders.results || []
  });
}






// =====================================================================
//  🛡️ 1+2) أسبقية المدير العام (60 ثانية) + عمّال المناوبة الليلية (6 عمّال)
// =====================================================================

// 🛡️ المدير العام يأخذ الطلب بنفسه: يُغلق لصالحه نهائياً ولا ينتقل لأي عامل
async function adminTakeOrder(env, o, actor) {
  const t = now();
  const u = await env.DB.prepare(
    `UPDATE orders SET admin_taken=1, assigned_worker_id=NULL, forwarded_at=NULL, updated_at=?
      WHERE id=? AND admin_taken=0`).bind(t, o.id).run();
  if (!u.meta.changes) return getOrder(env, o.code);
  await ev(env, o.id, actor, 'admin_taken', 'المدير العام أخذ الطلب بنفسه');
  return getOrder(env, o.code);
}

// ⏳ تحويل الطلبات التي انتهت مدة أسبقية المدير عليها إلى العامل المناوب (مع إظهار رقم الزبون)
async function adminPrioritySweep(env) {
  const t = now();
  const rows = (await env.DB.prepare(
    `SELECT id, code FROM orders
      WHERE status='pending' AND admin_taken=0 AND assigned_worker_id IS NULL
        AND admin_priority_until IS NOT NULL AND admin_priority_until <= ?
      ORDER BY id LIMIT 30`).bind(t).all()).results || [];
  if (!rows.length) return 0;
  const duty = await workerOnDuty(env, t);
  if (!duty) return 0;                                  // لا عامل مناوب ⇒ يبقى الطلب بانتظار المدير
  const S = await getSettings(env);
  let n = 0;
  for (const r of rows) {
    const o = await getOrder(env, r.code);
    if (!o || o.status !== 'pending' || o.admin_taken || o.assigned_worker_id) continue;
    const u = await env.DB.prepare(
      `UPDATE orders SET assigned_worker_id=?, forwarded_at=?, updated_at=?
        WHERE id=? AND admin_taken=0 AND assigned_worker_id IS NULL AND status='pending'`)
      .bind(duty.id, t, t, o.id).run();
    if (!u.meta.changes) continue;
    await ev(env, o.id, 'system', 'forwarded_worker', `worker=${duty.name} (#${duty.id})`);
    n++;
    await botSend(env, 'staff',
      `👷 <b>تحويل تلقائي للعامل المناوب</b>\n📦 ${esc(o.code)} — ${SERVICES[o.service]}\n` +
      `👤 ${esc(o.customer_name)} — ${intl(o.customer_phone)}\n💰 ${money(totals(o, S).total)}\n` +
      `🧑💼 العامل المناوب: ${esc(duty.name)} — ${intl(duty.phone)}\n` +
      `⏱ انتهت دقيقة أسبقية المدير العام — الطلب الآن على العامل المناوب.`);
  }
  return n;
}

const workerPinHash = (env, pin) => hmac(env.DRIVER_PIN_SALT, 'worker:' + pin);

// 👷 العامل المناوب لليوم (مع دوران تلقائي بالتناوب على العمّال النشطين)
async function workerOnDuty(env, t) {
  const d = algiers(t).date;
  const row = await env.DB.prepare(
    `SELECT w.id, w.name, w.phone, s.source FROM worker_shifts s JOIN workers w ON w.id=s.worker_id
      WHERE s.shift_date=? AND w.is_active=1`).bind(d).first();
  if (row) return { id: row.id, name: row.name, phone: row.phone, date: d, source: row.source };
  const list = (await env.DB.prepare('SELECT id,name,phone FROM workers WHERE is_active=1 ORDER BY id').all()).results || [];
  if (!list.length) return null;
  const local = t + TZ_OFFSET, day0 = local - (local % 86400);
  const idx = ((day0 / 86400) % list.length + list.length) % list.length;
  const w = list[idx];
  try { await env.DB.prepare('INSERT OR IGNORE INTO worker_shifts(worker_id,shift_date,source,created_at) VALUES(?,?,?,?)').bind(w.id, d, 'auto', t).run(); } catch (e) { console.log('workerOnDuty', e.message); }
  return { id: w.id, name: w.name, phone: w.phone, date: d, source: 'auto' };
}

// 📅 جدول المناوبة للأيام القادمة (عامل واحد لكل ليلة)
async function workerRoster(env, days = 7) {
  const list = (await env.DB.prepare('SELECT id,name,phone FROM workers WHERE is_active=1 ORDER BY id').all()).results || [];
  if (!list.length) return [];
  const local = now() + TZ_OFFSET, day0 = local - (local % 86400);
  const from = new Date(day0 * 1000).toISOString().slice(0, 10);
  const rows = (await env.DB.prepare('SELECT shift_date,worker_id,source FROM worker_shifts WHERE shift_date>=?').bind(from).all()).results || [];
  const map = new Map(rows.map(r => [r.shift_date, r]));
  const out = [];
  for (let i = 0; i < days; i++) {
    const dt = new Date((day0 + i * 86400) * 1000).toISOString().slice(0, 10);
    const rec = map.get(dt);
    const w = rec ? list.find(x => x.id === rec.worker_id) : list[(((day0 / 86400) + i) % list.length + list.length) % list.length];
    out.push({ date: dt, worker_id: w ? w.id : null, name: w ? w.name : '—', phone: w ? w.phone : null, source: rec ? rec.source : 'auto' });
  }
  return out;
}

async function adminWorkers(env) {
  const t = now(), today = algiers(t).date;
  const rows = (await env.DB.prepare('SELECT id,name,phone,is_active,is_online,online_until,last_seen_at,created_at FROM workers ORDER BY id').all()).results || [];
  const onDuty = await workerOnDuty(env, t);
  return json({
    today, on_duty: onDuty, roster: await workerRoster(env, 7),
    workers: rows.map(w => ({
      id: w.id, name: w.name, phone: w.phone, is_active: w.is_active,
      is_online: isLive({ is_active: w.is_active, is_online: w.is_online, online_until: w.online_until }, t),
      last_seen_at: w.last_seen_at, created_at: w.created_at
    }))
  });
}

async function adminWorkerSave(req, env) {
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60);
  if (name.length < 2) throw bad('اكتب اسم العامل');
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم هاتف العامل غير صالح');
  const pin = String(b.pin || '').trim();
  if (!PIN_RE.test(pin)) throw bad('كود الدخول: من 6 إلى 32 حرفاً/رقماً (A-Z a-z 0-9)');
  const h = await workerPinHash(env, pin);
  if (await env.DB.prepare('SELECT 1 AS x FROM workers WHERE pin_hash=?').bind(h).first()) throw bad('هذا الكود مستعمل عند عامل آخر', 409);
  const cnt = ((await env.DB.prepare('SELECT COUNT(*) AS n FROM workers WHERE is_active=1').first()) || {}).n || 0;
  if (cnt >= 6) throw bad('الحد الأقصى 6 عمّال مناوبين — أوقف أحدهم قبل الإضافة', 409);
  const r = await env.DB.prepare('INSERT INTO workers(name,phone,pin_hash,is_active,created_at) VALUES(?,?,?,1,?)').bind(name, phone, h, now()).run();
  return json({ ok: true, id: r.meta.last_row_id }, 201);
}

async function adminWorkerPatch(req, env, id) {
  const b = await req.json().catch(() => ({}));
  const w = await env.DB.prepare('SELECT id FROM workers WHERE id=?').bind(id).first();
  if (!w) throw bad('العامل غير موجود', 404);
  const sets = [], vals = [];
  if (b.name !== undefined) { const n = String(b.name || '').trim().slice(0, 60); if (n.length < 2) throw bad('اسم غير صالح'); sets.push('name=?'); vals.push(n); }
  if (b.phone !== undefined) { const p = normPhone(b.phone); if (!p) throw bad('رقم الهاتف غير صالح'); sets.push('phone=?'); vals.push(p); }
  if (b.is_active !== undefined) { sets.push('is_active=?'); vals.push((b.is_active === true || b.is_active === 1 || b.is_active === '1') ? 1 : 0); }
  if (b.pin !== undefined) {
    const pin = String(b.pin || '').trim();
    if (!PIN_RE.test(pin)) throw bad('كود الدخول: من 6 إلى 32 حرفاً/رقماً (A-Z a-z 0-9)');
    const h = await workerPinHash(env, pin);
    if (await env.DB.prepare('SELECT 1 AS x FROM workers WHERE pin_hash=? AND id<>?').bind(h, id).first()) throw bad('هذا الكود مستعمل عند عامل آخر', 409);
    sets.push('pin_hash=?'); vals.push(h);
  }
  if (!sets.length) throw bad('لا يوجد ما يُعدَّل');
  await env.DB.prepare(`UPDATE workers SET ${sets.join(',')} WHERE id=?`).bind(...vals, id).run();
  return json({ ok: true });
}

async function adminWorkerDelete(env, id) {
  await env.DB.prepare('UPDATE workers SET is_active=0, is_online=0, online_until=NULL WHERE id=?').bind(id).run();
  return json({ ok: true });
}

// 🔁 تبديل يدوي للعامل المناوب في ليلة محدّدة (أو إرجاعها للدوران التلقائي)
async function adminWorkerOverride(req, env) {
  const b = await req.json().catch(() => ({}));
  const date = String(b.date || '').trim() || algiers(now()).date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw bad('تاريخ غير صالح');
  const workerId = Number(b.worker_id);
  if (workerId) {
    const w = await env.DB.prepare('SELECT id,name FROM workers WHERE id=? AND is_active=1').bind(workerId).first();
    if (!w) throw bad('العامل غير موجود أو موقوف', 404);
    await env.DB.prepare(
      `INSERT INTO worker_shifts(worker_id,shift_date,source,created_at) VALUES(?,?,'manual',?)
       ON CONFLICT(shift_date) DO UPDATE SET worker_id=excluded.worker_id, source='manual'`).bind(w.id, date, now()).run();
    return json({ ok: true, date, worker_id: w.id, name: w.name });
  }
  await env.DB.prepare('DELETE FROM worker_shifts WHERE shift_date=?').bind(date).run();
  return json({ ok: true, date, cleared: true });
}

// 👷 العامل يدخل بكوده: حضور/خروج + حالته الليلية
async function workerByPin(req, env, pinIn) {
  const ip = ipOf(req), key = 'wpin:' + ip, t = now();
  const lk = await env.DB.prepare('SELECT n,reset_at FROM rate_limits WHERE k=?').bind(key).first();
  if (lk && lk.reset_at >= t && lk.n >= PIN_MAX_FAILS) throw bad('محاولات خاطئة كثيرة، حاول لاحقاً', 429);
  const pin = String(pinIn ?? '').trim();
  let w = null;
  if (PIN_RE.test(pin)) w = await env.DB.prepare('SELECT * FROM workers WHERE pin_hash=?').bind(await workerPinHash(env, pin)).first();
  if (!w || w.is_active !== 1) { await limit(env, key, PIN_MAX_FAILS, PIN_WINDOW); throw bad('الكود غير صحيح', 403); }
  return w;
}

async function workerShift(req, env) {
  const b = await req.json().catch(() => ({}));
  const action = b.action;
  if (!['status', 'start', 'leave'].includes(action)) throw bad('إجراء غير معروف');
  const w = await workerByPin(req, env, b.pin);
  const t = now();
  if (action === 'start') await env.DB.prepare('UPDATE workers SET is_online=1, online_until=?, last_seen_at=? WHERE id=?').bind(t + ONLINE_TTL, t, w.id).run();
  else if (action === 'leave') await env.DB.prepare('UPDATE workers SET is_online=0, online_until=NULL, last_seen_at=? WHERE id=?').bind(t, w.id).run();
  else await env.DB.prepare('UPDATE workers SET last_seen_at=? WHERE id=?').bind(t, w.id).run();
  const fresh = await env.DB.prepare('SELECT * FROM workers WHERE id=?').bind(w.id).first();
  const duty = await workerOnDuty(env, t);
  return json({ ok: true, name: fresh.name, phone: fresh.phone, is_online: isLive(fresh, t),
    is_on_duty: duty ? duty.id === w.id : false, on_duty: duty });
}

// 🌙 الواجهة الليلية للعامل المناوب: طلباته مع رقم الزبون الكامل
async function workerDashboard(req, env) {
  try { await adminPrioritySweep(env); } catch (e) { console.log('sweep', e.message); }
  const b = await req.json().catch(() => ({}));
  const w = await workerByPin(req, env, b.pin);
  const t = now();
  await env.DB.prepare('UPDATE workers SET last_seen_at=? WHERE id=?').bind(t, w.id).run().catch(() => {});
  const duty = await workerOnDuty(env, t);
  const S = await getSettings(env);
  const rows = (await env.DB.prepare(
    `SELECT o.*, (SELECT name FROM neighborhoods WHERE id=o.drop_hood_id) AS hood_name
       FROM orders o WHERE o.assigned_worker_id=? AND o.status IN ('pending','accepted','on_the_way')
      ORDER BY o.id DESC LIMIT 40`).bind(w.id).all()).results || [];
  // 🛵 السائقون المتصلون الآن (is_online=1) ليختار العامل المناوب سائقاً ويحوّل له الطلبية
  const onlineDrivers = (await env.DB.prepare(
    'SELECT id,name,phone,active_service FROM drivers WHERE is_active=1 AND is_online=1 AND online_until > ? ORDER BY name').bind(t).all()).results || [];
  return json({
    ok: true, name: w.name, phone: w.phone,
    is_on_duty: duty ? duty.id === w.id : false, on_duty: duty,
    online_drivers: onlineDrivers.map(d => ({ id: d.id, name: d.name, phone: d.phone, service: SERVICES[d.active_service] || d.active_service || '' })),
    orders: rows.map(o => ({
      code: o.code, service: o.service, service_ar: SERVICES[o.service], status: o.status,
      customer_name: o.customer_name, customer_phone: o.customer_phone,  // ✅ رقم الزبون الكامل للعامل المناوب
      pickup: o.pickup_lat != null ? { lat: o.pickup_lat, lng: o.pickup_lng, label: o.pickup_label } : null,
      drop: o.drop_lat != null ? { lat: o.drop_lat, lng: o.drop_lng, label: o.drop_label } : null,
      drop_text: o.drop_label || null, shop_name: o.shop_name || null, item_type: o.item_type || null,
      customer_loc: (o.customer_lat != null && o.customer_lng != null) ? { lat: o.customer_lat, lng: o.customer_lng, at: o.customer_loc_at || null } : null,
      note: o.note, total: totals(o, S).total, forwarded_at: o.forwarded_at, created_at: o.created_at
    }))
  });
}

// 🛵 العامل المناوب يحوّل الطلبية المحوَّلة إليه لسائق متصل (Online) — بعد انتهاء دقيقة أسبقية المدير
async function workerAssign(req, env) {
  const b = await req.json().catch(() => ({}));
  const w = await workerByPin(req, env, b.pin);
  const driverId = Number(b.driver_id);
  if (!Number.isInteger(driverId)) throw bad('اختر السائق');
  const o = await getOrder(env, b.code);
  if (!o) throw bad('الطلب غير موجود', 404);
  if (o.assigned_worker_id !== w.id) throw bad('هذه الطلبية ليست محوَّلة إليك', 403);
  if (['delivered', 'cancelled'].includes(o.status)) throw bad('الطلب منتهٍ، لا يمكن إسناده');
  const t = now();
  const drv = await env.DB.prepare(
    'SELECT id,name,phone FROM drivers WHERE id=? AND is_active=1 AND is_online=1 AND online_until > ?').bind(driverId, t).first();
  if (!drv) throw bad('هذا السائق غير متصل الآن — حدّث القائمة', 409);
  const u = await env.DB.prepare(
    `UPDATE orders SET assigned_driver_id=?, assigned_at=?, status='on_the_way', updated_at=?
      WHERE id=? AND status NOT IN ('delivered','cancelled')`).bind(drv.id, t, t, o.id).run();
  if (!u.meta.changes) throw bad('تعذر الإسناد — حالة الطلب تغيّرت', 409);
  await ev(env, o.id, 'worker', 'assigned', `driver=${drv.name} (#${drv.id}) by worker=${w.name}`);
  // 🔔 جرس السائق: طلبية/رحلة جديدة أُسندت إليه من العامل المناوب
  try { await driverNotify(env, drv.id, 'order', '🛵 طلبية/رحلة جديدة أُسندت إليك', `الطلبية ${o.code} — توجّه نحو الزبون الآن.`, o.code); } catch { }
  const S = await getSettings(env), base = siteBase(env, S, req);
  const fresh = await getOrder(env, o.code);
  await refreshTg(env, fresh, S, base);
  // 🔔 إشعار الزبون بانطلاق السائق نحوه (مع رابط التتبّع المباشر)
  try { if (fresh.customer_phone) await pushCustomer(env, fresh.customer_phone, 'track', '🚖 السائق/الطاكسي في الطريق إليك',
    `طلبك ${fresh.code} أُسند للسائق وانطلق نحوك — اضغط هنا للتتبّع المباشر على الخريطة (GPS).`, orderTrackLink(fresh), fresh.code); } catch { }
  if (await tgConfigured(env)) {
    await tg(env, 'sendMessage', {
      chat_id: env.TELEGRAM_CHAT_ID, parse_mode: 'HTML', disable_web_page_preview: true,
      text: `📤 <b>العامل المناوب ${esc(w.name)} أسند الطلب ${esc(fresh.code)} للسائق ${esc(drv.name)}</b>\n🛵 الحالة: في الطريق مع السائق\n🔗 ${trackUrl(base, fresh)}`
    }).catch(() => {});
  }
  return json({ ok: true, driver: { id: drv.id, name: drv.name, phone: drv.phone } });
}

// 📞 العامل المناوب للّيلة (يُعرض في الواجهة الليلية للزبائن)
async function onDutyPublic(env) {
  const t = now();
  const duty = await workerOnDuty(env, t);
  return json({ is_night: isNightWindow(t), on_duty: duty ? { name: duty.name, phone: duty.phone } : null });
}

// =====================================================================
//  💰 3) مندوب «رصيد Go» والتحصيل الأسبوعي من المحلات
// =====================================================================
const AGENT_CODE = /^AGT-[0-9A-F]{4}$/;

function weekLabel(t) {
  const local = t + TZ_OFFSET, day0 = local - (local % 86400);
  const dow = (new Date(day0 * 1000).getUTCDay() + 6) % 7;      // 0 = الاثنين
  const monday = day0 - dow * 86400;
  return 'أسبوع ' + new Date(monday * 1000).toISOString().slice(0, 10);
}

async function agentByCode(env, codeIn) {
  const code = String(codeIn || '').trim().toUpperCase();
  if (!AGENT_CODE.test(code)) throw bad('كود الدخول بالشكل AGT-XXXX');
  const a = await env.DB.prepare('SELECT id,code,name,phone,is_active FROM go_agents WHERE code=?').bind(code).first();
  if (!a || !a.is_active) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  return a;
}

async function agentLogin(req, env) {
  if (!(await limit(env, 'agl:' + ipOf(req), 20, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const a = await agentByCode(env, b.code);
  return json({ ok: true, agent: { id: a.id, code: a.code, name: a.name, phone: a.phone } });
}

async function agentShops(req, env) {
  const b = await req.json().catch(() => ({}));
  const a = await agentByCode(env, b.code);
  const week = weekLabel(now());
  const shops = (await env.DB.prepare(
    'SELECT id,ref,name,area,street,weekly_due_dzd,last_collected_at,is_vip FROM go_partners WHERE active=1 ORDER BY name').all()).results || [];
  const paid = (await env.DB.prepare(
    'SELECT shop_id, COALESCE(SUM(amount_dzd),0) AS paid FROM weekly_collections WHERE week_label=? GROUP BY shop_id').bind(week).all()).results || [];
  const paidMap = new Map(paid.map(r => [r.shop_id, r.paid]));
  return json({
    ok: true, agent: { name: a.name }, week_label: week,
    shops: shops.map(s => ({
      id: s.id, ref: s.ref, name: s.name, area: s.area, street: s.street, is_vip: s.is_vip ? 1 : 0,
      due_dzd: s.weekly_due_dzd || 0, paid_dzd: paidMap.get(s.id) || 0,
      collected_this_week: !!paidMap.get(s.id), last_collected_at: s.last_collected_at
    }))
  });
}

// شحن رصيد محفظة Go (زبون أو محل) — يُسجَّل باسم المندوب
async function agentTopup(req, env) {
  if (!(await limit(env, 'agt:' + ipOf(req), 40, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const a = await agentByCode(env, b.code);
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم الزبون غير صالح');
  const amount = Math.floor(num(b.amount_dzd));
  if (amount < 100 || amount > 5000) throw bad('المبلغ بين 100 و 5000 دج');
  const ts = now(), name = String(b.name || 'زبون').trim().slice(0, 60);
  const card = String(b.target || '').trim().toUpperCase().slice(0, 40) || null;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO customers(phone,name,orders_count,balance_dzd,created_at,updated_at) VALUES(?,?,0,?,?,?)
       ON CONFLICT(phone) DO UPDATE SET balance_dzd = balance_dzd + excluded.balance_dzd, updated_at = excluded.updated_at`)
      .bind(phone, name, amount, ts, ts),
    env.DB.prepare('INSERT INTO customer_ledger(phone,amount_dzd,reason,agent_id,created_at) VALUES(?,?,?,?,?)')
      .bind(phone, amount, `رصيد Go — المندوب ${a.name}`, a.id, ts),
    env.DB.prepare('INSERT INTO go_agent_log(agent_id,kind,target,phone,amount_dzd,note,created_at) VALUES(?,?,?,?,?,?,?)')
      .bind(a.id, 'topup', card, phone, amount, String(b.note || '').trim().slice(0, 200) || null, ts)
  ]);
  await botSend(env, 'admin',
    `💰 <b>شحن رصيد Go — المندوب</b>\n🧑💼 ${esc(a.name)}${a.phone ? ' — ' + intl(a.phone) : ''}\n` +
    `👤 ${esc(name)} — ${intl(phone)}${card ? '\n🎫 البطاقة: ' + esc(card) : ''}\n💵 المبلغ: ${money(amount)}`);
  await goMoneyReport(env, `💰 <b>حركة رصيد Go — شحن عبر المندوب</b>`,
    [`🧑‍💼 المندوب: ${esc(a.name)}${a.phone ? ' — ' + intl(a.phone) : ''}`,
     `👤 ${esc(name)} — ${intl(phone)}`,
     `💵 قيمة العملية: <b>${money(amount)}</b> (شحن رصيد)`,
     card ? `🎫 البطاقة: ${esc(card)}` : ''], { phone });
  return json({ ok: true, phone, added_dzd: amount });
}

// 💰 تأكيد استلام المبلغ الأسبوعي من المحل + تقرير فوري للمدير العام
async function agentCollect(req, env) {
  if (!(await limit(env, 'agc:' + ipOf(req), 60, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const a = await agentByCode(env, b.code);
  const shopId = Number(b.shop_id);
  if (!Number.isInteger(shopId)) throw bad('اختر المحل');
  const s = await env.DB.prepare('SELECT id,ref,name,weekly_due_dzd FROM go_partners WHERE id=? AND active=1').bind(shopId).first();
  if (!s) throw bad('المحل غير موجود', 404);
  const ts = now(), week = weekLabel(ts);
  const amount = (b.amount_dzd != null && b.amount_dzd !== '') ? Math.max(0, Math.floor(num(b.amount_dzd))) : (s.weekly_due_dzd || 0);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO weekly_collections(shop_id,amount_dzd,week_label,agent_id,collected_at,created_at) VALUES(?,?,?,?,?,?)')
      .bind(s.id, amount, week, a.id, ts, ts),
    env.DB.prepare('UPDATE go_partners SET last_collected_at=? WHERE id=?').bind(ts, s.id),
    env.DB.prepare('INSERT INTO go_agent_log(agent_id,kind,target,shop_id,amount_dzd,note,created_at) VALUES(?,?,?,?,?,?,?)')
      .bind(a.id, 'collect', s.ref, s.id, amount, week, ts)
  ]);
  await botSend(env, 'admin',
    `💰 <b>تحصيل أسبوعي مؤكَّد</b>\n🏪 ${esc(s.name)} (${esc(s.ref)})\n` +
    `🧑💼 المندوب: ${esc(a.name)}${a.phone ? ' — ' + intl(a.phone) : ''}\n💵 المبلغ المستلم: ${money(amount)}\n📅 ${week}`);
  await goMoneyReport(env, `💰 <b>حركة Go — تحصيل أسبوعي من محل</b>`,
    [`🏪 المحل: ${esc(s.name)} (${esc(s.ref)})`,
     `🧑‍💼 المندوب: ${esc(a.name)}${a.phone ? ' — ' + intl(a.phone) : ''}`,
     `💵 قيمة العملية: <b>${money(amount)}</b> (تحصيل أسبوعي)`,
     `📅 ${week}`], { shopId: s.id });
  return json({ ok: true, shop_id: s.id, amount_dzd: amount, week_label: week });
}

async function adminAgents(env) {
  const agents = (await env.DB.prepare('SELECT id,code,name,phone,is_active,created_at FROM go_agents ORDER BY id').all()).results || [];
  const log = (await env.DB.prepare(
    `SELECT l.*, a.name AS agent_name FROM go_agent_log l LEFT JOIN go_agents a ON a.id=l.agent_id ORDER BY l.id DESC LIMIT 60`).all()).results || [];
  return json({ agents, log });
}

async function adminAgentSave(req, env) {
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60);
  if (name.length < 2) throw bad('اكتب اسم المندوب');
  const phone = b.phone ? normPhone(b.phone) : null;
  let code = String(b.code || '').trim().toUpperCase();
  if (code && !AGENT_CODE.test(code)) throw bad('الكود بالشكل AGT-XXXX');
  if (!code) {
    for (let i = 0; i < 5 && !code; i++) {
      const c = 'AGT-' + randHex(2).toUpperCase();
      if (!(await env.DB.prepare('SELECT 1 AS x FROM go_agents WHERE code=?').bind(c).first())) code = c;
    }
  }
  if (!code) code = 'AGT-' + randHex(2).toUpperCase();
  const r = await env.DB.prepare('INSERT INTO go_agents(code,name,phone,is_active,created_at) VALUES(?,?,?,1,?)').bind(code, name, phone, now()).run();
  await botSend(env, 'admin', `🧑💼 <b>مندوب رصيد Go جديد</b>\n👤 ${esc(name)}${phone ? ' — ' + intl(phone) : ''}\n🔑 كود الدخول: ${esc(code)}`);
  return json({ ok: true, id: r.meta.last_row_id, code }, 201);
}

async function adminAgentPatch(req, env, id) {
  const b = await req.json().catch(() => ({}));
  const a = await env.DB.prepare('SELECT id FROM go_agents WHERE id=?').bind(id).first();
  if (!a) throw bad('المندوب غير موجود', 404);
  const sets = [], vals = [];
  if (b.name !== undefined) { const n = String(b.name || '').trim().slice(0, 60); if (n.length < 2) throw bad('اسم غير صالح'); sets.push('name=?'); vals.push(n); }
  if (b.phone !== undefined) { sets.push('phone=?'); vals.push(b.phone ? normPhone(b.phone) : null); }
  if (b.is_active !== undefined) { sets.push('is_active=?'); vals.push((b.is_active === true || b.is_active === 1 || b.is_active === '1') ? 1 : 0); }
  if (!sets.length) throw bad('لا يوجد ما يُعدَّل');
  await env.DB.prepare(`UPDATE go_agents SET ${sets.join(',')} WHERE id=?`).bind(...vals, id).run();
  return json({ ok: true });
}

async function adminCollections(env) {
  const week = weekLabel(now());
  const shops = (await env.DB.prepare(
    'SELECT id,ref,name,area,street,weekly_due_dzd,last_collected_at,is_vip FROM go_partners WHERE active=1 ORDER BY name').all()).results || [];
  const paid = (await env.DB.prepare(
    'SELECT shop_id, COALESCE(SUM(amount_dzd),0) AS paid, MAX(collected_at) AS at FROM weekly_collections WHERE week_label=? GROUP BY shop_id').bind(week).all()).results || [];
  const paidMap = new Map(paid.map(r => [r.shop_id, r]));
  const history = (await env.DB.prepare(
    `SELECT c.*, s.name AS shop_name, s.ref AS shop_ref, a.name AS agent_name
       FROM weekly_collections c LEFT JOIN go_partners s ON s.id=c.shop_id LEFT JOIN go_agents a ON a.id=c.agent_id
      ORDER BY c.id DESC LIMIT 60`).all()).results || [];
  return json({
    week_label: week, history,
    shops: shops.map(s => ({
      id: s.id, ref: s.ref, name: s.name, area: s.area, street: s.street, is_vip: s.is_vip ? 1 : 0,
      due_dzd: s.weekly_due_dzd || 0, paid_dzd: (paidMap.get(s.id) || {}).paid || 0,
      collected_at: (paidMap.get(s.id) || {}).at || null, last_collected_at: s.last_collected_at
    }))
  });
}

// =====================================================================
//  🏪 4) موقع المحل (GPS) + اسم الشارع + قائمة المحلات العامة للزبون
// =====================================================================
async function shopLocationSave(req, env) {
  if (!(await limit(env, 'shpl:' + ipOf(req), 20, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!SHOP_CODE.test(code)) throw bad('كود المحل غير صالح');
  const s = await env.DB.prepare('SELECT id,ref,name FROM go_partners WHERE ref=? AND active=1').bind(code).first();
  if (!s) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  const street = String(b.street || '').trim().slice(0, 160);
  if (street.length < 3) throw bad('اكتب اسم الشارع والحي في ثنية الحد');
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) throw bad('لم يُلتقط موقع المحل — اضغط زرّ 📍 من داخل المحل');
  await env.DB.prepare('UPDATE go_partners SET street=?, shop_lat=?, shop_lng=? WHERE id=?').bind(street, lat, lng, s.id).run();
  await botSend(env, 'admin',
    `📍 <b>تثبيت موقع محل شريك</b>\n🏪 ${esc(s.name)} (${esc(s.ref)})\n🛣 ${esc(street)}\n🗺 https://maps.google.com/?q=${lat},${lng}`);
  return json({ ok: true, street, shop_lat: lat, shop_lng: lng });
}

// قائمة المحلات العامة للواجهة الرئيسية (اسم + شارع + إحداثيات + VIP)
async function shopsPublic(env) {
  const rows = (await env.DB.prepare(
    'SELECT id,ref,name,area,street,shop_lat,shop_lng,is_vip,discount_pct FROM go_partners WHERE active=1 ORDER BY is_vip DESC, name').all()).results || [];
  return json({
    shops: rows.map(s => ({
      id: s.id, ref: s.ref, name: s.name, area: s.area, street: s.street,
      lat: s.shop_lat, lng: s.shop_lng, is_vip: s.is_vip ? 1 : 0, discount_pct: s.discount_pct || 0
    }))
  });
}

// =====================================================================
//  📱 5) الفحص والفتح الآلي عبر رقم الهاتف ومحفظة «رصيد Go»
// =====================================================================
async function customerAccess(env, phone, S, create) {
  const t = now();
  const trialDays = Math.max(1, Math.floor(num(S.trial_days, 7)) || 7);
  const fee = Math.max(0, Math.floor(num(S.publish_fee, 100)));
  const vipPrice = Math.max(0, Math.floor(num(S.vip_month_price, 1500)));
  const SEL = 'SELECT phone,name,balance_dzd,held_dzd,pin_hash,trial_started_at,vip_until FROM customers WHERE phone=?';
  let c = await env.DB.prepare(SEL).bind(phone).first();
  if (!c) {
    if (!create) return { phone, has_account: false, is_active: false, balance_dzd: 0, available_dzd: 0, publish_fee: fee, vip_month_price: vipPrice };
    await env.DB.prepare('INSERT INTO customers(phone,name,orders_count,created_at,updated_at) VALUES(?,?,0,?,?) ON CONFLICT(phone) DO NOTHING')
      .bind(phone, 'زبون', t, t).run();
    c = await env.DB.prepare(SEL).bind(phone).first();
  }
  if (create && c.trial_started_at == null) {
    await env.DB.prepare('UPDATE customers SET trial_started_at=?, updated_at=? WHERE phone=?').bind(t, t, phone).run();
    c.trial_started_at = t;
  }
  const trialEnd = c.trial_started_at != null ? c.trial_started_at + trialDays * 86400 : null;
  const trialActive = trialEnd != null && trialEnd > t;
  const vipActive = c.vip_until != null && c.vip_until > t;
  const left = sec => Math.max(1, Math.ceil((sec - t) / 86400));
  return {
    phone, name: c.name || null, has_account: !!c.pin_hash,
    trial_active: trialActive, trial_days_left: trialActive ? left(trialEnd) : 0,
    vip_active: vipActive, vip_days_left: vipActive ? left(c.vip_until) : 0,
    is_active: trialActive || vipActive,
    free_left_days: trialActive ? left(trialEnd) : (vipActive ? left(c.vip_until) : 0),
    balance_dzd: c.balance_dzd || 0,
    available_dzd: Math.max(0, (c.balance_dzd || 0) - (c.held_dzd || 0)),
    publish_fee: fee, vip_month_price: vipPrice
  };
}

async function phoneStatus(req, env) {
  if (!(await limit(env, 'phs:' + ipOf(req), 40, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم الهاتف غير صالح');
  const S = await getSettings(env);
  return json({ ok: true, ...(await customerAccess(env, phone, S, true)) });
}

// بوّابة النشر: وضع مجاني للقسم ⇒ مجاني بلا خصم · تجربة/اشتراك نشط ⇒ مجاني · وإلا خصم publish_fee من رصيد Go
async function publishGate(env, phone, section) {
  const S = await getSettings(env);
  if (freeFor(S, section || 'all')) return { allowed: true, mode: 'free', free: true, charged_dzd: 0 };
  const a = await customerAccess(env, phone, S, true);
  if (a.is_active) return { allowed: true, mode: a.vip_active ? 'vip' : 'trial', days_left: a.free_left_days };
  const fee = a.publish_fee || 100, t = now();
  const dec = await env.DB.prepare(
    'UPDATE customers SET balance_dzd = balance_dzd - ?, updated_at=? WHERE phone=? AND (balance_dzd - held_dzd) >= ?')
    .bind(fee, t, phone, fee).run();
  if (!dec.meta.changes) {
    throw bad(`انتهى أسبوعك التجريبي المجاني — رصيدك في محفظة «رصيد Go» غير كافٍ لخصم ${money(fee)}. اشحن رصيدك أو فعّل اشتراكاً شهرياً.`, 402);
  }
  await env.DB.prepare('INSERT INTO customer_ledger(phone,amount_dzd,reason,created_at) VALUES(?,?,?,?)')
    .bind(phone, -fee, 'نشر منشور في الرواق', t).run();
  await goMoneyReport(env, `🛍️ <b>حركة رصيد Go — خصم رسوم نشر منشور</b>`,
    [`👤 ${intl(phone)}`,
     `💵 قيمة العملية: <b>${money(fee)}</b> (خصم رسوم النشر من الرواق)`], { phone });
  return { allowed: true, mode: 'paid', charged_dzd: fee };
}

// =====================================================================
//  📸 6) مُصوّر المنصة المحترف (CAM-XXXX) + طلبات التصوير + صور المحلات
// =====================================================================
const CAM_CODE = /^CAM-[0-9A-F]{4}$/;
const PHM_CODE = /^PHM-[0-9A-F]{4}$/;
const BUS_CODE = /^BUS-[0-9A-F]{4}$/;
const VEHICLE_AR = { bus: '🚌 حافلة', taxi: '🚕 سيارة أجرة جماعية' };
const REQ_STATUS_AR = { new: '🆕 جديدة', done: '✅ منجزة', cancelled: '🚫 ملغاة' };

// توليد كود فريد بالشكل PREFIX-XXXX داخل جدول
async function genCode(env, table, prefix) {
  for (let i = 0; i < 8; i++) {
    const c = prefix + '-' + randHex(2).toUpperCase();
    if (!(await env.DB.prepare(`SELECT 1 AS x FROM ${table} WHERE code=?`).bind(c).first())) return c;
  }
  return prefix + '-' + randHex(2).toUpperCase();
}

// المصوّر المعتمد الظاهر للتجار (الاسم + الهاتف فقط — بلا كود)
async function cameramanPublic(env) {
  const c = await env.DB.prepare('SELECT name,phone FROM cameraman WHERE active=1 ORDER BY id LIMIT 1').first();
  return json({ cameraman: c ? { name: c.name, phone: c.phone } : null });
}

// تاجر/معلن يطلب مصوّراً — يُرسل الموقع واسم الشارع ورقمه للمصوّر والإدارة
async function photoRequestCreate(req, env) {
  if (!(await limit(env, 'pcr:' + ipOf(req), 8, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b } = await parseBody(req);
  const name = String(b.merchant_name || b.name || '').trim().slice(0, 60) || null;
  const phone = normPhone(b.merchant_phone || b.phone);
  if (!phone) throw bad('رقم هاتفك غير صالح');
  const street = String(b.street || '').trim().slice(0, 160) || null;
  const note = String(b.note || '').trim().slice(0, 300) || null;
  const source = ['market', 'estate', 'partner'].includes(b.source) ? b.source : 'partner';
  const lat = Number(b.lat), lng = Number(b.lng);
  const okLat = Number.isFinite(lat) && Math.abs(lat) <= 90 ? lat : null;
  const okLng = Number.isFinite(lng) && Math.abs(lng) <= 180 ? lng : null;
  const cam = await env.DB.prepare('SELECT id,name,phone FROM cameraman WHERE active=1 ORDER BY id LIMIT 1').first();
  const r = await env.DB.prepare(
    'INSERT INTO photo_requests(merchant_name,merchant_phone,street,lat,lng,note,source,status,cameraman_id,created_at) VALUES(?,?,?,?,?,?,?,\'new\',?,?)')
    .bind(name, phone, street, okLat, okLng, note, source, cam ? cam.id : null, now()).run();
  const gps = okLat != null && okLng != null ? `\n🗺 https://maps.google.com/?q=${okLat},${okLng}` : '';
  const txt = `📸 <b>طلب تصوير فوري جديد</b>\n👤 ${name ? esc(name) + ' — ' : ''}${intl(phone)}\n🛣 ${street ? esc(street) : 'بلا شارع'}${gps}${note ? '\n💬 ' + esc(note) : ''}`;
  await botSend(env, 'admin', txt + (cam ? `\n👨‍💼 المصوّر المعتمد: ${esc(cam.name)} — ${intl(cam.phone)}` : '\n⚠️ لا يوجد مصوّر معتمد — أضِفه من تبويب المصوّر في لوحة الإدارة'));
  return json({ ok: true, id: r.meta.last_row_id, cameraman: cam ? { name: cam.name, phone: cam.phone } : null }, 201);
}

// تقديم صور المحلات المرفوعة من المصوّر (عامة)
async function photoShop(req, env, url) {
  if (!(await limit(env, 'psh:' + ipOf(req), 300, 300))) throw bad('محاولات كثيرة', 429);
  const fid = String(url.searchParams.get('fid') || '');
  if (!fid || fid.length > 400) throw bad('لا توجد صورة', 404);
  const own = await env.DB.prepare('SELECT 1 AS x FROM shop_photos WHERE images LIKE ? LIMIT 1').bind('%' + fid + '%').first();
  if (!own) throw bad('لا توجد صورة', 404);
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذر جلب الصورة', 502);
  return new Response(r.body, { headers: { 'content-type': /\.png$/i.test(f.file_path) ? 'image/png' : 'image/jpeg', 'cache-control': 'public, max-age=3600', ...CORS } });
}

// =====================================================================
//  💊 7) الصيدلية المناوبة الليلة (PHM-XXXX)
// =====================================================================
const PHM_SEL = 'SELECT id,code,name,phone,street,lat,lng,location_set,on_duty,duty_end,active FROM pharmacies WHERE code=? AND active=1';

// الصيدلية المناوبة حالياً (تنتهي مناوبتها تلقائياً بانقضاء الوقت)
async function pharmacyOnDuty(env) {
  const t = now();
  const p = await env.DB.prepare(
    'SELECT name,street,lat,lng,phone,duty_end FROM pharmacies WHERE active=1 AND on_duty=1 AND duty_end>? ORDER BY duty_end ASC LIMIT 1').bind(t).first();
  return json({ pharmacy: p ? { name: p.name, street: p.street, lat: p.lat, lng: p.lng, phone: p.phone, duty_end: p.duty_end } : null, now: t });
}

// دخول الصيدلي بكود PHM-XXXX
async function pharmacyPartner(req, env) {
  if (!(await limit(env, 'php:' + ipOf(req), 20, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!PHM_CODE.test(code)) throw bad('اكتب كود الصيدلية بالشكل PHM-XXXX');
  const p = await env.DB.prepare(PHM_SEL).bind(code).first();
  if (!p) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  const live = p.on_duty && p.duty_end && p.duty_end > now();
  return json({
    pharmacy: {
      code: p.code, name: p.name, phone: p.phone, street: p.street, lat: p.lat, lng: p.lng,
      location_set: !!p.location_set, on_duty: live ? 1 : 0, duty_end: live ? p.duty_end : null
    }
  });
}

// تثبيت موقع الصيدلية واسم الشارع (مرة واحدة فقط)
async function pharmacyLocationSave(req, env) {
  if (!(await limit(env, 'phl:' + ipOf(req), 20, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!PHM_CODE.test(code)) throw bad('كود الصيدلية غير صالح');
  const p = await env.DB.prepare(PHM_SEL).bind(code).first();
  if (!p) throw bad('كود غير صالح — تواصل مع الإدارة', 404);
  if (p.location_set) throw bad('تم تثبيت موقع الصيدلية مسبقاً — تواصل مع الإدارة لتغييره', 409);
  const street = String(b.street || '').trim().slice(0, 160);
  if (street.length < 3) throw bad('اكتب اسم الشارع والحي في ثنية الحد');
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) throw bad('لم يُلتقط موقع الصيدلية — اضغط زرّ 📍 من داخل الصيدلية');
  await env.DB.prepare('UPDATE pharmacies SET street=?,lat=?,lng=?,location_set=1 WHERE id=?').bind(street, lat, lng, p.id).run();
  await botSend(env, 'admin', `📍 <b>تثبيت موقع صيدلية</b>\n💊 ${esc(p.name)} (${esc(p.code)})\n🛣 ${esc(street)}\n🗺 https://maps.google.com/?q=${lat},${lng}`);
  return json({ ok: true, street, lat, lng, location_set: true });
}

// تفعيل/إيقاف المناوبة الآن مع تحديد وقت الانتهاء
async function pharmacyShift(req, env) {
  if (!(await limit(env, 'phs2:' + ipOf(req), 30, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!PHM_CODE.test(code)) throw bad('كود الصيدلية غير صالح');
  const p = await env.DB.prepare(PHM_SEL).bind(code).first();
  if (!p) throw bad('كود غير صالح — تواصل مع الإدارة', 404);
  const on = b.on_duty === true || b.on_duty === 1 || b.on_duty === '1';
  if (!on) {
    await env.DB.prepare('UPDATE pharmacies SET on_duty=0 WHERE id=?').bind(p.id).run();
    return json({ ok: true, on_duty: 0 });
  }
  if (!p.location_set) throw bad('ثبّت موقع الصيدلية واسم الشارع أولاً', 409);
  let end = Number(b.end_at);
  if (!Number.isFinite(end) || end <= now()) {
    const hours = Math.max(1, Math.min(72, Math.floor(num(b.hours, 12))));
    end = now() + hours * 3600;
  }
  await env.DB.prepare('UPDATE pharmacies SET on_duty=1, duty_end=? WHERE id=?').bind(Math.floor(end), p.id).run();
  await botSend(env, 'admin', `💊 <b>تفعيل مناوبة صيدلية</b>\n${esc(p.name)} (${esc(p.code)})\n⏳ تنتهي: ${new Date(end * 1000).toISOString()}`);
  return json({ ok: true, on_duty: 1, duty_end: Math.floor(end) });
}

// =====================================================================
//  🚌 8) مواقيت انطلاق الحافلات وسيارات الأجرة بين الولايات (BUS-XXXX)
// =====================================================================
// اللوحة الحيّة: الرحلات الجاهزة للانطلاق الآن (تُخفي المنطلقة/الملغاة)
async function busLive(env) {
  const rows = (await env.DB.prepare(
    `SELECT t.id,t.destination,t.vehicle_type,t.depart_at,t.note,t.status,d.name AS driver_name
     FROM bus_trips t JOIN bus_drivers d ON d.id=t.driver_id
     WHERE t.status='ready' AND d.active=1 ORDER BY (t.depart_at IS NULL), t.depart_at ASC, t.id DESC LIMIT 40`).all()).results || [];
  return json({
    trips: rows.map(t => ({
      id: t.id, destination: t.destination, vehicle_type: t.vehicle_type, vehicle_ar: VEHICLE_AR[t.vehicle_type] || t.vehicle_type,
      depart_at: t.depart_at, note: t.note, status: t.status, driver_name: t.driver_name
    })),
    now: now()
  });
}

// دخول السائق بكود BUS-XXXX
async function busPartner(req, env) {
  if (!(await limit(env, 'bsp:' + ipOf(req), 20, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!BUS_CODE.test(code)) throw bad('اكتب كود السائق بالشكل BUS-XXXX');
  const d = await env.DB.prepare('SELECT id,code,name,phone,vehicle_type FROM bus_drivers WHERE code=? AND active=1').bind(code).first();
  if (!d) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  const trips = (await env.DB.prepare(
    'SELECT id,destination,vehicle_type,depart_at,note,status,updated_at FROM bus_trips WHERE driver_id=? AND status IN (\'ready\',\'departed\') ORDER BY id DESC LIMIT 20').bind(d.id).all()).results || [];
  return json({
    driver: { code: d.code, name: d.name, phone: d.phone, vehicle_type: d.vehicle_type, vehicle_ar: VEHICLE_AR[d.vehicle_type] || d.vehicle_type },
    trips: trips.map(t => ({ id: t.id, destination: t.destination, vehicle_type: t.vehicle_type, depart_at: t.depart_at, note: t.note, status: t.status }))
  });
}

// السائق يعلن جاهزيته للانطلاق (تظهر فوراً في اللوحة الحيّة)
async function busReady(req, env) {
  if (!(await limit(env, 'bsr:' + ipOf(req), 30, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!BUS_CODE.test(code)) throw bad('كود السائق غير صالح');
  const d = await env.DB.prepare('SELECT id,name,vehicle_type FROM bus_drivers WHERE code=? AND active=1').bind(code).first();
  if (!d) throw bad('كود غير صالح — تواصل مع الإدارة', 404);
  const destination = String(b.destination || '').trim().slice(0, 80);
  if (destination.length < 2) throw bad('اكتب وجهة الانطلاق (الولاية)');
  const vt = ['bus', 'taxi'].includes(b.vehicle_type) ? b.vehicle_type : d.vehicle_type;
  let depart = b.depart_at != null && b.depart_at !== '' ? Number(b.depart_at) : null;
  if (depart != null && (!Number.isFinite(depart) || depart < 0)) depart = null;
  // إن أرسل الواجهة HH:MM فقط نعتبره اليوم (بتوقيت الجزائر ~ UTC+1)
  if (depart != null && depart < 86400 * 2) {
    const midnight = Math.floor(now() / 86400) * 86400;
    depart = midnight + depart;
    if (depart < now() - 3600) depart += 86400;
  }
  const note = String(b.note || '').trim().slice(0, 200) || null;
  const t = now();
  const r = await env.DB.prepare(
    'INSERT INTO bus_trips(driver_id,destination,vehicle_type,depart_at,status,note,created_at,updated_at) VALUES(?,?,?,?,\'ready\',?,?,?)')
    .bind(d.id, destination, vt, depart, note, t, t).run();
  await botSend(env, 'admin', `🚌 <b>رحلة جاهزة للانطلاق</b>\n👤 ${esc(d.name)} (${esc(code)})\n🧭 نحو: ${esc(destination)} · ${VEHICLE_AR[vt] || vt}${depart ? '\n🕒 الانطلاق: ' + new Date(depart * 1000).toISOString() : ''}`);
  return json({ ok: true, id: r.meta.last_row_id }, 201);
}

// السائق يحدّث حالة رحلته (انطلق / إلغاء)
async function busTripStatus(req, env) {
  if (!(await limit(env, 'bst:' + ipOf(req), 40, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!BUS_CODE.test(code)) throw bad('كود السائق غير صالح');
  const d = await env.DB.prepare('SELECT id FROM bus_drivers WHERE code=? AND active=1').bind(code).first();
  if (!d) throw bad('كود غير صالح — تواصل مع الإدارة', 404);
  const id = Number(b.id);
  const status = ['ready', 'departed', 'cancelled'].includes(b.status) ? b.status : null;
  if (!id || !status) throw bad('طلب غير صالح');
  const r = await env.DB.prepare('UPDATE bus_trips SET status=?, updated_at=? WHERE id=? AND driver_id=?').bind(status, now(), id, d.id).run();
  if (!r.meta.changes) throw bad('الرحلة غير موجودة', 404);
  return json({ ok: true, status });
}

// =====================================================================
//  🛡️ 9) إدارة الإضافات (مصوّر · صيدليات · حافلات · طلبات تصوير) — تتطلّب توكن المدير
// =====================================================================
async function adminCameraman(req, env, url, id) {
  const method = req.method;
  if (!id) {
    if (method === 'GET') {
      const rows = (await env.DB.prepare('SELECT id,code,name,phone,active,created_at FROM cameraman ORDER BY id DESC').all()).results || [];
      return json({ cameraman: rows });
    }
    if (method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const name = String(b.name || '').trim().slice(0, 60), phone = normPhone(b.phone);
      if (!name || !phone) throw bad('اكتب اسم المصوّر ورقم هاتفه');
      const code = b.code && CAM_CODE.test(String(b.code).toUpperCase()) ? String(b.code).toUpperCase() : await genCode(env, 'cameraman', 'CAM');
      const r = await env.DB.prepare('INSERT INTO cameraman(code,name,phone,active,created_at) VALUES(?,?,?,?,?)').bind(code, name, phone, 1, now()).run();
      await botSend(env, 'admin', `📸 <b>مصوّر جديد معتمد</b>\n👤 ${esc(name)} — ${intl(phone)}\n🔑 كود الدخول: ${esc(code)}`);
      return json({ ok: true, id: r.meta.last_row_id, code }, 201);
    }
  } else {
    if (method === 'PATCH' || method === 'PUT') {
      const b = await req.json().catch(() => ({}));
      const cur = await env.DB.prepare('SELECT id FROM cameraman WHERE id=?').bind(id).first();
      if (!cur) throw bad('غير موجود', 404);
      const name = b.name != null ? String(b.name).trim().slice(0, 60) : null;
      const phone = b.phone != null ? normPhone(b.phone) : null;
      const active = 'active' in b ? (b.active ? 1 : 0) : null;
      await env.DB.prepare('UPDATE cameraman SET name=COALESCE(?,name), phone=COALESCE(?,phone), active=COALESCE(?,active) WHERE id=?')
        .bind(name || null, phone || null, active, id).run();
      return json({ ok: true });
    }
    if (method === 'DELETE') { await env.DB.prepare('DELETE FROM cameraman WHERE id=?').bind(id).run(); return json({ ok: true }); }
  }
  throw bad('مسار غير موجود', 404);
}

async function adminPharmacies(req, env, url, id) {
  const method = req.method;
  if (!id) {
    if (method === 'GET') {
      const rows = (await env.DB.prepare('SELECT id,code,name,phone,street,lat,lng,location_set,on_duty,duty_end,active,created_at FROM pharmacies ORDER BY id DESC').all()).results || [];
      const t = now();
      return json({ pharmacies: rows.map(p => ({ ...p, on_duty: p.on_duty && p.duty_end > t ? 1 : 0 })) });
    }
    if (method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const name = String(b.name || '').trim().slice(0, 80), phone = normPhone(b.phone);
      if (!name) throw bad('اكتب اسم الصيدلية');
      const code = b.code && PHM_CODE.test(String(b.code).toUpperCase()) ? String(b.code).toUpperCase() : await genCode(env, 'pharmacies', 'PHM');
      const r = await env.DB.prepare('INSERT INTO pharmacies(code,name,phone,street,lat,lng,location_set,on_duty,duty_end,active,created_at) VALUES(?,?,?,?,?,?,0,0,NULL,1,?)')
        .bind(code, name, phone || null, String(b.street || '').trim().slice(0, 160) || null, null, null, now()).run();
      await botSend(env, 'admin', `💊 <b>صيدلية جديدة</b>\n${esc(name)}${phone ? ' — ' + intl(phone) : ''}\n🔑 كود الدخول: ${esc(code)}`);
      return json({ ok: true, id: r.meta.last_row_id, code }, 201);
    }
  } else {
    if (method === 'PATCH' || method === 'PUT') {
      const b = await req.json().catch(() => ({}));
      const cur = await env.DB.prepare('SELECT id FROM pharmacies WHERE id=?').bind(id).first();
      if (!cur) throw bad('غير موجود', 404);
      const name = b.name != null ? String(b.name).trim().slice(0, 80) : null;
      const phone = b.phone != null ? normPhone(b.phone) : null;
      const street = b.street != null ? String(b.street).trim().slice(0, 160) : null;
      const active = 'active' in b ? (b.active ? 1 : 0) : null;
      await env.DB.prepare('UPDATE pharmacies SET name=COALESCE(?,name), phone=COALESCE(?,phone), street=COALESCE(?,street), active=COALESCE(?,active) WHERE id=?')
        .bind(name || null, phone || null, street || null, active, id).run();
      return json({ ok: true });
    }
    if (method === 'DELETE') { await env.DB.prepare('DELETE FROM pharmacies WHERE id=?').bind(id).run(); return json({ ok: true }); }
  }
  throw bad('مسار غير موجود', 404);
}

async function adminBusDrivers(req, env, url, id) {
  const method = req.method;
  if (!id) {
    if (method === 'GET') {
      const rows = (await env.DB.prepare('SELECT id,code,name,phone,vehicle_type,active,created_at FROM bus_drivers ORDER BY id DESC').all()).results || [];
      return json({ drivers: rows });
    }
    if (method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const name = String(b.name || '').trim().slice(0, 60), phone = normPhone(b.phone);
      if (!name) throw bad('اكتب اسم السائق/الناقل');
      const vt = b.vehicle_type === 'taxi' ? 'taxi' : 'bus';
      const code = b.code && BUS_CODE.test(String(b.code).toUpperCase()) ? String(b.code).toUpperCase() : await genCode(env, 'bus_drivers', 'BUS');
      const r = await env.DB.prepare('INSERT INTO bus_drivers(code,name,phone,vehicle_type,active,created_at) VALUES(?,?,?,?,1,?)').bind(code, name, phone || null, vt, now()).run();
      await botSend(env, 'admin', `🚌 <b>سائق جديد</b>\n${esc(name)}${phone ? ' — ' + intl(phone) : ''} · ${VEHICLE_AR[vt]}\n🔑 كود الدخول: ${esc(code)}`);
      return json({ ok: true, id: r.meta.last_row_id, code }, 201);
    }
  } else {
    if (method === 'PATCH' || method === 'PUT') {
      const b = await req.json().catch(() => ({}));
      const cur = await env.DB.prepare('SELECT id FROM bus_drivers WHERE id=?').bind(id).first();
      if (!cur) throw bad('غير موجود', 404);
      const name = b.name != null ? String(b.name).trim().slice(0, 60) : null;
      const phone = b.phone != null ? normPhone(b.phone) : null;
      const vt = b.vehicle_type != null ? (b.vehicle_type === 'taxi' ? 'taxi' : 'bus') : null;
      const active = 'active' in b ? (b.active ? 1 : 0) : null;
      await env.DB.prepare('UPDATE bus_drivers SET name=COALESCE(?,name), phone=COALESCE(?,phone), vehicle_type=COALESCE(?,vehicle_type), active=COALESCE(?,active) WHERE id=?')
        .bind(name || null, phone || null, vt, active, id).run();
      return json({ ok: true });
    }
    if (method === 'DELETE') { await env.DB.prepare('DELETE FROM bus_drivers WHERE id=?').bind(id).run(); return json({ ok: true }); }
  }
  throw bad('مسار غير موجود', 404);
}

async function adminPhotoRequests(req, env, url, id) {
  const method = req.method;
  if (!id) {
    if (method === 'GET') {
      const rows = (await env.DB.prepare('SELECT * FROM photo_requests ORDER BY (status=\'new\') DESC, id DESC LIMIT 200').all()).results || [];
      return json({ requests: rows });
    }
  } else if (method === 'PATCH' || method === 'PUT') {
    const b = await req.json().catch(() => ({}));
    const status = ['new', 'done', 'cancelled'].includes(b.status) ? b.status : null;
    if (!status) throw bad('حالة غير صالحة');
    const r = await env.DB.prepare('UPDATE photo_requests SET status=? WHERE id=?').bind(status, id).run();
    if (!r.meta.changes) throw bad('غير موجود', 404);
    return json({ ok: true });
  } else if (method === 'DELETE') { await env.DB.prepare('DELETE FROM photo_requests WHERE id=?').bind(id).run(); return json({ ok: true }); }
  throw bad('مسار غير موجود', 404);
}

// =====================================================================
//  🌲 10) رحلات الحظيرة الوطنية المداد بالدور (Queue Lock — BUS-XXXX / MED-XXXX)
//        + ✈️ رواق الوكالات السياحية (AGY-XXXX)
// =====================================================================
const MED_CODE = /^MED-[0-9A-F]{4}$/;
const AGY_CODE = /^AGY-[0-9A-F]{4}$/;
const MDAD_ST_AR = { open: '🟢 رحلة مفتوحة', full: '🟠 امتلأت المقاعد', done: '🏁 انتهت', cancelled: '🚫 ملغاة' };
const AGENCY_TRIP_AR = { day: '☀️ رحلة يوم واحد', week: '🗓️ رحلة أسبوع', hotel: '🏨 مبيت في فندق / إقامة' };
const AGENCY_MEAL_AR = { breakfast: '☕ فطور الصباح', dinner: '🍽️ عشاء', full: '🥗 إقامة كاملة' };

// صاحب الحافلة يدخل بكوده BUS-XXXX أو MED-XXXX
async function driverByBusOrMed(env, codeIn) {
  const code = String(codeIn || '').trim().toUpperCase();
  if (!(BUS_CODE.test(code) || MED_CODE.test(code))) throw bad('اكتب كودك بالشكل BUS-XXXX أو MED-XXXX');
  const d = await env.DB.prepare('SELECT id,code,name,phone,vehicle_type FROM bus_drivers WHERE code=? AND active=1').bind(code).first();
  if (!d) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  return d;
}

function medadTripView(t) {
  return {
    id: t.id, driver_name: t.driver_name, driver_code: t.driver_code, price_dzd: t.price_dzd, family: t.family ? 1 : 0,
    seats_total: t.seats_total, seats_taken: t.seats_taken,
    seats_left: Math.max(0, (t.seats_total || 0) - (t.seats_taken || 0)),
    depart_at: t.depart_at, note: t.note, status: t.status, status_ar: MDAD_ST_AR[t.status] || t.status,
    created_at: t.created_at
  };
}

// الرحلة النشطة حالياً نحو المداد (مفتوحة أو ممتلئة) — لبطاقة المداد في الواجهة الرئيسية
async function medadTripPublic(env) {
  const t = await env.DB.prepare(
    `SELECT * FROM medad_trips WHERE status IN ('open','full') ORDER BY (status='open') DESC, id DESC LIMIT 1`).first();
  return json({ trip: t ? medadTripView(t) : null, now: now() });
}

// زائر يحجز مقعداً على الرحلة المفتوحة (وساطة الإدارة — بلا كشف أرقام)
async function medadTripBook(req, env) {
  if (!(await limit(env, 'mdb:' + ipOf(req), 6, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60);
  const phone = normPhone(b.phone);
  if (name.length < 2 || !phone) throw bad('اكتب اسمك ورقم هاتفك');
  await blockGuard(env, phone);
  const seats = Math.min(4, Math.max(1, Math.floor(num(b.seats, 1))));
  const t = await env.DB.prepare(`SELECT * FROM medad_trips WHERE status='open' ORDER BY id DESC LIMIT 1`).first();
  if (!t) throw bad('لا توجد رحلة حافلة متاحة للمداد الآن — تحقّق لاحقاً', 409);
  if (t.seats_taken + seats > t.seats_total) throw bad('المقاعد المتبقية لا تكفي — اختر عدداً أقل', 409);
  const ref = 'MDT-' + randHex(4).toUpperCase();
  const price = (t.price_dzd || 0) * seats;
  await env.DB.prepare(
    'INSERT INTO medad_trip_bookings(ref,trip_id,customer_name,customer_phone,seats,price_dzd,status,created_at) VALUES(?,?,?,?,?,?,\'pending\',?)'
  ).bind(ref, t.id, name, phone, seats, price, now()).run();
  const taken = t.seats_taken + seats;
  const st = taken >= t.seats_total ? 'full' : 'open';
  await env.DB.prepare(`UPDATE medad_trips SET seats_taken=?, status=?, updated_at=? WHERE id=? AND status='open'`).bind(taken, st, now(), t.id).run();
  await botSend(env, 'admin',
    `🌲 <b>حجز مقعد نحو الحظيرة الوطنية المداد ${esc(ref)}</b>\n👤 ${esc(name)} — ${intl(phone)}\n💺 ${seats} مقعد · 💰 ${money(price)}\n🚌 صاحب الحافلة: ${esc(t.driver_name)}${st === 'full' ? '\n🟠 امتلأت مقاعد الرحلة — فُتح الدور لصاحب حافلة آخر.' : ''}`).catch(() => {});
  return json({ ok: true, ref, seats, price_dzd: price, family: t.family ? 1 : 0 }, 201);
}

function parseDepartAt(b) {
  let depart = b.depart_at != null && b.depart_at !== '' ? Number(b.depart_at) : null;
  if (depart == null || !Number.isFinite(depart) || depart < 0) return null;
  if (depart < 86400 * 2) {
    const midnight = Math.floor(now() / 86400) * 86400;
    depart = midnight + depart;
    if (depart < now() - 3600) depart += 86400;
  }
  return depart;
}

// بوابة صاحب الحافلة: حالته + الرحلة النشطة + إمكانية إطلاق رحلة (Queue Lock)
async function medadTripPartner(req, env) {
  if (!(await limit(env, 'mdp2:' + ipOf(req), 20, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const d = await driverByBusOrMed(env, b.code);
  const current = await env.DB.prepare(
    `SELECT * FROM medad_trips WHERE status IN ('open','full') ORDER BY (status='open') DESC, id DESC LIMIT 1`).first();
  const trips = (await env.DB.prepare('SELECT * FROM medad_trips WHERE driver_id=? ORDER BY id DESC LIMIT 20').bind(d.id).all()).results || [];
  return json({
    driver: { code: d.code, name: d.name, phone: d.phone, vehicle_type: d.vehicle_type },
    current: current ? medadTripView(current) : null,
    can_launch: !(current && current.status === 'open'),
    trips: trips.map(medadTripView)
  });
}

// صاحب الحافلة يُطلق رحلة واحدة نحو المداد (الدور الواحد — لا يُسمح برحلة ثانية مفتوحة)
async function medadTripLaunch(req, env) {
  if (!(await limit(env, 'mdl:' + ipOf(req), 20, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const d = await driverByBusOrMed(env, b.code);
  const open = await env.DB.prepare(`SELECT 1 AS x FROM medad_trips WHERE status='open' LIMIT 1`).first();
  if (open) throw bad('الدور مشغول — توجد رحلة مفتوحة نحو المداد الآن. انتظر امتلاء مقاعدها أو انتهاءها ليُفتح دورك تلقائياً.', 409);
  const price = Math.max(0, Math.min(100000, Math.floor(num(b.price_dzd, 0))));
  const family = b.family ? 1 : 0;
  const seats_total = Math.max(1, Math.min(80, Math.floor(num(b.seats_total, 4))));
  const depart = parseDepartAt(b);
  const note = String(b.note || '').trim().slice(0, 200) || null;
  const t = now();
  const r = await env.DB.prepare(
    `INSERT INTO medad_trips(driver_id,driver_code,driver_name,price_dzd,family,seats_total,seats_taken,depart_at,note,status,created_at,updated_at)
     VALUES(?,?,?,?,?,?,0,?,?,'open',?,?)`).bind(d.id, d.code, d.name, price, family, seats_total, depart, note, t, t).run();
  await botSend(env, 'admin',
    `🌲 <b>رحلة جديدة نحو المداد أُطلقت — ${esc(d.code)}</b>\n👤 ${esc(d.name)}\n💺 ${seats_total} مقعد · 💰 ${money(price)}\n👨‍👩‍👧‍👦 ${family ? 'رحلة عائلية' : 'رحلة عامة'}${depart ? '\n🕒 الانطلاق: ' + new Date(depart * 1000).toISOString() : ''}${note ? '\n📝 ' + esc(note) : ''}`).catch(() => {});
  return json({ ok: true, id: r.meta.last_row_id }, 201);
}

// صاحب الحافلة يحدّث حالة رحلته (انتهت / ألغيت) — فيُفتح الدور لمَن بعده
async function medadTripStatus(req, env) {
  if (!(await limit(env, 'mds:' + ipOf(req), 40, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const d = await driverByBusOrMed(env, b.code);
  const id = Number(b.id);
  const status = ['done', 'cancelled'].includes(b.status) ? b.status : null;
  if (!id || !status) throw bad('طلب غير صالح');
  const r = await env.DB.prepare('UPDATE medad_trips SET status=?, updated_at=? WHERE id=? AND driver_id=?').bind(status, now(), id, d.id).run();
  if (!r.meta.changes) throw bad('الرحلة غير موجودة', 404);
  await botSend(env, 'admin', `🌲 <b>${status === 'done' ? 'انتهت' : 'أُلغيت'} رحلة المداد</b>\n👤 ${esc(d.name)} (${esc(d.code)}) — فُتح الدور لصاحب حافلة آخر 🚌`).catch(() => {});
  return json({ ok: true, status });
}

async function adminMedadTrips(env) {
  const trips = (await env.DB.prepare('SELECT * FROM medad_trips ORDER BY id DESC LIMIT 80').all()).results || [];
  const bookings = (await env.DB.prepare(
    `SELECT b.*, t.driver_name, t.driver_code FROM medad_trip_bookings b JOIN medad_trips t ON t.id=b.trip_id ORDER BY b.id DESC LIMIT 150`).all()).results || [];
  return json({ trips, bookings });
}

async function adminMedadTripStatus(req, env, id) {
  const b = await req.json().catch(() => ({}));
  const status = ['done', 'cancelled'].includes(b.status) ? b.status : 'cancelled';
  const r = await env.DB.prepare('UPDATE medad_trips SET status=?, updated_at=? WHERE id=?').bind(status, now(), Number(id)).run();
  if (!r.meta.changes) throw bad('الرحلة غير موجودة', 404);
  return json({ ok: true, status });
}

// ---------------- ✈️ رواق الوكالات السياحية ----------------
function publicAgencyTripView(t) {
  const meals = [...new Set(String(t.meals || '').split(',').map(x => x.trim()).filter(x => AGENCY_MEAL_AR[x]))];
  return {
    id: t.id, title: t.title, trip_type: t.trip_type, trip_type_ar: AGENCY_TRIP_AR[t.trip_type] || t.trip_type,
    duration_label: t.duration_label, adult_price_dzd: t.adult_price_dzd, child_price_dzd: t.child_price_dzd,
    meals, meals_ar: meals.map(m => AGENCY_MEAL_AR[m]), images: JSON_ARR(t.images), details: t.details,
    depart_at: t.depart_at, agency_name: t.agency_name || null, status: t.status, created_at: t.created_at
  };
}

async function agencyTripsPublic(req, env, url) {
  const lim = Math.min(40, Math.max(1, Math.floor(num(url.searchParams.get('limit'), 20))));
  const rows = (await env.DB.prepare(
    `SELECT t.*, a.name AS agency_name FROM agency_trips t JOIN agencies a ON a.id=t.agency_id
     WHERE t.active=1 AND t.status='approved' AND a.active=1 ORDER BY t.id DESC LIMIT ?`).bind(lim).all()).results || [];
  return json({ trips: rows.map(publicAgencyTripView) });
}

// زائر يحجز مقعداً في رحلة وكالة سياحية (وساطة Theniet Go المحمية — يصل الإدارة أولاً)
async function agencyTripBook(req, env) {
  if (!(await limit(env, 'agb:' + ipOf(req), 6, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60);
  const phone = normPhone(b.phone);
  if (name.length < 2 || !phone) throw bad('اكتب اسمك ورقم هاتفك');
  await blockGuard(env, phone);
  const trip = await env.DB.prepare(
    `SELECT t.*, a.name AS agency_name FROM agency_trips t JOIN agencies a ON a.id=t.agency_id
     WHERE t.id=? AND t.active=1 AND t.status='approved' AND a.active=1`).bind(Number(b.trip_id)).first();
  if (!trip) throw bad('الرحلة غير متاحة', 404);
  const adults = Math.min(20, Math.max(1, Math.floor(num(b.adults, 1))));
  const children = Math.min(20, Math.max(0, Math.floor(num(b.children, 0))));
  const note = String(b.note || '').trim().slice(0, 300) || null;
  const ref = 'AGB-' + randHex(4).toUpperCase();
  const total = adults * (trip.adult_price_dzd || 0) + children * (trip.child_price_dzd || 0);
  await env.DB.prepare(
    'INSERT INTO agency_trip_bookings(ref,trip_id,customer_name,customer_phone,adults,children,note,status,created_at) VALUES(?,?,?,?,?,?,?,\'pending\',?)'
  ).bind(ref, trip.id, name, phone, adults, children, note, now()).run();
  await botSend(env, 'admin',
    `✈️ <b>حجز رحلة وكالة سياحية ${esc(ref)}</b>\n🏢 ${esc(trip.agency_name)}\n🧭 ${esc(trip.title)} — ${esc(AGENCY_TRIP_AR[trip.trip_type] || trip.trip_type)}\n👤 ${esc(name)} — ${intl(phone)}\n👥 بالغون: ${adults} · أطفال: ${children}${note ? '\n💬 ' + esc(note) : ''}\n💰 التقدير: ${money(total)}`).catch(() => {});
  return json({ ok: true, ref, total_dzd: total, trip_ar: AGENCY_TRIP_AR[trip.trip_type] || trip.trip_type, agency_name: trip.agency_name, adult_price_dzd: trip.adult_price_dzd, child_price_dzd: trip.child_price_dzd }, 201);
}

// تقديم صور رحلات الوكالات: المعتمدة عامة · غير المعتمدة بكود الوكالة أو توكن المدير
async function agencyPhoto(req, env, url) {
  if (!(await limit(env, 'agp:' + ipOf(req), 400, 300))) throw bad('محاولات كثيرة', 429);
  const fid = String(url.searchParams.get('fid') || '');
  if (!fid || fid.length > 400) throw bad('لا توجد صورة', 404);
  const row = await env.DB.prepare(
    `SELECT t.status, t.active, a.code AS agency_code FROM agency_trips t JOIN agencies a ON a.id=t.agency_id
     WHERE t.images LIKE ? AND t.active=1 LIMIT 1`).bind('%' + fid + '%').first();
  if (!row) throw bad('لا توجد صورة', 404);
  if (!(row.status === 'approved' && row.active === 1)) {
    const code = String(url.searchParams.get('code') || '').toUpperCase();
    const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('t') || '';
    const okCode = code && safeEq(code, row.agency_code);
    if (!okCode && !safeEq(t, await adminToken(env))) throw bad('غير مصرح', 403);
  }
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذر جلب الصورة', 502);
  return new Response(r.body, { headers: { 'content-type': /\.png$/i.test(f.file_path) ? 'image/png' : 'image/jpeg', 'cache-control': 'public, max-age=3600', ...CORS } });
}

async function agencyByCode(env, codeIn) {
  const code = String(codeIn || '').trim().toUpperCase();
  if (!AGY_CODE.test(code)) throw bad('اكتب كود الوكالة بالشكل AGY-XXXX');
  const a = await env.DB.prepare('SELECT id,code,name,phone,active FROM agencies WHERE code=? AND active=1').bind(code).first();
  if (!a) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  return a;
}

// بوابة الوكالة السياحية: بياناتها + رحلاتها + حجوزاتها
async function agencyPartner(req, env) {
  if (!(await limit(env, 'agp2:' + ipOf(req), 20, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const a = await agencyByCode(env, b.code);
  const trips = (await env.DB.prepare('SELECT * FROM agency_trips WHERE agency_id=? ORDER BY id DESC LIMIT 60').bind(a.id).all()).results || [];
  const bookings = (await env.DB.prepare(
    `SELECT b.*, t.title FROM agency_trip_bookings b JOIN agency_trips t ON t.id=b.trip_id
     WHERE t.agency_id=? ORDER BY b.id DESC LIMIT 80`).bind(a.id).all()).results || [];
  const imgSrc = fid => '/api/photo-agency?fid=' + encodeURIComponent(fid) + '&code=' + encodeURIComponent(a.code);
  return json({
    agency: { code: a.code, name: a.name, phone: a.phone },
    trips: trips.map(t => ({ ...publicAgencyTripView(t), image_urls: JSON_ARR(t.images).map(imgSrc) })),
    bookings: bookings.map(bk => ({
      id: bk.id, ref: bk.ref, title: bk.title, customer_name: bk.customer_name, customer_phone: bk.customer_phone,
      adults: bk.adults, children: bk.children, note: bk.note, status: bk.status, created_at: bk.created_at
    }))
  });
}

// الوكالة تنشر/تحدّث رحلة (multipart مع حتى 4 صور في الحقل cy) — تُحفظ pending بانتظار اعتماد الإدارة
async function agencyTripSave(req, env) {
  if (!(await limit(env, 'ags:' + ipOf(req), 30, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b, files } = await parseBody(req);
  const a = await agencyByCode(env, b.code);
  const title = String(b.title || '').trim().slice(0, 120);
  if (title.length < 3) throw bad('اكتب عنواناً واضحاً للرحلة');
  const trip_type = ['day', 'week', 'hotel'].includes(b.trip_type) ? b.trip_type : 'day';
  const duration_label = String(b.duration_label || '').trim().slice(0, 60) || null;
  const adult_price_dzd = Math.max(0, Math.min(1000000, Math.floor(num(b.adult_price_dzd, 0))));
  const child_price_dzd = Math.max(0, Math.min(1000000, Math.floor(num(b.child_price_dzd, 0))));
  const mealsRaw = Array.isArray(b.meals) ? b.meals : String(b.meals || '').split(',');
  const meals = [...new Set(mealsRaw.map(x => String(x).trim()).filter(x => ['breakfast', 'dinner', 'full'].includes(x)))].join(',');
  const details = String(b.details || '').trim().slice(0, 800) || null;
  const depart = parseDepartAt(b);
  const id = Number(b.trip_id);
  if (id) {
    const cur = await env.DB.prepare('SELECT * FROM agency_trips WHERE id=? AND agency_id=?').bind(id, a.id).first();
    if (!cur) throw bad('الرحلة غير موجودة', 404);
    const up = (await uploadMany(env, files.cy, 'trip.jpg')).slice(0, 4);
    const images = up.length ? JSON.stringify(up) : cur.images;
    await env.DB.prepare(
      `UPDATE agency_trips SET title=?,trip_type=?,duration_label=?,adult_price_dzd=?,child_price_dzd=?,meals=?,images=?,details=?,depart_at=?,status='pending' WHERE id=?`
    ).bind(title, trip_type, duration_label, adult_price_dzd, child_price_dzd, meals, images, details, depart, id).run();
    return json({ ok: true, id, status: 'pending' });
  }
  const imgs = (await uploadMany(env, files.cy, 'trip.jpg')).slice(0, 4);
  const r = await env.DB.prepare(
    `INSERT INTO agency_trips(agency_id,title,trip_type,duration_label,adult_price_dzd,child_price_dzd,meals,images,details,depart_at,status,active,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,'pending',1,?)`
  ).bind(a.id, title, trip_type, duration_label, adult_price_dzd, child_price_dzd, meals, JSON.stringify(imgs), details, depart, now()).run();
  await botSend(env, 'admin',
    `✈️ <b>رحلة جديدة من وكالة سياحية — ${esc(a.name)} (${esc(a.code)})</b>\n🧭 ${esc(title)} · ${esc(AGENCY_TRIP_AR[trip_type] || trip_type)}\n💵 بالغ: ${money(adult_price_dzd)} · طفل: ${money(child_price_dzd)}\n📸 ${imgs.length} صورة — راجع لوحة الإدارة لاعتمادها.`).catch(() => {});
  return json({ ok: true, id: r.meta.last_row_id, status: 'pending' }, 201);
}

async function agencyTripDelete(req, env) {
  const b = await req.json().catch(() => ({}));
  const a = await agencyByCode(env, b.code);
  const r = await env.DB.prepare('UPDATE agency_trips SET active=0 WHERE id=? AND agency_id=?').bind(Number(b.id), a.id).run();
  if (!r.meta.changes) throw bad('الرحلة غير موجودة', 404);
  return json({ ok: true });
}

async function adminAgencies(env) {
  const agencies = (await env.DB.prepare('SELECT * FROM agencies ORDER BY id DESC LIMIT 100').all()).results || [];
  const trips = (await env.DB.prepare(
    `SELECT t.*, a.name AS agency_name, a.code AS agency_code FROM agency_trips t JOIN agencies a ON a.id=t.agency_id ORDER BY t.id DESC LIMIT 200`).all()).results || [];
  const bookings = (await env.DB.prepare(
    `SELECT b.*, t.title, a.name AS agency_name FROM agency_trip_bookings b JOIN agency_trips t ON t.id=b.trip_id JOIN agencies a ON a.id=t.agency_id ORDER BY b.id DESC LIMIT 200`).all()).results || [];
  return json({ agencies, trips, bookings });
}

async function adminCreateAgency(req, env) {
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 80);
  if (!name) throw bad('اكتب اسم الوكالة السياحية');
  const code = b.code && AGY_CODE.test(String(b.code).toUpperCase()) ? String(b.code).toUpperCase() : await genCode(env, 'agencies', 'AGY');
  const r = await env.DB.prepare('INSERT INTO agencies(code,name,phone,active,created_at) VALUES(?,?,?,1,?)').bind(code, name, normPhone(b.phone) || null, now()).run();
  await botSend(env, 'admin', `✈️ <b>وكالة سياحية جديدة</b>\n🏢 ${esc(name)}\n🔑 كود الدخول: ${esc(code)}`).catch(() => {});
  return json({ ok: true, id: r.meta.last_row_id, code }, 201);
}

async function adminAgencyPatch(req, env, id) {
  const b = await req.json().catch(() => ({}));
  const cur = await env.DB.prepare('SELECT id FROM agencies WHERE id=?').bind(Number(id)).first();
  if (!cur) throw bad('غير موجود', 404);
  const name = b.name != null ? String(b.name).trim().slice(0, 80) : null;
  const phone = b.phone != null ? normPhone(b.phone) : null;
  const active = 'active' in b ? (b.active ? 1 : 0) : null;
  await env.DB.prepare('UPDATE agencies SET name=COALESCE(?,name), phone=COALESCE(?,phone), active=COALESCE(?,active) WHERE id=?')
    .bind(name || null, phone || null, active, Number(id)).run();
  return json({ ok: true });
}

async function adminAgencyDelete(env, id) {
  await env.DB.prepare('DELETE FROM agencies WHERE id=?').bind(Number(id)).run();
  return json({ ok: true });
}

async function adminAgencyTripPatch(req, env, id) {
  const b = await req.json().catch(() => ({}));
  const cur = await env.DB.prepare('SELECT * FROM agency_trips WHERE id=?').bind(Number(id)).first();
  if (!cur) throw bad('الرحلة غير موجودة', 404);
  const status = ['pending', 'approved', 'rejected'].includes(b.status) ? b.status : cur.status;
  const active = 'active' in b ? (b.active ? 1 : 0) : cur.active;
  await env.DB.prepare('UPDATE agency_trips SET status=?, active=? WHERE id=?').bind(status, active, Number(id)).run();
  return json({ ok: true, status, active });
}

async function adminAgencyDeleteTrip(env, id) {
  await env.DB.prepare('UPDATE agency_trips SET active=0 WHERE id=?').bind(Number(id)).run();
  return json({ ok: true });
}

async function adminAgencyBookingStatus(req, env, id) {
  const b = await req.json().catch(() => ({}));
  const st = ['pending', 'contacted', 'confirmed', 'cancelled'].includes(b.status) ? b.status : null;
  if (!st) throw bad('حالة غير صالحة');
  await env.DB.prepare('UPDATE agency_trip_bookings SET status=? WHERE id=?').bind(st, Number(id)).run();
  return json({ ok: true, status: st });
}

// =====================================================================
//  🤝 «ادخل معنا» — التسجيل الذاتي وإصدار الكود فوراً
//  + 💳 باقات الاشتراك وموقع مكتب Theniet Go (تُضبط من لوحة الإدارة)
// =====================================================================

// أنواع الأنشطة المتاحة للتسجيل الذاتي — لكل نشاط بادئة كود ومتطلّب GPS
//   gps: true ⇒ تحديد موقع المحل على الخريطة (GPS) إجباري 100% لكل الأنشطة والمحلات
//   (أغذية/ملابس/مطاعم · صيدليات · أطباء · مخابر تحاليل · وكالات · كراء سيارات · وكل الأنشطة)
//   ⇒ يرفض النظام إتمام التسجيل بدون تحديد الموقع على الخريطة.
const ONBOARD_ACTIVITIES = [
  { kind: 'market_seller', prefix: 'MKT', icon: '🛍️', label: 'بائع في رواق السلع المستعملة/الجديدة', gps: true },
  { kind: 'shop',          prefix: 'SHP', icon: '🏪', label: 'صاحب محل / بيتزيريا',                 gps: true },
  { kind: 'delivery',      prefix: 'DRV', icon: '🛵', label: 'سائق توصيل',                          gps: true },
  { kind: 'taxi',          prefix: 'TAX', icon: '🚕', label: 'صاحب سيارة أجرة ولايات',              gps: true },
  { kind: 'estate',        prefix: 'EST', icon: '🏠', label: 'صاحب عقار / كراء سيارات',             gps: true },
  { kind: 'pharmacy',      prefix: 'PHM', icon: '💊', label: 'صيدلية',                              gps: true },
  { kind: 'bus',           prefix: 'BUS', icon: '🚌', label: 'حافلة نقل',                           gps: true },
  { kind: 'agency',        prefix: 'AGY', icon: '✈️', label: 'وكالة سياحية',                        gps: true },
  // 🩺 المنظومة الطبية: طبيب/عيادة طبية ومخبر تحاليل (موقع GPS إجباري — نشاط ثابت)
  { kind: 'doctor',        prefix: 'DOC', icon: '🩺', label: 'طبيب / عيادة طبية',                     gps: true, spec: 'doctor' },
  { kind: 'lab',           prefix: 'LAB', icon: '🧪', label: 'مخبر تحاليل طبية',                      gps: true, spec: 'lab' }
];
const ACTIVITY_BY_KIND = Object.fromEntries(ONBOARD_ACTIVITIES.map(a => [a.kind, a]));

// 🩺 تخصصات الأطباء والعيادات الطبية (تُستعمل في التسجيل الذاتي وفي فلتر صفحة clinics.html)
const MED_SPECIALTIES = {
  general:      '🩺 طب عام',
  pediatrics:   '👶 طب الأطفال',
  gynecology:   '🤰 أمراض النساء والتوليد',
  dentistry:    '🦷 طب وجراحة الأسنان',
  cardiology:   '❤️ أمراض القلب والشرايين',
  dermatology:  '🧴 الأمراض الجلدية',
  ophthalmology:'👁️ طب وجراحة العيون',
  ent:          '👂 أنف وأذن وحنجرة',
  orthopedics:  '🦴 جراحة العظام والمفاصل',
  urology:      '💧 المسالك البولية',
  neuro:        '🧠 أمراض الأعصاب والدماغ',
  gastro:       '🫃 الجهاز الهضمي والكبد',
  endocrino:    '🧬 أمراض الغدد والسكري',
  psychiatry:   '🧩 الطب النفسي والعقلي',
  radiology:    '🩻 الأشعة والتصوير الطبي',
  physio:       '🦵 العلاج الطبيعي وإعادة التأهيل',
  other:        '📋 تخصصات طبية أخرى'
};
// 🧪 أنواع التحاليل الطبية في المخابر
const LAB_TESTS = {
  blood:        '🩸 تحاليل الدم العامة',
  bio:          '🧪 التحاليل البيوكيميائية',
  hormone:      '⚗️ الهرمونات والغدد',
  microbio:     '🦠 علم الجراثيم والمناعة',
  serology:     '🧫 التحاليل المصلية (فيروسات)',
  urine:        '💧 تحاليل البول والكلى',
  prenatals:    '🤰 تحاليل الحمل ومتابعة الحامل',
  covid:        '🧬 الفحوصات الجزيئية (PCR)',
  other:        '📋 تحاليل أخرى'
};

// 🧩 تخصصات المحلات في ثنية الحد (بدون مطاعم) — تُستعمل لنشاط «صاحب محل / بيتزيريا»
const SHOP_SPECIALIZATIONS = {
  clothes:   '👕 محلات الملابس',
  shoes:     '👟 محلات الأحذية والحقائب',
  phones:    '📱 محلات الهواتف والإلكترونيات',
  build:     '🔧 كونكايري ومواد البناء والترصيص',
  parts:     '⚙️ قطع غيار السيارات والدراجات',
  furniture: '🛋️ الأثاث والأجهزة الكهرومنزلية',
  perfume:   '💄 العطور ومواد التجميل',
  books:     '📚 المكتبات والأدوات المدرسية',
  superette: '🛒 السوبيرات والمواد الغذائية',
  pharmacy:  '💊 الصيدليات والمستلزمات الطبية',
  other:     '📦 تخصصات تجارية أخرى'
};

const SIGNUP_CODE_RE = /^(MKT|SHP|DRV|TAX|EST|PHM|BUS|AGY|DOC|LAB)-[0-9A-F]{4}$/;

// توليد كود فوري فريد حسب النشاط داخل جدول التسجيل partner_signups
async function genSignupCode(env, prefix) {
  for (let i = 0; i < 12; i++) {
    const c = prefix + '-' + randHex(2).toUpperCase();
    if (!(await env.DB.prepare('SELECT 1 AS x FROM partner_signups WHERE code=?').bind(c).first())) return c;
  }
  return prefix + '-' + randHex(3).toUpperCase();
}

// خيارات نموذج «ادخل معنا» (الأنشطة + التخصصات + باقات الاشتراك)
async function onboardOptions(req, env) {
  const S = await getSettings(env);
  return json({
    activities: ONBOARD_ACTIVITIES.map(a => ({ kind: a.kind, prefix: a.prefix, icon: a.icon, label: a.label, gps_required: a.gps })),
    specializations: Object.entries(SHOP_SPECIALIZATIONS).map(([key, label]) => ({ key, label })),
    // 🩺 تخصصات الأطباء والعيادات + 🧪 أنواع تحاليل المخابر (تُستعمل في نموذج التسجيل الذاتي وصفحة الأطباء)
    med_specialties: Object.entries(MED_SPECIALTIES).map(([key, label]) => ({ key, label })),
    lab_tests: Object.entries(LAB_TESTS).map(([key, label]) => ({ key, label })),
    subs: subsPayload(S)
  });
}

// استقبال التسجيل الذاتي وإصدار الكود فوراً (MKT-/SHP-/DRV-/TAX-/EST-/PHM-/BUS-/AGY-/CAM-)
async function onboardSubmit(req, env) {
  if (!(await limit(env, 'onb:' + ipOf(req), 12, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b } = await parseBody(req);
  const kind = String(b.kind || '').trim();
  const act = ACTIVITY_BY_KIND[kind];
  if (!act) throw bad('اختر نوع نشاطك');
  const name = String(b.name || '').trim().slice(0, 80);
  if (name.length < 3) throw bad('اكتب الاسم واللقب');
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم الهاتف غير صالح');
  await blockGuard(env, phone); // 🚫 لا يسمح بالمحظورين
  const area = String(b.area || '').trim().slice(0, 80);
  if (area.length < 2) throw bad('اكتب الحي أو المدينة');
  const street = String(b.street || '').trim().slice(0, 160);
  const lat = Number(b.lat), lng = Number(b.lng);
  let okLat = Number.isFinite(lat) && Math.abs(lat) <= 90 ? lat : null;
  let okLng = Number.isFinite(lng) && Math.abs(lng) <= 180 ? lng : null;
  if (act.gps && (okLat == null || okLng == null)) throw bad('هذا النشاط ثابت — ثبّت موقعك على الخريطة (GPS) أولاً');
  if (okLat == null || okLng == null) { okLat = null; okLng = null; }
  // 🏪 صاحب محل/متجر: بيانات كاملة إجبارية (اسم ولقب صاحب المحل + الهاتف + الشارع والحي + 📍 موقع GPS) قبل حفظ الحساب
  if (kind === 'shop') {
    if (street.length < 3) throw bad('اكتب اسم الشارع والحي في ثنية الحد — حقل إجباري');
    if (okLat == null || okLng == null) throw bad('📍 تحديد موقع المحل GPS إجباري — ثبّت موقع محلك على الخريطة');
  }
  let spec = null;
  if (kind === 'shop') spec = SHOP_SPECIALIZATIONS[b.specialization] ? b.specialization : 'other';
  // 🩺 طبيب/عيادة: التخصص الطبي · 🧪 مخبر تحاليل: نوع التحاليل
  if (kind === 'doctor') spec = MED_SPECIALTIES[b.specialization] ? b.specialization : 'general';
  if (kind === 'lab') spec = LAB_TESTS[b.specialization] ? b.specialization : 'other';
  // 🩺/🧪 المنظومة الطبية: أوقات العمل إجبارية + السعر (اختياري) + التخصص
  const hours = (kind === 'doctor' || kind === 'lab') ? String(b.hours || '').trim().slice(0, 120) : null;
  const price = (kind === 'doctor' || kind === 'lab') ? Math.max(0, Math.floor(num(b.price, 0))) : 0;
  if ((kind === 'doctor' || kind === 'lab') && hours.length < 3) throw bad('اكتب أوقات العمل الرسمية للعيادة/المخبر — حقل إجباري');
  const note = String(b.note || '').trim().slice(0, 200) || null;
  const source = ['index', 'partner', 'market'].includes(b.source) ? b.source : 'partner';
  const code = await genSignupCode(env, act.prefix);
  const ts = now();
  await env.DB.prepare(
    'INSERT INTO partner_signups(kind,prefix,code,name,phone,area,street,lat,lng,specialization,note,source,frozen,active,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,0,1,?)'
  ).bind(kind, act.prefix, code, name, phone, area, street || null, okLat, okLng, spec, note, source, ts).run();
  // 🏪 نشاط «صاحب محل / بيتزيريا» يُنشأ أيضاً في go_partners ليعمل كوده SHP-XXXX في بوابة المحلات مباشرة
  if (kind === 'shop') {
    try {
      await env.DB.prepare(
        'INSERT INTO go_partners(ref,name,area,owner_name,phone,street,shop_lat,shop_lng,specialization,profile_set,active,frozen,created_at) VALUES(?,?,?,?,?,?,?,?,?,1,1,0,?)'
      ).bind(code, name, area, name, phone, street || null, okLat, okLng, spec, ts).run();
    } catch (e) { console.log('mirror shop', e.message); }
  }
  // 🩺/🧪 الطبيب/المخبر يُنشأ أيضاً في جدول clinics ليعمل كوده DOC-XXXX / LAB-XXXX في بوابة العيادة مباشرة
  if (kind === 'doctor' || kind === 'lab') {
    try {
      await env.DB.prepare(
        'INSERT INTO clinics(kind,code,name,phone,specialty,hours,price,lat,lng,open,active,frozen,created_at) VALUES(?,?,?,?,?,?,?,?,?,0,1,0,?)'
      ).bind(kind, code, name, phone, spec, hours, price, okLat, okLng, ts).run();
    } catch (e) { console.log('mirror clinic', e.message); }
  }
  const gps = (okLat != null && okLng != null) ? `\n🗺 https://maps.google.com/?q=${okLat},${okLng}` : '';
  const specLabel = spec ? (kind === 'lab' ? (LAB_TESTS[spec] || spec) : kind === 'doctor' ? (MED_SPECIALTIES[spec] || spec) : (SHOP_SPECIALIZATIONS[spec] || spec)) : null;
  await botSend(env, 'admin',
    `🤝 <b>تسجيل ذاتي جديد — «ادخل معنا»</b>\n${act.icon} النشاط: <b>${esc(act.label)}</b>\n👤 ${esc(name)} — ${intl(phone)}\n🏷 الكود الفوري: <b>${esc(code)}</b>\n📍 ${esc(area || '—')}${street ? ' — ' + esc(street) : ''}${specLabel ? '\n🧩 التخصص: ' + esc(specLabel) : ''}${hours ? '\n🕐 أوقات العمل: ' + esc(hours) : ''}${(kind === 'doctor' || kind === 'lab') && price ? '\n💰 سعر الكشف/التحليل: ' + money(price) : ''}${gps}`);
  const S = await getSettings(env);
  return json({ ok: true, code, kind, prefix: act.prefix, icon: act.icon, activity: act.label, name, phone, frozen: 0, subs: subsPayload(S) }, 201);
}

// بوابة الحساب الذاتي: دخول بالكود + بطاقة باقات الاشتراك وموقع Go
async function selfPartner(req, env) {
  if (!(await limit(env, 'selfp:' + ipOf(req), 40, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!SIGNUP_CODE_RE.test(code)) throw bad('اكتب كودك بالشكل الصحيح (مثال: SHP-1A2B)');
  const s = await env.DB.prepare('SELECT * FROM partner_signups WHERE code=? AND active=1').bind(code).first();
  if (!s) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  const S = await getSettings(env);
  const frozen = s.frozen ? 1 : 0;
  // 🩺/🧪 حساب طبي: نُلبّيه من جدول clinics لنجلب أوقات العمل والسعر وحالة الفتح
  let clinic = null;
  if (s.kind === 'doctor' || s.kind === 'lab') {
    clinic = await env.DB.prepare('SELECT id,hours,price,open FROM clinics WHERE code=?').bind(s.code).first();
  }
  const specLabel = s.specialization
    ? (s.kind === 'lab' ? (LAB_TESTS[s.specialization] || s.specialization)
      : s.kind === 'doctor' ? (MED_SPECIALTIES[s.specialization] || s.specialization)
      : (SHOP_SPECIALIZATIONS[s.specialization] || s.specialization))
    : null;
  return json({
    account: {
      code: s.code, kind: s.kind, prefix: s.prefix, name: s.name, phone: s.phone,
      area: s.area || null, street: s.street || null, lat: s.lat, lng: s.lng,
      specialization: specLabel,
      is_clinic: (s.kind === 'doctor' || s.kind === 'lab') ? 1 : 0,
      hours: clinic ? (clinic.hours || null) : null,
      price: clinic ? Math.max(0, Math.floor(num(clinic.price, 0))) : 0,
      open: clinic ? (clinic.open ? 1 : 0) : 0,
      frozen, frozen_reason: s.frozen_reason || '', created_at: s.created_at
    },
    frozen,
    subs: subsPayload(S)
  });
}

// بطاقة باقات الاشتراك العامة (تُستعمل داخل بوابات الشركاء وصفحة السوق)
async function subsPublic(req, env) {
  const S = await getSettings(env);
  return json(subsPayload(S));
}

// 🛡️ قائمة «الشركاء والحسابات المسجّلة» (لوحة الإدارة): التسجيلات الذاتية + محلات SHP
async function adminSignups(env) {
  const signups = (await env.DB.prepare('SELECT * FROM partner_signups ORDER BY id DESC LIMIT 400').all()).results || [];
  const shops = (await env.DB.prepare('SELECT id,ref,name,area,owner_name,phone,specialization,frozen,frozen_reason,active,is_vip,logo_file_id,shop_lat,shop_lng FROM go_partners ORDER BY id DESC LIMIT 300').all()).results || [];
  const S = await getSettings(env);
  return json({ signups, shops, specializations: SHOP_SPECIALIZATIONS, subs: subsPayload(S) });
}

// ❄️ تجميد الحساب / ✅ إعادة تفعيله — لنوعي الحسابات (تسجيل ذاتي · محل SHP) مع مزامنة الحالتين
async function adminSignupFreeze(req, env, kind, id) {
  const b = await req.json().catch(() => ({}));
  const frozen = b.frozen ? 1 : 0;
  const reason = String(b.reason || '').trim().slice(0, 160) || null;
  if (kind === 'go') {
    const row = await env.DB.prepare('SELECT id, ref FROM go_partners WHERE id=?').bind(id).first();
    if (!row) throw bad('الحساب غير موجود', 404);
    await env.DB.prepare('UPDATE go_partners SET frozen=?, frozen_reason=? WHERE id=?').bind(frozen, reason, id).run();
    if (row.ref) await env.DB.prepare('UPDATE partner_signups SET frozen=?, frozen_reason=? WHERE code=?').bind(frozen, reason, row.ref).run();
    return json({ ok: true, frozen });
  }
  const row = await env.DB.prepare('SELECT id, code, prefix FROM partner_signups WHERE id=?').bind(id).first();
  if (!row) throw bad('الحساب غير موجود', 404);
  await env.DB.prepare('UPDATE partner_signups SET frozen=?, frozen_reason=? WHERE id=?').bind(frozen, reason, id).run();
  if (row.prefix === 'SHP') await env.DB.prepare('UPDATE go_partners SET frozen=?, frozen_reason=? WHERE ref=?').bind(frozen, reason, row.code).run();
  return json({ ok: true, frozen });
}

// 🔑 استرجاع الكود المنسي — يكتب الشريك رقم هاتفه فتُنبَّه الإدارة فوراً مع بياناته وكوده الحقيقي
async function partnerRecover(req, env) {
  if (!(await limit(env, 'recv:' + ipOf(req), 12, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b } = await parseBody(req);
  const phone = normPhone(b.phone);
  if (!phone) throw bad('اكتب رقم هاتفك المسجّل بشكل صحيح');
  const s = await env.DB.prepare('SELECT * FROM partner_signups WHERE phone=? AND active=1 ORDER BY id DESC').bind(phone).first();
  const shop = s ? null : await env.DB.prepare('SELECT * FROM go_partners WHERE phone=? ORDER BY id DESC').bind(phone).first();
  const row = s || shop || null;
  const code = row ? (s ? s.code : row.ref) : null;
  const kind = s ? s.kind : (shop ? 'shop' : null);
  const name = row ? (s ? row.name : (row.owner_name || row.name)) : null;
  const spec = row && row.specialization ? (SHOP_SPECIALIZATIONS[row.specialization] || row.specialization) : null;
  await env.DB.prepare(
    'INSERT INTO code_recovery_requests(phone,code,name,kind,specialization,matched,handled,created_at) VALUES(?,?,?,?,?,?,0,?)'
  ).bind(phone, code, name, kind, spec, row ? 1 : 0, now()).run();
  const kindLabel = kind ? ((ACTIVITY_BY_KIND[kind] || {}).label || kind) : null;
  await botSend(env, 'admin',
    `⚠️ <b>تنبيه: شريك أخطأ في الكود وطلب استرجاعه</b>\n👤 الشريك: <b>${esc(name || 'غير معروف')}</b>${kindLabel ? '\n🧩 النشاط: ' + esc(kindLabel) : ''}${spec ? '\n🏷 التخصص: ' + esc(spec) : ''}\n📞 الهاتف: ${intl(phone)}\n🔑 الكود المسجّل: <b>${esc(code || 'غير موجود — تحقّق يدوياً')}</b>`);
  return json({ ok: true, matched: row ? 1 : 0 });
}

// 🛡️ قائمة طلبات استرجاع الكود غير المُعالَجة (لوحة الإدارة)
async function adminRecoveries(env) {
  const rows = (await env.DB.prepare('SELECT * FROM code_recovery_requests WHERE handled=0 ORDER BY id DESC LIMIT 60').all()).results || [];
  return json({ recoveries: rows });
}

// ✅ تعليم طلب استرجاع كمُعالَج بعد إرسال الكود للشريك
async function adminRecoveryHandled(req, env, id) {
  await env.DB.prepare('UPDATE code_recovery_requests SET handled=1 WHERE id=?').bind(id).run();
  return json({ ok: true });
}

// =====================================================================
//  🩺 منظومة الأطباء ومخابر التحاليل الطبية (رونديفو ذكي — Smart Clinic Queue)
//  العيادات/المخابر · أدوار المرضى بالتذكرة والـQR · التنازل وتبديل الدور ·
//  ضمان العربون بـ رصيد Go (يُفعّله المدير العام) · الحظر التلقائي للمتغيّب
// =====================================================================
const CLINIC_CODE = /^(DOC|LAB)-[0-9A-F]{4}$/;
const clinicToday = () => algiers(now()).date;
const clinicIsLab = kind => kind === 'lab';
// 🏷 اسم التخصص المعروض حسب النوع (طبيب = تخصص طبي · مخبر = نوع تحاليل)
const clinicSpecLabel = (kind, spec) => clinicIsLab(kind)
  ? (LAB_TESTS[spec] || '🧪 تحاليل طبية')
  : (MED_SPECIALTIES[spec] || '🩺 طب عام');
// توليد كود فريد لطبيب/مخبر يُنشَأ يدوياً من لوحة المدير
async function genClinicCode(env, prefix) {
  for (let i = 0; i < 15; i++) {
    const c = prefix + '-' + randHex(2).toUpperCase();
    if (!(await env.DB.prepare('SELECT 1 AS x FROM clinics WHERE code=?').bind(c).first())) return c;
  }
  return prefix + '-' + randHex(3).toUpperCase();
}
// 🎫 شكل تذكرة الدور المُرسَل للواجهات
const clinicQueueRow = r => ({
  id: r.id, ticket_no: r.ticket_no, name: r.patient_name, phone: r.patient_phone,
  status: r.status, source: r.source || 'app', qr: r.qr, note: r.note || '',
  deposit_dzd: r.deposit_dzd || 0, deposit_status: r.deposit_status || 'none',
  clinic_dues_dzd: r.clinic_dues_dzd || 0, created_at: r.created_at, called_at: r.called_at,
  on_the_way: r.on_the_way ? 1 : 0, on_the_way_at: r.on_the_way_at || null
});
// عدد المرضى المنتظرين قبل رقم دوري في نفس العيادة واليوم
async function clinicAhead(env, clinicId, day, ticketNo) {
  const r = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM clinic_queue WHERE clinic_id=? AND day=? AND status='waiting' AND ticket_no<?"
  ).bind(clinicId, day, ticketNo).first();
  return r ? r.n : 0;
}
// 🎯 قاعدة مراقبة جدّية المريض: تمييز وإلغاء دور الغائب تلقائياً (auto_skipped) + إرجاع العربون
const CLINIC_LEFT_GRACE = 15;  // 🚪 مهلة السماح العابرة بعد مغادرة الصفحة (ثانية)
const CLINIC_ALERT_WINDOW = 60; // ⏱ عدّاد الدقيقة عند بقاء مريض واحد (ثانية)
// إلغاء دور مريض غائب تلقائياً (يُرجِع العربون لأنه إلغاء تلقائي لا تغيّب متعمّد)
async function clinicAutoSkipRow(env, t, tt) {
  let depStatus = t.deposit_status || 'none';
  if (t.deposit_status === 'held' && t.deposit_dzd > 0 && t.patient_phone) {
    try {
      await goWalletDebit(env, t.patient_phone, -t.deposit_dzd, 'إرجاع عربون موعد طبي — إلغاء تلقائي لمغادرة الدور ' + t.clinic_code);
      depStatus = 'refunded';
    } catch { }
  }
  await env.DB.prepare("UPDATE clinic_queue SET status='auto_skipped', deposit_status=?, closed_at=? WHERE id=? AND status='waiting'")
    .bind(depStatus, tt, t.id).run();
}
// 🧹 فحص عيادة/مخبر واحد: إلغاء أدوار من غادر صفحة المتابعة > 15 ثانية، ومن انتهى عدّاد دقيقته دون ضغط الزرّ
async function clinicSweepClinic(env, clinicId, day) {
  const tt = now();
  const stale = (await env.DB.prepare(
    `SELECT * FROM clinic_queue WHERE clinic_id=? AND day=? AND status='waiting' AND on_the_way=0 AND
      ((last_seen_at IS NOT NULL AND (? - last_seen_at) > ?) OR (left_at IS NOT NULL AND (? - left_at) > ?) OR (alert_deadline IS NOT NULL AND alert_deadline>0 AND ? > alert_deadline))`
  ).bind(clinicId, day, tt, CLINIC_LEFT_GRACE, tt, CLINIC_LEFT_GRACE, tt).all()).results || [];
  for (const t of stale) await clinicAutoSkipRow(env, t, tt);
  return stale.length;
}
// 🧹 فحص كل العيادات/المخابر اليوم (يُستدعى دورياً عبر الـ Cron كل دقيقة)
async function clinicSweepAll(env) {
  const tt = now(), day = clinicToday();
  const stale = (await env.DB.prepare(
    `SELECT * FROM clinic_queue WHERE day=? AND status='waiting' AND on_the_way=0 AND
      ((last_seen_at IS NOT NULL AND (? - last_seen_at) > ?) OR (left_at IS NOT NULL AND (? - left_at) > ?) OR (alert_deadline IS NOT NULL AND alert_deadline>0 AND ? > alert_deadline))`
  ).bind(day, tt, CLINIC_LEFT_GRACE, tt, CLINIC_LEFT_GRACE, tt).all()).results || [];
  for (const t of stale) await clinicAutoSkipRow(env, t, tt);
  return stale.length;
}
// ⏱ ضبط/تصفير عدّاد الدقيقة (60 ثانية) عند بقاء مريض واحد قبلك
async function clinicSyncAlert(env, t, ahead) {
  const has = num(t.alert_deadline, 0) > 0;
  if (t.status !== 'waiting' || t.on_the_way) {
    if (has) await env.DB.prepare('UPDATE clinic_queue SET alert_deadline=0 WHERE id=?').bind(t.id).run();
    return 0;
  }
  if (ahead === 1) {
    if (!has) {
      const dl = now() + CLINIC_ALERT_WINDOW;
      await env.DB.prepare('UPDATE clinic_queue SET alert_deadline=? WHERE id=?').bind(dl, t.id).run();
      return dl;
    }
    return t.alert_deadline;
  }
  if (has) await env.DB.prepare('UPDATE clinic_queue SET alert_deadline=0 WHERE id=?').bind(t.id).run();
  return 0;
}
// 🩺/🧪 قائمة الأطباء والعيادات + مخابر التحاليل (للزوّار — /api/clinics)
async function clinicsPublic(env) {
  const rows = (await env.DB.prepare(
    'SELECT id,kind,code,name,phone,specialty,hours,price,lat,lng,open FROM clinics WHERE active=1 AND frozen=0 ORDER BY open DESC, name'
  ).all()).results || [];
  const S = await getSettings(env);
  const items = rows.map(c => ({
    id: c.id, kind: c.kind, code: c.code, name: c.name, phone: c.phone || null,
    specialty: c.specialty || null, specialty_label: clinicSpecLabel(c.kind, c.specialty),
    hours: c.hours || null, price: Math.max(0, Math.floor(num(c.price, 0))),
    lat: c.lat, lng: c.lng, maps: (c.lat != null && c.lng != null) ? gmaps(c.lat, c.lng) : null,
    open: c.open ? 1 : 0
  }));
  return json({
    doctors: items.filter(x => !clinicIsLab(x.kind)),
    labs: items.filter(x => clinicIsLab(x.kind)),
    specialties: Object.entries(MED_SPECIALTIES).map(([key, label]) => ({ key, label })),
    lab_tests: Object.entries(LAB_TESTS).map(([key, label]) => ({ key, label })),
    deposit: { enabled: num(S.clinic_deposit_enabled) ? 1 : 0, dzd: Math.max(0, Math.floor(num(S.clinic_deposit_dzd, 100))) }
  });
}
// 🎫 حجز دور عند طبيب/مخبر (POST /api/clinics/book) — مع ضمان العربون إن كان مفعّلاً
async function clinicBook(req, env) {
  if (!(await limit(env, 'clb:' + ipOf(req), 8, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b } = await parseBody(req);
  const code = String(b.code || '').trim().toUpperCase();
  if (!CLINIC_CODE.test(code)) throw bad('اختر العيادة أو المخبر');
  const c = await env.DB.prepare('SELECT * FROM clinics WHERE code=? AND active=1').bind(code).first();
  if (!c) throw bad('العيادة/المخبر غير متاح حالياً', 404);
  if (c.frozen) throw bad('هذا الحساب موقوف مؤقتاً من الإدارة', 403);
  const name = String(b.name || '').trim().slice(0, 80);
  if (name.length < 3) throw bad('اكتب اسم المريض ولقبه');
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم الهاتف غير صالح');
  await blockGuard(env, phone); // 🚫 لا يسمح بالمحظورين
  const S = await getSettings(env);
  const today = clinicToday();
  // 💳 ضمان العربون بـ رصيد Go (يُفعّله المدير العام من لوحة الإدارة)
  const depOn = num(S.clinic_deposit_enabled) ? 1 : 0;
  const depAmt = Math.max(0, Math.floor(num(S.clinic_deposit_dzd, 100)));
  let depHeld = 0, depStatus = 'none';
  if (depOn && depAmt > 0) {
    const w = await env.DB.prepare('SELECT balance_dzd, held_dzd FROM customers WHERE phone=?').bind(phone).first();
    const avail = w ? (num(w.balance_dzd) - num(w.held_dzd)) : 0;
    if (avail < depAmt) throw bad(`رصيد Go غير كافٍ لتأكيد الموعد — يتطلّب عربوناً ${depAmt} دج. اشحن رصيدك من محل Theniet Go ثم أعد المحاولة.`, 402);
    if (!(await goWalletDebit(env, phone, depAmt, 'عرّبون موعد طبي — ' + code))) throw bad('تعذّر خصم العربون من رصيد Go', 402);
    depHeld = depAmt; depStatus = 'held';
  }
  // 🔢 إصدار رقم الدور (يتصفّر كل يوم بتوقيت الجزائر)
  if (c.queue_day !== today) await env.DB.prepare('UPDATE clinics SET queue_seq=0, queue_day=?, now_no=0 WHERE id=?').bind(today, c.id).run();
  const seqRow = await env.DB.prepare('UPDATE clinics SET queue_seq=queue_seq+1 WHERE id=? RETURNING queue_seq').bind(c.id).first();
  const ticket = seqRow ? seqRow.queue_seq : 1;
  const qr = code + '-' + randHex(5).toUpperCase();
  await env.DB.prepare(
    `INSERT INTO clinic_queue(clinic_id,clinic_code,patient_name,patient_phone,ticket_no,day,qr,status,deposit_dzd,deposit_status,source,note,created_at)
     VALUES(?,?,?,?,?,?,?,'waiting',?,?,?,?,?)`
  ).bind(c.id, code, name, phone, ticket, today, qr, depHeld, depStatus, 'app', String(b.note || '').trim().slice(0, 200) || null, now()).run();
  const ahead = await clinicAhead(env, c.id, today, ticket);
  const nowNo = c.queue_day === today ? (c.now_no || 0) : 0;
  await botSend(env, 'admin',
    `🩺 <b>حجز دور جديد — ${esc(clinicIsLab(c.kind) ? 'مخبر تحاليل' : 'طبيب/عيادة')}</b>\n🏥 ${esc(c.name)} (${esc(code)})\n👤 ${esc(name)} — ${intl(phone)}\n🎫 رقم الدور: <b>${ticket}</b>${depHeld ? `\n💰 عربون محفوظ: ${money(depHeld)}` : ''}`).catch(() => {});
  return json({
    ok: true,
    ticket: {
      qr, ticket_no: ticket, now_no: nowNo, ahead, status: 'waiting',
      clinic: { code, name: c.name, kind: c.kind, specialty_label: clinicSpecLabel(c.kind, c.specialty), hours: c.hours || null, price: Math.max(0, Math.floor(num(c.price, 0))), lat: c.lat, lng: c.lng, maps: (c.lat != null && c.lng != null) ? gmaps(c.lat, c.lng) : null },
      patient: { name, phone },
      deposit: { dzd: depHeld, status: depStatus }
    }
  }, 201);
}
// 🔎 متابعة تذكرة المريض الحيّة (GET /api/clinics/ticket?qr=) — رقم الدور والرقم الحالي و«بقي قبلك»
async function clinicTicket(env, qr) {
  qr = String(qr || '').trim().toUpperCase();
  if (!qr) throw bad('رمز التذكرة مفقود');
  let t = await env.DB.prepare('SELECT * FROM clinic_queue WHERE qr=?').bind(qr).first();
  if (!t) throw bad('تذكرة غير موجودة', 404);
  // 🧹 فحص جدّية الطابور (إلغاء دور الغائبين) قبل حساب «بقي قبلك»
  await clinicSweepClinic(env, t.clinic_id, t.day);
  t = await env.DB.prepare('SELECT * FROM clinic_queue WHERE id=?').bind(t.id).first();
  const c = await env.DB.prepare('SELECT * FROM clinics WHERE id=?').bind(t.clinic_id).first();
  const today = clinicToday();
  const nowNo = (c && c.queue_day === today) ? (c.now_no || 0) : 0;
  const ahead = t.status === 'waiting' ? await clinicAhead(env, t.clinic_id, t.day, t.ticket_no) : 0;
  // ⏱ عدّاد الدقيقة (60 ثانية) عند بقاء مريض واحد قبلك
  const alertDeadline = await clinicSyncAlert(env, t, ahead);
  // 🔄 طلبات تبديل الدور: الواردة إليّ (لموافقتي) والصادرة مني
  const sw = await env.DB.prepare(
    "SELECT * FROM clinic_swaps WHERE status='pending' AND (requester_qr=? OR target_qr=?) ORDER BY id DESC LIMIT 1"
  ).bind(qr, qr).first();
  let swap_incoming = null, swap_outgoing = null;
  if (sw && sw.target_qr === qr) {
    const from = await env.DB.prepare('SELECT ticket_no, patient_name FROM clinic_queue WHERE qr=?').bind(sw.requester_qr).first();
    swap_incoming = { id: sw.id, from_ticket: from ? from.ticket_no : null, from_name: from ? from.patient_name : '' };
  } else if (sw) {
    swap_outgoing = { id: sw.id, status: sw.status };
  }
  return json({
    ticket: clinicQueueRow(t),
    clinic: c ? { code: c.code, name: c.name, kind: c.kind, specialty_label: clinicSpecLabel(c.kind, c.specialty), hours: c.hours || null, price: Math.max(0, Math.floor(num(c.price, 0))), open: c.open ? 1 : 0, lat: c.lat, lng: c.lng, maps: (c.lat != null && c.lng != null) ? gmaps(c.lat, c.lng) : null } : null,
    now_no: nowNo, ahead, swap_incoming, swap_outgoing,
    on_the_way: t.on_the_way ? 1 : 0,
    alert_deadline: alertDeadline, alert_window: CLINIC_ALERT_WINDOW,
    server_now: now()
  });
}
// 🏳️ تنازل المريض عن دوره قبل الموعد (POST /api/clinics/cancel) — يُرجِع العربون إن كان محفوظاً
async function clinicCancel(req, env) {
  const { b } = await parseBody(req);
  const qr = String(b.qr || '').trim().toUpperCase();
  const t = await env.DB.prepare('SELECT * FROM clinic_queue WHERE qr=?').bind(qr).first();
  if (!t) throw bad('تذكرة غير موجودة', 404);
  if (['done', 'noshow', 'cancelled', 'auto_skipped'].includes(t.status)) throw bad('لا يمكن التنازل — التذكرة مغلقة مسبقاً');
  const tt = now();
  let refunded = 0;
  if (t.deposit_status === 'held' && t.deposit_dzd > 0 && t.patient_phone) {
    await goWalletDebit(env, t.patient_phone, -t.deposit_dzd, 'إرجاع عربون موعد طبي — تنازل عن ' + t.clinic_code);
    refunded = t.deposit_dzd;
  }
  await env.DB.prepare(
    "UPDATE clinic_queue SET status='cancelled', deposit_status=CASE WHEN deposit_status='held' THEN 'refunded' ELSE deposit_status END, closed_at=? WHERE id=?"
  ).bind(tt, t.id).run();
  // إلغاء أي طلب تبديل معلّق يخصّني
  await env.DB.prepare("UPDATE clinic_swaps SET status='cancelled', decided_at=? WHERE status='pending' AND (requester_qr=? OR target_qr=?)").bind(tt, qr, qr).run();
  return json({ ok: true, refunded });
}
// 🔄 طلب تبديل الدور مع المريض الذي قبلي (POST /api/clinics/swap) — يُنفَّذ تلقائياً عند موافقة السابق
async function clinicSwap(req, env) {
  const { b } = await parseBody(req);
  const qr = String(b.qr || '').trim().toUpperCase();
  const t = await env.DB.prepare('SELECT * FROM clinic_queue WHERE qr=?').bind(qr).first();
  if (!t) throw bad('تذكرة غير موجودة', 404);
  if (t.status !== 'waiting') throw bad('لا يمكن طلب التبديل — دورك لم يعد في الانتظار');
  const prev = await env.DB.prepare(
    "SELECT * FROM clinic_queue WHERE clinic_id=? AND day=? AND status='waiting' AND ticket_no<? ORDER BY ticket_no DESC LIMIT 1"
  ).bind(t.clinic_id, t.day, t.ticket_no).first();
  if (!prev) throw bad('لا يوجد مريض قبلك لتبديل الدور معه');
  const tt = now();
  await env.DB.prepare("UPDATE clinic_swaps SET status='cancelled', decided_at=? WHERE status='pending' AND (requester_qr=? OR target_qr=?)").bind(tt, qr, qr).run();
  await env.DB.prepare('INSERT INTO clinic_swaps(clinic_id,day,requester_qr,target_qr,status,created_at) VALUES(?,?,?,?,\'pending\',?)')
    .bind(t.clinic_id, t.day, qr, prev.qr, tt).run();
  return json({ ok: true, target: { ticket_no: prev.ticket_no, name: prev.patient_name } });
}
// ✅ موافقة المريض السابق على التبديل → تبديل رقمَي الدور فوراً (POST /api/clinics/swap/decide)
async function clinicSwapDecide(req, env) {
  const { b } = await parseBody(req);
  const qr = String(b.qr || '').trim().toUpperCase();
  const approve = String(b.action || '') === 'approve';
  const sw = await env.DB.prepare("SELECT * FROM clinic_swaps WHERE target_qr=? AND status='pending' ORDER BY id DESC LIMIT 1").bind(qr).first();
  if (!sw) throw bad('لا يوجد طلب تبديل بانتظار موافقتك', 404);
  const tgt = await env.DB.prepare('SELECT * FROM clinic_queue WHERE qr=?').bind(sw.target_qr).first();
  const reqq = await env.DB.prepare('SELECT * FROM clinic_queue WHERE qr=?').bind(sw.requester_qr).first();
  const tt = now();
  let swapped = 0;
  if (approve && tgt && reqq && tgt.status === 'waiting' && reqq.status === 'waiting') {
    await env.DB.batch([
      env.DB.prepare('UPDATE clinic_queue SET ticket_no=? WHERE id=?').bind(reqq.ticket_no, tgt.id),
      env.DB.prepare('UPDATE clinic_queue SET ticket_no=? WHERE id=?').bind(tgt.ticket_no, reqq.id)
    ]);
    swapped = 1;
  } else if (!approve) {
    await env.DB.prepare('UPDATE clinic_swaps SET status=?, decided_at=? WHERE id=?').bind('rejected', tt, sw.id).run();
    return json({ ok: true, swapped: 0 });
  }
  await env.DB.prepare('UPDATE clinic_swaps SET status=?, decided_at=? WHERE id=?').bind('done', tt, sw.id).run();
  return json({ ok: true, swapped });
}
// 🩺/🧪 لوحة الطبيب/المخبر بالكود (POST /api/clinic/panel) — الحساب + طابور اليوم + إعداد العربون
async function clinicPanel(req, env) {
  if (!(await limit(env, 'clp:' + ipOf(req), 40, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!CLINIC_CODE.test(code)) throw bad('اكتب كودك بالشكل الصحيح (مثال: DOC-1A2B)');
  const c = await env.DB.prepare('SELECT * FROM clinics WHERE code=? AND active=1').bind(code).first();
  if (!c) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  const today = clinicToday();
  // 🧹 فحص جدّية الطابور قبل عرض اللوحة (إلغاء دور الغائبين تلقائياً)
  await clinicSweepClinic(env, c.id, today);
  const nowNo = c.queue_day === today ? (c.now_no || 0) : 0;
  const rows = (await env.DB.prepare('SELECT * FROM clinic_queue WHERE clinic_id=? AND day=? ORDER BY ticket_no').bind(c.id, today).all()).results || [];
  const S = await getSettings(env);
  const base = String(S.site_url || '').replace(/\/+$/, '');
  return json({
    account: {
      id: c.id, kind: c.kind, code: c.code, name: c.name, phone: c.phone || null, specialty: c.specialty || null,
      specialty_label: clinicSpecLabel(c.kind, c.specialty), hours: c.hours || null, price: Math.max(0, Math.floor(num(c.price, 0))),
      lat: c.lat, lng: c.lng, open: c.open ? 1 : 0, frozen: c.frozen ? 1 : 0, frozen_reason: c.frozen_reason || ''
    },
    day: today, now_no: nowNo, total: rows.length,
    queue: rows.map(clinicQueueRow),
    deposit: { enabled: num(S.clinic_deposit_enabled) ? 1 : 0, dzd: Math.max(0, Math.floor(num(S.clinic_deposit_dzd, 100))), commission_pct: Math.max(0, Math.floor(num(S.clinic_deposit_commission_pct, 10))) },
    follow_base: base ? (base + '/clinics.html?t=') : '/clinics.html?t='
  });
}
// 🟢/🔴 تبديل حالة العيادة/المخبر مفتوح/مغلق (POST /api/clinic/open)
async function clinicOpenToggle(req, env) {
  const { b } = await parseBody(req);
  const code = String(b.code || '').trim().toUpperCase();
  const c = await env.DB.prepare('SELECT id FROM clinics WHERE code=? AND active=1').bind(code).first();
  if (!c) throw bad('كود غير صالح', 404);
  const open = b.open ? 1 : 0;
  await env.DB.prepare('UPDATE clinics SET open=?, updated_at=? WHERE id=?').bind(open, now(), c.id).run();
  return json({ ok: true, open });
}
// 📢 نداء المريض التالي (POST /api/clinic/next) — يُغلق الحالي (ويُصفّي عربونه) ثم ينادي التالي
async function clinicCallNext(req, env) {
  const { b } = await parseBody(req);
  const code = String(b.code || '').trim().toUpperCase();
  const c = await env.DB.prepare('SELECT * FROM clinics WHERE code=? AND active=1').bind(code).first();
  if (!c) throw bad('كود صالح غير موجود', 404);
  const today = clinicToday();
  const S = await getSettings(env);
  const tt = now();
  // إغلاق أي مريض قيد الخدمة حالياً وتصفية عربونه (حضر وكُشف → يُخصم من السعر الإجمالي)
  const cur = await env.DB.prepare("SELECT * FROM clinic_queue WHERE clinic_id=? AND day=? AND status='serving'").bind(c.id, today).first();
  if (cur) {
    if (cur.deposit_status === 'held' && cur.deposit_dzd > 0) {
      const dep = Math.max(0, Math.floor(num(cur.deposit_dzd, 0)));
      const pct = Math.max(0, Math.min(100, Math.floor(num(S.clinic_deposit_commission_pct, 10))));
      const comm = Math.round(dep * pct / 100);
      const remaining = Math.max(0, Math.floor(num(c.price, 0)) - dep);
      await env.DB.prepare("UPDATE clinic_queue SET deposit_status='settled_visit', deposit_commission_dzd=?, clinic_dues_dzd=?, customer_remaining_dzd=?, deposit_decided_at=? WHERE id=?")
        .bind(comm, dep - comm, remaining, tt, cur.id).run();
    }
    await env.DB.prepare("UPDATE clinic_queue SET status='done', closed_at=? WHERE id=?").bind(tt, cur.id).run();
  }
  const nxt = await env.DB.prepare("SELECT * FROM clinic_queue WHERE clinic_id=? AND day=? AND status='waiting' ORDER BY ticket_no ASC LIMIT 1").bind(c.id, today).first();
  if (!nxt) {
    await env.DB.prepare('UPDATE clinics SET now_no=0 WHERE id=?').bind(c.id).run();
    return json({ ok: true, serving: null, done: cur ? clinicQueueRow({ ...cur, status: 'done' }) : null });
  }
  await env.DB.prepare("UPDATE clinic_queue SET status='serving', called_at=? WHERE id=?").bind(tt, nxt.id).run();
  await env.DB.prepare('UPDATE clinics SET now_no=?, queue_day=? WHERE id=?').bind(nxt.ticket_no, today, c.id).run();
  await botSend(env, 'admin', `📢 <b>نداء المريض التالي</b> — ${esc(c.name)} (${esc(code)})\n🎫 الرقم الحالي: <b>${nxt.ticket_no}</b> — ${esc(nxt.patient_name)}`).catch(() => {});
  return json({ ok: true, serving: clinicQueueRow({ ...nxt, status: 'serving' }) });
}
// ⏭️ تخطّي متغيّب No-Show (POST /api/clinic/noshow) — العربون تعويض كامل للعيادة + حظر تلقائي
async function clinicNoShow(req, env) {
  const { b } = await parseBody(req);
  const code = String(b.code || '').trim().toUpperCase();
  const c = await env.DB.prepare('SELECT * FROM clinics WHERE code=? AND active=1').bind(code).first();
  if (!c) throw bad('كود صالح غير موجود', 404);
  const t = await env.DB.prepare('SELECT * FROM clinic_queue WHERE id=? AND clinic_id=?').bind(Number(b.id), c.id).first();
  if (!t) throw bad('التذكرة غير موجودة', 404);
  if (['done', 'noshow', 'cancelled', 'auto_skipped'].includes(t.status)) throw bad('التذكرة مغلقة مسبقاً');
  const S = await getSettings(env);
  const tt = now();
  let forfeited = 0;
  if (t.deposit_status === 'held' && t.deposit_dzd > 0) {
    const dep = Math.max(0, Math.floor(num(t.deposit_dzd, 0)));
    const pct = Math.max(0, Math.min(100, Math.floor(num(S.clinic_deposit_commission_pct, 10))));
    const comm = Math.round(dep * pct / 100);
    await env.DB.prepare("UPDATE clinic_queue SET deposit_status='forfeited', deposit_commission_dzd=?, clinic_dues_dzd=?, customer_remaining_dzd=0, deposit_decided_at=? WHERE id=?")
      .bind(comm, dep - comm, tt, t.id).run();
    forfeited = dep;
  } else {
    await env.DB.prepare("UPDATE clinic_queue SET deposit_status='forfeited', deposit_decided_at=? WHERE id=?").bind(tt, t.id).run();
  }
  await env.DB.prepare("UPDATE clinic_queue SET status='noshow', closed_at=? WHERE id=?").bind(tt, t.id).run();
  // 🚫 الحماية المجانية: الحظر التلقائي لأي رقم يتغيّب دون تنازل مسبق (في الوضع المدفوع يكفي تغيّب واحد)
  let blocked = 0;
  const phone = normPhone(t.patient_phone);
  if (phone) {
    const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM clinic_queue WHERE patient_phone=? AND status='noshow'").bind(phone).first()).n;
    const threshold = num(S.clinic_deposit_enabled) ? 1 : 2;
    if (n >= threshold) {
      await env.DB.prepare(
        `INSERT INTO blocked_users(phone,reason,section,ref,active,created_at,updated_at) VALUES(?,?,?,?,1,?,?)
         ON CONFLICT(phone) DO UPDATE SET reason=excluded.reason, section=excluded.section, ref=excluded.ref, active=1, updated_at=excluded.updated_at`
      ).bind(phone, 'إخلاف موعد طبي محجوز دون تنازل مسبق', 'clinic', code, tt, tt).run();
      blocked = 1;
    }
  }
  await botSend(env, 'admin', [
    `⏭️ <b>تخطّي متغيّب — ${esc(c.name)} (${esc(code)})</b>`,
    `👤 ${esc(t.patient_name)}${phone ? ' — ' + intl(phone) : ''}`,
    `🎫 رقم الدور: ${t.ticket_no}`,
    forfeited ? `💰 العربون تعويض مستحق للعيادة/المخبر في المقر: ${money(forfeited)}` : '🟢 الوضع المجاني — بلا عربون',
    blocked ? '🚫 حُظر الرقم تلقائياً (تغيّب دون تنازل مسبق).' : ''
  ].filter(Boolean).join('\n')).catch(() => {});
  return json({ ok: true, forfeited, blocked });
}
// 🧾 تسجيل مريض حضر للعيادة بدون منصة + توليد تذكرة QR (POST /api/clinic/walkin)
async function clinicWalkin(req, env) {
  const { b } = await parseBody(req);
  const code = String(b.code || '').trim().toUpperCase();
  const c = await env.DB.prepare('SELECT * FROM clinics WHERE code=? AND active=1').bind(code).first();
  if (!c) throw bad('كود صالح غير موجود', 404);
  const name = String(b.name || '').trim().slice(0, 80);
  if (name.length < 2) throw bad('اكتب اسم المريض');
  const phone = normPhone(b.phone) || null;
  const today = clinicToday();
  if (c.queue_day !== today) await env.DB.prepare('UPDATE clinics SET queue_seq=0, queue_day=?, now_no=0 WHERE id=?').bind(today, c.id).run();
  const seqRow = await env.DB.prepare('UPDATE clinics SET queue_seq=queue_seq+1 WHERE id=? RETURNING queue_seq').bind(c.id).first();
  const ticket = seqRow ? seqRow.queue_seq : 1;
  const qr = code + '-' + randHex(5).toUpperCase();
  await env.DB.prepare(
    `INSERT INTO clinic_queue(clinic_id,clinic_code,patient_name,patient_phone,ticket_no,day,qr,status,deposit_dzd,deposit_status,source,created_at)
     VALUES(?,?,?,?,?,?,?,'waiting',0,'none','walkin',?)`
  ).bind(c.id, code, name, phone, ticket, today, qr, now()).run();
  return json({ ok: true, ticket: { qr, ticket_no: ticket, name, phone } }, 201);
}
// 📲 رابط متابعة الدور للواتساب/SMS (POST /api/clinic/notify)
async function clinicNotify(req, env) {
  const { b } = await parseBody(req);
  const code = String(b.code || '').trim().toUpperCase();
  const c = await env.DB.prepare('SELECT * FROM clinics WHERE code=? AND active=1').bind(code).first();
  if (!c) throw bad('كود صالح غير موجود', 404);
  const t = await env.DB.prepare('SELECT * FROM clinic_queue WHERE id=? AND clinic_id=?').bind(Number(b.id), c.id).first();
  if (!t) throw bad('التذكرة غير موجودة', 404);
  const S = await getSettings(env);
  const base = String(S.site_url || '').replace(/\/+$/, '');
  const link = (base || '') + '/clinics.html?t=' + encodeURIComponent(t.qr);
  const msg = `أهلاً ${t.patient_name} 👋\nمتابعة دورك عند ${c.name} عبر منصة Theniet Go:\n🔢 رقم دورك: ${t.ticket_no}\nتابع دورك وموقع العيادة مباشرة من الرابط:\n${link}`;
  const phone = normPhone(t.patient_phone);
  return json({
    ok: true, link, message: msg,
    wa: phone ? waLink(phone, msg) : null,
    sms: phone ? ('sms:' + intl(phone) + '?body=' + encodeURIComponent(msg)) : null
  });
}
// ⏱ نبضة البقاء (POST /api/clinic/hb) — تُرسَل كل 5 ثوانٍ طالما صفحة المريض مفتوحة
async function clinicHeartbeat(req, env) {
  const { b } = await parseBody(req);
  const qr = String(b.qr || '').trim().toUpperCase();
  if (!qr) throw bad('رمز التذكرة مفقود');
  const t = await env.DB.prepare('SELECT * FROM clinic_queue WHERE qr=?').bind(qr).first();
  if (!t) throw bad('تذكرة غير موجودة', 404);
  const tt = now();
  // ✅ تحديث نبضة البقاء + إزالة إشعار المغادرة (عاد المريض خلال المهلة)
  await env.DB.prepare('UPDATE clinic_queue SET last_seen_at=?, left_at=NULL WHERE id=?').bind(tt, t.id).run();
  // 🧹 فحص جدّية الطابور (إلغاء دور الغائبين) + ضبط عدّاد الدقيقة
  await clinicSweepClinic(env, t.clinic_id, t.day);
  const fresh = await env.DB.prepare('SELECT * FROM clinic_queue WHERE id=?').bind(t.id).first();
  const c = await env.DB.prepare('SELECT now_no, queue_day FROM clinics WHERE id=?').bind(t.clinic_id).first();
  const today = clinicToday();
  const nowNo = (c && c.queue_day === today) ? (c.now_no || 0) : 0;
  const ahead = fresh.status === 'waiting' ? await clinicAhead(env, fresh.clinic_id, fresh.day, fresh.ticket_no) : 0;
  const alertDeadline = await clinicSyncAlert(env, fresh, ahead);
  return json({
    ok: true, status: fresh.status, ahead, now_no: nowNo,
    on_the_way: fresh.on_the_way ? 1 : 0,
    alert_deadline: alertDeadline, alert_window: CLINIC_ALERT_WINDOW, server_now: now()
  });
}
// 🚪 إشعار مغادرة فوري (POST /api/clinic/left) — يُرسَل عبر navigator.sendBeacon وقد يصل نصّاً خاماً
async function clinicLeft(req, env) {
  let qr = '';
  try {
    const txt = await req.text();
    try { const j = JSON.parse(txt); qr = String((j && j.qr) || ''); } catch { qr = String(txt || ''); }
  } catch { }
  qr = qr.trim().toUpperCase();
  if (qr) {
    await env.DB.prepare("UPDATE clinic_queue SET left_at=? WHERE qr=? AND status='waiting'").bind(now(), qr).run();
  }
  return json({ ok: true });
}
// 🗺️ تأكيد «أنا في الطريق للعيادة» مع التقاط GPS (POST /api/clinic/ontheway) — يُعفي من شرط البقاء في الصفحة
async function clinicOnTheWay(req, env) {
  const { b } = await parseBody(req);
  const qr = String(b.qr || '').trim().toUpperCase();
  if (!qr) throw bad('رمز التذكرة مفقود');
  const t = await env.DB.prepare('SELECT * FROM clinic_queue WHERE qr=?').bind(qr).first();
  if (!t) throw bad('تذكرة غير موجودة', 404);
  if (t.status !== 'waiting') throw bad('دورك لم يعد في الانتظار');
  const lat = Number(b.lat), lng = Number(b.lng);
  const hasGps = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
  const tt = now();
  await env.DB.prepare(
    'UPDATE clinic_queue SET on_the_way=1, on_the_way_at=?, on_the_way_lat=?, on_the_way_lng=?, alert_deadline=0, last_seen_at=?, left_at=NULL WHERE id=?'
  ).bind(tt, hasGps ? lat : null, hasGps ? lng : null, tt, t.id).run();
  const c = await env.DB.prepare('SELECT * FROM clinics WHERE id=?').bind(t.clinic_id).first();
  const maps = (c && c.lat != null && c.lng != null)
    ? (hasGps ? `https://www.google.com/maps/dir/?api=1&origin=${lat},${lng}&destination=${c.lat},${c.lng}&travelmode=driving` : gmaps(c.lat, c.lng))
    : (hasGps ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` : null);
  await botSend(env, 'admin',
    `🚶 <b>المريض في الطريق للعيادة الآن</b>\n🏥 ${esc(c ? c.name : '')} (${esc(t.clinic_code)})\n👤 ${esc(t.patient_name)} — رقم الدور ${t.ticket_no}${hasGps ? `\n📍 موقعه: ${lat}, ${lng}` : ''}`).catch(() => {});
  return json({ ok: true, on_the_way: 1, maps, on_the_way_at: tt });
}
// 🛡️ لوحة المدير: قائمة/إنشاء/تعديل/حذف الأطباء والمخابر
async function adminClinics(req, env, url, id) {
  const method = req.method;
  if (id == null) {
    if (method === 'GET') {
      const rows = (await env.DB.prepare('SELECT * FROM clinics ORDER BY kind, id DESC LIMIT 500').all()).results || [];
      const S = await getSettings(env);
      return json({
        clinics: rows, med_specialties: MED_SPECIALTIES, lab_tests: LAB_TESTS,
        deposit: { enabled: num(S.clinic_deposit_enabled) ? 1 : 0, dzd: Math.max(0, Math.floor(num(S.clinic_deposit_dzd, 100))), commission_pct: Math.max(0, Math.floor(num(S.clinic_deposit_commission_pct, 10))) }
      });
    }
    if (method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const kind = b.kind === 'lab' ? 'lab' : 'doctor';
      const name = String(b.name || '').trim().slice(0, 80);
      if (name.length < 2) throw bad('اكتب اسم الطبيب/المخبر');
      const phone = normPhone(b.phone);
      const spec = kind === 'lab' ? (LAB_TESTS[b.specialty] ? b.specialty : 'other') : (MED_SPECIALTIES[b.specialty] ? b.specialty : 'general');
      const hours = String(b.hours || '').trim().slice(0, 120) || null;
      const price = Math.max(0, Math.floor(num(b.price, 0)));
      const lat = Number(b.lat), lng = Number(b.lng);
      const code = await genClinicCode(env, kind === 'lab' ? 'LAB' : 'DOC');
      await env.DB.prepare('INSERT INTO clinics(kind,code,name,phone,specialty,hours,price,lat,lng,open,active,frozen,created_at) VALUES(?,?,?,?,?,?,?,?,?,0,1,0,?)')
        .bind(kind, code, name, phone, spec, hours, price, Number.isFinite(lat) ? lat : null, Number.isFinite(lng) ? lng : null, now()).run();
      return json({ ok: true, code }, 201);
    }
    throw bad('غير مدعوم', 405);
  }
  const cur = await env.DB.prepare('SELECT * FROM clinics WHERE id=?').bind(id).first();
  if (!cur) throw bad('غير موجود', 404);
  if (method === 'PATCH' || method === 'PUT') {
    const b = await req.json().catch(() => ({}));
    const name = 'name' in b ? String(b.name || '').trim().slice(0, 80) : cur.name;
    const phone = 'phone' in b ? normPhone(b.phone) : cur.phone;
    const specialty = 'specialty' in b ? String(b.specialty || '').trim() : cur.specialty;
    const hours = 'hours' in b ? (String(b.hours || '').trim().slice(0, 120) || null) : cur.hours;
    const price = 'price' in b ? Math.max(0, Math.floor(num(b.price, 0))) : cur.price;
    const open = 'open' in b ? (b.open ? 1 : 0) : cur.open;
    const active = 'active' in b ? (b.active ? 1 : 0) : cur.active;
    const frozen = 'frozen' in b ? (b.frozen ? 1 : 0) : cur.frozen;
    const reason = 'frozen_reason' in b ? (String(b.frozen_reason || '').trim().slice(0, 160) || null) : cur.frozen_reason;
    await env.DB.prepare('UPDATE clinics SET name=?,phone=?,specialty=?,hours=?,price=?,open=?,active=?,frozen=?,frozen_reason=?,updated_at=? WHERE id=?')
      .bind(name, phone, specialty, hours, price, open, active, frozen, reason, now(), id).run();
    // مزامنة التجميد مع سجل التسجيل الذاتي (partner_signups) لتبقى البوابة متطابقة
    await env.DB.prepare('UPDATE partner_signups SET frozen=?, frozen_reason=? WHERE code=?').bind(frozen, reason, cur.code).run();
    return json({ ok: true });
  }
  if (method === 'DELETE') {
    await env.DB.prepare('DELETE FROM clinics WHERE id=?').bind(id).run();
    await env.DB.prepare('UPDATE partner_signups SET active=0 WHERE code=?').bind(cur.code).run();
    return json({ ok: true });
  }
  throw bad('غير مدعوم', 405);
}
// 🛡️ لوحة المدير: طابور أدوار المرضى (لعرض العربون والتصفية المالية)
async function adminClinicQueue(env) {
  const rows = (await env.DB.prepare(
    `SELECT q.*, c.name AS clinic_name, c.kind AS clinic_kind FROM clinic_queue q LEFT JOIN clinics c ON c.id=q.clinic_id ORDER BY q.id DESC LIMIT 300`
  ).all()).results || [];
  return json({ queue: rows });
}
// 💵 تمّ تسليم العربون نقداً للطبيب/المخبر في مقر Theniet Go — إغلاق التصفية المالية للتذكرة
async function adminClinicDepositPaid(env, queueId) {
  const q = await env.DB.prepare('SELECT * FROM clinic_queue WHERE id=?').bind(Number(queueId)).first();
  if (!q) throw bad('التذكرة غير موجودة', 404);
  if (!['settled_visit', 'forfeited'].includes(q.deposit_status)) throw bad('لا يوجد عربون مستحق التسليم لهذه التذكرة');
  await env.DB.prepare("UPDATE clinic_queue SET deposit_status='paid', deposit_paid_at=? WHERE id=?").bind(now(), q.id).run();
  await botSend(env, 'admin', `💵 تمّ تسليم العربون (${money(q.clinic_dues_dzd || 0)}) في مقر Theniet Go (ماتن) — ${esc(q.clinic_code)} رقم ${q.ticket_no}.`).catch(() => {});
  return json({ ok: true });
}

// 🔍 عدد المحلات المسجّلة في كل تخصص (لعرضه للزبائن أمام كل تخصص)
async function specCounts(env) {
  const rows = (await env.DB.prepare(
    "SELECT specialization, COUNT(*) AS n FROM go_partners WHERE active=1 AND frozen=0 AND specialization IS NOT NULL AND specialization<>'' GROUP BY specialization"
  ).all()).results || [];
  const map = {}; for (const r of rows) map[r.specialization] = r.n;
  return Object.entries(SHOP_SPECIALIZATIONS).map(([key, label]) => ({ key, label, count: map[key] || 0 }));
}

// GET /api/shop-requests/specs — تخصصات المحلات + عدد المحلات في كل تخصص (لنموذج الزبون «مالقيتش حاجتك؟»)
async function shopRequestSpecs(req, env) {
  const S = await getSettings(env);
  const tot = await env.DB.prepare('SELECT COUNT(*) AS n FROM go_partners WHERE active=1 AND frozen=0').first();
  return json({ specializations: await specCounts(env), shops_total: tot ? tot.n : 0, free_mode: freeFor(S, 'partner') ? 1 : 0 });
}

// 🧩 الحقول الذكية التي تتغيّر حسب التخصص المختار (ملابس/أحذية · قطع غيار · هواتف/كونكايري)
const SRQ_SIZE_SPECS = new Set(['clothes', 'shoes']);      // المقاس + اللون
const SRQ_CAR_SPECS = new Set(['parts']);                  // نوع السيارة/الدراجة + سنة الصنع
const SRQ_BRAND_SPECS = new Set(['phones', 'build', 'furniture']); // الماركة + المواصفات
function srqSmartFields(b, spec) {
  const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n) || null;
  return {
    brand: SRQ_BRAND_SPECS.has(spec) ? str(b.brand, 80) : null,
    size: SRQ_SIZE_SPECS.has(spec) ? str(b.size, 40) : null,
    color: SRQ_SIZE_SPECS.has(spec) ? str(b.color, 40) : null,
    car_type: SRQ_CAR_SPECS.has(spec) ? str(b.car_type, 80) : null,
    car_year: SRQ_CAR_SPECS.has(spec) ? str(b.car_year, 20) : null,
    specs: SRQ_BRAND_SPECS.has(spec) ? str(b.specs, 200) : null
  };
}

// 🗺 رابط خريطة جوجل لموقع المحل / نقطة الاستلام
const gmapsLink = (lat, lng) => (lat != null && lng != null) ? `https://maps.google.com/?q=${lat},${lng}` : null;

// 📩 رسالة التبشير الجاهزة باسم منصة Theniet Go — بنبرة قريبة مهذّبة مرفقة برابط الموقع على الخريطة
function sourcingBlessing({ item, shopName, maps, pickupLabel }) {
  const head = `✨ خبر مفرح من منصة Theniet Go في ثنية الحد! 🎉`;
  const body = `لقينا لك القطعة اللي كنت تحوس عليها: ${item}.`;
  if (maps) {
    return `${head}\n${body}\nتقدر تروح تديها مباشرة من المحل${shopName ? ` (${shopName})` : ''} عبر هاد الموقع على الخريطة: ${maps}` +
      `${pickupLabel ? ` — ${pickupLabel}` : ''}، أو نوصّلوهالك لباب الدار عبر منصتنا!`;
  }
  return `${head}\n${body}\nتقدر تروح تديها مباشرة من المحل${shopName ? ` (${shopName})` : ''}، أو نوصّلوهالك لباب الدار عبر منصتنا!`;
}

// 🔍 طلب زبون بالتخصص «مالقيتش حاجتك؟ كوموندي ونجيبوهالك!»
//    يصل أولاً للمدير العام للمراجعة (pending_admin) ولا يظهر لأي محل إلا بعد موافقته.
async function shopRequestCreate(req, env) {
  if (!(await limit(env, 'srq:' + ipOf(req), 10, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b, files } = await parseBody(req);
  const spec = String(b.specialization || '').trim();
  if (!SHOP_SPECIALIZATIONS[spec]) throw bad('اختر تخصص المحل المطلوب');
  const name = String(b.customer_name || b.name || '').trim().slice(0, 80);
  if (name.length < 3) throw bad('اكتب اسمك ولقبك');
  const phone = normPhone(b.customer_phone || b.phone);
  if (!phone) throw bad('رقم الهاتف غير صالح');
  await blockGuard(env, phone); // 🚫 فحص الحظر الشامل قبل قبول الطلب
  const area = String(b.area || '').trim().slice(0, 80);
  const itemText = String(b.item_text || b.item || '').trim().slice(0, 300);
  if (itemText.length < 3) throw bad('اكتب ما تبحث عنه');
  const qty = String(b.qty || '').trim().slice(0, 40) || null;
  const budget = Math.max(0, Math.floor(num(b.budget_dzd != null ? b.budget_dzd : b.budget, 0)));
  if (budget > 1e8) throw bad('الميزانية غير صالحة');
  const note = String(b.note || '').trim().slice(0, 300) || null;
  const smart = srqSmartFields(b, spec);
  // 📷 حتى 4 صور (من هاتف الزبون أو صورة شبيهة من جوجل) — تُرفع لمخزن الوسائط وتُخزَّن كـ file_id
  const images = (await uploadMany(env, files.srq, 'srq.jpg')).slice(0, 4);
  const S = await getSettings(env);
  const routing = freeFor(S, 'partner') ? 'free' : 'paid';
  // 💳 وضع الدفع المسبق للضمان: يُحدَّد من إعداد الخدمة (لوحة الإدارة) — free أو deposit
  const payMode = S.sourcing_pay_mode === 'deposit' ? 'deposit' : 'free';
  const depositCfg = Math.max(0, Math.floor(num(S.sourcing_deposit_dzd, 0)));
  let depositDzd = 0, depositPhone = null, adminNote = null;
  if (payMode === 'deposit') {
    if (depositCfg > 0) {
      const cust = await env.DB.prepare('SELECT balance_dzd, held_dzd FROM customers WHERE phone=?').bind(phone).first();
      const avail = cust ? Math.max(0, (cust.balance_dzd || 0) - (cust.held_dzd || 0)) : 0;
      if (avail >= depositCfg) {
        const ts0 = now();
        await env.DB.batch([
          env.DB.prepare('UPDATE customers SET balance_dzd = balance_dzd - ?, updated_at=? WHERE phone=?').bind(depositCfg, ts0, phone),
          env.DB.prepare('INSERT INTO customer_ledger(phone,amount_dzd,reason,created_at) VALUES(?,?,?,?)').bind(phone, -depositCfg, 'دفع ضمان «مالقيتش حاجتك؟»', ts0)
        ]);
        depositDzd = depositCfg; depositPhone = phone;
      } else {
        adminNote = 'بانتظار دفع الضمان المسبق (' + depositCfg + ' دج) — رصيد Go غير كافٍ';
      }
    } else {
      adminNote = 'وضع الضمان مفعّل لكن قيمته غير محدّدة في الإعدادات';
    }
  }
  const cnt = await env.DB.prepare('SELECT COUNT(*) AS n FROM go_partners WHERE active=1 AND frozen=0 AND specialization=?').bind(spec).first();
  const shopsCount = cnt ? cnt.n : 0;
  const ref = 'SRQ-' + randHex(2).toUpperCase();
  const ts = now();
  await env.DB.prepare(
    'INSERT INTO shop_requests(ref,specialization,customer_name,customer_phone,area,item_text,brand,size,color,car_type,car_year,specs,images,qty,budget_dzd,note,shops_count,routing_mode,pay_mode,deposit_dzd,deposit_phone,status,admin_note,created_at,updated_at) ' +
    'VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
  ).bind(ref, spec, name, phone, area || null, itemText, smart.brand, smart.size, smart.color, smart.car_type, smart.car_year, smart.specs,
    images.length ? JSON.stringify(images) : null, qty, budget, note, shopsCount, routing, payMode, depositDzd, depositPhone, 'pending_admin', adminNote, ts, ts).run();
  const specLabel = SHOP_SPECIALIZATIONS[spec] || spec;
  await botSend(env, 'admin',
    `🔍 <b>طلب جديد «مالقيتش حاجتك؟» — بانتظار موافقتك</b>\n🏪 التخصص: <b>${esc(specLabel)}</b>\n👤 ${esc(name)} — ${intl(phone)}\n🧾 المطلوب: ${esc(itemText)}` +
    `${smart.brand ? '\n🏷 الماركة: ' + esc(smart.brand) : ''}${smart.size ? '\n📐 المقاس: ' + esc(smart.size) : ''}${smart.color ? '\n🎨 اللون: ' + esc(smart.color) : ''}` +
    `${smart.car_type ? '\n🚗 النوع: ' + esc(smart.car_type) : ''}${smart.car_year ? '\n📅 سنة الصنع: ' + esc(smart.car_year) : ''}${smart.specs ? '\n⚙️ المواصفات: ' + esc(smart.specs) : ''}` +
    `${qty ? '\n🔢 الكمية: ' + esc(qty) : ''}${budget ? '\n💰 السعر الأقصى: ' + money(budget) : ''}${area ? '\n📍 ' + esc(area) : ''}` +
    `${images.length ? '\n🖼 عدد الصور: ' + images.length : ''}\n💳 الوضع: ${payMode === 'deposit' ? ('دفع ضمان ' + money(depositDzd)) : '🟢 كوموندي مجاناً'}` +
    `\n🏬 عدد محلات هذا التخصص: ${shopsCount}\n🧭 المراجع: ${esc(ref)}\n✅ بانتظار أمر الموافقة من لوحة الإدارة.`);
  return json({ ok: true, ref, specialization: spec, label: specLabel, shops_count: shopsCount, routing, pay_mode: payMode, deposit_dzd: depositDzd, images: images.length }, 201);
}

// 🖼 تقديم صور طلبات التوريد «مالقيتش حاجتك؟» — للإدارة (توكن) أو لصاحب محل من نفس التخصص المطلوب
async function shopRequestPhoto(req, env, url) {
  if (!(await limit(env, 'srqp:' + ipOf(req), 400, 300))) throw bad('محاولات كثيرة', 429);
  const fid = String(url.searchParams.get('fid') || '');
  if (!fid || fid.length > 400) throw bad('لا توجد صورة', 404);
  const r0 = await env.DB.prepare('SELECT specialization FROM shop_requests WHERE images LIKE ? LIMIT 1').bind('%' + fid + '%').first();
  if (!r0) throw bad('لا توجد صورة', 404);
  const tk = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('t') || '';
  let ok = safeEq(tk, await adminToken(env));
  if (!ok) {
    const code = String(url.searchParams.get('code') || '').trim().toUpperCase();
    if (SHOP_CODE.test(code)) {
      const s = await env.DB.prepare('SELECT specialization FROM go_partners WHERE ref=? AND active=1').bind(code).first();
      ok = !!(s && s.specialization && s.specialization === r0.specialization);
    }
  }
  if (!ok) throw bad('غير مصرح', 403);
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذر جلب الصورة', 502);
  return new Response(r.body, { headers: { 'content-type': /\.png$/i.test(f.file_path) ? 'image/png' : 'image/jpeg', 'cache-control': 'private, max-age=3600', ...CORS } });
}

// 🏪 صاحب المحل يرى الطلبات المعتمدة من المدير في تخصصه فقط (عددها وأنواعها)
async function partnerShopRequests(req, env) {
  if (!(await limit(env, 'psr:' + ipOf(req), 60, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!SHOP_CODE.test(code)) throw bad('كود المحل غير صالح');
  const s = await env.DB.prepare('SELECT id,ref,name,specialization FROM go_partners WHERE ref=? AND active=1').bind(code).first();
  if (!s) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  { const fz = await frozenShopMsg(env, code); if (fz) throw bad(fz, 403); }
  const spec = s.specialization || '';
  const requests = spec ? ((await env.DB.prepare(
    "SELECT id,ref,area,item_text,brand,size,color,car_type,car_year,specs,images,qty,budget_dzd,note,pay_mode,status,accept_shop_ref,created_at FROM shop_requests WHERE specialization=? AND status IN ('approved','shop_accepted','ready_pickup') ORDER BY id DESC LIMIT 100"
  ).bind(spec).all()).results || []) : [];
  return json({
    ok: true, specialization: spec, label: spec ? (SHOP_SPECIALIZATIONS[spec] || spec) : null,
    requests: requests.map(r => ({ ...r, images: JSON_ARR(r.images), mine: r.accept_shop_ref === code }))
  });
}

// 🙋 صاحب المحل: «متوفرة عندي — أقبل الطلب» — يولّد رسالة التبشير برابط الخريطة (الوضع المجاني)
//    أو يرفع الموافقة للمدير العام والمشرفين لتحديد موقع الاستلام (وضع الضمان/الاشتراك).
async function partnerShopAccept(req, env) {
  if (!(await limit(env, 'psc:' + ipOf(req), 60, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!SHOP_CODE.test(code)) throw bad('كود المحل غير صالح');
  const id = Math.floor(num(b.id, 0));
  if (!id) throw bad('الطلب غير صالح');
  const s = await env.DB.prepare('SELECT id,ref,name,phone,street,shop_lat,shop_lng,specialization FROM go_partners WHERE ref=? AND active=1').bind(code).first();
  if (!s) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  { const fz = await frozenShopMsg(env, code); if (fz) throw bad(fz, 403); }
  const r0 = await env.DB.prepare('SELECT * FROM shop_requests WHERE id=?').bind(id).first();
  if (!r0) throw bad('الطلب غير موجود', 404);
  if (r0.specialization !== (s.specialization || '')) throw bad('هذا الطلب ليس من تخصص محلك', 403);
  if (r0.status !== 'approved') throw bad('هذا الطلب لم يُعتمد من الإدارة أو تمّت معالجته', 409);
  const ts = now();
  const maps = gmapsLink(s.shop_lat, s.shop_lng);
  const specLabel = SHOP_SPECIALIZATIONS[r0.specialization] || r0.specialization;
  await env.DB.prepare("UPDATE shop_requests SET status='shop_accepted', accept_shop_id=?, accept_shop_ref=?, updated_at=? WHERE id=?").bind(s.id, s.ref, ts, id).run();
  if ((r0.pay_mode || 'free') === 'free') {
    // 🟢 الوضع المجاني: نولّد رسالة التبشير + رابط واتساب/رسالة جاهزة لإرسالها للزبون
    const message = sourcingBlessing({ item: r0.item_text, shopName: s.name, maps, pickupLabel: s.street });
    const wa = r0.customer_phone ? waLink(r0.customer_phone, message) : null;
    await botSend(env, 'admin',
      `🙋 <b>متوفرة عندي — محل قبل طلب «مالقيتش حاجتك؟»</b>\n🏪 ${esc(s.name)} (${esc(s.ref)})\n🔍 ${esc(specLabel)}\n🧾 ${esc(r0.item_text)}` +
      `\n👤 ${esc(r0.customer_name)} — ${intl(r0.customer_phone)}${maps ? '\n🗺 ' + maps : ''}`);
    return json({ ok: true, mode: 'free', status: 'shop_accepted', shop_name: s.name, maps_link: maps, message, wa_link: wa, customer_phone: r0.customer_phone });
  }
  // 💳 وضع الاشتراك/الضمان: تصل الموافقة للمدير العام والمشرفين لتحديد موقع الاستلام ثم إرسال رسالة التبشير
  const message = sourcingBlessing({ item: r0.item_text, shopName: s.name, maps, pickupLabel: s.street });
  const wa = r0.customer_phone ? waLink(r0.customer_phone, message) : null;
  const txt = `🙋 <b>متوفرة عندي — محل قبل طلب «مالقيتش حاجتك؟» (وضع الضمان)</b>\n🏪 ${esc(s.name)} (${esc(s.ref)})\n🔍 ${esc(specLabel)}\n🧾 ${esc(r0.item_text)}` +
    `\n👤 ${esc(r0.customer_name)} — ${intl(r0.customer_phone)}` +
    `${maps ? '\n🗺 موقع المحل (GPS): ' + maps : '\n⚠️ المحل بلا موقع مثبّت'}` +
    `${r0.deposit_dzd ? '\n💳 ضمان مدفوع: ' + money(r0.deposit_dzd) : ''}\n📍 حدّدوا موقع الاستلام ثم أرسلوا رسالة التبشير للزبون.`;
  await botSend(env, 'admin', txt);
  try { await botSend(env, 'staff', `🙋 محل قبِل طلب توريد (وضع الضمان) — ${esc(r0.ref)} — ${esc(s.name)} — بانتظار تحديد موقع الاستلام.`); } catch { }
  return json({ ok: true, mode: 'deposit', status: 'shop_accepted', shop_name: s.name, maps_link: maps, message, wa_link: wa, customer_phone: r0.customer_phone });
}

// =====================================================================
//  🛡️ منظومة «تقديم شكوى وحماية الزبون» (Customer Protection)
//  الزبون يختار نوع الطرف المتعامل (سائق أو محل/تاجر/وكالة/عيادة) من دليل حيّ،
//  يصنّف المشكلة، ويكتب التفاصيل + صورة دليل — فتصل الشكوى فوراً للمدير العام
//  للتحقيق وإمكانية 🚫 تجميد/حظر المتعامل المخالف + 📞 الاتصال بالزبون للاعتذار.
// =====================================================================
const COMPLAINT_CAT = {
  fraud: '⚠️ نصب أو احتيال',
  theft: '🚨 سرقة أو ضياع أمانة',
  insult: '🗣️ إهانة أو سوء معاملة',
  price: '💰 مخالفة السعر المتفق عليه',
  other: '📝 ملاحظة أخرى'
};

// 🗂 دليل المتعاملين مع المنصة (سائقون / محلات وتجار ووكالات وعيادات) — بحث حيّ بالاسم
//    🔒 لا يُكشف أي رقم هاتف للعامة — يكفي الاختيار بالاسم لعرضه للمدير فقط.
async function complaintDirectory(req, env, url) {
  if (!(await limit(env, 'cdir:' + ipOf(req), 120, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const type = String(url.searchParams.get('type') || 'shop').trim();
  const q = String(url.searchParams.get('q') || '').trim().slice(0, 40);
  const like = '%' + q.replace(/[%_]/g, '') + '%';
  if (type === 'driver') {
    const rows = (await env.DB.prepare(
      'SELECT id,name,role FROM drivers WHERE name LIKE ? ORDER BY name LIMIT 40').bind(q ? like : '%').all()).results || [];
    const roleAr = { taxi: '🚖 طاكسي', delivery: '🛵 توصيل', both: '🚖🛵 طاكسي وتوصيل' };
    return json({ type: 'driver', items: rows.map(r => ({ ref: 'DRV-' + r.id, name: r.name, sub: roleAr[r.role] || r.role })) });
  }
  if (type === 'clinic') {
    const rows = (await env.DB.prepare(
      "SELECT code,name,specialty FROM clinics WHERE active=1 AND name LIKE ? ORDER BY name LIMIT 40").bind(q ? like : '%').all()).results || [];
    return json({ type: 'clinic', items: rows.map(r => ({ ref: r.code, name: r.name, sub: r.specialty || null })) });
  }
  if (type === 'artisan') {
    const rows = (await env.DB.prepare(
      "SELECT ref,name,category FROM artisans WHERE name LIKE ? ORDER BY name LIMIT 40").bind(q ? like : '%').all()).results || [];
    return json({ type: 'artisan', items: rows.map(r => ({ ref: r.ref, name: r.name, sub: ARTISAN_CAT_AR[r.category] || r.category })) });
  }
  const rows = (await env.DB.prepare(
    'SELECT id,ref,name,area,street,specialization FROM go_partners WHERE active=1 AND name LIKE ? ORDER BY name LIMIT 40').bind(q ? like : '%').all()).results || [];
  return json({
    type: 'shop',
    items: rows.map(r => ({
      ref: r.ref || ('SHP-' + r.id), name: r.name,
      sub: [r.specialization ? (SHOP_SPECIALIZATIONS[r.specialization] || r.specialization) : null, r.street || r.area || null].filter(Boolean).join(' — ') || null
    }))
  });
}

// 🛡️ تقديم شكوى جديدة من الزبون — تُسجَّل وتصل فوراً للمدير العام (admin.html)
async function complaintCreate(req, env) {
  if (!(await limit(env, 'cmp:' + ipOf(req), 8, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const { b, files } = await parseBody(req);
  const partyType = String(b.party_type || '').trim();
  if (!['driver', 'shop', 'clinic', 'artisan'].includes(partyType)) throw bad('اختر نوع الطرف المشتكى منه');
  const partyRef = String(b.party_ref || '').trim().slice(0, 40) || null;
  const partyName = String(b.party_name || '').trim().slice(0, 80);
  if (partyName.length < 2) throw bad('حدّد الشخص/المحل المشتكى منه من قائمة البحث');
  const category = String(b.category || '').trim();
  if (!COMPLAINT_CAT[category]) throw bad('اختر نوع المشكلة');
  const details = String(b.details || '').trim().slice(0, 1200);
  if (details.length < 5) throw bad('اكتب تفاصيل الشكوى');
  const custName = String(b.customer_name || '').trim().slice(0, 80) || null;
  const phone = normPhone(b.customer_phone || b.phone);
  if (!phone) throw bad('رقم هاتفك غير صالح للمتابعة');
  // 🖼 صورة الدليل (اختياري — حتى صورة واحدة)
  const evidence = (await uploadMany(env, files.cmp, 'cmp.jpg')).slice(0, 2);
  // هاتف المتعامل (للتتبّع عند الحظر) — يُجلب من قاعدة البيانات دون كشفه للعامة
  let partyPhone = null;
  try {
    if (partyType === 'driver') {
      const did = Number(String(partyRef || '').replace(/^DRV-/, ''));
      const d = did ? await env.DB.prepare('SELECT phone FROM drivers WHERE id=?').bind(did).first() : null;
      partyPhone = d ? d.phone : null;
    } else if (partyType === 'shop') {
      const s = SHOP_CODE.test(partyRef || '') ? await env.DB.prepare('SELECT phone FROM go_partners WHERE ref=?').bind(partyRef).first() : null;
      partyPhone = s ? s.phone : null;
    } else if (partyType === 'clinic') {
      const c = String(partyRef || '').trim() ? await env.DB.prepare('SELECT phone FROM clinics WHERE code=?').bind(partyRef).first() : null;
      partyPhone = c ? c.phone : null;
    } else if (partyType === 'artisan') {
      const ar = String(partyRef || '').trim() ? await env.DB.prepare('SELECT phone FROM artisans WHERE ref=?').bind(partyRef).first() : null;
      partyPhone = ar ? ar.phone : null;
    }
  } catch { }
  const ref = 'CMP-' + randHex(2).toUpperCase();
  const ts = now();
  await env.DB.prepare(
    'INSERT INTO complaints(ref,party_type,party_ref,party_name,party_phone,category,details,evidence,customer_name,customer_phone,status,created_at,updated_at) ' +
    'VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)'
  ).bind(ref, partyType, partyRef, partyName, normPhone(partyPhone), category, details, evidence.length ? JSON.stringify(evidence) : null, custName, phone, 'pending', ts, ts).run();
  const partyAr = partyType === 'driver' ? '🚖 سائق' : partyType === 'clinic' ? '🩺 عيادة/مخبر' : partyType === 'artisan' ? '🛠️ حرفيّ / مهني' : '🏪 محل / تاجر / وكالة';
  await botSend(env, 'admin',
    `🛡️ <b>شكوى جديدة — بانتظار التحقيق</b>\n🧭 ${esc(ref)}\n👤 المشتكي: ${esc(custName || 'زائر')} — ${intl(phone)}\n` +
    `${partyAr}: <b>${esc(partyName)}</b>${partyRef ? ' (' + esc(partyRef) + ')' : ''}\n` +
    `📌 النوع: ${COMPLAINT_CAT[category]}\n💬 ${esc(details)}` +
    `${evidence.length ? '\n🖼 صورة دليل مرفقة' : ''}\n⚖️ افتح لوحة الإدارة ← تبويب «🛡️ شكاوى الزبائن والرقابة» لاتخاذ الإجراء.`).catch(() => { });
  return json({ ok: true, ref, category_label: COMPLAINT_CAT[category] }, 201);
}

// 🖼 تقديم صورة دليل الشكوى (للمدير العام فقط — بالتوكن)
async function complaintPhoto(req, env, url) {
  if (!(await limit(env, 'cmpp:' + ipOf(req), 400, 300))) throw bad('محاولات كثيرة', 429);
  const fid = String(url.searchParams.get('fid') || '');
  if (!fid || fid.length > 400) throw bad('لا توجد صورة', 404);
  const row = await env.DB.prepare('SELECT id FROM complaints WHERE evidence LIKE ? LIMIT 1').bind('%' + fid + '%').first();
  if (!row) throw bad('لا توجد صورة', 404);
  const tk = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('t') || '';
  if (!safeEq(tk, await adminToken(env))) throw bad('غير مصرح', 403);
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذر جلب الصورة', 502);
  return new Response(r.body, { headers: { 'content-type': /\.png$/i.test(f.file_path) ? 'image/png' : 'image/jpeg', 'cache-control': 'private, max-age=3600', ...CORS } });
}

// 📸 لوحة المدير: عرض لقطة شاشة دليل البلاغ (من جدول report_evidence) — للمدير فقط
async function reportPhoto(req, env, url) {
  if (!(await limit(env, 'repp:' + ipOf(req), 400, 300))) throw bad('محاولات كثيرة', 429);
  const f = await flags(env);
  if (!f.reportEvidence) throw bad('لا توجد صورة', 404);
  const fid = String(url.searchParams.get('fid') || '');
  if (!fid || fid.length > 400) throw bad('لا توجد صورة', 404);
  const row = await env.DB.prepare('SELECT report_id FROM report_evidence WHERE screenshot_fid=? LIMIT 1').bind(fid).first();
  if (!row) throw bad('لا توجد صورة', 404);
  const tk = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('t') || '';
  if (!safeEq(tk, await adminToken(env))) throw bad('غير مصرح', 403);
  const gf = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${gf.file_path}`);
  if (!r.ok) throw bad('تعذر جلب الصورة', 502);
  return new Response(r.body, { headers: { 'content-type': /\.png$/i.test(gf.file_path) ? 'image/png' : 'image/jpeg', 'cache-control': 'private, max-age=3600', ...CORS } });
}

// 🛡️ لوحة المدير: عرض جميع الشكاوى (الأحدث والمعلّقة أولاً)
async function adminComplaints(env) {
  const rows = (await env.DB.prepare(
    "SELECT * FROM complaints ORDER BY (status='pending') DESC, id DESC LIMIT 300").all()).results || [];
  const counts = {}; for (const r of rows) counts[r.status] = (counts[r.status] || 0) + 1;
  return json({
    complaints: rows.map(r => ({ ...r, evidence: JSON_ARR(r.evidence), category_label: COMPLAINT_CAT[r.category] || r.category })),
    counts, categories: COMPLAINT_CAT
  });
}

// ⚖️ المدير: تجميد/حظر المتعامل المخالف فوراً · تسوية الشكوى · رفضها
async function adminComplaintAction(req, env) {
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id);
  if (!id) throw bad('حدّد الشكوى');
  const c = await env.DB.prepare('SELECT * FROM complaints WHERE id=?').bind(id).first();
  if (!c) throw bad('الشكوى غير موجودة', 404);
  const action = String(b.action || '').trim();
  const note = String(b.note || '').trim().slice(0, 300) || null;
  const ts = now();
  // 🚫 تجميد / حظر المتعامل المخالف فوراً
  if (action === 'freeze') {
    let done = false;
    if (c.party_type === 'driver') {
      const did = Number(String(c.party_ref || '').replace(/^DRV-/, ''));
      if (did) { await env.DB.prepare('UPDATE drivers SET is_active=0, is_online=0 WHERE id=?').bind(did).run(); done = true; }
    } else if (c.party_type === 'clinic') {
      const code = String(c.party_ref || '').trim();
      if (code) {
        await env.DB.prepare('UPDATE clinics SET frozen=1, frozen_reason=? WHERE code=?').bind('شكوى زبون: ' + (COMPLAINT_CAT[c.category] || c.category), code).run();
        done = true;
      }
    } else {
      const code = String(c.party_ref || '').trim().toUpperCase();
      const shop = SHOP_CODE.test(code)
        ? await env.DB.prepare('SELECT id,phone FROM go_partners WHERE ref=?').bind(code).first()
        : await env.DB.prepare('SELECT id,phone FROM go_partners WHERE name=? LIMIT 1').bind(c.party_name).first();
      if (shop) {
        await env.DB.prepare('UPDATE go_partners SET active=0, frozen=1, frozen_reason=? WHERE id=?')
          .bind('شكوى زبون: ' + (COMPLAINT_CAT[c.category] || c.category), shop.id).run();
        done = true;
      }
    }
    // 🚫 حظر شامل للرقم إن توفّر
    const ph = normPhone(c.party_phone);
    if (ph) {
      await env.DB.prepare(
        `INSERT INTO blocked_users(phone,reason,section,ref,active,created_at,updated_at) VALUES(?,?,?,?,1,?,?)
         ON CONFLICT(phone) DO UPDATE SET reason=excluded.reason, section=excluded.section, ref=excluded.ref, active=1, updated_at=excluded.updated_at`
      ).bind(ph, 'شكوى زبون: ' + (COMPLAINT_CAT[c.category] || c.category), c.party_type, c.ref, ts, ts).run();
    }
    await env.DB.prepare("UPDATE complaints SET status='resolved', action_taken='frozen', admin_note=?, updated_at=? WHERE id=?")
      .bind(note, ts, id).run();
    await botSend(env, 'admin', `🚫 <b>تمّ تجميد المتعامل المخالف</b> — ${esc(c.party_name)}${c.party_ref ? ' (' + esc(c.party_ref) + ')' : ''}${done ? '' : ' ⚠️ تعذّر إيجاد سجلّ المتعامل — راجع الاسم يدوياً'}`).catch(() => { });
    return json({ ok: true, status: 'resolved', action_taken: 'frozen', frozen: done });
  }
  if (action === 'resolve') {
    await env.DB.prepare("UPDATE complaints SET status='resolved', action_taken=?, admin_note=?, updated_at=? WHERE id=?")
      .bind(String(b.action_taken || '').trim().slice(0, 40) || 'warned', note, ts, id).run();
    return json({ ok: true, status: 'resolved' });
  }
  if (action === 'reject') {
    await env.DB.prepare("UPDATE complaints SET status='rejected', admin_note=?, updated_at=? WHERE id=?")
      .bind(note, ts, id).run();
    return json({ ok: true, status: 'rejected' });
  }
  throw bad('إجراء غير معروف');
}

// 🛡️ لوحة المدير: كل شكاوى/بلاغات المستخدمين الواردة (الأحدث والمعلّقة أولاً) + 🖼️ لقطة الشاشة كدليل
async function adminUserReports(env) {
  const f = await flags(env);
  const sql = f.reportEvidence
    ? "SELECT ur.*, re.screenshot_fid AS screenshot_fid FROM user_reports ur LEFT JOIN report_evidence re ON re.report_id=ur.id ORDER BY (ur.status='pending') DESC, ur.id DESC LIMIT 400"
    : "SELECT * FROM user_reports ORDER BY (status='pending') DESC, id DESC LIMIT 400";
  const rows = (await env.DB.prepare(sql).all()).results || [];
  const counts = {}; for (const r of rows) counts[r.status] = (counts[r.status] || 0) + 1;
  return json({ ok: true, reports: rows, counts });
}

// ⛔ المدير: حظر الحساب المخالف نهائياً من المنصة · ✅ تسوية البلاغ · ❌ رفضه
async function adminUserReportAction(req, env) {
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id);
  if (!id) throw bad('حدّد البلاغ');
  const r = await env.DB.prepare('SELECT * FROM user_reports WHERE id=?').bind(id).first();
  if (!r) throw bad('البلاغ غير موجود', 404);
  const action = String(b.action || '').trim();
  const note = String(b.note || '').trim().slice(0, 300) || null;
  const ts = now();
  // ⛔ حظر الحساب المخالف نهائياً من المنصة كلها + إغلاق كل طلباته وصداقاته
  if (action === 'block_user') {
    const phone = normPhone(r.reported_phone);
    if (!phone) throw bad('رقم المخالف غير صالح');
    const reason = String(b.reason || '').trim().slice(0, 300) || ('بلاغ مستخدم: ' + String(r.reason || '').slice(0, 200));
    await env.DB.prepare(
      `INSERT INTO blocked_users(phone,reason,section,ref,active,created_at,updated_at) VALUES(?,?,?,?,1,?,?)
       ON CONFLICT(phone) DO UPDATE SET reason=excluded.reason, section=excluded.section, ref=excluded.ref, active=1, updated_at=excluded.updated_at`
    ).bind(phone, reason, 'users', 'REP-' + r.id, ts, ts).run();
    try { await env.DB.prepare('UPDATE user_profiles SET is_blocked=1, blocked_reason=?, updated_at=? WHERE phone=?').bind(reason, ts, phone).run(); } catch { }
    await env.DB.prepare("UPDATE user_reports SET status='resolved', admin_note=?, decided_at=? WHERE id=?").bind(note || reason, ts, id).run();
    await botSend(env, 'admin', `⛔ <b>تمّ حظر حساب مخالف نهائياً من المنصة</b>\n🎯 ${esc(r.reported_name || 'مستخدم')} — ${intl(phone)}\n📝 السبب: ${esc(reason)}`).catch(() => { });
    return json({ ok: true, status: 'resolved', blocked: true, phone });
  }
  if (action === 'resolve' || action === 'handle') {
    await env.DB.prepare("UPDATE user_reports SET status='resolved', admin_note=?, decided_at=? WHERE id=?").bind(note, ts, id).run();
    return json({ ok: true, status: 'resolved' });
  }
  if (action === 'reject' || action === 'dismiss') {
    await env.DB.prepare("UPDATE user_reports SET status='rejected', admin_note=?, decided_at=? WHERE id=?").bind(note, ts, id).run();
    return json({ ok: true, status: 'rejected' });
  }
  throw bad('إجراء غير معروف');
}

// 👑 لوحة المدير: كل محادثات الحساب الرسمي Theniet Go مع الزبائن (الأحدث أولاً)
async function adminOfficialConversations(env) {
  const rows = await safeAll(env,
    'SELECT thread, MAX(id) AS last_id FROM friend_messages WHERE from_phone=? OR to_phone=? GROUP BY thread ORDER BY last_id DESC LIMIT 200',
    OFFICIAL_PHONE, OFFICIAL_PHONE);
  const conv = [];
  for (const r of rows) {
    const last = await safeFirst(env, 'SELECT from_phone,body,created_at FROM friend_messages WHERE id=?', r.last_id);
    const parts = String(r.thread).replace(/^F:/, '').split('~');
    const user = parts.find(x => x && x !== OFFICIAL_PHONE) || null;
    if (!user) continue;
    const prof = await userProfileRow(env, user);
    const un = await safeFirst(env, 'SELECT COUNT(*) AS n FROM friend_messages WHERE thread=? AND from_phone=? AND is_read=0', r.thread, user);
    conv.push({
      thread: r.thread, phone: user, name: (prof && prof.display_name) || maskPhone(user),
      avatar_fid: (prof && prof.avatar_fid) || null, online: (prof && (prof.last_seen || 0) >= now() - USER_ONLINE_TTL) ? 1 : 0,
      last_body: last && last.body, last_at: last && last.created_at, last_mine: !!(last && last.from_phone === OFFICIAL_PHONE),
      unread: un ? (un.n || 0) : 0
    });
  }
  return json({ ok: true, conversations: conv });
}

// 👑 لوحة المدير: قراءة محادثة زبون مع الحساب الرسمي Theniet Go
async function adminOfficialMessages(req, env, url) {
  const phone = normPhone(url.searchParams.get('phone'));
  if (!phone) throw bad('رقم غير صالح');
  const thread = friendThread(phone, OFFICIAL_PHONE);
  const rows = await safeAll(env, 'SELECT id,from_phone,from_name,body,created_at FROM friend_messages WHERE thread=? ORDER BY id ASC LIMIT 300', thread);
  try { await env.DB.prepare('UPDATE friend_messages SET is_read=1 WHERE thread=? AND from_phone<>? AND is_read=0').bind(thread, OFFICIAL_PHONE).run(); } catch { }
  const prof = await userProfileRow(env, phone);
  return json({ ok: true, phone, name: (prof && prof.display_name) || maskPhone(phone), messages: rows.map(m => ({ id: m.id, mine: m.from_phone === OFFICIAL_PHONE, from_name: m.from_name, body: m.body, created_at: m.created_at })) });
}

// 👑 لوحة المدير: الرد باسم الحساب الرسمي Theniet Go 👑 على الزبون
async function adminOfficialReply(req, env) {
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  const body = String(b.text || '').trim().slice(0, 1000);
  if (!phone || !body) throw bad('اكتب نصّ الرد');
  const t = now();
  const thread = friendThread(phone, OFFICIAL_PHONE);
  await env.DB.prepare('INSERT INTO friend_messages(thread,from_phone,from_name,to_phone,body,is_read,created_at) VALUES(?,?,?,?,?,0,?)')
    .bind(thread, OFFICIAL_PHONE, OFFICIAL_NAME, phone, body, t).run();
  try { await pushCustomer(env, phone, 'official_msg', '👑 Theniet Go — الحساب الرسمي', body.slice(0, 90), '#messages', OFFICIAL_PHONE); } catch { }
  return json({ ok: true }, 201);
}

// 👑 لوحة المدير: ⛔ حظر الحساب المخالف نهائياً من المنصة انطلاقاً من محادثة الحساب الرسمي
async function adminOfficialBlock(req, env) {
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم غير صالح');
  const reason = String(b.reason || '').trim().slice(0, 300) || 'حظر من محادثة الحساب الرسمي Theniet Go';
  const ts = now();
  await env.DB.prepare(
    `INSERT INTO blocked_users(phone,reason,section,ref,active,created_at,updated_at) VALUES(?,?,?,?,1,?,?)
     ON CONFLICT(phone) DO UPDATE SET reason=excluded.reason, section=excluded.section, ref=excluded.ref, active=1, updated_at=excluded.updated_at`
  ).bind(phone, reason, 'users', 'OFF-ADMIN', ts, ts).run();
  try { await env.DB.prepare('UPDATE user_profiles SET is_blocked=1, blocked_reason=?, updated_at=? WHERE phone=?').bind(reason, ts, phone).run(); } catch { }
  await botSend(env, 'admin', `⛔ <b>تمّ حظر حساب مخالف نهائياً من المنصة</b>\n🎯 ${intl(phone)}\n📝 ${esc(reason)}`).catch(() => { });
  return json({ ok: true, phone });
}

// =====================================================================
//  💼 محفظة التجار التجارية المغلقة «رصيد C.Go» (CGO-XXXX) — منفصلة تماماً عن «رصيد Go»
//     تُستخدم حصراً لـ: اشتراكات المحل · ترقية الإعلانات VIP/Promo · رسوم النشر.
//     يُمنع استخدامها في التوصيل/الشراء أو سحبها نقداً.
// =====================================================================
const CGO_CODE = /^CGO-[0-9A-F]{4}$/;
const CGO_KIND_AR = { topup: 'شحن الرصيد التجاري', sub: 'اشتراك المحل', bonus: 'مكافأة C.Go Bonus', vip: 'ترقية إعلان VIP', promo: 'رسوم إعلان/نشر', fee: 'رسوم نشر', adjust: 'تعديل يدوي' };
const CGO_BONUS_STEP = 10, CGO_BONUS_DZD = 100;

// كود محفظة C.Go ثابت ومشتقّ من معرّف المحل (CGO-XXXX = go_partners.id بالنظام الست عشري)
const cgoCodeFor = id => 'CGO-' + Number(id).toString(16).toUpperCase().padStart(4, '0');

// ضمان وجود محفظة C.Go للمحل (إنشاء تلقائي + مزامنة الكود في go_partners)
async function cgoWalletFor(env, shop) {
  if (!shop) throw bad('المحل غير موجود', 404);
  const code = cgoCodeFor(shop.id);
  let w = await env.DB.prepare('SELECT * FROM cgo_wallets WHERE code=?').bind(code).first();
  if (!w) {
    const ts = now();
    try {
      await env.DB.prepare(
        'INSERT OR IGNORE INTO cgo_wallets(code,shop_id,shop_ref,name,phone,balance_dzd,orders_cycle,bonus_total_dzd,active,created_at,updated_at) VALUES(?,?,?,?,?,?,0,0,1,?,?)'
      ).bind(code, shop.id, shop.ref || null, shop.name || null, shop.phone || null, Math.max(0, Math.floor(num(shop.cgo_balance_dzd, 0))), ts, ts).run();
    } catch (e) { console.log('cgo create', e.message); }
    w = await env.DB.prepare('SELECT * FROM cgo_wallets WHERE code=?').bind(code).first();
  }
  try { await env.DB.prepare("UPDATE go_partners SET cgo_code=? WHERE id=? AND (cgo_code IS NULL OR cgo_code='')").bind(code, shop.id).run(); } catch { }
  return w;
}

// إشعار تيليغرام فوري للمدير عند أي حركة في C.Go
async function cgoNotify(env, wallet, delta, kind, reason, bal) {
  try {
    const sign = delta >= 0 ? '➕' : '➖';
    await botSend(env, 'admin',
      `💼 <b>حركة محفظة التجار C.Go</b>\n🏪 ${esc(wallet.name || '')}${wallet.shop_ref ? ' (' + esc(wallet.shop_ref) + ')' : ''}\n🎫 ${esc(wallet.code)}\n` +
      `${sign} المبلغ: <b>${money(Math.abs(delta))}</b> — ${esc(CGO_KIND_AR[kind] || kind)}\n💰 الرصيد التجاري الجديد: <b>${money(bal)}</b>` +
      `${reason ? '\n📝 ' + esc(reason) : ''}\n⚠️ رصيد تجاري مخصّص للاشتراكات والترويج داخل المنصة فقط (لا سحب نقدي ولا شراء/توصيل).`);
  } catch (e) { console.log('cgoNotify', e.message); }
}

// تعديل الرصيد التجاري C.Go (يرفض النزول تحت الصفر) + تسجيل بالدفترة + إشعار المدير
async function cgoAdjust(env, wallet, delta, { kind = 'adjust', reason = null, actor = 'admin', paymentStatus = null, settledAt = null } = {}) {
  const f = await flags(env);
  const cur = await env.DB.prepare('SELECT balance_dzd FROM cgo_wallets WHERE code=?').bind(wallet.code).first();
  const d = Math.floor(num(delta, 0));
  const raw = Math.max(0, Math.floor(num(cur ? cur.balance_dzd : 0, 0))) + d;
  if (raw < 0) throw bad('رصيد C.Go غير كافٍ لهذه العملية');
  const ts = now();
  const ps = (paymentStatus === 'debt') ? 'debt' : 'paid';   // 💵 مدفوع نقداً / ⏳ دين كريدي
  const ins = f.cgoLedgerPay
    ? env.DB.prepare('INSERT INTO cgo_ledger(code,amount_dzd,kind,reason,actor,payment_status,settled_at,created_at) VALUES(?,?,?,?,?,?,?,?)').bind(wallet.code, d, kind, reason, actor, ps, settledAt, ts)
    : env.DB.prepare('INSERT INTO cgo_ledger(code,amount_dzd,kind,reason,actor,created_at) VALUES(?,?,?,?,?,?)').bind(wallet.code, d, kind, reason, actor, ts);
  await env.DB.batch([
    env.DB.prepare('UPDATE cgo_wallets SET balance_dzd=?, updated_at=? WHERE code=?').bind(raw, ts, wallet.code),
    ins
  ]);
  try { await env.DB.prepare('UPDATE go_partners SET cgo_balance_dzd=? WHERE id=?').bind(raw, wallet.shop_id).run(); } catch { }
  await cgoNotify(env, wallet, d, kind, reason, raw);
  return raw;
}

// 🎁 ميزة تحفيز التجار C.Go Bonus: كل 10 طلبيات ناجحة عبر المنصة ⇒ +100 دج تلقائياً في المحفظة التجارية
async function cgoOnOrderDelivered(env, shopId) {
  const shop = await env.DB.prepare('SELECT * FROM go_partners WHERE id=?').bind(shopId).first();
  if (!shop) return;
  const w = await cgoWalletFor(env, shop);
  const succ = Math.max(0, Math.floor(num(shop.success_orders, 0))) + 1;
  const cycle = Math.max(0, Math.floor(num(w.orders_cycle, 0))) + 1;
  const grant = (cycle % CGO_BONUS_STEP === 0) ? CGO_BONUS_DZD : 0;
  const ts = now();
  await env.DB.prepare('UPDATE go_partners SET success_orders=? WHERE id=?').bind(succ, shop.id).run();
  const stmts = [env.DB.prepare('UPDATE cgo_wallets SET orders_cycle=?, updated_at=? WHERE code=?').bind(cycle, ts, w.code)];
  if (grant) {
    stmts.push(env.DB.prepare('UPDATE cgo_wallets SET balance_dzd = balance_dzd + ?, bonus_total_dzd = bonus_total_dzd + ? WHERE code=?').bind(grant, grant, w.code));
    stmts.push(env.DB.prepare('INSERT INTO cgo_ledger(code,amount_dzd,kind,reason,actor,created_at) VALUES(?,?,?,?,?,?)').bind(w.code, grant, 'bonus', 'مكافأة C.Go Bonus — إتمام 10 طلبيات ناجحة', 'system', ts));
  }
  await env.DB.batch(stmts);
  if (grant) {
    try { await env.DB.prepare('UPDATE go_partners SET cgo_balance_dzd = cgo_balance_dzd + ? WHERE id=?').bind(grant, shop.id).run(); } catch { }
    const newBal = Math.max(0, Math.floor(num(w.balance_dzd, 0))) + grant;
    await cgoNotify(env, w, grant, 'bonus', 'مكافأة C.Go Bonus — إتمام 10 طلبيات ناجحة', newBal);
  }
}

// 💼 بوابة صاحب المحل: بطاقة محفظة التجار C.Go + تاريخ انتهاء الاشتراك (يدخل بكود SHP-XXXX أو CGO-XXXX)
async function cgoPartner(req, env) {
  if (!(await limit(env, 'cgo:' + ipOf(req), 40, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  let shop = null;
  if (SHOP_CODE.test(code)) shop = await env.DB.prepare('SELECT * FROM go_partners WHERE ref=? AND active=1').bind(code).first();
  else if (CGO_CODE.test(code)) {
    const w = await env.DB.prepare('SELECT shop_id FROM cgo_wallets WHERE code=?').bind(code).first();
    if (w && w.shop_id) shop = await env.DB.prepare('SELECT * FROM go_partners WHERE id=? AND active=1').bind(w.shop_id).first();
  } else throw bad('اكتب كود محلك SHP-XXXX أو كود محفظتك CGO-XXXX');
  if (!shop) throw bad('كود غير صالح — تواصل مع إدارة Theniet Go', 404);
  { const fz = await frozenShopMsg(env, shop.ref); if (fz) throw bad(fz, 403); }
  const w = await cgoWalletFor(env, shop);
  const S = await getSettings(env);
  const ledger = (await env.DB.prepare('SELECT amount_dzd,kind,reason,actor,created_at FROM cgo_ledger WHERE code=? ORDER BY id DESC LIMIT 30').bind(w.code).all()).results || [];
  const cycle = Math.max(0, Math.floor(num(w.orders_cycle, 0)));
  return json({
    shop: { ref: shop.ref, name: shop.name, specialization: shop.specialization ? (SHOP_SPECIALIZATIONS[shop.specialization] || shop.specialization) : null },
    wallet: {
      code: w.code, balance_dzd: Math.max(0, Math.floor(num(w.balance_dzd, 0))),
      sub_plan: w.sub_plan || null, sub_expires_at: w.sub_expires_at || null, active: w.active ? 1 : 0,
      orders_cycle: cycle, orders_to_bonus: (CGO_BONUS_STEP - (cycle % CGO_BONUS_STEP)) % CGO_BONUS_STEP,
      bonus_total_dzd: Math.max(0, Math.floor(num(w.bonus_total_dzd, 0))),
      bonus_step: CGO_BONUS_STEP, bonus_dzd: CGO_BONUS_DZD
    },
    subs: subsPayload(S)
  });
}

// =====================================================================
//  🛡️ إدارة خدمة التوريد «مالقيتش حاجتك؟» + محفظة C.Go (تتطلّب توكن المدير)
// =====================================================================
async function adminShopRequests(env) {
  const S = await getSettings(env);
  const rows = (await env.DB.prepare(
    "SELECT * FROM shop_requests ORDER BY (status='pending_admin') DESC, id DESC LIMIT 300").all()).results || [];
  const counts = {}; for (const r of rows) counts[r.status] = (counts[r.status] || 0) + 1;
  return json({
    requests: rows.map(r => ({ ...r, images: JSON_ARR(r.images), specialization_label: SHOP_SPECIALIZATIONS[r.specialization] || r.specialization })),
    specializations: SHOP_SPECIALIZATIONS, counts,
    pay_mode: S.sourcing_pay_mode, deposit_dzd: Math.max(0, Math.floor(num(S.sourcing_deposit_dzd, 0)))
  });
}

// ✅/✖️ موافقة المدير أو رفضه + ↩️ السلعة مفقودة (إرجاع الضمان لرصيد Go)
async function adminShopRequestDecide(req, env, id) {
  const b = await req.json().catch(() => ({}));
  const r0 = await env.DB.prepare('SELECT * FROM shop_requests WHERE id=?').bind(id).first();
  if (!r0) throw bad('الطلب غير موجود', 404);
  const action = String(b.action || '').trim();
  const ts = now(), specLabel = SHOP_SPECIALIZATIONS[r0.specialization] || r0.specialization;
  const note = String(b.note || '').trim().slice(0, 300) || null;
  if (action === 'approve') {
    // ✅ موافق — توجيه الطلب للمحلات المختصة بهذا المنتج (بنفس التخصص)
    const mode = (String(b.pay_mode || '') === 'deposit') ? 'deposit' : (String(b.pay_mode || '') === 'free' ? 'free' : (r0.pay_mode || 'free'));
    const deposit = Math.max(0, Math.floor(num(b.deposit_dzd != null ? b.deposit_dzd : r0.deposit_dzd, 0)));
    await env.DB.prepare("UPDATE shop_requests SET status='approved', pay_mode=?, deposit_dzd=?, admin_note=?, updated_at=? WHERE id=?")
      .bind(mode, deposit, note, ts, id).run();
    await botSend(env, 'admin',
      `✅ <b>موافقة المدير — توجيه الطلب للمحلات المختصة</b>\n🔍 ${esc(specLabel)}\n🧾 ${esc(r0.item_text)}\n🧭 ${esc(r0.ref)}` +
      `\n💳 الوضع: ${mode === 'deposit' ? ('دفع ضمان ' + money(deposit)) : '🟢 كوموندي مجاناً'}\n🏬 المحلات المختصة: ${r0.shops_count}`);
    return json({ ok: true, status: 'approved', pay_mode: mode, deposit_dzd: deposit });
  }
  if (action === 'reject') {
    await env.DB.prepare("UPDATE shop_requests SET status='rejected', admin_note=?, updated_at=? WHERE id=?").bind(note, ts, id).run();
    return json({ ok: true, status: 'rejected' });
  }
  if (action === 'missing') {
    // ↩️ السلعة مفقودة — إرجاع مبلغ الضمان تلقائياً لرصيد Go للزبون
    let refunded = 0;
    if (r0.deposit_dzd > 0 && !r0.deposit_refunded && r0.deposit_phone) {
      await env.DB.batch([
        env.DB.prepare('UPDATE customers SET balance_dzd = balance_dzd + ?, updated_at=? WHERE phone=?').bind(r0.deposit_dzd, ts, r0.deposit_phone),
        env.DB.prepare('INSERT INTO customer_ledger(phone,amount_dzd,reason,created_at) VALUES(?,?,?,?)').bind(r0.deposit_phone, r0.deposit_dzd, 'إرجاع ضمان «مالقيتش حاجتك؟» — السلعة مفقودة', ts)
      ]);
      refunded = r0.deposit_dzd;
    }
    await env.DB.prepare("UPDATE shop_requests SET status='missing', deposit_refunded=1, admin_note=?, updated_at=? WHERE id=?").bind(note, ts, id).run();
    if (refunded) await goMoneyReport(env, '↩️ <b>إرجاع ضمان «مالقيتش حاجتك؟»</b>',
      [`🧭 ${esc(r0.ref)}`, `🔍 ${esc(specLabel)}`, `💵 المبلغ المُرجَع لرصيد Go: <b>${money(refunded)}</b> (السلعة مفقودة)`], { phone: r0.deposit_phone });
    await botSend(env, 'admin', `↩️ <b>السلعة مفقودة</b> — ${esc(r0.ref)}\n${refunded ? ('تم إرجاع ضمان ' + money(refunded) + ' لرصيد Go للزبون ' + intl(r0.deposit_phone)) : 'بلا ضمان (كوموندي مجاناً)'}`);
    return json({ ok: true, status: 'missing', refunded });
  }
  throw bad('إجراء غير معروف');
}

// 📍 تحديد موقع الاستلام (GPS المحل أو نقطة تسليم يختارها المدير) + توليد رسالة التبشير للزبون
async function adminShopRequestPickup(req, env, id) {
  const b = await req.json().catch(() => ({}));
  const r0 = await env.DB.prepare('SELECT * FROM shop_requests WHERE id=?').bind(id).first();
  if (!r0) throw bad('الطلب غير موجود', 404);
  const lat = Number(b.lat), lng = Number(b.lng);
  const okLat = Number.isFinite(lat) && Math.abs(lat) <= 90 ? lat : null;
  const okLng = Number.isFinite(lng) && Math.abs(lng) <= 180 ? lng : null;
  let label = String(b.label || '').trim().slice(0, 160) || null;
  let shop = null;
  if (r0.accept_shop_id) shop = await env.DB.prepare('SELECT * FROM go_partners WHERE id=?').bind(r0.accept_shop_id).first();
  const useShop = (okLat == null || okLng == null) && shop && shop.shop_lat != null && shop.shop_lng != null;
  const plat = okLat != null ? okLat : (useShop ? shop.shop_lat : null);
  const plng = okLng != null ? okLng : (useShop ? shop.shop_lng : null);
  if (!label && useShop) label = (shop.name || '') + (shop.street ? ' — ' + shop.street : '');
  if (plat == null || plng == null) throw bad('حدّد موقع الاستلام (GPS المحل أو نقطة تسليم)');
  const maps = gmapsLink(plat, plng);
  const message = sourcingBlessing({ item: r0.item_text, shopName: shop ? shop.name : null, maps, pickupLabel: label });
  const wa = r0.customer_phone ? waLink(r0.customer_phone, message) : null;
  await env.DB.prepare("UPDATE shop_requests SET pickup_lat=?, pickup_lng=?, pickup_label=?, status='ready_pickup', updated_at=? WHERE id=?")
    .bind(plat, plng, label, now(), id).run();
  await botSend(env, 'admin',
    `📍 <b>تحديد موقع الاستلام — «مالقيتش حاجتك؟»</b>\n🧭 ${esc(r0.ref)}\n👤 ${esc(r0.customer_name)} — ${intl(r0.customer_phone)}\n🗺 ${maps}` +
    `\n\n📩 <b>نصّ رسالة التبشير الجاهزة:</b>\n${esc(message)}${wa ? '\n\n💬 واتساب الزبون: ' + wa : ''}`);
  return json({ ok: true, status: 'ready_pickup', message, wa_link: wa, maps_link: maps, pickup_label: label });
}

// 💼 قائمة محافظ التجار C.Go (المحافظ + المحلات + آخر الحركات) للوحة الإدارة
async function adminCgoList(env) {
  const f = await flags(env);
  const wallets = (await env.DB.prepare(
    'SELECT w.*, s.name AS shop_name_now FROM cgo_wallets w LEFT JOIN go_partners s ON s.id=w.shop_id ORDER BY w.id DESC LIMIT 400').all()).results || [];
  const shops = (await env.DB.prepare(
    'SELECT id,ref,name,specialization,cgo_code,cgo_balance_dzd,sub_expires_at,success_orders FROM go_partners WHERE active=1 ORDER BY name').all()).results || [];
  const ledger = (await env.DB.prepare('SELECT * FROM cgo_ledger ORDER BY id DESC LIMIT 80').all()).results || [];
  // 💵 الجرد المالي: دراهم جايين (مدفوع نقداً) / دراهم غايبين (الديون) + قائمة الديون المستحقة
  let paidTotal = 0, debtTotal = 0, debts = [];
  if (f.cgoLedgerPay) {
    const sums = await safeFirst(env,
      `SELECT SUM(CASE WHEN payment_status='paid' AND amount_dzd>0 THEN amount_dzd ELSE 0 END) AS paid_total,
              SUM(CASE WHEN payment_status='debt' THEN amount_dzd ELSE 0 END) AS debt_total
         FROM cgo_ledger`).catch(() => null);
    paidTotal = num(sums && sums.paid_total); debtTotal = num(sums && sums.debt_total);
    const rows = await safeAll(env,
      `SELECT l.id, l.code, l.amount_dzd, l.kind, l.reason, l.created_at, l.settled_at,
              w.name AS wallet_name, w.phone AS wallet_phone, w.shop_ref,
              s.name AS shop_name, s.phone AS shop_phone
         FROM cgo_ledger l
         LEFT JOIN cgo_wallets w ON w.code=l.code
         LEFT JOIN go_partners s ON s.id=w.shop_id
        WHERE l.payment_status='debt'
        ORDER BY l.id DESC LIMIT 500`).catch(() => []);
    debts = (rows || []).map(r => ({
      id: r.id, code: r.code, amount_dzd: num(r.amount_dzd), kind: r.kind, reason: r.reason || '',
      created_at: r.created_at, settled_at: r.settled_at || null, shop_ref: r.shop_ref || '',
      shop_name: r.shop_name || r.wallet_name || '', shop_phone: r.shop_phone || r.wallet_phone || ''
    }));
  }
  return json({ wallets, shops, ledger, kinds: CGO_KIND_AR, bonus_step: CGO_BONUS_STEP, bonus_dzd: CGO_BONUS_DZD,
    pay_enabled: f.cgoLedgerPay ? 1 : 0, paid_total: paidTotal, debt_total: debtTotal, debts });
}

// 💼 المدير يشحن/يعدّل رصيد C.Go لأي محل (مع إشعار تيليغرام فوري) — والاشتراك يحدّث تاريخ الانتهاء
async function adminCgoAdjust(req, env) {
  const b = await req.json().catch(() => ({}));
  const shopId = Number(b.shop_id);
  if (!Number.isInteger(shopId)) throw bad('اختر المحل');
  const shop = await env.DB.prepare('SELECT * FROM go_partners WHERE id=?').bind(shopId).first();
  if (!shop) throw bad('المحل غير موجود', 404);
  const w = await cgoWalletFor(env, shop);
  const kind = ['topup', 'sub', 'vip', 'promo', 'fee', 'adjust'].includes(b.kind) ? b.kind : 'topup';
  const amount = Math.floor(num(b.amount_dzd, 0));
  if (!amount) throw bad('حدّد المبلغ');
  if (Math.abs(amount) > 1e7) throw bad('المبلغ غير صالح');
  // 💵 تصنيف الشحن: مدفوع نقداً (paid) أو دين كريدي (debt) — إلزامي عند شحن رصيد موجب للمحل/الشريك
  const isTopup = (kind === 'topup' || kind === 'adjust') && amount > 0;
  let paymentStatus = 'paid';
  if (isTopup) {
    const psv = String(b.payment_status || '');
    if (psv !== 'paid' && psv !== 'debt') throw bad('حدّد نوع الدفع قبل التأكيد: 💵 مدفوع نقداً أو ⏳ دين (كريدي)');
    paymentStatus = psv;
  }
  const ts = now();
  let subPlan = w.sub_plan, subExpires = w.sub_expires_at;
  if (kind === 'sub') {
    const months = Math.max(1, Math.min(36, Math.floor(num(b.months, 12))));
    subPlan = String(b.plan || ('باقة ' + months + ' شهر')).slice(0, 60);
    const base = (w.sub_expires_at && w.sub_expires_at > ts) ? w.sub_expires_at : ts;
    subExpires = base + months * 30 * 86400;
    await env.DB.prepare('UPDATE cgo_wallets SET sub_plan=?, sub_expires_at=? WHERE code=?').bind(subPlan, subExpires, w.code).run();
    await env.DB.prepare('UPDATE go_partners SET sub_expires_at=? WHERE id=?').bind(subExpires, shop.id).run();
  }
  const bal = await cgoAdjust(env, w, amount, { kind, reason: String(b.reason || '').trim().slice(0, 200) || null, actor: 'admin', paymentStatus, settledAt: null });
  return json({ ok: true, code: w.code, balance_dzd: bal, sub_plan: subPlan, sub_expires_at: subExpires, payment_status: paymentStatus });
}

// ✅ تم القبض / تسديد الدين — يحوّل المبلغ من «دراهم غايبين» إلى «دراهم جايين» ويسجّل تاريخ التسديد
async function adminCgoSettle(req, env) {
  const f = await flags(env);
  if (!f.cgoLedgerPay) throw bad('منظومة تصنيف شحن C.Go غير مفعّلة بعد — طبّق ملف الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const id = Math.floor(num(b.id, 0));
  if (!id) throw bad('معرّف عملية الدين مطلوب');
  const row = await safeFirst(env, 'SELECT id,payment_status FROM cgo_ledger WHERE id=?', id);
  if (!row) throw bad('عملية الدين غير موجودة', 404);
  if (String(row.payment_status) !== 'debt') return json({ ok: true, already: 1, id });
  const t = now();
  await env.DB.prepare("UPDATE cgo_ledger SET payment_status='paid', settled_at=? WHERE id=?").bind(t, id).run();
  return json({ ok: true, id, settled_at: t });
}

// =====================================================================
//  📰 أخبار ثنية الحد وإعلانات الوفيات والدفن  +  👁️ عدّاد الزوار (Page Views)
// =====================================================================
const NEWS_KIND = { obituary: '🕊️ إعلان وفاة', news: '📢 خبر ومستجدات' };
const NEWS_CODE = /^NWS-[0-9A-F]{4}$/;                       // كود الناشر المعتمد (يُنشئه المدير العام)
const BURIAL_TIMES = ['بعد صلاة الفجر', 'بعد صلاة الظهر', 'بعد صلاة العصر', 'بعد صلاة المغرب', 'بعد صلاة العشاء'];
const newsCode = () => 'NWS-' + randHex(2).toUpperCase();
const newsPostRef = () => 'PST-' + randHex(4).toUpperCase();

// 👁️ تسجيل زيارة من الواجهة (POST /api/analytics/view) — حماية ضد الإفراط ثم تسجيل في page_views
async function analyticsView(req, env) {
  if (!(await limit(env, 'anv:' + ipOf(req), 60, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  await recordPageView(env, '/index.html');
  return json({ ok: true });
}
// 👁️ العدّاد الحيّ: يُسجَّل كل دخول لصفحة HTML تلقائياً (بلا ملفات الأصول)
async function recordPageView(env, path) {
  try {
    const day = algiers(now()).date;
    await env.DB.prepare(
      `INSERT INTO page_views(day,views,updated_at) VALUES(?,1,?)
       ON CONFLICT(day) DO UPDATE SET views=views+1, updated_at=excluded.updated_at`).bind(day, now()).run();
    // 📊 الجدول الموحّد site_analytics (زوار اليوم) — يخدم مسار GET /api/admin/analytics
    await env.DB.prepare(
      `INSERT INTO site_analytics(day,views,installs,updated_at) VALUES(?,1,0,?)
       ON CONFLICT(day) DO UPDATE SET views=views+1, updated_at=excluded.updated_at`).bind(day, now()).run();
  } catch (e) { /* الجدول غير مهيّأ بعد */ }
}
// 📲 عدّاد تثبيت التطبيق: يُسجَّل عند نجاح التثبيت (حدث appinstalled في المتصفح)
async function recordAppInstall(req, env) {
  try {
    if (!(await limit(env, 'appi:' + ipOf(req), 20, 3600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
    const day = algiers(now()).date;
    await env.DB.prepare(
      `INSERT INTO app_installs(day,installs,updated_at) VALUES(?,1,?)
       ON CONFLICT(day) DO UPDATE SET installs=installs+1, updated_at=excluded.updated_at`).bind(day, now()).run();
    // 📊 الجدول الموحّد site_analytics (تثبيتات الهواتف)
    await env.DB.prepare(
      `INSERT INTO site_analytics(day,views,installs,updated_at) VALUES(?,0,1,?)
       ON CONFLICT(day) DO UPDATE SET installs=installs+1, updated_at=excluded.updated_at`).bind(day, now()).run();
  } catch (e) { if (e instanceof HttpError) throw e; /* الجدول غير مهيّأ بعد */ }
  return json({ ok: true });
}
async function adminViews(env) {
  const t = now(), today = algiers(t).date;
  const row = await env.DB.prepare('SELECT views FROM page_views WHERE day=?').bind(today).first();
  const tot = await env.DB.prepare('SELECT COALESCE(SUM(views),0) AS n FROM page_views').first();
  const days = (await env.DB.prepare('SELECT day,views FROM page_views ORDER BY day DESC LIMIT 7').all()).results || [];
  // 📲 إحصاء تثبيتات التطبيق (مرن: لا يفشل إن لم يُهيّأ الجدول بعد)
  let insToday = 0, insTotal = 0;
  try {
    const it = await env.DB.prepare('SELECT installs FROM app_installs WHERE day=?').bind(today).first();
    const iT = await env.DB.prepare('SELECT COALESCE(SUM(installs),0) AS n FROM app_installs').first();
    insToday = it ? it.installs : 0;
    insTotal = iT ? iT.n : 0;
  } catch (e) { /* الجدول غير مهيّأ بعد */ }
  return json({ ok: true, date: today, today: row ? row.views : 0, total: tot ? tot.n : 0, days, installs_today: insToday, installs_total: insTotal });
}

// 📊 إحصائيات المنصة الموحّدة (GET /api/admin/analytics)
//  تعرض: زوار اليوم + إجمالي الزيارات الكلي + إجمالي تثبيتات المنصة على الهواتف.
//  تقرأ من الجدول الموحّد site_analytics، وترجع تلقائياً للجدولين القديمين إن لم يُهيّأ بعد.
async function adminAnalytics(env) {
  const today = algiers(now()).date;
  let todayViews = 0, totalViews = 0, totalInstalls = 0, todayInstalls = 0, ok = false;
  try {
    const row = await env.DB.prepare('SELECT views, installs FROM site_analytics WHERE day=?').bind(today).first();
    const tot = await env.DB.prepare('SELECT COALESCE(SUM(views),0) AS v, COALESCE(SUM(installs),0) AS i FROM site_analytics').first();
    todayViews = row ? (row.views || 0) : 0;
    todayInstalls = row ? (row.installs || 0) : 0;
    totalViews = tot ? (tot.v || 0) : 0;
    totalInstalls = tot ? (tot.i || 0) : 0;
    ok = true;
  } catch (e) { /* الجدول غير مهيّأ بعد — نرجع للجدولين القديمين */ }
  if (!ok) {
    try {
      const rp = await env.DB.prepare('SELECT views FROM page_views WHERE day=?').bind(today).first();
      const tp = await env.DB.prepare('SELECT COALESCE(SUM(views),0) AS n FROM page_views').first();
      todayViews = rp ? rp.views : 0; totalViews = tp ? tp.n : 0;
      const ri = await env.DB.prepare('SELECT installs FROM app_installs WHERE day=?').bind(today).first();
      const ti = await env.DB.prepare('SELECT COALESCE(SUM(installs),0) AS n FROM app_installs').first();
      todayInstalls = ri ? ri.installs : 0; totalInstalls = ti ? ti.n : 0;
    } catch (e) { /* الجداول غير مهيّأة بعد */ }
  }
  return json({ ok: true, date: today, today_views: todayViews, total_views: totalViews, today_installs: todayInstalls, total_installs: totalInstalls });
}

// عرض عام لمنشور (أخبار/وفيات) — بلا أي بيانات خاصة
function publicNewsView(p, liked, commentsCount) {
  return {
    id: p.id, ref: p.ref, kind: p.kind, kind_ar: NEWS_KIND[p.kind] || p.kind,
    deceased_name: p.deceased_name || null,
    burial_time: p.burial_time || null, burial_time_extra: p.burial_time_extra || null,
    cemetery: (p.cemetery_lat != null && p.cemetery_lng != null) ? { lat: p.cemetery_lat, lng: p.cemetery_lng } : null,
    cemetery_name: p.cemetery_name || null,
    condolence: (p.condolence_lat != null && p.condolence_lng != null) ? { lat: p.condolence_lat, lng: p.condolence_lng } : null,
    neighborhood: p.neighborhood || null,
    publisher: p.publisher_name || null,
    title: p.title || null, body: p.body || null,
    has_image: !!p.image_file_id, image_fid: p.image_file_id || null,
    views: p.views || 0, likes: p.likes_count || 0, liked: !!liked,
    comments_count: commentsCount == null ? (p.comments_count || 0) : commentsCount,
    created_at: p.created_at
  };
}

// 📰 القائمة العامة (يُمكن تصفيتها بالنوع: obituary | news)
async function newsPublic(req, env, url) {
  const kind = url.searchParams.get('kind');
  const where = kind === 'obituary' || kind === 'news' ? `AND n.kind='${kind}'` : '';
  const posts = (await env.DB.prepare(
    `SELECT n.*,
       (SELECT COUNT(*) FROM news_likes l WHERE l.post_id=n.id) AS likes_count,
       (SELECT COUNT(*) FROM news_comments c WHERE c.post_id=n.id AND c.status='visible') AS comments_count
     FROM news_posts n WHERE n.status='published' ${where} ORDER BY n.id DESC LIMIT 60`).all()).results || [];
  const liked = (await env.DB.prepare('SELECT post_id FROM news_likes WHERE ip=?').bind(ipOf(req)).all()).results || [];
  const likedSet = new Set(liked.map(x => x.post_id));
  return json({ ok: true, posts: posts.map(p => publicNewsView(p, likedSet.has(p.id))), burial_times: BURIAL_TIMES });
}

// 📰 منشور واحد + تعليقاته + زيادة العدّاد (المشاهدات) تلقائياً
async function newsOne(req, env, url) {
  const id = Number(url.searchParams.get('id'));
  const p = await env.DB.prepare(`SELECT * FROM news_posts WHERE id=? AND status='published'`).bind(id).first();
  if (!p) throw bad('المنشور غير موجود', 404);
  await env.DB.prepare('UPDATE news_posts SET views=views+1 WHERE id=?').bind(id).run();
  p.views = (p.views || 0) + 1;
  const comments = (await env.DB.prepare(
    `SELECT id,name,text,created_at FROM news_comments WHERE post_id=? AND status='visible' ORDER BY id DESC LIMIT 200`).bind(id).all()).results || [];
  const likes = (await env.DB.prepare('SELECT COUNT(*) AS n FROM news_likes WHERE post_id=?').bind(id).first()).n;
  const liked = await env.DB.prepare('SELECT 1 AS x FROM news_likes WHERE post_id=? AND ip=?').bind(id, ipOf(req)).first();
  const v = publicNewsView({ ...p, likes_count: likes }, liked, comments.length);
  return json({ ok: true, post: v, comments });
}

// ❤️ إعجاب/إلغاء إعجاب (قلب) — مزوّد بعدّاد الإعجابات الحيّ
async function newsLike(req, env) {
  if (!(await limit(env, 'nlk:' + ipOf(req), 120, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id);
  const p = await env.DB.prepare(`SELECT id FROM news_posts WHERE id=? AND status='published'`).bind(id).first();
  if (!p) throw bad('المنشور غير موجود', 404);
  const ip = ipOf(req);
  const has = await env.DB.prepare('SELECT 1 AS x FROM news_likes WHERE post_id=? AND ip=?').bind(id, ip).first();
  if (has) await env.DB.prepare('DELETE FROM news_likes WHERE post_id=? AND ip=?').bind(id, ip).run();
  else await env.DB.prepare('INSERT INTO news_likes(post_id,ip,created_at) VALUES(?,?,?)').bind(id, ip, now()).run();
  const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM news_likes WHERE post_id=?').bind(id).first()).n;
  return json({ ok: true, likes: n, liked: !has });
}

// 💬 تعليق (تعزية/دعاء في الوفيات أو نقاش في الأخبار)
async function newsComment(req, env) {
  if (!(await limit(env, 'ncm:' + ipOf(req), 20, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id), name = String(b.name || '').trim().slice(0, 60), text = String(b.text || '').trim().slice(0, 500);
  if (name.length < 2) throw bad('اكتب اسمك');
  if (text.length < 2) throw bad('اكتب تعليقك');
  const p = await env.DB.prepare(`SELECT id FROM news_posts WHERE id=? AND status='published'`).bind(id).first();
  if (!p) throw bad('المنشور غير موجود', 404);
  await env.DB.prepare('INSERT INTO news_comments(post_id,name,text,status,created_at) VALUES(?,?,?,?,?)').bind(id, name, text, 'visible', now()).run();
  return json({ ok: true });
}

// ✍️ النشر بالكود الخاص: ناشر معتمد (NWS-XXXX) ينشر إعلان وفاة أو خبراً
async function newsPublish(req, env) {
  if (!(await limit(env, 'npb:' + ipOf(req), 8, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const ct = req.headers.get('content-type') || '';
  let b = {}, file = null;
  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    for (const [k, v] of fd.entries()) {
      if (typeof v === 'string') b[k] = v;
      else if ((k === 'img' || k === 'image') && v && v.size) file = v;
    }
  } else b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
  if (!NEWS_CODE.test(code)) throw bad('كود الناشر غير صالح (الشكل NWS-XXXX)');
  const pub = await env.DB.prepare('SELECT * FROM news_publishers WHERE code=? AND active=1').bind(code).first();
  if (!pub) throw bad('كود الناشر غير معتمد — تواصل مع إدارة Theniet Go', 403);
  const kind = b.kind === 'obituary' ? 'obituary' : 'news';
  const image_file_id = file ? await uploadToTg(env, file, 'news.jpg') : null;
  const title = String(b.title || '').trim().slice(0, 120) || null;
  const body = String(b.body || '').trim().slice(0, 2000) || null;
  const ref = newsPostRef();
  if (kind === 'obituary') {
    const deceased = String(b.deceased_name || '').trim().slice(0, 60);
    if (deceased.length < 2) throw bad('اكتب اسم الفقيد (رحمه الله)');
    const burial = String(b.burial_time || '').trim().slice(0, 40);
    if (!burial) throw bad('اختر وقت الدفن');
    const extra = String(b.burial_time_extra || '').trim().slice(0, 40) || null;
    const cemLat = numOrNull(b.cemetery_lat), cemLng = numOrNull(b.cemetery_lng);
    const cemName = String(b.cemetery_name || '').trim().slice(0, 60) || 'مقبرة ثنية الحد';
    const condLat = numOrNull(b.condolence_lat), condLng = numOrNull(b.condolence_lng);
    const hood = String(b.neighborhood || '').trim().slice(0, 60) || null;
    try {
      await env.DB.prepare(
        `INSERT INTO news_posts(ref,kind,publisher_name,publisher_code,deceased_name,burial_time,burial_time_extra,
           cemetery_lat,cemetery_lng,cemetery_name,condolence_lat,condolence_lng,neighborhood,title,body,image_file_id,status,views,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)`
      ).bind(ref, kind, pub.name, code, deceased, burial, extra, cemLat, cemLng, cemName, condLat, condLng, hood, title, body, image_file_id, 'published', now(), now()).run();
    } catch (e) {
      // قاعدة بيانات لم يُطبَّق عليها ترحيل cemetery_name → نُكمل النشر بدونه حتى لا يتعطّل الإعلان
      await env.DB.prepare(
        `INSERT INTO news_posts(ref,kind,publisher_name,publisher_code,deceased_name,burial_time,burial_time_extra,
           cemetery_lat,cemetery_lng,condolence_lat,condolence_lng,neighborhood,title,body,image_file_id,status,views,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)`
      ).bind(ref, kind, pub.name, code, deceased, burial, extra, cemLat, cemLng, condLat, condLng, hood, title, body, image_file_id, 'published', now(), now()).run();
    }
    try { await botSend(env, 'admin', `🕊️ <b>إعلان وفاة جديد</b> (${esc(pub.name)})\n${esc(deceased)} رحمه الله\n⏱ وقت الدفن: ${esc(burial)}${extra ? ' — ' + esc(extra) : ''}${hood ? '\n🏠 التعزية: ' + esc(hood) : ''}\n🆔 ${esc(ref)}`); } catch { }
    return json({ ok: true, ref, kind }, 201);
  }
  if (!body && !image_file_id) throw bad('اكتب نصّ الخبر أو أرفق صورة');
  await env.DB.prepare(
    `INSERT INTO news_posts(ref,kind,publisher_name,publisher_code,title,body,image_file_id,status,views,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,0,?,?)`
  ).bind(ref, kind, pub.name, code, title, body, image_file_id, 'published', now(), now()).run();
  try { await botSend(env, 'admin', `📢 <b>خبر جديد</b> (${esc(pub.name)})\n${esc(title || (body || '').slice(0, 60))}\n🆔 ${esc(ref)}`); } catch { }
  return json({ ok: true, ref, kind }, 201);
}

// 🖼️ خدمة صورة منشور (من مخزن تيليغرام) — صور المنشورات + صور اقتراحات الزوّار
async function newsPhoto(req, env, url) {
  if (!(await limit(env, 'nph:' + ipOf(req), 300, 300))) throw bad('محاولات كثيرة', 429);
  const fid = String(url.searchParams.get('fid') || '');
  if (!fid || fid.length > 400) throw bad('لا توجد صورة', 404);
  let own = await env.DB.prepare('SELECT 1 AS x FROM news_posts WHERE image_file_id=? LIMIT 1').bind(fid).first();
  if (!own && (await tableOk(env, 'news_suggestions'))) own = await env.DB.prepare('SELECT 1 AS x FROM news_suggestions WHERE image_file_id=? LIMIT 1').bind(fid).first();
  if (!own) throw bad('لا توجد صورة', 404);
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذر جلب الصورة', 502);
  return new Response(r.body, { headers: { 'content-type': /\.png$/i.test(f.file_path) ? 'image/png' : 'image/jpeg', 'cache-control': 'public, max-age=3600', ...CORS } });
}

// 🛡️ لوحة الإدارة: كل المنشورات + الناشرون + التعليقات
async function adminNews(env) {
  const posts = (await env.DB.prepare(
    `SELECT n.*,
       (SELECT COUNT(*) FROM news_likes l WHERE l.post_id=n.id) AS likes_count,
       (SELECT COUNT(*) FROM news_comments c WHERE c.post_id=n.id AND c.status='visible') AS comments_count
     FROM news_posts n ORDER BY n.id DESC LIMIT 200`).all()).results || [];
  const publishers = (await env.DB.prepare('SELECT * FROM news_publishers ORDER BY id DESC LIMIT 200').all()).results || [];
  const comments = (await env.DB.prepare(
    `SELECT c.*, n.ref AS post_ref FROM news_comments c LEFT JOIN news_posts n ON n.id=c.post_id
     WHERE c.status='visible' ORDER BY c.id DESC LIMIT 120`).all()).results || [];
  return json({ ok: true, posts, publishers, comments, kinds: NEWS_KIND, burial_times: BURIAL_TIMES });
}
// 🛡️ إنشاء/تجمد/حذف ناشر معتمد — يُرسل الكود للمدير العام لينسخه ويسلّمه للناشر
async function adminNewsPublisher(req, env) {
  const b = await req.json().catch(() => ({}));
  if (b.id && b.action) {
    const id = Number(b.id);
    if (b.action === 'toggle') { await env.DB.prepare('UPDATE news_publishers SET active=CASE WHEN active=1 THEN 0 ELSE 1 END WHERE id=?').bind(id).run(); return json({ ok: true }); }
    if (b.action === 'delete') { await env.DB.prepare('DELETE FROM news_publishers WHERE id=?').bind(id).run(); return json({ ok: true }); }
    throw bad('إجراء غير معروف');
  }
  const name = String(b.name || '').trim().slice(0, 60);
  const phone = normPhone(b.phone);
  if (name.length < 2 || !phone) throw bad('اكتب اسم الناشر ورقم هاتفه');
  const code = newsCode();
  const r = await env.DB.prepare('INSERT INTO news_publishers(code,name,phone,active,created_at) VALUES(?,?,?,1,?)').bind(code, name, phone, now()).run();
  return json({ ok: true, id: r.meta.last_row_id, code, name, phone });
}
// 🛡️ تعديل حالة المنشور (إخفاء/نشر/حذف)
async function adminNewsModerate(req, env) {
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id);
  if (!id) throw bad('حدّد المنشور');
  if (b.action === 'hide') { await env.DB.prepare("UPDATE news_posts SET status='hidden', updated_at=? WHERE id=?").bind(now(), id).run(); return json({ ok: true, status: 'hidden' }); }
  if (b.action === 'publish') { await env.DB.prepare("UPDATE news_posts SET status='published', updated_at=? WHERE id=?").bind(now(), id).run(); return json({ ok: true, status: 'published' }); }
  if (b.action === 'delete') {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM news_comments WHERE post_id=?').bind(id),
      env.DB.prepare('DELETE FROM news_likes WHERE post_id=?').bind(id),
      env.DB.prepare('DELETE FROM news_posts WHERE id=?').bind(id)
    ]);
    return json({ ok: true, deleted: true });
  }
  throw bad('إجراء غير معروف');
}
// 🛡️ حذف أي تعليق مسيء (من المدير العام)
async function adminNewsComment(req, env) {
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id);
  if (!id) throw bad('حدّد التعليق');
  if (b.action === 'delete') { await env.DB.prepare("UPDATE news_comments SET status='deleted' WHERE id=?").bind(id).run(); return json({ ok: true }); }
  throw bad('إجراء غير معروف');
}

// =====================================================================
//  📰📥 تبويب «أخبار ثنية الحد» — نشر مباشر من لوحة الإدارة + اقتراحات الزوّار
// =====================================================================
// 🛡️ نشر خبر محلي مباشرةً من لوحة الإدارة (المدير العام والمراقبون — بلا كود ناشر)
async function adminNewsCreate(req, env) {
  const ct = req.headers.get('content-type') || '';
  let b = {}, file = null;
  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    for (const [k, v] of fd.entries()) {
      if (typeof v === 'string') b[k] = v;
      else if ((k === 'img' || k === 'image' || k === 'news') && v && v.size) file = v;
    }
  } else b = await req.json().catch(() => ({}));
  const title = String(b.title || '').trim().slice(0, 120) || null;
  const body = String(b.body || '').trim().slice(0, 2000) || null;
  if (!body && !file) throw bad('اكتب نصّ الخبر أو أرفق صورة');
  const image_file_id = file ? await uploadToTg(env, file, 'news.jpg') : null;
  const publisher = String(b.publisher_name || '').trim().slice(0, 60) || 'إدارة Theniet Go 👑';
  const ref = newsPostRef();
  const r = await env.DB.prepare(
    `INSERT INTO news_posts(ref,kind,publisher_name,publisher_code,title,body,image_file_id,status,views,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,0,?,?)`
  ).bind(ref, 'news', publisher, 'ADMIN', title, body, image_file_id, 'published', now(), now()).run();
  return json({ ok: true, id: r.meta.last_row_id, ref }, 201);
}

// 🛡️ قائمة الأخبار المقترحة من الزوّار (بانتظار المراجعة أولاً)
async function adminNewsSuggestions(env) {
  if (!(await tableOk(env, 'news_suggestions'))) return json({ ok: true, suggestions: [] });
  const suggestions = (await env.DB.prepare(
    `SELECT * FROM news_suggestions ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, id DESC LIMIT 200`).all()).results || [];
  return json({ ok: true, suggestions });
}

// 🛡️ مراجعة اقتراح: نشر (يُنشأ خبر رسمي من الاقتراح) · رفض · حذف
async function adminNewsSuggestion(req, env) {
  if (!(await tableOk(env, 'news_suggestions'))) throw bad('خدمة الاقتراحات غير مهيّأة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id);
  if (!id) throw bad('حدّد الاقتراح');
  const s = await env.DB.prepare('SELECT * FROM news_suggestions WHERE id=?').bind(id).first();
  if (!s) throw bad('الاقتراح غير موجود', 404);
  if (b.action === 'reject') { await env.DB.prepare("UPDATE news_suggestions SET status='rejected', reviewed_at=? WHERE id=?").bind(now(), id).run(); return json({ ok: true, status: 'rejected' }); }
  if (b.action === 'delete') { await env.DB.prepare('DELETE FROM news_suggestions WHERE id=?').bind(id).run(); return json({ ok: true, deleted: true }); }
  if (b.action === 'publish') {
    // يمكن للمدير تعديل العنوان/النصّ قبل النشر — وإلا يُنشر كما اقترحه الزائر
    const title = String(b.title != null ? b.title : (s.title || '')).trim().slice(0, 120) || null;
    const body = String(b.body != null ? b.body : (s.body || '')).trim().slice(0, 2000) || null;
    if (!body && !s.image_file_id) throw bad('لا يوجد نصّ أو صورة لهذا الاقتراح');
    const ref = newsPostRef();
    const publisher = 'اقتراح زائر — ' + (String(s.name || '').trim().slice(0, 40) || 'زائر');
    const r = await env.DB.prepare(
      `INSERT INTO news_posts(ref,kind,publisher_name,publisher_code,title,body,image_file_id,status,views,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,0,?,?)`
    ).bind(ref, 'news', publisher, 'SUGGEST', title, body, s.image_file_id || null, 'published', now(), now()).run();
    await env.DB.prepare("UPDATE news_suggestions SET status='published', post_id=?, reviewed_at=? WHERE id=?").bind(r.meta.last_row_id, now(), id).run();
    return json({ ok: true, post_id: r.meta.last_row_id, ref });
  }
  throw bad('إجراء غير معروف');
}

// 📥 اقتراح الزائر لخبر محلي (نصّ + صورة اختيارية) — يبقى «pending» حتى يراجعه المدير العام
async function newsSuggest(req, env) {
  if (!(await limit(env, 'nsg:' + ipOf(req), 6, 3600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await tableOk(env, 'news_suggestions'))) throw bad('خدمة اقتراح الأخبار غير مهيّأة بعد', 503);
  const ct = req.headers.get('content-type') || '';
  let b = {}, file = null;
  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    for (const [k, v] of fd.entries()) {
      if (typeof v === 'string') b[k] = v;
      else if ((k === 'img' || k === 'image' || k === 'suggest') && v && v.size) file = v;
    }
  } else b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60);
  if (name.length < 2) throw bad('اكتب اسمك');
  const title = String(b.title || '').trim().slice(0, 120) || null;
  const body = String(b.body || '').trim().slice(0, 1500) || null;
  if ((title || '').length < 4 && (body || '').length < 10) throw bad('اكتب عنوان الخبر وتفاصيله');
  const phone = normPhone(b.phone) || null;
  const image_file_id = file ? await uploadToTg(env, file, 'news-suggest.jpg') : null;
  const r = await env.DB.prepare(
    `INSERT INTO news_suggestions(name,phone,title,body,image_file_id,status,created_at) VALUES(?,?,?,?,?,?,?)`
  ).bind(name, phone, title, body, image_file_id, 'pending', now()).run();
  try { await botSend(env, 'admin', `📥 <b>اقتراح خبر محلي جديد</b> (${esc(name)})\n${esc(title || (body || '').slice(0, 80))}\n🆔 SUG-${r.meta.last_row_id} — راجعه من لوحة الإدارة`); } catch { }
  return json({ ok: true, id: r.meta.last_row_id }, 201);
}

// =====================================================================
//  💬 نظام طلب تخفيض في السعر (التفاوض الذكي) — الزبون يطلب خصماً والبائع يقرّر
// =====================================================================
const PRICE_KIND_AR = { shop: '🏪 محل', market: '🛍️ منشور سوق', estate: '🏠 عقار', promo: '🔥 عرض خاص' };

// 👑 نص التهنئة الرسمي باسم منصة Theniet Go (رسالة واتساب/SMS جاهزة للزبون)
function priceApprovalText(shopName, discount, itemTitle, newPrice) {
  return '👑 منصة Theniet Go تُبشّرك! لقد وافق صاحب المحل/البائع ' + (shopName || '') +
    ' على طلبك وخفّض لك مبلغ ' + Math.round(discount) + ' دج في ' + (itemTitle || 'المنتج') +
    ' ليصبح السعر الجديد ' + Math.round(newPrice) + ' دج. تفضّل بإتمام طلبك الآن عبر المنصة!';
}

// 💬 الزبون يطلب تخفيضاً على منتج/سيارة/منزل ويُرسَل الطلب لصاحب المحل أو البائع
async function priceRequestCreate(req, env) {
  if (!(await limit(env, 'prc:' + ipOf(req), 15, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.customer_phone);
  if (!phone) throw bad('اكتب رقم هاتفك حتى يصل الطلب للبائع');
  await blockGuard(env, phone);
  const name = String(b.customer_name || '').trim().slice(0, 60) || 'زبون';
  const kind = PRICE_KIND_AR[b.kind] ? b.kind : 'shop';
  const itemTitle = String(b.item_title || '').trim().slice(0, 120) || 'منتج معروض';
  const shopName = String(b.shop_name || '').trim().slice(0, 120) || null;
  const sellerCode = String(b.seller_code || '').trim().toUpperCase() || null;
  const listPrice = Math.max(0, Math.floor(num(b.list_price, 0)));
  const refId = String(b.ref_id || '').trim().slice(0, 40) || null;
  const note = String(b.note || '').trim().slice(0, 200) || null;
  const t = now();
  const r = await env.DB.prepare(
    `INSERT INTO price_requests(kind,ref_id,item_title,shop_name,seller_code,list_price,customer_name,customer_phone,status,note,created_at)
     VALUES(?,?,?,?,?,?,?,?,'pending',?,?)`)
    .bind(kind, refId, itemTitle, shopName, sellerCode, listPrice, name, phone, note, t).run().catch(() => null);
  if (!r) throw bad('المنظومة غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const id = r.meta.last_row_id;
  // 🔔 تنبيه فوري لصاحب المحل/البائع داخل حسابه (جرس بوابة التاجر partner.html)
  if (sellerCode) {
    try {
      await env.DB.prepare('INSERT INTO partner_notifications(seller_code,kind,title,body,ref_id,is_read,created_at) VALUES(?,?,?,?,?,0,?)')
        .bind(sellerCode, 'price_request', '💬 طلب تخفيض في السعر',
          `${name} يطلب تخفيضاً في «${itemTitle}» (السعر الحالي ${money(listPrice)}). رقمه: ${phone}`, String(id), t).run();
    } catch { }
  }
  try {
    await botSend(env, 'admin', `💬 <b>طلب تخفيض جديد #${id}</b>\n${PRICE_KIND_AR[kind]}\n🏷 ${esc(itemTitle)}\n🏪 ${esc(shopName || '—')}${sellerCode ? ' (' + esc(sellerCode) + ')' : ''}\n💰 السعر الحالي: ${money(listPrice)}\n👤 ${esc(name)} — ${intl(phone)}`);
  } catch { }
  return json({ ok: true, id, status: 'pending' }, 201);
}

// 📋 قائمة طلبات التخفيض لصاحب المحل/البائع (تُغذّي بطاقة التفاوض في partner.html)
async function priceRequestsForSeller(req, env) {
  if (!(await limit(env, 'prl:' + ipOf(req), 120, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const s = await sellerAuth(env, b.code);
  const items = await safeAll(env,
    `SELECT id,kind,ref_id,item_title,shop_name,list_price,customer_name,customer_phone,status,discount_dzd,new_price,note,created_at,decided_at
       FROM price_requests WHERE seller_code=? ORDER BY (status='pending') DESC, id DESC LIMIT 200`, s.code);
  return json({ ok: true, pending: items.filter(x => x.status === 'pending').length, requests: items });
}

// ❌ لا (السعر نهائي) أو ✅ نعم (موافق على التخفيض ➔ يكتب مبلغ الخصم ويُحسب السعر الجديد تلقائياً)
async function priceRequestDecide(req, env) {
  if (!(await limit(env, 'prd:' + ipOf(req), 120, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const s = await sellerAuth(env, b.code);
  const id = Number(b.id);
  if (!id) throw bad('حدّد الطلب');
  const r = await env.DB.prepare('SELECT * FROM price_requests WHERE id=? AND seller_code=?').bind(id, s.code).first();
  if (!r) throw bad('الطلب غير موجود', 404);
  if (r.status !== 'pending') throw bad('تمت معالجة هذا الطلب مسبقاً', 409);
  const t = now();
  if (b.action === 'approve') {
    const discount = Math.max(0, Math.floor(num(b.discount_dzd, 0)));
    if (discount <= 0) throw bad('اكتب قيمة التخفيض بالدج');
    if (r.list_price > 0 && discount >= r.list_price) throw bad('قيمة التخفيض يجب أن تكون أقل من السعر الحالي');
    const newPrice = Math.max(0, (r.list_price || 0) - discount);
    await env.DB.prepare('UPDATE price_requests SET status=?, discount_dzd=?, new_price=?, decided_at=? WHERE id=?')
      .bind('approved', discount, newPrice, t, id).run();
    // 🔔 إشعار فوري لجرس الزبون (🔔) بالمبلغ الجديد المخفّض
    await pushCustomer(env, r.customer_phone, 'price', '🔥 تخفيض مقبول على طلبك',
      `🎉 وافق البائع على طلبك! خفّض لك ${money(discount)} في «${r.item_title}» — السعر الجديد ${money(newPrice)}.`,
      '/shops#' + (r.ref_id || ''), id);
    const waText = priceApprovalText(r.shop_name || s.name, discount, r.item_title, newPrice);
    const ph = normPhone(r.customer_phone);
    return json({ ok: true, status: 'approved', discount_dzd: discount, new_price: newPrice,
      customer_phone: r.customer_phone, customer_name: r.customer_name,
      wa_link: ph ? waLink(ph, waText) : null, sms_text: waText, message: waText });
  }
  await env.DB.prepare('UPDATE price_requests SET status=?, new_price=?, decided_at=? WHERE id=?')
    .bind('rejected', r.list_price, t, id).run();
  await pushCustomer(env, r.customer_phone, 'price', '💬 ردّ البائع على طلبك',
    `نعتذر، السعر الحالي «${money(r.list_price)}» نهائي على «${r.item_title}». شكراً لتفهّمك.`,
    '/shops#' + (r.ref_id || ''), id);
  return json({ ok: true, status: 'rejected' });
}

// 🔎 الزبون يتحقّق من حالة طلبه (لمتابعة الإشعار الداخلي)
async function priceRequestStatus(req, env, url) {
  const id = Number(url.searchParams.get('id'));
  const phone = normPhone(url.searchParams.get('phone'));
  if (!id || !phone) throw bad('حدّد الطلب');
  const r = await safeFirst(env,
    'SELECT id,status,item_title,list_price,discount_dzd,new_price,shop_name,created_at,decided_at FROM price_requests WHERE id=? AND customer_phone=?', id, phone);
  if (!r) throw bad('الطلب غير موجود', 404);
  return json({ ok: true, request: r });
}

// 📋 لوحة المدير: كل طلبات التخفيض (مراقبة)
async function adminPriceRequests(env) {
  const rows = await safeAll(env, "SELECT * FROM price_requests ORDER BY (status='pending') DESC, id DESC LIMIT 300");
  return json({ ok: true, requests: rows });
}

// =====================================================================
//  💼 التوظيف وعروض العمل وطلبات الشغل — رواق مجتمعي في ثنية الحد
// =====================================================================
const JOB_SCOPES = { commune: '🏘️ بلدية ثنية الحد', wilaya: '🗺️ ولاية تيسمسيلت', national: '🇩🇿 عبر التراب الوطني' };
const JOB_ISSUERS = { public: '🏛️ قطاع الدولة / مسابقة عمومية', private: '🏢 شركة خاصة', shop: '🏪 محل تجاري / ورشة' };
// 🙋 أنواع المهن/الأعمال المطلوبة في طلبات العمل «مطلوب عمل» (قائمة واضحة للباحثين عن شغل)
const JOB_TYPES = {
  barber: '✂️ حلاق / حلاقة',
  cook: '👨‍🍳 طباخ / طباخة (مطاعم وحلويات)',
  cleaner: '🧹 تنظيف بيوت (للعائلات)',
  seller: '🛍️ بائع / بائعة في محل',
  worker: '🛠️ عامل / بدون مهنة محددة',
  other: 'أخرى'
};
const JOB_REF = id => 'JOB-' + (1000 + id);

// ✅ التحقّق من هوية الناشر: كود أخبار NWS-XXXX (المكلفون بنشر الأخبار والوفيات) أو كود محل/شركة/بائع معتمد
async function jobPublisherAuth(env, code) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) return null;
  if (NEWS_CODE.test(c)) {
    const p = await safeFirst(env, 'SELECT code,name FROM news_publishers WHERE code=? AND active=1', c);
    if (p) return { code: c, name: p.name || 'ناشر الأخبار', kind: 'news' };
  }
  const s = await sellerResolve(env, c);
  if (s && s.active && !s.frozen) return { code: s.code, name: s.name || 'معلن', kind: 'seller' };
  return null;
}

// 📢 القائمة العامة: عروض التوظيف المنشورة + طلبات العمل «مطلوب عمل»
async function jobsPublic(req, env, url) {
  const f = await flags(env);
  const offers = await safeAll(env,
    `SELECT id,ref,scope,issuer,org_name,title,description,image_fid,contact,created_at
       FROM job_offers WHERE status='published' ORDER BY id DESC LIMIT 120`);
  // 🙋 الباحثون عن عمل — قراءة تدريجية آمنة (تعمل مع وبدون أعمدة الميزات الجديدة)
  const seekCols = f.jobSeekCols
    ? 'id,full_name,phone,education,skill,note,job_type,hide_phone,cert_fid,created_at'
    : 'id,full_name,phone,education,skill,note,created_at';
  const seekers = await safeAll(env, `SELECT ${seekCols} FROM job_seekers WHERE active=1 ORDER BY id DESC LIMIT 120`);
  return json({ ok: true, scopes: JOB_SCOPES, issuers: JOB_ISSUERS, job_types: JOB_TYPES,
    offers: offers.map(o => ({
      id: o.id, ref: o.ref, scope: o.scope, scope_ar: JOB_SCOPES[o.scope] || o.scope,
      issuer: o.issuer, issuer_ar: JOB_ISSUERS[o.issuer] || o.issuer, org_name: o.org_name, title: o.title,
      description: o.description, has_image: !!o.image_fid, image_fid: o.image_fid || null, contact: o.contact, created_at: o.created_at
    })),
    seekers: seekers.map(s => ({
      id: s.id, name: s.full_name, education: s.education, skill: s.skill, note: s.note,
      job_type: s.job_type || null, job_type_ar: JOB_TYPES[s.job_type] || null,
      cert_fid: s.cert_fid || null,
      hide_phone: s.hide_phone ? 1 : 0,
      phone: s.hide_phone ? null : s.phone,   // 🔒 الرقم محمي ومخفي افتراضياً
      created_at: s.created_at
    }))
  });
}

// 📢 نشر عرض توظيف (ينشره المكلفون بالأخبار/الإدارة أو أصحاب المحلات والشركات)
async function jobOfferCreate(req, env) {
  if (!(await limit(env, 'jof:' + ipOf(req), 12, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const ct = req.headers.get('content-type') || '';
  let b = {}, file = null;
  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    for (const [k, v] of fd.entries()) {
      if (typeof v === 'string') b[k] = v;
      else if ((k === 'img' || k === 'image') && v && v.size) file = v;
    }
  } else b = await req.json().catch(() => ({}));
  const pub = await jobPublisherAuth(env, b.code);
  if (!pub) throw bad('كود النشر غير معتمد — أدخل كود الناشر (NWS-XXXX) أو كود محل/شركة معتمد', 403);
  const scope = JOB_SCOPES[b.scope] ? b.scope : 'commune';
  const issuer = JOB_ISSUERS[b.issuer] ? b.issuer : 'shop';
  const orgName = String(b.org_name || '').trim().slice(0, 120) || pub.name;
  const title = String(b.title || '').trim().slice(0, 120);
  if (title.length < 3) throw bad('اكتب عنوان المنصب (الوظيفة المطلوبة)');
  const description = String(b.description || '').trim().slice(0, 2000) || null;
  const contact = String(b.contact || '').trim().slice(0, 120) || null;
  const image_fid = file ? await uploadToTg(env, file, 'job.jpg') : null;
  const r = await env.DB.prepare(
    `INSERT INTO job_offers(ref,scope,issuer,org_name,title,description,image_fid,contact,publisher_code,status,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,'published',?)`)
    .bind('TMP-' + randHex(6), scope, issuer, orgName, title, description, image_fid, contact, pub.code, now()).run();
  const id = r.meta.last_row_id, ref = JOB_REF(id);
  await env.DB.prepare('UPDATE job_offers SET ref=? WHERE id=?').bind(ref, id).run();
  try { await botSend(env, 'admin', `💼 <b>عرض توظيف جديد ${esc(ref)}</b>\n${JOB_ISSUERS[issuer]}\n${esc(orgName)}\n🏷 ${esc(title)}\n📍 ${JOB_SCOPES[scope]}`); } catch { }
  return json({ ok: true, ref, id }, 201);
}

// 📝 التقديم على عرض توظيف (تصل ملفات المتقدمين لصاحب العرض والإدارة)
async function jobApply(req, env) {
  if (!(await limit(env, 'jap:' + ipOf(req), 15, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const jobId = Number(b.job_id);
  if (!jobId) throw bad('حدّد العرض');
  const job = await safeFirst(env, "SELECT id,ref,title,org_name,publisher_code FROM job_offers WHERE id=? AND status='published'", jobId);
  if (!job) throw bad('هذا العرض غير متوفر', 404);
  const fullName = String(b.full_name || '').trim().slice(0, 80);
  const phone = normPhone(b.phone);
  if (fullName.length < 2) throw bad('اكتب الاسم واللقب');
  if (!phone) throw bad('اكتب رقم هاتفك');
  await blockGuard(env, phone);
  const education = String(b.education || '').trim().slice(0, 120) || null;
  const experience = String(b.experience || '').trim().slice(0, 200) || null;
  const note = String(b.note || '').trim().slice(0, 500) || null;
  await env.DB.prepare("INSERT INTO job_applications(job_id,full_name,phone,education,experience,note,status,created_at) VALUES(?,?,?,?,?,?,'new',?)")
    .bind(jobId, fullName, phone, education, experience, note, now()).run();
  if (job.publisher_code) {
    try {
      await env.DB.prepare('INSERT INTO partner_notifications(seller_code,kind,title,body,ref_id,is_read,created_at) VALUES(?,?,?,?,?,0,?)')
        .bind(job.publisher_code, 'job_apply', '📝 طلب ترشّح جديد على عرضك',
          `${fullName} — ${education || 'المستوى غير محدّد'} — خبرة: ${experience || 'بدون'} — ${phone} (عرض: ${job.title})`, String(jobId), now()).run();
    } catch { }
  }
  try { await botSend(env, 'admin', `📝 <b>ترشّح جديد — ${esc(job.ref || ('JOB-' + jobId))}</b>\n${esc(job.org_name || '')}\n🏷 ${esc(job.title)}\n👤 ${esc(fullName)} — ${intl(phone)}\n🎓 ${esc(education || '—')}\n💼 ${esc(experience || '—')}`); } catch { }
  return json({ ok: true }, 201);
}

// 🙋 نشر طلب عمل «مطلوب عمل» من باحث عن شغل (يراه أصحاب المحلات والشركات) — يدعم صورة الشهادة
async function jobSeekerCreate(req, env) {
  if (!(await limit(env, 'jsk:' + ipOf(req), 15, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const ct = req.headers.get('content-type') || '';
  let b = {}, file = null;
  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    for (const [k, v] of fd.entries()) {
      if (typeof v === 'string') b[k] = v;
      else if ((k === 'cert' || k === 'img' || k === 'image') && v && v.size) file = v;
    }
  } else b = await req.json().catch(() => ({}));
  const fullName = String(b.full_name || '').trim().slice(0, 80);
  const phone = normPhone(b.phone);
  if (fullName.length < 2) throw bad('اكتب الاسم واللقب');
  if (!phone) throw bad('اكتب رقم هاتفك');
  await blockGuard(env, phone);
  const jobType = JOB_TYPES[b.job_type] ? b.job_type : 'other';
  const education = String(b.education || '').trim().slice(0, 120) || null;
  const skill = String(b.skill || b.experience || '').trim().slice(0, 160) || null;
  const note = String(b.note || '').trim().slice(0, 500) || null;
  // 🔒 الخصوصية الإلزامية الافتراضية: إخفاء رقم الهاتف مفعّل ما لم يُطلَب خلاف ذلك صراحةً
  const hideRaw = String(b.hide_phone == null ? '' : b.hide_phone).trim();
  const hidePhone = (hideRaw === '' || /^(1|true|on|yes|hide)$/i.test(hideRaw)) ? 1 : 0;
  const cert_fid = file ? await uploadToTg(env, file, 'job-cert.jpg') : null;
  const f = await flags(env);
  let ins;
  if (f.jobSeekCols) {
    ins = await env.DB.prepare('INSERT INTO job_seekers(full_name,phone,education,skill,note,job_type,hide_phone,cert_fid,active,created_at) VALUES(?,?,?,?,?,?,?,?,1,?)')
      .bind(fullName, phone, education, skill, note, jobType, hidePhone, cert_fid, now()).run();
  } else {
    ins = await env.DB.prepare('INSERT INTO job_seekers(full_name,phone,education,skill,note,active,created_at) VALUES(?,?,?,?,?,1,?)')
      .bind(fullName, phone, education, skill, note, now()).run();
  }
  const sid = ins.meta.last_row_id;
  try { await botSend(env, 'admin', `🙋 <b>طلب عمل جديد (مطلوب عمل)</b>\n👤 ${esc(fullName)} — ${intl(phone)}\n🧰 ${esc(JOB_TYPES[jobType] || '—')}\n🎓 ${esc(education || '—')}\n🛠 ${esc(skill || '—')}${cert_fid ? '\n📎 شهادة مرفقة' : ''}${hidePhone ? '\n🔒 الرقم مخفي (المراسلة عبر المحادثة الآمنة داخل التطبيق)' : ''}`); } catch { }
  return json({ ok: true, id: sid, hide_phone: hidePhone }, 201);
}

// 🖼️ خدمة صورة إعلان التوظيف (من مخزن تيليغرام)
async function jobPhoto(req, env, url) {
  if (!(await limit(env, 'jph:' + ipOf(req), 300, 300))) throw bad('محاولات كثيرة', 429);
  const fid = String(url.searchParams.get('fid') || '');
  if (!fid) throw bad('لا توجد صورة', 404);
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذر جلب الصورة', 502);
  return new Response(r.body, { headers: { 'content-type': /\.png$/i.test(f.file_path) ? 'image/png' : 'image/jpeg', 'cache-control': 'public, max-age=86400', ...CORS } });
}

// 💼 لوحة المدير: التوظيف (العروض + الترشّحات + طلبات العمل) مع الإشراف
async function adminJobs(env) {
  const offers = await safeAll(env, 'SELECT * FROM job_offers ORDER BY id DESC LIMIT 300');
  const applications = await safeAll(env, 'SELECT * FROM job_applications ORDER BY id DESC LIMIT 300');
  const seekers = await safeAll(env, 'SELECT * FROM job_seekers ORDER BY id DESC LIMIT 300');
  return json({ ok: true, offers, applications, seekers, scopes: JOB_SCOPES, issuers: JOB_ISSUERS });
}
async function adminJobModerate(req, env) {
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id);
  const status = ['published', 'hidden', 'rejected'].includes(b.status) ? b.status : null;
  if (!id || !status) throw bad('معطيات غير صالحة');
  await env.DB.prepare('UPDATE job_offers SET status=? WHERE id=?').bind(status, id).run();
  return json({ ok: true, id, status });
}

// =====================================================================
//  🏛️ التوظيف الرسمي في الجزائر — ANEM (Wassit) · الوظيف العمومي DGFP · المسابقات
//  جلب تلقائي (best-effort) + كاش في D1 (جدول job_official) مع رابط التسجيل الرسمي
// =====================================================================
const JOB_OFFICIAL_SOURCES = [
  { key: 'anem', name_ar: '🏛️ الوكالة الوطنية للتشغيل (ANEM · Wassit)', home: 'https://wassitonline.anem.dz', reg: 'https://applicant.anem.dz/sinscrire/demandeur', list: 'https://wassitonline.anem.dz/SearchOffers', label: 'مرصد عروض العمل والتشغيل — التسجيل كباحث عن عمل (ANEM · Wassit)' },
  { key: 'dgfp', name_ar: '🏛️ المديرية العامة للوظيف العمومي (DGFP)', home: 'https://www.dgfp.gov.dz/ar/concours.asp', reg: 'https://www.dgfp.gov.dz/ar/concours.asp', list: 'https://www.dgfp.gov.dz/ar/concours.asp', label: 'المسابقات والإعلانات الرسمية للوظيف العمومي (DGFP)' },
  { key: 'concours', name_ar: '🏛️ المسابقات على أساس الشهادة (الوظيف العمومي)', home: 'http://concours-fonction-publique.gov.dz/ar/index.asp', reg: 'http://concours-fonction-publique.gov.dz/ar/index.asp', list: 'http://concours-fonction-publique.gov.dz/ar/index.asp', label: 'بوابة المسابقات على أساس الشهادة في الوظيف العمومي' }
];

// 🌐 كشط خفيف آمن لروابط العروض/المسابقات من صفحة رسمية (مع مهلة قصيرة) — يعيد [] عند أي فشل
async function fetchOfficialLinks(src) {
  const out = [], seen = new Set();
  try {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 7000);
    let r;
    try {
      r = await fetch(src.list, { headers: { 'user-agent': 'ThenietGo/1.0 (+https://theniet-go)' }, signal: ctl.signal });
    } finally { clearTimeout(to); }
    if (!r || !r.ok) return out;
    const html = (await r.text()).slice(0, 400000);
    const re = /<a\s+[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]{0,180}?)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) && out.length < 8) {
      const href = m[1], text = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (!href || href.startsWith('#') || /^javascript:/i.test(href)) continue;
      if (!/(concours|recrut|emploi|offre|poste|inscription|demandeur|actualit|تسجيل|توظيف|مسابقة|منصب|ترشح|إعلان)/i.test(href + ' ' + text)) continue;
      if (text.length < 6) continue;
      let abs;
      try { abs = new URL(href, src.list).href; } catch { continue; }
      if (seen.has(abs)) continue; seen.add(abs);
      out.push({ title: text.slice(0, 140), url: abs });
    }
  } catch (e) { /* تجاهل: نكمل بروابط المنصّات الرسمية الثابتة */ }
  return out;
}

// 🔄 تحديث مخزون عروض التوظيف الرسمية في D1 (كشط + ضمان روابط المنصّات الرسمية دائماً)
async function refreshOfficialJobs(env) {
  if (!(await tableOk(env, 'job_official'))) return 0;
  const t = now();
  let count = 0;
  for (const src of JOB_OFFICIAL_SOURCES) {
    const links = await fetchOfficialLinks(src);
    try { await env.DB.prepare('DELETE FROM job_official WHERE source=?').bind(src.key).run(); } catch { }
    const rows = links.length ? links : [{ title: src.label, url: src.reg }];
    for (const l of rows) {
      try {
        await env.DB.prepare('INSERT INTO job_official(source,source_ar,title,org,info,url,deadline,fetched_at) VALUES(?,?,?,?,?,?,?,?)')
          .bind(src.key, src.name_ar, l.title, src.name_ar, null, l.url, null, t).run();
        count++;
      } catch { }
    }
  }
  try { await env.DB.prepare("INSERT INTO settings(key,value) VALUES('jobs_official_at',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(String(t)).run(); } catch { }
  return count;
}

// 🏛️ القائمة العامة لعروض التوظيف والمسابقات الرسمية (كاش D1 يتجدّد كل 6 ساعات)
async function jobsOfficialPublic(req, env, url) {
  try {
    const at = await safeFirst(env, "SELECT value FROM settings WHERE key='jobs_official_at'");
    const last = at ? Number(at.value) || 0 : 0;
    if (!last || (now() - last) > 6 * 3600) await refreshOfficialJobs(env);
  } catch { }
  let rows = await safeAll(env, 'SELECT id,source,source_ar,title,org,info,url,deadline,fetched_at FROM job_official ORDER BY id DESC LIMIT 60');
  // ضمان عدم فراغ التبويب: روابط المنصّات الرسمية الثابتة دائماً (حتى قبل تشغيل الترحيل)
  if (!rows.length) rows = JOB_OFFICIAL_SOURCES.map((s, i) => ({ id: 's' + i, source: s.key, source_ar: s.name_ar, title: s.label, org: s.name_ar, info: null, url: s.reg, deadline: null, fetched_at: 0 }));
  const sources = JOB_OFFICIAL_SOURCES.map(s => ({ key: s.key, name_ar: s.name_ar, url: s.reg, home: s.home }));
  return json({ ok: true, sources, jobs: rows, count: rows.length });
}

// =====================================================================
//  💬 المحادثة الداخلية الآمنة (In-App Chat) — باحث عن عمل ↔ صاحب عمل/عرض
//  تُخفى أرقام الهواتف عن العموم، ويجري التواصل داخلياً مع تنبيه 🔔 الطرف الآخر.
// =====================================================================
// 🔒 مفتاح محادثة موحّد ومتماثل بين الطرفين (نفس المفتاح من الجهتين) ضمن سياق محدّد
function jobThreadKey(ctxTag, a, b) {
  const pair = [String(a || ''), String(b || '')].sort().join('~');
  return ctxTag + ':' + pair;
}

// 🎯 تحديد الطرف المستهدف للمحادثة (صاحب ملف باحث عن عمل أو صاحب عرض توظيف)
async function jobChatTarget(env, b) {
  const seId = Number(b.seeker_id) || 0;
  const ofId = Number(b.offer_id) || 0;
  if (seId) {
    const s = await safeFirst(env, 'SELECT id,full_name,phone,job_type FROM job_seekers WHERE id=? AND active=1', seId);
    if (!s || !s.phone) return null;
    return { tag: 'S' + s.id, to_phone: s.phone, to_code: null, to_name: s.full_name, seeker_id: s.id, offer_id: null, subject: '🙋 باحث عن عمل: ' + (s.full_name || '') };
  }
  if (ofId) {
    const o = await safeFirst(env, "SELECT id,ref,title,org_name,contact,publisher_code FROM job_offers WHERE id=? AND status='published'", ofId);
    if (!o) return null;
    let toPhone = normPhone(o.contact);
    const toCode = o.publisher_code || null;
    if (!toPhone && toCode) { const s = await sellerResolve(env, toCode); if (s) toPhone = normPhone(s.phone); }
    if (!toPhone && !toCode) return null;
    return { tag: 'O' + o.id, to_phone: toPhone, to_code: toCode, to_name: o.org_name || o.title, seeker_id: null, offer_id: o.id, subject: '📢 عرض توظيف: ' + (o.title || '') };
  }
  return null;
}

// 💬 إرسال رسالة آمنة داخل التطبيق (مع تنبيه 🔔 الطرف الآخر في جرس الإشعارات)
async function jobChatSend(req, env) {
  if (!(await limit(env, 'jch:' + ipOf(req), 40, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const from = normPhone(b.from_phone);
  if (!from) throw bad('اكتب رقم هاتفك للتواصل');
  await blockGuard(env, from);
  const body = String(b.text || '').trim().slice(0, 1000);
  if (!body) throw bad('اكتب رسالتك');
  let tgt = await jobChatTarget(env, b);
  let thread = null;
  // ↩️ الردّ داخل خيط قائم (من قائمة «محادثاتي الآمنة»): استنتج الطرف الآخر والموضوع من الرسائل السابقة
  if (!tgt && b.thread) {
    const th = String(b.thread).trim().slice(0, 200);
    const last = await safeFirst(env,
      'SELECT ctx_tag,subject,seeker_id,offer_id,from_phone,to_phone,to_code FROM job_messages WHERE thread=? AND (from_phone=? OR to_phone=?) ORDER BY id DESC LIMIT 1',
      th, from, from);
    if (last) {
      const other = (last.from_phone === from) ? last.to_phone : last.from_phone;
      tgt = { tag: last.ctx_tag, to_phone: other, to_code: last.to_code, to_name: null, seeker_id: last.seeker_id, offer_id: last.offer_id, subject: last.subject };
      thread = th;
    }
  }
  if (!tgt) throw bad('تعذّر تحديد الطرف الآخر — قد يكون الإعلان محذوفاً', 404);
  const fromName = String(b.from_name || '').trim().slice(0, 60) || null;
  if (!thread) thread = jobThreadKey(tgt.tag, from, tgt.to_phone || tgt.to_code || tgt.tag);
  const r = await env.DB.prepare(
    'INSERT INTO job_messages(thread,ctx_tag,subject,seeker_id,offer_id,from_phone,from_name,to_phone,to_code,body,is_read,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,0,?)')
    .bind(thread, tgt.tag, tgt.subject, tgt.seeker_id, tgt.offer_id, from, fromName, tgt.to_phone || null, tgt.to_code || null, body, now()).run();
  // 🔔 إشعار الطرف الآخر
  if (tgt.to_phone) {
    try { await pushCustomer(env, tgt.to_phone, 'job_chat', '💬 رسالة آمنة جديدة', `${fromName || intl(from)}: ${body.slice(0, 80)}`, '/#jobsCard', thread); } catch { }
  }
  if (tgt.to_code) {
    try {
      await env.DB.prepare('INSERT INTO partner_notifications(seller_code,kind,title,body,ref_id,is_read,created_at) VALUES(?,?,?,?,?,0,?)')
        .bind(tgt.to_code, 'job_chat', '💬 رسالة آمنة جديدة', `${fromName || intl(from)}: ${body.slice(0, 120)}`, thread, now()).run();
    } catch { }
  }
  try { await botSend(env, 'admin', `💬 <b>رسالة محادثة آمنة (${esc(tgt.subject)})</b>\n👤 ${esc(fromName || '')} — ${intl(from)}\n${esc(body.slice(0, 200))}`); } catch { }
  return json({ ok: true, thread, id: r.meta.last_row_id }, 201);
}

// 📥 قائمة محادثاتي الآمنة (كل الخيوط التي شارك فيها رقم هاتفي)
async function jobChatList(req, env, url) {
  const phone = normPhone(url.searchParams.get('phone'));
  if (!phone) return json({ ok: true, threads: [], unread: 0 });
  const rows = await safeAll(env,
    'SELECT thread,ctx_tag,subject,from_phone,from_name,body,is_read,created_at FROM job_messages WHERE from_phone=? OR to_phone=? ORDER BY id DESC LIMIT 400', phone, phone);
  const map = new Map();
  for (const m of rows) {
    let th = map.get(m.thread);
    if (!th) { th = { thread: m.thread, subject: m.subject || '', counterpart: '', count: 0, unread: 0, last_body: '', last_at: 0 }; map.set(m.thread, th); }
    th.count++;
    if (!m.is_read && m.from_phone !== phone) th.unread++;
    if ((m.created_at || 0) >= th.last_at) { th.last_at = m.created_at; th.last_body = m.body; }
    if (m.from_phone !== phone && m.from_name && !th.counterpart) th.counterpart = m.from_name;
  }
  const threads = Array.from(map.values()).sort((a, b) => b.last_at - a.last_at);
  const unread = threads.reduce((n, t) => n + t.unread, 0);
  return json({ ok: true, threads, unread });
}

// 📜 رسائل خيط محادثة واحد (لا تُعرض إلا لطرفي المحادثة) + تعليم رسائل الطرف الآخر كمقروءة
async function jobChatMessages(req, env, url) {
  const phone = normPhone(url.searchParams.get('phone'));
  const thread = String(url.searchParams.get('thread') || '').trim().slice(0, 200);
  if (!phone || !thread) throw bad('معطيات ناقصة');
  const part = await safeFirst(env, 'SELECT 1 AS x FROM job_messages WHERE thread=? AND (from_phone=? OR to_phone=?) LIMIT 1', thread, phone, phone);
  if (!part) return json({ ok: true, messages: [] });
  const rows = await safeAll(env, 'SELECT id,from_phone,from_name,body,is_read,created_at FROM job_messages WHERE thread=? ORDER BY id ASC LIMIT 300', thread);
  try { await env.DB.prepare('UPDATE job_messages SET is_read=1 WHERE thread=? AND from_phone<>? AND is_read=0').bind(thread, phone).run(); } catch { }
  return json({ ok: true, messages: rows.map(m => ({ id: m.id, mine: m.from_phone === phone, from_name: m.from_name, body: m.body, created_at: m.created_at })) });
}

// =====================================================================
//  👥 منظومة تواصل الزبائن: الحساب الشخصي + الأصدقاء + المحادثة الخاصة + الحظر والبلاغات
//   الهوية = رقم الهاتف (محميّ). لا يُعرض رقم الغرباء أبداً — التواصل داخل التطبيق فقط.
// =====================================================================
const USER_ONLINE_TTL = 120;   // ⏱ يُعتبر المستخدم 🟢 أونلاين إن نبض خلال آخر دقيقتين

async function socialReady(env) { const f = await flags(env); return !!(f.userProfiles && f.friendReqs && f.friendMsgs && f.userReports); }
function maskPhone(p) { const s = String(p || ''); return s.length >= 4 ? (s.slice(0, 2) + '••••' + s.slice(-2)) : '••'; }
const pairKey = (a, b) => [String(a || ''), String(b || '')].sort().join('~');
const friendThread = (a, b) => 'F:' + pairKey(a, b);
// 👑 الحساب الرسمي الموثّق للمنصة (يظهر مثبّتاً في أعلى الرسائل ويردّ باسم المنصة عبر لوحة المدير)
const OFFICIAL_PHONE = '__theniet_go__';                                       // المعرّف المحجوز داخلياً (لا يُدخل به أحد)
const OFFICIAL_NAME = 'Theniet Go 👑';
const OFFICIAL_ACCOUNT_PHONE = '0774748484';                                   // 📱 رقم دخول الحساب الرسمي (Cloud Account Sync)
const OFFICIAL_ACCOUNT_PASS = 'hamzahamza123';                                 // 🔑 كلمة سر الحساب الرسمي (تُخزَّن مُجزَّأة SHA-256 فقط)
const OFFICIAL_ACCOUNT_BIO = 'الحساب الرسمي الموثّق لمنصة Theniet Go — ثنية الحد · خدمة 24/24';
const OFFICIAL_WELCOME = '👑 مرحباً بك في عائلة Theniet Go — ثنية الحد! يسعدنا انضمامك إلينا. جميع خدمات مدينتك من توصيل، طاكسي، محلات، وحرفيين أصبحت بين يديك 24/24 ساعة. إذا احتجت لأي مساعدة أو استفسار، راسلنا هنا مباشرة في أي وقت!';
// 👑🖋️ الحساب الشخصي الفخم للمدير العام (hamza matene) — بإطار ذهبي وشارة توثيق رسمية وصلاحيات كاملة.
const OWNER_ACCOUNT_PHONE = '0771727334';                                      // 📱 رقم دخول حساب المدير العام الشخصي
const OWNER_ACCOUNT_PASS = 'hamzahamza123';                                    // 🔑 كلمة سر حساب المدير العام (تُخزَّن مُجزَّأة SHA-256 فقط)
const OWNER_NAME = 'hamza matene';
const OWNER_ACCOUNT_BIO = '🖋️ matene hamza — المدير العام لمنصة Theniet Go · ثنية الحد';
// 👑 الحساب الرسمي يُعرَّف بالمعرّف المحجوز أو برقمي الدخول الرسميين (يُعالَج دوماً كمستخدم خاص موثّق)
const isOfficial = p => { const s = String(p || ''); return s === OFFICIAL_PHONE || s === OFFICIAL_ACCOUNT_PHONE || s === OWNER_ACCOUNT_PHONE; };
const isOwner = p => String(p || '') === OWNER_ACCOUNT_PHONE;                  // 👑🖋️ حساب المدير العام الشخصي
// 🔁 توحيد هوية الحساب الرسمي: أي دخول بالرقم الرسمي يُعرَّف داخلياً بالمعرّف المحجوز (تبقى كل المحادثات والمكالمات مرتبطة بالحساب الرسمي)
const officialId = p => (isOfficial(p) ? OFFICIAL_PHONE : p);
function officialPublic() { return { name: OFFICIAL_NAME, avatar_fid: null, bio: OFFICIAL_ACCOUNT_BIO, masked: 'حساب موثّق 🔒', online: 1, official: 1, verified: 1 }; }
// 🔐 تجزئة كلمة السر (SHA-256) — لا تُخزَّن كلمة السر كنصّ صريح أبداً
async function sha256Hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(str)));
  return hex(new Uint8Array(buf));
}
// 👑 ضمان وجود صفّي الحسابين الرسميين (Theniet Go 👑 · hamza matene) في قاعدة البيانات وضبط كلمتَي سرّهما مُجزَّأتين (SHA-256)
async function officialEnsure(env) {
  try {
    const f = await flags(env);
    if (!f.userProfiles || !f.userPass || !f.userOfficial) return false;
    const t = now();
    const offPass = await sha256Hex(OFFICIAL_ACCOUNT_PASS);
    await env.DB.prepare(
      `INSERT INTO user_profiles(phone,display_name,avatar_fid,bio,password_hash,is_official,last_seen,created_at,updated_at)
       VALUES(?,?,NULL,?,?,1,0,?,?)
       ON CONFLICT(phone) DO UPDATE SET display_name=excluded.display_name, password_hash=excluded.password_hash, is_official=1, updated_at=excluded.updated_at`)
      .bind(OFFICIAL_ACCOUNT_PHONE, OFFICIAL_NAME, OFFICIAL_ACCOUNT_BIO, offPass, t, t).run();
    // 👑🖋️ تثبيت الحساب الشخصي للمدير العام (hamza matene) إلى جانب الحساب الرسمي للمنصة
    const ownPass = await sha256Hex(OWNER_ACCOUNT_PASS);
    await env.DB.prepare(
      `INSERT INTO user_profiles(phone,display_name,avatar_fid,bio,password_hash,is_official,last_seen,created_at,updated_at)
       VALUES(?,?,NULL,?,?,1,0,?,?)
       ON CONFLICT(phone) DO UPDATE SET display_name=excluded.display_name, password_hash=excluded.password_hash, is_official=1, updated_at=excluded.updated_at`)
      .bind(OWNER_ACCOUNT_PHONE, OWNER_NAME, OWNER_ACCOUNT_BIO, ownPass, t, t).run();
    return true;
  } catch { return false; }
}
// 👑 رسالة الترحيب التلقائية لكل مستخدم جديد (من الحساب الرسمي + إشعار 🔔)
async function sendOfficialWelcome(env, phone, name) {
  const p = normPhone(phone); if (!p) return;
  const t = now();
  try {
    await env.DB.prepare('INSERT INTO friend_messages(thread,from_phone,from_name,to_phone,body,is_read,created_at) VALUES(?,?,?,?,?,0,?)')
      .bind(friendThread(p, OFFICIAL_PHONE), OFFICIAL_PHONE, OFFICIAL_NAME, p, OFFICIAL_WELCOME, t).run();
  } catch { }
  try { await pushCustomer(env, p, 'official_welcome', '👑 مرحباً بك في عائلة Theniet Go', 'يسعدنا انضمامك إلينا! راسلنا في أي وقت لأي مساعدة أو استفسار — خدمة 24/24.', '#messages', OFFICIAL_PHONE); } catch { }
}

async function userProfileRow(env, phone) {
  const f = await flags(env);
  const cols = ['phone', 'display_name', 'avatar_fid', 'bio', 'last_seen'];
  if (f.userOfficial) cols.push('is_official');
  if (f.userModerator) cols.push('is_moderator');
  if (f.userMeta) cols.push('gender', 'birthdate', 'show_phone', 'show_birthdate');
  if (f.userGoBal) cols.push('go_balance');
  return await safeFirst(env, 'SELECT ' + cols.join(',') + ' FROM user_profiles WHERE phone=?', phone);
}
async function userDisplayName(env, phone, fallback) {
  const p = await userProfileRow(env, phone);
  return (p && p.display_name) || fallback || null;
}
// ⚧🎂 استخراج حقول الجنس/الميلاد/الخصوصية من جسم الطلب (يعمل بأمان قبل/بعد الترحيل)
function metaFromBody(b) {
  const g = String(b.gender || '').trim().toLowerCase();
  const gender = (g === 'm' || g === 'male' || g === 'ذكر') ? 'm' : ((g === 'f' || g === 'female' || g === 'أنثى') ? 'f' : null);
  let bd = String(b.birthdate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(bd)) bd = null;
  return { gender, birthdate: bd, show_phone: num(b.show_phone) ? 1 : 0, show_birthdate: num(b.show_birthdate) ? 1 : 0 };
}
const hasMetaKeys = b => ('gender' in b) || ('birthdate' in b) || ('show_phone' in b) || ('show_birthdate' in b);
// 🎭 رمز مجهول ثابت لرقم (زبون #XXXX — هوية محمية) بلا كشف أي جزء من الرقم
function anonLabel(phone) { let h = 0; for (const ch of String(phone || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return 'زبون #' + String(h % 9000 + 1000) + ' — هوية محمية 🔒'; }
// 👤 الملف العام (بلا رقم هاتف — خصوصية كاملة، ما لم يُفعّل صاحبه إظهاره)
function publicUser(p, t) {
  if (!p) return null;
  const o = { name: p.display_name || null, avatar_fid: p.avatar_fid || null, bio: p.bio || null, masked: maskPhone(p.phone), online: (p.last_seen || 0) >= (t - USER_ONLINE_TTL) ? 1 : 0 };
  if (p.gender) o.gender = p.gender;
  if (num(p.show_birthdate) && p.birthdate) o.birthdate = p.birthdate;
  if (num(p.show_phone) && p.phone) o.phone = p.phone;
  if (p.is_official) o.verified = 1;
  if (isOwner(p.phone) || p.is_official) o.owner = 1;                 // 👑🖋️ إطار ذهبي للحساب الرسمي/المدير العام
  if (num(p.is_moderator)) o.moderator = 1;                           // 🛡️ شارة مراقب Theniet Go
  return o;
}
// 👤 الملف الكامل لصاحب الحساب نفسه (يشمل الجنس والميلاد والخصوصية ورصيد Go)
function ownProfile(p) {
  if (!p) return null;
  return {
    phone: p.phone, name: p.display_name || null, avatar_fid: p.avatar_fid || null, bio: p.bio || null,
    gender: p.gender || null, birthdate: p.birthdate || null,
    show_phone: num(p.show_phone) ? 1 : 0, show_birthdate: num(p.show_birthdate) ? 1 : 0,
    go_balance: num(p.go_balance), official: p.is_official ? 1 : 0, verified: p.is_official ? 1 : 0, online: 1,
    owner: (isOwner(p.phone) || p.is_official) ? 1 : 0, moderator: num(p.is_moderator) ? 1 : 0
  };
}
// 🔗 العلاقة بين طرفين: none | pending_out | pending_in | friends | blocked
async function friendRel(env, me, other) {
  if (isOfficial(other) || isOfficial(me)) return 'friends';   // 👑 الحساب الرسمي متاح دائماً بلا طلب إضافة
  const a = await safeFirst(env, 'SELECT status FROM friend_requests WHERE from_phone=? AND to_phone=?', me, other);
  const b = await safeFirst(env, 'SELECT status FROM friend_requests WHERE from_phone=? AND to_phone=?', other, me);
  if ((a && a.status === 'blocked') || (b && b.status === 'blocked')) return 'blocked';
  if ((a && a.status === 'accepted') || (b && b.status === 'accepted')) return 'friends';
  if (a && a.status === 'pending') return 'pending_out';
  if (b && b.status === 'pending') return 'pending_in';
  return 'none';
}
async function isBlockedPair(env, a, b) {
  if (isOfficial(a) || isOfficial(b)) return false;            // 👑 لا يُحظر الحساب الرسمي أبداً
  const r = await safeFirst(env, "SELECT 1 AS x FROM friend_requests WHERE status='blocked' AND ((from_phone=? AND to_phone=?) OR (from_phone=? AND to_phone=?)) LIMIT 1", a, b, b, a);
  return !!r;
}

// 👤 الملف الشخصي للزبون (قراءة) — يعمل بأمان قبل تشغيل الترحيل
//   👑 إذا كان الطالب هو المدير العام (Theniet Go) يرى الملف الكامل (الرقم/الميلاد...) مهما كانت إعدادات الخصوصية.
async function userProfileGet(req, env, url) {
  const raw = String(url.searchParams.get('phone') || '');
  if (isOfficial(raw)) return json({ ok: true, found: true, phone: OFFICIAL_PHONE, profile: { phone: OFFICIAL_PHONE, ...officialPublic() } });
  const phone = normPhone(raw);
  if (!phone) return json({ ok: true, found: false });
  if (!(await socialReady(env))) return json({ ok: true, found: false, phone });
  const me = officialId(normPhone(url.searchParams.get('me')));
  const p = await userProfileRow(env, phone);
  if (isOfficial(me) && p) {
    // 👑 المدير العام: الملف الكامل مع كل الحقول المحميّة (تجاوز الخصوصية) — للعرض في بوابة الإدارة
    const full = ownProfile(p) || {};
    return json({ ok: true, found: true, phone, admin: 1, profile: { ...full, phone, name: (p.display_name || ''), birthdate: p.birthdate || null } });
  }
  const pub = p ? publicUser(p, now()) : null;
  return json({ ok: true, found: !!p, phone, profile: { phone: pub && pub.phone ? pub.phone : undefined, name: (p && p.display_name) || '', avatar_fid: (p && p.avatar_fid) || null, bio: (p && p.bio) || '', online: (p && (p.last_seen || 0) >= now() - USER_ONLINE_TTL) ? 1 : 0, gender: (pub && pub.gender) || null, birthdate: (pub && pub.birthdate) || null, phone_visible: (pub && pub.phone) ? 1 : 0 } });
}

// 👤 حفظ الملف الشخصي (اسم ظاهر + نبذة + رفع صورة شخصية Avatar) — الرقم لا يظهر للغرباء
async function userProfileSave(req, env) {
  if (!(await limit(env, 'upsv:' + ipOf(req), 30, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await socialReady(env))) throw bad('منظومة الحسابات غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const ct = req.headers.get('content-type') || '';
  let b = {}, file = null;
  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    for (const [k, v] of fd.entries()) {
      if (typeof v === 'string') b[k] = v;
      else if ((k === 'avatar' || k === 'img' || k === 'image') && v && v.size) file = v;
    }
  } else b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم الهاتف غير صالح');
  await blockGuard(env, phone);
  const name = String(b.name || b.display_name || '').trim().slice(0, 60) || null;
  const bio = String(b.bio || '').trim().slice(0, 200) || null;
  const avatar = file ? await uploadToTg(env, file, 'avatar.jpg') : null;
  const t = now();
  const cur = await safeFirst(env, 'SELECT avatar_fid FROM user_profiles WHERE phone=?', phone);
  const keepAvatar = b.remove_avatar === '1' ? null : (avatar || (cur && cur.avatar_fid) || null);
  const f = await flags(env);
  const meta = metaFromBody(b);
  if (f.userMeta && hasMetaKeys(b)) {
    await env.DB.prepare(
      `INSERT INTO user_profiles(phone,display_name,avatar_fid,bio,gender,birthdate,show_phone,show_birthdate,last_seen,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(phone) DO UPDATE SET display_name=COALESCE(excluded.display_name,display_name), avatar_fid=?, bio=COALESCE(excluded.bio,bio), gender=COALESCE(excluded.gender,gender), birthdate=COALESCE(excluded.birthdate,birthdate), show_phone=excluded.show_phone, show_birthdate=excluded.show_birthdate, last_seen=?, updated_at=?`)
      .bind(phone, name, keepAvatar, bio, meta.gender, meta.birthdate, meta.show_phone, meta.show_birthdate, t, t, t, keepAvatar, t, t).run();
  } else {
    await env.DB.prepare(
      `INSERT INTO user_profiles(phone,display_name,avatar_fid,bio,last_seen,created_at,updated_at) VALUES(?,?,?,?,?,?,?)
       ON CONFLICT(phone) DO UPDATE SET display_name=COALESCE(excluded.display_name,display_name), avatar_fid=?, bio=COALESCE(excluded.bio,bio), last_seen=?, updated_at=?`)
      .bind(phone, name, keepAvatar, bio, t, t, t, keepAvatar, t, t).run();
  }
  if (!cur) { try { await sendOfficialWelcome(env, phone, name); } catch { } }   // 👑 ترحيب تلقائي للمستخدم الجديد
  const p = await userProfileRow(env, phone);
  return json({ ok: true, profile: ownProfile(p) || { phone, name: name || '', avatar_fid: keepAvatar, bio, online: 1 } });
}

// 🆕 إنشاء حساب جديد برقم الهاتف وكلمة السر (Cloud Account Sync) — الصورة + الاسم واللقب + كلمة السر مُجزَّأة SHA-256
async function userRegister(req, env) {
  if (!(await limit(env, 'ureg:' + ipOf(req), 20, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await socialReady(env))) throw bad('منظومة الحسابات غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const f = await flags(env);
  if (!f.userPass) throw bad('ميزة كلمة السر غير مفعّلة بعد — يلزم تحديث قاعدة البيانات (password_hash)', 503);
  const ct = req.headers.get('content-type') || '';
  let b = {}, file = null;
  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    for (const [k, v] of fd.entries()) {
      if (typeof v === 'string') b[k] = v;
      else if ((k === 'avatar' || k === 'img' || k === 'image') && v && v.size) file = v;
    }
  } else b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم الهاتف غير صالح');
  if (isOfficial(phone)) throw bad('هذا الحساب الرسمي محميّ — استعمل «🔑 تسجيل الدخول»', 403);
  await blockGuard(env, phone);
  // ⛔ الحظر الشامل برقم الهاتف (Global Phone Ban): يُمنع الحساب المحظور نهائياً من التسجيل مجدداً بنفس الرقم
  if (f.userBlocked) {
    const banned = await safeFirst(env, 'SELECT is_blocked,blocked_reason FROM user_profiles WHERE phone=?', phone);
    if (banned && num(banned.is_blocked)) throw bad('⛔ هذا الرقم محظور نهائياً من منصة Theniet Go' + (banned.blocked_reason ? ' — ' + banned.blocked_reason : '') + ' · تواصل مع إدارة Theniet Go', 403);
  }
  const first = String(b.first_name || b.fname || '').trim().slice(0, 40);
  const last = String(b.last_name || b.lname || '').trim().slice(0, 40);
  const name = (String(b.name || b.display_name || '').trim() || [first, last].filter(Boolean).join(' ')).slice(0, 60);
  if (name.length < 2) throw bad('اكتب اسمك ولقبك');
  const pass = String(b.password || '');
  if (pass.length < 6) throw bad('كلمة السر يجب أن تكون 6 أحرف على الأقل');
  const exist = await safeFirst(env, 'SELECT phone,password_hash FROM user_profiles WHERE phone=?', phone);
  if (exist && exist.password_hash) throw bad('هذا الرقم مُسجَّل مسبقاً — أدخل من «🔑 تسجيل الدخول»', 409);
  const passHash = await sha256Hex(pass);
  const avatar = file ? await uploadToTg(env, file, 'avatar.jpg') : null;
  const meta = metaFromBody(b);
  const withMeta = f.userMeta;
  const withPlain = f.userPlainPass;                 // 🔐 نسخة نصية للمدير العام (استرجاع الحساب)
  const plain = String(pass).slice(0, 120);
  const t = now();
  if (exist) {
    let sql = 'UPDATE user_profiles SET display_name=?, avatar_fid=COALESCE(?,avatar_fid), password_hash=?' + (withPlain ? ', plain_password=?' : '') + ', is_official=0, last_seen=?, updated_at=?';
    const binds = withPlain ? [name, avatar, passHash, plain, t, t] : [name, avatar, passHash, t, t];
    if (withMeta) { sql += ', gender=COALESCE(?,gender), birthdate=COALESCE(?,birthdate), show_phone=?, show_birthdate=?'; binds.push(meta.gender, meta.birthdate, meta.show_phone, meta.show_birthdate); }
    sql += ' WHERE phone=?'; binds.push(phone);
    await env.DB.prepare(sql).bind(...binds).run();
  } else {
    const cols = ['phone', 'display_name', 'avatar_fid', 'bio', 'password_hash', 'is_official', 'last_seen', 'created_at', 'updated_at'];
    const vals = ['?', '?', '?', 'NULL', '?', '0', '?', '?', '?'];
    const binds = [phone, name, avatar, passHash, t, t, t];
    if (withPlain) { cols.splice(5, 0, 'plain_password'); vals.splice(5, 0, '?'); binds.splice(4, 0, plain); }
    if (withMeta) { cols.push('gender', 'birthdate', 'show_phone', 'show_birthdate'); vals.push('?', '?', '?', '?'); binds.push(meta.gender, meta.birthdate, meta.show_phone, meta.show_birthdate); }
    await env.DB.prepare('INSERT INTO user_profiles(' + cols.join(',') + ') VALUES(' + vals.join(',') + ')').bind(...binds).run();
  }
  try { await sendOfficialWelcome(env, phone, name); } catch { }   // 👑 ترحيب تلقائي للمستخدم الجديد
  try { if (await jewelsReady(env)) await jewelEnsure(env, phone); } catch { }   // 💎 رصيد ترحيبي 10,000 مجوهرة للحساب الجديد
  const p = await userProfileRow(env, phone);
  return json({ ok: true, phone, profile: ownProfile(p) || { phone, name, avatar_fid: avatar, online: 1, official: 0 } }, 201);
}

// 🔑 تسجيل الدخول لحسابي برقم الهاتف وكلمة السر — يسترجع فوراً الصورة والمتابَعات والأصدقاء وسجل المحادثات من D1 (حتى من هاتف جديد)
async function userLogin(req, env) {
  if (!(await limit(env, 'ulog:' + ipOf(req), 40, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await socialReady(env))) throw bad('منظومة الحسابات غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const f = await flags(env);
  if (!f.userPass) throw bad('ميزة كلمة السر غير مفعّلة بعد — يلزم تحديث قاعدة البيانات (password_hash)', 503);
  const b = await req.json().catch(() => ({}));
  const raw = String(b.phone || '');
  const phone = normPhone(raw) || (isOfficial(raw) ? OFFICIAL_ACCOUNT_PHONE : null);
  if (!phone) throw bad('رقم الهاتف غير صالح');
  const pass = String(b.password || '');
  if (!pass) throw bad('اكتب كلمة السر');
  if (isOfficial(phone)) { await officialEnsure(env); }   // 👑 تثبيت الحساب الرسمي (Theniet Go 👑) قبل الدخول
  const passHash = await sha256Hex(pass);
  const cols = ['phone', 'display_name', 'avatar_fid', 'bio', 'password_hash', 'is_official'];
  if (f.userMeta) cols.push('gender', 'birthdate', 'show_phone', 'show_birthdate');
  if (f.userGoBal) cols.push('go_balance');
  if (f.userBlocked) cols.push('is_blocked', 'blocked_reason');
  const row = await safeFirst(env, 'SELECT ' + cols.join(',') + ' FROM user_profiles WHERE phone=?', phone);
  if (!row) throw bad('لا يوجد حساب بهذا الرقم — أنشئ حساباً جديداً', 404);
  if (!row.password_hash) throw bad('هذا الحساب لم تُفعَّل فيه كلمة السر بعد — أنشئ حساباً جديداً بنفس الرقم', 409);
  if (String(row.password_hash) !== passHash) throw bad('كلمة السر غير صحيحة', 401);
  if (f.userBlocked && row.is_blocked) throw bad('⛔ هذا الحساب محظور من المنصة' + (row.blocked_reason ? ' — ' + row.blocked_reason : '') + ' · تواصل مع إدارة Theniet Go', 403);
  const t = now();
  try { await env.DB.prepare('UPDATE user_profiles SET last_seen=?, updated_at=? WHERE phone=?').bind(t, t, phone).run(); } catch { }
  // 👑🕐 الاسترجاع التلقائي للنيابة (Auto-Revert on Login): بمجرد دخول المدير العام (0771727334 أو 0774748484) تُنهى أي نيابة جارية فوراً وتُعاد صلاحيات الإدارة الكاملة أوتوماتيكياً
  if (isOfficial(phone)) { try { await delegateRevertAll(env, phone, 'auto_login_revert'); } catch { } }
  const off = isOfficial(phone) || !!row.is_official;
  const prof = ownProfile(row) || {};
  prof.phone = phone; prof.official = off ? 1 : 0; prof.verified = off ? 1 : 0; prof.online = 1;
  return json({ ok: true, phone, official: off ? 1 : 0, verified: off ? 1 : 0, profile: prof });
}

// 🟢 نبضة الحضور (POST /api/users/ping كل 30 ثانية) — تحدّث last_seen للأصدقاء المقبولين
async function userPing(req, env) {
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) return json({ ok: true, online: 0 });
  if (!(await socialReady(env))) return json({ ok: true, online: 0 });
  const t = now();
  const nm = String(b.name || '').trim().slice(0, 60) || null;
  try {
    await env.DB.prepare(
      `INSERT INTO user_profiles(phone,display_name,last_seen,created_at,updated_at) VALUES(?,?,?,?,?)
       ON CONFLICT(phone) DO UPDATE SET last_seen=excluded.last_seen, display_name=COALESCE(display_name,excluded.display_name)`)
      .bind(phone, nm, t, t, t).run();
  } catch { }
  return json({ ok: true, online: 1, ts: t });
}

// 🔍 البحث عن زبون بالاسم (أو بالرقم الكامل) — بلا كشف أرقام الغرباء
async function usersSearch(req, env, url) {
  const me = officialId(normPhone(url.searchParams.get('me')));
  const q = String(url.searchParams.get('q') || '').trim().slice(0, 60);
  if (q.length < 2 || !(await socialReady(env))) return json({ ok: true, users: [] });
  const t = now();
  const like = '%' + q.replace(/[%_]/g, '') + '%';
  let rows = await safeAll(env, 'SELECT phone,display_name,avatar_fid,bio,last_seen FROM user_profiles WHERE display_name IS NOT NULL AND display_name LIKE ? ORDER BY last_seen DESC LIMIT 25', like);
  const qp = normPhone(q);
  if (qp && !rows.some(r => r.phone === qp)) { const ex = await userProfileRow(env, qp); if (ex && ex.display_name) rows.unshift(ex); }
  rows = rows.filter(r => r.phone !== me).slice(0, 25);
  const users = [];
  for (const r of rows) {
    const rel = me ? await friendRel(env, me, r.phone) : 'none';
    users.push({ ...publicUser(r, t), rel });
  }
  return json({ ok: true, users });
}

// 👥 قائمة الأصدقاء + الطلبات الواردة/الصادرة + المحظورين (مع حضور 🟢 وعدّاد غير المقروء)
async function friendsList(req, env, url) {
  const phone = normPhone(url.searchParams.get('phone'));
  if (!phone || !(await socialReady(env))) return json({ ok: true, friends: [], incoming: [], outgoing: [], blocked: [], online: 0 });
  const t = now();
  const rows = await safeAll(env, 'SELECT id,from_phone,to_phone,status,created_at FROM friend_requests WHERE from_phone=? OR to_phone=? ORDER BY id DESC LIMIT 400', phone, phone);
  const friends = [], incoming = [], outgoing = [], blocked = [];
  const seen = new Set();
  for (const r of rows) {
    const other = r.from_phone === phone ? r.to_phone : r.from_phone;
    if (r.status === 'blocked') { if (r.from_phone === phone) blocked.push({ phone: other }); continue; }
    if (r.status === 'accepted') {
      if (seen.has(other)) continue; seen.add(other);
      const p = await userProfileRow(env, other);
      const un = await safeFirst(env, 'SELECT COUNT(*) AS n FROM friend_messages WHERE thread=? AND from_phone=? AND is_read=0', friendThread(phone, other), other);
      friends.push({ ...publicUser(p, t), phone: other, unread: un ? (un.n || 0) : 0 });
    } else if (r.status === 'pending') {
      if (r.to_phone === phone) { const p = await userProfileRow(env, r.from_phone); incoming.push({ id: r.id, ...publicUser(p, t), phone: r.from_phone, created_at: r.created_at }); }
      else { const p = await userProfileRow(env, r.to_phone); outgoing.push({ id: r.id, ...publicUser(p, t), phone: r.to_phone, created_at: r.created_at }); }
    }
  }
  // المحظورون بلا ملف شخصي
  for (const bk of blocked) { const p = await userProfileRow(env, bk.phone); Object.assign(bk, publicUser(p, t)); }
  // 🎮 حالة اللعب الحيّة: مَن مِن أصدقائي يلعب الآن داخل Theniet Games (لإظهار شارة 🎮 يلعب الآن + 👁️ شاهد اللعب)
  if (friends.length && (await flags(env)).gameRooms) {
    try {
      const live = await safeAll(env, 'SELECT p.phone AS phone, r.game AS game, r.room_no AS room_no FROM game_room_players p JOIN game_rooms r ON r.id=p.room_id WHERE p.last_seen>=? AND p.phone NOT LIKE ?', t - GAME_ROOM_TTL, GAME_BOT_PREFIX + '%');
      const PLAY = {};
      for (const x of live) { const k = x.phone; if (!PLAY[k] || num(x.room_no) > num(PLAY[k].room_no)) PLAY[k] = { game: x.game, room_no: num(x.room_no) }; }
      for (const fr of friends) { const pl = PLAY[fr.phone]; if (pl) { fr.playing = pl.game; fr.room_no = pl.room_no; } }
    } catch { }
  }
  friends.sort((a, b) => (b.online - a.online) || String(a.name || '').localeCompare(String(b.name || '')));
  // 👑 الحساب الرسمي مثبّت دائماً في الأعلى (متاح بلا طلب إضافة)
  const offUn = await safeFirst(env, 'SELECT COUNT(*) AS n FROM friend_messages WHERE thread=? AND from_phone=? AND is_read=0', friendThread(phone, OFFICIAL_PHONE), OFFICIAL_PHONE);
  const official = { ...officialPublic(), phone: OFFICIAL_PHONE, unread: offUn ? (offUn.n || 0) : 0, pinned: 1 };
  const unreadTotal = friends.reduce((n, f) => n + (f.unread || 0), 0) + (official.unread || 0);
  return json({ ok: true, official, friends, incoming, outgoing, blocked, online: friends.filter(f => f.online).length, unread: unreadTotal });
}

// ➕ إرسال طلب إضافة صديق (مع إشعار 🔔 للطرف الآخر)
async function friendRequestSend(req, env) {
  if (!(await limit(env, 'freq:' + ipOf(req), 40, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await socialReady(env))) throw bad('منظومة الأصدقاء غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const b = await req.json().catch(() => ({}));
  const from = normPhone(b.from_phone), to = normPhone(b.to_phone);
  if (!from || !to) throw bad('رقم غير صالح');
  if (from === to) throw bad('لا يمكنك إضافة نفسك');
  await blockGuard(env, from);
  if (await isBlockedPair(env, from, to)) throw bad('تعذّر إرسال الطلب', 403);
  const t = now();
  const rel = await friendRel(env, from, to);
  if (rel === 'friends') return json({ ok: true, status: 'friends' });
  // طلب متماثل (الطرف الآخر أرسل قبلاً) ⇒ قبول تلقائي
  if (rel === 'pending_in') {
    await env.DB.prepare("UPDATE friend_requests SET status='accepted', updated_at=? WHERE from_phone=? AND to_phone=?").bind(t, to, from).run();
    try { await pushCustomer(env, to, 'friend_accept', '✅ قبول الإضافة', `${(await userDisplayName(env, from, maskPhone(from)))} قَبِل طلب الإضافة — ابدأ المحادثة 🟢`, '#friends', from); } catch { }
    return json({ ok: true, status: 'friends' });
  }
  await env.DB.prepare(
    `INSERT INTO friend_requests(from_phone,to_phone,status,created_at,updated_at) VALUES(?,?,'pending',?,?)
     ON CONFLICT(from_phone,to_phone) DO UPDATE SET status='pending', updated_at=excluded.updated_at`).bind(from, to, t, t).run();
  const nm = await userDisplayName(env, from, maskPhone(from));
  try { await pushCustomer(env, to, 'friend_req', '➕ طلب إضافة صديق', `${nm || 'مستخدم'} يريد إضافتك — اقبل أو ارفض من قسم تواصل الأصدقاء`, '#friends', from); } catch { }
  return json({ ok: true, status: 'pending' });
}

// ✅ قبول / ❌ رفض / 🚫 حظر نهائي لطلب إضافة
async function friendRequestRespond(req, env) {
  if (!(await socialReady(env))) throw bad('منظومة الأصدقاء غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const me = normPhone(b.phone), from = normPhone(b.from_phone || b.other);
  const action = ['accept', 'reject', 'block', 'cancel'].includes(b.action) ? b.action : null;
  if (!me || !from || !action) throw bad('معطيات غير صالحة');
  await blockGuard(env, me);
  const t = now();
  if (action === 'cancel') {
    // ↩️ إلغاء طلب إضافة صادر منّي (طلباتي المرسلة) — يُحذف الطلب المعلّق
    await env.DB.prepare("DELETE FROM friend_requests WHERE from_phone=? AND to_phone=? AND status='pending'").bind(me, from).run();
    return json({ ok: true, status: 'cancelled' });
  }
  if (action === 'block') {
    if (isOfficial(from)) throw bad('👑 الحساب الرسمي محميّ — لا يمكن حظره (Block-Immune)', 403);   // 👑 صداقة محميّة من الحظر
    // 🚫 الحظر صارم ومباشر: يُسجَّل دائماً بصفّ (الحاظر=me → المحظور=from)
    await env.DB.prepare(
      `INSERT INTO friend_requests(from_phone,to_phone,status,created_at,updated_at) VALUES(?,?,'blocked',?,?)
       ON CONFLICT(from_phone,to_phone) DO UPDATE SET status='blocked', updated_at=excluded.updated_at`).bind(me, from, t, t).run();
    await env.DB.prepare("UPDATE friend_requests SET status='rejected', updated_at=? WHERE from_phone=? AND to_phone=? AND status='pending'").bind(t, from, me).run();
    return json({ ok: true, status: 'blocked' });
  }
  const status = action === 'accept' ? 'accepted' : 'rejected';
  await env.DB.prepare('UPDATE friend_requests SET status=?, updated_at=? WHERE from_phone=? AND to_phone=?').bind(status, t, from, me).run();
  if (action === 'accept') {
    const nm = await userDisplayName(env, me, maskPhone(me));
    try { await pushCustomer(env, from, 'friend_accept', '✅ قبول الإضافة', `${nm || 'مستخدم'} قَبِل طلب الإضافة — ابدأ المحادثة 🟢`, '#friends', me); } catch { }
  }
  return json({ ok: true, status });
}

// 🚫 حظر مستخدم فوراً (يمنعه من المراسلة أو إرسال طلبات إضافة)
async function friendBlock(req, env) {
  if (!(await socialReady(env))) throw bad('منظومة الأصدقاء غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const me = normPhone(b.phone), target = normPhone(b.target);
  if (!me || !target || me === target) throw bad('رقم غير صالح');
  if (isOfficial(target) || isOfficial(b.target)) throw bad('👑 الحساب الرسمي محميّ — لا يمكن حظره (Block-Immune)', 403);   // 👑 صداقة محميّة من الحظر
  const t = now();
  await env.DB.prepare(
    `INSERT INTO friend_requests(from_phone,to_phone,status,created_at,updated_at) VALUES(?,?,'blocked',?,?)
     ON CONFLICT(from_phone,to_phone) DO UPDATE SET status='blocked', updated_at=excluded.updated_at`).bind(me, target, t, t).run();
  await env.DB.prepare("UPDATE friend_requests SET status='rejected', updated_at=? WHERE from_phone=? AND to_phone=? AND status='pending'").bind(t, target, me).run();
  return json({ ok: true, status: 'blocked' });
}

// ↩️ إلغاء الحظر (رفع الحظر عن مستخدم)
async function friendUnblock(req, env) {
  if (!(await socialReady(env))) throw bad('منظومة الأصدقاء غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const me = normPhone(b.phone), target = normPhone(b.target);
  if (!me || !target) throw bad('رقم غير صالح');
  await env.DB.prepare("DELETE FROM friend_requests WHERE from_phone=? AND to_phone=? AND status='blocked'").bind(me, target).run();
  return json({ ok: true });
}

// 💬 إرسال رسالة خاصة بين صديقين مقبولين (مع إشعار فوري 🔔 للطرف الآخر)
async function friendChatSend(req, env) {
  if (!(await limit(env, 'fch:' + ipOf(req), 60, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await socialReady(env))) throw bad('المحادثة الخاصة غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const from = officialId(normPhone(b.from_phone));
  const to = isOfficial(b.to_phone) ? OFFICIAL_PHONE : normPhone(b.to_phone);   // 👑 الحساب الرسمي مقبول كطرف
  const body = String(b.text || '').trim().slice(0, 1000);
  if (!from || !to) throw bad('رقم غير صالح');
  if (!body) throw bad('اكتب رسالتك');
  await blockGuard(env, from);
  if (await isBlockedPair(env, from, to)) throw bad('تعذّر إرسال الرسالة', 403);
  const rel = await friendRel(env, from, to);
  if (rel !== 'friends') throw bad('المحادثة متاحة بين الأصدقاء المقبولين فقط', 403);
  const thread = friendThread(from, to);
  const fromName = isOfficial(from) ? OFFICIAL_NAME : (String(b.from_name || '').trim().slice(0, 60) || await userDisplayName(env, from, maskPhone(from)));
  const r = await env.DB.prepare('INSERT INTO friend_messages(thread,from_phone,from_name,to_phone,body,is_read,created_at) VALUES(?,?,?,?,?,0,?)')
    .bind(thread, from, fromName, to, body, now()).run();
  try { await pushCustomer(env, to, 'friend_msg', '💬 رسالة جديدة من صديق', `${fromName || 'صديق'}: ${body.slice(0, 80)}`, '#friends', thread); } catch { }
  return json({ ok: true, thread, id: r.meta.last_row_id }, 201);
}

// 📜 رسائل خيط محادثة صديقين (تُعرض لطرفي المحادثة فقط) + تعليم مقروء + حالة الطرف الآخر
async function friendChatMessages(req, env, url) {
  const phone = officialId(normPhone(url.searchParams.get('phone')));
  const rawOther = url.searchParams.get('with') || url.searchParams.get('other');
  const other = isOfficial(rawOther) ? OFFICIAL_PHONE : normPhone(rawOther);   // 👑 الحساب الرسمي مقبول كطرف
  if (!phone || !other) throw bad('معطيات ناقصة');
  if (!(await socialReady(env))) return json({ ok: true, messages: [] });
  const t = now();
  const rel = await friendRel(env, phone, other);
  const head = { other: isOfficial(other) ? officialPublic() : publicUser(await userProfileRow(env, other), t), rel };
  if (rel !== 'friends') return json({ ok: true, ...head, messages: [] });
  const thread = friendThread(phone, other);
  const rows = await safeAll(env, 'SELECT id,from_phone,from_name,body,is_read,created_at FROM friend_messages WHERE thread=? ORDER BY id ASC LIMIT 300', thread);
  try { await env.DB.prepare('UPDATE friend_messages SET is_read=1 WHERE thread=? AND from_phone<>? AND is_read=0').bind(thread, phone).run(); } catch { }
  return json({ ok: true, ...head, thread, messages: rows.map(m => ({ id: m.id, mine: m.from_phone === phone, from_name: m.from_name, body: m.body, created_at: m.created_at })) });
}

// 👥 مجموعات الأصدقاء — قائمة مجموعات العضو (مع آخر رسالة وعدد غير المقروء)
async function friendGroupsList(req, env, url) {
  const phone = officialId(normPhone(url.searchParams.get('phone')));
  if (!phone || !(await socialReady(env))) return json({ ok: true, groups: [] });
  const f = await flags(env);
  if (!f.friendGroups) return json({ ok: true, groups: [] });
  const rows = await safeAll(env, 'SELECT id,name,owner_phone,members,created_at,updated_at FROM friend_groups ORDER BY updated_at DESC LIMIT 100');
  const groups = [];
  for (const g of rows) {
    const mem = String(g.members || '').split(',').map(x => isOfficial(x) ? OFFICIAL_PHONE : normPhone(x)).filter(Boolean);
    if (!mem.includes(phone)) continue;
    let last = null, unread = 0;
    if (f.groupMsgs) {
      last = await safeFirst(env, 'SELECT from_phone,from_name,body,created_at FROM group_messages WHERE group_id=? ORDER BY id DESC LIMIT 1', g.id);
      const un = await safeFirst(env, 'SELECT COUNT(*) AS n FROM group_messages WHERE group_id=? AND from_phone<>? AND is_read=0', g.id, phone);
      unread = un ? (un.n || 0) : 0;
    }
    groups.push({
      id: g.id, name: g.name, owner_phone: g.owner_phone, mine: g.owner_phone === phone,
      member_count: mem.length, last_body: last ? last.body : '',
      last_from: last ? (last.from_name || maskPhone(last.from_phone)) : '',
      last_at: last ? last.created_at : g.created_at, unread
    });
  }
  groups.sort((a, b) => (b.last_at || 0) - (a.last_at || 0));
  return json({ ok: true, groups });
}

// 👥 إنشاء مجموعة أصدقاء جديدة (المُنشئ + أصدقاؤه المقبولون فقط)
async function friendGroupCreate(req, env) {
  if (!(await limit(env, 'fgc:' + ipOf(req), 20, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await socialReady(env))) throw bad('منظومة المجموعات غير مفعّلة بعد', 503);
  const f = await flags(env);
  if (!f.friendGroups) throw bad('منظومة المجموعات غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const owner = officialId(normPhone(b.phone || b.from_phone));
  const name = String(b.name || '').trim().slice(0, 60);
  if (!owner) throw bad('رقم غير صالح');
  if (!name) throw bad('اكتب اسم المجموعة');
  await blockGuard(env, owner);
  const rawList = Array.isArray(b.members) ? b.members : String(b.members || '').split(',');
  const members = [owner];
  for (const raw of rawList) {
    const m = isOfficial(raw) ? OFFICIAL_PHONE : normPhone(raw);
    if (!m || members.includes(m)) continue;
    const rel = await friendRel(env, owner, m);          // الأصدقاء المقبولون فقط يُضافون للمجموعة
    if (rel === 'friends') members.push(m);
  }
  if (members.length < 2) throw bad('اختر صديقاً واحداً على الأقل');
  const t = now();
  const r = await env.DB.prepare('INSERT INTO friend_groups(name,owner_phone,members,created_at,updated_at) VALUES(?,?,?,?,?)')
    .bind(name, owner, members.join(','), t, t).run();
  const gid = r.meta.last_row_id;
  const nm = await userDisplayName(env, owner, maskPhone(owner));
  for (const m of members) {
    if (m === owner) continue;
    try { await pushCustomer(env, m, 'group_new', '👥 مجموعة جديدة', `${nm || 'صديق'} أنشأ مجموعة «${name}» وأضافك مع أصدقائكم`, '#friends', String(gid)); } catch { }
  }
  return json({ ok: true, id: gid, members }, 201);
}

// 💬 إرسال رسالة داخل مجموعة (لأعضائها فقط) مع إشعار 🔔 لبقية الأعضاء
async function friendGroupChatSend(req, env) {
  if (!(await limit(env, 'fgm:' + ipOf(req), 90, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await socialReady(env))) throw bad('منظومة المجموعات غير مفعّلة بعد', 503);
  const f = await flags(env);
  if (!f.friendGroups || !f.groupMsgs) throw bad('منظومة المجموعات غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const from = officialId(normPhone(b.from_phone || b.phone));
  const gid = Number(b.group_id || b.group || 0);
  const body = String(b.text || '').trim().slice(0, 1000);
  if (!from || !gid) throw bad('معطيات غير صالحة');
  if (!body) throw bad('اكتب رسالتك');
  await blockGuard(env, from);
  const g = await safeFirst(env, 'SELECT id,name,owner_phone,members FROM friend_groups WHERE id=?', gid);
  if (!g) throw bad('المجموعة غير موجودة', 404);
  const mem = String(g.members || '').split(',').map(x => isOfficial(x) ? OFFICIAL_PHONE : normPhone(x)).filter(Boolean);
  if (!mem.includes(from)) throw bad('لست عضواً في هذه المجموعة', 403);
  const fromName = isOfficial(from) ? OFFICIAL_NAME : (String(b.from_name || '').trim().slice(0, 60) || await userDisplayName(env, from, maskPhone(from)));
  const t = now();
  const r = await env.DB.prepare('INSERT INTO group_messages(group_id,from_phone,from_name,body,is_read,created_at) VALUES(?,?,?,?,0,?)')
    .bind(gid, from, fromName, body, t).run();
  await env.DB.prepare('UPDATE friend_groups SET updated_at=? WHERE id=?').bind(t, gid).run();
  for (const m of mem) {
    if (m === from) continue;
    try { await pushCustomer(env, m, 'group_msg', `💬 ${g.name}`, `${fromName || 'عضو'}: ${body.slice(0, 80)}`, '#friends', String(gid)); } catch { }
  }
  return json({ ok: true, id: r.meta.last_row_id }, 201);
}

// 📜 رسائل مجموعة (تُعرض لأعضائها فقط) + تعليم مقروء + بيانات الأعضاء
async function friendGroupChatMessages(req, env, url) {
  const phone = officialId(normPhone(url.searchParams.get('phone')));
  const gid = Number(url.searchParams.get('group') || url.searchParams.get('group_id') || 0);
  if (!phone || !gid) throw bad('معطيات ناقصة');
  if (!(await socialReady(env))) return json({ ok: true, messages: [] });
  const f = await flags(env);
  if (!f.friendGroups) return json({ ok: true, messages: [] });
  const g = await safeFirst(env, 'SELECT id,name,owner_phone,members FROM friend_groups WHERE id=?', gid);
  if (!g) return json({ ok: true, found: false, messages: [] });
  const mem = String(g.members || '').split(',').map(x => isOfficial(x) ? OFFICIAL_PHONE : normPhone(x)).filter(Boolean);
  if (!mem.includes(phone)) return json({ ok: true, found: false, messages: [] });
  const t = now();
  const members = [];
  for (const m of mem) members.push({ ...(publicUser(await userProfileRow(env, m), t) || {}) });
  let rows = [];
  if (f.groupMsgs) {
    rows = await safeAll(env, 'SELECT id,from_phone,from_name,body,created_at FROM group_messages WHERE group_id=? ORDER BY id ASC LIMIT 400', gid);
    try { await env.DB.prepare('UPDATE group_messages SET is_read=1 WHERE group_id=? AND from_phone<>? AND is_read=0').bind(gid, phone).run(); } catch { }
  }
  return json({ ok: true, found: true, group: { id: g.id, name: g.name, owner_phone: g.owner_phone, mine: g.owner_phone === phone, member_count: mem.length, members }, messages: rows.map(m => ({ id: m.id, mine: m.from_phone === phone, from_name: m.from_name, body: m.body, created_at: m.created_at })) });
}

// 🛡️ إرسال شكوى/بلاغ مباشرة إلى المدير العام (مع اسم المُشتكي والمُشتكى منه ومحتوى البلاغ)
async function userReportCreate(req, env) {
  if (!(await limit(env, 'rep:' + ipOf(req), 15, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await socialReady(env))) throw bad('منظومة البلاغات غير مفعّلة بعد', 503);
  const f = await flags(env);
  const ct = req.headers.get('content-type') || '';
  let b = {}, shot = null;
  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    for (const [k, v] of fd.entries()) {
      if (typeof v === 'string') b[k] = v;
      else if ((k === 'screenshot' || k === 'shot' || k === 'evidence' || k === 'img' || k === 'image') && v && v.size) shot = v;
    }
  } else b = await req.json().catch(() => ({}));
  const reporter = normPhone(b.reporter_phone);
  const reported = normPhone(b.reported_phone);
  const reason = String(b.reason || '').trim().slice(0, 300);
  const context = String(b.context || '').trim().slice(0, 500) || null;
  if (!reported) throw bad('رقم المُبلَّغ عنه غير صالح');
  if (reason.length < 3) throw bad('اكتب سبب الشكوى (3 أحرف على الأقل)');
  const reporterName = String(b.reporter_name || '').trim().slice(0, 60) || (reporter ? await userDisplayName(env, reporter, null) : null);
  const reportedName = String(b.reported_name || '').trim().slice(0, 60) || await userDisplayName(env, reported, null);
  // 📸 رفع لقطة الشاشة (الدليل) إلى تيليغرام قبل حفظ البلاغ لربطها برقمه
  let screenshotFid = null;
  if (shot && shot.size) {
    if (shot.size > MAX_PHOTO) throw bad('حجم لقطة الشاشة كبير جداً (الحد 6 ميغا)');
    try { screenshotFid = await uploadToTg(env, shot, 'report.jpg'); } catch (e) { console.log('report shot', e.message); }
  }
  const r = await env.DB.prepare('INSERT INTO user_reports(reporter_phone,reporter_name,reported_phone,reported_name,reason,context,status,created_at) VALUES(?,?,?,?,?,?,\'pending\',?)')
    .bind(reporter || null, reporterName || null, reported, reportedName || null, reason, context, now()).run();
  const reportId = r.meta.last_row_id;
  if (screenshotFid && f.reportEvidence) {
    try { await env.DB.prepare('INSERT INTO report_evidence(report_id,screenshot_fid,created_at) VALUES(?,?,?) ON CONFLICT(report_id) DO UPDATE SET screenshot_fid=excluded.screenshot_fid').bind(reportId, screenshotFid, now()).run(); } catch (e) { console.log('report evidence', e.message); }
  }
  try {
    await botSend(env, 'admin', `🛡️ <b>شكوى/بلاغ مستخدم جديد (#${reportId})</b>\n👤 المُشتكي: ${esc(reporterName || 'زائر')} — ${reporter ? intl(reporter) : '—'}\n🎯 المُشتكى منه: ${esc(reportedName || 'مستخدم')} — ${intl(reported)}\n📝 السبب: ${esc(reason)}${context ? '\n📎 السياق: ' + esc(context) : ''}${screenshotFid ? '\n📸 مرفق: لقطة شاشة كدليل' : ''}`);
  } catch { }
  return json({ ok: true, id: reportId, screenshot: !!screenshotFid }, 201);
}

// 🖼️ خدمة الصورة الشخصية (Avatar) من مخزن تيليغرام
async function userAvatar(req, env, url) {
  if (!(await limit(env, 'uph:' + ipOf(req), 600, 300))) throw bad('محاولات كثيرة', 429);
  const fid = String(url.searchParams.get('fid') || '');
  if (!fid || fid.length > 400) throw bad('لا توجد صورة', 404);
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذّر جلب الصورة', 502);
  return new Response(r.body, { headers: { 'content-type': /\.png$/i.test(f.file_path) ? 'image/png' : 'image/jpeg', 'cache-control': 'public, max-age=86400', ...CORS } });
}

// 💬 سجل المحادثات منذ أول يوم فتح فيه المستخدم حسابه (الأحدث أولاً) — يشمل الحساب الرسمي مثبّتاً
async function messagesThreads(req, env, url) {
  const rawPhone = url.searchParams.get('phone');
  const asOfficial = isOfficial(rawPhone);                     // 👑 هل يطلبها الحساب الرسمي نفسه؟
  const phone = officialId(normPhone(rawPhone));
  if (!phone || !(await socialReady(env))) return json({ ok: true, threads: [] });
  const t = now();
  const rows = await safeAll(env,
    'SELECT thread, MAX(id) AS last_id FROM friend_messages WHERE from_phone=? OR to_phone=? GROUP BY thread ORDER BY last_id DESC LIMIT 100', phone, phone);
  const threads = [];
  for (const r of rows) {
    const last = await safeFirst(env, 'SELECT from_phone,body,created_at FROM friend_messages WHERE id=?', r.last_id);
    if (!last) continue;
    const parts = String(r.thread).replace(/^F:/, '').split('~');
    const other = parts.find(x => x && x !== phone) || null;
    const otherInfo = isOfficial(other) ? officialPublic() : publicUser(await userProfileRow(env, other), t);
    const un = await safeFirst(env, 'SELECT COUNT(*) AS n FROM friend_messages WHERE thread=? AND from_phone<>? AND is_read=0', r.thread, phone);
    threads.push({ thread: r.thread, other, other_info: otherInfo, last_body: last.body, last_at: last.created_at, last_mine: last.from_phone === phone, unread: un ? (un.n || 0) : 0 });
  }
  // 👑 الحساب الرسمي مثبّت في الأعلى للزبائن · أما الحساب الرسمي نفسه فيرى كل محادثات الزبائن أعلاه (بلا تكرار نفسه)
  if (!asOfficial) {
    const oIdx = threads.findIndex(x => x.other === OFFICIAL_PHONE);
    let off;
    if (oIdx >= 0) off = threads.splice(oIdx, 1)[0];
    else off = { thread: friendThread(phone, OFFICIAL_PHONE), other: OFFICIAL_PHONE, other_info: officialPublic(), last_body: OFFICIAL_WELCOME, last_at: 0, last_mine: false, unread: 0 };
    off.pinned = 1;
    threads.unshift(off);
  }
  return json({ ok: true, threads });
}

// 👥 فضاء «زبائن ثنية الحد»: تصفّح كل حسابات المنصة (بالصور والأسماء — بلا كشف الأرقام)
async function usersDiscover(req, env, url) {
  const me = officialId(normPhone(url.searchParams.get('me')));
  if (!(await socialReady(env))) return json({ ok: true, users: [] });
  const t = now();
  const rows = await safeAll(env, 'SELECT phone,display_name,avatar_fid,bio,last_seen FROM user_profiles WHERE display_name IS NOT NULL ORDER BY last_seen DESC LIMIT 60');
  const users = [];
  for (const r of rows) {
    if (r.phone === me) continue;
    const rel = me ? await friendRel(env, me, r.phone) : 'none';
    users.push({ ...publicUser(r, t), rel });
  }
  return json({ ok: true, users });
}

// 📞 المكالمات الصوتية المجانية (WebRTC) — تبادل إشارات خفيف عبر D1 (بدون كشف أرقام الهواتف)
async function callReady(env) { const f = await flags(env); return !!(f.calls && f.callSignals); }

// 📞 حلّل معرّف المكالمة الرمزي (alias) إلى الطرف المقابل مع التحقق من التصريح — دون كشف أي رقم للزبون
//    ord:<CODE>:driver = سائق الطلبية المُسنَدة · art:<REF> = حرفيّ بعد إرسال الطلب
//    vob:<REF> = صاحب سيارة أجرة عبر الولايات بعد الحجز · sel:<CODE> = بائع/محل يتابعه الزبون
async function resolveCallAlias(env, from, alias) {
  const a = String(alias || '').trim();
  let m;
  if ((m = a.match(/^ord:([A-Za-z0-9\-]+):driver$/))) {
    const o = await safeFirst(env, 'SELECT customer_phone,assigned_driver_id,status FROM orders WHERE code=?', m[1]);
    if (!o || !o.assigned_driver_id || ['delivered', 'cancelled'].includes(o.status)) return null;
    if (normPhone(o.customer_phone) !== from) return null;
    const drv = await safeFirst(env, 'SELECT phone,name FROM drivers WHERE id=?', o.assigned_driver_id);
    const dp = drv && normPhone(drv.phone);
    return dp ? { phone: dp, context: 'order', ref: m[1] } : null;
  }
  if ((m = a.match(/^art:([A-Za-z0-9\-]+)$/))) {
    const req = await safeFirst(env, 'SELECT 1 AS x FROM artisan_requests WHERE artisan_ref=? AND phone=? LIMIT 1', m[1], from);
    if (!req) return null;
    const art = await artisanResolve(env, m[1]);
    const ap = art && art.phone ? normPhone(art.phone) : null;
    return (art && art.approved && art.active && !art.blocked && ap) ? { phone: ap, context: 'artisan', ref: m[1] } : null;
  }
  if ((m = a.match(/^vob:([A-Za-z0-9\-]+)$/))) {
    const bk = await safeFirst(env, 'SELECT customer_phone,offer_id,assigned_offer_id,status FROM vtc_offer_bookings WHERE ref=?', m[1]);
    if (!bk || normPhone(bk.customer_phone) !== from || bk.status === 'cancelled') return null;
    const oid = bk.assigned_offer_id || bk.offer_id;
    if (!oid) return null;
    const off = await safeFirst(env, 'SELECT owner_phone FROM vtc_offers WHERE id=?', oid);
    const op = off && normPhone(off.owner_phone);
    return op ? { phone: op, context: 'vtc', ref: m[1] } : null;
  }
  if ((m = a.match(/^sel:(.+)$/))) {
    const s = await sellerResolve(env, m[1]);
    if (!s || !s.active || s.frozen || !s.phone) return null;
    const sp = normPhone(s.phone);
    if (!sp) return null;
    const f = await safeFirst(env, 'SELECT 1 AS x FROM shop_follows WHERE seller_code=? AND follower_phone=? LIMIT 1', s.code, from);
    if (f) return { phone: sp, context: 'follow', ref: s.code };
    // 📞 يسمح بالاتصال أيضاً إن كانت هناك محادثة تواصل قائمة بين الزبون وهذا البائع/صاحب الإعلان
    const c = await safeFirst(env, 'SELECT 1 AS x FROM contact_messages WHERE seller_code=? AND buyer_phone=? LIMIT 1', s.code, from);
    return c ? { phone: sp, context: 'contact', ref: s.code } : null;
  }
  // 📞 ردّ البائع على زبون عبر الاسم المجهول/الرقم: ctc:<CODE>:<BUYER>
  if ((m = a.match(/^ctc:([A-Za-z0-9\-]+):(\d{9,10})$/))) {
    const s = await sellerResolve(env, m[1]);
    const bp = normPhone(m[2]);
    if (!s || !s.active || s.frozen || !s.phone || !bp) return null;
    if (normPhone(s.phone) !== from) return null;
    const c = await safeFirst(env, 'SELECT 1 AS x FROM contact_messages WHERE seller_code=? AND buyer_phone=? LIMIT 1', s.code, bp);
    return c ? { phone: bp, context: 'contact', ref: s.code } : null;
  }
  // 📞 اتصال زبون بسائق مفضّل (⭐ سائقيني المفضّلين) — دون كشف أي رقم
  if ((m = a.match(/^favd:(\d+)$/))) {
    const f = await safeFirst(env, "SELECT 1 AS x FROM favorite_links WHERE owner_kind='customer' AND owner_ref=? AND peer_kind='driver' AND peer_ref=? LIMIT 1", from, m[1]);
    if (!f) return null;
    const drv = await safeFirst(env, 'SELECT phone,name FROM drivers WHERE id=? AND is_active=1', Number(m[1]));
    const dp = drv && normPhone(drv.phone);
    return dp ? { phone: dp, context: 'fav', ref: m[1] } : null;
  }
  return null;
}

async function callsStart(req, env) {
  if (!(await limit(env, 'call:' + ipOf(req), 40, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await callReady(env))) throw bad('خدمة المكالمات غير مفعّلة بعد — يلزم تطبيق الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const from = officialId(normPhone(b.from_phone));
  if (!from) throw bad('طرفا المكالمة غير صالحين');
  await blockGuard(env, from);
  let context = String(b.context || 'friend').slice(0, 20);
  let refId = b.ref_id != null ? String(b.ref_id).slice(0, 60) : null;
  let to;
  const alias = String(b.to_alias || '').trim();
  if (alias) {
    // 📞 مكالمة سياقية عبر معرّف رمزي (سائق الطلبية / حرفيّ / حجز الولايات / بائع متابَع)
    const r = await resolveCallAlias(env, from, alias);
    if (!r) throw bad('تعذّر الاتصال — غير مصرّح', 403);
    to = r.phone; context = r.context || context; refId = r.ref || refId;
  } else {
    to = isOfficial(b.to_phone) ? OFFICIAL_PHONE : normPhone(b.to_phone);
  }
  if (!to || from === to) throw bad('طرفا المكالمة غير صالحين');
  if (await isBlockedPair(env, from, to)) throw bad('تعذّر الاتصال', 403);
  if (!alias && !isOfficial(to)) {
    const rel = await friendRel(env, from, to);
    if (rel !== 'friends') throw bad('المكالمة متاحة بين الأصدقاء المقبولين فقط', 403);
  }
  const t = now();
  const id = 'C' + t.toString(36) + Math.random().toString(36).slice(2, 8);
  const fromName = isOfficial(from) ? OFFICIAL_NAME : (String(b.from_name || '').trim().slice(0, 60) || await userDisplayName(env, from, maskPhone(from)));
  await env.DB.prepare('INSERT INTO calls(id,caller_phone,caller_name,callee_phone,kind,context,ref_id,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .bind(id, from, fromName, to, 'voice', context, refId, 'ringing', t, t).run();
  if (!isOfficial(to)) { try { await pushCustomer(env, to, 'call', '📞 مكالمة صوتية واردة', `${fromName || 'مستخدم'} يتصل بك — افتح التطبيق للرد`, '#messages', id); } catch { } }
  return json({ ok: true, call_id: id, from, to }, 201);
}

// 📡 استقبال: المكالمات الرنّانة الواردة + الإشارات الجديدة الموجّهة لي
async function callsPoll(req, env, url) {
  const phone = officialId(normPhone(url.searchParams.get('phone')));
  const since = Math.max(0, num(url.searchParams.get('since'), 0));
  if (!phone || !(await callReady(env))) return json({ ok: true, incoming: [], signals: [], cursor: since });
  const t = now();
  const rawIn = await safeAll(env, "SELECT id,caller_phone,caller_name,context,ref_id,created_at,status FROM calls WHERE callee_phone=? AND status='ringing' AND created_at>=? ORDER BY id DESC LIMIT 5", phone, t - 45);
  const signals = await safeAll(env, 'SELECT id,call_id,from_phone,type,payload FROM call_signals WHERE to_phone=? AND id>? ORDER BY id ASC LIMIT 60', phone, since);
  const cursor = signals.length ? signals[signals.length - 1].id : since;
  return json({ ok: true, incoming: rawIn.filter(c => c.status === 'ringing'), signals, cursor, ts: t });
}

// 📡 إرسال إشارة اتصال (offer/answer/ice/end/reject/busy) للطرف الآخر
async function callsSignal(req, env) {
  if (!(await callReady(env))) throw bad('خدمة المكالمات غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const id = String(b.call_id || '').slice(0, 40);
  const from = officialId(normPhone(b.from_phone));
  const type = String(b.type || '').slice(0, 12);
  if (!id || !from || !['offer', 'answer', 'ice', 'end', 'reject', 'busy'].includes(type)) throw bad('إشارة غير صالحة');
  const call = await safeFirst(env, 'SELECT * FROM calls WHERE id=?', id);
  if (!call) throw bad('المكالمة غير موجودة', 404);
  const t = now();
  const to = (call.caller_phone === from) ? call.callee_phone : call.caller_phone;
  if (type === 'answer') await env.DB.prepare("UPDATE calls SET status='accepted', updated_at=? WHERE id=?").bind(t, id).run();
  else if (type === 'reject') await env.DB.prepare("UPDATE calls SET status='rejected', updated_at=? WHERE id=?").bind(t, id).run();
  else if (type === 'busy') await env.DB.prepare("UPDATE calls SET status='busy', updated_at=? WHERE id=?").bind(t, id).run();
  else if (type === 'end') await env.DB.prepare('UPDATE calls SET status=?, updated_at=? WHERE id=?').bind(call.status === 'ringing' ? 'missed' : 'ended', t, id).run();
  await env.DB.prepare('INSERT INTO call_signals(call_id,from_phone,to_phone,type,payload,created_at) VALUES(?,?,?,?,?,?)')
    .bind(id, from, to, type, b.payload != null ? String(b.payload).slice(0, 9000) : null, t).run();
  return json({ ok: true, to });
}

// 📴 إنهاء المكالمة من أي طرف
async function callsEnd(req, env) {
  if (!(await callReady(env))) return json({ ok: true });
  const b = await req.json().catch(() => ({}));
  const id = String(b.call_id || '').slice(0, 40);
  const phone = officialId(normPhone(b.phone));
  if (!id) return json({ ok: true });
  const call = await safeFirst(env, 'SELECT * FROM calls WHERE id=?', id);
  if (!call) return json({ ok: true });
  const t = now();
  const other = (call.caller_phone === phone) ? call.callee_phone : call.caller_phone;
  await env.DB.prepare('UPDATE calls SET status=CASE WHEN status=? THEN ? WHEN status=? THEN ? ELSE status END, updated_at=? WHERE id=?')
    .bind('ringing', 'missed', 'accepted', 'ended', t, id).run();
  try { await env.DB.prepare('INSERT INTO call_signals(call_id,from_phone,to_phone,type,payload,created_at) VALUES(?,?,?,?,?,?)').bind(id, phone || call.caller_phone, other, 'end', null, t).run(); } catch { }
  return json({ ok: true });
}

// =====================================================================
//  💰 محفظة «رصيد Go» + 💸 التحويل إلى الأصدقاء + 🧱 جدار المنشورات
//  + 💬 محادثة الزبون مع البائع/صاحب الإعلان + 👑 إدارة المستخدمين
// =====================================================================
async function uploadVoiceToTg(env, blob, name = 'voice.ogg') {
  if (!env.TELEGRAM_CHAT_ID) return null;
  const fd = new FormData();
  fd.append('chat_id', env.TELEGRAM_CHAT_ID);
  fd.append('disable_notification', 'true');
  fd.append('voice', blob, name);
  try { const m = await tg(env, 'sendVoice', fd); return m && m.voice ? m.voice.file_id : null; } catch { return null; }
}
async function uploadFileToTg(env, blob, name = 'file.bin') {
  if (!env.TELEGRAM_CHAT_ID) return null;
  const fd = new FormData();
  fd.append('chat_id', env.TELEGRAM_CHAT_ID);
  fd.append('disable_notification', 'true');
  fd.append('document', blob, name);
  try { const m = await tg(env, 'sendDocument', fd); return m && m.document ? m.document.file_id : null; } catch { return null; }
}
// 🔔 إشعار صاحب المحل/الإعلان داخل بوابة الشريك
async function notifySeller(env, code, kind, title, body, refId) {
  const f = await flags(env);
  if (!f.partnerNotif) return;
  try { await env.DB.prepare('INSERT INTO partner_notifications(seller_code,kind,title,body,ref_id,is_read,created_at) VALUES(?,?,?,?,?,0,?)').bind(code, kind, title, body, refId != null ? String(refId) : null, now()).run(); } catch { }
}

// 🔔 تنبيه السائق داخل لوحته (جرس 🔔) — يُستعمل عند إسناد طلبية جديدة أو وصول رسالة/ملاحظة من زبون
async function driverNotify(env, driverId, kind, title, body, refId) {
  const f = await flags(env);
  if (!f.driverNotifs) return;
  const id = Math.floor(num(driverId, 0));
  if (!id) return;
  try { await env.DB.prepare('INSERT INTO driver_notifications(driver_id,kind,title,body,ref_id,is_read,created_at) VALUES(?,?,?,?,?,0,?)').bind(id, kind || 'order', title || null, body || null, refId != null ? String(refId) : null, now()).run(); } catch { }
}
// 🔕 تعليم إشعارات/رسائل السائق مقروءة (تصفير عدّاد 🔔 / 💬)
async function driverNotificationsRead(req, env) {
  const b = await req.json().catch(() => ({}));
  const d = await driverByPin(req, env, b.pin);
  const f = await flags(env);
  if (f.driverNotifs) {
    const only = (b.only === 'message' || b.only === 'order') ? String(b.only) : null;
    if (only) await env.DB.prepare('UPDATE driver_notifications SET is_read=1 WHERE driver_id=? AND kind=? AND is_read=0').bind(d.id, only).run().catch(() => { });
    else await env.DB.prepare('UPDATE driver_notifications SET is_read=1 WHERE driver_id=? AND is_read=0').bind(d.id).run().catch(() => { });
  }
  return json({ ok: true });
}

// 📨 زبون يُرسل رسالة/موقعه إلى سائق مفضّل (⭐ سائقيني المفضّلين) — تظهر في 💬 رسائل السائق
async function customerToDriverMessage(req, env) {
  if (!(await limit(env, 'cdm:' + ipOf(req), 60, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.favoriteLinks) throw bad('ميزة سائقيني المفضّلين غير مفعّلة بعد — يلزم تطبيق الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone || b.from_phone);
  if (!phone) throw bad('رقم هاتف غير صالح');
  await blockGuard(env, phone);
  const driverId = Math.floor(num(b.driver_id || b.peer_ref, 0));
  if (!driverId) throw bad('لا يوجد سائق محدّد');
  const fav = await safeFirst(env, "SELECT 1 AS x FROM favorite_links WHERE owner_kind='customer' AND owner_ref=? AND peer_kind='driver' AND peer_ref=? LIMIT 1", phone, String(driverId));
  if (!fav) throw bad('هذا السائق ليس في قائمة سائقيك المفضّلين', 403);
  const drv = await safeFirst(env, 'SELECT id,name FROM drivers WHERE id=? AND is_active=1', driverId);
  if (!drv) throw bad('السائق غير متاح', 404);
  const kind = b.kind === 'location' ? 'location' : 'text';
  const lat = b.lat != null ? num(b.lat, null) : null;
  const lng = b.lng != null ? num(b.lng, null) : null;
  let body = String(b.body || b.text || '').trim().slice(0, 500) || null;
  if (kind === 'location' && (lat == null || lng == null)) throw bad('حدّد موقعك على الخريطة');
  if (kind === 'text' && !body) throw bad('اكتب رسالتك');
  const nm = String(b.name || '').trim().slice(0, 60) || await userDisplayName(env, phone, maskPhone(phone));
  if (kind === 'location') body = '📍 موقعي على الخريطة: ' + gmaps(lat, lng);
  await driverNotify(env, driverId, 'message', '💬 رسالة من زبون مفضّل: ' + nm, body, phone);
  return json({ ok: true }, 201);
}

// 💰 قراءة رصيد Go للحساب
async function userBalance(req, env, url) {
  const phone = officialId(normPhone(url.searchParams.get('phone')));
  if (!phone) throw bad('رقم غير صالح');
  const f = await flags(env);
  if (!f.userGoBal) return json({ ok: true, balance: 0, enabled: 0 });
  const row = await safeFirst(env, 'SELECT go_balance FROM user_profiles WHERE phone=?', phone);
  return json({ ok: true, balance: row ? num(row.go_balance) : 0, enabled: 1 });
}

// 🔎 إيجاد صديق مقبول باسمه (لدعم «اكتب اسم الصديق» في التحويل)
async function findFriendByQuery(env, me, q) {
  const reqs = await safeAll(env, "SELECT from_phone,to_phone FROM friend_requests WHERE status='accepted' AND (from_phone=? OR to_phone=?) LIMIT 500", me, me);
  let found = null;
  for (const r of reqs) {
    const other = r.from_phone === me ? r.to_phone : r.from_phone;
    if (other === me) continue;
    const p = await userProfileRow(env, other);
    const nm = p && p.display_name;
    if (nm && nm.indexOf(q) >= 0) { if (found) return { ambiguous: true }; found = other; }
  }
  return found ? { phone: found } : null;
}

// 💸 تحويل رصيد Go إلى صديق (خصم من المُرسل + إضافة للمستلم + إشعار ورسالة فوراً)
async function userTransferBalance(req, env) {
  if (!(await limit(env, 'utrf:' + ipOf(req), 30, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.userGoBal || !f.goTransfers) throw bad('تحويل رصيد Go غير مفعّل بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  if (!(await socialReady(env))) throw bad('منظومة الحسابات غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const from = officialId(normPhone(b.from_phone));
  if (!from) throw bad('رقم المُرسل غير صالح');
  await blockGuard(env, from);
  const amt = Math.floor(num(b.amount));
  if (!(amt > 0) || amt > 1000000) throw bad('المبلغ غير صالح');
  let to = normPhone(b.to_phone);
  if (!to) {
    const q = String(b.to_name || b.to_query || '').trim().slice(0, 60);
    if (q.length >= 2) {
      const hit = await findFriendByQuery(env, from, q);
      if (hit && hit.ambiguous) throw bad('هناك أكثر من صديق بهذا الاسم — اختر من القائمة');
      if (hit && hit.phone) to = hit.phone;
    }
  }
  if (!to) throw bad('اختر صديقاً من قائمة أصدقائك');
  if (to === from) throw bad('لا يمكنك التحويل إلى نفسك');
  if (!(await friendRel(env, from, to) === 'friends')) throw bad('يمكنك التحويل إلى أصدقائك المقبولين فقط', 403);
  const fromRow = await safeFirst(env, 'SELECT display_name,go_balance FROM user_profiles WHERE phone=?', from);
  const bal = fromRow ? num(fromRow.go_balance) : 0;
  if (bal < amt) throw bad('رصيدك غير كافٍ لإتمام التحويل', 400);
  const t = now();
  await env.DB.prepare('INSERT INTO user_profiles(phone,display_name,last_seen,created_at,updated_at,go_balance) VALUES(?,?,?,?,?,0) ON CONFLICT(phone) DO NOTHING').bind(to, null, t, t, t).run();
  await env.DB.batch([
    env.DB.prepare('UPDATE user_profiles SET go_balance=go_balance-?, updated_at=? WHERE phone=?').bind(amt, t, from),
    env.DB.prepare('UPDATE user_profiles SET go_balance=go_balance+?, updated_at=? WHERE phone=?').bind(amt, t, to),
    env.DB.prepare('INSERT INTO go_transfers(from_phone,to_phone,amount_dzd,note,created_at) VALUES(?,?,?,?,?)').bind(from, to, amt, String(b.note || '').trim().slice(0, 120) || null, t)
  ]);
  const fromName = isOfficial(from) ? OFFICIAL_NAME : ((fromRow && fromRow.display_name) || maskPhone(from));
  const msg = `💸 وصلك تحويل رصيد Go بقيمة ${amt} دج من صديقك ${fromName}!`;
  try { await pushCustomer(env, to, 'go_transfer', '💸 وصلك تحويل رصيد Go', msg, '#messages', from); } catch { }
  try { await env.DB.prepare('INSERT INTO friend_messages(thread,from_phone,from_name,to_phone,body,is_read,created_at) VALUES(?,?,?,?,?,0,?)').bind(friendThread(from, to), from, fromName, to, msg, t).run(); } catch { }
  const after = await safeFirst(env, 'SELECT go_balance FROM user_profiles WHERE phone=?', from);
  return json({ ok: true, amount: amt, to, to_masked: maskPhone(to), balance: after ? num(after.go_balance) : (bal - amt) }, 201);
}

// 🧱 عرض منشور واحد (التفاعلات + عدّاد التعليقات + صلاحية التعليق + إمكانية الحذف)
// 🎬 تنظيف/تحقق رابط الفيديو المُشارَك (نُخزّن فقط روابط http(s) نظيفة)
function cleanVideoUrl(u) {
  const s = String(u == null ? '' : u).trim();
  if (!s || s.length > 500) return null;
  if (!/^https?:\/\//i.test(s)) return null;
  return s;
}
async function postView(env, p, me, t) {
  const f = await flags(env);
  const counts = { love: 0, like: 0, haha: 0, sad: 0 };
  let my = null, comments = 0;
  if (f.postReact) {
    const rs = await safeAll(env, 'SELECT kind, COUNT(*) AS n FROM post_reactions WHERE post_id=? GROUP BY kind', p.id);
    for (const r of rs) if (r.kind in counts) counts[r.kind] = r.n || 0;
    if (me) { const m = await safeFirst(env, 'SELECT kind FROM post_reactions WHERE post_id=? AND phone=?', p.id, me); my = m ? m.kind : null; }
  }
  if (f.postComments) { const c = await safeFirst(env, 'SELECT COUNT(*) AS n FROM post_comments WHERE post_id=?', p.id); comments = c ? (c.n || 0) : 0; }
  const prof = await userProfileRow(env, p.phone);
  // 🎁 الهدايا المستلمة على المنشور (أيقونة + اسم وصورة المُرسِل) — أحدث 30
  let gifts = [];
  if (f.postGifts) {
    const gr = await safeAll(env, 'SELECT from_phone,from_name,from_avatar,gift_key,icon,price,created_at FROM post_gifts WHERE post_id=? ORDER BY id DESC LIMIT 30', p.id);
    gifts = gr.map(g => ({ from: maskPhone(g.from_phone), from_name: g.from_name || 'مستخدم', from_avatar: g.from_avatar || null, key: g.gift_key, icon: g.icon || (GIFT_CATALOG[g.gift_key] && GIFT_CATALOG[g.gift_key].icon) || '🎁', price: num(g.price), at: g.created_at }));
  }
  // 🤝 مبادرة خيرية: مجموع التبرعات + هل يظهر للزوار (لصاحبها والإدارة دائماً)
  const isCharity = f.postCharity ? !!num(p.is_charity) : false;
  let donationTotal = 0, donationCount = 0, donationShown = false;
  if (isCharity && f.postDonations) {
    const dt = await safeFirst(env, 'SELECT COUNT(*) AS n, COALESCE(SUM(amount_dzd),0) AS s FROM post_donations WHERE post_id=?', p.id);
    donationTotal = dt ? num(dt.s) : 0; donationCount = dt ? num(dt.n) : 0;
    const showTot = f.postCharShow ? !!num(p.charity_show_total) : true;
    const mine = me && (p.phone === me);
    donationShown = showTot || mine || isOfficial(me);   // 👁️ يظهر للجميع · 🔒 يبقى لصاحبه والإدارة فقط
  }
  // 📄 وثائق المبادرة الخيرية (صور الأدلة/التقارير الرسمية) + 💰 المبلغ الإجمالي + ⏳ حالة المراجعة
  let charityDocs = [];
  if (f.postCharityDocs && p.charity_docs) { try { const arr = JSON.parse(p.charity_docs); if (Array.isArray(arr)) charityDocs = arr.slice(0, 12); } catch { } }
  const charityStatus = f.postCharityStatus ? String(p.charity_status || 'approved') : 'approved';
  const canReview = isOfficial(me);                    // 🛡️ المدير العام يرى حالة المراجعة دائماً
  // 🚨 بلاغ شخص مفقود + 🤝 نوع الحالة الإنسانية
  const isMissing = f.postMissing ? !!num(p.is_missing) : false;
  const missPhone = f.postMissingPhone ? (p.missing_phone || null) : null;
  const charityKind = f.postCharityKind ? (p.charity_kind || null) : null;
  return {
    id: p.id, phone_masked: maskPhone(p.phone), mine: me ? (p.phone === me ? 1 : 0) : 0,
    author_name: p.author_name || (prof && prof.display_name) || maskPhone(p.phone),
    author_avatar: p.author_avatar || (prof && prof.avatar_fid) || null,
    author_owner: isOfficial(p.phone) ? 1 : 0,          // 👑🖋️ إطار ذهبي لصاحب المنشور الرسمي
    body: p.body || '', photo: p.photo_fid || null,
    video: p.video_url || null,                                    // 🎬 فيديو المنشور (يُعرض بمشغّل نظيف باسم/صورة الناشر فقط)
    comment_policy: p.comment_policy || 'all',
    audience: (p.audience === 'friends') ? 'friends' : 'public',
    is_charity: isCharity ? 1 : 0,
    charity_show_total: (f.postCharShow ? (num(p.charity_show_total) ? 1 : 0) : 1),
    charity_total_dzd: f.postCharityTotal ? num(p.charity_total_dzd) : 0,
    charity_docs: charityDocs,
    charity_docs_count: charityDocs.length,
    charity_status: charityStatus,
    charity_kind: charityKind,
    charity_reject_reason: f.postCharityStatus ? (p.charity_reject_reason || null) : null,
    is_missing: isMissing ? 1 : 0,
    missing_name: p.missing_name || null,
    missing_age: p.missing_age || null,
    missing_desc: p.missing_desc || null,
    missing_since: p.missing_since || null,
    missing_place: p.missing_place || null,
    missing_phone: missPhone,
    missing_lat: (p.missing_lat != null ? (num(p.missing_lat) || null) : null),
    missing_lng: (p.missing_lng != null ? (num(p.missing_lng) || null) : null),
    can_review: canReview ? 1 : 0,
    donation_total: donationTotal, donation_count: donationCount, donation_shown: donationShown ? 1 : 0,
    gifts,
    shared_from_id: p.shared_from_id || null, shared_from_name: p.shared_from_name || null,
    created_at: p.created_at, reactions: counts, my_reaction: my, comments,
    can_comment: me ? (await canComment(env, p, me) ? 1 : 0) : 0
  };
}
// 🔒 هل يُسمح لهذا المستخدم بالتعليق على هذا المنشور؟
async function canComment(env, p, me) {
  if (p.phone === me) return true;
  const pol = p.comment_policy || 'all';
  if (pol === 'none') return false;
  if (pol === 'friends') return (await friendRel(env, p.phone, me)) === 'friends';
  return true;
}
// 🔒 هل يُسمح لهذا المستخدم برؤية هذا المنشور حسب جمهوره؟ (🌍 عام للجميع · 👥 للأصدقاء المقبولين فقط)
async function canSeePost(env, p, me) {
  // 🚨 بلاغ شخص مفقود = حالة طوارئ عامة — يظهر للجميع دائماً
  if (num(p.is_missing)) return true;
  // ⏳ المبادرة الخيرية بلا وثائق تبقى «قيد المراجعة» — لا تُنشر للعموم إلا لصاحبها وللإدارة/المراقبين
  if (num(p.is_charity) && String(p.charity_status || 'approved') === 'pending') {
    if (me && (p.phone === me)) return true;                    // صاحب المبادرة يرى منشوره دائماً
    if (isOfficial(me)) return true;                            // 👑 المدير العام يرى كل شيء
    return false;                                               // 🚫 غير منشور للعموم بعد
  }
  const aud = (p.audience === 'friends') ? 'friends' : 'public';
  if (aud === 'public') return true;                          // 🌍 عام ⇒ يظهر للجميع
  if (!me) return false;
  if (isOfficial(me)) return true;                            // 👑 المدير العام يرى كل شيء
  if (p.phone === me) return true;                            // صاحب المنشور يرى منشوره دائماً
  return (await friendRel(env, p.phone, me)) === 'friends';   // 👥 أصدقاء فقط
}

// 🧱 جدار المنشورات (كل منشورات المنصة أو منشورات مستخدم بعينه) — محكوم بجمهور كل منشور
async function postsFeed(req, env, url) {
  if (!(await flags(env)).userPosts) return json({ ok: true, posts: [] });
  const me = officialId(normPhone(url.searchParams.get('me')));
  const who = normPhone(url.searchParams.get('phone'));
  const t = now();
  const rows = who
    ? await safeAll(env, 'SELECT * FROM user_posts WHERE phone=? AND is_deleted=0 ORDER BY id DESC LIMIT 50', who)
    : await safeAll(env, 'SELECT * FROM user_posts WHERE is_deleted=0 ORDER BY id DESC LIMIT 40');
  const posts = [];
  for (const p of rows) {
    if (!(await canSeePost(env, p, me))) continue;   // 👥 إخفاء منشورات «الأصدقاء فقط» عن غير الأصدقاء
    posts.push(await postView(env, p, me, t));
  }
  return json({ ok: true, posts });
}

// ➕ إنشاء منشور شخصي (نص + صورة) مع تحكّم صاحبه في من يُسمح له بالتعليق + 🔁 مشاركة منشور صديق
async function postCreate(req, env) {
  if (!(await limit(env, 'pcr:' + ipOf(req), 20, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.userPosts) throw bad('ميزة المنشورات غير مفعّلة بعد — يلزم تطبيق الترحيل', 503);
  if (!(await socialReady(env))) throw bad('منظومة الحسابات غير مفعّلة بعد', 503);
  const ct = req.headers.get('content-type') || '';
  let b = {}, file = null;
  const docFiles = [];                             // 📄 وثائق وأدلة المبادرة الخيرية (حتى 12 صورة)
  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    for (const [k, v] of fd.entries()) {
      if (typeof v === 'string') b[k] = v;
      else if ((k === 'photo' || k === 'img' || k === 'image') && v && v.size && !file) file = v;
      else if ((k === 'docs' || k === 'doc' || k === 'evidence' || k === 'proof' || k === 'charity_docs') && v && v.size && docFiles.length < 12) docFiles.push(v);
    }
  } else b = await req.json().catch(() => ({}));
  const phone = officialId(normPhone(b.phone));
  if (!phone) throw bad('رقم غير صالح');
  await blockGuard(env, phone);
  const isBoss = isOfficial(phone);                // 👑 الحساب الرسمي/المدير العام: منشوره يصل للجميع (Global Broadcast)
  const policy = ['all', 'friends', 'none'].includes(String(b.comment_policy)) ? String(b.comment_policy) : 'all';
  const audience = isBoss ? 'public' : (String(b.audience || b.post_audience) === 'friends' ? 'friends' : 'public');   // 🌍 عام | 👥 للأصدقاء فقط
  let body = String(b.body || b.text || '').trim().slice(0, 2000);
  let photo = file ? await uploadToTg(env, file, 'post.jpg') : null;
  let video = cleanVideoUrl(b.video_url || b.video || b.url);     // 🎬 رابط فيديو مُشارَك (فيسبوك/ريلز · يوتيوب · MP4)
  let sharedFromId = null, sharedFromName = null;
  const sfid = Math.floor(num(b.shared_from_id, 0));
  if (sfid) {
    const src = await safeFirst(env, 'SELECT * FROM user_posts WHERE id=? AND is_deleted=0', sfid);
    if (src) {
      sharedFromId = src.id;
      sharedFromName = src.author_name || (await userDisplayName(env, src.phone, maskPhone(src.phone)));
      if (!body) body = src.body || '';
      if (!photo) photo = src.photo_fid || null;
      if (!video) video = src.video_url || null;                  // 🔁 نقل الفيديو عند مشاركة منشور
    }
  }
  // 🚨 بلاغ اختفاء / شخص مفقود — حالة طوارئ عامة (بلا أي تبرع أو مال)
  const isMissing = (num(b.is_missing) || b.is_missing === '1' || b.is_missing === 'true' || b.kind === 'missing' || b.post_kind === 'missing') ? 1 : 0;
  if (isMissing && !f.postMissing) throw bad('ميزة بلاغ المفقودين غير مفعّلة بعد — يلزم تطبيق الترحيل', 503);
  const missName = String(b.missing_name || b.miss_name || '').trim().slice(0, 120);
  const missAge = String(b.missing_age || b.miss_age || '').trim().slice(0, 40);
  const missDesc = String(b.missing_desc || b.miss_desc || '').trim().slice(0, 1000);
  const missSince = String(b.missing_since || b.miss_since || '').trim().slice(0, 120);
  const missPlace = String(b.missing_place || b.miss_place || '').trim().slice(0, 200);
  const missPhone = normPhone(b.missing_phone || b.family_phone) || null;
  const missLat = (b.missing_lat != null && b.missing_lat !== '' && !Number.isNaN(Number(b.missing_lat))) ? Number(b.missing_lat) : null;
  const missLng = (b.missing_lng != null && b.missing_lng !== '' && !Number.isNaN(Number(b.missing_lng))) ? Number(b.missing_lng) : null;
  if (isMissing && (!missName || !missPhone)) throw bad('أدخل اسم المفقود ورقم هاتف أهله للتواصل');
  if (!isMissing && !body && !photo && !video) throw bad('اكتب نصّاً أو أضف صورة أو رابط فيديو');
  const prof = await userProfileRow(env, phone);
  // 🤝 نشر كمبادرة خيرية/حالة تبرع + 👁️/🔒 إظهار أو إخفاء حصيلة التبرعات عن الزوار
  const isCharity = (!isMissing && f.postCharity && (num(b.is_charity) || b.charity === '1' || b.charity === 'true' || b.charity_kind === 'charity')) ? 1 : 0;
  // 🤝 نوع الحالة الإنسانية (🔥 حريق منزل | 🏥 مرض شديد | 🏚️ بدون منزل/مأوى)
  const charityKind = (isCharity && f.postCharityKind && ['home_fire', 'severe_illness', 'homeless'].includes(String(b.charity_kind))) ? String(b.charity_kind) : null;
  const charShow = (b.charity_show_total === '0' || num(b.charity_show_total) === 0 || b.charity_show_total === false) ? 0 : 1;
  // 💰 المبلغ الإجمالي المطلوب بالدج + 📄 رفع صور الوثائق والأدلة الرسمية + ⏳ حالة المراجعة
  const charityTotal = isCharity && f.postCharityTotal ? Math.max(0, Math.floor(num(b.charity_total || b.charity_total_dzd || b.total_dzd))) : 0;
  const docs = [];
  if (isCharity && f.postCharityDocs) { for (const df of docFiles) { const id = await uploadToTg(env, df, 'charity-doc.jpg'); if (id) docs.push(id); } }
  // 🚫 بلا وثائق ⇒ يبقى المنشور «⏳ قيد المراجعة» حتى موافقة المدير العام أو أحد المراقبين
  const charityStatus = !isCharity ? 'approved' : (docs.length ? 'approved' : 'pending');
  const t = now();
  // 🧩 بناء الإدراج ديناميكياً حسب توفّر الأعمدة (audience / video_url / is_charity …) — تدرّج آمن بلا تكرار فروع
  const cols = ['phone', 'author_name', 'author_avatar', 'body', 'photo_fid', 'comment_policy'];
  const vals = [phone, (prof && prof.display_name) || null, (prof && prof.avatar_fid) || null, body, photo, policy];
  if (f.postAudience) { cols.push('audience'); vals.push(audience); }
  if (f.postVideo) { cols.push('video_url'); vals.push(video); }
  if (f.postCharity) { cols.push('is_charity'); vals.push(isCharity); }
  if (f.postCharShow) { cols.push('charity_show_total'); vals.push(charShow); }
  if (f.postCharityTotal) { cols.push('charity_total_dzd'); vals.push(charityTotal); }
  if (f.postCharityDocs) { cols.push('charity_docs'); vals.push(docs.length ? JSON.stringify(docs) : null); }
  if (f.postCharityStatus) { cols.push('charity_status'); vals.push(charityStatus); }
  if (f.postCharityKind && !isMissing) { cols.push('charity_kind'); vals.push(charityKind); }
  // 🚨 حقول بلاغ الشخص المفقود (تُدرج فقط عند وجود بلاغ مفقود)
  if (f.postMissing) {
    cols.push('is_missing'); vals.push(isMissing);
    if (isMissing) {
      cols.push('missing_name'); vals.push(missName || null);
      cols.push('missing_age'); vals.push(missAge || null);
      cols.push('missing_desc'); vals.push(missDesc || null);
      cols.push('missing_since'); vals.push(missSince || null);
      cols.push('missing_place'); vals.push(missPlace || null);
      cols.push('missing_lat'); vals.push(missLat);
      cols.push('missing_lng'); vals.push(missLng);
    }
  }
  if (f.postMissingPhone) { cols.push('missing_phone'); vals.push(isMissing ? missPhone : null); }
  cols.push('shared_from_id', 'shared_from_name', 'is_deleted', 'created_at');
  vals.push(sharedFromId, sharedFromName, 0, t);
  const r = await env.DB.prepare(`INSERT INTO user_posts(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`).bind(...vals).run();
  const newId = r.meta.last_row_id;
  // 🔔 إشعار عام فوري لجميع الأعضاء عند نشر مبادرة خيرية موثّقة بالوثائق (مع تنبيه التحقّق من الحساب قبل إرسال الرصيد)
  if (isCharity && charityStatus === 'approved') {
    try { await notifyAllUsers(env, 'charity', '🔔 مبادرة خيرية موثّقة جديدة في ثنية الحد',
      'أُرفقت الوثائق والأدلة الرسمية — اضغط للمساهمة ومعاينة الدليل قبل إرسال الرصيد.', '#wall', String(newId)); } catch { }
  }
  // ⏳ طلب تبرع بلا وثائق ⇒ يبقى قيد المراجعة ويُشعَر المدير العام ومراقبو Theniet Go فوراً
  if (isCharity && charityStatus === 'pending') {
    try { await notifyStaff(env, 'charity_review', '⏳ مبادرة خيرية بانتظار المراجعة', 'طلب تبرع بلا وثائق — راجعه واعتمده أو ارفضه من لوحة الإدارة.', '#admin', String(newId)); } catch { }
  }
  // 🚨 بلاغ شخص مفقود ⇒ إشعار طوارئ عام فوري لكل مستخدمي التطبيق + تنبيه الإدارة/المراقبين
  if (isMissing) {
    try {
      await notifyAllUsers(env, 'missing', '🚨 نداء عاجل: شخص مفقود في ثنية الحد',
        `${missName}${missAge ? ' (' + missAge + ')' : ''}${missPlace ? ' — آخر مكان: ' + missPlace : ''}. إن رأيته اتصل فوراً بأهله: ${missPhone}.`, '#wall', String(newId));
    } catch { }
    try { await notifyStaff(env, 'missing', '🚨 بلاغ اختفاء جديد في ثنية الحد', `${missName}${missAge ? ' (' + missAge + ')' : ''} — ${missPlace || 'مكان غير محدّد'} — 📞 هاتف الأهل: ${missPhone}`, '#admin', String(newId)); } catch { }
  }
  // 👑🖋️ النشر العام (Global Broadcast Post): منشور المدير العام/الحساب الرسمي يصل ويظهر تلقائياً لجميع المستخدمين
  if (isBoss) {
    try { await notifyAllUsers(env, 'broadcast', '📣 إعلان رسمي من Theniet Go', (body || 'منشور رسمي جديد').slice(0, 120), '#wall', String(newId)); } catch { }
  }
  return json({ ok: true, id: newId, is_charity: isCharity, is_missing: isMissing, charity_status: charityStatus, charity_docs: docs.length }, 201);
}

// ❤️👍😂😢 تفاعل على منشور (قلب · إعجاب · ضحكة · بكاء) — ضغط ثانٍ على نفس التفاعل يلغيه
async function postReact(req, env) {
  const f = await flags(env);
  if (!f.postReact) throw bad('تفاعلات المنشورات غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const postId = Math.floor(num(b.post_id, 0));
  const phone = officialId(normPhone(b.phone));
  const kind = ['love', 'like', 'haha', 'sad'].includes(String(b.kind)) ? String(b.kind) : null;
  if (!postId || !phone || !kind) throw bad('معطيات غير صالحة');
  const ex = await safeFirst(env, 'SELECT kind FROM post_reactions WHERE post_id=? AND phone=?', postId, phone);
  if (ex && ex.kind === kind) await env.DB.prepare('DELETE FROM post_reactions WHERE post_id=? AND phone=?').bind(postId, phone).run();
  else if (ex) await env.DB.prepare('UPDATE post_reactions SET kind=?, created_at=? WHERE post_id=? AND phone=?').bind(kind, now(), postId, phone).run();
  else await env.DB.prepare('INSERT INTO post_reactions(post_id,phone,kind,created_at) VALUES(?,?,?,?)').bind(postId, phone, kind, now()).run();
  const rs = await safeAll(env, 'SELECT kind, COUNT(*) AS n FROM post_reactions WHERE post_id=? GROUP BY kind', postId);
  const counts = { love: 0, like: 0, haha: 0, sad: 0 };
  for (const r of rs) if (r.kind in counts) counts[r.kind] = r.n || 0;
  const my = await safeFirst(env, 'SELECT kind FROM post_reactions WHERE post_id=? AND phone=?', postId, phone);
  const p = await safeFirst(env, 'SELECT phone FROM user_posts WHERE id=?', postId);
  if (p && p.phone !== phone) { const nm = await userDisplayName(env, phone, maskPhone(phone)); try { await pushCustomer(env, p.phone, 'post_react', '❤️ تفاعل جديد على منشورك', `${nm || 'مستخدم'} تفاعل مع منشورك`, '#wall', String(postId)); } catch { } }
  return json({ ok: true, reactions: counts, my_reaction: my ? my.kind : null });
}

// 💬 تعليق على منشور (مع فرض سياسة صاحب المنشور: 🌍 الجميع · 👥 الأصدقاء · 🔒 ممنوع)
async function postCommentCreate(req, env) {
  if (!(await limit(env, 'pcm:' + ipOf(req), 60, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.postComments) throw bad('التعليقات غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const postId = Math.floor(num(b.post_id, 0));
  const phone = officialId(normPhone(b.phone));
  const body = String(b.body || b.text || '').trim().slice(0, 600);
  // 📍 بلاغ رؤية المفقود على الخريطة (دبوس + وقت)
  const sightLat = (b.sighting_lat != null && b.sighting_lat !== '' && !Number.isNaN(Number(b.sighting_lat))) ? Number(b.sighting_lat) : null;
  const sightLng = (b.sighting_lng != null && b.sighting_lng !== '' && !Number.isNaN(Number(b.sighting_lng))) ? Number(b.sighting_lng) : null;
  const sightTime = String(b.sighting_time || '').trim().slice(0, 80) || null;
  const isSighting = (sightLat != null && sightLng != null);
  if (!postId || !phone) throw bad('معطيات غير صالحة');
  if (!body && !isSighting) throw bad('اكتب تعليقك');
  await blockGuard(env, phone);
  const post = await safeFirst(env, 'SELECT * FROM user_posts WHERE id=? AND is_deleted=0', postId);
  if (!post) throw bad('المنشور غير موجود', 404);
  if (!(await canComment(env, post, phone))) throw bad('التعليق غير مسموح على هذا المنشور', 403);
  const prof = await userProfileRow(env, phone);
  const nm = (prof && prof.display_name) || null, av = (prof && prof.avatar_fid) || null;
  const txt = body || (isSighting ? '📍 رأيته هنا!' : '');
  let r;
  if (isSighting && f.postSighting) {
    r = await env.DB.prepare('INSERT INTO post_comments(post_id,phone,name,avatar_fid,body,sighting_lat,sighting_lng,sighting_time,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
      .bind(postId, phone, nm, av, txt, sightLat, sightLng, sightTime, now()).run();
  } else {
    r = await env.DB.prepare('INSERT INTO post_comments(post_id,phone,name,avatar_fid,body,created_at) VALUES(?,?,?,?,?,?)')
      .bind(postId, phone, nm, av, txt, now()).run();
  }
  if (post.phone !== phone) {
    const who = nm || maskPhone(phone);
    const title = isSighting ? '📍 أحدهم رأى المفقود!' : '💬 تعليق جديد على منشورك';
    const note = isSighting ? `${who} حدّد مكان رؤية ${post.missing_name || 'الشخص المفقود'}${sightTime ? ' الساعة ' + sightTime : ''}. اضغط للتواصل والاتصال به.` : `${who}: ${txt.slice(0, 80)}`;
    try { await pushCustomer(env, post.phone, 'post_comment', title, note, '#wall', String(postId)); } catch { }
    if (isSighting) { try { await pushCustomer(env, post.phone, 'sighting_contact', '📞 تواصل مع الشاهد', `${who} — هاتفه: ${phone}`, '#wall', String(postId)); } catch { } }
  }
  return json({ ok: true, id: r.meta.last_row_id, sighting: isSighting ? 1 : 0 }, 201);
}

// 📜 قائمة تعليقات منشور
async function postCommentsList(req, env, url) {
  const f = await flags(env);
  if (!f.postComments) return json({ ok: true, comments: [] });
  const postId = Math.floor(num(url.searchParams.get('post_id'), 0));
  if (!postId) throw bad('معرّف المنشور مطلوب');
  const me = officialId(normPhone(url.searchParams.get('me')));
  const post = await safeFirst(env, 'SELECT phone FROM user_posts WHERE id=?', postId);
  const ownerPhone = post ? post.phone : null;
  const isOwner = !!(me && ownerPhone && (me === ownerPhone || isOfficial(me)));   // 📞 صاحب البلاغ/الإدارة فقط يقدر يتصل بالشاهد
  const cols = f.postSighting
    ? 'id,phone,name,avatar_fid,body,sighting_lat,sighting_lng,sighting_time,created_at'
    : 'id,phone,name,avatar_fid,body,created_at';
  const rows = await safeAll(env, 'SELECT ' + cols + ' FROM post_comments WHERE post_id=? ORDER BY id ASC LIMIT 200', postId);
  return json({
    ok: true, is_owner: isOwner ? 1 : 0, comments: rows.map(c => ({
      id: c.id, name: c.name || maskPhone(c.phone), avatar_fid: c.avatar_fid, body: c.body, created_at: c.created_at,
      mine: me ? (c.phone === me ? 1 : 0) : 0,
      phone: isOwner ? c.phone : null,                        // 📞 كشف رقم الشاهد لصاحب البلاغ/الإدارة للاتصال المباشر فقط
      sighting_lat: (c.sighting_lat != null ? c.sighting_lat : null),
      sighting_lng: (c.sighting_lng != null ? c.sighting_lng : null),
      sighting_time: c.sighting_time || null
    }))
  });
}

// 🗑️ حذف منشور (لصاحبه فقط)
async function postDelete(req, env) {
  const b = await req.json().catch(() => ({}));
  const postId = Math.floor(num(b.post_id, 0));
  const phone = officialId(normPhone(b.phone));
  if (!postId || !phone) throw bad('معطيات غير صالحة');
  await env.DB.prepare('UPDATE user_posts SET is_deleted=1 WHERE id=? AND phone=?').bind(postId, phone).run();
  return json({ ok: true });
}

// 💬 إرسال رسالة من الزبون إلى البائع/صاحب الإعلان (أو ردّ البائع) — نص/صورة/تسجيل صوتي/موقع + الوضع المجهول
async function contactSend(req, env) {
  if (!(await limit(env, 'cmsg:' + ipOf(req), 90, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.contactMsgs) throw bad('محادثة البائع غير مفعّلة بعد — يلزم تطبيق الترحيل', 503);
  const ct = req.headers.get('content-type') || '';
  let b = {}, file = null;
  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    for (const [k, v] of fd.entries()) {
      if (typeof v === 'string') b[k] = v;
      else if ((k === 'media' || k === 'image' || k === 'img' || k === 'voice' || k === 'audio') && v && v.size) file = v;
    }
  } else b = await req.json().catch(() => ({}));
  const code = String(b.seller_code || b.code || '').trim().toUpperCase();
  const s = await sellerResolve(env, code);
  if (!s || !s.active || s.frozen) throw bad('هذا المحل/الإعلان غير متوفر حالياً', 404);
  const buyer = normPhone(b.buyer_phone);
  if (!buyer) throw bad('رقم الزبون غير صالح');
  await blockGuard(env, buyer);
  const sender = b.sender === 'seller' ? 'seller' : 'buyer';
  const anon = num(b.anon) ? 1 : 0;
  let kind = ['text', 'image', 'voice', 'location'].includes(String(b.kind)) ? String(b.kind) : 'text';
  let mediaFid = null;
  if (file) {
    if (kind === 'voice') { mediaFid = await uploadVoiceToTg(env, file, 'voice.ogg'); if (kind === 'voice' && !mediaFid) mediaFid = await uploadFileToTg(env, file, 'voice.ogg'); }
    else { mediaFid = await uploadToTg(env, file, 'chat.jpg'); if (kind === 'text') kind = 'image'; }
  }
  const body = String(b.body || b.text || '').trim().slice(0, 1000) || null;
  const lat = b.lat != null ? num(b.lat, null) : null;
  const lng = b.lng != null ? num(b.lng, null) : null;
  if (kind === 'location' && (lat == null || lng == null)) throw bad('حدّد موقعك على الخريطة');
  if (!body && !mediaFid && kind !== 'location') throw bad('اكتب رسالتك أو أضف مرفقاً');
  const prof = await userProfileRow(env, buyer);
  const t = now();
  const r = await env.DB.prepare('INSERT INTO contact_messages(seller_code,buyer_phone,sender,buyer_name,anon,kind,body,media_fid,lat,lng,is_read,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,0,?)')
    .bind(s.code, buyer, sender, (prof && prof.display_name) || null, anon, kind, body, mediaFid, lat, lng, t).run();
  if (sender === 'buyer') {
    const who = anon ? anonLabel(buyer) : ((prof && prof.display_name) || maskPhone(buyer));
    try { await notifySeller(env, s.code, 'contact_msg', '💬 رسالة جديدة من زبون', `${who}: ${body || (kind === 'voice' ? '🎙️ رسالة صوتية' : kind === 'location' ? '📍 موقع' : '📷 صورة')}`, String(buyer)); } catch { }
  } else {
    const nm = s.name || 'البائع';
    try { await pushCustomer(env, buyer, 'contact_reply', '💬 ردّ جديد من ' + nm, body || (kind === 'voice' ? '🎙️ رسالة صوتية' : kind === 'location' ? '📍 موقع' : '📷 صورة'), '#contact', s.code); } catch { }
  }
  return json({ ok: true, id: r.meta.last_row_id }, 201);
}

// 📜 خيط محادثة زبون↔بائع (يُعرض لطرفي المحادثة) + تعليم مقروء
async function contactThread(req, env, url) {
  if (!(await flags(env)).contactMsgs) return json({ ok: true, messages: [] });
  const code = String(url.searchParams.get('seller_code') || url.searchParams.get('code') || '').trim().toUpperCase();
  const buyer = normPhone(url.searchParams.get('buyer_phone'));
  if (!code || !buyer) throw bad('معطيات ناقصة');
  const side = url.searchParams.get('side') === 'seller' ? 'seller' : 'buyer';
  const rows = await safeAll(env, 'SELECT id,sender,kind,body,media_fid,lat,lng,is_read,created_at FROM contact_messages WHERE seller_code=? AND buyer_phone=? ORDER BY id ASC LIMIT 300', code, buyer);
  try { await env.DB.prepare('UPDATE contact_messages SET is_read=1 WHERE seller_code=? AND buyer_phone=? AND sender<>? AND is_read=0').bind(code, buyer, side).run(); } catch { }
  return json({ ok: true, messages: rows.map(m => ({ id: m.id, mine: m.sender === side ? 1 : 0, sender: m.sender, kind: m.kind, body: m.body, media_fid: m.media_fid, lat: m.lat, lng: m.lng, created_at: m.created_at })) });
}

// 📥 صندوق وارد صاحب المحل/الإعلان: كل محادثات الزبائن + عدّاد حيّ لغير المقروء
async function contactInbox(req, env, url) {
  if (!(await flags(env)).contactMsgs) return json({ ok: true, threads: [], unread: 0 });
  const code = String(url.searchParams.get('seller_code') || url.searchParams.get('code') || '').trim().toUpperCase();
  const s = await sellerResolve(env, code);
  if (!s) throw bad('كود البائع غير صالح', 404);
  // 🔒 قفل الاشتراك الذكي: تُموّه هوية الزبون وتفاصيل رسالته عند القفل (مع استمرار وصول الإشعار)
  const S = await getSettings(env);
  const sub = subLockFor(S, s.sub_expires_at);
  const rows = await safeAll(env, 'SELECT buyer_phone, MAX(id) AS last_id FROM contact_messages WHERE seller_code=? GROUP BY buyer_phone ORDER BY last_id DESC LIMIT 100', s.code);
  const threads = [];
  let unread = 0;
  for (const r of rows) {
    const last = await safeFirst(env, 'SELECT sender,kind,body,created_at,anon,buyer_name FROM contact_messages WHERE id=?', r.last_id);
    const un = await safeFirst(env, "SELECT COUNT(*) AS n FROM contact_messages WHERE seller_code=? AND buyer_phone=? AND sender='buyer' AND is_read=0", s.code, r.buyer_phone);
    const n = un ? (un.n || 0) : 0; unread += n;
    const anon = last ? num(last.anon) : 0;
    const label = anon ? anonLabel(r.buyer_phone) : ((last && last.buyer_name) || maskPhone(r.buyer_phone));
    threads.push({ buyer_key: r.buyer_phone, buyer_label: sub.locked ? '🔒 «زبون مقفل»' : label, buyer_masked: maskPhone(r.buyer_phone), anon,
      last_body: sub.locked ? SUB_LOCK_MSG : (last ? last.body : null), last_kind: sub.locked ? null : (last ? last.kind : null), last_at: last ? last.created_at : 0, last_sender: last ? last.sender : null, unread: n, locked: sub.locked });
  }
  return json({ ok: true, seller: sellerPublicView(s), threads, unread, sub });
}

// ⭐ المفضّلون (Favorites) — قائمة متبادلة: سائق/تاجر يفضّل زبائن جدّيين · زبون يفضّل سائقيه — مع مؤشر 🟢 أونلاين
const FAV_SERVICE_AR = { taxi: '🚕 تاكسي', delivery: '🛵 توصيل', both: '🛵🚕 توصيل وتاكسي' };
// تحديد هويّة صاحب قائمة المفضّلين (سائق بالـ PIN · تاجر بالكود · زبون برقم الهاتف)
async function favoriteOwner(req, env, b) {
  const role = String(b.role || b.as || '').trim();
  if (role === 'driver') {
    const d = await driverByPin(req, env, b.pin || b.driver_pin);
    return { kind: 'driver', ref: String(d.id), phone: d.phone || null, name: d.name || null, service: d.active_service || d.role || null };
  }
  if (role === 'store' || role === 'seller' || role === 'partner') {
    const s = await sellerAuth(env, b.code);
    return { kind: 'store', ref: s.code, phone: s.phone || null, name: s.name || null, service: null };
  }
  const p = normPhone(b.phone);
  if (!p) throw bad('رقم هاتف غير صالح');
  return { kind: 'customer', ref: p, phone: p, name: String(b.name || '').trim().slice(0, 60) || null, service: null };
}
// هل يفضّلني الطرف الآخر أيضاً؟ (قائمة متبادلة)
async function favMutual(env, owner, peerKind, peerRef) {
  try {
    const r = await env.DB.prepare('SELECT id FROM favorite_links WHERE owner_kind=? AND owner_ref=? AND peer_kind=? AND peer_ref=?')
      .bind(peerKind, String(peerRef), owner.kind, String(owner.ref)).first();
    return r ? 1 : 0;
  } catch { return 0; }
}
// ➕ إضافة زبون (للبيع/السائق) أو سائق (للزبون) إلى قائمة المفضّلين
async function favoritesAdd(req, env) {
  if (!(await limit(env, 'fav:' + ipOf(req), 60, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.favoriteLinks) throw bad('ميزة المفضّلين غير مفعّلة بعد — يلزم تطبيق الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const owner = await favoriteOwner(req, env, b);
  const peerKind = b.peer_kind === 'driver' ? 'driver' : 'customer';
  if (owner.kind === 'customer' && peerKind !== 'driver') throw bad('الزبون يضيف السائقين فقط إلى المفضّلين', 400);
  if (owner.kind !== 'customer' && peerKind !== 'customer') throw bad('اختر زبوناً لإضافته إلى المفضّلين', 400);
  const note = String(b.note || '').trim().slice(0, 160) || null;
  let peerRef = null, peerPhone = null, peerName = null, peerService = null;
  if (peerKind === 'driver') {
    const id = Number(b.peer_ref || b.driver_id);
    if (!id) throw bad('لا يوجد سائق محدّد', 400);
    const d = await env.DB.prepare('SELECT id,name,phone,role,active_service,is_active FROM drivers WHERE id=?').bind(id).first();
    if (!d || d.is_active !== 1) throw bad('السائق غير متاح', 404);
    peerRef = String(d.id); peerPhone = d.phone || null; peerName = d.name || null; peerService = d.active_service || d.role || null;
  } else {
    peerPhone = normPhone(b.peer_phone || b.peer_ref || b.phone_of_peer);
    if (!peerPhone) throw bad('رقم الزبون غير صالح', 400);
    peerRef = peerPhone;
    const c = await env.DB.prepare('SELECT name FROM customers WHERE phone=?').bind(peerPhone).first();
    peerName = String(b.peer_name || '').trim().slice(0, 60) || (c && c.name ? c.name : null) || maskPhone(peerPhone);
  }
  await env.DB.prepare(
    `INSERT INTO favorite_links(owner_kind,owner_ref,owner_phone,peer_kind,peer_ref,peer_phone,peer_name,peer_service,note,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(owner_kind,owner_ref,peer_kind,peer_ref)
     DO UPDATE SET peer_name=excluded.peer_name, peer_phone=excluded.peer_phone, peer_service=excluded.peer_service, note=excluded.note`
  ).bind(owner.kind, String(owner.ref), owner.phone, peerKind, String(peerRef), peerPhone, peerName, peerService, note, now()).run();
  return json({ ok: true, added: true, peer: { kind: peerKind, ref: String(peerRef), name: peerName, service: peerService }, role: owner.kind });
}
// 📋 عرض قائمة المفضّلين مع مؤشر 🟢 أونلاين (حسب نوع صاحب القائمة)
async function favoritesList(req, env) {
  if (!(await limit(env, 'favls:' + ipOf(req), 180, 120))) throw bad('محاولات كثيرة', 429);
  const f = await flags(env);
  if (!f.favoriteLinks) return json({ ok: true, items: [], count: 0, available: false });
  const b = await req.json().catch(() => ({}));
  const owner = await favoriteOwner(req, env, b);
  const rows = (await env.DB.prepare('SELECT * FROM favorite_links WHERE owner_kind=? AND owner_ref=? ORDER BY id DESC LIMIT 200')
    .bind(owner.kind, String(owner.ref)).all()).results || [];
  const t = now(), items = [];
  for (const r of rows) {
    const it = {
      id: r.id, kind: r.peer_kind, ref: r.peer_ref, phone: r.peer_phone, name: r.peer_name,
      service: r.peer_service, service_ar: r.peer_service ? (FAV_SERVICE_AR[r.peer_service] || r.peer_service) : null,
      note: r.note, online: 0, lat: null, lng: null, mutual: 0, created_at: r.created_at
    };
    if (r.peer_kind === 'driver') {
      const d = await env.DB.prepare('SELECT name,phone,role,active_service,is_active,is_online,online_until,last_lat,last_lng,last_loc_at FROM drivers WHERE id=?').bind(Number(r.peer_ref)).first();
      if (d) {
        it.name = d.name || it.name; it.phone = d.phone || it.phone;
        it.service = d.active_service || d.role || it.service;
        it.service_ar = it.service ? (FAV_SERVICE_AR[it.service] || it.service) : null;
        it.online = (isLive(d, t) && d.last_loc_at != null && d.last_loc_at >= (t - GPS_STALE)) ? 1 : 0;
        it.lat = d.last_lat || null; it.lng = d.last_lng || null;
      }
    } else {
      const c = await env.DB.prepare('SELECT name,updated_at,last_lat,last_lng FROM customers WHERE phone=?').bind(r.peer_phone).first();
      if (c) {
        it.name = c.name || it.name;
        it.online = (c.updated_at && (t - c.updated_at) <= 300) ? 1 : 0;
        it.lat = c.last_lat || null; it.lng = c.last_lng || null;
      }
    }
    it.mutual = await favMutual(env, owner, r.peer_kind, r.peer_ref);
    items.push(it);
  }
  return json({ ok: true, role: owner.kind, count: items.length, items, available: true });
}
// 🗑️ إزالة عنصر من قائمة المفضّلين (ملك صاحب القائمة فقط)
async function favoritesRemove(req, env) {
  if (!(await limit(env, 'favrm:' + ipOf(req), 60, 300))) throw bad('محاولات كثيرة', 429);
  const f = await flags(env);
  if (!f.favoriteLinks) throw bad('ميزة المفضّلين غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const owner = await favoriteOwner(req, env, b);
  const id = Number(b.id);
  if (!id) throw bad('لا يوجد عنصر محدّد', 400);
  await env.DB.prepare('DELETE FROM favorite_links WHERE id=? AND owner_kind=? AND owner_ref=?').bind(id, owner.kind, String(owner.ref)).run();
  return json({ ok: true, removed: true });
}

// 🖼️🎙️ خدمة وسائط المحادثة (صورة/تسجيل صوتي) من مخزن تيليغرام
async function contactMedia(req, env, url) {
  if (!(await limit(env, 'cmed:' + ipOf(req), 900, 300))) throw bad('محاولات كثيرة', 429);
  const fid = String(url.searchParams.get('fid') || '');
  if (!fid || fid.length > 400) throw bad('لا توجد وسائط', 404);
  const f = await tg(env, 'getFile', { file_id: fid });
  const r = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw bad('تعذّر جلب الوسائط', 502);
  const ct = /\.(ogg|oga|opus|mp3|m4a)$/i.test(f.file_path) ? 'audio/ogg'
    : (/\.png$/i.test(f.file_path) ? 'image/png' : (/\.(mp4|mov|webm)$/i.test(f.file_path) ? 'video/mp4' : 'image/jpeg'));
  return new Response(r.body, { headers: { 'content-type': ct, 'cache-control': 'public, max-age=86400', ...CORS } });
}

// 👑 إدارة المستخدمين (لوحة الإدارة): كل الحسابات المسجّلة بمعلوماتها الكاملة
async function adminUsers(env) {
  const f = await flags(env);
  const cols = ['phone', 'display_name', 'avatar_fid', 'bio', 'last_seen'];
  if (f.userOfficial) cols.push('is_official');
  if (f.userPass) cols.push('password_hash');
  if (f.userPlainPass) cols.push('plain_password');
  if (f.userMeta) cols.push('gender', 'birthdate', 'show_phone', 'show_birthdate');
  if (f.userGoBal) cols.push('go_balance');
  if (f.userBlocked) cols.push('is_blocked', 'blocked_reason');
  const rows = await safeAll(env, 'SELECT ' + [...new Set(cols)].join(',') + ' FROM user_profiles ORDER BY id DESC LIMIT 1000');
  const users = rows.map(u => ({
    phone: u.phone, masked: maskPhone(u.phone), name: u.display_name || null, avatar_fid: u.avatar_fid || null, bio: u.bio || null,
    official: u.is_official ? 1 : 0, has_pass: u.password_hash ? 1 : 0,
    plain_password: u.plain_password || null,
    pass_hint: u.password_hash ? '•••••• 🔒 مُشفَّرة' : null,
    gender: u.gender || null, birthdate: u.birthdate || null,
    show_phone: num(u.show_phone) ? 1 : 0, show_birthdate: num(u.show_birthdate) ? 1 : 0,
    go_balance: num(u.go_balance),
    blocked: num(u.is_blocked) ? 1 : 0, blocked_reason: u.blocked_reason || null,
    last_seen: u.last_seen || 0
  }));
  return json({ ok: true, users, enabled: { meta: !!f.userMeta, go: !!f.userGoBal, plainPass: !!f.userPlainPass, block: !!f.userBlocked } });
}

// ⛔👑 حظر/تفعيل حساب مستخدم من لوحة الإدارة (بقرار المدير العام)
async function adminUserBlock(req, env) {
  const f = await flags(env);
  if (!f.userBlocked) throw bad('حقل الحظر غير مفعّل بعد — يلزم تطبيق الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم غير صالح');
  if (isOfficial(phone) || isOfficial(b.phone)) throw bad('لا يمكن حظر الحساب الرسمي 👑', 403);
  const blocked = num(b.blocked) ? 1 : 0;
  const reason = blocked ? (String(b.reason || '').trim().slice(0, 200) || 'قرار إداري — إدارة Theniet Go') : null;
  const cur = await safeFirst(env, 'SELECT phone FROM user_profiles WHERE phone=?', phone);
  if (!cur) throw bad('لا يوجد حساب بهذا الرقم', 404);
  await env.DB.prepare('UPDATE user_profiles SET is_blocked=?, blocked_reason=?, updated_at=? WHERE phone=?').bind(blocked, reason, now(), phone).run();
  return json({ ok: true, phone, blocked });
}

// 👑 شحن/تعديل رصيد Go لأي مستخدم من لوحة الإدارة (set | add | sub)
async function adminUserBalance(req, env) {
  const f = await flags(env);
  if (!f.userGoBal) throw bad('حقل رصيد Go غير مفعّل بعد — يلزم تطبيق الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم غير صالح');
  const mode = ['set', 'add', 'sub'].includes(String(b.mode)) ? String(b.mode) : 'set';
  const amt = Math.floor(num(b.amount));
  if (amt < 0 || amt > 100000000) throw bad('المبلغ غير صالح');
  const row = await safeFirst(env, 'SELECT go_balance FROM user_profiles WHERE phone=?', phone);
  if (!row) throw bad('لا يوجد حساب بهذا الرقم', 404);
  let nb = num(row.go_balance);
  if (mode === 'set') nb = amt; else if (mode === 'add') nb += amt; else nb = Math.max(0, nb - amt);
  const t = now();
  await env.DB.prepare('UPDATE user_profiles SET go_balance=?, updated_at=? WHERE phone=?').bind(nb, t, phone).run();
  const title = mode === 'sub' ? '💳 تعديل رصيد Go' : '💰 شحن رصيد Go';
  const body = mode === 'sub' ? `تم خصم ${amt} دج من رصيدك — الرصيد الحالي: ${nb} دج` : `تمت إضافة ${amt} دج إلى رصيدك Go — الرصيد الحالي: ${nb} دج`;
  try { await pushCustomer(env, phone, 'go_topup', title, body, '#account', null); } catch { }
  return json({ ok: true, balance: nb });
}

// =====================================================================
//  🛡️ مراقبو Theniet Go + 🕐 النيابة المؤقتة (Temporary Acting Manager)
//   - المدير العام يُعيّن مراقبين (شارة رسمية 🛡️ مراقبو Theniet Go).
//   - يُمنح أحدهم صلاحية النيابة المؤقتة في غياب المدير (وصول محدود لإجراءات الرقابة).
//   - 👑🕐 الاسترجاع التلقائي: بمجرد دخول المدير العام (0771727334 / 0774748484) تُنهى النيابة فوراً.
// =====================================================================
async function isModerator(env, phone) {
  const p = normPhone(phone); if (!p) return false;
  if (isOfficial(p)) return false;
  const f = await flags(env);
  if (!f.userModerator) return false;
  const r = await safeFirst(env, 'SELECT is_moderator FROM user_profiles WHERE phone=?', p);
  return !!(r && num(r.is_moderator));
}
// 🛡️ تسجيل إجراء رقابي في السجلّ (بلا تعطيل إن لم يكن الجدول موجوداً)
async function logModerator(env, actorPhone, actorName, action, target, detail) {
  try {
    const f = await flags(env);
    if (!f.moderatorLogs) return;
    await env.DB.prepare('INSERT INTO moderator_logs(actor_phone,actor_name,action,target,detail,created_at) VALUES(?,?,?,?,?,?)')
      .bind(normPhone(actorPhone) || String(actorPhone || ''), actorName || null, String(action || '').slice(0, 40), target != null ? String(target).slice(0, 80) : null, detail != null ? String(detail).slice(0, 300) : null, now()).run();
  } catch { }
}
// 🔔 إشعار الإدارة: يصل للمدير العام (الحسابين الرسميين) + كل مراقبي Theniet Go النشطين
async function notifyStaff(env, kind, title, body, linkUrl, refId) {
  const targets = new Set([OWNER_ACCOUNT_PHONE, OFFICIAL_ACCOUNT_PHONE]);
  try {
    const f = await flags(env);
    if (f.userModerator) {
      const rows = await safeAll(env, 'SELECT phone FROM user_profiles WHERE is_moderator=1 LIMIT 200');
      for (const r of rows) { const p = normPhone(r.phone); if (p) targets.add(p); }
    }
  } catch { }
  let n = 0;
  for (const p of targets) { try { await pushCustomer(env, p, kind || 'staff', title || null, body || null, linkUrl || null, refId != null ? String(refId) : null); n++; } catch { } }
  return n;
}
// 🔑 توكن احتياطي حتمي للنائب (لا يحتاج تخزيناً): يُقارَن مباشرة مع Bearer
async function staffToken(env, phone) { return await sha256Hex('staff|' + String(phone || '') + '|' + String(env.ADMIN_PASSWORD || '')); }
// 🕐 النيابة النشطة لرقم (تُنتهي تلقائياً إن انتهى أجلها)
async function activeDelegate(env, phone) {
  const p = normPhone(phone); if (!p) return null;
  const f = await flags(env); if (!f.adminDelegates) return null;
  const row = await safeFirst(env, 'SELECT * FROM admin_delegates WHERE moderator_phone=? AND active=1 ORDER BY id DESC LIMIT 1', p);
  if (!row) return null;
  if (num(row.expires_at) && num(row.expires_at) <= now()) {
    try { await env.DB.prepare("UPDATE admin_delegates SET active=0, ended_at=?, ended_reason='expired' WHERE id=?").bind(now(), row.id).run(); } catch { }
    return null;
  }
  return row;
}
// 🕐 تفويض النيابة المؤقتة لمراقب (يُنهى أي نيابة سابقة نشطة أولاً — نيابة واحدة في كل وقت)
async function delegateGrant(env, moderatorPhone, byPhone, note, hours) {
  const p = normPhone(moderatorPhone); if (!p) throw bad('رقم المراقب غير صالح');
  const f = await flags(env);
  if (!f.adminDelegates) throw bad('نظام النيابة غير مفعّل بعد — يلزم تطبيق الترحيل', 503);
  if (!(await isModerator(env, p))) throw bad('هذا الحساب ليس من مراقبي Theniet Go 🛡️ — عيّنه مراقباً أولاً', 400);
  const t = now();
  await env.DB.prepare("UPDATE admin_delegates SET active=0, ended_at=?, ended_reason='replaced' WHERE active=1").bind(t).run();
  const exp = hours > 0 ? t + Math.floor(hours * 3600) : null;
  const nm = await userDisplayName(env, p, maskPhone(p));
  const r = await env.DB.prepare('INSERT INTO admin_delegates(moderator_phone,moderator_name,granted_by,granted_at,expires_at,active,note) VALUES(?,?,?,?,?,1,?)')
    .bind(p, nm || null, normPhone(byPhone) || null, t, exp, note != null ? String(note).slice(0, 200) : null).run();
  await logModerator(env, byPhone, null, 'grant_delegate', p, (nm || '') + (exp ? ' · حتى ' + new Date(exp * 1000).toLocaleString('ar-DZ') : ' · مفتوحة'));
  try { await pushCustomer(env, p, 'delegate', '🛡️🕐 تم تفويضك بالنيابة المؤقتة', 'فوّضك المدير العام بالنيابة المؤقتة عن إدارة Theniet Go في غيابه. تُنهى تلقائياً بمجرد دخوله.', '#admin', null); } catch { }
  return { id: r.meta.last_row_id, moderator_phone: p, moderator_name: nm, expires_at: exp };
}
// 👑🕐 الاسترجاع التلقائي: يُنهي كل النيابات الجارية ويعيد كامل الصلاحيات للمدير العام
async function delegateRevertAll(env, byPhone, reason) {
  try {
    const f = await flags(env);
    if (!f.adminDelegates) return 0;
    const rows = await safeAll(env, 'SELECT id,moderator_phone FROM admin_delegates WHERE active=1');
    if (!rows.length) return 0;
    const t = now();
    for (const r of rows) {
      try { await env.DB.prepare("UPDATE admin_delegates SET active=0, ended_at=?, ended_reason=? WHERE id=?").bind(t, String(reason || 'manual').slice(0, 40), r.id).run(); } catch { }
      try { await pushCustomer(env, r.moderator_phone, 'delegate_end', '🛡️ انتهت النيابة المؤقتة', 'عاد المدير العام وتولّى الإدارة الكاملة — انتهت نيابتك المؤقتة تلقائياً. شكراً لخدمتك 🛡️', '#admin', null); } catch { }
    }
    await logModerator(env, byPhone, null, 'revert_delegate', null, 'أنهى ' + rows.length + ' نيابة — السبب: ' + (reason || 'manual'));
    return rows.length;
  } catch { return 0; }
}
// 🛡️ لوحة المدير: قائمة مراقبي Theniet Go + النيابة النشطة
async function adminModeratorsList(env) {
  const f = await flags(env);
  const mods = f.userModerator
    ? await safeAll(env, 'SELECT phone,display_name,avatar_fid,last_seen,moderated_by,moderated_at FROM user_profiles WHERE is_moderator=1 ORDER BY id DESC LIMIT 300')
    : [];
  const delegates = f.adminDelegates ? await safeAll(env, 'SELECT * FROM admin_delegates ORDER BY id DESC LIMIT 100') : [];
  const active = delegates.find(d => num(d.active) && (!num(d.expires_at) || num(d.expires_at) > now())) || null;
  return json({ ok: true, enabled: !!f.userModerator, delegatesEnabled: !!f.adminDelegates, moderators: mods.map(m => ({ ...publicUser(m, now()), phone: m.phone, moderated_by: m.moderated_by || null, moderated_at: m.moderated_at || null })), delegates, active });
}
// 🛡️ لوحة المدير: تعيين/إلغاء مراقب Theniet Go
async function adminModeratorSet(req, env) {
  const f = await flags(env);
  if (!f.userModerator) throw bad('حقل المراقبين غير مفعّل بعد — يلزم تطبيق الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم غير صالح');
  if (isOfficial(phone)) throw bad('👑 الحسابان الرسميان للمنصة لا يحتاجان تعييناً', 400);
  const on = num(b.moderator) ? 1 : 0;
  const row = await safeFirst(env, 'SELECT phone,display_name FROM user_profiles WHERE phone=?', phone);
  if (!row) throw bad('لا يوجد حساب بهذا الرقم — يجب أن يكون مسجّلاً أولاً', 404);
  const t = now();
  const by = normPhone(b.by) || OWNER_ACCOUNT_PHONE;
  await env.DB.prepare('UPDATE user_profiles SET is_moderator=?, moderated_by=?, moderated_at=?, updated_at=? WHERE phone=?').bind(on, on ? by : null, on ? t : null, t, phone).run();
  if (!on) { try { await env.DB.prepare("UPDATE admin_delegates SET active=0, ended_at=?, ended_reason='revoked' WHERE moderator_phone=? AND active=1").bind(t, phone).run(); } catch { } }
  await logModerator(env, by, null, on ? 'add_moderator' : 'remove_moderator', phone, row.display_name || null);
  try { await pushCustomer(env, phone, 'moderator', on ? '🛡️ تم تعيينك مراقباً لـ Theniet Go' : '🛡️ انتهى تعيينك مراقباً', on ? 'أصبحت من 🛡️ مراقبو Theniet Go — بشارة رسمية في المنصة.' : 'تم إلغاء صفة المراقب عن حسابك.', '#account', null); } catch { }
  return json({ ok: true, phone, moderator: on });
}
// 🕐 لوحة المدير: منح/إلغاء النيابة المؤقتة
async function adminDelegateAction(req, env) {
  const f = await flags(env);
  if (!f.adminDelegates) throw bad('نظام النيابة غير مفعّل بعد — يلزم تطبيق الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const action = String(b.action || 'grant');
  if (action === 'revert') {
    const n = await delegateRevertAll(env, normPhone(b.by) || OWNER_ACCOUNT_PHONE, 'manual');
    return json({ ok: true, reverted: n });
  }
  const hours = Math.max(0, num(b.hours));
  const res = await delegateGrant(env, b.phone, normPhone(b.by) || OWNER_ACCOUNT_PHONE, b.note, hours);
  return json({ ok: true, delegate: res });
}
// 🔑 دخول المراقب النائب إلى لوحة الإدارة (رقم + كلمة سر الحساب + نيابة نشطة)
async function staffLogin(req, env) {
  if (!(await limit(env, 'staff:' + ipOf(req), 20, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.userPass) throw bad('الدخول غير متاح بعد', 503);
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  const pass = String(b.password || '');
  if (!phone || !pass) throw bad('أدخل رقمك وكلمة السر');
  const row = await safeFirst(env, 'SELECT phone,display_name,password_hash,is_blocked FROM user_profiles WHERE phone=?', phone);
  if (!row || !row.password_hash) throw bad('لا يوجد حساب بهذا الرقم', 404);
  if (f.userBlocked && num(row.is_blocked)) throw bad('⛔ حسابك محظور', 403);
  if (String(row.password_hash) !== await sha256Hex(pass)) throw bad('كلمة السر غير صحيحة', 401);
  const isMod = await isModerator(env, phone);
  const isAgent = await isRechargeAgent(env, phone);
  // 🛡️ مراقب بنيابة نشطة ⇒ كامل لوحة الإدارة
  if (isMod) {
    const d = await activeDelegate(env, phone);
    if (d) return json({ ok: true, token: await staffToken(env, phone), phone, name: row.display_name || null, delegate: 1, role: 'duty', expires_at: num(d.expires_at) || null });
  }
  // 💳 وكيل شحن ورصيد ⇒ وضع الشحن فقط، أو كامل اللوحة إن كان مناوب اليوم 🔄
  if (isAgent) {
    const duty = await isDutyToday(env, phone);
    return json({ ok: true, token: await agentToken(env, phone), phone, name: row.display_name || null, agent: 1, role: duty ? 'duty' : 'recharge' });
  }
  if (isMod) throw bad('لا توجد نيابة مؤقتة نشطة لحسابك الآن — يمنحها المدير العام عند غيابه', 403);
  throw bad('هذا الحساب ليس له صلاحية دخول لوحة الإدارة 🛡️💳', 403);
}
// 🛡️💳 التحقق من الدور الحالي لصاحب التوكن (لعرض الواجهة المناسبة: شحن فقط / كامل)
async function staffMe(req, env) {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!t) throw bad('غير مصرح', 401);
  try { if (env.ADMIN_PASSWORD && safeEq(t, await adminToken(env))) return json({ ok: true, role: 'admin', kind: 'admin', full: 1 }); } catch { }
  const f = await flags(env);
  const seats = [];
  if (f.adminDelegates) { const rows = await safeAll(env, 'SELECT moderator_phone,expires_at FROM admin_delegates WHERE active=1'); for (const r of rows) seats.push({ phone: r.moderator_phone, kind: 'delegate', exp: num(r.expires_at) || 0 }); }
  if (f.userRechargeAgent) { const rows = await safeAll(env, 'SELECT phone FROM user_profiles WHERE is_recharge_agent=1 LIMIT 200'); for (const r of rows) seats.push({ phone: r.phone, kind: 'agent', exp: 0 }); }
  for (const s of seats) {
    if (s.exp && s.exp <= now()) continue;
    const tk = s.kind === 'delegate' ? await staffToken(env, s.phone) : await agentToken(env, s.phone);
    if (safeEq(t, tk)) {
      const duty = await isDutyToday(env, s.phone);
      const role = s.kind === 'delegate' ? 'duty' : (duty ? 'duty' : 'recharge');
      const nm = await userDisplayName(env, s.phone, maskPhone(s.phone));
      return json({ ok: true, role, kind: s.kind, phone: s.phone, name: nm, full: role === 'duty' ? 1 : 0 });
    }
  }
  throw bad('غير مصرح', 403);
}
// 🛡️ تصريح موحّد للوحة: المدير العام (توكن الإدارة) أو نائب مراقب نشط (توكن النيابة)
async function requireStaff(req, env) {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!t) throw bad('غير مصرح', 401);
  try { if (env.ADMIN_PASSWORD && safeEq(t, await adminToken(env))) return { kind: 'admin', role: 'admin' }; } catch { }
  const f = await flags(env);
  if (f.adminDelegates) {
    const rows = await safeAll(env, 'SELECT moderator_phone,expires_at FROM admin_delegates WHERE active=1');
    for (const r of rows) {
      if (num(r.expires_at) && num(r.expires_at) <= now()) continue;
      if (safeEq(t, await staffToken(env, r.moderator_phone))) return { kind: 'delegate', phone: r.moderator_phone, role: 'duty' };
    }
  }
  // 🔄 وكيل الشحن المناوب على المنصة اليوم يحصل على كامل لوحة الإدارة
  if (f.userRechargeAgent) {
    const duty = await dutyAgentToday(env);
    if (duty && safeEq(t, await agentToken(env, duty))) return { kind: 'agent', phone: duty, role: 'duty' };
  }
  throw bad('غير مصرح', 403);
}
// =====================================================================
//  🛡️💳 وكيل الشحن والرصيد (Recharge Agent) + 🔄 مناوبة المنصة اليومية (Platform Shift Duty)
// =====================================================================
async function isRechargeAgent(env, phone) {
  const p = normPhone(phone); if (!p) return false;
  const f = await flags(env);
  if (!f.userRechargeAgent) return false;
  const r = await safeFirst(env, 'SELECT is_recharge_agent FROM user_profiles WHERE phone=?', p);
  return !!(r && num(r.is_recharge_agent));
}
// 🔑 توكن حتمي لوكيل الشحن (يُقارَن مباشرة مع Bearer بلا تخزين)
async function agentToken(env, phone) { return await sha256Hex('agent|' + String(phone || '') + '|' + String(env.ADMIN_PASSWORD || '')); }
// 🔄 هل هذا الرقم هو مناوب المنصة المعيَّن لليوم؟
async function isDutyToday(env, phone) {
  const p = normPhone(phone); if (!p) return false;
  const S = await getSettings(env);
  return !!S.platform_duty_phone && S.platform_duty_phone === p && String(S.platform_duty_date || '') === String(algiers(now()).date);
}
// 🔄 رقم مناوب المنصة اليوم ('' إن لم يُعيَّن أو انتهى يومه)
async function dutyAgentToday(env) {
  try { const S = await getSettings(env); return (S.platform_duty_phone && String(S.platform_duty_date || '') === String(algiers(now()).date)) ? S.platform_duty_phone : ''; } catch { return ''; }
}
// 🛡️💳 تصريح: المدير العام أو نائب مراقب أو أي وكيل شحن (لمسارات الشحن والرصيد فقط)
async function requireAgent(req, env) {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!t) throw bad('غير مصرح', 401);
  try { if (env.ADMIN_PASSWORD && safeEq(t, await adminToken(env))) return { kind: 'admin', role: 'admin' }; } catch { }
  const f = await flags(env);
  if (f.adminDelegates) {
    const rows = await safeAll(env, 'SELECT moderator_phone,expires_at FROM admin_delegates WHERE active=1');
    for (const r of rows) {
      if (num(r.expires_at) && num(r.expires_at) <= now()) continue;
      if (safeEq(t, await staffToken(env, r.moderator_phone))) return { kind: 'delegate', phone: r.moderator_phone, role: 'duty' };
    }
  }
  if (f.userRechargeAgent) {
    const rows = await safeAll(env, 'SELECT phone FROM user_profiles WHERE is_recharge_agent=1 LIMIT 200');
    for (const r of rows) {
      if (safeEq(t, await agentToken(env, r.phone))) return { kind: 'agent', phone: r.phone, role: (await isDutyToday(env, r.phone)) ? 'duty' : 'recharge' };
    }
  }
  throw bad('غير مصرح', 403);
}
// 🛡️ مراجعة المبادرات الخيرية: قائمة المنتظرة للمراجعة (بلا وثائق)
async function adminCharityQueue(env) {
  const f = await flags(env);
  if (!f.postCharityStatus) return json({ ok: true, enabled: false, posts: [] });
  const rows = await safeAll(env, "SELECT * FROM user_posts WHERE is_charity=1 AND is_deleted=0 AND charity_status='pending' ORDER BY id DESC LIMIT 200");
  const posts = [];
  for (const p of rows) posts.push(await postView(env, p, OFFICIAL_PHONE, now()));
  return json({ ok: true, enabled: true, posts });
}
// 🛡️ مراجعة مبادرة خيرية: ✅ اعتماد ونشر لكل المستخدمين | 🚫 رفض مع سبب
async function adminCharityReview(req, env, staff) {
  const f = await flags(env);
  if (!f.postCharityStatus) throw bad('نظام مراجعة المبادرات غير مفعّل بعد', 503);
  const b = await req.json().catch(() => ({}));
  const postId = Math.floor(num(b.post_id, 0));
  const action = String(b.action || '');
  if (!postId) throw bad('معرّف المنشور مطلوب');
  if (!['approve', 'reject'].includes(action)) throw bad('إجراء غير صالح');
  const post = await safeFirst(env, 'SELECT * FROM user_posts WHERE id=? AND is_deleted=0', postId);
  if (!post || !num(post.is_charity)) throw bad('المبادرة غير موجودة', 404);
  const t = now();
  const by = staff && staff.phone ? staff.phone : OFFICIAL_PHONE;
  const byName = staff && staff.phone ? (await userDisplayName(env, staff.phone, maskPhone(staff.phone))) : OFFICIAL_NAME;
  if (action === 'approve') {
    await env.DB.prepare("UPDATE user_posts SET charity_status='approved', charity_reject_reason=NULL, charity_reviewed_by=?, charity_reviewed_at=? WHERE id=?").bind(by, t, postId).run();
    try { await notifyAllUsers(env, 'charity', '🔔 مبادرة خيرية معتمدة في ثنية الحد', 'تمّ اعتماد مبادرة خيرية موثّقة — اضغط للمساهمة ومراجعة وثائقها قبل إرسال الرصيد.', '#wall', String(postId)); } catch { }
    await logModerator(env, by, byName, 'approve_charity', String(postId), null);
  } else {
    const reason = String(b.reason || '').trim().slice(0, 200) || 'لم تستوفِ الشروط';
    await env.DB.prepare("UPDATE user_posts SET charity_status='rejected', charity_reject_reason=?, charity_reviewed_by=?, charity_reviewed_at=? WHERE id=?").bind(reason, by, t, postId).run();
    try { await pushCustomer(env, post.phone, 'charity_reject', '🚫 لم تُعتمد مبادرتك الخيرية', 'السبب: ' + reason + ' — تواصل مع إدارة ومراقبي Theniet Go للتوضيح.', '#wall', String(postId)); } catch { }
    await logModerator(env, by, byName, 'reject_charity', String(postId), reason);
  }
  return json({ ok: true, post_id: postId, status: action === 'approve' ? 'approved' : 'rejected' });
}
// 🛡️ قائمة بلاغات المنشورات (تصل فوراً للمدير العام والمراقبين)
async function adminPostReports(env) {
  const f = await flags(env);
  if (!f.postReports) return json({ ok: true, enabled: false, reports: [] });
  const rows = await safeAll(env, 'SELECT * FROM post_reports ORDER BY id DESC LIMIT 300');
  return json({ ok: true, enabled: true, reports: rows });
}
// 🛡️ معالجة بلاغ منشور: ✅ تسوية أو 🗑 رفض
async function adminPostReportHandle(req, env, staff) {
  const f = await flags(env);
  if (!f.postReports) throw bad('نظام بلاغات المنشورات غير مفعّل بعد', 503);
  const b = await req.json().catch(() => ({}));
  const id = Math.floor(num(b.id, 0));
  const status = String(b.status || 'handled');
  if (!id) throw bad('معرّف البلاغ مطلوب');
  if (!['handled', 'dismissed'].includes(status)) throw bad('حالة غير صالحة');
  const by = staff && staff.phone ? staff.phone : OFFICIAL_PHONE;
  const byName = staff && staff.phone ? (await userDisplayName(env, staff.phone, maskPhone(staff.phone))) : OFFICIAL_NAME;
  await env.DB.prepare('UPDATE post_reports SET status=?, handled_by=?, handled_at=? WHERE id=?').bind(status, by, now(), id).run();
  await logModerator(env, by, byName, status === 'handled' ? 'resolve_report' : 'dismiss_report', String(id), null);
  return json({ ok: true, id, status });
}
// 🛡️ تبليغ عن منشور مخالف: يُسجَّل فوراً ويُرسل للمدير العام ومراقبي Theniet Go مع رابط المنشور
async function postReport(req, env) {
  if (!(await limit(env, 'prep:' + ipOf(req), 30, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.postReports) throw bad('نظام التبليغ غير مفعّل بعد — يلزم تطبيق الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const postId = Math.floor(num(b.post_id, 0));
  const reporter = officialId(normPhone(b.from_phone || b.phone));
  const reason = String(b.reason || '').trim().slice(0, 200);
  const details = String(b.details || '').trim().slice(0, 500);
  if (!postId) throw bad('معرّف المنشور مطلوب');
  if (!reporter) throw bad('رقم غير صالح');
  if (!reason && !details) throw bad('⛔ اكتب سبب التبليغ بوضوح (وثائق غير صحيحة، احتيال، انتحال…)');
  const post = await safeFirst(env, 'SELECT id,phone FROM user_posts WHERE id=? AND is_deleted=0', postId);
  if (!post) throw bad('المنشور غير موجود', 404);
  if (post.phone && officialId(post.phone) === reporter) throw bad('لا يمكنك التبليغ عن منشورك');
  const t = now();
  const repRow = await safeFirst(env, 'SELECT display_name FROM user_profiles WHERE phone=?', reporter);
  const repName = isOfficial(reporter) ? OFFICIAL_NAME : ((repRow && repRow.display_name) || maskPhone(reporter));
  await env.DB.prepare('INSERT INTO post_reports(post_id,post_phone,reporter_phone,reporter_name,reason,details,status,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .bind(postId, post.phone || null, reporter, repName, reason || null, details || null, 'open', t).run();
  // 🔔 إشعار فوري للمدير العام وكل مراقبي Theniet Go مع رابط المنشور
  try { await notifyStaff(env, 'post_report', '🛡️ بلاغ جديد على منشور', `${repName} أبلغ عن منشور — السبب: ${reason || details}`, '#wall', String(postId)); } catch { }
  return json({ ok: true, reported: true, post_id: postId }, 201);
}

const PAGES = {
  '/': '/index.html', '/track': '/track.html', '/admin': '/admin.html', '/order': '/order.html', '/driver': '/driver.html',
  '/ps': '/ps.html', '/vtc': '/vtc.html', '/estate': '/estate.html', '/go': '/go.html', '/partner': '/partner.html',
  '/clinics': '/clinics.html',
  '/market': '/market.html', '/shops': '/shops.html', '/news': '/news.html',
  '/games': '/games.html',
  '/social': '/social.html',
  '/invite': '/invite.html'
};

// =====================================================================
//  🎮 صالة الألعاب العامة — غرف عامة للمبارزة أونلاين + مطابقة + مزامنة حالة اللعب
//   الألعاب: 🎲 لودو (Ludo) · 🎱 8 بول بلياردو (8 Ball Pool) · 🃏 أونو (UNO) · 👑 جاكارو مجنونة (Crazy Jackaroo)
//   لاعبان لكل غرفة · تُزال الغرف الخاملة تلقائياً · لا تُكشف أرقام الغرباء أبداً
// =====================================================================
const GAME_KINDS = ['ludo', 'pool', 'uno', 'jackaroo'];
const GAME_ROOM_TTL = 20;    // ⏱ ثانية: يُعتبر اللاعب حاضراً في الغرفة إن نبض خلالها
const GAME_ROOM_MAX = 2;     // سعة الغرفة (مبارزة بين لاعبَين)
const GAME_BOT_PREFIX = 'bot:';   // 🤖 بادئة رقم الروبوت التلقائي (لا يُكشف أبداً كلاعب حقيقي)
const GAME_BOT_WAIT = 6;     // ⏱ ثانية يُمنحها اللاعبون الأونلاين للانضمام قبل دخول الروبوت
const GAME_BOT_NAME = '🤖 روبوت';
const gameParse = s => { if (!s) return null; try { return JSON.parse(s); } catch { return null; } };
async function gamesReady(env) { const f = await flags(env); return !!(f.gameRooms && f.gamePlayers); }

// 👤 عرض لاعب الغرفة للعموم: رقم الغرباء مموّه (الخصوصية) — رقمي يظهر لي فقط
function gamePubPlayer(r, me) {
  const isBot = String(r.phone || '').startsWith(GAME_BOT_PREFIX);
  if (isBot) return { me: false, bot: true, name: r.name || GAME_BOT_NAME, avatar_fid: null, seat: num(r.seat), fresh: true, phone: null };
  const mine = r.phone === me;
  return { me: mine, bot: false, name: r.name || 'لاعب', avatar_fid: r.avatar_fid || null, seat: num(r.seat), fresh: !!r.fresh, phone: mine ? r.phone : maskPhone(r.phone) };
}
// 🧑‍🤝‍🧑 لاعبو غرفة معيّنة (مع علم الحضور = هل نبض خلال GAME_ROOM_TTL)
async function gameRoomPlayers(env, roomId, t) {
  const rows = await safeAll(env, 'SELECT phone,name,avatar_fid,seat,last_seen FROM game_room_players WHERE room_id=? ORDER BY seat ASC, last_seen DESC', roomId);
  return rows.map(r => ({ phone: r.phone, name: r.name, avatar_fid: r.avatar_fid, seat: num(r.seat), fresh: (t - num(r.last_seen)) <= GAME_ROOM_TTL }));
}
// 🧹 تنظيف خفيف: إزالة حضور اللاعبين المهجورين والغرف الخاملة (يُنفَّذ أحياناً فقط)
async function gameCleanup(env, t) {
  try {
    await env.DB.prepare('DELETE FROM game_room_players WHERE last_seen < ?').bind(t - 120).run();
    await env.DB.prepare('DELETE FROM game_rooms WHERE updated_at < ?').bind(t - 3600).run();
    await env.DB.prepare('DELETE FROM game_spectators WHERE last_seen < ?').bind(t - 120).run();
  } catch { }
}
// 🌐 اختيار غرفة مناسبة: تُفضَّل غرفة عامة فيها لاعب حاضر (مطابقة فورية) ولها مقعد شاغل
//    (الغرف الخاصة 👥 لا تدخل في المطابقة العامة — تُلعب بالدعوة فقط)
async function gamePickRoom(env, game, t, excludeNo) {
  const rows = await safeAll(env,
    'SELECT r.id, r.room_no, (SELECT COUNT(*) FROM game_room_players p WHERE p.room_id=r.id AND p.last_seen>=?) AS n ' +
    'FROM game_rooms r WHERE r.game=? AND r.status<>\'private\' ORDER BY n DESC, r.updated_at DESC LIMIT 60', t - GAME_ROOM_TTL, game);
  for (const r of rows) {
    if (excludeNo && num(r.room_no) === num(excludeNo)) continue;   // 🔄 لا تعد إلى نفس الغرفة عند التبديل
    if (num(r.n) < GAME_ROOM_MAX) return { id: r.id, room_no: num(r.room_no) };
  }
  return null;
}
// 🆕 إنشاء غرفة جديدة برقم تصاعدي داخل نفس اللعبة (kind: public عامة | private خاصة بالدعوة)
async function gameNewRoom(env, game, t, kind) {
  const priv = kind === 'private';
  const mx = await safeFirst(env, 'SELECT COALESCE(MAX(room_no),0) AS m FROM game_rooms WHERE game=?', game);
  const no = num(mx && mx.m) + 1;
  const r = await env.DB.prepare("INSERT INTO game_rooms(game,room_no,state,turn,rev,status,created_at,updated_at) VALUES(?,?,NULL,0,0,?,?,?)").bind(game, no, priv ? 'private' : 'open', t, t).run();
  return { id: r.meta.last_row_id, room_no: no };
}
// 🤖 الروبوت الذكي التلقائي: يدخل غرفة عامة خالية (بلا خصم أونلاين) ليملأ المكان ويلعب فوراً
//    لا يدخل أبداً الغرف الخاصة 👥 · يُبقى حيّاً مادام اللاعب الحقيقي حاضرا ويُرافق نبض أحدهما
async function gameEnsureBot(env, row, t) {
  if (!row || row.status === 'private') return;
  const players = await safeAll(env, 'SELECT phone, seat FROM game_room_players WHERE room_id=?', row.id);
  const bots = players.filter(p => String(p.phone).startsWith(GAME_BOT_PREFIX));
  if (bots.length) {                                            // 🤖 إبقاء الروبوت حيّاً مادام اللاعب حاضراً
    await env.DB.prepare('UPDATE game_room_players SET last_seen=? WHERE room_id=? AND phone LIKE ?').bind(t, row.id, GAME_BOT_PREFIX + '%').run();
    return;
  }
  const humans = players.filter(p => !String(p.phone).startsWith(GAME_BOT_PREFIX));
  if (humans.length >= GAME_ROOM_MAX) return;                   // الغرفة ممتلئة بلاعبين حقيقيين
  if (num(row.created_at) && (t - num(row.created_at)) < GAME_BOT_WAIT) return;   // 🌐 أمهل اللاعبين الأونلاين وقتاً للانضمام
  const used = new Set(players.map(p => num(p.seat)));
  let seat = 0; while (used.has(seat) && seat < GAME_ROOM_MAX) seat++;
  if (seat >= GAME_ROOM_MAX) return;
  try {
    await env.DB.prepare('INSERT INTO game_room_players(room_id,phone,name,avatar_fid,seat,last_seen) VALUES(?,?,?,?,?,?)')
      .bind(row.id, GAME_BOT_PREFIX + String(row.game || 'x'), GAME_BOT_NAME, null, seat, t).run();
  } catch { }
}
// 🪑 إجلاس اللاعب في أول مقعد شاغل (0 ثم 1)
async function gameSeatIn(env, roomId, phone, name, avatar, t) {
  const used = new Set((await safeAll(env, 'SELECT seat FROM game_room_players WHERE room_id=?', roomId)).map(x => num(x.seat)));
  let seat = 0; while (used.has(seat) && seat < GAME_ROOM_MAX) seat++;
  await env.DB.prepare('INSERT INTO game_room_players(room_id,phone,name,avatar_fid,seat,last_seen) VALUES(?,?,?,?,?,?)').bind(roomId, phone, name, avatar, seat, t).run();
  return seat;
}
// 🚪 إخراج اللاعب من كل غرف لعبة معيّنة
async function gameLeaveAll(env, game, phone) {
  try { await env.DB.prepare('DELETE FROM game_room_players WHERE phone=? AND room_id IN (SELECT id FROM game_rooms WHERE game=?)').bind(phone, game).run(); } catch { }
}
// 🎮 منطق الدخول/التبديل الموحّد: يخرج من غرفته ثم يختار/ينشئ غرفة ويرجع حالتها ولاعبيها
async function gameEnter(req, env, b, excludeNo) {
  const game = String(b.game || '');
  const phone = normPhone(b.phone);
  if (!GAME_KINDS.includes(game)) throw bad('لعبة غير معروفة');
  if (!phone) throw bad('رقم غير صالح');
  await blockGuard(env, phone);
  const name = String(b.name || '').trim().slice(0, 40) || 'لاعب';
  const avatar = String(b.avatar_fid || '').slice(0, 200) || null;
  const t = now();
  await gameLeaveAll(env, game, phone);
  if (Math.random() < 0.2) await gameCleanup(env, t);      // 🧹 تنظيف دوري خفيف
  const isPrivate = !!num(b.private, 0);                   // 👥 غرفة خاصة (العب مع صديقك فقط)
  let room = null;
  const wantNo = num(b.room_no, 0);
  if (wantNo) room = await safeFirst(env, 'SELECT id, room_no FROM game_rooms WHERE game=? AND room_no=?', game, wantNo);
  if (!room && isPrivate) room = await gameNewRoom(env, game, t, 'private');   // 👥 غرفة خاصة جديدة (بلا مطابقة)
  if (!room) room = await gamePickRoom(env, game, t, excludeNo);
  if (!room) room = await gameNewRoom(env, game, t, isPrivate ? 'private' : 'public');
  const occ = await safeFirst(env, 'SELECT COUNT(*) AS n FROM game_room_players WHERE room_id=? AND last_seen>=?', room.id, t - GAME_ROOM_TTL);
  if (num(occ && occ.n) >= GAME_ROOM_MAX) room = await gameNewRoom(env, game, t, isPrivate ? 'private' : 'public');   // امتلأت بين الاختيار والدخول
  const seat = await gameSeatIn(env, room.id, phone, name, avatar, t);
  const row = await safeFirst(env, 'SELECT * FROM game_rooms WHERE id=?', room.id);
  const players = await gameRoomPlayers(env, room.id, t);
  return json({
    ok: true, game, room_id: room.id, room_no: room.room_no, seat,
    rev: num(row && row.rev), turn: num(row && row.turn),
    state: gameParse(row && row.state),
    players: players.map(p => gamePubPlayer(p, phone))
  });
}
// 🌐 دخول غرفة عامة (مطابقة أونلاين أو الغرفة المطلوبة)
async function gameJoin(req, env) {
  if (!(await limit(env, 'gmj:' + ipOf(req), 90, 60))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await gamesReady(env))) throw bad('صالة الألعاب غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const b = await req.json().catch(() => ({}));
  return await gameEnter(req, env, b, 0);
}
// 🔄 تبديل الغرفة: ينتقل فوراً إلى غرفة عامة أخرى مختلفة
async function gameSwitch(req, env) {
  if (!(await limit(env, 'gms:' + ipOf(req), 90, 60))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await gamesReady(env))) throw bad('صالة الألعاب غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const b = await req.json().catch(() => ({}));
  return await gameEnter(req, env, b, num(b.room_no, 0));
}
// 🚪 الخروج من الغرفة العامة
async function gameLeave(req, env) {
  if (!(await gamesReady(env))) return json({ ok: true });
  const b = await req.json().catch(() => ({}));
  const game = String(b.game || ''); const phone = normPhone(b.phone);
  if (!GAME_KINDS.includes(game) || !phone) return json({ ok: true });
  await gameLeaveAll(env, game, phone);
  return json({ ok: true });
}
// 👁️ مشاهدو غرفة معيّنة (Spectators) — يتفرّجون على اللعب دون أن يشغلوا مقعداً
async function gameRoomSpectators(env, roomId, t) {
  const rows = await safeAll(env, 'SELECT phone,name,avatar_fid,last_seen FROM game_spectators WHERE room_id=? AND last_seen>=? ORDER BY last_seen DESC LIMIT 30', roomId, t - GAME_ROOM_TTL);
  return rows.map(r => ({ name: r.name || 'مشاهد', avatar_fid: r.avatar_fid || null }));
}
// 📡 اقتراع غرفة عامة: يعيد اللاعبين الحاضرين + حالة اللعب (rev) — ويُحدّث نبضة حضوري
async function gameRoom(req, env, url) {
  const game = String(url.searchParams.get('game') || '');
  const phone = normPhone(url.searchParams.get('phone'));
  const roomNo = num(url.searchParams.get('room_no'));
  if (!GAME_KINDS.includes(game) || !roomNo) throw bad('معطيات ناقصة');
  if (!(await gamesReady(env))) return json({ ok: true, gone: true, players: [] });
  const row = await safeFirst(env, 'SELECT * FROM game_rooms WHERE game=? AND room_no=?', game, roomNo);
  if (!row) return json({ ok: true, gone: true, players: [] });
  const t = now();
  if (phone) { try { await env.DB.prepare('UPDATE game_room_players SET last_seen=? WHERE room_id=? AND phone=?').bind(t, row.id, phone).run(); } catch { } }
  if (phone) { try { await env.DB.prepare('UPDATE game_spectators SET last_seen=? WHERE room_id=? AND phone=?').bind(t, row.id, phone).run(); } catch { } }
  await gameEnsureBot(env, row, t);   // 🤖 دخول الروبوت التلقائي للغرفة العامة الخالية + إبقاؤه حيّاً
  const players = await gameRoomPlayers(env, row.id, t);
  const spectators = await gameRoomSpectators(env, row.id, t);
  return json({
    ok: true, gone: false, room_no: roomNo, rev: num(row.rev), turn: num(row.turn),
    state: gameParse(row.state),
    players: players.map(p => gamePubPlayer(p, phone)),
    spectators: spectators
  });
}
// 🎯 نشر حالة اللعب المشتركة (لاعب واحد فقط يحرّك؛ كلاهما يقرأ) — يُرفع rev ليُكتشف التحديث
async function gameState(req, env) {
  if (!(await limit(env, 'gmt:' + ipOf(req), 240, 60))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await gamesReady(env))) throw bad('صالة الألعاب غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const game = String(b.game || ''); const phone = normPhone(b.phone); const roomNo = num(b.room_no);
  if (!GAME_KINDS.includes(game) || !phone || !roomNo) throw bad('معطيات ناقصة');
  const row = await safeFirst(env, 'SELECT id FROM game_rooms WHERE game=? AND room_no=?', game, roomNo);
  if (!row) throw bad('الغرفة لم تعد موجودة', 404);
  const mem = await safeFirst(env, 'SELECT seat FROM game_room_players WHERE room_id=? AND phone=?', row.id, phone);
  if (!mem) throw bad('لست في هذه الغرفة', 403);
  const t = now();
  const st = b.state == null ? null : JSON.stringify(b.state).slice(0, 7000);
  await env.DB.prepare('UPDATE game_rooms SET state=?, turn=?, rev=rev+1, updated_at=? WHERE id=?').bind(st, num(b.turn), t, row.id).run();
  const nw = await safeFirst(env, 'SELECT rev FROM game_rooms WHERE id=?', row.id);
  return json({ ok: true, room_no: roomNo, rev: num(nw && nw.rev), turn: num(b.turn) });
}

// =====================================================================
//  💬 محادثة غرفة اللعب: رسائل سريعة + تفاعلات + مايك (WebRTC) عبر أحداث الغرفة
//   كل حدث يُخزَّن في game_events ويُقرأ بالاقتراع حسب «منذ آخر معرّف»
// =====================================================================
const GAME_EVENT_KINDS = ['chat', 'react', 'gift', 'mic', 'rtc'];
async function gameEventPost(req, env) {
  if (!(await limit(env, 'gme:' + ipOf(req), 400, 60))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await gamesReady(env))) throw bad('صالة الألعاب غير مفعّلة بعد', 503);
  const f = await flags(env);
  if (!f.gameEvents) throw bad('منظومة محادثة اللعب غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const b = await req.json().catch(() => ({}));
  const game = String(b.game || ''); const phone = normPhone(b.phone); const roomNo = num(b.room_no);
  const kind = String(b.kind || '');
  if (!GAME_KINDS.includes(game) || !phone || !roomNo || !GAME_EVENT_KINDS.includes(kind)) throw bad('معطيات ناقصة');
  await blockGuard(env, phone);
  const row = await safeFirst(env, 'SELECT id FROM game_rooms WHERE game=? AND room_no=?', game, roomNo);
  if (!row) throw bad('الغرفة لم تعد موجودة', 404);
  const mem = await safeFirst(env, 'SELECT seat FROM game_room_players WHERE room_id=? AND phone=?', row.id, phone);
  if (!mem) {
    // 👁️ المشاهد (Spectator) مسموح له بالمشاركة في الدردشة والتفاعلات والهدايا (chat/react/gift) دون اللعب
    const f2 = await flags(env);
    const sp = f2.gameSpectators ? await safeFirst(env, 'SELECT 1 AS x FROM game_spectators WHERE room_id=? AND phone=?', row.id, phone) : null;
    if (!sp) throw bad('لست في هذه الغرفة', 403);
    if (kind === 'mic' || kind === 'rtc') throw bad('المشاهد لا يشارك الصوت — يمكنه الدردشة وإرسال الهدايا فقط', 403);
  }
  const name = String(b.name || '').trim().slice(0, 40) || 'لاعب';
  let payload = b.payload != null ? String(b.payload) : (b.text != null ? String(b.text) : '');
  payload = payload.slice(0, kind === 'rtc' ? 6000 : 400);
  await env.DB.prepare('INSERT INTO game_events(room_id,game,from_phone,from_name,kind,payload,created_at) VALUES(?,?,?,?,?,?,?)')
    .bind(row.id, game, phone, name, kind, payload, now()).run();
  try { await env.DB.prepare('UPDATE game_room_players SET last_seen=? WHERE room_id=? AND phone=?').bind(now(), row.id, phone).run(); } catch { }
  try { await env.DB.prepare('UPDATE game_spectators SET last_seen=? WHERE room_id=? AND phone=?').bind(now(), row.id, phone).run(); } catch { }
  return json({ ok: true });
}
async function gameEventsGet(req, env, url) {
  const game = String(url.searchParams.get('game') || '');
  const phone = normPhone(url.searchParams.get('phone'));
  const roomNo = num(url.searchParams.get('room_no'));
  const since = num(url.searchParams.get('since'));
  if (!GAME_KINDS.includes(game) || !roomNo) throw bad('معطيات ناقصة');
  if (!(await gamesReady(env))) return json({ ok: true, events: [], cursor: since });
  const row = await safeFirst(env, 'SELECT id FROM game_rooms WHERE game=? AND room_no=?', game, roomNo);
  if (!row) return json({ ok: true, gone: true, events: [], cursor: since });
  const t = now();
  if (phone) { try { await env.DB.prepare('UPDATE game_room_players SET last_seen=? WHERE room_id=? AND phone=?').bind(t, row.id, phone).run(); } catch { } }
  if (phone) { try { await env.DB.prepare('UPDATE game_spectators SET last_seen=? WHERE room_id=? AND phone=?').bind(t, row.id, phone).run(); } catch { } }
  const rows = await safeAll(env, 'SELECT id,kind,from_phone,from_name,payload,created_at FROM game_events WHERE room_id=? AND id>? ORDER BY id ASC LIMIT 120', row.id, since);
  const events = rows.map(e => ({ id: num(e.id), kind: e.kind, mine: e.from_phone === phone, name: e.from_name || 'لاعب', payload: e.payload, created_at: num(e.created_at) }));
  const cursor = events.length ? events[events.length - 1].id : since;
  return json({ ok: true, gone: false, events, cursor });
}

// =====================================================================
//  ⭐🎮 ملف لاعب Theniet Games: النيفو (Level) + 🏆 الربح + ❌ الخسارة
//   + 👑 أفضل 3 داعمين بالهدايا (🥇🥈🥉) + 👁️ خصوصية الهدايا + 👁️ المشاهدة الحيّة
// =====================================================================
const GAME_XP_WIN = 30, GAME_XP_LOSS = 10, GAME_XP_PER_LEVEL = 100;
async function gameStatsReady(env) { const f = await flags(env); return !!f.gameStats; }
// ⭐ يضمن وجود صف إحصائيات الرقم ويعيده (يُنشأ عند أول ظهور)
async function gameStatEnsure(env, phone, name) {
  const p = normPhone(phone); if (!p) return null;
  let row = await safeFirst(env, 'SELECT * FROM game_player_stats WHERE phone=?', p);
  if (!row) {
    const t = now();
    try { await env.DB.prepare('INSERT INTO game_player_stats(phone,name,level,xp,wins,losses,show_gifts,updated_at) VALUES(?,?,1,0,0,0,1,?) ON CONFLICT(phone) DO NOTHING').bind(p, name || null, t).run(); } catch { }
    row = await safeFirst(env, 'SELECT * FROM game_player_stats WHERE phone=?', p);
  } else if (name && row.name !== name) {
    try { await env.DB.prepare('UPDATE game_player_stats SET name=? WHERE phone=?').bind(name, p).run(); } catch { }
  }
  return row;
}
// ⭐ نظام النيفو: كل انتصار +30 خبرة وكل خسارة +10 — كل 100 خبرة ترفع مستوى واحداً تلقائياً
async function gameStatAward(env, phone, name, win) {
  if (!(await gameStatsReady(env))) return null;
  const p = normPhone(phone); if (!p) return null;
  const row = await gameStatEnsure(env, p, name);
  if (!row) return null;
  const wins = num(row.wins) + (win ? 1 : 0);
  const losses = num(row.losses) + (win ? 0 : 1);
  const xp = num(row.xp) + (win ? GAME_XP_WIN : GAME_XP_LOSS);
  const level = 1 + Math.floor(xp / GAME_XP_PER_LEVEL);
  try { await env.DB.prepare('UPDATE game_player_stats SET wins=?,losses=?,xp=?,level=?,name=COALESCE(?,name),updated_at=? WHERE phone=?').bind(wins, losses, xp, level, name || null, now(), p).run(); } catch { }
  return { level, xp, wins, losses };
}
// 🥇🥈🥉 أفضل 3 داعمين بالهدايا لرقم معيّن (مجموع قيم الهدايا المُرسَلة إليه)
async function giftsTopFor(env, phone) {
  const p = normPhone(phone); if (!p) return [];
  const f = await flags(env); if (!f.giftsTable) return [];
  const rows = await safeAll(env, 'SELECT from_phone AS phone, MAX(from_name) AS name, SUM(price) AS spent, COUNT(*) AS cnt FROM gifts WHERE to_phone=? GROUP BY from_phone ORDER BY spent DESC, cnt DESC LIMIT 3', p);
  return rows.map((r, i) => ({ rank: i + 1, phone: maskPhone(r.phone), name: r.name || 'مستخدم', spent: num(r.spent), count: num(r.cnt) }));
}
// 🎁 آخر الهدايا المستقبَلة لرقم (مَن أهدى وماذا)
async function giftsReceivedFor(env, phone, limit) {
  const p = normPhone(phone); if (!p) return [];
  const f = await flags(env); if (!f.giftsTable) return [];
  const rows = await safeAll(env, 'SELECT from_name,gift_key,price,created_at FROM gifts WHERE to_phone=? ORDER BY id DESC LIMIT ?', p, num(limit, 30) || 30);
  return rows.map(r => ({ from_name: r.from_name || 'مستخدم', gift_key: r.gift_key, price: num(r.price), created_at: num(r.created_at) }));
}
// 👤 ملف اللاعب: النيفو + الإحصائيات + 👑 أفضل 3 داعمين + الهدايا (مع احترام خيار الخصوصية)
async function gameProfileGet(req, env, url) {
  const phone = normPhone(url.searchParams.get('phone'));
  const meRaw = String(url.searchParams.get('me') || '');
  const me = normPhone(meRaw) || (isOfficial(meRaw) ? OFFICIAL_PHONE : null);
  if (!phone) throw bad('رقم غير صالح');
  if (!(await gameStatsReady(env))) return json({ ok: true, enabled: false });
  const row = await gameStatEnsure(env, phone, null);
  const isMine = !!me && me === phone;
  const isOfficialViewer = isOfficial(meRaw) || isOfficial(me);
  const showGifts = row ? num(row.show_gifts, 1) === 1 : true;
  const reveal = isMine || showGifts || isOfficialViewer;    // 👑 المدير العام يرى السجل دائماً
  const gifters = reveal ? await giftsTopFor(env, phone) : [];
  const gifts = reveal ? await giftsReceivedFor(env, phone, 30) : [];
  return json({
    ok: true, enabled: true, is_mine: isMine, phone: (isMine || isOfficialViewer) ? phone : maskPhone(phone),
    name: (row && row.name) || null, level: num(row && row.level, 1) || 1, xp: num(row && row.xp),
    wins: num(row && row.wins), losses: num(row && row.losses),
    xp_per_level: GAME_XP_PER_LEVEL,
    show_gifts: showGifts, hidden: !reveal, gifters, gifts, catalog: GIFT_CATALOG
  });
}
// 🏆 تسجيل نتيجة مباراة (انتصار/خسارة) ⇒ ترقية النيفو تلقائياً
async function gameResultPost(req, env) {
  if (!(await limit(env, 'gmr:' + ipOf(req), 120, 60))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await gamesReady(env))) throw bad('صالة الألعاب غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم غير صالح');
  await blockGuard(env, phone);
  const st = await gameStatAward(env, phone, String(b.name || '').trim().slice(0, 40) || null, !!b.win);
  return json({ ok: true, enabled: await gameStatsReady(env), stats: st });
}
// 👁️🔒 تبديل خصوصية عرض هداياي وداعميّ للزوار (لصاحب الحساب فقط منطقياً)
async function gamePrivacySet(req, env) {
  if (!(await gamesReady(env))) throw bad('صالة الألعاب غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم غير صالح');
  await blockGuard(env, phone);
  await gameStatEnsure(env, phone, null);
  const show = num(b.show_gifts, 1) ? 1 : 0;
  try { await env.DB.prepare('UPDATE game_player_stats SET show_gifts=?, updated_at=? WHERE phone=?').bind(show, now(), phone).run(); } catch { }
  return json({ ok: true, show_gifts: show });
}
// 👁️ دخول المشاهدة الحيّة لغرفة صديق (Spectator): يرى اللعب ويرسل الهدايا دون أن يلعب
async function gameSpectate(req, env) {
  if (!(await limit(env, 'gmv:' + ipOf(req), 120, 60))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await gamesReady(env))) throw bad('صالة الألعاب غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const b = await req.json().catch(() => ({}));
  const game = String(b.game || ''); const phone = normPhone(b.phone); const roomNo = num(b.room_no);
  if (!GAME_KINDS.includes(game) || !phone || !roomNo) throw bad('معطيات ناقصة');
  await blockGuard(env, phone);
  const row = await safeFirst(env, 'SELECT * FROM game_rooms WHERE game=? AND room_no=?', game, roomNo);
  if (!row) throw bad('الغرفة لم تعد موجودة — ربما انتهت اللعبة', 404);
  const name = String(b.name || '').trim().slice(0, 40) || 'مشاهد';
  const t = now();
  const f = await flags(env);
  if (f.gameSpectators) {
    try { await env.DB.prepare('INSERT INTO game_spectators(room_id,phone,name,avatar_fid,last_seen) VALUES(?,?,?,?,?) ON CONFLICT(room_id,phone) DO UPDATE SET name=excluded.name, avatar_fid=excluded.avatar_fid, last_seen=excluded.last_seen').bind(row.id, phone, name, String(b.avatar_fid || '').slice(0, 200) || null, t).run(); } catch { }
  }
  await gameEnsureBot(env, row, t);
  const full = await safeFirst(env, 'SELECT * FROM game_rooms WHERE id=?', row.id);
  const players = await gameRoomPlayers(env, row.id, t);
  const spectators = await gameRoomSpectators(env, row.id, t);
  return json({
    ok: true, game, room_no: roomNo, room_id: row.id, spectating: true,
    rev: num(full && full.rev), turn: num(full && full.turn), state: gameParse(full && full.state),
    players: players.map(p => gamePubPlayer(p, phone)), spectators
  });
}

// =====================================================================
//  💎 محفظة المجوهرات (توقيع matene) + 🎁 صندوق الهدايا الـ7 + 👑 كبار الداعمين
//   رصيد ترحيبي 10,000 💎 لكل حساب · الهدايا تُخصم من المُهدي وتُسجَّل بدقّة
// =====================================================================
const JEWEL_WELCOME = 10000;
const GIFT_CATALOG = {
  rose: { price: 50, icon: '🌹', name: 'وردة فاخرة' },
  heart: { price: 100, icon: '❤️', name: 'قلب متوهج' },
  cedar: { price: 250, icon: '🌲', name: 'أرز المداد الثلجي' },
  coffee: { price: 500, icon: '☕', name: 'فنجان قهوة ثنية الحد' },
  car: { price: 2000, icon: '🏎️', name: 'سيارة رياضية ذهبية' },
  lion: { price: 5000, icon: '🦁', name: 'الأسد الملكي' },
  crown: { price: 10000, icon: '👑', name: 'تاج ثنية الحد الأسطوري' },
  kiss: { price: 300, icon: '💋', name: 'بوسة متوهجة' },
  cartoon: { price: 750, icon: '', name: 'سبونج بوب بعيون قلوب' },
  ring: { price: 1000, icon: '💍', name: 'خاتم ألماس متلألئ' },
  watch: { price: 1500, icon: '⌚', name: 'ساعة فاخرة ذهبية' },
  eagle: { price: 3000, icon: '🦅', name: 'نسر جبال الونشريس' },
  horse: { price: 4000, icon: '', name: 'الحصان العربي الأصيل' },
  tiger: { price: 4500, icon: '', name: 'النمر الذهبي' },
  // ⚠️ هدايا مرسومة بالكود Custom SVG (بدون إيموجي كيبورد) — بتوقيع matene hamza
  dzflag: { price: 500, icon: '', name: 'علم الجزائر الخفّاق' },
  cupid: { price: 1200, icon: '', name: 'طفل كيوبيد يطلق سهم الورد' },
  lovekiss: { price: 800, icon: '', name: 'قبلة الحب المتفجّرة بالقلوب' },
  catdance: { price: 600, icon: '', name: 'رقصة القطط' },
  salam: { price: 50, icon: '', name: 'السلام عليكم' },
  marhaba: { price: 50, icon: '', name: 'مرحباً' },
  royalcrown: { price: 3500, icon: '', name: 'التاج الملكي النازل' },
  treasure: { price: 4500, icon: '', name: 'صندوق الكنز الذهبي' }
};
async function jewelsReady(env) { const f = await flags(env); return !!(f.jewelWallets && f.jewelLedger); }
// 💎 يضمن وجود محفظة الرقم + منحه الرصيد الترحيبي 10,000 عند أول استعمال
async function jewelEnsure(env, phone) {
  const p = normPhone(phone); if (!p) return 0;
  let row = await safeFirst(env, 'SELECT jewels FROM jewel_wallets WHERE phone=?', p);
  if (row) return num(row.jewels);
  const t = now();
  // 💎 الرصيد الترحيبي القابل للتعديل من لوحة المدير العام (افتراضياً 10,000)
  let wg = JEWEL_WELCOME;
  try { const S = await getSettings(env); wg = Math.max(0, Math.floor(num(S.welcome_gems, JEWEL_WELCOME))); } catch { }
  try {
    await env.DB.prepare('INSERT INTO jewel_wallets(phone,jewels,updated_at) VALUES(?,?,?) ON CONFLICT(phone) DO NOTHING').bind(p, wg, t).run();
    const ex = await safeFirst(env, "SELECT 1 AS x FROM jewel_ledger WHERE phone=? AND kind='welcome'", p);
    if (!ex) await env.DB.prepare('INSERT INTO jewel_ledger(phone,amount,kind,note,created_at) VALUES(?,?,?,?,?)').bind(p, wg, 'welcome', '🎁 رصيد ترحيبي', t).run();
  } catch { }
  row = await safeFirst(env, 'SELECT jewels FROM jewel_wallets WHERE phone=?', p);
  return num(row && row.jewels);
}
// 💎🛡️ منع التحايل: المبلغ الذي يصل فعلاً للمُستلِم من قيمة الهدية = القيمة × النسبة (افتراضياً 60%)
async function giftRecvAmount(env, price) {
  let pct = 60;
  try { const S = await getSettings(env); pct = Math.min(100, Math.max(0, num(S.gift_recv_pct, 60))); } catch { }
  return Math.max(0, Math.floor(num(price) * pct / 100));
}
// 💎 تعديل رصيد المحفظة + تسجيل الحركة، وإرجاع الرصيد الجديد
async function jewelAdd(env, phone, amount, kind, note, ref) {
  const p = normPhone(phone); if (!p) return 0;
  const t = now();
  await env.DB.prepare('INSERT INTO jewel_wallets(phone,jewels,updated_at) VALUES(?,?,?) ON CONFLICT(phone) DO UPDATE SET jewels=jewels+excluded.jewels, updated_at=excluded.updated_at').bind(p, num(amount), t).run();
  await env.DB.prepare('INSERT INTO jewel_ledger(phone,amount,kind,note,ref,created_at) VALUES(?,?,?,?,?,?)').bind(p, num(amount), kind || 'admin', note || null, ref || null, t).run();
  const r = await safeFirst(env, 'SELECT jewels FROM jewel_wallets WHERE phone=?', p);
  return num(r && r.jewels);
}
async function jewelsBalance(req, env, url) {
  if (!(await jewelsReady(env))) return json({ ok: true, enabled: false, jewels: 0, catalog: GIFT_CATALOG });
  const rawPhone = url.searchParams.get('phone');
  const phone = normPhone(rawPhone) || (isOfficial(rawPhone) ? OFFICIAL_PHONE : null);
  if (!phone) throw bad('رقم غير صالح');
  if (isOfficial(phone)) return json({ ok: true, enabled: true, jewels: Number.MAX_SAFE_INTEGER, unlimited: true, catalog: GIFT_CATALOG });   // 👑 مجوهرات غير محدودة ♾️💎
  const bal = await jewelEnsure(env, phone);
  return json({ ok: true, enabled: true, jewels: bal, catalog: GIFT_CATALOG });
}
async function jewelsLedgerGet(req, env, url) {
  if (!(await jewelsReady(env))) return json({ ok: true, enabled: false, ledger: [] });
  const phone = normPhone(url.searchParams.get('phone'));
  if (!phone) throw bad('رقم غير صالح');
  await jewelEnsure(env, phone);
  const rows = await safeAll(env, 'SELECT id,amount,kind,note,created_at FROM jewel_ledger WHERE phone=? ORDER BY id DESC LIMIT 120', phone);
  return json({ ok: true, enabled: true, ledger: rows });
}
// 🎁 إرسال هدية (يُخصم ثمنها من المُهدي) — داخل المحادثة أو غرفة اللعب
async function giftSend(req, env) {
  if (!(await limit(env, 'gift:' + ipOf(req), 60, 60))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await jewelsReady(env))) throw bad('منظومة الهدايا غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const f = await flags(env);
  if (!f.giftsTable) throw bad('جدول الهدايا غير موجود بعد', 503);
  const b = await req.json().catch(() => ({}));
  const from = normPhone(b.from_phone);
  const key = String(b.gift_key || '');
  const g = GIFT_CATALOG[key];
  if (!from) throw bad('رقم غير صالح');
  if (!g) throw bad('هدية غير معروفة');
  await blockGuard(env, from);
  const isOfficialSender = isOfficial(from);                    // 👑 المدير العام الرسمي: مجوهرات غير محدودة ♾️💎
  const bal = isOfficialSender ? Number.MAX_SAFE_INTEGER : await jewelEnsure(env, from);
  if (!isOfficialSender && bal < g.price) throw bad('رصيدك من المجوهرات لا يكفي لهذه الهدية 💎 (تحتاج ' + g.price + ')', 402);
  const to = normPhone(b.to_phone) || null;
  const fromName = String(b.from_name || '').trim().slice(0, 40) || (isOfficialSender ? OFFICIAL_NAME : 'مستخدم');
  const toName = String(b.to_name || '').trim().slice(0, 40) || null;
  const newBal = isOfficialSender
    ? Number.MAX_SAFE_INTEGER                                   // ♾️ لا ينقص رصيد الحساب الرسمي أبداً
    : await jewelAdd(env, from, -g.price, 'gift_sent', '🎁 ' + g.name, key);
  const badges = isOfficialSender ? 'official_unlimited' : String(b.context || 'chat').slice(0, 20);
  await env.DB.prepare('INSERT INTO gifts(from_phone,from_name,to_phone,to_name,gift_key,price,context,game,room_no,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .bind(from, fromName, to, toName, key, g.price, badges, b.game ? String(b.game).slice(0, 20) : null, num(b.room_no) || null, now()).run();
  // 💎🛡️ وصول قيمة الهدية للمُستلِم بعد خصم نسبة منع التحايل (تُدار من لوحة المدير العام)
  let recvAmount = 0;
  if (to && to !== from) {
    recvAmount = await giftRecvAmount(env, g.price);
    if (recvAmount > 0) { try { await jewelEnsure(env, to); await jewelAdd(env, to, recvAmount, 'gift_recv', '🎁 ' + g.name + ' من ' + fromName, key); } catch { } }
    try { await pushCustomer(env, to, 'gift', '🎁 وصلك ' + g.name, `${fromName} أهداك ${g.name} (+${recvAmount} 💎)`, '#wallet', null); } catch { }
  }
  return json({ ok: true, jewels: newBal, unlimited: isOfficialSender, received: recvAmount, gift: { key, icon: g.icon, name: g.name, price: g.price } });
}
// 👑 لوحة كبار الداعمين VIP (الأكثر إهداءً بالمجوهرات)
async function giftsTop(req, env, url) {
  const f = await flags(env);
  if (!f.giftsTable) return json({ ok: true, enabled: false, top: [] });
  const rows = await safeAll(env,
    'SELECT from_phone AS phone, MAX(from_name) AS name, SUM(price) AS spent, COUNT(*) AS cnt FROM gifts WHERE from_phone IS NOT NULL GROUP BY from_phone ORDER BY spent DESC LIMIT 50');
  const top = rows.map((r, i) => ({ rank: i + 1, phone: maskPhone(r.phone), name: r.name || 'مستخدم', spent: num(r.spent), count: num(r.cnt) }));
  return json({ ok: true, enabled: true, top });
}
// 💎 لوحة المدير: أرصدة المجوهرات + الأكثر دعمًا
async function adminJewelsData(req, env, url) {
  if (!(await jewelsReady(env))) return json({ ok: true, enabled: false, wallets: [], top: [] });
  const q = normPhone(url.searchParams.get('q'));
  const wallets = q ? await safeAll(env, 'SELECT * FROM jewel_wallets WHERE phone=? LIMIT 20', q)
    : await safeAll(env, 'SELECT * FROM jewel_wallets ORDER BY jewels DESC LIMIT 200');
  const top = await safeAll(env, 'SELECT phone, jewels FROM jewel_wallets ORDER BY jewels DESC LIMIT 50');
  return json({ ok: true, enabled: true, wallets, top });
}
// 💎 المدير: شحن/خصم مجوهرات لأي حساب
async function adminJewelRecharge(req, env) {
  if (!(await jewelsReady(env))) throw bad('منظومة المجوهرات غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  const amount = Math.floor(num(b.amount));
  if (!phone) throw bad('رقم غير صالح');
  if (!amount) throw bad('حدّد المبلغ');
  await jewelEnsure(env, phone);
  const bal = await jewelAdd(env, phone, amount, 'admin', String(b.note || '').slice(0, 200) || 'شحن إداري', null);
  try { await botSend(env, 'admin', `💎 <b>شحن مجوهرات</b>\n👤 ${intl(phone)} · ${(amount > 0 ? '+' : '') + amount} 💎\n💰 الرصيد الآن: ${bal} 💎`); } catch { }
  return json({ ok: true, phone, jewels: bal });
}

// =====================================================================
//  💳🛡️ منظومة الشحن والرصيد: رواق الشحن · وكيل الشحن · 🔄 مناوبة المنصة
//   · الزبون يرسل طلب شحن (مجوهرات 💎 أو رصيد Go 💵) من مكان واحد
//   · إشعار فوري: المدير العام الرسمي + مسؤول الشحن المناوب + لوحة الإدارة
//   · 📍 مكان التوجّه للدفع · ✅ تفعيل وشحن الرصيد فوراً · 🟢 نقداً / 🔴 دين + بطاقة التعريف
// =====================================================================
// 💳 إشعار طلب شحن: المدير العام الرسمي + مسؤول الشحن المناوب + كل وكلاء/مراقبي اللوحة
async function notifyTopup(env, kind, title, body, refId) {
  const targets = new Set([OWNER_ACCOUNT_PHONE, OFFICIAL_ACCOUNT_PHONE]);
  try {
    const duty = await dutyAgentToday(env); if (duty) targets.add(duty);
    const f = await flags(env);
    if (f.userRechargeAgent) { const rows = await safeAll(env, 'SELECT phone FROM user_profiles WHERE is_recharge_agent=1 LIMIT 200'); for (const r of rows) { const p = normPhone(r.phone); if (p) targets.add(p); } }
    if (f.userModerator) { const rows = await safeAll(env, 'SELECT phone FROM user_profiles WHERE is_moderator=1 LIMIT 200'); for (const r of rows) { const p = normPhone(r.phone); if (p) targets.add(p); } }
  } catch { }
  let n = 0;
  for (const p of targets) { try { await pushCustomer(env, p, kind || 'topup', title || null, body || null, '#admin', refId != null ? String(refId) : null); n++; } catch { } }
  return n;
}
// 🛡️💳 اسم مسؤول الشحن الظاهر (للرسائل والتسجيل)
async function agentNameOf(env, staff) {
  if (staff && staff.phone) return (await userDisplayName(env, staff.phone, maskPhone(staff.phone))) || 'مسؤول الشحن';
  return 'الإدارة العامة';
}
// 💳 باقات الشحن العامة + الرصيد الترحيبي (يُقرآن من إعدادات لوحة المدير)
async function topupPackagesGet(req, env) {
  const S = await getSettings(env);
  return json({ ok: true, packages: topupPackages(S), welcome_gems: Math.max(0, Math.floor(num(S.welcome_gems, JEWEL_WELCOME))) });
}
// 💳 الزبون يرسل طلب شحن (مجوهرات 💎 أو رصيد Go 💵) ⇒ إشعار فوري للإدارة والمناوب
async function topupRequestCreate(req, env) {
  if (!(await limit(env, 'topup:' + ipOf(req), 12, 300))) throw bad('طلبات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.topupRequests) throw bad('منظومة الشحن غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم غير صالح');
  await blockGuard(env, phone);
  const kind = (String(b.kind || 'gems') === 'go') ? 'go' : 'gems';
  const S = await getSettings(env);
  let pkgNo = null, gems = 0, amountDzd = 0;
  if (kind === 'gems') {
    const pkgs = topupPackages(S);
    pkgNo = Math.floor(num(b.pkg_no, 0));
    const pk = pkgs.find(p => p.n === pkgNo);
    if (!pk) throw bad('اختر إحدى باقات المجوهرات المتاحة');
    gems = pk.gems; amountDzd = pk.dzd;
  } else {
    amountDzd = Math.floor(num(b.amount_dzd));
    if (amountDzd < 50) throw bad('أدخل مبلغاً صالحاً للشحن (50 دج على الأقل)');
    if (amountDzd > 1000000) throw bad('المبلغ كبير جداً');
  }
  const name = String(b.name || '').trim().slice(0, 40) || await userDisplayName(env, phone, 'زبون');
  const t = now();
  const r = await env.DB.prepare('INSERT INTO topup_requests(phone,name,kind,pkg_no,amount_dzd,gems,status,note,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .bind(phone, name, kind, pkgNo, amountDzd, gems, 'pending', String(b.note || '').slice(0, 200) || null, t).run();
  const id = r.meta.last_row_id;
  const label = kind === 'gems' ? ('💎 شحن مجوهرات — باقة ' + amountDzd + ' دج (' + gems + ' 💎)') : ('💵 شحن رصيد Go — ' + amountDzd + ' دج');
  const body = `👤 ${name}\n📞 ${intl(phone)}\n🧾 ${label}`;
  try { await notifyTopup(env, 'topup_new', '💳 طلب شحن جديد #' + id, body, id); } catch { }
  try { await botSend(env, 'admin', `💳 <b>طلب شحن جديد #${id}</b>\n👤 ${esc(name)} (${esc(phone)})\n🧾 ${esc(label)}`); } catch { }
  try { await pushCustomer(env, phone, 'topup_ack', '💳 استلمنا طلب شحنك', `طلبك (${label}) وصل للإدارة — سيتواصل معك مسؤول الشحن قريباً لتحديد مكان الدفع.`, '#account', String(id)); } catch { }
  return json({ ok: true, id, kind, amount_dzd: amountDzd, gems });
}
// 💳 لوحة الإدارة/وكيل الشحن: قائمة طلبات الشحن (مرشّح اختياري بالحالة)
async function adminTopupList(req, env, url) {
  const f = await flags(env);
  if (!f.topupRequests) return json({ ok: true, enabled: false, requests: [] });
  const status = String(url.searchParams.get('status') || '').trim();
  const rows = (status && ['pending', 'located', 'done', 'cancelled'].includes(status))
    ? await safeAll(env, 'SELECT * FROM topup_requests WHERE status=? ORDER BY id DESC LIMIT 200', status)
    : await safeAll(env, 'SELECT * FROM topup_requests ORDER BY id DESC LIMIT 200');
  return json({ ok: true, enabled: true, requests: rows });
}
// 📍 إرسال مكان التوجّه للدفع والشحن للزبون (رسالة تلقائية فورية)
async function adminTopupLocation(req, env, staff) {
  const f = await flags(env);
  if (!f.topupRequests) throw bad('منظومة الشحن غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const id = Math.floor(num(b.id, 0));
  if (!id) throw bad('معرّف الطلب مطلوب');
  const row = await safeFirst(env, 'SELECT * FROM topup_requests WHERE id=?', id);
  if (!row) throw bad('الطلب غير موجود', 404);
  const loc = String(b.location || '').trim().slice(0, 300);
  if (!loc) throw bad('اكتب مكان التوجّه للدفع');
  const S = await getSettings(env);
  const office = String(S.go_office_name || 'مكتب Theniet Go — ثنية الحد');
  const agName = await agentNameOf(env, staff);
  const text = `📍 مكان التوجّه للدفع والشحن\n${loc}\n\n🏢 ${office}\n🛡️💳 مسؤول الشحن: ${agName}`;
  await env.DB.prepare("UPDATE topup_requests SET status='located', location_text=?, agent_phone=?, agent_name=? WHERE id=?")
    .bind(loc, (staff && staff.phone) || null, agName, id).run();
  try { await pushCustomer(env, row.phone, 'topup_loc', '📍 مكان التوجّه لدفع طلب الشحن', text, '#account', String(id)); } catch { }
  return json({ ok: true, id, status: 'located' });
}
// ✅ تفعيل وشحن الرصيد/المجوهرات لحساب الزبون فوراً (مدفوع 🟢 نقداً / 🔴 دين)
async function adminTopupActivate(req, env, staff) {
  const f = await flags(env);
  if (!f.topupRequests) throw bad('منظومة الشحن غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const id = Math.floor(num(b.id, 0));
  if (!id) throw bad('معرّف الطلب مطلوب');
  const row = await safeFirst(env, 'SELECT * FROM topup_requests WHERE id=?', id);
  if (!row) throw bad('الطلب غير موجود', 404);
  if (row.status === 'done') return json({ ok: true, already: 1, id });
  const paidKind = (String(b.paid_kind || 'cash') === 'credit') ? 'credit' : 'cash';
  const agName = await agentNameOf(env, staff);
  const t = now();
  let result = {};
  if (row.kind === 'gems') {
    if (!(await jewelsReady(env))) throw bad('منظومة المجوهرات غير مفعّلة بعد', 503);
    await jewelEnsure(env, row.phone);
    const bal = await jewelAdd(env, row.phone, num(row.gems), 'recharge', '💳 شحن مجوهرات (' + num(row.amount_dzd) + ' دج)', String(id));
    result = { gems: num(row.gems), balance: bal };
  } else {
    if (!f.userGoBal) throw bad('حقل رصيد Go غير مفعّل بعد', 503);
    const u = await safeFirst(env, 'SELECT go_balance FROM user_profiles WHERE phone=?', row.phone);
    if (!u) throw bad('لا يوجد حساب بهذا الرقم', 404);
    const nb = num(u.go_balance) + num(row.amount_dzd);
    await env.DB.prepare('UPDATE user_profiles SET go_balance=?, updated_at=? WHERE phone=?').bind(nb, t, row.phone).run();
    result = { balance: nb };
  }
  await env.DB.prepare("UPDATE topup_requests SET status='done', agent_phone=?, agent_name=?, paid_kind=?, done_at=? WHERE id=?")
    .bind((staff && staff.phone) || null, agName, paidKind, t, id).run();
  const payLabel = paidKind === 'cash' ? '🟢 دراهم جايين (مدفوع نقداً)' : '🔴 دين (دراهم غايبين)';
  const doneMsg = row.kind === 'gems'
    ? `✅ تم تفعيل شحنك — أُضيف لك ${num(row.gems)} 💎 إلى محفظتك.`
    : `✅ تم تفعيل شحنك — أُضيف لك ${num(row.amount_dzd)} دج إلى رصيدك Go.`;
  try { await pushCustomer(env, row.phone, 'topup_done', '✅ تم شحن حسابك', doneMsg + `\n${payLabel}`, '#account', String(id)); } catch { }
  return json({ ok: true, id, kind: row.kind, paid_kind: paidKind, ...result });
}
// 🛡️💳 عدّاد وكيل الشحن الحيّ: كم شحن من رصيد ومجوهرات، وكم قبض نقداً (الكلي أو الخاص به)
async function agentStats(req, env, staff) {
  const f = await flags(env);
  if (!f.topupRequests) return json({ ok: true, enabled: false, count: 0, gems: 0, go: 0, cash: 0, credit: 0 });
  const scope = (staff && staff.kind === 'agent') ? staff.phone : null;
  const rows = scope
    ? await safeAll(env, "SELECT kind,paid_kind,amount_dzd,gems FROM topup_requests WHERE status='done' AND agent_phone=?", scope)
    : await safeAll(env, "SELECT kind,paid_kind,amount_dzd,gems FROM topup_requests WHERE status='done'");
  let gems = 0, go = 0, cash = 0, credit = 0, cnt = 0;
  for (const r of rows) {
    cnt++;
    const dzd = num(r.amount_dzd);
    if (r.kind === 'gems') gems += num(r.gems); else go += dzd;
    if (r.paid_kind === 'credit') credit += dzd; else cash += dzd;
  }
  return json({ ok: true, enabled: true, count: cnt, gems, go, cash, credit });
}
// 🛡️💳 لوحة المدير: قائمة وكلاء الشحن والرصيد + المناوب اليوم
async function adminRechargeAgents(env) {
  const f = await flags(env);
  const agents = f.userRechargeAgent
    ? await safeAll(env, 'SELECT phone,display_name,avatar_fid,last_seen,recharge_by,recharge_at FROM user_profiles WHERE is_recharge_agent=1 ORDER BY id DESC LIMIT 300')
    : [];
  const duty = await dutyAgentToday(env);
  const S = await getSettings(env);
  return json({
    ok: true, enabled: !!f.userRechargeAgent,
    agents: agents.map(a => ({ ...publicUser(a, now()), phone: a.phone, recharge_by: a.recharge_by || null, recharge_at: a.recharge_at || null })),
    duty: duty || null, duty_date: String(S.platform_duty_date || '')
  });
}
// 🛡️💳 لوحة المدير: تعيين/إلغاء وكيل شحن ورصيد (Recharge Agent)
async function adminRechargeAgentSet(req, env) {
  const f = await flags(env);
  if (!f.userRechargeAgent) throw bad('حقل وكلاء الشحن غير مفعّل بعد — يلزم تطبيق الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const phone = normPhone(b.phone);
  if (!phone) throw bad('رقم غير صالح');
  if (isOfficial(phone)) throw bad('👑 الحسابان الرسميان لا يحتاجان تعييناً', 400);
  const on = num(b.agent) ? 1 : 0;
  const row = await safeFirst(env, 'SELECT phone,display_name FROM user_profiles WHERE phone=?', phone);
  if (!row) throw bad('لا يوجد حساب بهذا الرقم — يجب أن يكون مسجّلاً أولاً', 404);
  const t = now();
  const by = normPhone(b.by) || OWNER_ACCOUNT_PHONE;
  await env.DB.prepare('UPDATE user_profiles SET is_recharge_agent=?, recharge_by=?, recharge_at=?, updated_at=? WHERE phone=?')
    .bind(on, on ? by : null, on ? t : null, t, phone).run();
  // 🛡️ إن أُلغي الوكيل وكان مناوب اليوم ⇒ يُرفع من المناوبة تلقائياً
  if (!on) { try { const S = await getSettings(env); if (S.platform_duty_phone === phone) await env.DB.prepare("INSERT INTO settings(key,value) VALUES('platform_duty_phone','') ON CONFLICT(key) DO UPDATE SET value=''").run(); } catch { } }
  await logModerator(env, by, null, on ? 'add_recharge_agent' : 'remove_recharge_agent', phone, row.display_name || null);
  try { await pushCustomer(env, phone, 'recharge_agent', on ? '🛡️💳 تم تعيينك مسؤول شحن ورصيد' : '🛡️💳 انتهى تعيينك مسؤول شحن', on ? 'أصبحت مسؤول الشحن والرصيد في Theniet Go — ادخل إلى لوحة الشحن من لوحة الإدارة.' : 'تم إلغاء صفة مسؤول الشحن عن حسابك.', '#admin', null); } catch { }
  return json({ ok: true, phone, agent: on });
}
// 🔄 لوحة المدير: تعيين مناوب اليوم على المنصة (أو إلغاؤه) — يحوّل واجهته للوحة الإدارة الكاملة
async function adminPlatformDuty(req, env) {
  const f = await flags(env);
  if (!f.userRechargeAgent) throw bad('نظام المناوبة غير مفعّل بعد — يلزم تطبيق الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const action = String(b.action || 'set');
  if (action === 'clear') {
    await env.DB.prepare("INSERT INTO settings(key,value) VALUES('platform_duty_phone','') ON CONFLICT(key) DO UPDATE SET value=''").run();
    await env.DB.prepare("INSERT INTO settings(key,value) VALUES('platform_duty_date','') ON CONFLICT(key) DO UPDATE SET value=''").run();
    return json({ ok: true, duty: null });
  }
  const phone = normPhone(b.phone);
  if (!phone) throw bad('اختر المسؤول المناوب');
  if (!(await isRechargeAgent(env, phone))) throw bad('هذا الحساب ليس من وكلاء الشحن 🛡️💳 — عيّنه وكيل شحن أولاً', 400);
  const date = String(b.date || algiers(now()).date);
  await env.DB.prepare("INSERT INTO settings(key,value) VALUES('platform_duty_phone',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(phone).run();
  await env.DB.prepare("INSERT INTO settings(key,value) VALUES('platform_duty_date',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(date).run();
  const nm = await userDisplayName(env, phone, maskPhone(phone));
  try { await pushCustomer(env, phone, 'duty', '🔄 أنت مناوب المنصة اليوم', 'تم تعيينك مناوباً على منصة Theniet Go اليوم — تحوّلت واجهتك تلقائياً للوحة الإدارة الكاملة مع احتفاظك بصلاحية الشحن والرصيد.', '#admin', null); } catch { }
  return json({ ok: true, duty: { phone, name: nm, date } });
}

// =====================================================================
//  🎙️ منظومة الغرف الصوتية المباشرة (Voice Rooms) — دردشة صوتية بمقاعد + شاشة يوتيوب + ألعاب التحدي
//   · إنشاء غرفة (غلاف + اسم + موضوع مثبّت + عامة/خاصة بكود PIN)
//   · 8 مقاعد دائرية + ✋ رفع اليد + 🛡️ مشرف مساعد + Soundboard + 💎 هدايا
//   · مسرح قابل للتبديل لصاحب الغرفة: 🎬 شاشة يوتيوب مشتركة / 🎮 ألعاب التحدي الجماعية
//   · دخول حرّ للمدير العام ومراقبي Theniet Go (حتى الغرف المقفلة) + 🛡️ تبليغ فوري
// =====================================================================
const VROOM_SEATS = 8;                 // 🪑 عدد المقاعد الدائرية في الغرفة
const VROOM_TTL = 90;                  // ⏱ يُعتبر الجالس حاضراً إن نبض خلال 90 ثانية
async function voiceReady(env) { const f = await flags(env); return !!(f.voiceRooms && f.voiceSeats && f.voiceMsgs); }
// 🛡️ هل يملك الرقم صلاحية دخول أي غرفة صوتية (المدير العام/الحساب الرسمي/مراقب Theniet Go)؟
async function voiceStaff(env, phone) {
  const p = normPhone(phone) || (isOfficial(phone) ? OFFICIAL_PHONE : null);
  if (!p) return false;
  if (isOfficial(p)) return true;
  return await isModerator(env, p);
}
// 🎬 استخراج معرّف فيديو اليوتيوب من رابط أو معرّف مباشر
function voiceYtId(v) {
  const s = String(v || '').trim();
  if (!s) return null;
  const m = s.match(/(?:youtu\.be\/|[?&]v=|embed\/|shorts\/)([A-Za-z0-9_-]{6,20})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{6,20}$/.test(s) ? s : null;
}
// 🧹 تنظيف المقاعد الخاملة + إغلاق الغرف المهجورة (بلا مقاعد منذ 30 دقيقة)
async function voiceCleanup(env) {
  const f = await flags(env); if (!f.voiceRooms) return;
  try { await env.DB.prepare('DELETE FROM voice_room_seats WHERE last_seen < ?').bind(now() - VROOM_TTL).run(); } catch { }
  try {
    await env.DB.prepare('UPDATE voice_rooms SET is_closed=1, updated_at=? WHERE is_closed=0 AND updated_at < ? AND id NOT IN (SELECT DISTINCT room_id FROM voice_room_seats)').bind(now(), now() - 1800).run();
  } catch { }
}
// 🎴 بطاقة الغرفة للعرض (مع المقاعد الحاضرة فقط)
function voiceRoomCard(r, seats) {
  const list = (seats || []).filter(s => num(s.last_seen) >= now() - VROOM_TTL);
  return {
    id: num(r.id), name: r.name, topic: r.topic || '', cover_fid: r.cover_fid || null,
    is_private: num(r.is_private) ? 1 : 0, has_pin: !!r.pin, owner_phone: r.owner_phone,
    owner_name: r.owner_name || null, stage: r.stage || 'none', youtube_id: r.youtube_id || null,
    game: r.game || null, is_locked: num(r.is_locked) ? 1 : 0, is_closed: num(r.is_closed) ? 1 : 0,
    online: list.length, updated_at: num(r.updated_at),
    seats: list.map(s => ({
      seat: num(s.seat), phone: s.phone, name: s.name || 'مستخدم', avatar_fid: s.avatar_fid || null,
      is_host: num(s.is_host) ? 1 : 0, is_coh: num(s.is_coh) ? 1 : 0, hand: num(s.hand) ? 1 : 0,
      mic_on: num(s.mic_on) ? 1 : 0, listener: num(s.seat) > VROOM_SEATS ? 1 : 0
    }))
  };
}
// 📋 قائمة الغرف المفتوحة (الإدارة ترى حتى المقفلة)
async function voiceRoomsList(req, env, url) {
  if (!(await voiceReady(env))) return json({ ok: true, enabled: false, rooms: [] });
  await voiceCleanup(env);
  const staff = await voiceStaff(env, url.searchParams.get('phone'));
  const rows = await safeAll(env, 'SELECT * FROM voice_rooms WHERE is_closed=0 ORDER BY is_locked ASC, updated_at DESC LIMIT 100');
  const rooms = [];
  for (const r of rows) {
    if (num(r.is_locked) && !staff) continue;
    const seats = await safeAll(env, 'SELECT * FROM voice_room_seats WHERE room_id=? ORDER BY seat', r.id);
    rooms.push(voiceRoomCard(r, seats));
  }
  return json({ ok: true, enabled: true, is_staff: staff ? 1 : 0, rooms });
}
// ➕ إنشاء غرفة صوتية جديدة (غلاف اختياري عبر multipart) + جلوس المالك في المقعد 1
async function voiceRoomCreate(req, env) {
  if (!(await voiceReady(env))) throw bad('منظومة الغرف الصوتية غير مفعّلة بعد — يلزم تطبيق الترحيل', 503);
  if (!(await limit(env, 'vrc:' + ipOf(req), 20, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const ct = req.headers.get('content-type') || '';
  let b = {}, cover = null;
  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    for (const [k, v] of fd.entries()) {
      if (typeof v === 'string') b[k] = v;
      else if ((k === 'cover' || k === 'photo' || k === 'image') && v && v.size && !cover) cover = v;
    }
  } else b = await req.json().catch(() => ({}));
  const owner = officialId(normPhone(b.phone));
  if (!owner) throw bad('رقم غير صالح');
  await blockGuard(env, owner);
  const name = String(b.name || '').trim().slice(0, 60) || '🎙️ غرفة صوتية';
  const topic = String(b.topic || '').trim().slice(0, 160) || null;
  const is_private = num(b.is_private) ? 1 : 0;
  let pin = null;
  if (is_private) { pin = String(b.pin || '').replace(/\D/g, '').slice(0, 6); if (pin.length < 4) throw bad('🔑 الكود السري يجب أن يكون 4 أرقام على الأقل'); }
  const ownerName = isOfficial(owner) ? OFFICIAL_NAME : ((await userDisplayName(env, owner, null)) || String(b.owner_name || '').slice(0, 40) || maskPhone(owner));
  const coverFid = cover ? await uploadToTg(env, cover, 'voice-cover.jpg') : null;
  const t = now();
  await env.DB.prepare('UPDATE voice_rooms SET is_closed=1, updated_at=? WHERE owner_phone=? AND is_closed=0').bind(t, owner).run();  // غرفة واحدة لكل مستخدم
  const r = await env.DB.prepare('INSERT INTO voice_rooms(name,topic,cover_fid,is_private,pin,owner_phone,owner_name,stage,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .bind(name, topic, coverFid, is_private, pin, owner, ownerName, 'none', t, t).run();
  const roomId = r.meta.last_row_id;
  const prof = await userProfileRow(env, owner);
  await env.DB.prepare('INSERT INTO voice_room_seats(room_id,seat,phone,name,avatar_fid,is_host,last_seen) VALUES(?,1,?,?,?,1,?)')
    .bind(roomId, owner, ownerName, (prof && prof.avatar_fid) || null, t).run();
  return json({ ok: true, room_id: roomId, is_private }, 201);
}
// 🚪 دخول غرفة (فحص الكود/E، جلوس في مقعد، المستمعون بمقاعد > 8)
async function voiceRoomJoin(req, env) {
  if (!(await voiceReady(env))) throw bad('منظومة الغرف الصوتية غير مفعّلة بعد — يلزم تطبيق الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const roomId = Math.floor(num(b.room_id, 0));
  const phone = officialId(normPhone(b.phone));
  if (!roomId) throw bad('معرّف الغرفة مطلوب');
  if (!phone) throw bad('رقم غير صالح');
  await blockGuard(env, phone);
  const room = await safeFirst(env, 'SELECT * FROM voice_rooms WHERE id=?', roomId);
  if (!room) throw bad('الغرفة غير موجودة', 404);
  if (num(room.is_closed)) throw bad('🔚 أُغلقت هذه الغرفة', 410);
  const staff = await voiceStaff(env, phone);
  if (num(room.is_locked) && !staff) throw bad('🔒 هذه الغرفة أُغلقت من الإدارة', 403);
  if (num(room.is_private) && !staff) {
    const pin = String(b.pin || '').replace(/\D/g, '');
    if (String(room.pin || '') !== pin) throw bad('🔑 كود الغرفة السري غير صحيح', 403);
  }
  const t = now();
  await env.DB.prepare('DELETE FROM voice_room_seats WHERE room_id=? AND phone=?').bind(roomId, phone).run();
  const all = await safeAll(env, 'SELECT seat,last_seen FROM voice_room_seats WHERE room_id=?', roomId);
  const taken = new Set(all.filter(s => num(s.last_seen) >= t - VROOM_TTL).map(s => num(s.seat)));
  const isHost = (phone === officialId(room.owner_phone)) ? 1 : 0;
  const want = Math.floor(num(b.seat, 0));
  let seat = 0;
  if (isHost && !taken.has(1)) seat = 1;
  else if (want >= 1 && want <= VROOM_SEATS && !taken.has(want)) seat = want;
  else { for (let i = 1; i <= VROOM_SEATS; i++) { if (!taken.has(i)) { seat = i; break; } } }
  if (!seat) { seat = VROOM_SEATS + 1; while (taken.has(seat)) seat++; }   // 🎧 مستمع (المقاعد ممتلئة)
  const prof = await userProfileRow(env, phone);
  const name = isOfficial(phone) ? OFFICIAL_NAME : ((prof && prof.display_name) || String(b.name || '').slice(0, 40) || maskPhone(phone));
  await env.DB.prepare('INSERT INTO voice_room_seats(room_id,seat,phone,name,avatar_fid,is_host,is_coh,hand,mic_on,last_seen) VALUES(?,?,?,?,?,?,0,0,0,?)')
    .bind(roomId, seat, phone, name, (prof && prof.avatar_fid) || null, isHost, t).run();
  await env.DB.prepare('UPDATE voice_rooms SET updated_at=? WHERE id=?').bind(t, roomId).run();
  try { await env.DB.prepare('INSERT INTO voice_room_messages(room_id,from_phone,from_name,kind,payload,created_at) VALUES(?,?,?,?,?,?)').bind(roomId, phone, name, 'sys', name + ' دخل الغرفة', t).run(); } catch { }
  return json({ ok: true, room_id: roomId, seat, is_host: isHost, is_staff: staff ? 1 : 0 });
}
// 🚪 مغادرة الغرفة (حذف المقعد + رسالة نظام)
async function voiceRoomLeave(req, env) {
  const b = await req.json().catch(() => ({}));
  const roomId = Math.floor(num(b.room_id, 0));
  const phone = officialId(normPhone(b.phone));
  if (!roomId || !phone) throw bad('معطيات ناقصة');
  await env.DB.prepare('DELETE FROM voice_room_seats WHERE room_id=? AND phone=?').bind(roomId, phone).run();
  const nm = isOfficial(phone) ? OFFICIAL_NAME : (await userDisplayName(env, phone, maskPhone(phone)));
  try { await env.DB.prepare('INSERT INTO voice_room_messages(room_id,from_phone,from_name,kind,payload,created_at) VALUES(?,?,?,?,?,?)').bind(roomId, phone, nm, 'sys', nm + ' غادر الغرفة', now()).run(); } catch { }
  return json({ ok: true });
}
// 📡 حالة الغرفة الحيّة (اقتراع) + نبضة حضور الجالس
async function voiceRoomState(req, env, url) {
  if (!(await voiceReady(env))) return json({ ok: true, enabled: false });
  const roomId = Math.floor(num(url.searchParams.get('room_id'), 0));
  const rawPhone = url.searchParams.get('phone');
  const phone = officialId(normPhone(rawPhone) || (isOfficial(rawPhone) ? OFFICIAL_PHONE : null));
  const room = await safeFirst(env, 'SELECT * FROM voice_rooms WHERE id=?', roomId);
  if (!room) return json({ ok: true, gone: true });
  const staff = await voiceStaff(env, rawPhone);
  if (num(room.is_closed) && !staff) return json({ ok: true, gone: true });
  if (phone) { try { await env.DB.prepare('UPDATE voice_room_seats SET last_seen=? WHERE room_id=? AND phone=?').bind(now(), roomId, phone).run(); } catch { } }
  const seats = await safeAll(env, 'SELECT * FROM voice_room_seats WHERE room_id=? ORDER BY seat', roomId);
  const mx = await safeFirst(env, 'SELECT MAX(id) AS m FROM voice_room_messages WHERE room_id=?', roomId);
  return json({
    ok: true, enabled: true, room: voiceRoomCard(room, seats), rev: num(mx && mx.m),
    me: phone || null,
    is_staff: staff ? 1 : 0, can_control: (phone && (phone === officialId(room.owner_phone) || staff)) ? 1 : 0
  });
}
// 🪑 إجراءات المقعد: 🎙️ مايك (النفس) · ✋ رفع اليد · ↔️ نقل مقعد · 🛡️ مشرف مساعد · 🚫 طرد (المضيف/الإدارة)
async function voiceSeatSet(req, env) {
  if (!(await voiceReady(env))) throw bad('غير مفعّل', 503);
  const b = await req.json().catch(() => ({}));
  const roomId = Math.floor(num(b.room_id, 0));
  const phone = officialId(normPhone(b.phone));
  if (!roomId || !phone) throw bad('معطيات ناقصة');
  const room = await safeFirst(env, 'SELECT * FROM voice_rooms WHERE id=?', roomId);
  if (!room) throw bad('الغرفة غير موجودة', 404);
  const staff = await voiceStaff(env, phone);
  const isOwner = phone === officialId(room.owner_phone);
  const host = isOwner || staff;                       // 🛡️ المضيف أو الإدارة/المراقبون
  const my = await safeFirst(env, 'SELECT * FROM voice_room_seats WHERE room_id=? AND phone=?', roomId, phone);
  const action = String(b.action || '');
  const targetSeat = Math.floor(num(b.seat, my ? num(my.seat) : 0));
  const t = now();
  const target = targetSeat ? await safeFirst(env, 'SELECT * FROM voice_room_seats WHERE room_id=? AND seat=?', roomId, targetSeat) : null;
  if (action === 'mic') {
    if (!my) throw bad('اجلس في الغرفة أولاً');
    await env.DB.prepare('UPDATE voice_room_seats SET mic_on=?, last_seen=? WHERE room_id=? AND phone=?').bind(num(b.mic_on) ? 1 : 0, t, roomId, phone).run();
  } else if (action === 'hand') {
    if (!my) throw bad('اجلس في الغرفة أولاً');
    await env.DB.prepare('UPDATE voice_room_seats SET hand=?, last_seen=? WHERE room_id=? AND phone=?').bind(num(b.hand) ? 1 : 0, t, roomId, phone).run();
  } else if (action === 'move') {
    if (!my) throw bad('اجلس في الغرفة أولاً');
    const want = Math.floor(num(b.seat, 0));
    if (want < 1 || want > VROOM_SEATS) throw bad('مقعد غير صالح');
    const occ = await safeFirst(env, 'SELECT phone FROM voice_room_seats WHERE room_id=? AND seat=?', roomId, want);
    if (occ && occ.phone !== phone) throw bad('المقعد محجوز');
    await env.DB.prepare('DELETE FROM voice_room_seats WHERE room_id=? AND phone=?').bind(roomId, phone).run();
    await env.DB.prepare('INSERT INTO voice_room_seats(room_id,seat,phone,name,avatar_fid,is_host,is_coh,hand,mic_on,last_seen) VALUES(?,?,?,?,?,0,0,?,?,?)')
      .bind(roomId, want, phone, my.name, my.avatar_fid, num(my.hand), num(my.mic_on), t).run();
  } else if (action === 'coh') {
    if (!host) throw bad('صلاحية غير كافية', 403);
    if (!target) throw bad('لا أحد في هذا المقعد');
    await env.DB.prepare('UPDATE voice_room_seats SET is_coh=? WHERE room_id=? AND seat=?').bind(num(b.is_coh) ? 1 : 0, roomId, targetSeat).run();
  } else if (action === 'kick') {
    if (!host) throw bad('صلاحية غير كافية', 403);
    if (!target) throw bad('لا أحد في هذا المقعد');
    if (num(target.is_host)) throw bad('لا يمكن طرد صاحب الغرفة');
    await env.DB.prepare('DELETE FROM voice_room_seats WHERE room_id=? AND seat=?').bind(roomId, targetSeat).run();
    try { await pushCustomer(env, target.phone, 'voice_kick', '🎙️ أُخرجت من الغرفة الصوتية', 'قام صاحب الغرفة أو الإدارة بإخراجك.', '#voice', String(roomId)); } catch { }
  } else throw bad('إجراء غير معروف');
  await env.DB.prepare('UPDATE voice_rooms SET updated_at=? WHERE id=?').bind(t, roomId).run();
  return json({ ok: true });
}
// 🎬 تبديل مسرح الغرفة (يوتيوب/ألعاب) + الموضوع المثبّت + إغلاق/قفل — لصاحب الغرفة أو الإدارة
async function voiceStageSet(req, env) {
  if (!(await voiceReady(env))) throw bad('غير مفعّل', 503);
  const b = await req.json().catch(() => ({}));
  const roomId = Math.floor(num(b.room_id, 0));
  const phone = officialId(normPhone(b.phone));
  const room = await safeFirst(env, 'SELECT * FROM voice_rooms WHERE id=?', roomId);
  if (!room) throw bad('الغرفة غير موجودة', 404);
  const staff = await voiceStaff(env, phone);
  if (!(phone === officialId(room.owner_phone) || staff)) throw bad('🔒 التبديل لصاحب الغرفة فقط', 403);
  const sets = [], vals = [];
  if ('stage' in b) { sets.push('stage=?'); vals.push(['none', 'youtube', 'games'].includes(String(b.stage)) ? String(b.stage) : 'none'); }
  if ('youtube_id' in b) { sets.push('youtube_id=?'); vals.push(voiceYtId(b.youtube_id)); }
  if ('game' in b) { sets.push('game=?'); vals.push(['ludo', 'pool', 'uno', 'jackaroo'].includes(String(b.game)) ? String(b.game) : null); }
  if ('topic' in b) { sets.push('topic=?'); vals.push(String(b.topic || '').trim().slice(0, 160) || null); }
  if ('is_locked' in b) { sets.push('is_locked=?'); vals.push(num(b.is_locked) ? 1 : 0); }
  if ('is_closed' in b) { sets.push('is_closed=?'); vals.push(num(b.is_closed) ? 1 : 0); }
  if (!sets.length) return json({ ok: true });
  sets.push('updated_at=?'); vals.push(now()); vals.push(roomId);
  await env.DB.prepare('UPDATE voice_rooms SET ' + sets.join(',') + ' WHERE id=?').bind(...vals).run();
  return json({ ok: true });
}
// 💬 إرسال رسالة غرفة (دردشة/تفاعل/صوت تفاعلي/هدية 💎/إشارة WebRTC موجّهة)
async function voiceMsgPost(req, env) {
  if (!(await voiceReady(env))) throw bad('غير مفعّل', 503);
  if (!(await limit(env, 'vrm:' + ipOf(req), 150, 60))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const roomId = Math.floor(num(b.room_id, 0));
  const phone = officialId(normPhone(b.phone));
  const kind = String(b.kind || 'chat');
  if (!roomId || !phone) throw bad('معطيات ناقصة');
  const room = await safeFirst(env, 'SELECT id,is_closed FROM voice_rooms WHERE id=?', roomId);
  if (!room || num(room.is_closed)) throw bad('الغرفة غير متاحة', 404);
  const prof = await userProfileRow(env, phone);
  const name = isOfficial(phone) ? OFFICIAL_NAME : ((prof && prof.display_name) || String(b.name || '').slice(0, 40) || maskPhone(phone));
  let payload = String(b.payload == null ? '' : b.payload).slice(0, 4000);
  if (kind === 'gift') {
    const g = GIFT_CATALOG[String(b.gift_key || '')];
    if (!g) throw bad('هدية غير معروفة');
    const isOff = isOfficial(phone);
    if (!isOff) {
      const bal = await jewelEnsure(env, phone);
      if (bal < g.price) throw bad('رصيدك من المجوهرات لا يكفي لهذه الهدية 💎 (تحتاج ' + g.price + ')', 402);
      await jewelAdd(env, phone, -g.price, 'gift_sent', '🎁 ' + g.name + ' (غرفة صوتية)', String(b.gift_key));
    }
    payload = JSON.stringify({ key: String(b.gift_key), name: g.name, icon: g.icon, price: g.price });
  } else if (kind === 'react' || kind === 'sound') {
    payload = payload.slice(0, 24);
  }
  const t = now();
  const r = await env.DB.prepare('INSERT INTO voice_room_messages(room_id,from_phone,from_name,kind,payload,created_at) VALUES(?,?,?,?,?,?)')
    .bind(roomId, phone, name, kind, payload, t).run();
  await env.DB.prepare('UPDATE voice_rooms SET updated_at=? WHERE id=?').bind(t, roomId).run();
  return json({ ok: true, id: r.meta.last_row_id });
}
// 📥 قراءة رسائل الغرفة الجديدة منذ آخر معرّف (إشارات WebRTC تُصفّى لصاحبها فقط)
async function voiceMsgGet(req, env, url) {
  if (!(await voiceReady(env))) return json({ ok: true, enabled: false, messages: [], cursor: 0 });
  const roomId = Math.floor(num(url.searchParams.get('room_id'), 0));
  const since = Math.floor(num(url.searchParams.get('since'), 0));
  const me = officialId(normPhone(url.searchParams.get('phone')) || '');
  if (!roomId) throw bad('معرّف الغرفة مطلوب');
  const rows = await safeAll(env, 'SELECT id,from_phone,from_name,kind,payload,created_at FROM voice_room_messages WHERE room_id=? AND id>? ORDER BY id ASC LIMIT 200', roomId, since);
  let cursor = since; const out = [];
  for (const m of rows) {
    cursor = Math.max(cursor, num(m.id));
    if (m.kind === 'rtc') {
      let p = {}; try { p = JSON.parse(m.payload || '{}'); } catch { }
      if (p && p.to && officialId(p.to) !== me) continue;   // إشارة موجّهة لرقم آخر
    }
    out.push({ id: num(m.id), mine: m.from_phone === me, phone: m.from_phone, name: m.from_name, kind: m.kind, payload: m.payload, created_at: num(m.created_at) });
  }
  return json({ ok: true, enabled: true, messages: out, cursor });
}
// 🛡️ تبليغ عاجل عن غرفة صوتية (يصل فوراً للمدير العام ومراقبي Theniet Go)
async function voiceRoomReport(req, env) {
  if (!(await limit(env, 'vrep:' + ipOf(req), 30, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.voiceReports) throw bad('نظام التبليغ غير مفعّل بعد — يلزم تطبيق الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const roomId = Math.floor(num(b.room_id, 0));
  const reporter = officialId(normPhone(b.from_phone || b.phone));
  const reason = String(b.reason || '').trim().slice(0, 200);
  const details = String(b.details || '').trim().slice(0, 500);
  if (!roomId) throw bad('معرّف الغرفة مطلوب');
  if (!reporter) throw bad('رقم غير صالح');
  if (!reason && !details) throw bad('⛔ اكتب سبب التبليغ بوضوح');
  const room = await safeFirst(env, 'SELECT id,name FROM voice_rooms WHERE id=?', roomId);
  if (!room) throw bad('الغرفة غير موجودة', 404);
  const repName = isOfficial(reporter) ? OFFICIAL_NAME : (await userDisplayName(env, reporter, maskPhone(reporter)));
  await env.DB.prepare('INSERT INTO voice_room_reports(room_id,room_name,reporter_phone,reporter_name,reason,details,status,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .bind(roomId, room.name || null, reporter, repName, reason || null, details || null, 'open', now()).run();
  try { await notifyStaff(env, 'voice_report', '🛡️ بلاغ عاجل على غرفة صوتية', `${repName} أبلغ عن غرفة «${room.name || roomId}» — السبب: ${reason || details}`, '#voice', String(roomId)); } catch { }
  return json({ ok: true, reported: true, room_id: roomId }, 201);
}

// =====================================================================
//  💌 بطاقات الدعوة الذكية التفاعلية (Interactive Smart Invitations) — Theniet Go
//   خطوبة/عرس · نجاح BAC/BEM · عيد ميلاد · حجة/عمرة · ختان/مناسبة عائلية
//   + اختيار القاعة (ثنية الحد) / المنزل (GPS) / موقع مخصّص على الخريطة
//   + 📵 خيار «ممنوع التصوير» + 🎟️ «سأحضر بإذن الله» (RSVP) + Open Graph + توقيع matene hamza
// =====================================================================
const INVITE_KINDS = {
  wedding:  'خطوبة / عرس',
  bac:      'النجاح في البكالوريا (BAC)',
  bem:      'النجاح في البيام (BEM)',
  birthday: 'عيد ميلاد',
  hajj:     'حجة / عمرة',
  family:   'ختان / مناسبة عائلية'
};
// 🏛️ قاعات حفلات ثنية الحد المثبّتة (روابط Google Maps الرسمية بنقرة واحدة)
const INVITE_HALLS = {
  aziz:     { name: 'قاعة حفلات عزيز',    url: 'https://maps.app.goo.gl/99ezbykPZFoBQJqQ7' },
  chami:    { name: 'قاعة حفلات شامي',    url: 'https://maps.app.goo.gl/hKTeB9vFVAw2Cc2G6?g_st=ac' },
  misyabis: { name: 'قاعة حفلات مسيابيس', url: 'https://maps.app.goo.gl/uBo7B7rqoZrgMStH9?g_st=ac' },
  fasih:    { name: 'قاعة حفلات فصيح',    url: 'https://maps.app.goo.gl/aKRoUPHPFNnP8hve6' }
};
const INVITE_CODE_RE = /^INV-[0-9A-F]{8}$/;
const inviteCode = () => 'INV-' + randHex(4).toUpperCase();
const inviteKindLabel = k => INVITE_KINDS[String(k)] || INVITE_KINDS.wedding;
// 🎟️ عدّاد الضيوف المؤكدين الفعلي (مصدر الحقيقة لصاحب الدعوة)
async function inviteRsvpCount(env, id) {
  const r = await safeFirst(env, 'SELECT COUNT(*) AS c FROM invitation_rsvps WHERE invitation_id=?', id);
  return r ? num(r.c) : 0;
}
// 💌 العرض العام للبطاقة (بلا كشف أي رقم هاتف) — يُستعمل في الواجهة وشاشة صاحب الدعوة
function invitationPublicView(inv, count) {
  return {
    code: inv.code,
    host_name: inv.host_name || null,
    guest_name: inv.guest_name || null,
    is_public: num(inv.is_public),
    event_kind: inv.event_kind,
    event_label: inviteKindLabel(inv.event_kind),
    event_title: inv.event_title || null,
    message: inv.message || null,
    event_date: inv.event_date || null,
    event_day: inv.event_day || null,
    event_time: inv.event_time || null,
    event_at: inv.event_at != null ? num(inv.event_at) : null,
    venue_kind: inv.venue_kind || 'hall',
    venue_key: inv.venue_key || null,
    venue_name: inv.venue_name || null,
    venue_addr: inv.venue_addr || null,
    venue_lat: inv.venue_lat != null ? num(inv.venue_lat) : null,
    venue_lng: inv.venue_lng != null ? num(inv.venue_lng) : null,
    venue_map_url: inv.venue_map_url || null,
    no_photo: num(inv.no_photo),
    guest_count: count != null ? num(count) : num(inv.guest_count),
    created_at: num(inv.created_at)
  };
}
// ➕ إنشاء بطاقة دعوة ذكية جديدة (تُخزَّن في D1 وتُشارَك برابط /invite.html?id=INV-XXXXXXXX)
async function invitationCreate(req, env) {
  if (!(await limit(env, 'invcr:' + ipOf(req), 30, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.invitations) throw bad('منظومة بطاقات الدعوة غير مفعّلة بعد — يلزم تطبيق الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const phone = officialId(normPhone(b.phone || b.host_phone));
  if (phone) await blockGuard(env, phone);
  const hostName = String(b.host_name || '').trim().slice(0, 120);
  if (!hostName) throw bad('اكتب اسم صاحب الدعوة');
  const guestName = String(b.guest_name || '').trim().slice(0, 120) || null;
  const isPublic = (!guestName || num(b.is_public) || b.is_public === '1' || b.is_public === 'true') ? 1 : 0;
  const kind = INVITE_KINDS[String(b.event_kind)] ? String(b.event_kind) : 'wedding';
  const eventTitle = String(b.event_title || '').trim().slice(0, 160) || null;
  const message = String(b.message || '').trim().slice(0, 1200) || null;
  const eventDate = /^\d{4}-\d{2}-\d{2}$/.test(String(b.event_date || '')) ? String(b.event_date) : null;
  const eventDay = String(b.event_day || '').trim().slice(0, 80) || null;
  const eventTime = /^\d{2}:\d{2}$/.test(String(b.event_time || '')) ? String(b.event_time) : null;
  let eventAt = null;
  if (eventDate && eventTime) { const ts = Date.parse(eventDate + 'T' + eventTime + ':00'); if (!Number.isNaN(ts)) eventAt = Math.floor(ts / 1000); }
  // 🗺️ اختيار مكان الحفل: قاعة جاهزة | المنزل (GPS) | موقع مخصّص على الخريطة
  let venueKind = ['hall', 'home', 'custom'].includes(String(b.venue_kind)) ? String(b.venue_kind) : 'hall';
  let venueKey = String(b.venue_key || '').trim().slice(0, 40) || null;
  let venueName = String(b.venue_name || '').trim().slice(0, 160) || null;
  let venueAddr = String(b.venue_addr || '').trim().slice(0, 220) || null;
  let venueLat = (b.venue_lat != null && b.venue_lat !== '' && !Number.isNaN(Number(b.venue_lat))) ? Number(b.venue_lat) : null;
  let venueLng = (b.venue_lng != null && b.venue_lng !== '' && !Number.isNaN(Number(b.venue_lng))) ? Number(b.venue_lng) : null;
  let venueMapUrl = null;
  if (venueKind === 'hall') {
    if (!INVITE_HALLS[venueKey]) venueKey = 'aziz';
    const hall = INVITE_HALLS[venueKey];
    venueName = hall.name;
    venueMapUrl = hall.url;
  } else {
    if (!venueName) venueName = (venueKind === 'home' ? 'حفل في المنزل' : 'موقع الحفل');
    if (venueLat != null && venueLng != null) venueMapUrl = gmaps(venueLat, venueLng);
    else if (b.venue_map_url) venueMapUrl = String(b.venue_map_url).trim().slice(0, 600) || null;
  }
  const noPhoto = (num(b.no_photo) || b.no_photo === '1' || b.no_photo === 'true') ? 1 : 0;
  const t = now();
  // 🎟️ رمز فريد للدعوة (إعادة المحاولة عند التصادم النادر)
  let code = inviteCode(), ok = false;
  for (let i = 0; i < 6 && !ok; i++) {
    const clash = await safeFirst(env, 'SELECT id FROM invitations WHERE code=?', code);
    if (!clash) ok = true; else code = inviteCode();
  }
  const r = await env.DB.prepare(
    `INSERT INTO invitations(code,host_phone,host_name,guest_name,is_public,event_kind,event_title,message,event_date,event_day,event_time,event_at,venue_kind,venue_key,venue_name,venue_addr,venue_lat,venue_lng,venue_map_url,no_photo,guest_count,is_deleted,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).bind(code, phone || null, hostName, guestName, isPublic, kind, eventTitle, message, eventDate, eventDay, eventTime, eventAt,
    venueKind, venueKey, venueName, venueAddr, venueLat, venueLng, venueMapUrl, noPhoto, 0, 0, t, t).run();
  return json({ ok: true, id: r.meta.last_row_id, code, link: '/invite.html?id=' + code }, 201);
}
// 👁️ عرض بطاقة دعوة للزائر/المدعو (عام — بلا مصادقة)
async function invitationView(req, env, url) {
  if (!(await limit(env, 'invg:' + ipOf(req), 120, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.invitations) return json({ ok: false, enabled: false, error: 'منظومة بطاقات الدعوة غير مفعّلة بعد — يلزم تطبيق الترحيل' });
  const code = String(url.searchParams.get('id') || url.searchParams.get('code') || '').trim().toUpperCase();
  if (!code) throw bad('كود الدعوة مطلوب');
  const inv = await safeFirst(env, 'SELECT * FROM invitations WHERE code=? AND is_deleted=0', code);
  if (!inv) throw bad('الدعوة غير موجودة أو منتهية', 404);
  return json({ ok: true, invitation: invitationPublicView(inv, await inviteRsvpCount(env, inv.id)) });
}
// 📋 دعواتي (صاحب الدعوة) — قائمة بطاقاته مع عدّاد الضيوف المؤكدين
async function invitationMine(req, env, url) {
  const f = await flags(env);
  if (!f.invitations) return json({ ok: true, enabled: false, invitations: [] });
  const phone = officialId(normPhone(url.searchParams.get('phone')));
  if (!phone) throw bad('رقم غير صالح');
  const rows = await safeAll(env, 'SELECT * FROM invitations WHERE host_phone=? AND is_deleted=0 ORDER BY id DESC LIMIT 60', phone);
  const invitations = [];
  for (const r of rows) invitations.push(invitationPublicView(r, await inviteRsvpCount(env, r.id)));
  return json({ ok: true, enabled: true, invitations });
}
// 👥 قائمة الضيوف المؤكدين (لصاحب الدعوة — أرقام مقنّعة احتراماً للخصوصية)
async function invitationGuests(req, env, url) {
  const f = await flags(env);
  if (!f.invitations || !f.inviteRsvps) return json({ ok: true, enabled: false, count: 0, guests: [] });
  const code = String(url.searchParams.get('id') || url.searchParams.get('code') || '').trim().toUpperCase();
  if (!code) throw bad('كود الدعوة مطلوب');
  const inv = await safeFirst(env, 'SELECT id,host_name FROM invitations WHERE code=? AND is_deleted=0', code);
  if (!inv) throw bad('الدعوة غير موجودة', 404);
  const rows = await safeAll(env, 'SELECT guest_name,guest_phone,status,note,created_at FROM invitation_rsvps WHERE invitation_id=? ORDER BY id DESC LIMIT 500', inv.id);
  const guests = rows.map(r => ({ name: r.guest_name || null, phone: r.guest_phone ? maskPhone(r.guest_phone) : null, status: r.status || 'in', note: r.note || null, at: num(r.created_at) }));
  return json({ ok: true, enabled: true, host_name: inv.host_name || null, count: guests.length, guests });
}
// 🎟️ تأكيد الحضور «سأحضر بإذن الله» — يُحفظ في D1 + إشعار فوري لصاحب الدعوة
async function invitationRsvp(req, env) {
  if (!(await limit(env, 'invs:' + ipOf(req), 40, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.invitations || !f.inviteRsvps) throw bad('منظومة بطاقات الدعوة غير مفعّلة بعد — يلزم تطبيق الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || b.id || '').trim().toUpperCase();
  if (!code) throw bad('كود الدعوة مطلوب');
  const inv = await safeFirst(env, 'SELECT * FROM invitations WHERE code=? AND is_deleted=0', code);
  if (!inv) throw bad('الدعوة غير موجودة أو منتهية', 404);
  const phone = officialId(normPhone(b.phone || b.guest_phone));
  if (phone) await blockGuard(env, phone);
  let name = String(b.name || b.guest_name || '').trim().slice(0, 120);
  if (!name && phone) name = await userDisplayName(env, phone, maskPhone(phone)) || '';
  if (!name) throw bad('اكتب اسمك لتأكيد الحضور');
  // 🎟️ تأكيد واحد لكل مدعو (حسب الرقم عند تسجيل الدخول)
  if (phone) {
    const exist = await safeFirst(env, 'SELECT id FROM invitation_rsvps WHERE invitation_id=? AND guest_phone=?', inv.id, phone);
    if (exist) return json({ ok: true, already: 1, confirmed: 1, name, guest_count: await inviteRsvpCount(env, inv.id) });
  }
  const t = now();
  await env.DB.prepare('INSERT INTO invitation_rsvps(invitation_id,inv_code,guest_phone,guest_name,status,note,created_at) VALUES(?,?,?,?,?,?,?)')
    .bind(inv.id, inv.code, phone || null, name, 'in', String(b.note || '').trim().slice(0, 300) || null, t).run();
  const count = await inviteRsvpCount(env, inv.id);
  await env.DB.prepare('UPDATE invitations SET guest_count=?, updated_at=? WHERE id=?').bind(count, t, inv.id).run();
  // 🔔 إشعار فوري لصاحب الدعوة بتأكيد الحضور (مع رابط قائمة الضيوف)
  try {
    if (inv.host_phone) await pushCustomer(env, inv.host_phone, 'invite_rsvp', '🎟️ تأكيد حضور جديد في دعوتك',
      `${name} أكّد حضوره بإذن الله${inv.event_title ? ' — ' + inv.event_title : ''}. عدد الضيوف المؤكدين: ${count}.`,
      '/invite.html?id=' + inv.code, inv.code);
  } catch { }
  return json({ ok: true, confirmed: 1, name, guest_count: count });
}
// 💌 حقن وسوم Open Graph الديناميكية عند فتح رابط الدعوة (ماسنجر/واتساب/فيسبوك/سناب شات)
async function inviteOgResponse(req, env, url) {
  try {
    const code = String(url.searchParams.get('id') || url.searchParams.get('code') || '').trim().toUpperCase();
    if (!code || !INVITE_CODE_RE.test(code)) return null;
    const f = await flags(env);
    if (!f.invitations) return null;
    const inv = await safeFirst(env, 'SELECT host_name,event_kind FROM invitations WHERE code=? AND is_deleted=0', code);
    if (!inv) return null;
    const res = await env.ASSETS.fetch(new Request(new URL('/invite.html', url), { method: 'GET', headers: { accept: 'text/html' } }));
    if (!res || !res.ok) return null;
    let html = await res.text();
    const maybeQuote = s => esc(s).replace(/"/g, '&quot;');
    const host = String(inv.host_name || 'صاحب الدعوة');
    const label = inviteKindLabel(inv.event_kind);
    const title = 'دعوة حفل خاصة من ' + host;
    const desc = 'يسرّنا دعوتكم لمشاركتنا فرحتنا — اضغط لفتح بطاقة الدعوة وقراءة الكلمات الجميلة ومعرفة المكان والموعد';
    const img = new URL('/logo.png', url).href;
    const meta = `<meta property="og:type" content="website">
<meta property="og:site_name" content="Theniet Go">
<meta property="og:title" content="${maybeQuote(title)}">
<meta property="og:description" content="${maybeQuote(desc)}">
<meta property="og:image" content="${maybeQuote(img)}">
<meta property="og:image:alt" content="${maybeQuote(label + ' — ' + host)}">
<meta property="og:url" content="${maybeQuote(url.href)}">
<meta property="og:locale" content="ar_DZ">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${maybeQuote(title)}">
<meta name="twitter:description" content="${maybeQuote(desc)}">
<meta name="twitter:image" content="${maybeQuote(img)}">`;
    if (html.includes('</head>')) html = html.replace('</head>', meta + '\n</head>');
    return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  } catch { return null; }
}

// 🛡️ لوحة الإدارة: كل الغرف المفتوحة (حتى المقفلة) للمراقبة
async function adminVoiceRooms(env) {
  const f = await flags(env);
  if (!f.voiceRooms) return json({ ok: true, enabled: false, rooms: [] });
  await voiceCleanup(env);
  const rows = await safeAll(env, 'SELECT * FROM voice_rooms WHERE is_closed=0 ORDER BY updated_at DESC LIMIT 200');
  const rooms = [];
  for (const r of rows) {
    const seats = await safeAll(env, 'SELECT * FROM voice_room_seats WHERE room_id=? ORDER BY seat', r.id);
    rooms.push(voiceRoomCard(r, seats));
  }
  return json({ ok: true, enabled: true, rooms });
}
// 🛡️ قائمة بلاغات الغرف الصوتية
async function adminVoiceReports(env) {
  const f = await flags(env);
  if (!f.voiceReports) return json({ ok: true, enabled: false, reports: [] });
  const rows = await safeAll(env, 'SELECT * FROM voice_room_reports ORDER BY id DESC LIMIT 300');
  return json({ ok: true, enabled: true, reports: rows });
}
// 🛡️ معالجة بلاغ غرفة: ✅ تسوية أو 🗑 رفض
async function adminVoiceReportHandle(req, env, staff) {
  const f = await flags(env);
  if (!f.voiceReports) throw bad('نظام بلاغات الغرف غير مفعّل بعد', 503);
  const b = await req.json().catch(() => ({}));
  const id = Math.floor(num(b.id, 0));
  const status = String(b.status || 'handled');
  if (!id) throw bad('معرّف البلاغ مطلوب');
  if (!['handled', 'dismissed'].includes(status)) throw bad('حالة غير صالحة');
  const by = staff && staff.phone ? staff.phone : OFFICIAL_PHONE;
  const byName = staff && staff.phone ? (await userDisplayName(env, staff.phone, maskPhone(staff.phone))) : OFFICIAL_NAME;
  await env.DB.prepare('UPDATE voice_room_reports SET status=?, handled_by=?, handled_at=? WHERE id=?').bind(status, by, now(), id).run();
  await logModerator(env, by, byName, status === 'handled' ? 'resolve_voice_report' : 'dismiss_voice_report', String(id), null);
  return json({ ok: true, id, status });
}
// 🛡️ إجراء إداري على غرفة: 🔒 قفل / 🔓 فتح / 🔚 إغلاق / 🚫 طرد جالس
async function adminVoiceRoomAction(req, env, staff) {
  const f = await flags(env);
  if (!f.voiceRooms) throw bad('منظومة الغرف غير مفعّلة بعد', 503);
  const b = await req.json().catch(() => ({}));
  const roomId = Math.floor(num(b.room_id, 0));
  const action = String(b.action || '');
  if (!roomId) throw bad('معرّف الغرفة مطلوب');
  const room = await safeFirst(env, 'SELECT id FROM voice_rooms WHERE id=?', roomId);
  if (!room) throw bad('الغرفة غير موجودة', 404);
  const by = staff && staff.phone ? staff.phone : OFFICIAL_PHONE;
  const t = now();
  if (action === 'lock') await env.DB.prepare('UPDATE voice_rooms SET is_locked=1, updated_at=? WHERE id=?').bind(t, roomId).run();
  else if (action === 'unlock') await env.DB.prepare('UPDATE voice_rooms SET is_locked=0, updated_at=? WHERE id=?').bind(t, roomId).run();
  else if (action === 'close') await env.DB.prepare('UPDATE voice_rooms SET is_closed=1, updated_at=? WHERE id=?').bind(t, roomId).run();
  else if (action === 'kick') await env.DB.prepare('DELETE FROM voice_room_seats WHERE room_id=? AND seat=?').bind(roomId, Math.floor(num(b.seat, 0))).run();
  else throw bad('إجراء غير معروف');
  await logModerator(env, by, isOfficial(by) ? OFFICIAL_NAME : maskPhone(by), 'voice_' + action, String(roomId), null);
  return json({ ok: true });
}

// =====================================================================
//  🔔 إشعار عام فوري لكل مستخدمي المنصة (يُستعمل لمبادرة خيرية جديدة…)
// =====================================================================
async function notifyAllUsers(env, kind, title, body, linkUrl, refId) {
  let rows = [];
  try { rows = (await env.DB.prepare('SELECT phone FROM user_profiles WHERE phone IS NOT NULL LIMIT 5000').all()).results || []; } catch { rows = []; }
  const t = now(); const stmts = [];
  for (const r of rows) {
    const p = normPhone(r.phone) || (isOfficial(r.phone) ? OFFICIAL_PHONE : null);
    if (!p) continue;
    stmts.push(env.DB.prepare('INSERT INTO customer_notifications(phone,kind,title,body,link_url,ref_id,is_read,created_at) VALUES(?,?,?,?,?,?,0,?)')
      .bind(p, kind || 'system', title || null, body || null, linkUrl || null, refId != null ? String(refId) : null, t));
  }
  for (let i = 0; i < stmts.length; i += 40) { try { await env.DB.batch(stmts.slice(i, i + 40)); } catch { } }
  return stmts.length;
}

// =====================================================================
//  🎁 هدايا المنشورات والفيديوهات — تُضاف قيمة الهدية 💎 لمحفظة صاحب المنشور
//   (الحساب الرسمي 👑 يملك مجوهرات غير محدودة ♾️💎 فلا ينقص رصيده أبداً)
// =====================================================================
async function postGiftSend(req, env) {
  if (!(await limit(env, 'pgift:' + ipOf(req), 90, 60))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  if (!(await jewelsReady(env))) throw bad('منظومة الهدايا غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const f = await flags(env);
  if (!f.postGifts) throw bad('جدول هدايا المنشورات غير موجود بعد — يلزم تطبيق الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const postId = Math.floor(num(b.post_id, 0));
  const from = officialId(normPhone(b.from_phone));
  const key = String(b.gift_key || '');
  const g = GIFT_CATALOG[key];
  if (!postId) throw bad('معرّف المنشور مطلوب');
  if (!from) throw bad('رقم غير صالح');
  if (!g) throw bad('هدية غير معروفة');
  await blockGuard(env, from);
  const post = await safeFirst(env, 'SELECT phone,author_name,is_deleted FROM user_posts WHERE id=?', postId);
  if (!post || num(post.is_deleted)) throw bad('المنشور غير موجود', 404);
  const to = post.phone;
  const isOfficialSender = isOfficial(from);
  const bal = isOfficialSender ? Number.MAX_SAFE_INTEGER : await jewelEnsure(env, from);
  if (!isOfficialSender && bal < g.price) throw bad('رصيدك من المجوهرات لا يكفي لهذه الهدية 💎 (تحتاج ' + g.price + ')', 402);
  const fromProf = await userProfileRow(env, from);
  const fromName = String(b.from_name || '').trim().slice(0, 40) || (fromProf && fromProf.display_name) || (isOfficialSender ? OFFICIAL_NAME : 'مستخدم');
  const fromAvatar = (fromProf && fromProf.avatar_fid) || null;
  const newBal = isOfficialSender
    ? Number.MAX_SAFE_INTEGER
    : await jewelAdd(env, from, -g.price, 'gift_sent', '🎁 ' + g.name + ' (منشور ' + postId + ')', 'post:' + postId);
  // 💎🛡️ إضافة قيمة الهدية إلى محفظة صاحب المنشور بعد خصم نسبة منع التحايل (إن كان شخصاً آخر)
  const recvAmount = (to && to !== from) ? await giftRecvAmount(env, g.price) : 0;
  if (to && to !== from && recvAmount > 0) { try { await jewelEnsure(env, to); await jewelAdd(env, to, recvAmount, 'gift_recv', '🎁 ' + g.name + ' على منشورك', 'post:' + postId); } catch { } }
  const t = now();
  await env.DB.prepare('INSERT INTO post_gifts(post_id,from_phone,from_name,from_avatar,to_phone,gift_key,icon,price,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .bind(postId, from, fromName, fromAvatar, to || null, key, g.icon, g.price, t).run();
  if (to && to !== from) {
    try { await pushCustomer(env, to, 'post_gift', '🎁 وصلك ' + g.icon + ' ' + g.name,
      `${fromName} أهداك ${g.icon} ${g.name} على منشورك (+${recvAmount} 💎)`, '#wall', String(postId)); } catch { }
  }
  return json({ ok: true, jewels: newBal, unlimited: isOfficialSender, gift: { key, icon: g.icon, name: g.name, price: g.price } }, 201);
}
// 🎁 قائمة الهدايا المستلمة على منشور (لعرض الشريط أسفل المنشور + التكبير/الإعادة)
async function postGiftsList(req, env, url) {
  const f = await flags(env);
  const postId = Math.floor(num(url.searchParams.get('post_id'), 0));
  if (!f.postGifts || !postId) return json({ ok: true, enabled: false, gifts: [] });
  const rows = await safeAll(env, 'SELECT from_phone,from_name,from_avatar,gift_key,icon,price,created_at FROM post_gifts WHERE post_id=? ORDER BY id DESC LIMIT 60', postId);
  const gifts = rows.map(g => ({ from: maskPhone(g.from_phone), from_name: g.from_name || 'مستخدم', from_avatar: g.from_avatar || null, key: g.gift_key, icon: g.icon || (GIFT_CATALOG[g.gift_key] && GIFT_CATALOG[g.gift_key].icon) || '🎁', price: num(g.price), at: g.created_at }));
  const sum = gifts.reduce((s, g) => s + num(g.price), 0);
  return json({ ok: true, enabled: true, gifts, total: sum, catalog: GIFT_CATALOG });
}

// =====================================================================
//  💝 التبرع برصيد Go للمبادرة الخيرية — خصم من المتبرّع + إضافة فورية لصاحب المبادرة
// =====================================================================
async function postDonate(req, env) {
  if (!(await limit(env, 'pdon:' + ipOf(req), 40, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.postDonations || !f.userGoBal) throw bad('منظومة التبرع غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const b = await req.json().catch(() => ({}));
  const postId = Math.floor(num(b.post_id, 0));
  const from = officialId(normPhone(b.from_phone));
  const amt = Math.floor(num(b.amount));
  if (!postId) throw bad('معرّف المنشور مطلوب');
  if (!from) throw bad('رقم غير صالح');
  await blockGuard(env, from);
  if (!(amt > 0) || amt > 1000000) throw bad('المبلغ غير صالح');
  const post = await safeFirst(env, 'SELECT phone,author_name,is_deleted,is_charity FROM user_posts WHERE id=?', postId);
  if (!post || num(post.is_deleted)) throw bad('المنشور غير موجود', 404);
  if (!f.postCharity || !num(post.is_charity)) throw bad('هذا المنشور ليس مبادرة خيرية', 400);
  const to = post.phone;
  if (!to) throw bad('حساب صاحب المبادرة غير متاح', 400);
  if (to === from) throw bad('لا يمكنك التبرع لنفسك');
  const fromRow = await safeFirst(env, 'SELECT display_name,go_balance FROM user_profiles WHERE phone=?', from);
  const bal = fromRow ? num(fromRow.go_balance) : 0;
  if (bal < amt) throw bad('رصيدك من Go غير كافٍ للتبرع (' + amt + ' دج)', 400);
  const t = now();
  await env.DB.prepare('INSERT INTO user_profiles(phone,display_name,last_seen,created_at,updated_at,go_balance) VALUES(?,?,?,?,?,0) ON CONFLICT(phone) DO NOTHING').bind(to, null, t, t, t).run();
  const note = String(b.note || '').trim().slice(0, 120) || null;
  const fromName = isOfficial(from) ? OFFICIAL_NAME : ((fromRow && fromRow.display_name) || maskPhone(from));
  await env.DB.batch([
    env.DB.prepare('UPDATE user_profiles SET go_balance=go_balance-?, updated_at=? WHERE phone=?').bind(amt, t, from),
    env.DB.prepare('UPDATE user_profiles SET go_balance=go_balance+?, updated_at=? WHERE phone=?').bind(amt, t, to),
    env.DB.prepare('INSERT INTO post_donations(post_id,from_phone,from_name,to_phone,amount_dzd,note,created_at) VALUES(?,?,?,?,?,?,?)').bind(postId, from, fromName, to, amt, note, t)
  ]);
  // 🔔 إشعار صاحب المبادرة + وصل للمتبرّع
  try { await pushCustomer(env, to, 'donation', '💝 وصلك تبرّع برصيد Go', `${fromName} تبرّع بـ ${amt} دج لمبادرتك الخيرية`, '#wall', String(postId)); } catch { }
  try { await pushCustomer(env, from, 'donation_sent', '💝 تمّ تبرّعك بنجاح', `تبرّعت بـ ${amt} دج من رصيد Go لمبادرة خيرية في ثنية الحد`, '#wall', String(postId)); } catch { }
  const dt = await safeFirst(env, 'SELECT COALESCE(SUM(amount_dzd),0) AS s, COUNT(*) AS n FROM post_donations WHERE post_id=?', postId);
  const after = await safeFirst(env, 'SELECT go_balance FROM user_profiles WHERE phone=?', from);
  return json({ ok: true, amount: amt, balance: after ? num(after.go_balance) : (bal - amt), donation_total: dt ? num(dt.s) : amt, donation_count: dt ? num(dt.n) : 1 }, 201);
}

// =====================================================================
//  💵 تسليم نقدي / سحب رصيد Go بتصوير بطاقة التعريف (توثيق دائم)
//   المدير العام (admin.html) أو محل شريك (partner.html) — خصم فوري من رصيد الزبون
// =====================================================================
async function walletCashout(req, env) {
  if (!(await limit(env, 'cash:' + ipOf(req), 40, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.cashoutProofs || !f.userGoBal) throw bad('منظومة السحب النقدي غير مفعّلة بعد — يلزم تطبيق ترحيل قاعدة البيانات', 503);
  const ct = req.headers.get('content-type') || '';
  let b = {}, file = null;
  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    for (const [k, v] of fd.entries()) {
      if (typeof v === 'string') b[k] = v;
      else if ((k === 'id_photo' || k === 'photo' || k === 'img' || k === 'image') && v && v.size) file = v;
    }
  } else b = await req.json().catch(() => ({}));
  // 🔐 التصريح: توكن الإدارة (admin.html) أو رمز محل شريك فعّال (partner.html)
  const shopCode = String(b.shop_code || b.code || '').trim().toUpperCase();
  let operatorKind = 'admin', operatorName = String(b.by || b.operator_name || '').trim().slice(0, 60) || 'المدير العام', shop = null;
  const bearer = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let isAdmin = false;
  try { if (bearer && env.ADMIN_PASSWORD && safeEq(bearer, await adminToken(env))) isAdmin = true; } catch { isAdmin = false; }
  if (!isAdmin) {
    if (!shopCode) throw bad('التسليم من محل يتطلّب رمز المحل المعتمد', 401);
    shop = await sellerResolve(env, shopCode);
    if (!shop || !shop.active || shop.frozen) throw bad('المحل غير معتمد أو موقوف', 403);
    operatorKind = 'partner'; operatorName = String(b.by || b.operator_name || '').trim().slice(0, 60) || shop.name || 'محل شريك';
  }
  const phone = normPhone(b.phone || b.target_phone);
  if (!phone) throw bad('رقم هاتف صاحب الحساب غير صالح');
  const amount = Math.floor(num(b.amount || b.amount_dzd));
  if (!(amount > 0) || amount > 100000000) throw bad('المبلغ غير صالح');
  const row = await safeFirst(env, 'SELECT display_name,go_balance FROM user_profiles WHERE phone=?', phone);
  if (!row) throw bad('لا يوجد حساب بهذا الرقم', 404);
  const bal = num(row.go_balance);
  if (bal < amount) throw bad('رصيد Go للزبون لا يغطّي المبلغ (المتاح: ' + bal + ' دج)', 400);
  const idPhoto = file ? await uploadToTg(env, file, 'id_card.jpg') : (String(b.id_photo_fid || '').trim() || null);
  if (!idPhoto) throw bad('📸 صورة بطاقة التعريف إلزامية للتوثيق');
  const t = now();
  const shopPhone = shop && shop.phone ? normPhone(shop.phone) : null;
  const stmts = [env.DB.prepare('UPDATE user_profiles SET go_balance=go_balance-?, updated_at=? WHERE phone=? AND go_balance>=?').bind(amount, t, phone, amount)];
  // 🏪 تعويض رصيد المحل (partner_balance) عند التسليم من محل شريك
  if (shopPhone && f.userPartnerBal) {
    stmts.push(env.DB.prepare('INSERT INTO user_profiles(phone,last_seen,created_at,updated_at) VALUES(?,?,?,?) ON CONFLICT(phone) DO NOTHING').bind(shopPhone, t, t, t));
    stmts.push(env.DB.prepare('UPDATE user_profiles SET partner_balance=partner_balance+?, updated_at=? WHERE phone=?').bind(amount, t, shopPhone));
  }
  stmts.push(env.DB.prepare('INSERT INTO cashout_proofs(target_phone,target_name,amount_dzd,id_photo_fid,operator_kind,operator_name,shop_code,shop_phone,balance_after,note,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .bind(phone, (row && row.display_name) || null, amount, idPhoto, operatorKind, operatorName, shopCode || null, shopPhone || null, bal - amount, String(b.note || '').trim().slice(0, 200) || null, t));
  const res = await env.DB.batch(stmts);
  if (!res || !res[0] || !res[0].meta || res[0].meta.changes === 0) throw bad('تعذّر الخصم — تأكّد من كفاية الرصيد', 400);
  const balAfter = bal - amount;
  try { await pushCustomer(env, phone, 'cashout', '💵 وصل سحب نقدي', `تم تسليمك ${amount} دج نقداً — الرصيد المتبقي: ${balAfter} دج. المُسلِّم: ${operatorName}`, '#account', null); } catch { }
  return json({ ok: true, phone: maskPhone(phone), amount, balance: balAfter, operator: operatorName, id_photo: !!idPhoto }, 201);
}
// 💵 لوحة المدير: سجل السحب النقدي الموثّق (بحث بالهاتف)
async function adminCashoutProofs(req, env, url) {
  const f = await flags(env);
  if (!f.cashoutProofs) return json({ ok: true, enabled: false, proofs: [] });
  const q = normPhone(url.searchParams.get('q'));
  const rows = q
    ? await safeAll(env, 'SELECT * FROM cashout_proofs WHERE target_phone=? ORDER BY id DESC LIMIT 200', q)
    : await safeAll(env, 'SELECT * FROM cashout_proofs ORDER BY id DESC LIMIT 200');
  return json({ ok: true, enabled: true, proofs: rows });
}
// 🔎 جلب اسم ورصيد Go لصاحب حساب (لنموذج التسليم النقدي) — بتصريح الإدارة أو رمز محل شريك فعّال
async function walletCashoutLookup(req, env, url) {
  const f = await flags(env);
  if (!f.userGoBal) return json({ ok: true, found: false, enabled: 0 });
  const shopCode = String(url.searchParams.get('code') || url.searchParams.get('shop_code') || '').trim().toUpperCase();
  let ok = false;
  const bearer = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  try { if (bearer && env.ADMIN_PASSWORD && safeEq(bearer, await adminToken(env))) ok = true; } catch { ok = false; }
  if (!ok) {
    if (!shopCode) throw bad('التصريح مطلوب (توكن الإدارة أو رمز محل شريك)', 401);
    const shop = await sellerResolve(env, shopCode);
    if (!shop || !shop.active || shop.frozen) throw bad('المحل غير معتمد أو موقوف', 403);
  }
  const phone = normPhone(url.searchParams.get('phone'));
  if (!phone) throw bad('رقم غير صالح');
  const row = await safeFirst(env, 'SELECT display_name,go_balance FROM user_profiles WHERE phone=?', phone);
  if (!row) return json({ ok: true, found: false });
  return json({ ok: true, found: true, name: row.display_name || '', balance: num(row.go_balance) });
}

// =====================================================================
//  🛍️🎁 49) هدايا المنتجات الحقيقية لصديق  +  🔑 50) التسوية المالية (matene #MTN-XXXX)
//   المُرسِل يشتري هدية حقيقية من محلات المنصة ويُوصِلها لصديقه داخل المحادثة،
//   مع بطاقة احتفالية + إشعار 🔔 + تتبّع مباشر حسب مرحلة الطلبية (تجهيز → سائق → تسليم).
//   وكل بيع/توصيل يولّد كود تسوية فريد (#MTN-XXXX) لتصفية المستحقات من لوحة المدير العام.
// =====================================================================
const GIFT_TAG = '🎁GIFT|';
const GF_CODE_RE = /^GF-[0-9A-F]{3,10}$/;
const newGiftCode = () => 'GF-' + randHex(2).toUpperCase();
const newMtnCode = () => '#MTN-' + randHex(2).toUpperCase();
const normMtnCode = v => {
  let c = String(v || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!c) return '';
  if (c[0] !== '#') c = '#' + c;
  return c;
};

// 🔑 توليد كود تسوية فريد يُسجّل مستحقّات التاجر/السائق لدى إدارة المنصة (matene)
async function createSettlementCode(env, o) {
  const f = await flags(env);
  if (!f.settlementCodes) return null;
  const amount = Math.max(0, Math.floor(num(o.amount, 0)));
  if (amount <= 0) return null;
  const kind = (o.kind === 'driver') ? 'driver' : 'shop';
  let code = null;
  for (let i = 0; i < 8; i++) {
    const c = newMtnCode();
    const dup = await safeFirst(env, 'SELECT 1 AS x FROM settlement_codes WHERE code=?', c);
    if (!dup) { code = c; break; }
  }
  if (!code) return null;
  try {
    await env.DB.prepare(
      `INSERT INTO settlement_codes(code,account_kind,account_id,account_name,account_phone,order_ref,product_name,amount_dzd,status,created_at)
       VALUES(?,?,?,?,?,?,?,?,'unused',?)`)
      .bind(code, kind, o.accountId != null ? String(o.accountId) : null, o.accountName || null,
        o.accountPhone || null, o.orderRef || null, o.productName || null, amount, now()).run();
    return { code, amount, kind };
  } catch (e) { console.log('createSettlementCode', e.message); return null; }
}

function settlementShape(r) {
  return {
    id: r.id, code: r.code, account_kind: r.account_kind, account_id: r.account_id || '',
    account_name: r.account_name || '', has_phone: !!r.account_phone,
    order_ref: r.order_ref || '', product_name: r.product_name || '',
    amount_dzd: num(r.amount_dzd), status: r.status, used_at: r.used_at || null, created_at: r.created_at
  };
}

// 🎁 مزامنة حالة هدية المنتج مع الطلبية المرتبطة بها (عند انطلاق السائق/التسليم/الإلغاء)
async function syncGiftFromOrder(env, orderId, status) {
  const f = await flags(env);
  if (!f.productGifts) return;
  const g = await safeFirst(env,
    'SELECT id,code,to_phone,from_name,product_name,status FROM product_gifts WHERE order_code=(SELECT code FROM orders WHERE id=?)', orderId);
  if (!g) return;
  const next = status === 'on_the_way' ? 'on_the_way' : status === 'delivered' ? 'delivered' : status === 'cancelled' ? 'cancelled' : null;
  if (!next || g.status === next || g.status === 'delivered') return;
  await env.DB.prepare('UPDATE product_gifts SET status=?, updated_at=? WHERE id=?').bind(next, now(), g.id).run();
  try {
    if (next === 'on_the_way') {
      await pushCustomer(env, g.to_phone, 'gift_track', '🛵 هديتك في الطريق إليك!',
        `هدية «${g.product_name}» من ${g.from_name} خرجت مع سائق التوصيل — تابع السائق مباشرة على الخريطة.`, null, g.code);
    } else if (next === 'delivered') {
      await pushCustomer(env, g.to_phone, 'gift_done', '🏁 وصلت هديتك!',
        `هدية «${g.product_name}» من ${g.from_name} وصلت — استلمها عند باب المنزل 🎁`, null, g.code);
    }
  } catch { }
}

// 🔎 بحث ذكي في كل منتجات المحلات والرواقات (لاختيار هدية حقيقية بالصورة والسعر واسم المحل)
async function giftProductSearch(req, env, url) {
  if (!(await limit(env, 'gfs:' + ipOf(req), 150, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.productGifts) throw bad('منظومة هدايا المنتجات غير مفعّلة بعد — طبّق ملف الترحيل', 503);
  const q = String(url.searchParams.get('q') || '').trim().slice(0, 60);
  const rows = q
    ? ((await env.DB.prepare("SELECT * FROM seller_products WHERE active=1 AND stock_qty>0 AND name LIKE ? ORDER BY id DESC LIMIT 80").bind('%' + q + '%').all()).results || [])
    : ((await env.DB.prepare("SELECT * FROM seller_products WHERE active=1 AND stock_qty>0 ORDER BY id DESC LIMIT 80").all()).results || []);
  const cache = new Map();
  const items = [];
  for (const p of rows) {
    let s = cache.get(p.seller_code);
    if (s === undefined) { s = await sellerResolve(env, p.seller_code); cache.set(p.seller_code, s); }
    if (!s || !s.active || s.frozen) continue;
    const imgs = JSON_ARR(p.images);
    const price = Math.max(0, Math.floor(num(p.price_dzd, 0)));
    if (price <= 0) continue;
    items.push({
      product_id: p.id, name: p.name, price, stock_qty: p.stock_qty,
      image: imgs.length ? imgs[0] : null, details: String(p.details || '').slice(0, 140) || null,
      shop_code: s.code, shop_name: s.name, shop_logo: s.logo_file_id || null,
      shop_area: s.area || null, shop_street: s.street || null
    });
    if (items.length >= 40) break;
  }
  return json({ ok: true, q, count: items.length, items });
}

// 🛍️🎁 شراء هدية حقيقية من محلات المنصة لصديق مع خدمة التوصيل
async function productGiftSend(req, env) {
  if (!(await limit(env, 'pgf:' + ipOf(req), 20, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.productGifts) throw bad('منظومة هدايا المنتجات غير مفعّلة بعد — طبّق ملف الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const from = officialId(normPhone(b.from_phone));
  const to = isOfficial(b.to_phone) ? OFFICIAL_PHONE : normPhone(b.to_phone);
  if (!from || !to) throw bad('رقم غير صالح');
  if (from === to) throw bad('لا يمكنك إهداء نفسك 🎁');
  await blockGuard(env, from);
  const rel = await friendRel(env, from, to);
  if (rel !== 'friends') throw bad('الأصدقاء المقبولون فقط — أضِف صديقك أولاً', 403);
  const pid = Number(b.product_id), qty = Math.max(1, Math.min(20, Math.floor(num(b.qty, 1))));
  if (!pid) throw bad('اختر الهدية أولاً');
  const s = await sellerResolve(env, b.shop_code);
  if (!s || !s.active || s.frozen) throw bad('المحل غير متوفر حالياً', 404);
  const p = await env.DB.prepare('SELECT * FROM seller_products WHERE id=? AND seller_code=? AND active=1').bind(pid, s.code).first();
  if (!p) throw bad('المنتج غير متوفر', 404);
  if (p.stock_qty < qty) throw bad(`⚠️ الكمية غير متوفرة — المتوفر ${p.stock_qty} فقط`, 409);
  const price = Math.max(0, Math.floor(num(p.price_dzd, 0)));
  if (price <= 0) throw bad('سعر هذه الهدية غير محدّد — اختر هدية أخرى', 409);
  const S = await getSettings(env);
  const amount = price * qty;
  const fromName = isOfficial(from) ? OFFICIAL_NAME : (String(b.from_name || '').trim().slice(0, 60) || await userDisplayName(env, from, maskPhone(from)));
  const toName = String(b.to_name || '').trim().slice(0, 60) || await userDisplayName(env, to, 'صديقك');
  // 📍 عنوان/موقع المستلم: من حسابه تلقائياً أو يحدّده المُرسِل
  let address = String(b.address || '').trim().slice(0, 200) || null;
  let dlat = Number(b.drop_lat), dlng = Number(b.drop_lng);
  if (!Number.isFinite(dlat) || Math.abs(dlat) > 90) dlat = null;
  if (!Number.isFinite(dlng) || Math.abs(dlng) > 180) dlng = null;
  if (dlat == null || dlng == null) {
    const cust = await safeFirst(env, 'SELECT last_lat,last_lng FROM customers WHERE phone=?', to);
    if (cust && cust.last_lat != null && cust.last_lng != null) { dlat = cust.last_lat; dlng = cust.last_lng; }
  }
  if (!address && dlat == null) throw bad('حدّد عنوان توصيل الهدية (أو اكتب عنوان صديقك)');
  if (!address) address = 'موقع الصديق على الخريطة (GPS)';
  const giftNote = String(b.note || '').trim().slice(0, 300) || null;
  const ts = now();
  const gcode = newGiftCode();
  const localFee = Math.max(0, Math.floor(num(S.local_fee_dzd, 100)));
  // 🛵 طلبية توصيل حقيقية بمنظومة السائقين (تتبّع حيّ + إسناد) موسومة 🎁 (الهدية مدفوعة مسبقاً ⇒ بلا تحصيل من المستلم)
  const ins = await env.DB.prepare(
    `INSERT INTO orders(code,track_token,service,customer_phone,customer_name,seats,
       pickup_lat,pickup_lng,pickup_label,drop_lat,drop_lng,drop_label,
       note,items_total,fee_base,free_delivery,shop_name,item_type,shop_id,routing_mode,status,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind('TMP-' + randHex(6), randHex(12), 'delivery', to, toName, 1,
      s.lat, s.lng, (s.name + (s.street ? ' — ' + s.street : '')), dlat, dlng, address,
      `🎁 هدية من ${fromName} — ${p.name} × ${qty}` + (giftNote ? ' | ' + giftNote : ''),
      amount, localFee, 1, s.name, 'gift', (s.table === 'go_partners' ? s.id : null), 'paid', 'accepted', ts, ts).run();
  const oid = ins.meta.last_row_id;
  const ocode = 'TH-' + (100 + oid);
  await env.DB.prepare('UPDATE orders SET code=? WHERE id=?').bind(ocode, oid).run();
  // 📉 خصم المخزون + تسجيل البيع في حساب المحل
  await env.DB.prepare('UPDATE seller_products SET stock_qty=stock_qty-?, updated_at=? WHERE id=? AND stock_qty>=?').bind(qty, ts, p.id, qty).run();
  await posRecord(env, s.code, p, qty, 'gift', '🎁 هدية لصديق ' + ocode);
  const imgs = JSON_ARR(p.images);
  await env.DB.prepare(
    `INSERT INTO product_gifts(code,order_code,from_phone,from_name,from_avatar,to_phone,to_name,product_id,product_name,product_image,shop_code,shop_ref,shop_name,price_dzd,qty,delivery,address,gift_note,status,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(gcode, ocode, from, fromName, String(b.from_avatar || '').slice(0, 300) || null, to, toName, p.id, p.name,
      imgs.length ? imgs[0] : null, s.code, s.code, s.name, price, qty, 1, address, giftNote, 'preparing', ts, ts).run();
  // 💰 تسجيل مستحقّات المحل لدى matene + توليد كود التسوية #MTN-XXXX
  const st = await createSettlementCode(env, { kind: 'shop', accountId: s.code, accountName: s.name, accountPhone: s.phone, orderRef: ocode, productName: '🎁 ' + p.name, amount });
  const ord = await getOrder(env, ocode);
  const trackLink = orderTrackLink(ord);
  // 🔔 إشعار المستلم (ببطاقة احتفالية ورابط تتبع مباشر) + إشعار صاحب المحل
  try { await pushCustomer(env, to, 'gift', '🎁 مفاجأة من ' + fromName + '!', `اشترى لك هدية حقيقية (${p.name}) من محل ${s.name} وهي الآن قيد التجهيز والتوصيل إليك!`, trackLink, gcode); } catch { }
  try { await notifySeller(env, s.code, 'gift', '🎁 طلبية هدية لصديق', `${fromName} اشترى «${p.name} × ${qty}» هديةً لصديقه ${toName} — جهّزها وأرسلها مع سائق التوصيل (${ocode}).`, ocode); } catch { }
  // 💬 بطاقة الهدية الاحتفالية داخل المحادثة (تظهر للطرفين)
  try {
    const thread = friendThread(from, to);
    await env.DB.prepare('INSERT INTO friend_messages(thread,from_phone,from_name,to_phone,body,is_read,created_at) VALUES(?,?,?,?,?,0,?)')
      .bind(thread, from, fromName, to, GIFT_TAG + gcode, ts).run();
  } catch { }
  try { await botSend(env, 'admin', `🛍️🎁 <b>هدية منتج جديدة</b> — ${esc(ocode)}\n🎁 ${esc(p.name)} × ${qty} = ${money(amount)}\n🏪 ${esc(s.name)} (${esc(s.code)})\n🧑 من: ${esc(fromName)} → 🎯 إلى: ${esc(toName)}${st ? '\n🔑 كود التسوية: <b>' + esc(st.code) + '</b>' : ''}`); } catch { }
  return json({ ok: true, gift_code: gcode, order_code: ocode, k: ord ? ord.track_token : null, amount_dzd: amount,
    shop: sellerPublicView(s), product: p.name, qty, settlement_code: st ? st.code : null }, 201);
}

// 🎁 قائمة هدايا المنتجات (الواردة + المُرسَلة) لصاحب رقم معيّن
async function productGiftsList(req, env, url) {
  const f = await flags(env);
  if (!f.productGifts) return json({ ok: true, incoming: [], outgoing: [] });
  const phone = officialId(normPhone(url.searchParams.get('phone')));
  if (!phone) throw bad('رقم غير صالح');
  const box = url.searchParams.get('box') === 'out' ? 'out' : (url.searchParams.get('box') === 'all' ? 'all' : 'in');
  const cols = 'id,code,order_code,from_phone,from_name,from_avatar,to_phone,to_name,product_name,product_image,shop_code,shop_name,price_dzd,qty,address,gift_note,status,created_at,updated_at';
  const map = g => ({
    code: g.code, order_code: g.order_code, from_name: g.from_name, from_avatar: g.from_avatar,
    to_name: g.to_name, product_name: g.product_name, product_image: g.product_image,
    shop_code: g.shop_code, shop_name: g.shop_name, price_dzd: g.price_dzd, qty: g.qty,
    address: g.address, gift_note: g.gift_note, status: g.status, mine: g.from_phone === phone, created_at: g.created_at
  });
  const incoming = box === 'out' ? [] : ((await safeAll(env, `SELECT ${cols} FROM product_gifts WHERE to_phone=? ORDER BY id DESC LIMIT 50`, phone)) || []).map(map);
  const outgoing = box === 'in' ? [] : ((await safeAll(env, `SELECT ${cols} FROM product_gifts WHERE from_phone=? ORDER BY id DESC LIMIT 50`, phone)) || []).map(map);
  return json({ ok: true, incoming, outgoing });
}

// 🎁 تفاصيل هدية واحدة بكودها أو بكود طلبيتها (لبطاقة المحادثة + صفحة التتبّع)
async function productGiftGet(req, env, url) {
  const f = await flags(env);
  if (!f.productGifts) throw bad('منظومة الهدايا غير مفعّلة بعد', 503);
  const code = String(url.searchParams.get('code') || '').trim().toUpperCase();
  const orderParam = String(url.searchParams.get('order') || '').trim().toUpperCase();
  let g;
  if (orderParam) g = await safeFirst(env, 'SELECT * FROM product_gifts WHERE order_code=?', orderParam);
  else { if (!GF_CODE_RE.test(code)) throw bad('كود الهدية غير صالح'); g = await safeFirst(env, 'SELECT * FROM product_gifts WHERE code=?', code); }
  if (!g) throw bad('الهدية غير موجودة', 404);
  let order = null, driver = null;
  if (g.order_code) {
    order = await getOrder(env, g.order_code);
    if (order && order.assigned_driver_id) {
      const d = await safeFirst(env, 'SELECT id,name FROM drivers WHERE id=?', order.assigned_driver_id);
      if (d) driver = { name: d.name };
    }
  }
  const shop = g.shop_code ? await sellerResolve(env, g.shop_code) : null;
  return json({ ok: true, gift: {
    code: g.code, order_code: g.order_code, k: order ? order.track_token : null,
    from_name: g.from_name, from_avatar: g.from_avatar, to_name: g.to_name,
    product_name: g.product_name, product_image: g.product_image, price_dzd: g.price_dzd, qty: g.qty,
    shop_code: g.shop_code, shop_name: g.shop_name, shop_logo: shop ? shop.logo_file_id : null,
    address: g.address, gift_note: g.gift_note, status: g.status,
    order_status: order ? order.status : null, driver, created_at: g.created_at, updated_at: g.updated_at
  } });
}

// 🎁 هدايا المنتجات الواردة لمحل (تُعرض في بوابة الشريك مع وسم 🎁)
async function partnerGiftsRows(env, code) {
  const f = await flags(env);
  if (!f.productGifts) return [];
  return (await safeAll(env,
    `SELECT id,code,order_code,from_name,to_name,product_name,product_image,price_dzd,qty,address,gift_note,status,created_at,updated_at
       FROM product_gifts WHERE shop_ref=? ORDER BY id DESC LIMIT 100`, code)) || [];
}

// 🚀 إجراء صاحب المحل على هدية: إرسال مع سائق التوصيل (dispatch) أو تأكيد التسليم (delivered)
async function partnerGiftAction(req, env) {
  if (!(await limit(env, 'pga:' + ipOf(req), 120, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const f = await flags(env);
  if (!f.productGifts) throw bad('منظومة الهدايا غير مفعّلة بعد — طبّق ملف الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const s = await sellerAuth(env, b.code);
  const g = await safeFirst(env, 'SELECT * FROM product_gifts WHERE code=? AND shop_ref=?', String(b.gift_code || '').trim().toUpperCase(), s.code);
  if (!g) throw bad('الهدية غير موجودة', 404);
  if (g.status === 'delivered') return json({ ok: true, already: 1, status: 'delivered' });
  const act = b.action === 'delivered' ? 'delivered' : b.action === 'dispatch' ? 'dispatch' : null;
  if (!act) throw bad('إجراء غير صالح');
  const ts = now();
  const S = await getSettings(env), base = siteBase(env, S, req);
  if (act === 'dispatch') {
    // 📢 إعلان الطلبية للسائقين (بلا تحصيل — الهدية مدفوعة مسبقاً) + تنبيه الإدارة
    const o = g.order_code ? await getOrder(env, g.order_code) : null;
    try {
      await botSend(env, 'drivers', driversText(`🎁 <b>توصيل هدية محصولة ${esc(g.order_code || g.code)}</b> — 🏪 ${esc(s.name)}\n👤 المستلم: ${esc(g.to_name || '')} — ${maskDz(g.to_phone)}\n📍 ${esc(g.address || 'ثنية الحد')}\n💰 الأجرة: محسوبة على المنصة (بلا تحصيل من المستلم)\n🔗 ${o ? trackUrl(base, o) : ''}`));
    } catch { }
    try { await botSend(env, 'admin', `🚀 <b>صاحب المحل ${esc(s.name)} أرسل الهدية ${esc(g.code)} مع سائق التوصيل</b>\n👤 من: ${esc(g.from_name || '')} → 🎯 إلى: ${esc(g.to_name || '')}\n📍 ${esc(g.address || '')}\n⏳ بانتظار إسناد سائق من لوحة الإدارة (أو التقاطه من قناة السائقين).`); } catch { }
    return json({ ok: true, status: g.status, dispatched: 1 });
  }
  // ✅ تأكيد التسليم يدوياً من المحل
  await env.DB.prepare("UPDATE product_gifts SET status='delivered', updated_at=? WHERE id=?").bind(ts, g.id).run();
  if (g.order_code) {
    const o = await getOrder(env, g.order_code);
    if (o && o.status !== 'delivered') { try { await setStatus(env, o, 'delivered', 'shop:' + s.name); } catch { } }
  }
  try { await pushCustomer(env, g.to_phone, 'gift_done', '🏁 وصلت هديتك!', `هدية «${g.product_name}» من ${g.from_name} وصلت — استلمها عند باب المنزل 🎁`, null, g.code); } catch { }
  return json({ ok: true, status: 'delivered' });
}

// 💰 مستحقّات المحل لدى matene + أكواد التسوية (لعرضها في بوابة الشريك)
async function partnerSettlements(req, env) {
  const b = await req.json().catch(() => ({}));
  const s = await sellerAuth(env, b.code);
  const f = await flags(env);
  if (!f.settlementCodes) return json({ ok: true, enabled: 0, dues: [], total_dzd: 0, history: [] });
  const rows = (await safeAll(env,
    `SELECT code,order_ref,product_name,amount_dzd,status,used_at,created_at
       FROM settlement_codes WHERE account_kind='shop' AND account_id=? ORDER BY id DESC LIMIT 300`, s.code)) || [];
  const dues = rows.filter(r => r.status === 'unused');
  return json({ ok: true, enabled: 1,
    dues: dues.map(r => ({ code: r.code, order_ref: r.order_ref || '', product_name: r.product_name || '', amount_dzd: num(r.amount_dzd), created_at: r.created_at })),
    total_dzd: dues.reduce((a, r) => a + num(r.amount_dzd), 0),
    history: rows.filter(r => r.status === 'used').slice(0, 30).map(r => ({ code: r.code, amount_dzd: num(r.amount_dzd), used_at: r.used_at })) });
}

// 💰 مستحقّات سائق التوصيل لدى matene + أكواد التسوية
async function driverSettlements(req, env) {
  const b = await req.json().catch(() => ({}));
  const d = await driverByPin(req, env, b.pin);
  const f = await flags(env);
  if (!f.settlementCodes) return json({ ok: true, enabled: 0, dues: [], total_dzd: 0, history: [] });
  const rows = (await safeAll(env,
    `SELECT code,order_ref,product_name,amount_dzd,status,used_at,created_at
       FROM settlement_codes WHERE account_kind='driver' AND account_id=? ORDER BY id DESC LIMIT 300`, String(d.id))) || [];
  const dues = rows.filter(r => r.status === 'unused');
  return json({ ok: true, enabled: 1,
    dues: dues.map(r => ({ code: r.code, order_ref: r.order_ref || '', product_name: r.product_name || '', amount_dzd: num(r.amount_dzd), created_at: r.created_at })),
    total_dzd: dues.reduce((a, r) => a + num(r.amount_dzd), 0),
    history: rows.filter(r => r.status === 'used').slice(0, 30).map(r => ({ code: r.code, amount_dzd: num(r.amount_dzd), used_at: r.used_at })) });
}

// 🔑 قائمة أكواد التسوية للوحة الإدارة (مستعملة/غير مستعملة + الجرد)
async function adminSettlementsList(env) {
  const f = await flags(env);
  if (!f.settlementCodes) return json({ ok: true, enabled: 0, codes: [], stats: { unused: 0, used: 0, unused_dzd: 0, used_dzd: 0 } });
  const rows = (await env.DB.prepare('SELECT * FROM settlement_codes ORDER BY id DESC LIMIT 400').all()).results || [];
  const stats = { unused: 0, used: 0, unused_dzd: 0, used_dzd: 0 };
  for (const r of rows) {
    if (r.status === 'unused') { stats.unused++; stats.unused_dzd += num(r.amount_dzd); }
    else { stats.used++; stats.used_dzd += num(r.amount_dzd); }
  }
  return json({ ok: true, enabled: 1, codes: rows.map(settlementShape), stats });
}

// 🔍 تحقّق المدير العام من كود تسوية (يعرض اسم التاجر/السائق + السلعة + المبلغ)
async function adminSettlementVerify(req, env) {
  const f = await flags(env);
  if (!f.settlementCodes) throw bad('منظومة التسوية غير مفعّلة بعد — طبّق ملف الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const code = normMtnCode(b.code);
  if (!code || code.length < 5) throw bad('اكتب كود التسوية كاملاً (مثال: #MTN-1A2B)');
  const row = await safeFirst(env, 'SELECT * FROM settlement_codes WHERE code=?', code);
  if (!row) return json({ ok: true, found: false, valid: false, message: '❌ الكود غير صحيح — تأكّد من كتابته كاملاً.' });
  if (row.status === 'used') {
    return json({ ok: true, found: true, valid: false, used: true, message: '⚠️ هذا الكود مُستعمل ومُصفّى سابقاً — لا يمكن استعماله مرتين.',
      settlement: settlementShape(row) });
  }
  return json({ ok: true, found: true, valid: true, message: '✅ الكود صحيح ومطابق', settlement: settlementShape(row) });
}

// ✅ تأكيد التسليم وتصفية المبلغ (يصبح الكود مُستعملاً ولا يُستعمل مرتين أبداً + إشعار التاجر/السائق)
async function adminSettlementSettle(req, env) {
  const f = await flags(env);
  if (!f.settlementCodes) throw bad('منظومة التسوية غير مفعّلة بعد — طبّق ملف الترحيل', 503);
  const b = await req.json().catch(() => ({}));
  const code = normMtnCode(b.code);
  if (!code || code.length < 5) throw bad('اكتب كود التسوية كاملاً');
  const row = await safeFirst(env, 'SELECT * FROM settlement_codes WHERE code=?', code);
  if (!row) throw bad('الكود غير صحيح', 404);
  if (row.status === 'used') return json({ ok: true, already: 1, code: row.code, message: '⚠️ هذا الكود مُستعمل ومُصفّى سابقاً.', used_at: row.used_at });
  const ts = now();
  const upd = await env.DB.prepare("UPDATE settlement_codes SET status='used', used_at=? WHERE id=? AND status='unused'").bind(ts, row.id).run();
  if (!upd.meta.changes) return json({ ok: true, already: 1, code: row.code, message: '⚠️ تمّت تصفية هذا الكود من طرف آخر.' });
  // 🔔 إشعار التاجر/السائق بتأكيد استلام مستحقاته
  const desc = `💰 ${money(row.amount_dzd)} — عن «${row.product_name || row.order_ref || 'عملية'}» (كود ${row.code}).`;
  if (row.account_kind === 'shop') {
    try { await notifySeller(env, row.account_id, 'settle', '✅ تمّت تصفية مستحقاتك لدى matene', `استلمت مستحقاتك: ${desc} شكراً لتعاملك مع Theniet Go.`, row.order_ref); } catch { }
  } else if (row.account_phone) {
    try { await pushCustomer(env, row.account_phone, 'settle', '✅ تمّت تصفية مستحقاتك لدى matene', `استلمت مستحقاتك: ${desc}`, null, row.order_ref); } catch { }
  }
  try { await botSend(env, 'admin', `✅ <b>تصفية مستحقات matene</b>\n🔑 ${esc(row.code)}\n👤 ${esc(row.account_name || '')} (${row.account_kind === 'driver' ? '🛵 سائق توصيل' : '🏪 تاجر'})\n💵 ${money(row.amount_dzd)}\n📦 ${esc(row.product_name || row.order_ref || '')}`); } catch { }
  return json({ ok: true, code: row.code, amount_dzd: num(row.amount_dzd), settled_at: ts, account_kind: row.account_kind, account_name: row.account_name || '' });
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), path = url.pathname.replace(/(.)\/+$/, '$1');
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (url.searchParams.get('cron') === 'freeze' && req.method === 'GET') {
      const k = req.headers.get('x-cron-key') || '';
      if (!env.CRON_KEY || !safeEq(k, env.CRON_KEY)) return json({ error: 'forbidden' }, 403);
      return freezeDues(env);
    }
    try {
      if (path === '/telegram/webhook' && req.method === 'POST') return await webhook(req, env, ctx);
      if (path.startsWith('/api/')) {
        // 🛡️ تصريح «موظف»: المدير العام (توكن الإدارة) أو نائب مراقب نشط (توكن النيابة) — رقابة المبادرات والبلاغات
        if (path === '/api/staff/login' && req.method === 'POST') return await staffLogin(req, env);
        if (path === '/api/admin/charity/queue' && req.method === 'GET') { await requireStaff(req, env); return await adminCharityQueue(env); }
        if (path === '/api/admin/charity/review' && req.method === 'POST') { const s = await requireStaff(req, env); return await adminCharityReview(req, env, s); }
        if (path === '/api/admin/post-reports' && req.method === 'GET') { await requireStaff(req, env); return await adminPostReports(env); }
        if (path === '/api/admin/post-reports' && req.method === 'POST') { const s = await requireStaff(req, env); return await adminPostReportHandle(req, env, s); }
        // 🎙️ إدارة الغرف الصوتية (المراقبون/الإدارة)
        if (path === '/api/admin/voice/rooms' && req.method === 'GET') { await requireStaff(req, env); return await adminVoiceRooms(env); }
        if (path === '/api/admin/voice/reports' && req.method === 'GET') { await requireStaff(req, env); return await adminVoiceReports(env); }
        if (path === '/api/admin/voice/report' && req.method === 'POST') { const s = await requireStaff(req, env); return await adminVoiceReportHandle(req, env, s); }
        if (path === '/api/admin/voice/action' && req.method === 'POST') { const s = await requireStaff(req, env); return await adminVoiceRoomAction(req, env, s); }
        // 💳🛡️ رواق الشحن والرصيد: المدير العام + النائب + وكيل الشحن (وضع الشحن فقط) — العدّاد والطلبات
        if (path === '/api/admin/staff/me' && req.method === 'GET') return await staffMe(req, env);
        if (path === '/api/admin/topup/requests' && req.method === 'GET') { await requireAgent(req, env); return await adminTopupList(req, env, url); }
        if (path === '/api/admin/topup/location' && req.method === 'POST') { const s = await requireAgent(req, env); return await adminTopupLocation(req, env, s); }
        if (path === '/api/admin/topup/activate' && req.method === 'POST') { const s = await requireAgent(req, env); return await adminTopupActivate(req, env, s); }
        if (path === '/api/admin/agent-stats' && req.method === 'GET') { const s = await requireAgent(req, env); return await agentStats(req, env, s); }
              if (path.startsWith('/api/admin/') && !['/api/admin/login','/api/admin/go-rasidi','/api/admin/vip/resolve','/api/admin/vip-data','/api/admin/partner','/api/admin/vip-catalog'].includes(path)) return await adminRoutes(req, env, url, path);
                
        if (path === '/api/admin/login' && req.method === 'POST') {
          if (!(await limit(env, 'login:' + ipOf(req), 8, 600))) throw bad('محاولات كثيرة، انتظر 10 دقائق', 429);
          const b = await req.json().catch(() => ({}));
          if (!env.ADMIN_PASSWORD || !safeEq(b.password, env.ADMIN_PASSWORD)) throw bad('كلمة السر غير صحيحة', 401);
          return json({ token: await adminToken(env) });
        }
        if (path === '/api/config' && req.method === 'GET') {
          const S = await getSettings(env);
          const hoods = (await loadHoods(env)).map(h => ({ id: h.id, name: h.name, lat: h.lat, lng: h.lng, fee: h.fee }));
          return json({ neighborhoods: hoods, settings: S, ad: await getAd(env), currency: 'دج' });
        }
        // 📢 وسائط الإشهار العلوي (فيديو/صورة) المرفوعة إلى تيليغرام — عامّة لكل الزوّار
        if (path === '/api/ad-media' && req.method === 'GET') return await adMedia(req, env, url);
        if (path === '/api/customer' && req.method === 'GET') {
          if (!(await limit(env, 'cust:' + ipOf(req), 20, 60))) throw bad('محاولات كثيرة', 429);
          const phone = normPhone(url.searchParams.get('phone'));
          if (!phone) return json({ found: false });
          const c = await env.DB.prepare('SELECT name,neighborhood_id,last_lat,last_lng FROM customers WHERE phone=?').bind(phone).first();
          return json(c ? { found: true, name: c.name, neighborhood_id: c.neighborhood_id, lat: c.last_lat, lng: c.last_lng } : { found: false });
        }
        if (path === '/api/order' && req.method === 'POST') return await createOrder(req, env, url);
        if (path === '/api/track' && req.method === 'GET') {
          const o = await customerOrder(env, req, url.searchParams.get('id'), url.searchParams.get('k'), url.searchParams.get('phone'));
          const S2 = await getSettings(env);
          const pub = publicOrder(o, S2, true);
          if (o.status === 'delivered') pub.rated = !!(await env.DB.prepare('SELECT 1 AS x FROM driver_ratings WHERE order_id=?').bind(o.id).first());
          return json({ order: pub });
        }
        if (path === '/api/track/update' && req.method === 'POST') return await customerUpdate(req, env);
        if (path === '/api/track/locate' && req.method === 'POST') return await customerLocate(req, env);
        if (path === '/api/photo' && req.method === 'GET') return await servePhoto(req, env, url);
        if (path === '/api/availability' && req.method === 'GET') return await availability(env);
        if (path === '/api/driver/shift' && req.method === 'POST') return await driverShift(req, env);
        if (path === '/api/driver/bermanos' && req.method === 'POST') return await driverJoinBermanos(req, env);
        if (path === '/api/driver/dashboard' && req.method === 'POST') return await driverDashboard(req, env);
        if (path === '/api/driver/notifications/read' && req.method === 'POST') return await driverNotificationsRead(req, env);
        if (path === '/api/driver/locate' && req.method === 'POST') return await driverLocate(req, env);
        if (path === '/api/driver/deliver' && req.method === 'POST') return await driverDeliver(req, env);
        // 📡 الرادار الذكي (البحث عن الأقرب) + 🤝 سلفلي (سائق التوصيل/الطاكسي المحلي)
        if (path === '/api/radar/drivers' && req.method === 'GET') return await radarNearby(req, env, url);
        if (path === '/api/driver/salefni' && req.method === 'POST') return await driverSalefni(req, env);
        // 🤝 سلفلي لصاحب سيارة الأجرة عبر الولايات (بوابة الشريك)
        if (path === '/api/partner/salefni' && req.method === 'POST') return await partnerSalefni(req, env);
        if (path === '/api/rate' && req.method === 'POST') return await customerRate(req, env);
        if (path === '/api/ps' && req.method === 'GET') return await psPublic(env);
        if (path === '/api/ps/book' && req.method === 'POST') return await psBook(req, env);
        if (path === '/api/ps/ask' && req.method === 'POST') return await psAsk(req, env);
        // 🩺 الأطباء ومخابر التحاليل الطبية (رونديفو ذكي) — العيادات · أدوار المرضى · التنازل وتبديل الدور
        if (path === '/api/clinics' && req.method === 'GET') return await clinicsPublic(env);
        if (path === '/api/clinics/book' && req.method === 'POST') return await clinicBook(req, env);
        if (path === '/api/clinics/ticket' && req.method === 'GET') return await clinicTicket(env, url.searchParams.get('qr'));
        if (path === '/api/clinics/cancel' && req.method === 'POST') return await clinicCancel(req, env);
        if (path === '/api/clinics/swap' && req.method === 'POST') return await clinicSwap(req, env);
        if (path === '/api/clinics/swap/decide' && req.method === 'POST') return await clinicSwapDecide(req, env);
        // 🩺/🧪 بوابة الطبيب/المخبر بالكود DOC-XXXX | LAB-XXXX
        if (path === '/api/clinic/panel' && req.method === 'POST') return await clinicPanel(req, env);
        if (path === '/api/clinic/open' && req.method === 'POST') return await clinicOpenToggle(req, env);
        if (path === '/api/clinic/next' && req.method === 'POST') return await clinicCallNext(req, env);
        if (path === '/api/clinic/noshow' && req.method === 'POST') return await clinicNoShow(req, env);
        if (path === '/api/clinic/walkin' && req.method === 'POST') return await clinicWalkin(req, env);
        if (path === '/api/clinic/notify' && req.method === 'POST') return await clinicNotify(req, env);
        // 🎯 قاعدة مراقبة جدّية المريض: نبضة البقاء + إشعار المغادرة + «أنا في الطريق للعيادة»
        if (path === '/api/clinic/hb' && req.method === 'POST') return await clinicHeartbeat(req, env);
        if (path === '/api/clinic/left' && req.method === 'POST') return await clinicLeft(req, env);
        if (path === '/api/clinic/ontheway' && req.method === 'POST') return await clinicOnTheWay(req, env);
        if (path === '/api/iw/routes' && req.method === 'GET') return await iwRoutesPublic(env);
        if (path === '/api/iw/book' && req.method === 'POST') return await iwBook(req, env);
        if (path === '/api/iw/partner' && req.method === 'POST') { const b = await req.json().catch(() => ({})); return await iwPartner(env, b.phone); }
        if (path === '/api/vtc/book' && req.method === 'POST') return await vtcBook(req, env);
        { const vm = path.match(/^\/api\/vtc\/track$/); if (vm && req.method === 'GET') return await vtcTrack(env, url.searchParams.get('ref')); }
        // 🚖 سيارات الأجرة عبر الولايات (58 ولاية + الدوائر)
        if (path === '/api/taxi/wilayas' && req.method === 'GET') return await taxiWilayas(env);
        if (path === '/api/vtc/offers' && req.method === 'GET') return await vtcOffersPublic(req, env, url);
        if (path === '/api/vtc/offers/book' && req.method === 'POST') return await vtcOfferBook(req, env);
        if (path === '/api/partner/taxi-offer/list' && req.method === 'POST') { const b = await req.json().catch(() => ({})); return await taxiOwnerData(env, b.phone); }
        if (path === '/api/partner/taxi-offer/save' && req.method === 'POST') return await taxiOwnerSave(req, env);
        if (path === '/api/partner/taxi-offer/toggle' && req.method === 'POST') return await taxiOwnerToggle(req, env);
        if (path === '/api/partner/taxi-offer/delete' && req.method === 'POST') return await taxiOwnerDelete(req, env);
        // 💰 تسوية العربون المحفوظ في مقر Theniet Go (ماتن) من بوابة صاحب السيارة
        if (path === '/api/partner/taxi-offer/booking/done' && req.method === 'POST') return await taxiOwnerBookingDone(req, env);
        if (path === '/api/partner/taxi-offer/booking/noshow' && req.method === 'POST') return await taxiOwnerBookingNoshow(req, env);
        // 💼 تأكيد السائق ودفع عمولة C.Go لفتح بيانات الزبون (خلال مهلة الشحن)
        if (path === '/api/partner/taxi-offer/booking/accept' && req.method === 'POST') return await taxiOwnerAccept(req, env);
        // 🚫 الحظر الشامل + طلبات إعادة القبول
        if (path === '/api/blocked/check' && req.method === 'POST') return await blockCheck(req, env);
        if (path === '/api/appeals' && req.method === 'POST') return await appealCreate(req, env);
        if (path === '/api/properties' && req.method === 'GET') return await propPublic(env);
        if (path === '/api/properties/request' && req.method === 'POST') return await propRequest(req, env);
        if (path === '/api/properties/submit' && req.method === 'POST') return await propSubmit(req, env);
        if (path === '/api/photo-prop' && req.method === 'GET') return await propPhoto(req, env, url);
        if (path === '/api/go/balance' && req.method === 'POST') return await goBalance(req, env);
        if (path === '/api/go/topup' && req.method === 'POST') return await goTopupRequest(req, env);
        if (path === '/api/market' && req.method === 'GET') return await marketPublic(req, env, url);
        if (path === '/api/market/submit' && req.method === 'POST') return await marketSubmit(req, env);
        if (path === '/api/market/order' && req.method === 'POST') return await marketOrder(req, env);
        if (path === '/api/market/mark-sold' && req.method === 'POST') return await marketMarkSold(req, env);
        if (path === '/api/photo-market' && req.method === 'GET') return await marketPhoto(req, env, url);
        // 📱 التوثيق الذكي للهواتف المستعملة بدون باطة (PDF للفاتورة / بطاقة التعريف / السيلفي)
        if (path === '/api/market/proof' && req.method === 'GET') return await marketProof(req, env, url);
        // 🔍 محرك البحث الذكي الشامل عبر جميع الرواقات والأقسام
        if (path === '/api/search' && req.method === 'GET') return await globalSearch(req, env, url);
        if (path === '/api/promos' && req.method === 'GET') return await promosPublic(req, env, url);
        if (path === '/api/promos/order' && req.method === 'POST') return await promoOrder(req, env);
        if (path === '/api/photo-promo' && req.method === 'GET') return await promoPhoto(req, env, url);
        if (path === '/api/medad' && req.method === 'GET') return await medadPublic(req, env, url);
        if (path === '/api/medad/submit' && req.method === 'POST') return await medadSubmit(req, env);
        if (path === '/api/photo-medad' && req.method === 'GET') return await medadPhoto(req, env, url);
        // 🩸 نداءات التبرع بالدم في ثنية الحد (BLD-XXXX)
        if (path === '/api/blood' && req.method === 'GET') return await bloodPublic(env);
        if (path === '/api/blood/create' && req.method === 'POST') return await bloodCreate(req, env);
        if (path === '/api/night-pools' && req.method === 'GET') return await nightPoolsPublic(env);
        { const nm = path.match(/^\/api\/night-pools\/(\d+)\/book$/); if (nm && req.method === 'POST') return await bookNightPool(req, env, Number(nm[1])); }
        // 📰 أخبار ثنية الحد وإعلانات الوفيات والدفن (تفاعل حيّ: مشاهدات/إعجاب/تعليق/مشاركة)
        if (path === '/api/news' && req.method === 'GET') return await newsPublic(req, env, url);
        if (path === '/api/news/post' && req.method === 'GET') return await newsOne(req, env, url);
        if (path === '/api/news/like' && req.method === 'POST') return await newsLike(req, env);
        if (path === '/api/news/comment' && req.method === 'POST') return await newsComment(req, env);
        if (path === '/api/news/publish' && req.method === 'POST') return await newsPublish(req, env);
        if (path === '/api/news/suggest' && req.method === 'POST') return await newsSuggest(req, env);
        if (path === '/api/news-photo' && req.method === 'GET') return await newsPhoto(req, env, url);
        // 📲 تسجيل تثبيت التطبيق على الهاتف (حدث appinstalled)
        if (path === '/api/app-install' && req.method === 'POST') return await recordAppInstall(req, env);
        // 👁️📲 مسارات التحليلات الرسمية للواجهة (public/index.html)
        if (path === '/api/analytics/view' && req.method === 'POST') return await analyticsView(req, env);
        if (path === '/api/analytics/visit' && req.method === 'POST') return await analyticsView(req, env);
        if (path === '/api/analytics/install' && req.method === 'POST') return await recordAppInstall(req, env);
        if (path === '/api/analytics/stats' && req.method === 'GET') return await adminAnalytics(env);
        // 💬 نظام التفاوض الذكي (طلب تخفيض في السعر)
        if (path === '/api/price-request' && req.method === 'POST') return await priceRequestCreate(req, env);
        if (path === '/api/price-request/status' && req.method === 'GET') return await priceRequestStatus(req, env, url);
        if (path === '/api/partner/price-requests' && req.method === 'POST') return await priceRequestsForSeller(req, env);
        if (path === '/api/partner/price-request/decide' && req.method === 'POST') return await priceRequestDecide(req, env);
        // 💼 التوظيف وعروض العمل وطلبات الشغل
        if (path === '/api/jobs' && req.method === 'GET') return await jobsPublic(req, env, url);
        if (path === '/api/jobs/offer' && req.method === 'POST') return await jobOfferCreate(req, env);
        if (path === '/api/jobs/apply' && req.method === 'POST') return await jobApply(req, env);
        if (path === '/api/jobs/seeker' && req.method === 'POST') return await jobSeekerCreate(req, env);
        if (path === '/api/job-photo' && req.method === 'GET') return await jobPhoto(req, env, url);
        // 🏛️ عروض التوظيف والمسابقات الرسمية في الجزائر (ANEM · Wassit · DGFP) — كاش في D1
        if (path === '/api/jobs/official' && req.method === 'GET') return await jobsOfficialPublic(req, env, url);
        // 💬 المحادثة الداخلية الآمنة (مراسلة آمنة عبر التطبيق)
        if (path === '/api/jobs/chat/send' && req.method === 'POST') return await jobChatSend(req, env);
        if (path === '/api/jobs/chat/list' && req.method === 'GET') return await jobChatList(req, env, url);
        if (path === '/api/jobs/chat/messages' && req.method === 'GET') return await jobChatMessages(req, env, url);
        // 👥 منظومة تواصل الزبائن: الحساب الشخصي + الأصدقاء + المحادثة الخاصة + البلاغات (مع الحماية والرقابة)
        if (path === '/api/users/profile' && req.method === 'GET') return await userProfileGet(req, env, url);
        if (path === '/api/users/profile' && req.method === 'POST') return await userProfileSave(req, env);
        // 🔐 نظام الحساب السحابي: إنشاء حساب جديد + تسجيل الدخول برقم الهاتف وكلمة السر (SHA-256)
        if (path === '/api/users/register' && req.method === 'POST') return await userRegister(req, env);
        if (path === '/api/users/login' && req.method === 'POST') return await userLogin(req, env);
        if (path === '/api/users/ping' && req.method === 'POST') return await userPing(req, env);
        if (path === '/api/users/search' && req.method === 'GET') return await usersSearch(req, env, url);
        if (path === '/api/friends' && req.method === 'GET') return await friendsList(req, env, url);
        if (path === '/api/friends/request' && req.method === 'POST') return await friendRequestSend(req, env);
        if (path === '/api/friends/respond' && req.method === 'POST') return await friendRequestRespond(req, env);
        if (path === '/api/friends/block' && req.method === 'POST') return await friendBlock(req, env);
        if (path === '/api/friends/unblock' && req.method === 'POST') return await friendUnblock(req, env);
        if (path === '/api/friends/chat/send' && req.method === 'POST') return await friendChatSend(req, env);
        if (path === '/api/friends/chat/messages' && req.method === 'GET') return await friendChatMessages(req, env, url);
        if (path === '/api/friends/groups' && req.method === 'GET') return await friendGroupsList(req, env, url);          // 👥 مجموعاتي
        if (path === '/api/friends/groups/create' && req.method === 'POST') return await friendGroupCreate(req, env);      // 👥 إنشاء مجموعة
        if (path === '/api/friends/groups/send' && req.method === 'POST') return await friendGroupChatSend(req, env);      // 💬 إرسال داخل مجموعة
        if (path === '/api/friends/groups/messages' && req.method === 'GET') return await friendGroupChatMessages(req, env, url); // 📜 رسائل المجموعة
        // 🎮 صالة الألعاب العامة: غرف عامة + مطابقة أونلاين + مزامنة حالة اللعب (لودو · 8 بول · أونو)
        if (path === '/api/games/join' && req.method === 'POST') return await gameJoin(req, env);
        if (path === '/api/games/switch' && req.method === 'POST') return await gameSwitch(req, env);
        if (path === '/api/games/leave' && req.method === 'POST') return await gameLeave(req, env);
        if (path === '/api/games/room' && req.method === 'GET') return await gameRoom(req, env, url);
        if (path === '/api/games/state' && req.method === 'POST') return await gameState(req, env);
        if (path === '/api/games/event' && req.method === 'POST') return await gameEventPost(req, env);   // 💬 حدث غرفة (دردشة/تفاعل/مايك/WebRTC)
        if (path === '/api/games/events' && req.method === 'GET') return await gameEventsGet(req, env, url); // 📡 اقتراع أحداث الغرفة
        // 🎮 Theniet Games — ⭐ ملف اللاعب (نيفو/فوز/خسارة + 👑 أفضل 3 داعمين) + 👁️ المشاهدة الحيّة
        if (path === '/api/games/profile' && req.method === 'GET') return await gameProfileGet(req, env, url);
        if (path === '/api/games/result' && req.method === 'POST') return await gameResultPost(req, env);
        if (path === '/api/games/privacy' && req.method === 'POST') return await gamePrivacySet(req, env);
        if (path === '/api/games/spectate' && req.method === 'POST') return await gameSpectate(req, env);
        // 🎙️ الغرف الصوتية المباشرة: مقاعد 8 + مايك WebRTC + يوتيوب + ألعاب تحدّي + هدايا + تبليغ
        if (path === '/api/voice/rooms' && req.method === 'GET') return await voiceRoomsList(req, env, url);
        if (path === '/api/voice/create' && req.method === 'POST') return await voiceRoomCreate(req, env);
        if (path === '/api/voice/join' && req.method === 'POST') return await voiceRoomJoin(req, env);
        if (path === '/api/voice/leave' && req.method === 'POST') return await voiceRoomLeave(req, env);
        if (path === '/api/voice/state' && req.method === 'GET') return await voiceRoomState(req, env, url);
        if (path === '/api/voice/seat' && req.method === 'POST') return await voiceSeatSet(req, env);
        if (path === '/api/voice/stage' && req.method === 'POST') return await voiceStageSet(req, env);
        if (path === '/api/voice/msg' && req.method === 'POST') return await voiceMsgPost(req, env);
        if (path === '/api/voice/msgs' && req.method === 'GET') return await voiceMsgGet(req, env, url);
        if (path === '/api/voice/report' && req.method === 'POST') return await voiceRoomReport(req, env);
        // 💌 بطاقات الدعوة الذكية التفاعلية: إنشاء · عرض عام · دعواتي · قائمة الضيوف · 🎟️ تأكيد الحضور
        if (path === '/api/invite/create' && req.method === 'POST') return await invitationCreate(req, env);
        if (path === '/api/invite/view' && req.method === 'GET') return await invitationView(req, env, url);
        if (path === '/api/invite/mine' && req.method === 'GET') return await invitationMine(req, env, url);
        if (path === '/api/invite/guests' && req.method === 'GET') return await invitationGuests(req, env, url);
        if (path === '/api/invite/rsvp' && req.method === 'POST') return await invitationRsvp(req, env);
        if (path === '/api/users/report' && req.method === 'POST') return await userReportCreate(req, env);
        if (path === '/api/user-avatar' && req.method === 'GET') return await userAvatar(req, env, url);
        if (path === '/api/messages/threads' && req.method === 'GET') return await messagesThreads(req, env, url);   // 💬 سجل المحادثات
        if (path === '/api/users/discover' && req.method === 'GET') return await usersDiscover(req, env, url);        // 👥 فضاء زبائن ثنية الحد
        // 📞 المكالمات الصوتية المجانية (WebRTC)
        if (path === '/api/calls/start' && req.method === 'POST') return await callsStart(req, env);
        if (path === '/api/calls/poll' && req.method === 'GET') return await callsPoll(req, env, url);
        if (path === '/api/calls/signal' && req.method === 'POST') return await callsSignal(req, env);
        if (path === '/api/calls/end' && req.method === 'POST') return await callsEnd(req, env);
        // 💰 محفظة رصيد Go + 💸 التحويل إلى الأصدقاء
        if (path === '/api/users/balance' && req.method === 'GET') return await userBalance(req, env, url);
        if (path === '/api/users/transfer-balance' && req.method === 'POST') return await userTransferBalance(req, env);
        // 💎 محفظة المجوهرات (توقيع matene) + 🎁 صندوق الهدايا الـ7 + 👑 لوحة كبار الداعمين
        if (path === '/api/jewels/balance' && req.method === 'GET') return await jewelsBalance(req, env, url);
        if (path === '/api/jewels/ledger' && req.method === 'GET') return await jewelsLedgerGet(req, env, url);
        if (path === '/api/gifts/send' && req.method === 'POST') return await giftSend(req, env);
        if (path === '/api/gifts/top' && req.method === 'GET') return await giftsTop(req, env, url);
        // 💳🛡️ رواق الشحن والرصيد: باقات الشحن العامة + إرسال طلب شحن تلقائي للإدارة والمناوب
        if (path === '/api/topup/packages' && req.method === 'GET') return await topupPackagesGet(req, env);
        if (path === '/api/topup/request' && req.method === 'POST') return await topupRequestCreate(req, env);
        // 🧱 جدار المنشورات الشخصية + ❤️👍😂😢 التفاعلات + 💬 التعليقات + 🔁 المشاركة
        if (path === '/api/posts' && req.method === 'GET') return await postsFeed(req, env, url);
        if (path === '/api/posts/create' && req.method === 'POST') return await postCreate(req, env);
        if (path === '/api/posts/react' && req.method === 'POST') return await postReact(req, env);
        if (path === '/api/posts/comment' && req.method === 'POST') return await postCommentCreate(req, env);
        if (path === '/api/posts/sighting' && req.method === 'POST') return await postCommentCreate(req, env);   // 📍 بلاغ رؤية المفقود على الخريطة (نفس منطق التعليق — بلا تكرار دالة)
        if (path === '/api/posts/comments' && req.method === 'GET') return await postCommentsList(req, env, url);
        if (path === '/api/posts/delete' && req.method === 'POST') return await postDelete(req, env);
        // 🎁 هدايا المنشورات والفيديوهات + 💝 التبرع برصيد Go للمبادرة الخيرية
        if (path === '/api/posts/gift' && req.method === 'POST') return await postGiftSend(req, env);
        if (path === '/api/posts/gifts' && req.method === 'GET') return await postGiftsList(req, env, url);
        if (path === '/api/posts/donate' && req.method === 'POST') return await postDonate(req, env);
        // 🛡️ تبليغ عن منشور مخالف (يُرسل فوراً للمدير العام ومراقبي Theniet Go)
        if (path === '/api/posts/report' && req.method === 'POST') return await postReport(req, env);
        // 💵 تسليم نقدي / سحب رصيد Go بتصوير بطاقة التعريف (المدير العام أو محل شريك)
        if (path === '/api/wallet/cashout' && req.method === 'POST') return await walletCashout(req, env);
        if (path === '/api/wallet/cashout/lookup' && req.method === 'GET') return await walletCashoutLookup(req, env, url);
        // 💬 محادثة الزبون مع البائع/صاحب الإعلان (بلا كشف الأرقام) + 📥 صندوق وارد التجّار
        if (path === '/api/contact/send' && req.method === 'POST') return await contactSend(req, env);
        if (path === '/api/contact/thread' && req.method === 'GET') return await contactThread(req, env, url);
        if (path === '/api/contact/inbox' && req.method === 'GET') return await contactInbox(req, env, url);
        if (path === '/api/contact/media' && req.method === 'GET') return await contactMedia(req, env, url);
        // ⭐ المفضّلون (Favorites) — قائمة متبادلة زبون↔سائق/تاجر مع مؤشر 🟢 أونلاين
        if (path === '/api/favorites/add' && req.method === 'POST') return await favoritesAdd(req, env);
        if (path === '/api/favorites/list' && req.method === 'POST') return await favoritesList(req, env);
        if (path === '/api/favorites/remove' && req.method === 'POST') return await favoritesRemove(req, env);
        if (path === '/api/driver/message' && req.method === 'POST') return await customerToDriverMessage(req, env);
        // 🛍️🎁 هدايا المنتجات الحقيقية لصديق (بحث عن المنتجات + الشراء + القائمة + التفاصيل)
        if (path === '/api/gifts/products/search' && req.method === 'GET') return await giftProductSearch(req, env, url);
        if (path === '/api/gifts/product/send' && req.method === 'POST') return await productGiftSend(req, env);
        if (path === '/api/gifts/product/list' && req.method === 'GET') return await productGiftsList(req, env, url);
        if (path === '/api/gifts/product' && req.method === 'GET') return await productGiftGet(req, env, url);
        // 🔑 مستحقات matene + أكواد التسوية (للتاجر والسائق)
        if (path === '/api/partner/settlements' && req.method === 'POST') return await partnerSettlements(req, env);
        if (path === '/api/driver/settlements' && req.method === 'POST') return await driverSettlements(req, env);
      if (path === '/api/partner/topup' && req.method === 'POST') return await partnerGoRasidiTopup(req, env);
      if (path === '/api/partner/car' && req.method === 'POST') return await carPartner(req, env);
      if (path === '/api/partner/car/toggle' && req.method === 'POST') return await carPartnerToggle(req, env);
      if (path === '/api/partner/shop' && req.method === 'POST') return await shopPartner(req, env);
      if (path === '/api/partner/shop/profile' && req.method === 'POST') return await shopProfileSave(req, env);
      if (path === '/api/partner/shop/hold' && req.method === 'POST') return await shopHoldSave(req, env);
      if (path === '/api/partner/shop/custody' && req.method === 'POST') return await shopCustody(req, env);
      if (path === '/api/partner/shop/order-request' && req.method === 'POST') return await shopOrderRequest(req, env);
      if (path === '/api/partner/shop/promo' && req.method === 'POST') return await shopPromoSubmit(req, env);
      if (path === '/api/partner/shop/promo-sold' && req.method === 'POST') return await shopPromoMarkSold(req, env);
      if (path === '/api/partner/shop/vip-request' && req.method === 'POST') return await shopVipRequest(req, env);
      if (path === '/api/vip/catalog' && req.method === 'GET') return await listVipCatalog(env);
      if (path === '/api/vip/order' && req.method === 'POST') return await createVipOrder(req, env);
      // 👷 عمّال المناوبة الليلية (6 عمّال) — بلا حاجة لتوكن الإدارة
      if (path === '/api/worker/shift' && req.method === 'POST') return await workerShift(req, env);
      if (path === '/api/worker/dashboard' && req.method === 'POST') return await workerDashboard(req, env);
      if (path === '/api/worker/assign' && req.method === 'POST') return await workerAssign(req, env);
      if (path === '/api/on-duty' && req.method === 'GET') return await onDutyPublic(env);
      // 📱 الفحص الآلي لرقم الهاتف + محفظة «رصيد Go»
      if (path === '/api/phone-status' && req.method === 'POST') return await phoneStatus(req, env);
      // 🤝 التسجيل الذاتي «ادخل معنا» + بطاقة باقات الاشتراك وموقع مكتب Go
      if (path === '/api/onboard/options' && req.method === 'GET') return await onboardOptions(req, env);
      if (path === '/api/onboard' && req.method === 'POST') return await onboardSubmit(req, env);
      if (path === '/api/partner/self' && req.method === 'POST') return await selfPartner(req, env);
      // 🔑 استرجاع الكود المنسي: الشريك يكتب رقمه فتُنبَّه الإدارة فوراً
      if (path === '/api/partner/recover' && req.method === 'POST') return await partnerRecover(req, env);
      if (path === '/api/subs' && req.method === 'GET') return await subsPublic(req, env);
      // 🏪 المحلات العامة (الشارع + الإحداثيات + VIP) + تثبيت موقع المحل
      if (path === '/api/shops' && req.method === 'GET') return await shopsPublic(env);
      // 🏪 رواق المحلات: قسم «🔥 العروض الخاصة والتخفيضات» (كل العروض المعتمدة — الكأس الذهبية أولاً)
      if (path === '/api/shops/promos' && req.method === 'GET') return await shopsPromosPublic(req, env, url);
      if (path === '/api/partner/shop/location' && req.method === 'POST') return await shopLocationSave(req, env);
      // 🔍 «مالقيتش حاجتك؟ كوموندي ونجيبوهالك!» — طلبات الزبائن بالتخصص (عدد محلات كل تخصص + إرسال + عرض للمحل)
      if (path === '/api/shop-requests/specs' && req.method === 'GET') return await shopRequestSpecs(req, env);
      if (path === '/api/shop-requests' && req.method === 'POST') return await shopRequestCreate(req, env);
      if (path === '/api/partner/shop/requests' && req.method === 'POST') return await partnerShopRequests(req, env);
      if (path === '/api/partner/shop/requests/accept' && req.method === 'POST') return await partnerShopAccept(req, env);
      if (path === '/api/shop-request-photo' && req.method === 'GET') return await shopRequestPhoto(req, env, url);
      // 🛡️ منظومة «تقديم شكوى وحماية الزبون» — دليل المتعاملين الحيّ + إرسال الشكوى + صورة الدليل
      if (path === '/api/complaints/directory' && req.method === 'GET') return await complaintDirectory(req, env, url);
      if (path === '/api/complaints' && req.method === 'POST') return await complaintCreate(req, env);
      if (path === '/api/complaint-photo' && req.method === 'GET') return await complaintPhoto(req, env, url);
      if (path === '/api/report-photo' && req.method === 'GET') return await reportPhoto(req, env, url);
      // 🏪 المتجر الشخصي للبائع + 🧾 الكاشير وإدارة المخزون والطلبيات (لكل بائع: SHP-XXXX أو بائع رواق MKT-XXXX)
      if (path === '/api/partner/store' && req.method === 'POST') return await partnerStore(req, env);
      if (path === '/api/partner/store/product' && req.method === 'POST') return await partnerStoreProductSave(req, env);
      if (path === '/api/partner/store/product/delete' && req.method === 'POST') return await partnerStoreProductDelete(req, env);
      if (path === '/api/partner/pos/sale' && req.method === 'POST') return await partnerPosSale(req, env);
      if (path === '/api/partner/store/order' && req.method === 'POST') return await partnerStoreOrder(req, env);
      if (path === '/api/partner/gift/action' && req.method === 'POST') return await partnerGiftAction(req, env);   // 🎁 إرسال مع سائق التوصيل / تأكيد التسليم
      // 🎨 الشعار الشخصي + 🔑 تغيير كود الدخول + 📍 إلزامية الموقع (GPS)
      if (path === '/api/partner/logo' && req.method === 'POST') return await partnerLogoUpload(req, env);
      if (path === '/api/partner/change-code' && req.method === 'POST') return await partnerChangeCode(req, env);
      if (path === '/api/partner/location' && req.method === 'POST') return await partnerLocationSave(req, env);
      // 🏪 واجهة المتاجر العامة للزوار + المتجر الفردي + 🛒 كوموند الزائر
      if (path === '/api/sellers' && req.method === 'GET') return await sellersPublic(req, env, url);
      if (path === '/api/storefront' && req.method === 'GET') return await sellerStorefront(req, env, url);
      if (path === '/api/storefront/order' && req.method === 'POST') return await storefrontOrder(req, env);
      if (path === '/api/storefront-photo' && req.method === 'GET') return await storefrontPhoto(req, env, url);
      // ❤️ المنظومة التفاعلية: متابعة المحلات + متابَعاتي + الستوريات (24h) + جادور + الإشعارات الفورية
      if (path === '/api/shop/follow' && req.method === 'POST') return await shopFollow(req, env);
      if (path === '/api/shop/follow-status' && req.method === 'GET') return await shopFollowStatus(req, env, url);
      if (path === '/api/my/follows' && req.method === 'POST') return await myFollows(req, env);
      if (path === '/api/my/feed' && req.method === 'POST') return await followsFeed(req, env);
      if (path === '/api/stories' && req.method === 'GET') return await storiesPublic(req, env, url);
      if (path === '/api/partner/story' && req.method === 'POST') return await storyCreate(req, env);
      if (path === '/api/story/jadore' && req.method === 'POST') return await storyJadore(req, env);
      if (path === '/api/story-photo' && req.method === 'GET') return await storyPhoto(req, env, url);
      if (path === '/api/story/order' && req.method === 'POST') return await storyOrder(req, env);
      if (path === '/api/partner/notifications' && req.method === 'POST') return await partnerNotifications(req, env);
      if (path === '/api/partner/notifications/read' && req.method === 'POST') return await partnerNotificationsRead(req, env);
      if (path === '/api/partner/insights' && req.method === 'POST') return await partnerInsights(req, env);
      if (path === '/api/partner/reports' && req.method === 'POST') return await partnerReports(req, env);
      if (path === '/api/notifications' && req.method === 'GET') return await notificationsList(req, env, url);
      if (path === '/api/notifications/read' && req.method === 'POST') return await notificationsRead(req, env);
      // 🛠️ الحرفيون والمهنيون: القائمة العامة + بطاقة الحرفيّ + معرض الأعمال + الطلب بالخريطة + فضاء الحرفيّ + الصور
      if (path === '/api/artisans' && req.method === 'GET') return await artisansPublic(req, env, url);
      if (path === '/api/artisan' && req.method === 'GET') return await artisanDetail(req, env, url);
      if (path === '/api/artisan/register' && req.method === 'POST') return await artisanRegister(req, env);
      if (path === '/api/artisan/login' && req.method === 'POST') return await artisanLogin(req, env);
      if (path === '/api/artisan/profile' && req.method === 'POST') return await artisanProfileSave(req, env);
      if (path === '/api/artisan/work' && req.method === 'POST') return await artisanWorkAdd(req, env);
      if (path === '/api/artisan/work/delete' && req.method === 'POST') return await artisanWorkDelete(req, env);
      if (path === '/api/artisan/request' && req.method === 'POST') return await artisanRequestCreate(req, env);
      if (path === '/api/artisan/request/status' && req.method === 'POST') return await artisanRequestStatus(req, env);
      if (path === '/api/artisan/request/delay' && req.method === 'POST') return await artisanRequestDelay(req, env);
      if (path === '/api/artisan/pledge' && req.method === 'POST') return await artisanPledge(req, env);
      if (path === '/api/artisan/rate' && req.method === 'POST') return await artisanRate(req, env);
      if (path === '/api/artisan/logo-request' && req.method === 'POST') return await artisanLogoRequest(req, env);
      if (path === '/api/artisan-photo' && req.method === 'GET') return await artisanPhoto(req, env, url);
      // 💼 محفظة التجار C.Go (يدخل صاحب المحل بكود SHP-XXXX أو CGO-XXXX)
      if (path === '/api/partner/cgo' && req.method === 'POST') return await cgoPartner(req, env);
      // 💰 مندوب «رصيد Go» والتحصيل الأسبوعي
      if (path === '/api/agent/login' && req.method === 'POST') return await agentLogin(req, env);
      if (path === '/api/agent/shops' && req.method === 'POST') return await agentShops(req, env);
      if (path === '/api/agent/topup' && req.method === 'POST') return await agentTopup(req, env);
      if (path === '/api/agent/collect' && req.method === 'POST') return await agentCollect(req, env);
      // 📸 طلبات التصوير العامة (يرسلها الزبون/التاجر — إدارة المصوّر حصرية للوحة الإدارة)
      if (path === '/api/cameraman' && req.method === 'GET') return await cameramanPublic(env);
      if (path === '/api/cameraman/request' && req.method === 'POST') return await photoRequestCreate(req, env);
      if (path === '/api/photo-shop' && req.method === 'GET') return await photoShop(req, env, url);
      // 💊 الصيدلية المناوبة الليلة (PHM-XXXX)
      if (path === '/api/pharmacy/on-duty' && req.method === 'GET') return await pharmacyOnDuty(env);
      if (path === '/api/partner/pharmacy' && req.method === 'POST') return await pharmacyPartner(req, env);
      if (path === '/api/partner/pharmacy/location' && req.method === 'POST') return await pharmacyLocationSave(req, env);
      if (path === '/api/partner/pharmacy/shift' && req.method === 'POST') return await pharmacyShift(req, env);
      // 🚌 الحافلات وسيارات الأجرة الجماعية بين الولايات (BUS-XXXX)
      if (path === '/api/bus/live' && req.method === 'GET') return await busLive(env);
      if (path === '/api/partner/bus' && req.method === 'POST') return await busPartner(req, env);
      if (path === '/api/partner/bus/ready' && req.method === 'POST') return await busReady(req, env);
      if (path === '/api/partner/bus/status' && req.method === 'POST') return await busTripStatus(req, env);
      // 🌲 رحلات الحظيرة الوطنية المداد بالدور (Queue Lock) + ✈️ رواق الوكالات السياحية
      if (path === '/api/medad/trip' && req.method === 'GET') return await medadTripPublic(env);
      if (path === '/api/medad/trip/book' && req.method === 'POST') return await medadTripBook(req, env);
      if (path === '/api/agencies/trips' && req.method === 'GET') return await agencyTripsPublic(req, env, url);
      if (path === '/api/agency/book' && req.method === 'POST') return await agencyTripBook(req, env);
      if (path === '/api/photo-agency' && req.method === 'GET') return await agencyPhoto(req, env, url);
      if (path === '/api/partner/medad' && req.method === 'POST') return await medadTripPartner(req, env);
      if (path === '/api/partner/medad/launch' && req.method === 'POST') return await medadTripLaunch(req, env);
      if (path === '/api/partner/medad/status' && req.method === 'POST') return await medadTripStatus(req, env);
      if (path === '/api/partner/agency' && req.method === 'POST') return await agencyPartner(req, env);
      if (path === '/api/partner/agency/save' && req.method === 'POST') return await agencyTripSave(req, env);
      if (path === '/api/partner/agency/delete' && req.method === 'POST') return await agencyTripDelete(req, env);
      if (path.startsWith('/api/admin/') && !safeEq((req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), await adminToken(env))) throw bad('انتهت الجلسة', 401);
             if (path === '/api/admin/go-rasidi' && req.method === 'POST') return await adminTopupGoRasidi(req, env);
        
      if (path === '/api/admin/vip/resolve' && req.method === 'POST') return await resolveVipOrder(req, env);
      if (path === '/api/vip/me' && req.method === 'POST') return await vipCustomerMe(req, env);
      if (path === '/api/admin/vip-data' && req.method === 'GET') return await adminVipData(env);
      if (path === '/api/admin/partner' && req.method === 'POST') return await adminSavePartner(req, env);
      if (path === '/api/admin/vip-catalog' && req.method === 'POST') return await adminSaveCatalog(req, env);
      throw bad('مسار غير موجود', 404);
        
      }
      
        
      

    
      // الواجهة الثابتة
      // 👁️ عدّاد الزوار الحيّ: يُسجَّل كل دخول لصفحة HTML تلقائياً (بلا ملفات الأصول)
      // ملاحظة: الصفحة الرئيسية (/ أو /index.html) تُسجِّل زيارتها من الواجهة عبر POST /api/analytics/view
      //         لتفادي الاحتساب المزدوج؛ بقية الصفحات تُسجَّل هنا.
      const isIndexPath = (path === '/' || path === '/index.html');
      if (!isIndexPath && req.method === 'GET' && !path.startsWith('/api/') && (req.headers.get('accept') || '').includes('text/html')) {
        ctx.waitUntil(recordPageView(env, path));
      }
      // 💌 بطاقة الدعوة: حقن وسوم Open Graph الديناميكية ليظهر الرابط كبطاقة رسالة أنيقة في ماسنجر/واتساب/فيسبوك/سناب شات
      if (req.method === 'GET' && (path === '/invite.html' || path === '/invite')) {
        const og = await inviteOgResponse(req, env, url);
        if (og) return og;
      }
      const target = PAGES[path] ? new URL(PAGES[path], url) : url;
      return await env.ASSETS.fetch(new Request(target, req));
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, ...(e.blocked ? { blocked: true, reason: e.reason || '' } : {}) }, e.status);
      console.log('unhandled', e.stack || e.message);
      return json({ error: 'خطأ داخلي في الخادم' }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      const t = now(), { hour: h } = algiers(t), m = new Date(t * 1000).getUTCMinutes();
      // 🛡️ كل دقيقة: تحويل الطلبات التي انتهت دقيقة أسبقية المدير العام (60 ثانية) إلى العامل المناوب
      try { await adminPrioritySweep(env); } catch (e) { console.log('cron adminPrioritySweep', e.message); }
      // ⏳ كل دقيقة: إلغاء الحجوزات العادية (نقداً) المنتهية مهلتها + إعادة السلعة متاحة تلقائياً
      try { await promoHoldSweep(env); } catch (e) { console.log('cron promoHoldSweep', e.message); }
      // ⏱/💼 كل دقيقة: قاعدة الـ30 دقيقة لسيارات الأجرة عبر الولايات (إسناد تلقائي + تحويل عند انتهاء مهلة شحن C.Go)
      try { await taxiDispatchSweep(env); } catch (e) { console.log('cron taxiDispatchSweep', e.message); }
      // 🎯 كل دقيقة: قاعدة مراقبة جدّية المريض — إلغاء أدوار من غادر صفحة المتابعة > 15 ثانية أو انتهى عدّاد دقيقته دون ضغط الزرّ
      try { await clinicSweepAll(env); } catch (e) { console.log('cron clinicSweepAll', e.message); }
      // 🛡️ كل دقيقة: رقابة انضباط المشرفين — تسجيل «الخروج/التأخر عن الرد» + التجميد التلقائي عند تجاوز الحدّ
      try { await supervisorDisciplineSweep(env); } catch (e) { console.log('cron supervisorSweep', e.message); }
      // ❄️ كل دقيقة: إجبارية الـ GPS — تجميد تلقائي لكل سائق «أونلاين» توقّف عن إرسال إحداثياته الحيّة وإخفاؤه من الرادار
      try { await gpsFreezeSweep(env); } catch (e) { console.log('cron gpsFreezeSweep', e.message); }
      // ⏳ كل دقيقة: إعادة سيارات الكراء التي انتهى وقت عودتها تلقائياً إلى 🟢 متاحة (وتصفير العدّاد)
      try { await env.DB.prepare("UPDATE properties SET available=1, return_at=NULL WHERE kind='car_rent' AND available=0 AND return_at IS NOT NULL AND return_at<=?").bind(t).run(); } catch (e) { console.log('cron carReturn', e.message); }
      // كل 15 دقيقة: تذكيرات استرجاع البلايستيشن (قبل 30 دقيقة + متأخرات)
      if (m % 15 === 0) { try { await psReturnReminders(env); } catch (e) { console.log('cron psReminders', e.message); } }
      // 🏛️ كل ساعة (الدقيقة 3): تحديث مخزون عروض التوظيف الرسمية في الجزائر (ANEM · Wassit · DGFP) في D1
      if (m === 3) { try { await refreshOfficialJobs(env); } catch (e) { console.log('cron jobsOfficial', e.message); } }
      // 23:00–23:15 بتوقيت الجزائر: تجميد مستحقات الإدارة
      if (h === 23 && m < 15) { try { await freezeDues(env); } catch (e) { console.log('cron freezeDues', e.message); } }
      // 23:30–23:45 بتوقيت الجزائر: تقرير فريق الإدارة (بلا حصة المدير)
      if (h === 23 && m >= 30 && m < 45 && m % 15 === 0) { try { await staffNightlyReport(env); } catch (e) { console.log('cron staffReport', e.message); } }
    })());
  }
};

