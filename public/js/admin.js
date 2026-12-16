// ===== لوحة الإدارة =====
let TOKEN = ''; try { TOKEN = sessionStorage.getItem('th_admin') || ''; } catch { }
let BASE = location.origin, knownMax = 0, hmap = null, hmark = null, editingHood = null, SETS = null;
const A = (p, o = {}) => api('admin/' + p, { token: TOKEN, ...o }).catch(e => { if (e.status === 401) logout(); throw e; });
const jbody = (m, j) => ({ method: m, json: j });

function logout() { TOKEN = ''; try { sessionStorage.removeItem('th_admin'); } catch { } $('app').classList.add('hide'); $('logout').classList.add('hide'); $('login').classList.remove('hide'); clearInterval(timer); }
$('logout').onclick = e => { e.preventDefault(); logout(); };
$('lgo').onclick = async () => {
  try { const d = await api('admin/login', { json: { password: $('pw').value } }); TOKEN = d.token; try { sessionStorage.setItem('th_admin', TOKEN); } catch { } start(); }
  catch (e) { $('lerr').textContent = e.message; }
};
$('pw').onkeydown = e => { if (e.key === 'Enter') $('lgo').click(); };
let timer = null;
function start() {
  $('login').classList.add('hide'); $('app').classList.remove('hide'); $('logout').classList.remove('hide');
  clearInterval(timer); loadOrders(true); refreshDrivers(); loadBermanos();
  timer = setInterval(() => { loadOrders(false); refreshDrivers(); if (!$('t-night').classList.contains('hide') && !$('npools').querySelector('.dispres')) loadNight(); }, 8000);
}
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('main section').forEach(s => s.classList.toggle('hide', s.id !== 't-' + b.dataset.t));
  ({ hoods: loadHoods, settings: loadSettings, customers: loadCustomers, orders: () => loadOrders(true), drivers: refreshDrivers, night: () => { loadNight(); loadBermanos(); } })[b.dataset.t]();
});
Object.keys(STATUS_AR).forEach(k => $('fstatus').append(el('option', { value: k, textContent: STATUS_AR[k] })));
$('fstatus').onchange = $('reload').onclick = () => loadOrders(true);

// ---------- الطلبات ----------
function beep() { try { const c = new (window.AudioContext || window.webkitAudioContext)(), o = c.createOscillator(); o.connect(c.destination); o.frequency.value = 880; o.start(); o.stop(c.currentTime + .4); } catch { } }
const kv = (t, cls = '') => el('div', { className: 'kv ' + cls, textContent: t });
function waText(o) {
  return `مرحباً ${o.name} 👋\nطلبك رقم ${o.code} (${SERVICES[o.service].replace(/^\S+\s/, '')})\nالحالة: ${STATUS_AR[o.status]}\nالإجمالي: ${money(o.total)}\nتتبع طلبك مباشرة من هنا:\n${BASE}/track?id=${o.code}&k=${o.k}`;
}
const gm = p => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving`;
async function patch(code, body) { try { await A('orders/' + code, jbody('PATCH', body)); loadOrders(true); } catch (e) { alert('❌ ' + e.message); } }

function orderCard(o, fresh) {
  const card = el('div', { className: 'card ord' + (fresh ? ' new' : '') });
  const sel = el('select', { style: 'width:auto;margin:0' }, ...Object.keys(STATUS_AR).map(k => el('option', { value: k, textContent: STATUS_AR[k], selected: k === o.status })));
  sel.onchange = () => patch(o.code, { status: sel.value });
  card.append(el('div', { className: 'head' }, el('b', { textContent: `${o.code} — ${SERVICES[o.service]}` }), sel));
  if (!o.tg_ok) card.append(el('div', { className: 'warn-box', textContent: '⚠️ لم يصل هذا الطلب إلى تيليغرام — تحقق من إعدادات البوت' }));
  card.append(el('div', { className: 'kv' }, '👤 ' + o.name + ' — ', el('a', { href: 'tel:' + o.phone, textContent: o.phone })));
  if (o.pickup) card.append(kv('📍 من: ' + (o.pickup.label || 'إحداثيات GPS')));
  if (o.drop) card.append(kv('🏁 إلى: ' + (o.drop.label || 'إحداثيات GPS')));
  if (o.service === 'seat') card.append(kv('💺 المقاعد: ' + o.seats));
  if (o.note) card.append(kv('📝 ' + o.note, 'pre'));
  if (o.has_photo) card.append(el('a', { href: `${API_ROOT}photo?id=${o.code}&k=${o.k}&w=orig`, target: '_blank' }, el('img', { className: 'photo-prev', style: 'max-height:140px', src: `${API_ROOT}photo?id=${o.code}&k=${o.k}&w=orig` })));
  if (o.alt.state !== 'none') card.append(kv(`🔄 البديل: ${o.alt.name || ''}${o.alt.price != null ? ' — ' + money(o.alt.price) : ''} (${{ proposed: 'بانتظار الزبون', approved: 'وافق', rejected: 'رفض', withdrawn: 'سُحب' }[o.alt.state]})`, 'b'));
  card.append(kv(`💰 الإجمالي: ${money(o.total)}${o.free_delivery ? ' (توصيل مجاني 🎉)' : ''}${o.fee_overridden ? ' (توصيل معدّل يدوياً)' : ''}`, 'b'));
  // تعديل السعر
  const items = el('input', { type: 'number', min: 0, value: o.items_total, placeholder: 'المنتجات', style: 'margin:0' });
  const fee = el('input', { type: 'number', min: 0, value: o.fee_overridden ? o.fee : '', placeholder: 'توصيل يدوي (تلقائي: ' + o.fee_base + ')', style: 'margin:0' });
  card.append(el('div', { className: 'row', style: 'margin-top:6px' }, ...(o.service === 'delivery' ? [items] : []), fee,
    el('button', { type: 'button', className: 'btn sm green', textContent: '💾 حفظ السعر', onclick: () => patch(o.code, { ...(o.service === 'delivery' ? { items_total: items.value } : {}), fee_override: fee.value === '' ? null : fee.value }) }),
    el('button', { type: 'button', className: 'btn sm grey', textContent: 'توصيل تلقائي', onclick: () => patch(o.code, { fee_override: null }) }),
    el('button', { type: 'button', className: 'btn sm red', textContent: 'توصيل 0', onclick: () => patch(o.code, { fee_override: 0 }) })));
  // أزرار
  const acts = el('div', { className: 'acts' });
  if (o.pickup && o.service !== 'delivery') acts.append(el('a', { className: 'btn sm blue', target: '_blank', href: gm(o.pickup), textContent: '📍 1. الاستلام' }));
  if (o.drop) acts.append(el('a', { className: 'btn sm blue', target: '_blank', href: gm(o.drop), textContent: o.service === 'delivery' ? '🚀 توجيه نحو الزبون' : '🏁 2. التسليم' }));
  acts.append(el('a', { className: 'btn sm green', target: '_blank', href: `https://wa.me/213${o.phone.slice(1)}?text=${encodeURIComponent(waText(o))}`, textContent: '📲 رابط التتبع (واتساب)' }),
    el('a', { className: 'btn sm grey', target: '_blank', href: `/track?id=${o.code}&k=${o.k}`, textContent: '🔗 صفحة التتبع' }));
  if (['delivery', 'parcel'].includes(o.service) && !['delivered', 'cancelled'].includes(o.status))
    acts.append(el('button', { type: 'button', className: 'btn sm', textContent: '⚠️ غير متوفر - اقتراح بديل', onclick: () => altForm.classList.toggle('hide') }));
  card.append(acts);
  // نموذج البديل
  const altForm = el('div', { className: 'hide altform', style: 'margin-top:8px;border-top:1px dashed #cbd5e1;padding-top:8px' });
  const pic = el('input', { type: 'file', accept: 'image/*' }), an = el('input', { placeholder: 'اسم البديل (مثال: حليب 500غ)' }),
    ap = el('input', { type: 'number', min: 0, placeholder: 'السعر الجديد لمنتجات الطلب (يستبدل قيمة المنتجات الحالية)' }), anote = el('input', { placeholder: 'وصف / ملاحظة للزبون (اختياري)' });
  const go = el('button', { type: 'button', className: 'btn green', textContent: '📤 إرسال البديل للزبون' }), em = el('div', { className: 'msg err' });
  go.onclick = async () => {
    em.textContent = ''; if (!an.value.trim()) { em.textContent = 'اكتب اسم البديل'; return; }
    go.disabled = true;
    try {
      const fd = new FormData(); fd.append('name', an.value); fd.append('price', ap.value); fd.append('note', anote.value);
      if (pic.files[0]) fd.append('photo', await compressImage(pic.files[0]), 'alt.jpg');
      await A(`orders/${o.code}/alt`, { body: fd }); loadOrders(true);
    } catch (e) { em.textContent = '❌ ' + e.message; } go.disabled = false;
  };
  altForm.append(el('label', { className: 'l', textContent: '📷 صورة المنتج البديل المتوفر في المحل' }), pic, an, ap, anote, go, em);
  card.append(altForm);
  return card;
}
async function loadOrders(force) {
  const box = $('orders');
  if (!force && (box.contains(document.activeElement) || box.querySelector('.altform:not(.hide)'))) return;
  try {
    const st = $('fstatus').value, d = await A('orders' + (st ? '?status=' + st : '')); BASE = d.base;
    const max = d.orders.reduce((m, o) => { const n = Number(o.code.slice(3)); return n > m ? n : m; }, 0);
    const fresh = knownMax && max > knownMax; if (fresh) beep();
    const ids = new Set(d.orders.map(o => Number(o.code.slice(3))));
    box.textContent = '';
    if (!d.orders.length) box.append(el('div', { className: 'card msg', textContent: 'لا توجد طلبات' }));
    d.orders.forEach(o => box.append(orderCard(o, knownMax && Number(o.code.slice(3)) > knownMax)));
    knownMax = Math.max(knownMax, max);
  } catch (e) { if (force) box.textContent = '❌ ' + e.message; }
}

// ---------- الأحياء ----------
function hoodReset() { editingHood = null; ['hn', 'hlat', 'hlng', 'hfee', 'hsort'].forEach(i => $(i).value = ''); $('hact').checked = true; $('hform-t').textContent = '➕ إضافة حي / حومة'; $('hcancel').classList.add('hide'); $('herr').textContent = ''; if (hmark) { hmap.removeLayer(hmark); hmark = null; } }
$('hcancel').onclick = hoodReset;
function ensureHmap() {
  if (hmap) return;
  hmap = L.map('hmap').setView([35.8667, 2.0167], 14);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap', maxZoom: 19 }).addTo(hmap);
  hmap.on('click', e => setHpt(e.latlng.lat, e.latlng.lng));
}
function setHpt(lat, lng) { $('hlat').value = lat.toFixed(6); $('hlng').value = lng.toFixed(6); if (hmark) hmark.setLatLng([lat, lng]); else hmark = L.marker([lat, lng]).addTo(hmap); }
$('hsave').onclick = async () => {
  const body = { name: $('hn').value, lat: $('hlat').value, lng: $('hlng').value, fee: $('hfee').value, sort_order: $('hsort').value || 0, active: $('hact').checked ? 1 : 0 };
  try { await A(editingHood ? 'neighborhoods/' + editingHood : 'neighborhoods', jbody(editingHood ? 'PUT' : 'POST', body)); hoodReset(); loadHoods(); }
  catch (e) { $('herr').textContent = '❌ ' + e.message; }
};
async function loadHoods() {
  ensureHmap(); setTimeout(() => hmap.invalidateSize(), 80);
  try { const s = await A('settings'); hmap.setView([s.settings.center_lat, s.settings.center_lng], 14); } catch { }
  const d = await A('neighborhoods'), t = $('htable'); t.textContent = '';
  t.append(el('tr', {}, ...['الحي', 'السعر', 'الظهور', ''].map(x => el('th', { textContent: x }))));
  d.neighborhoods.forEach(h => t.append(el('tr', {}, el('td', { textContent: h.name }), el('td', { textContent: money(h.fee) }), el('td', { textContent: h.active ? '✅' : '🚫' }),
    el('td', {}, el('button', { className: 'btn sm blue', type: 'button', textContent: '✏️', onclick: () => { editingHood = h.id; $('hn').value = h.name; $('hfee').value = h.fee; $('hsort').value = h.sort_order; $('hact').checked = !!h.active; setHpt(h.lat, h.lng); hmap.setView([h.lat, h.lng], 16); $('hform-t').textContent = '✏️ تعديل: ' + h.name; $('hcancel').classList.remove('hide'); scrollTo(0, 0); } }), ' ',
      el('button', { className: 'btn sm red', type: 'button', textContent: '🗑', onclick: async () => { if (confirm('حذف الحي "' + h.name + '"؟')) { await A('neighborhoods/' + h.id, { method: 'DELETE' }); loadHoods(); } } })))));
  if (!d.neighborhoods.length) t.append(el('tr', {}, el('td', { colSpan: 4, textContent: 'لا توجد أحياء بعد' })));
}

// ---------- الإعدادات ----------
const SFIELDS = [
  ['free_delivery_threshold', '🎁 حد التوصيل المجاني (دج) — 0 = معطّل'], ['base_fee', 'سعر التوصيل الأساسي (دج) للمواقع خارج الأحياء'], ['per_km', 'سعر الكيلومتر للتوصيل (دج)'],
  ['road_factor', 'معامل الطريق (مسافة الطريق ≈ المسافة المستقيمة × هذا الرقم)'], ['taxi_base', 'تاكسي: سعر الانطلاق (دج)'], ['taxi_per_km', 'تاكسي: سعر الكيلومتر (دج)'],
  ['seat_base', 'مقعد: سعر الانطلاق للمقعد (دج)'], ['seat_per_km', 'مقعد: سعر الكيلومتر للمقعد (دج)'], ['center_lat', 'مركز الخريطة lat'], ['center_lng', 'مركز الخريطة lng']
];
async function loadSettings() {
  const d = await A('settings'), b = $('sbox'); b.textContent = ''; const inp = {};
  b.append(el('h3', { textContent: '⚙️ التسعير والإعدادات' }));
  SFIELDS.forEach(([k, l]) => { inp[k] = el('input', { type: 'number', step: 'any', min: 0, value: d.settings[k] }); b.append(el('label', { className: 'l', textContent: l }), inp[k]); });
  const site = el('input', { type: 'url', value: d.settings.site_url, placeholder: 'https://your-domain.com', style: 'direction:ltr' });
  b.append(el('label', { className: 'l', textContent: '🌐 رابط الموقع (يُستعمل في روابط التتبع المرسلة) — اتركه فارغاً للتلقائي' }), site);
  const m = el('div', { className: 'msg' });
  b.append(el('button', { className: 'btn green big', type: 'button', style: 'margin-top:10px', textContent: '💾 حفظ الإعدادات', onclick: async () => {
    const body = { site_url: site.value }; SFIELDS.forEach(([k]) => body[k] = inp[k].value);
    try { await A('settings', jbody('PUT', body)); m.className = 'msg'; m.textContent = '✔ تم الحفظ'; } catch (e) { m.className = 'msg err'; m.textContent = '❌ ' + e.message; }
  } }), m, el('hr'), el('h3', { textContent: '🤖 ربط تيليغرام' }), el('p', { textContent: 'اضغط مرة واحدة بعد إضافة الأسرار، لتفعيل أزرار تحديث الحالة والرد بصورة البديل.' }),
    el('button', { className: 'btn blue big', type: 'button', textContent: '🔗 ربط Webhook وإرسال رسالة اختبار', onclick: async e => {
      e.target.disabled = true; try { const r = await A('telegram/setup', { method: 'POST' }); m.className = 'msg'; m.textContent = r.test_message === true ? '✔ تم الربط، وصلت رسالة الاختبار إلى تيليغرام' : '⚠️ تم الربط لكن رسالة الاختبار فشلت: ' + r.test_message; } catch (er) { m.className = 'msg err'; m.textContent = '❌ ' + er.message; } e.target.disabled = false; } }));
}

// ---------- الزبائن ----------
async function loadCustomers() {
  const d = await A('customers'), t = $('ctable'); t.textContent = '';
  t.append(el('tr', {}, ...['الاسم', 'الهاتف', 'الحي', 'طلبات'].map(x => el('th', { textContent: x }))));
  d.customers.forEach(c => t.append(el('tr', {}, el('td', { textContent: c.name }), el('td', {}, el('a', { href: 'tel:' + c.phone, textContent: c.phone })), el('td', { textContent: c.hood || '—' }), el('td', { textContent: c.orders_count }))));
}

// ---------- السائقون (حضور + أونلاين الآن) ----------
const SVC = { taxi: '🚕 تاكسي', delivery: '🛵 توصيل', both: '🚕🛵 الاثنان' };
const hhmm = sec => sec ? new Date(sec * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Algiers' }) : '—';
const wa213 = phone => 'https://wa.me/213' + phone.slice(1);
async function drvPatch(id, body, msg) { try { await A('drivers/' + id, jbody('PATCH', body)); refreshDrivers(); } catch (e) { alert('❌ ' + e.message); } }
function drawOnline(d) {
  const box = $('onlineBox'); box.textContent = '';
  box.append(el('h3', { textContent: '🟢 السائقون أونلاين الآن' }));
  const on = d.drivers.filter(x => x.is_online);
  if (!on.length) { box.append(el('div', { className: 'msg', textContent: 'لا يوجد سائق أونلاين الآن' })); return; }
  on.forEach(x => box.append(el('div', { className: 'onl' },
    el('b', { textContent: x.name }), el('span', { className: 'tag g', textContent: SVC[x.active_service] || x.active_service }),
    el('span', { className: 'tag y', textContent: `⏱ باقي ${x.minutes_left} د` }),
    el('a', { className: 'btn sm blue', href: 'tel:' + x.phone, textContent: '📞 اتصال' }),
    el('a', { className: 'btn sm green', target: '_blank', rel: 'noopener', href: wa213(x.phone), textContent: '💬 واتساب' }),
    el('button', { type: 'button', className: 'btn sm red', textContent: '⏻ إطفاء فوري', onclick: () => { if (confirm('إطفاء ' + x.name + ' فوراً؟')) drvPatch(x.id, { force_offline: true }); } }))));
}
function drawDriversTab(d) {
  const T = $('dtoday'), L = $('dtable'); T.textContent = ''; L.textContent = '';
  T.append(el('tr', {}, ...['السائق', 'الحالة', 'الخدمة', 'من', 'إلى', 'ملاحظة'].map(x => el('th', { textContent: x }))));
  const stLbl = (s, drv) => s.status === 'present' ? (drv.is_online ? '✅ حاضر' : '⏰ انتهت صلاحيته') : s.status === 'left' ? '🚪 غادر' : '🚫 غائب';
  let rows = 0;
  d.drivers.forEach(x => {
    if (!x.today.length && x.is_active) { rows++; T.append(el('tr', {}, el('td', { textContent: x.name }), el('td', { colSpan: 5, textContent: '— لم يسجّل حضوره اليوم' }))); }
    x.today.forEach(s => { rows++; T.append(el('tr', {}, el('td', { textContent: x.name }), el('td', { textContent: stLbl(s, x) }), el('td', { textContent: s.service ? SVC[s.service] : '—' }),
      el('td', { textContent: s.status === 'absent' ? '—' : hhmm(s.started_at) }), el('td', { textContent: s.status === 'absent' ? '—' : hhmm(s.ended_at) }), el('td', { textContent: s.note || '' }))); });
  });
  if (!rows) T.append(el('tr', {}, el('td', { colSpan: 6, textContent: 'لا يوجد سائقون بعد' })));
  L.append(el('tr', {}, ...['الاسم', 'الهاتف', 'الدور', 'الحالة', ''].map(x => el('th', { textContent: x }))));
  d.drivers.forEach(x => L.append(el('tr', {}, el('td', { textContent: x.name }), el('td', {}, el('a', { href: 'tel:' + x.phone, textContent: x.phone })), el('td', { textContent: SVC[x.role] }),
    el('td', { textContent: !x.is_active ? '🚫 موقوف' : x.is_online ? `🟢 ${SVC[x.active_service]} (${x.minutes_left}د)` : '⚪ أوفلاين' }),
    el('td', {},
      el('button', { type: 'button', className: 'btn sm blue', textContent: '📞', title: 'تعديل الهاتف', onclick: () => { const v = prompt('الهاتف الجديد لـ ' + x.name, x.phone); if (v) drvPatch(x.id, { phone: v }); } }), ' ',
      el('button', { type: 'button', className: 'btn sm blue', textContent: '🔑', title: 'تغيير الكود', onclick: () => { const v = prompt('الكود الجديد لـ ' + x.name + ' (6–32 حرفاً/رقماً)'); if (v) drvPatch(x.id, { pin: v }); } }), ' ',
      el('button', { type: 'button', className: 'btn sm ' + (x.is_active ? 'grey' : 'green'), textContent: x.is_active ? 'إيقاف' : 'تفعيل', onclick: () => drvPatch(x.id, { is_active: !x.is_active }) }), ' ',
      x.is_online ? el('button', { type: 'button', className: 'btn sm red', textContent: '⏻', title: 'إطفاء فوري', onclick: () => drvPatch(x.id, { force_offline: true }) }) : ''))));
}
async function refreshDrivers() {
  try { const d = await A('shifts'); drawOnline(d); if (!$('t-drivers').classList.contains('hide')) drawDriversTab(d); }
  catch (e) { $('onlineBox').textContent = '❌ ' + e.message; }
}
$('dadd').onclick = async () => {
  $('derr').textContent = '';
  try { await A('drivers', jbody('POST', { name: $('dn').value, phone: $('dp').value, role: $('dr').value, pin: $('dk').value })); ['dn', 'dp', 'dk'].forEach(i => $(i).value = ''); refreshDrivers(); }
  catch (e) { $('derr').textContent = '❌ ' + e.message; }
};

// ---------- البرمانوس ----------
function bermanosCard(n, openNow) {
  const c = el('div', { className: 'card' });
  const st = openNow ? '🟢 الإعلان مفتوح الآن' : { full: '✅ اكتملت (4/4)', closed: '⛔ مغلقة' }[n.status] || n.status;
  c.append(el('div', { className: 'kv2' }, el('b', { textContent: `ليلة #${n.id}` }), ' ', el('span', { className: 'tag ' + (openNow ? 'g' : 'r'), textContent: st }),
    el('span', { textContent: n.announced_by === 'auto' ? ' — تلقائي (تجميد سائق)' : ' — يدوي' })));
  c.append(el('div', { className: 'kv2', textContent: `👥 المنضمون: ${n.drivers.length}/4 — ⏰ ${hhmm(n.created_at)}` }));
  n.drivers.forEach((d, i) => c.append(el('div', { className: 'kv2', textContent: `${i + 1}. ${d.name} — ${hhmm(d.joined_at)}${d.orders_taken ? ` — ⚡ ${d.orders_taken} نقطة (×${d.orders_taken / 2} طلبية)` : ''}` })));
  return c;
}
async function loadBermanos() {
  const box = $('bermanos-box');
  try {
    const d = await A('bermanos');
    box.textContent = '';
    if (d.open) {
      box.append(el('div', { className: 'msg', textContent: `📢 إعلان قائم الآن — المتبقي ${d.open.remaining} من 4 مقاعد` }));
      box.append(bermanosCard(d.open, true));
    } else box.append(el('div', { className: 'msg', textContent: 'لا يوجد إعلان برمانوس قائماً حالياً' }));
    if (d.history.length) box.append(el('h3', { textContent: '📜 آخر الإعلانات' }), ...d.history.map(n => bermanosCard(n, false)));
  } catch (e) { box.textContent = '❌ ' + e.message; }
}
$('bannounce').onclick = async () => {
  $('berr').textContent = '';
  try { await A('bermanos/announce', jbody('POST', {})); loadBermanos(); }
  catch (e) { $('berr').textContent = '❌ ' + e.message; }
};
$('bclose').onclick = async () => {
  $('berr').textContent = '';
  if (!confirm('إغلاق إعلان البرمانوس الحالي؟')) return;
  try { await A('bermanos/close', jbody('POST', {})); loadBermanos(); }
  catch (e) { $('berr').textContent = '❌ ' + e.message; }
};

// ---------- التجميع الليلي ----------
let HOODS_N = null;
const POOL_ST = { open: ['مفتوحة', 'y'], ready: ['جاهزة', 'g'], dispatched: ['أُرسل طاكسي', ''], expired: ['منتهية', 'r'] };
const BK_ST = { pending: ['بانتظار التأكيد', 'y'], confirmed: ['مؤكَّد', 'g'], cancelled: ['ملغى', 'r'] };
async function nightAct(path, body) { try { return await A('night-pools/' + path, jbody('POST', body || {})); } catch (e) { alert('❌ ' + e.message); return null; } }
function poolCard(p, taxis) {
  const st = POOL_ST[p.status] || [p.status, ''];
  const card = el('div', { className: 'pool ' + p.status },
    el('div', { className: 'route', textContent: `من ${p.from_name} ← إلى ${p.to_name}  ` }),
    el('div', { className: 'kv2' }, el('span', { className: 'tag ' + st[1], textContent: st[0] }), ` 💺 ${p.confirmed_seats}/${p.target_seats} مؤكَّد — المتبقي ${p.remaining_seats}`),
    el('div', { className: 'kv2', textContent: `📍 ${p.pickup_label} — 💰 ${money(p.seat_price)} للمقعد — ⏳ حتى ${hhmm(p.expires_at)}` }));
  p.bookings.forEach(b => {
    const bs = BK_ST[b.status] || [b.status, ''], row = el('div', { className: 'bk' },
      el('b', { textContent: b.customer_name }), el('a', { href: 'tel:' + b.customer_phone, textContent: b.customer_phone }), el('span', { textContent: `💺 ${b.seats_requested}` }), el('span', { className: 'tag ' + bs[1], textContent: bs[0] }));
    if (b.status === 'pending' && p.status === 'open') row.append(el('button', { type: 'button', className: 'btn sm green', textContent: '✔ تأكيد', onclick: async () => { if (await nightAct(`bookings/${b.id}/confirm`)) loadNight(); } }));
    if (b.status === 'pending' || (b.status === 'confirmed' && p.status === 'open')) row.append(el('button', { type: 'button', className: 'btn sm red', textContent: '✖ إلغاء', onclick: async () => { if (confirm('إلغاء حجز ' + b.customer_name + '؟') && await nightAct(`bookings/${b.id}/cancel`)) loadNight(); } }));
    card.append(row);
  });
  if (p.status === 'dispatched') card.append(el('div', { className: 'msg', textContent: '🚕 السائق: ' + (p.driver_name || '—') }));
  if (p.status === 'ready') {
    const box = el('div', { style: 'margin-top:8px;border-top:2px solid #d1fae5;padding-top:6px' }, el('b', { textContent: '🚕 الطاكسيات الأونلاين الآن (اتصل أولاً ثم أكّد):' }));
    if (!taxis.length) box.append(el('div', { className: 'msg', textContent: 'لا يوجد طاكسي أونلاين الآن' }));
    taxis.forEach(x => box.append(el('div', { className: 'onl' },
      el('b', { textContent: x.name }), el('span', { className: 'tag y', textContent: `⏱ ${x.minutes_left} د` }),
      el('a', { className: 'btn sm blue', href: 'tel:' + x.phone, textContent: '📞 اتصال' }),
      el('a', { className: 'btn sm green', target: '_blank', rel: 'noopener', href: wa213(x.phone), textContent: '💬 واتساب' }),
      el('button', { type: 'button', className: 'btn sm', textContent: '✅ تأكيد إرسال هذا الطاكسي', onclick: async () => {
        if (!confirm('تأكيد إرسال ' + x.name + ' لهذه المجموعة؟')) return;
        const r = await nightAct(p.id + '/dispatch', { driver_id: x.id }); if (!r) return loadNight();
        box.textContent = ''; box.classList.add('dispres');
        box.append(el('div', { className: 'msg', textContent: `✔ تم تأكيد إرسال ${r.driver.name} — ${r.passengers} راكب — ${money(r.total)}` }),
          el('a', { className: 'btn green big', target: '_blank', rel: 'noopener', href: r.whatsapp_url, textContent: '📲 أرسل التفاصيل للسائق (واتساب)' }),
          el('a', { className: 'btn blue big', style: 'margin-top:6px', href: r.tel, textContent: '📞 اتصال' }));
      } }))));
    card.append(box);
  }
  return card;
}
async function loadNight() {
  try {
    if (!HOODS_N) {
      HOODS_N = (await api('config')).neighborhoods;
      ['nfrom', 'nto'].forEach(id => { const s = $(id); s.textContent = ''; s.append(el('option', { value: '', textContent: '— اختر الحي —' }), ...HOODS_N.map(h => el('option', { value: h.id, textContent: h.name }))); });
    }
    const d = await A('night-pools'), box = $('npools'); box.textContent = '';
    box.append(el('div', { className: 'card msg', textContent: d.is_night_window ? '🌙 نافذة الليل مفتوحة الآن' : '☀️ خارج نافذة الليل (20:00–07:00): لا يمكن فتح تجميع أو قبول حجوزات جديدة' }));
    if (!d.pools.length) box.append(el('div', { className: 'card msg', textContent: 'لا توجد مجموعات' }));
    d.pools.forEach(p => box.append(el('div', { className: 'card' }, poolCard(p, d.online_taxis))));
  } catch (e) { $('npools').textContent = '❌ ' + e.message; }
}
$('nreload').onclick = loadNight;
$('nadd').onclick = async () => {
  $('nerr').textContent = '';
  try {
    await A('night-pools', jbody('POST', { from_neighborhood_id: $('nfrom').value, to_neighborhood_id: $('nto').value, pickup_label: $('npick').value, target_seats: $('nseats').value, seat_price: $('nprice').value, duration_minutes: $('ndur').value }));
    $('npick').value = ''; loadNight();
  } catch (e) { $('nerr').textContent = '❌ ' + e.message; }
};

if (TOKEN) start();
