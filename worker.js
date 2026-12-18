// =====================================================================
//  توصيل ثنية الحد v2 — Cloudflare Worker (D1 + Telegram + Static Assets)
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
  'taxi_base', 'taxi_per_km', 'seat_base', 'seat_per_km'];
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

function hex(bytes) { return [...bytes].map(b => b.toString(16).padStart(2, '0')).join(''); }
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
  return out;
}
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
  L.push(`👤 ${esc(o.customer_name)}`);
  L.push(`📞 ${intl(o.customer_phone)}`);
  if (o.service === 'seat') L.push(`💺 عدد المقاعد: ${o.seats}`);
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
  let data, photo = null;
  const ct = req.headers.get('content-type') || '';
  try {
    if (ct.includes('multipart/form-data')) {
      const fd = await req.formData();
      data = JSON.parse(fd.get('data') || '{}');
      const f = fd.get('photo');
      if (f && typeof f === 'object' && f.size) photo = f;
    } else data = await req.json();
  } catch { throw bad('بيانات غير صالحة'); }
  if (photo) {
    if (!String(photo.type).startsWith('image/')) throw bad('الملف المرفق ليس صورة');
    if (photo.size > MAX_PHOTO) throw bad('الصورة كبيرة جداً');
  }

  const service = data.service;
  if (!SERVICES[service]) throw bad('نوع الخدمة غير صالح');
  const phone = normPhone(data.phone);
  if (!phone) throw bad('رقم الهاتف غير صالح');
  const name = String(data.name || '').trim().slice(0, 60);
  if (name.length < 2) throw bad('اكتب اسمك');
  const note = String(data.note || '').trim().slice(0, 1000);
  const seats = service === 'seat' ? Math.min(4, Math.max(1, Math.floor(num(data.seats, 1)))) : 1;
  const itemsIn = service === 'delivery' ? Math.floor(num(data.items_total)) : 0;
  if (itemsIn < 0 || itemsIn > 1e7) throw bad('قيمة المنتجات غير صالحة');

  const S = await getSettings(env);
  const hoods = new Map((await loadHoods(env)).map(h => [h.id, h]));
  const two = TWO_POINT.has(service);
  const drop = resolvePoint(data.drop, hoods, true, two ? 'نقطة التسليم / الوجهة' : 'موقعك');
  const pickup = resolvePoint(data.pickup, hoods, two, 'نقطة الاستلام / الانطلاق');
  const pickupLabel = two ? pickup.label : String(data.pickup_label || '').trim().slice(0, 80) || null;

  const fee_base = baseFee(S, service, pickup, drop, seats);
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

  // سجل الزبائن: نحفظ نقطة الزبون الأساسية (التسليم في التوصيل العادي، والانطلاق في غيره)
  const me = service === 'delivery' ? drop : pickup;
  await env.DB.prepare(
    `INSERT INTO customers(phone,name,neighborhood_id,last_lat,last_lng,orders_count,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?)
     ON CONFLICT(phone) DO UPDATE SET name=excluded.name, neighborhood_id=excluded.neighborhood_id,
       last_lat=excluded.last_lat, last_lng=excluded.last_lng, orders_count=orders_count+1, updated_at=excluded.updated_at`)
    .bind(phone, name, me.hood_id, me.lat, me.lng, ts, ts).run();
  await ev(env, id, 'customer', 'created', service);

  let o = await getOrder(env, code);
  const base = siteBase(env, S, req);
  let tgOk = false;
  if (await tgConfigured(env)) {
    try {
      const r = await sendOrderToTelegram(env, o, S, base, photo);
      await env.DB.prepare('UPDATE orders SET tg_message_id=?, photo_file_id=?, tg_has_photo=?, tg_ok=1 WHERE id=?').bind(r.message_id, r.file_id, r.has_photo, id).run();
      tgOk = true;
      // بوت المدير العام: نسخة رقابية بأرقام كاملة لكل طلب جديد
      await botSend(env, 'admin', `🆕 <b>طلب جديد ${esc(code)}</b> — ${SERVICES[service]}\n👤 ${esc(name)} — ${intl(phone)}\n💰 الإجمالي: ${money(t.total)}\n🔗 ${trackUrl(base, o)}`);
      // بوت السائقين: نسخة العمل بأرقام مقنّعة (06••••••90)
      await botSend(env, 'drivers', driversText(`🛵 <b>طلبية جاهزة ${esc(code)}</b> — ${SERVICES[service]}\n📍 ${esc(drop.label || 'ثنية الحد')}\n💰 الأجرة: ${money(t.fee)}\n📞 الزبون: ${maskDz(phone)}\n🔗 ${trackUrl(base, o)}`));
    } catch (e) {
      console.log('sendOrderToTelegram failed', e.message);
      await ev(env, id, 'system', 'telegram_failed', e.message.slice(0, 200));
    }
  }
  return json({ ok: true, code, k: o.track_token, track_url: trackUrl(base, o), total: t.total, fee: t.fee, free_delivery: !!t.free_delivery, telegram: tgOk });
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
  const adminChat = String(env.TELEGRAM_CHAT_ID || '');
  const S = await getSettings(env), base = siteBase(env, S, req);

  if (u.callback_query) {
    const cq = u.callback_query;
    if (String(cq.message?.chat?.id) !== adminChat) { await tg(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'غير مصرح', show_alert: true }); return; }
    const [kind, code, arg] = String(cq.data || '').split(':');
    const o = await getOrder(env, code);
    if (!o) { await tg(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'الطلب غير موجود' }); return; }
    const who = cq.from?.first_name || 'telegram';
    if (kind === 's' && ['accepted', 'on_the_way', 'delivered', 'cancelled'].includes(arg)) {
      const n = await setStatus(env, o, arg, 'telegram:' + who);
      if (arg === 'accepted') ctx.waitUntil(bermanosCredit(env, 'telegram:' + who, o.code));
      await tg(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: STATUS_AR[arg] });
      await refreshTg(env, n, S, base);
    } else if (kind === 'a') {
      await tg(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'أرسل صورة البديل كرد' });
      await notifyTg(env, o, `⚠️ <b>اقتراح بديل للطلب ${esc(o.code)}</b>\nردّ على <u>هذه الرسالة أو رسالة الطلب</u> بصورة المنتج البديل، واكتب في وصف الصورة:\n<code>اسم البديل - السعر الجديد للمنتجات</code>\nمثال: <code>حليب بديل 500 غ - 2600</code>`);
    } else await tg(env, 'answerCallbackQuery', { callback_query_id: cq.id });
    return;
  }

  const m = u.message;
  if (m && String(m.chat?.id) === adminChat && m.photo && m.reply_to_message) {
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
  const S = await getSettings(env), base = siteBase(env, S, req);
  const fresh = await getOrder(env, o.code);
  await refreshTg(env, fresh, S, base);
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
            pickup_lat, pickup_lng, pickup_label, drop_lat, drop_lng, drop_label, note, driver_lat, driver_lng, created_at`;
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
    note: o.note, fee: feeOf(o), share: Math.round(feeOf(o) * DRIVER_SHARE), driver_loc: o.driver_lat != null ? { lat: o.driver_lat, lng: o.driver_lng } : null });
  const earned = done.reduce((s, o) => s + feeOf(o) * DRIVER_SHARE, 0);
  const dues = done.reduce((s, o) => s + feeOf(o) * (1 - DRIVER_SHARE), 0);
  const rate = (await env.DB.prepare(
    'SELECT AVG((manners + speed) / 2.0) AS avg FROM driver_ratings WHERE driver_id=?').bind(d.id).first()).avg;
  return json({
    ok: true, name: d.name, today,
    summary: { done_count: done.length, earned_dzd: Math.round(earned), dues_dzd: Math.round(dues), rating: rate ? Math.round(rate * 10) / 10 : null },
    active_orders: active.map(pub),
    done_orders: done.slice(0, 20).map(pub)
  });
}

// تحديث موقع السائق الحيّ (كل 10 ثوانٍ من هاتفه) — للطلبية الجارية فقط
async function driverLocate(req, env) {
  const b = await req.json().catch(() => ({}));
  const d = await driverByPin(req, env, b.pin);
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) throw bad('إحداثيات غير صالحة');
  const t = now();
  await env.DB.prepare(
    `UPDATE orders SET driver_lat=?, driver_lng=?, driver_loc_at=? WHERE assigned_driver_id=? AND status='on_the_way'`)
    .bind(lat, lng, t, d.id).run();
  return json({ ok: true });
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
  if (await tgConfigured(env)) {
    await tg(env, 'sendMessage', {
      chat_id: env.TELEGRAM_CHAT_ID, parse_mode: 'HTML',
      text: `🏁 <b>السائق ${esc(d.name)} سلّم الطلب ${esc(n.code)} واستلم المبلغ</b>\\n💰 الإجمالي: ${money(totals(n, S).total)}`
    }).catch(() => {});
  }
  return json({ ok: true, order: publicOrder(n, S, true) });
}

// =====================================================================
//  الخدمات الموحّدة: 🎮 بلاي ستيشن · 🏠 عقارات وسيارات · 💳 محفظة Go
// =====================================================================
const REF = {
  ps: () => 'PS-' + randHex(4).toUpperCase(),
  mtn: () => 'MTN-' + (1000 + Math.floor(Math.random() * 9000)),
  go: () => 'GO-' + String(Math.floor(100000 + Math.random() * 900000))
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
  const hours = Math.min(6, Math.max(1, Math.floor(num(b.hours, 1))));
  const game = String(b.game || '').trim().slice(0, 60) || null;
  const c = await env.DB.prepare('SELECT * FROM ps_consoles WHERE id=? AND status=\'available\'').bind(Number(b.console_id)).first();
  if (!c) throw bad('اختر جهازاً متوفراً', 409);
  const total = c.price_hour * hours;
  const ref = REF.ps();
  const r = await env.DB.prepare(
    `INSERT INTO ps_bookings(ref,console_id,customer_name,customer_phone,game,hours,total,created_at) VALUES(?,?,?,?,?,?,?,?)`)
    .bind(ref, c.id, name, phone, game, hours, total, now()).run();
  await env.DB.prepare(`UPDATE ps_consoles SET status='busy' WHERE id=?`).bind(c.id).run();
  if (await tgConfigured(env)) {
    await botSend(env, 'ps', `🎮 <b>حجز بلاي ستيشن ${esc(ref)}</b>\n🕹 الجهاز: ${esc(c.label)}\n👤 ${esc(name)} — ${intl(phone)}\n⏱ ${hours} سا — 💰 ${money(total)}${game ? '\n🎮 اللعبة: ' + esc(game) : ''}`);
  }
  return json({
    ok: true, ref, total, hours, console: c.label, game,
    receipt: { ref, name, phone, device: c.label, hours, total, game, serial: 'MTN-PS-' + r.meta.last_row_id, created_at: now() }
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

// ---------- 🏠 عقارات وسيارات ----------
const PROP_KIND = { sale_home: '🏠 بيع سكن', rent_home: '🔑 كراء سكن', rent_shop: '🏪 كراء محل', car_rent: '🚗 كراء سيارة' };

async function propPublic(env) {
  const rows = (await env.DB.prepare('SELECT id,ref,kind,title,details,price,contact_phone,created_at FROM properties WHERE active=1 ORDER BY id DESC LIMIT 100').all()).results || [];
  return json({ properties: rows.map(p => ({ ...p, kind_ar: PROP_KIND[p.kind] || p.kind })) });
}

async function propRequest(req, env) {
  if (!(await limit(env, 'prq:' + ipOf(req), 6, 600))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim().slice(0, 60), phone = normPhone(b.phone), note = String(b.note || '').trim().slice(0, 300) || null;
  if (name.length < 2 || !phone) throw bad('اكتب اسمك ورقم هاتفك');
  const pid = b.property_id ? Number(b.property_id) : null;
  if (pid && !(await env.DB.prepare('SELECT 1 AS x FROM properties WHERE id=? AND active=1').bind(pid).first())) throw bad('الإعلان غير متوفر', 404);
  await env.DB.prepare('INSERT INTO property_requests(property_id,customer_name,phone,note,created_at) VALUES(?,?,?,?,?)').bind(pid, name, phone, note, now()).run();
  if (await tgConfigured(env)) {
    await tg(env, 'sendMessage', {
      chat_id: env.TELEGRAM_CHAT_ID, parse_mode: 'HTML',
      text: `🏠 <b>طلب معاينة عقار/سيارة</b>${pid ? '\n🏷 الإعلان: MTN-' + pid : ''}\n👤 ${esc(name)} — ${intl(phone)}${note ? '\n💬 ' + esc(note) : ''}`
    }).catch(() => {});
  }
  return json({ ok: true });
}

// ---------- 💳 محفظة رصيد Go ----------
async function goBalance(req, env) {
  if (!(await limit(env, 'gob:' + ipOf(req), 15, 300))) throw bad('محاولات كثيرة، حاول بعد قليل', 429);
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').trim().toUpperCase();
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
  if (!/^GO-\d{6}$/.test(code)) throw bad('اكتب رمز البطاقة بالشكل GO-XXXXXX');
  if (!phone) throw bad('رقم الهاتف غير صالح');
  if (amount < 100 || amount > 10000) throw bad('مبلغ الشحن بين 100 و 10000 دج');
  if (!(await env.DB.prepare('SELECT 1 AS x FROM go_cards WHERE code=? AND active=1').bind(code).first())) throw bad('البطاقة غير موجودة أو موقوفة', 404);
  await env.DB.prepare('INSERT INTO go_topup_requests(card_code,phone,amount_dzd,created_at) VALUES(?,?,?,?)').bind(code, phone, amount, now()).run();
  await botSend(env, 'admin', `💳 <b>طلب شحن رصيد Go</b>\n🎫 ${esc(code)}\n👤 ${intl(phone)}\n💰 المبلغ: ${money(amount)}`);
  await botSend(env, 'partners', `💳 <b>طلب شحن رصيد Go</b>\n🎫 ${esc(code)}\n👤 ${intl(phone)}\n💰 المبلغ: ${money(amount)}`);
  return json({ ok: true, message: 'تم تسجيل طلب شحنك — سيتصل بك المدير لتأكيده.' });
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
  const welcome = '✨ تم تأكيد حجزكم بنجاح مع منصة matene! نشكركم جزيل الشكر على حسن تعاملكم وتفاهمكم، ويسعدنا دائماً خدمتكم في ثنية الحد. نتمنى لكم رحلة مريحة وطريق السلامة إن شاء الله 🙏';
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
  const r = await env.DB.prepare('INSERT INTO supervisors(name,phone,created_at) VALUES(?,?,?)').bind(name, phone, now()).run();
  return json({ ok: true, id: r.meta.last_row_id }, 201);
}

async function supervisorDelete(env, id) {
  await env.DB.prepare('DELETE FROM supervisors WHERE id=?').bind(Number(id)).run();
  return json({ ok: true });
}

async function supervisorList(env) {
  const rows = (await env.DB.prepare('SELECT id,name,phone,active,created_at FROM supervisors ORDER BY id DESC').all()).results || [];
  return json({ supervisors: rows });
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

async function adminRoutes(req, env, url, path) {
  await requireAdmin(req, env);
  const method = req.method;
  let m;
  if (path === '/api/admin/orders' && method === 'GET') return adminOrders(req, env, url);
  if ((m = path.match(/^\/api\/admin\/orders\/([A-Za-z0-9-]+)$/)) && method === 'PATCH') return adminPatchOrder(req, env, m[1]);
  if ((m = path.match(/^\/api\/admin\/orders\/([A-Za-z0-9-]+)\/alt$/)) && method === 'POST') return adminAlt(req, env, m[1]);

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
      if (st.length) await env.DB.batch(st);
      return json({ ok: true, settings: await getSettings(env) });
    }
  }
  if (path === '/api/admin/customers' && method === 'GET') {
    const rows = (await env.DB.prepare(
      `SELECT c.*, n.name AS hood FROM customers c LEFT JOIN neighborhoods n ON n.id=c.neighborhood_id ORDER BY c.updated_at DESC LIMIT 300`).all()).results || [];
    return json({ customers: rows });
  }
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
    try { await tg(env, 'sendMessage', { chat_id: env.TELEGRAM_CHAT_ID, text: '✅ تم ربط بوت توصيل ثنية الحد بنجاح' }); test = true; } catch (e) { test = e.message; }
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
  if (path === '/api/admin/properties' && method === 'GET') {
    const props = (await env.DB.prepare('SELECT * FROM properties ORDER BY id DESC LIMIT 100').all()).results || [];
    const reqs = (await env.DB.prepare('SELECT * FROM property_requests ORDER BY id DESC LIMIT 60').all()).results || [];
    return json({ properties: props, requests: reqs });
  }
  if (path === '/api/admin/properties' && method === 'POST') {
    const b = await req.json().catch(() => ({}));
    const kind = b.kind, title = String(b.title || '').trim().slice(0, 100);
    if (!PROP_KIND[kind]) throw bad('نوع الإعلان غير صالح');
    if (!title) throw bad('اكتب عنوان الإعلان');
    const phone = normPhone(b.contact_phone); if (!phone) throw bad('هاتف التواصل غير صالح');
    const price = Math.floor(num(b.price, 0));
    const r = await env.DB.prepare('INSERT INTO properties(ref,kind,title,details,price,contact_phone,created_at) VALUES(?,?,?,?,?,?,?)')
      .bind('MTN-TMP-' + randHex(4), kind, title, String(b.details || '').trim().slice(0, 600) || null, price, phone, now()).run();
    const id = r.meta.last_row_id, ref = 'MTN-' + (1000 + id);
    await env.DB.prepare('UPDATE properties SET ref=? WHERE id=?').bind(ref, id).run();
    return json({ ok: true, id, ref }, 201);
  }
  if ((m = path.match(/^\/api\/admin\/properties\/(\d+)$/)) && method === 'DELETE') {
    await env.DB.prepare('UPDATE properties SET active=0 WHERE id=?').bind(Number(m[1])).run();
    return json({ ok: true });
  }
  if (path === '/api/admin/go' && method === 'GET') {
    const cards = (await env.DB.prepare('SELECT id, code, phone, balance_dzd, active, created_at FROM go_cards ORDER BY id DESC LIMIT 100').all()).results || [];
    const reqs = (await env.DB.prepare('SELECT * FROM go_topup_requests ORDER BY id DESC LIMIT 60').all()).results || [];
    const shops = (await env.DB.prepare('SELECT id, ref, name, area, quota_dzd, discount_pct, active FROM go_partners ORDER BY id DESC').all()).results || [];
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
    return json({ ok: true });
  }
  if (path === '/api/admin/supervisors' && method === 'GET') return supervisorList(env);
  if (path === '/api/admin/supervisors' && method === 'POST') return supervisorAdd(req, env);
  if ((m = path.match(/^\/api\/admin\/supervisors\/(\d+)$/)) && method === 'DELETE') return supervisorDelete(env, m[1]);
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
  if (path === '/api/admin/bermanos/announce' && method === 'POST') return json({ ok: true, open: await bermanosAnnounce(env, 'admin', null) });
  if (path === '/api/admin/bermanos/close' && method === 'POST') {
    await env.DB.prepare(`UPDATE bermanos_nights SET status='closed', closed_at=? WHERE status='open'`).bind(now()).run();
    return json({ ok: true });
  }
  if ((m = path.match(/^\/api\/admin\/night-pools\/bookings\/(\d+)\/(confirm|cancel)$/)) && method === 'POST')
    return m[2] === 'confirm' ? adminConfirmBooking(env, Number(m[1])) : adminCancelBooking(env, Number(m[1]));
  if ((m = path.match(/^\/api\/admin\/night-pools\/(\d+)\/dispatch$/)) && method === 'POST') return adminDispatchPool(req, env, Number(m[1]));
  throw bad('مسار غير موجود', 404);
}

// =====================================================================
//  حضور السائقين + التجميع الليلي  (إضافة — لا تمسّ تيليغرام ولا الـ Webhook)
//  سر إضافي مطلوب: DRIVER_PIN_SALT  (ملح ثابت لتجزئة أكواد السائقين SHA-256)
// =====================================================================
const DRIVER_ROLES = ['taxi', 'delivery', 'both'];
const ONLINE_TTL = 7200;                 // كل تفعيل "أونلاين" صالح ساعتين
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

const driverState = (d, t) => isLive(d, t)
  ? { is_online: true, active_service: d.active_service, online_until: d.online_until, seconds_left: d.online_until - t }
  : { is_online: false, active_service: null, online_until: null, seconds_left: 0 };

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
  const goOffline = () => DB.prepare('UPDATE drivers SET is_online=0, online_until=NULL, last_seen_at=? WHERE id=?').bind(t, d.id);

  if (action === 'start') {
    const service = String(b.service ?? '').trim() || d.role;           // بلا اختيار ⇒ دوره
    if (!DRIVER_ROLES.includes(service)) throw bad('الخدمة غير صالحة (taxi / delivery / both)');
    if (d.role !== 'both' && service !== d.role) throw bad('دورك لا يسمح بهذه الخدمة', 403);
    const until = t + ONLINE_TTL;
    if (live) {                                                          // أونلاين أصلاً: تغيير الخدمة + تمديد
      st.push(DB.prepare('UPDATE drivers SET active_service=?, online_until=?, last_seen_at=? WHERE id=?').bind(service, until, t, d.id));
      st.push(DB.prepare(`UPDATE driver_shifts SET service=? WHERE driver_id=? AND status='present' AND ended_at IS NULL`).bind(service, d.id));
    } else {
      st.push(closeStale());                                             // شفت قديم لم يُغلق
      st.push(DB.prepare(`INSERT INTO driver_shifts(driver_id,shift_date,service,status,started_at,note) VALUES(?,?,?,'present',?,?)`).bind(d.id, today, service, t, note));
      st.push(DB.prepare('UPDATE drivers SET is_online=1, active_service=?, online_until=?, last_seen_at=? WHERE id=?').bind(service, until, t, d.id));
    }
  } else if (action === 'renew') {
    if (!live) throw bad('انتهى تفعيلك أو لم تسجّل حضورك بعد — اضغط «حاضر وأونلاين»', 409);
    st.push(DB.prepare('UPDATE drivers SET online_until=?, last_seen_at=? WHERE id=?').bind(t + ONLINE_TTL, t, d.id));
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
       FROM drivers WHERE is_active = 1 AND is_online = 1 AND online_until > ?`).bind(t).first();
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
  const drivers = (await env.DB.prepare('SELECT id,name,phone,role,is_active,is_online,active_service,online_until,last_seen_at FROM drivers ORDER BY is_active DESC, name').all()).results || [];
  // سجل اليوم + أي شفت ما زال مفتوحاً (بدأ قبل منتصف الليل وما زال حاضراً) خلال آخر 24 ساعة
  const shifts = (await env.DB.prepare(
    `SELECT id,driver_id,shift_date,service,status,started_at,ended_at,note FROM driver_shifts
      WHERE shift_date=? OR (status='present' AND ended_at IS NULL AND started_at > ?) ORDER BY id`).bind(today, t - 86400).all()).results || [];
  return json({
    now: t, today,
    drivers: drivers.map(d => {
      const live = isLive(d, t);
      return {
        id: d.id, name: d.name, phone: d.phone, role: d.role, is_active: d.is_active,
        is_online: live,                                   // الحقيقي: is_active AND is_online AND online_until > الآن
        active_service: live ? d.active_service : null,
        minutes_left: live ? Math.ceil((d.online_until - t) / 60) : 0,
        last_seen_at: d.last_seen_at,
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
    ).bind(phone, amount, ref ? `go rasidi (${ref})` : 'go rasidi — محل matene', ref, ts));
  }
  await env.DB.batch(stmts);
  await botSend(env, 'admin', `💰 <b>شحن Go Rasidi (من الإدارة)</b>\n👤 ${esc(String(b.name || 'زبون').trim().slice(0, 60))} — ${intl(phone)}\n💵 المبلغ: ${money(amount)}${pin ? '\n🔑 تم تحديث كود الحساب' : ''}${ref ? '\n📄 المرجع: ' + esc(ref) : ''}`);
  return json({ ok: true, phone, added_dzd: amount, pin_updated: !!pinHash });
}

async function partnerGoRasidiTopup(req, env) {
  const b = await req.json().catch(() => ({}));
  const partnerId = Number(b.partner_id);
  if (!(await limit(env, `gp:${partnerId}:${ipOf(req)}`, 10, 300))) throw bad('محاولات كثيرة، انتظر قليلاً', 429);
  const p = await env.DB.prepare('SELECT id, name, pin_hash, quota_dzd, active FROM go_partners WHERE id=?').bind(partnerId).first();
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
  if (!take.meta.changes) throw bad('سقف المحل غير كافٍ — تواصل مع matene');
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
  if (!c || !c.pin_hash) throw bad('فعّل كود الحساب في محل matene أولاً', 403);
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
  const pinHash = await hmac(env.DRIVER_PIN_SALT, `partner:${newId}:${pin}`);
  await env.DB.prepare('UPDATE go_partners SET pin_hash=?, quota_dzd=? WHERE id=?').bind(pinHash, quota, newId).run();
  await botSend(env, 'admin', `🏪 <b>محل شريك جديد</b>\n🏷 ${esc(name)} — ${esc(String(b.area || '').trim().slice(0, 60))}\n💳 السقف الابتدائي: ${money(quota)}`);
  return json({ ok: true, id: newId }, 201);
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
  if (!c || !c.pin_hash) throw bad('الحساب غير مفعّل — راجع محل matene', 403);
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






const PAGES = { '/': '/index.html', '/track': '/track.html', '/admin': '/admin.html', '/order': '/order.html', '/driver': '/driver.html' };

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
              if (path.startsWith('/api/admin/') && !['/api/admin/login','/api/admin/go-rasidi','/api/admin/vip/resolve','/api/admin/vip-data','/api/admin/partner','/api/admin/vip-catalog'].includes(path)) return await adminRoutes(req, env, path);
                
        if (path === '/api/admin/login' && req.method === 'POST') {
          if (!(await limit(env, 'login:' + ipOf(req), 8, 600))) throw bad('محاولات كثيرة، انتظر 10 دقائق', 429);
          const b = await req.json().catch(() => ({}));
          if (!env.ADMIN_PASSWORD || !safeEq(b.password, env.ADMIN_PASSWORD)) throw bad('كلمة السر غير صحيحة', 401);
          return json({ token: await adminToken(env) });
        }
        if (path === '/api/config' && req.method === 'GET') {
          const S = await getSettings(env);
          const hoods = (await loadHoods(env)).map(h => ({ id: h.id, name: h.name, lat: h.lat, lng: h.lng, fee: h.fee }));
          return json({ neighborhoods: hoods, settings: S, currency: 'دج' });
        }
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
        if (path === '/api/photo' && req.method === 'GET') return await servePhoto(req, env, url);
        if (path === '/api/availability' && req.method === 'GET') return await availability(env);
        if (path === '/api/driver/shift' && req.method === 'POST') return await driverShift(req, env);
        if (path === '/api/driver/bermanos' && req.method === 'POST') return await driverJoinBermanos(req, env);
        if (path === '/api/driver/dashboard' && req.method === 'POST') return await driverDashboard(req, env);
        if (path === '/api/driver/locate' && req.method === 'POST') return await driverLocate(req, env);
        if (path === '/api/driver/deliver' && req.method === 'POST') return await driverDeliver(req, env);
        if (path === '/api/rate' && req.method === 'POST') return await customerRate(req, env);
        if (path === '/api/ps' && req.method === 'GET') return await psPublic(env);
        if (path === '/api/ps/book' && req.method === 'POST') return await psBook(req, env);
        if (path === '/api/ps/ask' && req.method === 'POST') return await psAsk(req, env);
        if (path === '/api/iw/routes' && req.method === 'GET') return await iwRoutesPublic(env);
        if (path === '/api/iw/book' && req.method === 'POST') return await iwBook(req, env);
        if (path === '/api/iw/partner' && req.method === 'POST') { const b = await req.json().catch(() => ({})); return await iwPartner(env, b.phone); }
        if (path === '/api/vtc/book' && req.method === 'POST') return await vtcBook(req, env);
        { const vm = path.match(/^\/api\/vtc\/track$/); if (vm && req.method === 'GET') return await vtcTrack(env, url.searchParams.get('ref')); }
        if (path === '/api/properties' && req.method === 'GET') return await propPublic(env);
        if (path === '/api/properties/request' && req.method === 'POST') return await propRequest(req, env);
        if (path === '/api/go/balance' && req.method === 'POST') return await goBalance(req, env);
        if (path === '/api/go/topup' && req.method === 'POST') return await goTopupRequest(req, env);
        if (path === '/api/night-pools' && req.method === 'GET') return await nightPoolsPublic(env);
        { const nm = path.match(/^\/api\/night-pools\/(\d+)\/book$/); if (nm && req.method === 'POST') return await bookNightPool(req, env, Number(nm[1])); }
      if (path === '/api/partner/topup' && req.method === 'POST') return await partnerGoRasidiTopup(req, env);
      if (path === '/api/vip/catalog' && req.method === 'GET') return await listVipCatalog(env);
      if (path === '/api/vip/order' && req.method === 'POST') return await createVipOrder(req, env);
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
      const target = PAGES[path] ? new URL(PAGES[path], url) : url;
      return await env.ASSETS.fetch(new Request(target, req));
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.log('unhandled', e.stack || e.message);
      return json({ error: 'خطأ داخلي في الخادم' }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      const t = now(), { hour: h } = algiers(t), m = new Date(t * 1000).getUTCMinutes();
      // كل 15 دقيقة: تذكيرات استرجاع البلايستيشن (قبل 30 دقيقة + متأخرات)
      try { await psReturnReminders(env); } catch (e) { console.log('cron psReminders', e.message); }
      // 23:00–23:15 بتوقيت الجزائر: تجميد مستحقات الإدارة
      if (h === 23 && m < 15) { try { await freezeDues(env); } catch (e) { console.log('cron freezeDues', e.message); } }
      // 23:30–23:45 بتوقيت الجزائر: تقرير فريق الإدارة (بلا حصة المدير)
      if (h === 23 && m >= 30 && m < 45) { try { await staffNightlyReport(env); } catch (e) { console.log('cron staffReport', e.message); } }
    })());
  }
};

