// ===== أدوات مشتركة =====
const $ = id => document.getElementById(id);
const el = (t, p = {}, ...c) => { const e = document.createElement(t); Object.assign(e, p); e.append(...c); return e; };
const API_ROOT = ((window.API_BASE || '').replace(/\/+$/, '')) + '/api/';
const money = n => Math.round(n || 0) + ' دج';
const SERVICES = { delivery: '🛵 توصيل عادي', parcel: '📦 توصيل طرود', taxi: '🚕 تاكسي', seat: '💺 حجز مقعد' };
const STATUS_AR = {
  pending: '⏳ قيد المراجعة', accepted: '✅ تم القبول', on_the_way: '🛵 السائق في الطريق', delivered: '🏁 تم التوصيل',
  cancelled: '❌ ملغى', alt_proposed: '⚠️ المنتج غير متوفر - تم اقتراح بديل',
  alt_approved: '✅ تمت الموافقة على البديل - جاري التوصيل', alt_rejected: '🚫 رفض الزبون البديل'
};
async function api(path, o = {}) {
  const h = {}; let body = o.body;
  if (o.token) h.authorization = 'Bearer ' + o.token;
  if (o.json !== undefined) { h['content-type'] = 'application/json'; body = JSON.stringify(o.json); }
  let r;
  try { r = await fetch(API_ROOT + path, { method: o.method || (body ? 'POST' : 'GET'), headers: h, body }); }
  catch { throw new Error('تعذّر الاتصال بالخادم، تحقق من الإنترنت'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(d.error || 'حدث خطأ'); e.status = r.status; e.data = d;
    if (d.blocked) { try { showBlockModal(d.reason || '', sectionFromPath(path)); } catch { } }
    throw e;
  }
  return d;
}
// ===== 🚫 الحظر الشامل (إخلاف الوعد): نافذة التوضيح / طلب إعادة القبول =====
function sectionFromPath(p) {
  const s = String(p || '');
  if (/vtc|taxi|iw\//.test(s)) return 'taxi';
  if (/ps\//.test(s)) return 'ps';
  if (/propert|prop/.test(s)) return 'estate';
  if (/market|promo/.test(s)) return 'market';
  if (/order/.test(s)) return 'delivery';
  return 'other';
}
function showBlockModal(reason, section) {
  if (document.getElementById('blk-ov')) return;
  const escH = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const ipt = 'width:100%;margin-top:7px;padding:11px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.35);color:#f4f4f0;font-family:inherit;font-size:15px;box-sizing:border-box';
  const ov = el('div', { id: 'blk-ov' });
  ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(5,8,7,.88);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:14px;font-family:Cairo,system-ui,sans-serif;direction:rtl';
  const card = el('div');
  card.style.cssText = 'width:100%;max-width:440px;max-height:92vh;overflow:auto;background:#141b27;border:1px solid #a33;border-radius:18px;padding:18px;color:#f4f4f0;box-shadow:0 18px 60px rgba(0,0,0,.5)';
  card.innerHTML =
    '<div style="font-size:19px;font-weight:900;color:#f87171;line-height:1.5">⛔ تم تقييد رقمك من الحجز في منصة Theniet Go</div>' +
    (reason ? '<div style="margin-top:10px;font-size:14px;color:#9aa8a0">سبب الحظر المسجّل من الإدارة: <b style="color:#f5d76e">' + escH(reason) + '</b></div>' : '') +
    '<div style="margin-top:16px;font-weight:800;color:#f5d76e">✍️ إرسال توضيح / طلب إعادة القبول للإدارة</div>' +
    '<input id="blk-phone" type="tel" inputmode="tel" placeholder="رقم هاتفك 05XXXXXXXX" style="' + ipt + ';direction:ltr;text-align:center">' +
    '<textarea id="blk-why" rows="3" placeholder="اكتب توضيحك للإدارة ليُعاد النظر في تقييد رقمك…" style="' + ipt + ';resize:vertical"></textarea>' +
    '<div id="blk-msg" style="font-size:13px;color:#9aa8a0;margin-top:8px;min-height:18px"></div>' +
    '<button id="blk-send" type="button" style="width:100%;margin-top:10px;padding:12px;border:0;border-radius:12px;font-weight:800;cursor:pointer;background:linear-gradient(135deg,#d4af37,#b8912a);color:#161206">📨 إرسال التوضيح للإدارة</button>' +
    '<button id="blk-close" type="button" style="width:100%;margin-top:8px;padding:11px;border:1px solid rgba(212,175,55,.3);border-radius:12px;font-weight:700;cursor:pointer;background:transparent;color:#f4f4f0">إغلاق</button>';
  ov.append(card); document.body.append(ov);
  const tel = document.querySelector('input[type=tel]');
  if (tel && tel.value) $('blk-phone').value = tel.value;
  $('blk-close').onclick = () => ov.remove();
  const msg = $('blk-msg');
  $('blk-send').onclick = async () => {
    const phone = $('blk-phone').value.trim(), why = $('blk-why').value.trim();
    if (!phone) { msg.style.color = '#f87171'; msg.textContent = '❌ اكتب رقم هاتفك'; return; }
    if (why.length < 5) { msg.style.color = '#f87171'; msg.textContent = '❌ اكتب توضيحك (5 أحرف على الأقل)'; return; }
    const btn = $('blk-send'); btn.disabled = true;
    msg.style.color = '#9aa8a0'; msg.textContent = '⏳ جارٍ الإرسال…';
    try {
      await api('appeals', { json: { phone, reason_text: why, section: section || 'other' } });
      msg.style.color = '#34d399'; msg.textContent = '✅ تم إرسال توضيحك للإدارة — سيراجعه المدير ويردّ على حالتك.';
      $('blk-why').value = '';
    } catch (e2) { msg.style.color = '#f87171'; msg.textContent = '❌ ' + e2.message; btn.disabled = false; }
  };
}
function normPhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('00213')) d = '0' + d.slice(5); else if (d.startsWith('213')) d = '0' + d.slice(3); else if (/^[567]\d{8}$/.test(d)) d = '0' + d;
  return /^0\d{8,9}$/.test(d) ? d : null;
}
// ضغط الصورة داخل المتصفح (Canvas) → Blob خفيف
function compressImage(file, max = 1280, q = 0.72) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => b ? res(b) : rej(new Error('تعذّر ضغط الصورة')), 'image/jpeg', q);
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('ملف الصورة غير صالح')); };
    im.src = url;
  });
}
// ===== التسعير (نفس منطق الخادم؛ الخادم هو المرجع النهائي) =====
function kmDist(a, b, S) {
  const R = 6371, r = x => x * Math.PI / 180, dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h)) * (S.road_factor || 1.3);
}
const r10 = n => Math.max(0, Math.round(n / 10) * 10);
function calcBaseFee(S, service, pickup, drop, seats) {
  if (service === 'delivery') return drop.fee != null ? drop.fee : r10(S.base_fee + S.per_km * kmDist({ lat: S.center_lat, lng: S.center_lng }, drop, S));
  const d = kmDist(pickup, drop, S);
  if (service === 'parcel') return r10(S.base_fee + S.per_km * d);
  if (service === 'taxi') return r10(S.taxi_base + S.taxi_per_km * d);
  return r10(S.seat_base + S.seat_per_km * d) * seats;
}
function calcTotals(o, S, items = o.items_total) {
  const free = o.service === 'delivery' && S.free_delivery_threshold > 0 && items >= S.free_delivery_threshold;
  const fee = o.fee_override != null ? o.fee_override : (free ? 0 : o.fee_base);
  return { items, free, fee, total: items + fee };
}
// ===== منتقي الموقع الهجين: GPS + قائمة الأحياء + تعديل الدبوس =====
class LocPicker {
  constructor(box, { title, hoods, center, onChange }) {
    this.hoods = hoods; this.onChange = onChange || (() => { }); this.st = { src: null, lat: null, lng: null, hood_id: null };
    box.classList.add('loc');
    this.title = el('h4', { textContent: title });
    this.gps = el('button', { type: 'button', className: 'btn blue', textContent: '📍 تحديد موقعي الحالي (GPS)', onclick: () => this.locate() });
    this.gps.style.width = '100%';
    this.sel = el('select', { 'aria-label': 'الحي' }, el('option', { value: '', textContent: hoods.length ? '— أو اختر حيّك / حومتك من القائمة —' : '(لا توجد أحياء مضافة بعد)' }),
      ...hoods.map(h => el('option', { value: h.id, textContent: h.name })));
    this.sel.onchange = () => this.pickHood(this.sel.value);
    this.hint = el('div', { className: 'hint', textContent: 'اضغط الزر، أو اختر حيّك، أو حرّك الدبوس على الخريطة' });
    this.mapEl = el('div', { className: 'mapbox' });
    box.append(this.title, this.gps, this.sel, this.hint, this.mapEl);
    this.map = L.map(this.mapEl).setView([center.lat, center.lng], 14);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { attribution: '&copy; Esri &mdash; OpenStreetMap', maxZoom: 19 }).addTo(this.map);
    this.map.on('click', e => this.apply(e.latlng.lat, e.latlng.lng, 'pin'));
    this.mk = null;
  }
  setTitle(t) { this.title.textContent = t; }
  refresh() { setTimeout(() => this.map.invalidateSize(), 60); }
  apply(lat, lng, src, hood_id = null, zoom = 16) {
    this.st = { src, lat, lng, hood_id };
    this.sel.value = src === 'hood' ? String(hood_id) : '';
    if (!this.mk) {
      this.mk = L.marker([lat, lng], { draggable: true }).addTo(this.map);
      this.mk.on('dragend', () => { const p = this.mk.getLatLng(); this.apply(p.lat, p.lng, 'pin', null, this.map.getZoom()); });
    } else this.mk.setLatLng([lat, lng]);
    this.map.setView([lat, lng], zoom);
    const h = hood_id != null ? this.hoods.find(x => x.id === Number(hood_id)) : null;
    this.say({ gps: '✔ تم تحديد موقعك عبر GPS', pin: '✔ تم تحديد الموقع على الخريطة', hood: '✔ تم اختيار الحي: ' + (h ? h.name : '') }[src], 'ok');
    this.onChange();
  }
  say(t, cls = '') { this.hint.textContent = t; this.hint.className = 'hint ' + cls; }
  pickHood(id) {
    if (!id) { this.st = { src: null, lat: null, lng: null, hood_id: null }; if (this.mk) { this.map.removeLayer(this.mk); this.mk = null; } this.say('اختر حيّك أو حدّد موقعك'); this.onChange(); return; }
    const h = this.hoods.find(x => x.id === Number(id)); if (h) this.apply(h.lat, h.lng, 'hood', h.id, 16);
  }
  locate() {
    if (!navigator.geolocation) return this.fallback('المتصفح لا يدعم GPS');
    this.say('⏳ جاري تحديد موقعك...'); this.gps.disabled = true;
    navigator.geolocation.getCurrentPosition(p => { this.gps.disabled = false; this.apply(p.coords.latitude, p.coords.longitude, 'gps'); },
      err => { this.gps.disabled = false; this.fallback(err && err.code === 1 ? 'لم تسمح بتحديد الموقع' : 'تعذّر تحديد موقعك (تأكد من تشغيل GPS)'); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  }
  fallback(why) {
    this.say('⚠️ ' + why + ' — اختر حيّك / حومتك من القائمة أو اضغط على الخريطة', 'warn');
    this.sel.classList.remove('pulse'); void this.sel.offsetWidth; this.sel.classList.add('pulse');
  }
  // من سجل الزبون
  fill(c) {
    if (c.neighborhood_id != null && this.hoods.some(h => h.id === c.neighborhood_id)) this.pickHood(String(c.neighborhood_id));
    else if (c.lat != null && c.lng != null) this.apply(c.lat, c.lng, 'pin');
  }
  clear() { this.st = { src: null, lat: null, lng: null, hood_id: null }; this.sel.value = ''; if (this.mk) { this.map.removeLayer(this.mk); this.mk = null; } this.say('اضغط الزر، أو اختر حيّك، أو حرّك الدبوس على الخريطة'); }
  isSet() { return this.st.lat != null; }
  // ما يُرسل إلى الخادم + ما يُستعمل لحساب السعر محلياً
  payload() { return this.st.hood_id != null ? { hood_id: this.st.hood_id } : { lat: this.st.lat, lng: this.st.lng }; }
  resolved() { const h = this.st.hood_id != null ? this.hoods.find(x => x.id === this.st.hood_id) : null; return { lat: this.st.lat, lng: this.st.lng, fee: h ? h.fee : null }; }
}

// ===== توفّر السائقين (أرقام حقيقية من الخادم فقط — بلا أي قيمة افتراضية) =====
const ZERO_MSG = 'لا يوجد سائق أونلاين الآن — ما نكذبوش عليك. تقدر تخلي طلبك، وأول سائق يدخل يردّ عليك.';
const minutesAgo = sec => Math.max(0, Math.floor((Date.now() / 1000 - sec) / 60));
const clock = sec => new Date(sec * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Algiers' });
function drawAvailability(box, d) {
  box.textContent = '';
  const ok = x => Number.isInteger(x) && x >= 0;
  if (!d || !ok(d.taxi_online) || !ok(d.delivery_online) || !Number.isFinite(d.updated_at)) { box.append(el('div', { className: 'msg', textContent: 'تعذّر جلب حالة السائقين الآن' })); return; }
  const row = (label, n) => el('div', { className: 'line' }, el('span', { textContent: label }), el('b', { className: n > 0 ? 'on-n' : 'off-n', textContent: n + ' أونلاين' }));
  box.append(el('h3', { textContent: '🟢 السائقون الآن' }), row('🛵 التوصيل', d.delivery_online), row('🚕 التاكسي', d.taxi_online));
  if (d.delivery_online === 0 || d.taxi_online === 0) {
    const who = d.delivery_online === 0 && d.taxi_online === 0 ? '' : (d.taxi_online === 0 ? '🚕 التاكسي: ' : '🛵 التوصيل: ');
    box.append(el('div', { className: 'zero-msg', textContent: who + ZERO_MSG }));
  }
  const m = minutesAgo(d.updated_at);
  box.append(el('div', { className: 'msg', style: 'font-size:12px;margin-bottom:0', textContent: m === 0 ? 'محدّث الآن' : `محدّث منذ ${m} دقيقة` }));
}
async function loadAvailability(box) {
  const run = async () => { try { drawAvailability(box, await api('availability')); } catch { drawAvailability(box, null); } };
  box.textContent = '⏳ جاري التحميل...';
  await run(); setInterval(run, 60000);
}

// ===== 🛒 السلة الموحّدة + 🔔 مركز إشعارات الزبون (متاحان في كافة الصفحات) =====
(function () {
  'use strict';
  if (window.__tgTopActions) return; window.__tgTopActions = true;
  const LS_CART = 'tg_cart_v1', LS_P = 'th_cust_phone', LS_N = 'th_cust_name';
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const readCart = () => { try { const a = JSON.parse(localStorage.getItem(LS_CART) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const saveCart = a => { try { localStorage.setItem(LS_CART, JSON.stringify(a)); } catch (e) { } };
  const custPhone = () => { try { return window.normPhone ? window.normPhone(localStorage.getItem(LS_P)) : null; } catch (e) { return null; } };
  const custName = () => { try { return (localStorage.getItem(LS_N) || '').trim(); } catch (e) { return ''; } };
  const moneyTxt = n => Math.round(n || 0) + ' دج';

  const CSS = `
  .tg-acts{display:inline-flex;gap:6px;align-items:center;margin-inline-start:auto;vertical-align:middle}
  .tg-ic{position:relative;background:rgba(212,175,55,.1);border:1px solid rgba(212,175,55,.35);border-radius:999px;width:36px;height:36px;display:flex;align-items:center;justify-content:center;font-size:18px;cursor:pointer;color:#f5d76e;padding:0;flex:0 0 auto}
  .tg-ic .bdg{position:absolute;top:-3px;right:-3px;background:#ef4444;color:#fff;border-radius:999px;font-size:10px;font-weight:800;min-width:17px;height:17px;line-height:17px;padding:0 4px;text-align:center;font-family:Cairo,system-ui,sans-serif}
  .tg-ic .bdg.hide{display:none}
  .tg-ic .tgi{width:20px;height:20px;display:block;pointer-events:none}
  .tg-sheet{position:fixed;inset:0;z-index:99998;background:rgba(5,8,7,.8);backdrop-filter:blur(5px);display:flex;align-items:flex-end;justify-content:center}
  .tg-sheet.hide{display:none}
  .tg-card{width:100%;max-width:520px;max-height:88vh;overflow:auto;background:#121a23;border:1px solid rgba(212,175,55,.35);border-bottom:0;border-radius:18px 18px 0 0;padding:16px;color:#f4f4f0;font-family:Cairo,system-ui,sans-serif;direction:rtl}
  .tg-card h3{margin:0 0 10px;font-size:17px;color:#f5d76e}
  .tg-x{float:left;background:none;border:0;color:#9aa8a0;font-size:22px;cursor:pointer}
  .tg-item{display:flex;gap:10px;align-items:center;border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:9px 10px;margin-bottom:8px}
  .tg-item .tgi-t{flex:1;min-width:0}
  .tg-item b{font-size:14px;display:block}
  .tg-item small{color:#9aa8a0;font-size:11.5px}
  .tg-q{display:flex;align-items:center;gap:6px}
  .tg-q button{width:26px;height:26px;border-radius:8px;border:1px solid rgba(212,175,55,.4);background:rgba(212,175,55,.12);color:#f5d76e;font-size:16px;font-weight:800;cursor:pointer;line-height:1}
  .tg-rm{background:none;border:0;color:#f87171;font-size:17px;cursor:pointer}
  .tg-fld{width:100%;box-sizing:border-box;margin-top:7px;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.35);color:#f4f4f0;font-family:inherit;font-size:15px}
  .tg-fld.hide{display:none}
  .tg-go{width:100%;margin-top:10px;padding:12px;border:0;border-radius:12px;font-weight:800;font-size:15px;cursor:pointer;background:linear-gradient(135deg,#d4af37,#b8912a);color:#161206}
  .tg-tot{display:flex;justify-content:space-between;font-weight:800;font-size:15px;margin:10px 0 2px;color:#f5d76e}
  .tg-empty{padding:18px;text-align:center;color:#9aa8a0;line-height:1.9}
  .tg-msg{font-size:13px;min-height:16px;margin-top:6px;color:#9aa8a0}
  .tg-flash{position:fixed;bottom:18px;left:50%;transform:translateX(-50%);background:#10241b;border:1px solid rgba(16,185,129,.5);color:#6ee7b7;padding:9px 16px;border-radius:999px;z-index:100000;font-family:Cairo,system-ui;font-size:13px;font-weight:700}`;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  function flash(t) { const d = document.createElement('div'); d.className = 'tg-flash'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 1800); }

  const CART = window.TGCart = {
    items: readCart,
    count() { return readCart().reduce((s, i) => s + (Number(i.qty) || 1), 0); },
    total() { return readCart().reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 1), 0); },
    add(it) {
      const a = readCart();
      const key = String(it.shop_code || '') + '|' + String(it.product_id != null ? it.product_id : (it.name || ''));
      const f = a.find(x => x._k === key);
      if (f) f.qty = Math.min(99, (Number(f.qty) || 1) + (Number(it.qty) || 1));
      else a.push(Object.assign({ qty: 1, fulfillment: 'pickup' }, it, { _k: key }));
      saveCart(a); paintCart(); flash('🛒 أُضيف إلى السلة');
    },
    setQty(k, q) { const a = readCart(); const f = a.find(x => x._k === k); if (f) f.qty = Math.max(1, Math.min(99, Number(q) || 1)); saveCart(a); paintCart(); renderCart(); },
    remove(k) { saveCart(readCart().filter(x => x._k !== k)); paintCart(); renderCart(); },
    clear() { saveCart([]); paintCart(); renderCart(); },
    open() { openSheet('cart'); },
    close() { closeSheet(); }
  };
  function paintCart() { const b = document.getElementById('tgCartBdg'); if (b) { const n = CART.count(); b.textContent = n > 99 ? '99+' : n; b.classList.toggle('hide', !n); } }

  function sheetEl() {
    let ov = document.getElementById('tgSheet');
    if (!ov) { ov = document.createElement('div'); ov.id = 'tgSheet'; ov.className = 'tg-sheet hide'; ov.innerHTML = '<div class="tg-card" id="tgSheetCard"></div>'; ov.addEventListener('click', e => { if (e.target === ov) closeSheet(); }); document.body.appendChild(ov); }
    return ov;
  }
  function closeSheet() { const o = document.getElementById('tgSheet'); if (o) o.classList.add('hide'); }
  function openSheet(kind) { sheetEl(); if (kind === 'cart') renderCart(); else renderNotes(); document.getElementById('tgSheet').classList.remove('hide'); }

  function renderCart() {
    const c = document.getElementById('tgSheetCard'); if (!c) return; const items = readCart();
    if (!items.length) {
      c.innerHTML = '<button class="tg-x" id="tgX">✕</button><h3>🛒 سلّة المشتريات الموحّدة</h3><div class="tg-empty">سلّتك فارغة — أضف منتجات من مختلف المحلات والرواقات لتظهر هنا.</div>';
      c.querySelector('#tgX').onclick = closeSheet; return;
    }
    const rows = items.map(i => `<div class="tg-item"><div class="tgi-t"><b>${esc(i.name || 'منتج')}</b><small>${esc(i.shop_name || '')} · ${moneyTxt(i.price)}</small></div><div class="tg-q"><button data-q="-" data-k="${esc(i._k)}">−</button><span>${Number(i.qty) || 1}</span><button data-q="+" data-k="${esc(i._k)}">+</button></div><button class="tg-rm" data-rm="${esc(i._k)}">🗑️</button></div>`).join('');
    c.innerHTML = '<button class="tg-x" id="tgX">✕</button><h3>🛒 سلّة المشتريات الموحّدة</h3>' + rows +
      '<div class="tg-tot"><span>الإجمالي</span><span>' + moneyTxt(CART.total()) + '</span></div>' +
      '<input class="tg-fld" id="tgName" placeholder="اسمك" value="' + esc(custName()) + '">' +
      '<input class="tg-fld" id="tgPhone" type="tel" inputmode="tel" placeholder="05XXXXXXXX" style="direction:ltr;text-align:center" value="' + esc(custPhone() || '') + '">' +
      '<select class="tg-fld" id="tgFul"><option value="pickup">🏪 استلام من المحل</option><option value="delivery">🛵 توصيل لباب الدار</option></select>' +
      '<input class="tg-fld hide" id="tgAddr" placeholder="الحي / عنوان التوصيل">' +
      '<button class="tg-go" id="tgCheckout">✅ إتمام الطلب</button>' +
      '<button class="tg-go" id="tgClear" style="background:transparent;color:#f87171;border:1px solid rgba(248,113,113,.4);margin-top:6px">🧹 إفراغ السلة</button>' +
      '<div class="tg-msg" id="tgMsg"></div>';
    c.querySelector('#tgX').onclick = closeSheet;
    c.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => CART.remove(b.dataset.rm));
    c.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const cur = (readCart().find(x => x._k === b.dataset.k) || {}).qty || 1; CART.setQty(b.dataset.k, cur + (b.dataset.q === '+' ? 1 : -1)); });
    const ful = c.querySelector('#tgFul'); ful.onchange = () => c.querySelector('#tgAddr').classList.toggle('hide', ful.value !== 'delivery');
    c.querySelector('#tgClear').onclick = () => CART.clear();
    c.querySelector('#tgCheckout').onclick = () => checkout(c);
  }

  async function checkout(c) {
    const items = readCart(); if (!items.length) return;
    const msg = c.querySelector('#tgMsg');
    const nm = c.querySelector('#tgName').value.trim();
    const ph = window.normPhone ? window.normPhone(c.querySelector('#tgPhone').value.trim()) : null;
    const ful = c.querySelector('#tgFul').value, addr = c.querySelector('#tgAddr').value.trim();
    const say = (t, col) => { msg.style.color = col || '#9aa8a0'; msg.textContent = t; };
    if (nm.length < 2) return say('❌ اكتب اسمك', '#f87171');
    if (!ph) return say('❌ رقم هاتف صحيح (05XXXXXXXX)', '#f87171');
    if (ful === 'delivery' && addr.length < 3) return say('❌ اكتب عنوان التوصيل', '#f87171');
    say('⏳ جارٍ إرسال طلبياتك…');
    const refs = [];
    try {
      for (const it of items) {
        const d = await api('storefront/order', { json: { code: it.shop_code, seller_kind: it.seller_kind || 'shop', product_id: it.product_id, qty: it.qty, customer_name: nm, phone: ph, fulfillment: ful, address: ful === 'delivery' ? addr : null, note: '' } });
        refs.push(d.ref || '');
      }
      try { localStorage.setItem(LS_P, ph); localStorage.setItem(LS_N, nm); } catch (e) { }
      CART.clear();
      c.innerHTML = '<button class="tg-x" id="tgX">✕</button><h3>✅ تم إرسال طلبياتك بنجاح</h3><div class="tg-empty">المراجع: ' + esc(refs.filter(Boolean).join('، ')) + '<br><br>تابعها من 🔔 مركز الإشعارات.</div>';
      c.querySelector('#tgX').onclick = closeSheet;
    } catch (e) { say('❌ ' + e.message, '#f87171'); }
  }

  // 🔔 مركز إشعارات الزبون
  async function loadNotes() {
    const ph = custPhone(); if (!ph) { const b0 = document.getElementById('tgBellBdg'); if (b0) b0.classList.add('hide'); return; }
    let d; try { d = await api('notifications?phone=' + encodeURIComponent(ph)); } catch (e) { return; }
    const b = document.getElementById('tgBellBdg'); if (b) { b.textContent = (d.unread || 0) > 99 ? '99+' : (d.unread || 0); b.classList.toggle('hide', !d.unread); }
    window.__tgNotes = d.items || [];
  }
  // 🔗 الرابط الدقيق للإشعار: رابط التتبّع المباشر (GPS) إن وُجد، وإلا حسب نوع الإشعار
  const nurl = n => (n && n.link) ? n.link : ((n && (n.kind === 'order' || n.kind === 'track' || n.kind === 'arrived')) ? '/track' : '/shops.html');
  function renderNotes() {
    const c = document.getElementById('tgSheetCard'); if (!c) return; const items = window.__tgNotes || [];
    c.innerHTML = '<button class="tg-x" id="tgX">✕</button><h3>🔔 مركز الإشعارات الذكي</h3>' +
      (items.length ? items.map(n => `<div class="tg-item" style="cursor:pointer" data-nurl="${esc(nurl(n))}"><div class="tgi-t"><b>${esc(n.title || '🔔 جديد')}</b><small>${esc(n.body || '')}</small></div></div>`).join('')
        : '<div class="tg-empty">🔔 لا إشعارات بعد — تابع المحلات أو أنشئ طلبية لتصلك التحديثات.</div>');
    c.querySelector('#tgX').onclick = closeSheet;
    c.querySelectorAll('[data-nurl]').forEach(x => x.onclick = () => { const ph = custPhone(); if (ph) api('notifications/read', { json: { phone: ph } }).catch(() => { }); if (x.dataset.nurl) location.href = x.dataset.nurl; });
  }
  async function openNotes() { await loadNotes(); openSheet('notes'); }

  // 🎨 أيقونات ذهبية فخمة (#D4AF37) بديل إيموجي السلة/الجرس في الهيدر
  const CART_SVG = '<svg class="tgi" viewBox="0 0 24 24" fill="none" stroke="#D4AF37" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/></svg>';
  const BELL_SVG = '<svg class="tgi" viewBox="0 0 24 24" fill="none" stroke="#D4AF37" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';

  function buildBtn(ico, badgeId) { const b = document.createElement('button'); b.type = 'button'; b.className = 'tg-ic'; b.innerHTML = ico + '<span class="bdg hide" id="' + badgeId + '">0</span>'; return b; }
  function init() {
    if (document.getElementById('tgCartBtn')) return;
    const socialBell = document.getElementById('socBellMount');
    if (socialBell) {
      const cartBtn = buildBtn(CART_SVG, 'tgCartBdg'); cartBtn.id = 'tgCartBtn'; cartBtn.style.width = '32px'; cartBtn.style.height = '32px';
      cartBtn.onclick = () => openSheet('cart');
      socialBell.appendChild(cartBtn);
      paintCart(); return;
    }
    const header = document.querySelector('header.top') || document.querySelector('header');
    const cluster = document.createElement('div'); cluster.className = 'tg-acts'; cluster.id = 'tgActs';
    const bellBtn = buildBtn(BELL_SVG, 'tgBellBdg'); bellBtn.id = 'tgBellBtn'; bellBtn.onclick = openNotes;
    const cartBtn = buildBtn(CART_SVG, 'tgCartBdg'); cartBtn.id = 'tgCartBtn'; cartBtn.onclick = () => openSheet('cart');
    cluster.append(bellBtn, cartBtn);
    (header || document.body).appendChild(cluster);
    paintCart(); loadNotes(); setInterval(loadNotes, 45000);
  }
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', init); else setTimeout(init, 0);
  window.addEventListener('load', init);
})();

// ============================================================
//  ⬇️ زرّ الهبوط العائم الشفاف (Floating Translucent Scroll-Down Button)
//  زرّ دائري أنيق شفاف مثبّت أسفل يسار الشاشة، عند الضغط عليه ينزل الصفحة
//  بسلاسة (450px) لتسهيل التصفّح بيد واحدة، ويختفي تلقائياً عند آخر الصفحة.
//  محميّ بالكامل: لا يعطّل أي ميزة، ويظهر فقط إن كانت الصفحة قابلة للتمرير.
// ============================================================
(function () {
  function thScrollDownInit() {
    if (document.getElementById('tgScrollDown')) return;
    if (!document.getElementById('tgScrollDownCss')) {
      var st = document.createElement('style'); st.id = 'tgScrollDownCss';
      st.textContent = '.tg-scrolldown{position:fixed;bottom:85px;left:14px;z-index:999;width:46px;height:46px;border-radius:50%;'
        + 'background:rgba(212,175,55,.22);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);'
        + 'border:1px solid rgba(212,175,55,.5);color:#f5d76e;font-size:20px;line-height:1;cursor:pointer;padding:0;'
        + 'display:flex;align-items:center;justify-content:center;box-shadow:0 6px 18px rgba(0,0,0,.3);'
        + 'transition:transform .18s ease,opacity .25s ease}'
        + '.tg-scrolldown:hover{transform:translateY(2px)}.tg-scrolldown:active{transform:scale(.94)}'
        + '.tg-scrolldown.hide{opacity:0;pointer-events:none;transform:translateY(8px)}';
      (document.head || document.documentElement).appendChild(st);
    }
    var b = document.createElement('button');
    b.type = 'button'; b.id = 'tgScrollDown'; b.className = 'tg-scrolldown';
    b.setAttribute('aria-label', 'النزول للأسفل'); b.title = 'انزل للأسفل'; b.textContent = '⬇️';
    (document.body || document.documentElement).appendChild(b);
    function pageH() { return Math.max(document.body.scrollHeight, document.documentElement.scrollHeight); }
    function atBottom() { return (window.scrollY || document.documentElement.scrollTop || 0) + window.innerHeight >= pageH() - 40; }
    function sync() { var canScroll = (pageH() - window.innerHeight) > 120; b.classList.toggle('hide', !canScroll || atBottom()); }
    b.addEventListener('click', function () { try { window.scrollBy({ top: 450, behavior: 'smooth' }); } catch (e) { window.scrollBy(0, 450); } setTimeout(sync, 550); });
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    setTimeout(sync, 400); setTimeout(sync, 1600);
  }
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', thScrollDownInit); else setTimeout(thScrollDownInit, 0);
  window.addEventListener('load', function () { setTimeout(thScrollDownInit, 0); });
})();

// ============================================================
//  💬 نظام «طلب تخفيض في السعر (التفاوض الذكي)» — زرّ الزبون المشترك
//  يُنشئ نافذة لإدخال الاسم والهاتف (يُجلبان تلقائياً من حساب الزبون) ثم يُرسل
//  الطلب إلى POST /api/price-request ليصل لصاحب المحل/البائع (بوابة partner.html).
//  الاستعمال: window.TGPriceAsk({ kind, ref_id, item_title, shop_name, seller_code, list_price })
// ============================================================
(function () {
  'use strict';
  if (window.TGPriceAsk) return;
  var LS_P = 'th_cust_phone', LS_N = 'th_cust_name';
  var lsGet = function (k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  var lsSet = function (k, v) { try { localStorage.setItem(k, v); } catch (e) { } };
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var CSS = '.tga-ov{position:fixed;inset:0;z-index:100002;background:rgba(5,8,7,.85);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:14px;direction:rtl;font-family:Cairo,system-ui,sans-serif}'
    + '.tga-card{width:100%;max-width:440px;max-height:92vh;overflow:auto;background:#141b27;border:1px solid rgba(212,175,55,.4);border-radius:18px;padding:18px;color:#f4f4f0;box-shadow:0 18px 60px rgba(0,0,0,.5)}'
    + '.tga-card h3{margin:0 0 6px;font-size:18px;color:#f5d76e}'
    + '.tga-item{font-size:13.5px;color:#cbd5c9;margin:8px 0;line-height:1.8}'
    + '.tga-fld{width:100%;box-sizing:border-box;margin-top:8px;padding:11px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.35);color:#f4f4f0;font-family:inherit;font-size:15px}'
    + '.tga-go{width:100%;margin-top:12px;padding:13px;border:0;border-radius:12px;font-weight:800;font-size:15px;cursor:pointer;background:linear-gradient(135deg,#d4af37,#b8912a);color:#161206}'
    + '.tga-dismiss{width:100%;margin-top:8px;padding:11px;border:1px solid rgba(212,175,55,.3);border-radius:12px;font-weight:700;cursor:pointer;background:transparent;color:#f4f4f0}'
    + '.tga-msg{font-size:13px;min-height:18px;margin-top:8px;color:#9aa8a0}';
  var ensureCss = function () { if (document.getElementById('tgaCss')) return; var s = document.createElement('style'); s.id = 'tgaCss'; s.textContent = CSS; (document.head || document.documentElement).appendChild(s); };
  var apiRoot = function () { return ((window.API_BASE || '').replace(/\/+$/, '')) + '/api/'; };
  window.TGPriceAsk = function (opts) {
    opts = opts || {};
    if (document.getElementById('tgaOv')) return;
    ensureCss();
    var ov = document.createElement('div'); ov.id = 'tgaOv'; ov.className = 'tga-ov';
    ov.innerHTML = '<div class="tga-card">'
      + '<h3>💬 ممكن تنقصلي في السعر؟</h3>'
      + '<div class="tga-item">أرسل طلب تخفيض إلى صاحب المحل/البائع حول:<br><b>' + esc(opts.item_title || 'هذا المنتج') + '</b>'
      + (opts.shop_name ? ' — 🏪 ' + esc(opts.shop_name) : '')
      + (opts.list_price ? '<br>السعر الحالي: <b>' + Math.round(opts.list_price) + ' دج</b>' : '') + '</div>'
      + '<input class="tga-fld" id="tgaName" placeholder="اسمك" value="' + esc(lsGet(LS_N)) + '">'
      + '<input class="tga-fld" id="tgaPhone" type="tel" inputmode="tel" placeholder="05XXXXXXXX — رقم هاتفك" style="direction:ltr;text-align:center" value="' + esc(lsGet(LS_P)) + '">'
      + '<div class="tga-msg" id="tgaMsg"></div>'
      + '<button class="tga-go" id="tgaSend" type="button">📨 إرسال طلب التخفيض للبائع</button>'
      + '<button class="tga-dismiss" id="tgaClose" type="button">إغلاق</button>'
      + '</div>';
    document.body.appendChild(ov);
    var msg = ov.querySelector('#tgaMsg');
    var close = function () { if (ov.parentNode) ov.parentNode.removeChild(ov); };
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('#tgaClose').onclick = close;
    ov.querySelector('#tgaSend').onclick = async function () {
      var nm = ov.querySelector('#tgaName').value.trim();
      var rawP = ov.querySelector('#tgaPhone').value.trim();
      var ph = window.normPhone ? window.normPhone(rawP) : String(rawP).replace(/\D/g, '');
      if (nm.length < 2) { msg.style.color = '#f87171'; msg.textContent = '❌ اكتب اسمك'; return; }
      if (!ph) { msg.style.color = '#f87171'; msg.textContent = '❌ رقم هاتف صحيح (05XXXXXXXX)'; return; }
      var btn = ov.querySelector('#tgaSend'); btn.disabled = true;
      msg.style.color = '#9aa8a0'; msg.textContent = '⏳ جارٍ إرسال طلبك للبائع…';
      try {
        var r = await fetch(apiRoot() + 'price-request', {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
            kind: opts.kind || 'shop', ref_id: opts.ref_id != null ? String(opts.ref_id) : null,
            item_title: opts.item_title || null, shop_name: opts.shop_name || null,
            seller_code: opts.seller_code || null, list_price: opts.list_price || 0,
            customer_name: nm, customer_phone: ph, note: opts.note || null
          })
        });
        var d = await r.json().catch(function () { return {}; });
        if (!r.ok) throw new Error(d.error || 'تعذّر الإرسال');
        lsSet(LS_P, ph); lsSet(LS_N, nm);
        msg.style.color = '#34d399'; msg.textContent = '✅ أُرسل طلبك لصاحب المحل/البائع — سيصلك إشعار 🔔 بالرد فوراً.';
        btn.style.display = 'none';
        setTimeout(close, 2300);
      } catch (e) { msg.style.color = '#f87171'; msg.textContent = '❌ ' + e.message; btn.disabled = false; }
    };
  };
})();

