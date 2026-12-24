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
  if (!r.ok) { const e = new Error(d.error || 'حدث خطأ'); e.status = r.status; throw e; }
  return d;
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
