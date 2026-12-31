// ===== لوحة الإدارة =====
let TOKEN = ''; try { TOKEN = sessionStorage.getItem('th_admin') || ''; } catch { }
let BASE = location.origin, knownMax = 0, hmap = null, hmark = null, editingHood = null, SETS = null;
const A = (p, o = {}) => api('admin/' + p, { token: TOKEN, ...o }).catch(e => { if (e.status === 401) logout(); throw e; });
const jbody = (m, j) => ({ method: m, json: j });

// 🛵 قائمة السائقين المتصلين الآن (is_online=1) — تُملأ من refreshDrivers لإسناد الطلبيات
let ONLINE_DRIVERS = [];
// 💬 رسالة التتبع اللطيفة للزبون (واتساب) باسم منصة Theniet Go
function trackMsg(o) {
  return `أهلاً بك مع منصة Theniet Go للتوصيل السريع في ثنية الحد 🛵✨\nطلبيتك من ${o.shop_name || 'المحل'} جاهزة وفي الطريق إليك! افتح الرابط لتتبع السائق وتأكيد موقعك بدقة ليصلك لباب الدار:\n${BASE}/track?id=${o.code}&k=${o.k}`;
}

function logout() { TOKEN = ''; try { sessionStorage.removeItem('th_admin'); } catch { } $('app').classList.add('hide'); $('logout').classList.add('hide'); $('login').classList.remove('hide'); clearInterval(timer); }
$('logout').onclick = e => { e.preventDefault(); logout(); };
$('lgo').onclick = async () => {
  try { const d = await api('admin/login', { json: { password: ($('pw').value || '').trim() } }); TOKEN = d.token; try { sessionStorage.setItem('th_admin', TOKEN); } catch { } start(); }
  catch (e) { $('lerr').textContent = e.message; }
};
$('pw').onkeydown = e => { if (e.key === 'Enter') $('lgo').click(); };
// 🛡️💳 دخول مسؤولي الشحن والرصيد / المراقبين بالنيابة (رقم الحساب + كلمة سرّه)
if ($('sgo')) $('sgo').onclick = async () => {
  try {
    const d = await api('staff/login', { json: { phone: ($('sphone') && $('sphone').value || '').trim(), password: ($('spw') && $('spw').value || '') } });
    TOKEN = d.token; try { sessionStorage.setItem('th_admin', TOKEN); } catch { } start();
  } catch (e) { if ($('serr')) $('serr').textContent = e.message; }
};
if ($('spw')) $('spw').onkeydown = e => { if (e.key === 'Enter' && $('sgo')) $('sgo').click(); };
let timer = null;
// 🛡️💳 كشف الدور: مدير عام كامل · مناوب المنصة 🔄 (كامل) · وكيل شحن 💳 (وضع الشحن فقط)
window.__ROLE = 'admin';
async function applyRole() {
  let me = null;
  try { me = await api('admin/staff/me', { token: TOKEN }); } catch (e) { me = null; }
  const role = (me && me.role) || 'admin';
  window.__ROLE = role;
  document.body.classList.toggle('agent-only', role === 'recharge');
  return role;
}
function switchTab(t) { const b = document.querySelector('#tabs button[data-t="' + t + '"]'); if (b) b.click(); }
async function start() {
  $('login').classList.add('hide'); $('app').classList.remove('hide'); $('logout').classList.remove('hide');
  clearInterval(timer);
  const role = await applyRole();
  if (role === 'recharge') {
    // 🛡️💳 وضع الشحن فقط: واجهة الشحن والرصيد حصراً (تُخفى كل الأقسام والتبويبات)
    switchTab('topup');
    timer = setInterval(() => { if ($('t-topup') && !$('t-topup').classList.contains('hide')) loadTopup(); }, 10000);
    return;
  }
  loadOrders(true); refreshDrivers(); loadRecov(); loadViews(); loadAnalytics();
  timer = setInterval(() => { loadOrders(false); refreshDrivers(); loadRecov(); loadViews(); loadAnalytics(); if (!$('t-night').classList.contains('hide') && !$('npools').querySelector('.dispres')) loadNight(); }, 8000);
}
const TAB_LOADERS = { hoods: loadHoods, settings: loadSettings, customers: loadCustomers, users: loadUsers, orders: () => loadOrders(true), drivers: refreshDrivers, night: loadNight };
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('main section').forEach(s => s.classList.toggle('hide', s.id !== 't-' + b.dataset.t));
  const load = (window.SERVICE_LOADERS || {})[b.dataset.t] || TAB_LOADERS[b.dataset.t];
  if (load) load();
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
const mmss = s => { s = Math.max(0, Math.floor(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
async function takeOrder(code) {
  if (!confirm('تأكيد: أخدم الطلب ' + code + ' بنفسي (المدير العام)؟\nسيُغلق لصالحك نهائياً ولا ينتقل لأي عامل.')) return;
  try { await A('orders/' + code + '/take', { method: 'POST' }); loadOrders(true); }
  catch (e) { alert('❌ ' + e.message); }
}
// عدّاد تنازلي حيّ (01:00) لأسبقية المدير العام على كل طلب جديد
setInterval(() => {
  document.querySelectorAll('.prio-cd').forEach(b => {
    const left = Number(b.getAttribute('data-until')) - Date.now() / 1000;
    b.textContent = mmss(left);
    if (left <= 0) { const box = b.closest('.prio-box'); if (box) box.classList.add('expired'); }
  });
}, 1000);
// 🛡️ صندوق أسبقية المدير العام داخل بطاقة الطلب
function prioBox(o) {
  const nowS = Date.now() / 1000;
  if (o.status === 'pending' && !o.admin_taken && !o.assigned_worker_id && o.admin_priority_until) {
    const active = o.admin_priority_until > nowS;
    const box = el('div', { className: 'card prio-box' + (active ? '' : ' expired') });
    box.style.cssText = 'border:2px solid #d4af37;background:#fffbe6;margin-top:6px;padding:10px';
    const lbl = el('div', { textContent: active ? '🛡️ أسبقية المدير العام — الطلب لك وحدك قبل تحويله تلقائياً للعامل المناوب' : '⏳ انتهت دقيقة أسبقية المدير العام — سيُحوَّل الطلب للعامل المناوب خلال لحظات.' });
    lbl.style.cssText = 'font-weight:800;color:#8a6d00;margin-bottom:6px';
    box.append(lbl);
    if (active) {
      const btn = el('button', { type: 'button', className: 'btn green big', textContent: '🛡️ موافق — أخدم هذا الطلب بنفسي (المدير) ', onclick: () => takeOrder(o.code) });
      const cd = el('b', { className: 'prio-cd', textContent: mmss(o.admin_priority_until - nowS) });
      cd.setAttribute('data-until', o.admin_priority_until);
      btn.append(cd);
      box.append(btn);
    }
    return box;
  }
  if (o.admin_taken) return el('div', { className: 'kv b' }, '🛡️ أخذ المدير العام هذا الطلب بنفسه — لا ينتقل لأي عامل.');
  if (o.assigned_worker_id) return el('div', { className: 'kv' }, '👷 محوَّل إلى العامل المناوب لليلة (يرى رقم الزبون الكامل).');
  return null;
}

function orderCard(o, fresh) {
  const card = el('div', { className: 'card ord' + (fresh ? ' new' : '') });
  const sel = el('select', { style: 'width:auto;margin:0' }, ...Object.keys(STATUS_AR).map(k => el('option', { value: k, textContent: STATUS_AR[k], selected: k === o.status })));
  sel.onchange = () => patch(o.code, { status: sel.value });
  card.append(el('div', { className: 'head' }, el('b', { textContent: `${o.code} — ${SERVICES[o.service]}` }), sel));
  const pb = prioBox(o); if (pb) card.append(pb);
  if (!o.tg_ok) card.append(el('div', { className: 'warn-box', textContent: '⚠️ لم يصل هذا الطلب إلى تيليغرام — تحقق من إعدادات البوت' }));
  card.append(el('div', { className: 'kv' }, '👤 ' + o.name + ' — ', el('a', { href: 'tel:' + o.phone, textContent: o.phone })));
  if (o.shop_name) card.append(kv('🏪 محل الطلبية: ' + o.shop_name + (o.item_type ? ' — ' + o.item_type : ''), 'b'));
  if (o.routing_mode === 'free') card.append(kv('🎁 وضع مجاني — وُجّه الطلب مباشرة للمزوّد/صاحب المحل (سجلّ رقابي كامل لديك).', 'b'));
  else if (o.routing_mode === 'paid') card.append(kv('💳 وضع مدفوع — عبر أسبقية المدير العام ثم المشرفين.', 'b'));
  if (o.pickup) card.append(kv('📍 من: ' + (o.pickup.label || 'إحداثيات GPS')));
  if (o.drop) card.append(kv('🏁 إلى: ' + (o.drop.label || 'إحداثيات GPS')));
  if (o.customer_loc) card.append(kv('📍 موقع الزبون الدقيق (GPS): ' + o.customer_loc.lat.toFixed(5) + ', ' + o.customer_loc.lng.toFixed(5), 'b'));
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
    el('a', { className: 'btn sm green', target: '_blank', rel: 'noopener', href: `https://wa.me/213${o.phone.slice(1)}?text=${encodeURIComponent(trackMsg(o))}`, textContent: '💬 رسالة التتبع اللطيفة للزبون' }),
    el('a', { className: 'btn sm grey', target: '_blank', href: `/track?id=${o.code}&k=${o.k}`, textContent: '🔗 صفحة التتبع' }));
  acts.append(blkBtn(o.phone, 'delivery', o.code));
  if (['delivery', 'parcel'].includes(o.service) && !['delivered', 'cancelled'].includes(o.status))
    acts.append(el('button', { type: 'button', className: 'btn sm', textContent: '⚠️ غير متوفر - اقتراح بديل', onclick: () => altForm.classList.toggle('hide') }));
  card.append(acts);
  // 🛵 إسناد الطلبية لسائق متصل (Online) — للمدير أو للعامل المناوب بعد دقيقة الأسبقية
  if (!['delivered', 'cancelled'].includes(o.status)) {
    const asg = el('div', { style: 'margin-top:8px;border-top:1px dashed #cbd5e1;padding-top:8px' });
    asg.append(el('div', { style: 'font-weight:800;margin-bottom:4px;color:#0f766e' }, '🛵 إسناد الطلبية لسائق متصل الآن (أونلاين)'));
    if (ONLINE_DRIVERS.length) {
      const dsel = el('select', { style: 'width:auto;margin:0' }, el('option', { value: '', textContent: '— اختر سائقاً متصلاً —' }),
        ...ONLINE_DRIVERS.map(x => el('option', { value: String(x.id), textContent: `${x.name} — ${SVC[x.active_service] || x.active_service || ''}` })));
      asg.append(el('div', { className: 'row', style: 'margin-top:6px' }, dsel,
        el('button', { type: 'button', className: 'btn sm green', textContent: '📤 تحويل للسائق الأونلاين', onclick: async () => {
          if (!dsel.value) { alert('❌ اختر سائقاً أولاً'); return; }
          try { await A('orders/' + o.code + '/assign', { method: 'POST', json: { driver_id: Number(dsel.value) } }); loadOrders(true); }
          catch (e) { alert('❌ ' + e.message); }
        } })));
    } else asg.append(el('div', { className: 'msg', textContent: '⌛ لا يوجد سائق أونلاين الآن — سيظهر هنا فور دخول سائق.' }));
    card.append(asg);
  }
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
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { attribution: '&copy; Esri &mdash; OpenStreetMap', maxZoom: 19 }).addTo(hmap);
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
  ['local_fee_dzd', '🛵🚖 السعر العادي للتوصيل/الطاكسي داخل ثنية الحد (حي إلى حي) (دج) — الافتراضي 100'],
  ['far_fee_dzd', '🗺️ سعر المناطق / المسافات البعيدة للتوصيل/الطاكسي (دج) — الافتراضي 200'],
  ['road_factor', 'معامل الطريق (مسافة الطريق ≈ المسافة المستقيمة × هذا الرقم)'], ['taxi_base', 'تاكسي: سعر الانطلاق (دج)'], ['taxi_per_km', 'تاكسي: سعر الكيلومتر (دج)'],
  ['seat_base', 'مقعد: سعر الانطلاق للمقعد (دج)'], ['seat_per_km', 'مقعد: سعر الكيلومتر للمقعد (دج)'], ['center_lat', 'مركز الخريطة lat'], ['center_lng', 'مركز الخريطة lng'],
  ['trial_days', '🎁 أيام الأسبوع التجريبي المجاني للنشر (7)'], ['publish_fee', '💳 رسوم نشر المنشور بعد انتهاء الأسبوع (تُخصم من رصيد Go) (دج)'],
  ['vip_month_price', '👑 سعر اشتراك VIP الشهري للمحلات (دج)'], ['admin_priority_secs', '🛡️ مدة أسبقية المدير العام على الطلبات (ثانية — 60 = دقيقة واحدة)'],
  ['sub_price_once', '💳 باقات الاشتراك: سعر المرة الواحدة (دج)'], ['sub_price_month', '💳 باقات الاشتراك: سعر شهر واحد (دج)'],
  ['sub_price_6m', '💳 باقات الاشتراك: سعر 6 أشهر (دج)'], ['sub_price_year', '💳 باقات الاشتراك: سعر سنة كاملة (دج)'],
  ['go_office_lat', '📍 مكتب Theniet Go — خط العرض (lat)'], ['go_office_lng', '📍 مكتب Theniet Go — خط الطول (lng)']
];
async function loadSettings() {
  const d = await A('settings'), b = $('sbox'); b.textContent = ''; const inp = {};
  b.append(el('h3', { textContent: '⚙️ التسعير والإعدادات' }));
  SFIELDS.forEach(([k, l]) => { inp[k] = el('input', { type: 'number', step: 'any', min: 0, value: d.settings[k] }); b.append(el('label', { className: 'l', textContent: l }), inp[k]); });
  const site = el('input', { type: 'url', value: d.settings.site_url, placeholder: 'https://your-domain.com', style: 'direction:ltr' });
  b.append(el('label', { className: 'l', textContent: '🌐 رابط الموقع (يُستعمل في روابط التتبع المرسلة) — اتركه فارغاً للتلقائي' }), site);
  // 💳 باقات الاشتراك وموقع مكتب Theniet Go (الاسم + رابط الخريطة — والإحداثيات الرقمية في SFIELDS)
  const offName = el('input', { type: 'text', value: d.settings.go_office_name || '', placeholder: 'مكتب Theniet Go — ثنية الحد' });
  const offLink = el('input', { type: 'url', value: d.settings.go_office_link || '', placeholder: 'https://maps.google.com/...', style: 'direction:ltr' });
  b.append(el('hr'), el('h3', { textContent: '💳 باقات الاشتراك وموقع مكتب Theniet Go' }),
    el('label', { className: 'l', textContent: '📍 اسم المكتب (يظهر للشركاء في بطاقة الاشتراك)' }), offName,
    el('label', { className: 'l', textContent: '🗺 رابط موقع المكتب على الخريطة (اختياري — يُستعمل بدل الإحداثيات إن وُجد)' }), offLink);
  const m = el('div', { className: 'msg' });
  b.append(el('button', { className: 'btn green big', type: 'button', style: 'margin-top:10px', textContent: '💾 حفظ الإعدادات', onclick: async () => {
    const body = { site_url: site.value, go_office_name: offName.value, go_office_link: offLink.value }; SFIELDS.forEach(([k]) => body[k] = inp[k].value);
    try { await A('settings', jbody('PUT', body)); m.className = 'msg'; m.textContent = '✔ تم الحفظ'; } catch (e) { m.className = 'msg err'; m.textContent = '❌ ' + e.message; }
  } }), m, el('hr'), el('h3', { textContent: '🤖 ربط تيليغرام' }), el('p', { textContent: 'اضغط مرة واحدة بعد إضافة الأسرار، لتفعيل أزرار تحديث الحالة والرد بصورة البديل.' }),
    el('button', { className: 'btn blue big', type: 'button', textContent: '🔗 ربط Webhook وإرسال رسالة اختبار', onclick: async e => {
      e.target.disabled = true; try { const r = await A('telegram/setup', { method: 'POST' }); m.className = 'msg'; m.textContent = r.test_message === true ? '✔ تم الربط، وصلت رسالة الاختبار إلى تيليغرام' : '⚠️ تم الربط لكن رسالة الاختبار فشلت: ' + r.test_message; } catch (er) { m.className = 'msg err'; m.textContent = '❌ ' + er.message; } e.target.disabled = false; } }));
}

// ---------- 📢 إدارة الإشهار العلوي (Main Ad Banner) ----------
async function loadAdband() {
  const d = await A('settings'); const S = d.settings || {};
  const b = $('adbox'); b.textContent = '';
  let mode = ['video', 'image', 'default'].includes(S.ad_mode) ? S.ad_mode : 'default';
  let clearVid = false, clearImg = false;
  const ADV = k => '/api/ad-media?k=' + k;

  b.append(el('h3', { textContent: '📢 إدارة الإشهار العلوي (Main Ad Banner)' }),
    el('div', { className: 'sec-note', textContent: 'تحكّم في الإشهار الظاهر بأعلى الصفحة الرئيسية (index.html). عند أي فراغ يعرض النظام تلقائياً صورة الإشهار الفخمة للمنصة (Ads/main-promo) حتى لا تبقى المساحة فارغة أبداً.' }));

  // 🎛️ اختيار الوضع (3 أوضاع)
  const MODES = [
    { k: 'video', ico: '🎞️', t: 'إشهار فيديو', d: 'MP4 أو رابط فيديو — يشتغل تلقائياً (صامت، حلقة)' },
    { k: 'image', ico: '🖼️', t: 'إشهار صورة / بانر', d: 'صورة إعلان + نص ورابط عند الضغط' },
    { k: 'default', ico: '✨', t: 'الإشهار الافتراضي', d: 'صورة الإشهار الفخمة للمنصة (main-promo)' }
  ];
  const grid = el('div', { className: 'ad-mode-grid' }), cards = {};
  MODES.forEach(M => {
    const c = el('div', { className: 'ad-mode' + (mode === M.k ? ' on' : '') });
    c.onclick = () => { mode = M.k; Object.keys(cards).forEach(k => cards[k].classList.toggle('on', k === mode)); vis(); };
    c.append(el('div', { className: 'ad-m-ico', textContent: M.ico }), el('div', { className: 'ad-m-t', textContent: M.t }), el('div', { className: 'ad-m-d', textContent: M.d }));
    cards[M.k] = c; grid.append(c);
  });
  b.append(grid);

  // 🎞️ قسم الفيديو
  const vSec = el('div');
  const vFile = el('input', { type: 'file', accept: 'video/*' });
  const vUrl = el('input', { type: 'url', value: S.ad_video_url || '', placeholder: 'https://.../ad.mp4', style: 'direction:ltr' });
  const vClear = el('button', { className: 'btn sm red', type: 'button', textContent: '🗑️ حذف الفيديو المرفوع' });
  vClear.onclick = () => { clearVid = true; vClear.textContent = '✔ سيُحذف عند الحفظ'; vClear.disabled = true; vis(); };
  const vPrev = el('div', { className: 'ad-prev' });
  vSec.append(el('h4', { textContent: '🎞️ إشهار الفيديو' }),
    el('label', { className: 'l', textContent: 'ارفع ملف فيديو MP4 (حتى 19 ميغا — للأكبر استعمل رابطاً خارجياً)' }), vFile,
    el('label', { className: 'l', textContent: 'أو ضع رابط فيديو خارجي (MP4) — يُستعمل إن لم ترفع ملفاً' }), vUrl,
    vClear, vPrev);

  // 🖼️ قسم الصورة / البانر
  const iSec = el('div');
  const iFile = el('input', { type: 'file', accept: 'image/*' });
  const iText = el('input', { type: 'text', value: S.ad_text || '', placeholder: 'مثال: تخفيض 20% على كل الطلبيات اليوم', maxLength: 200 });
  const iLink = el('input', { type: 'url', value: S.ad_link || '', placeholder: 'https://... أو /shops.html', style: 'direction:ltr' });
  const iClear = el('button', { className: 'btn sm red', type: 'button', textContent: '🗑️ حذف الصورة المرفوعة' });
  iClear.onclick = () => { clearImg = true; iClear.textContent = '✔ سيُحذف عند الحفظ'; iClear.disabled = true; vis(); };
  const iPrev = el('div', { className: 'ad-prev' });
  iSec.append(el('h4', { textContent: '🖼️ إشهار الصورة / البانر' }),
    el('label', { className: 'l', textContent: 'ارفع صورة الإعلان (بانر عريض يُفضّل)' }), iFile,
    el('label', { className: 'l', textContent: 'نص الإشهار (يظهر فوق الصورة)' }), iText,
    el('label', { className: 'l', textContent: 'رابط عند الضغط على البانر (اختياري)' }), iLink,
    iClear, iPrev);
  b.append(vSec, iSec);

  // 💾 الحفظ
  const m = el('div', { className: 'msg' });
  b.append(el('button', { className: 'btn green big', type: 'button', style: 'margin-top:12px', textContent: '💾 حفظ الإشهار', onclick: async () => {
    const fd = new FormData();
    fd.append('mode', mode);
    if (clearVid) fd.append('clear_video', '1');
    if (clearImg) fd.append('clear_image', '1');
    fd.append('video_url', vUrl.value.trim());
    fd.append('text', iText.value.trim());
    fd.append('link', iLink.value.trim());
    const vf = vFile.files && vFile.files[0], fimg = iFile.files && iFile.files[0];
    if (vf) fd.append('advid', vf, vf.name);
    if (fimg) fd.append('adimg', fimg, fimg.name);
    m.className = 'msg'; m.textContent = '⏳ جارٍ الحفظ…';
    try { await A('ad', { method: 'PUT', body: fd }); m.className = 'msg'; m.textContent = '✔ تم حفظ الإشهار بنجاح'; loadAdband(); }
    catch (e) { m.className = 'msg err'; m.textContent = '❌ ' + e.message; }
  } }), m,
    el('hr'), el('div', { className: 'sec-note', textContent: 'ℹ️ يظهر الإشهار مباشرة للزوّار في أعلى الصفحة الرئيسية (index.html).' }));

  // 👁️ إظهار الأقسام حسب الوضع + معاينة الوسائط الحالية
  function vis() {
    vSec.style.display = (mode === 'video') ? '' : 'none';
    iSec.style.display = (mode === 'image') ? '' : 'none';
    vPrev.textContent = ''; iPrev.textContent = '';
    if (mode === 'video') {
      const pick = vFile.files && vFile.files[0];
      const src = pick ? URL.createObjectURL(pick) : (!clearVid && S.ad_video_set) ? ADV('video') : (!clearVid ? vUrl.value.trim() : '');
      if (src) vPrev.append(el('video', { src, controls: true, muted: true, playsinline: true })); else vPrev.append(el('div', { className: 'ad-empty', textContent: 'لا يوجد فيديو إشهار — ستظهر صورة الإشهار الافتراضية للمنصة' }));
    } else if (mode === 'image') {
      const pick = iFile.files && iFile.files[0];
      const src = pick ? URL.createObjectURL(pick) : (!clearImg && S.ad_image_set) ? ADV('image') : '';
      if (src) iPrev.append(el('img', { src, alt: 'معاينة الإشهار' })); else iPrev.append(el('div', { className: 'ad-empty', textContent: 'لا توجد صورة إشهار — ستظهر صورة الإشهار الافتراضية للمنصة' }));
    }
  }
  vFile.onchange = vis; iFile.onchange = vis; vUrl.oninput = vis;
  vis();
}
window.SERVICE_LOADERS = window.SERVICE_LOADERS || {};
window.SERVICE_LOADERS.adband = loadAdband;

// ---------- الزبائن ----------
async function loadCustomers() {
  const d = await A('customers'), t = $('ctable'); t.textContent = '';
  t.append(el('tr', {}, ...['الاسم', 'الهاتف', 'الحي', 'طلبات'].map(x => el('th', { textContent: x }))));
  d.customers.forEach(c => t.append(el('tr', {}, el('td', { textContent: c.name }), el('td', {}, el('a', { href: 'tel:' + c.phone, textContent: c.phone })), el('td', { textContent: c.hood || '—' }), el('td', { textContent: c.orders_count }))));
}

// ---------- 👥 حسابات الزبائن والمستخدمين (استرجاع كلمة السر + الحظر/التفعيل + رصيد Go) ----------
let USERS_CACHE = [];
function usersCopy(text, btn) {
  const done = () => { const o = btn.textContent; btn.textContent = '✅'; setTimeout(() => { btn.textContent = o; }, 1200); };
  try { navigator.clipboard.writeText(text).then(done, () => { window.prompt('انسخ كلمة السر يدوياً:', text); done(); }); }
  catch { window.prompt('انسخ كلمة السر يدوياً:', text); done(); }
}
function usersRender() {
  const t = $('utable'); if (!t) return; t.textContent = '';
  const q = ((($('usersSearch') || {}).value) || '').trim().toLowerCase();
  const rows = USERS_CACHE.filter(u => !q || (u.name || '').toLowerCase().includes(q) || (u.phone || '').includes(q));
  const m = $('usersMsg');
  if (m) m.textContent = '👥 الحسابات المعروضة: ' + rows.length + ' من ' + USERS_CACHE.length + (q ? ' (بحث: «' + q + '»)' : '');
  t.append(el('tr', {}, ...['الصورة', 'الاسم واللقب', 'الجنس', 'رقم الهاتف', 'كلمة السر (للاسترجاع)', 'تاريخ الميلاد', 'رصيد Go', 'تعديل الرصيد', 'حالة الحساب'].map(x => el('th', { textContent: x }))));
  if (!rows.length) { t.append(el('tr', {}, el('td', { colSpan: 9, textContent: q ? 'لا توجد حسابات مطابقة للبحث.' : 'لا توجد حسابات مسجّلة بعد.' }))); return; }
  rows.forEach(u => {
    const av = u.avatar_fid ? el('img', { src: '/api/user-avatar?fid=' + encodeURIComponent(u.avatar_fid), style: 'width:34px;height:34px;border-radius:50%;object-fit:cover' }) : el('span', { textContent: '👤' });
    const g = u.gender === 'm' ? '👨 ذكر' : u.gender === 'f' ? '👩 أنثى' : '—';
    // 🔐 خلية كلمة السر: إظهار/إخفاء + نسخ سريع (نسخة نصية للمدير العام فقط)
    const pwTd = el('td');
    if (u.plain_password) {
      const val = el('span', { textContent: '••••••', style: 'font-family:monospace;letter-spacing:1px' });
      let shown = false;
      const eye = el('button', { className: 'btn sm grey', type: 'button', textContent: '👁️', title: 'إظهار/إخفاء كلمة السر' });
      eye.onclick = () => { shown = !shown; val.textContent = shown ? u.plain_password : '••••••'; eye.textContent = shown ? '🙈' : '👁️'; };
      const cp = el('button', { className: 'btn sm blue', type: 'button', textContent: '📋', title: 'نسخ كلمة السر' });
      cp.onclick = () => usersCopy(u.plain_password, cp);
      pwTd.append(el('div', { style: 'display:flex;gap:6px;align-items:center;white-space:nowrap' }, val, eye, cp));
    } else {
      pwTd.append(el('span', { textContent: u.pass_hint || '—', style: 'color:#98a2b3' }));
    }
    // 💰 زرّ تعديل الرصيد (كما كان سابقاً)
    const balBtn = el('button', { className: 'btn sm blue', type: 'button', textContent: '💰 تعديل الرصيد' });
    balBtn.onclick = async () => {
      const raw = window.prompt('اكتب العملية والمبلغ:\n• set 1000 (تعيين الرصيد)\n• add 500 (إضافة)\n• sub 200 (خصم)\n(الرصيد الحالي: ' + u.go_balance + ' دج)', 'set ' + u.go_balance);
      if (raw == null) return;
      const parts = String(raw).trim().split(/\s+/);
      const mode = ['set', 'add', 'sub'].includes((parts[0] || '').toLowerCase()) ? parts[0].toLowerCase() : 'set';
      const amount = Math.floor(Number(parts[1]));
      if (!(amount >= 0)) { alert('❌ مبلغ غير صحيح'); return; }
      try { const r = await A('users/balance', { json: { phone: u.phone, mode, amount } }); alert('✅ تم التعديل — الرصيد الجديد: ' + r.balance + ' دج'); loadUsers(); }
      catch (e) { alert('⚠️ ' + (e.message || 'تعذّر التعديل')); }
    };
    // ⛔ خلية حالة الحساب: حظر/تفعيل بقرار المدير العام
    const blocked = !!u.blocked;
    const stTd = el('td');
    stTd.append(el('span', { textContent: blocked ? '⛔ محظور' : '🟢 مفعّل', style: 'font-weight:800;color:' + (blocked ? '#e11d48' : '#16a34a') }));
    const bb = el('button', { className: 'btn sm ' + (blocked ? 'green' : 'grey'), type: 'button', textContent: blocked ? '✅ تفعيل' : '⛔ حظر', style: 'margin-inline-start:6px' });
    bb.onclick = async () => {
      let body;
      if (blocked) { if (!confirm('تفعيل حساب ' + (u.name || u.phone) + ' وإعادته للمنصة؟')) return; body = { phone: u.phone, blocked: 0 }; }
      else { const r = window.prompt('⛔ سبب حظر حساب ' + (u.name || u.phone) + ' (اختياري):', 'قرار إداري — إدارة Theniet Go'); if (r == null) return; body = { phone: u.phone, blocked: 1, reason: r }; }
      try { const res = await A('users/block', { json: body }); alert(res.blocked ? '⛔ تم حظر الحساب' : '✅ تم تفعيل الحساب'); loadUsers(); }
      catch (e) { alert('⚠️ ' + (e.message || 'تعذّر التعديل')); }
    };
    stTd.append(bb);
    t.append(el('tr', {}, el('td', {}, av), el('td', { textContent: u.name || '—' }), el('td', { textContent: g }), el('td', {}, el('a', { href: 'tel:' + u.phone, textContent: u.phone })), pwTd, el('td', { textContent: u.birthdate || '—' }), el('td', { textContent: (u.go_balance || 0) + ' دج' }), el('td', {}, balBtn), stTd));
  });
}
async function loadUsers() {
  const m = $('usersMsg'); if (m) m.textContent = '⏳ جارٍ التحميل…';
  let d;
  try { d = await A('users'); } catch (e) { if (m) m.textContent = '❌ ' + (e.message || 'تعذّر التحميل'); return; }
  USERS_CACHE = d.users || [];
  usersRender();
  const s = $('usersSearch');
  if (s && !s._bound) { s._bound = 1; s.addEventListener('input', usersRender); }
}

// ---------- السائقون (حضور + أونلاين الآن) ----------
const SVC = { taxi: '🚕 تاكسي', delivery: '🛵 توصيل', both: '🚕🛵 الاثنان' };
const hhmm = sec => sec ? new Date(sec * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Algiers' }) : '—';
const wa213 = phone => 'https://wa.me/213' + phone.slice(1);
async function drvPatch(id, body, msg) { try { await A('drivers/' + id, jbody('PATCH', body)); refreshDrivers(); } catch (e) { alert('❌ ' + e.message); } }
function drawOnline(d) {
  const box = $('onlineBox'); box.textContent = '';
  box.append(el('h3', { textContent: '🟢 السائقون أونلاين الآن' }));
  // ❄️ تنبيه فوري: سائقون جمّدهم النظام تلقائياً لأن الـ GPS مغلق ⇒ مخفيّون عن رادار الزبائن
  const frozen = (d.drivers || []).filter(x => x.gps_frozen);
  if (frozen.length) {
    const a = el('div');
    a.style.cssText = 'border:1.5px solid #e11d48;background:rgba(225,29,72,.13);border-radius:14px;padding:12px;margin:8px 0 12px';
    a.append(el('div', { style: 'font-weight:900;color:#ff9ea1;font-size:15px;line-height:1.5', textContent: `⚠️ ${frozen.length} سائق مُجمَّد تلقائياً — الـ GPS مغلق!` }),
      el('div', { className: 'msg', style: 'font-size:12.5px;color:#ffc9cd;margin:4px 0 8px', textContent: 'النظام أوقف ظهورهم في رادار الزبائن فوراً. أبلغهم ليعيدوا تشغيل الـ GPS فيتجدّد حسابهم تلقائياً.' }));
    frozen.forEach(x => a.append(el('div', { className: 'onl' },
      el('b', { textContent: x.name }),
      el('span', { className: 'tag r', textContent: '❄️ GPS مغلق' }),
      el('span', { className: 'tag y', textContent: x.gps_frozen_at ? `منذ ${hhmm(x.gps_frozen_at)}` : 'مجمّد' }),
      el('a', { className: 'btn sm green', target: '_blank', rel: 'noopener', href: wa213(x.phone), textContent: '💬 تنبيه واتساب' }),
      el('a', { className: 'btn sm blue', href: 'tel:' + x.phone, textContent: '📞' }),
      el('button', { type: 'button', className: 'btn sm grey', textContent: '🔓 فك التجميد', onclick: () => { if (confirm('فك تجميد ' + x.name + ' يدوياً؟ (لن يظهر للزبائن حتى يفعّل GPS ويتصل)')) drvPatch(x.id, { gps_frozen: false }); } }))));
    box.append(a);
  }
  const on = d.drivers.filter(x => x.is_online && !x.gps_frozen);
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
    el('td', { textContent: !x.is_active ? '🚫 موقوف' : x.gps_frozen ? '❄️ مُجمَّد — GPS مغلق' : x.is_online ? `🟢 ${SVC[x.active_service]} (${x.minutes_left}د)` : '⚪ أوفلاين' }),
    el('td', {},
      el('button', { type: 'button', className: 'btn sm blue', textContent: '📞', title: 'تعديل الهاتف', onclick: () => { const v = prompt('الهاتف الجديد لـ ' + x.name, x.phone); if (v) drvPatch(x.id, { phone: v }); } }), ' ',
      el('button', { type: 'button', className: 'btn sm blue', textContent: '🔑', title: 'تغيير الكود', onclick: () => { const v = prompt('الكود الجديد لـ ' + x.name + ' (6–32 حرفاً/رقماً)'); if (v) drvPatch(x.id, { pin: v }); } }), ' ',
      el('button', { type: 'button', className: 'btn sm ' + (x.is_active ? 'grey' : 'green'), textContent: x.is_active ? 'إيقاف' : 'تفعيل', onclick: () => drvPatch(x.id, { is_active: !x.is_active }) }), ' ',
      x.is_online ? el('button', { type: 'button', className: 'btn sm red', textContent: '⏻', title: 'إطفاء فوري', onclick: () => drvPatch(x.id, { force_offline: true }) }) : ''))));
}
async function refreshDrivers() {
  try {
    const d = await A('shifts');
    ONLINE_DRIVERS = (d.drivers || []).filter(x => x.is_online && x.is_active !== false);
    drawOnline(d); if (!$('t-drivers').classList.contains('hide')) drawDriversTab(d);
  } catch (e) { $('onlineBox').textContent = '❌ ' + e.message; }
}
$('dadd').onclick = async () => {
  $('derr').textContent = '';
  try { await A('drivers', jbody('POST', { name: $('dn').value, phone: $('dp').value, role: $('dr').value, pin: $('dk').value })); ['dn', 'dp', 'dk'].forEach(i => $(i).value = ''); refreshDrivers(); }
  catch (e) { $('derr').textContent = '❌ ' + e.message; }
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

// ---------- 🏠 العقارات والسيارات (وساطة محمية: سرية كاملة + حقول ذكية + رفع صور + كراء سيارات) ----------
const PROP_KIND_AR = { sale_home: '🏠 بيع سكن', rent_home: '🔑 كراء سكن', rent_shop: '🏪 كراء محل', car_rent: '🚗 كراء سيارة' };
const HOME_AMENS = [['water', '💧 ماء'], ['electricity', '⚡ كهرباء'], ['gas', '🔥 غاز'], ['furnished', '🛋 مفروش'], ['garage', '🚗 مرآب'], ['ac', '❄️ مكيّف']];
const SHOP_AMENS = [['electricity', '⚡ كهرباء'], ['water', '💧 ماء'], ['shutter', '🛅 ستار حديدي']];
const PROP_ST = { pending: '⏳ بانتظار الاعتماد', approved: '✅ معتمد ومنشور', rejected: '🚫 مرفوض' };
const PROP_REQ_ST = { new: '🆕 جديد', notified: '📩 أُشعر المالك', closed: '🏁 مغلق' };
const BOOK_ST = { new: ['⏳ بانتظار الاعتماد', 'y'], confirmed: ['✅ محجوزة (مكريّة)', 'g'], declined: ['🚫 مرفوض', 'r'] };
let apMap = null, apMark = null, apEdit = null, KMX = 0;
const apArr = v => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
// تقديم الصور: رابط خارجي أو file_id من مخزن تيليغرام — رخصة السياقة تتطلّب رمز المدير
const imgSrc = x => /^https?:/i.test(x) ? x : (API_ROOT + 'photo-prop?fid=' + encodeURIComponent(x));
const licSrc = fid => API_ROOT + 'photo-prop?fid=' + encodeURIComponent(fid) + '&t=' + encodeURIComponent(TOKEN);
const apRemoteIn = [], apRemoteOut = [], apPendingIn = [], apPendingOut = [];

function apRenderPrev(prevId, remote, blobs) {
  const box = $(prevId); box.textContent = '';
  remote.forEach((src, i) => {
    box.append(el('div', { className: 'prev-item' },
      el('img', { src: imgSrc(src) }),
      el('button', { type: 'button', textContent: '✕', onclick: () => { remote.splice(i, 1); apRenderPrev(prevId, remote, blobs); } })));
  });
  blobs.forEach((b, i) => {
    box.append(el('div', { className: 'prev-item' },
      el('img', { src: URL.createObjectURL(b) }),
      el('button', { type: 'button', textContent: '✕', onclick: () => { blobs.splice(i, 1); apRenderPrev(prevId, remote, blobs); } })));
  });
}
function apBindPicker(inputId, prevId, remote, blobs) {
  const inp = $(inputId);
  inp.onchange = async () => {
    for (const f of [...inp.files]) { try { blobs.push(await compressImage(f)); } catch { } }
    inp.value = ''; apRenderPrev(prevId, remote, blobs);
  };
}
apBindPicker('apIn', 'apInPrev', apRemoteIn, apPendingIn);
apBindPicker('apOut', 'apOutPrev', apRemoteOut, apPendingOut);

// حقول ذكية حسب الفئة
function apSetAmens(kind) {
  const list = kind === 'rent_shop' ? SHOP_AMENS : (kind === 'car_rent' ? [] : HOME_AMENS);
  $('apAmens').innerHTML = list.map(([v, l]) =>
    `<label class="l" style="font-weight:400;margin:0"><input type="checkbox" class="apam" value="${v}" style="width:auto"> ${l}</label>`).join('');
}
function apSyncMileage() { $('apKmday').classList.toggle('hide', $('apMileage').value !== 'limited'); }
function apSyncKind() {
  const k = $('apKind').value;
  document.querySelectorAll('#t-props [data-g]').forEach(g => g.classList.toggle('hide', !g.dataset.g.split(' ').includes(k)));
  apSetAmens(k);
  $('apPrice').placeholder = k === 'car_rent' ? 'سعر الكراء اليومي (دج)'
    : ((k === 'rent_home' || k === 'rent_shop') ? 'سعر الكراء الشهري (دج)' : 'سعر البيع (دج)');
  apSyncMileage();
}
$('apKind').onchange = apSyncKind;
$('apMileage').onchange = apSyncMileage;

function apEnsureMap() {
  if (apMap) return;
  apMap = L.map('apMap').setView([35.8667, 2.0167], 14);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { attribution: '&copy; Esri &mdash; OpenStreetMap', maxZoom: 19 }).addTo(apMap);
  apMap.on('click', e => apSetPt(e.latlng.lat, e.latlng.lng));
}
function apSetPt(lat, lng) { $('apLat').value = Number(lat).toFixed(6); $('apLng').value = Number(lng).toFixed(6); if (apMark) apMark.setLatLng([lat, lng]); else apMark = L.marker([lat, lng], { draggable: true }).addTo(apMap); }

const AP_CLEAR = ['apTitle', 'apDetails', 'apLoc', 'apArea', 'apRooms', 'apFloor', 'apShopArea', 'apFront', 'apModel', 'apYear', 'apKmday', 'apMinAge', 'apMinLic', 'apCaution', 'apLat', 'apLng', 'apMapUrl', 'apPrice', 'apComm', 'apOwnerName', 'apOwnerPhone'];
function apReset() {
  apEdit = null; $('ap-h').textContent = '➕ إضافة عقار / سيارة — اعتماد ونشر';
  AP_CLEAR.forEach(i => { const e = $(i); if (e) e.value = ''; });
  $('apKind').value = 'sale_home'; $('apFuel').value = 'petrol'; $('apAc').value = '1'; $('apMileage').value = 'unlimited';
  $('apTalk').checked = false; $('apAvail').checked = true;
  apRemoteIn.length = apRemoteOut.length = apPendingIn.length = apPendingOut.length = 0;
  apRenderPrev('apInPrev', apRemoteIn, apPendingIn); apRenderPrev('apOutPrev', apRemoteOut, apPendingOut);
  $('apCancel').classList.add('hide'); $('apErr').textContent = '';
  if (apMark && apMap) { apMap.removeLayer(apMark); apMark = null; }
  apSyncKind();
}
function apFill(p) {
  apEdit = p.id; $('ap-h').textContent = '✏️ تعديل واعتماد: ' + p.ref;
  $('apKind').value = p.kind; $('apTitle').value = p.title || ''; $('apDetails').value = p.details || ''; $('apLoc').value = p.location_label || '';
  $('apArea').value = p.area_m2 ?? ''; $('apShopArea').value = p.area_m2 ?? ''; $('apRooms').value = p.rooms || ''; $('apFloor').value = p.floor || ''; $('apFront').value = p.front_m ?? '';
  $('apModel').value = p.car_model || ''; $('apYear').value = p.car_year ?? ''; $('apFuel').value = p.fuel || 'petrol'; $('apAc').value = p.ac ? '1' : '0';
  $('apMileage').value = p.mileage_mode || 'unlimited'; $('apKmday').value = p.km_per_day ?? '';
  $('apMinAge').value = p.min_age ?? ''; $('apMinLic').value = p.min_license_years ?? ''; $('apCaution').value = p.caution_dzd ?? '';
  $('apAvail').checked = !!p.available;
  $('apLat').value = p.map_lat ?? ''; $('apLng').value = p.map_lng ?? ''; $('apMapUrl').value = p.map_url || '';
  $('apPrice').value = p.price || ''; $('apTalk').checked = !!p.price_on_talk; $('apComm').value = p.commission_dzd || 0;
  $('apOwnerName').value = p.owner_name || ''; $('apOwnerPhone').value = p.contact_phone || '';
  apSyncKind();
  const am = apArr(p.amenities); document.querySelectorAll('#apAmens .apam').forEach(x => x.checked = am.includes(x.value));
  apRemoteIn.length = 0; apPendingIn.length = 0; apArr(p.images).forEach(x => apRemoteIn.push(x));
  apRemoteOut.length = 0; apPendingOut.length = 0; apArr(p.images_out).forEach(x => apRemoteOut.push(x));
  apRenderPrev('apInPrev', apRemoteIn, apPendingIn); apRenderPrev('apOutPrev', apRemoteOut, apPendingOut);
  $('apCancel').classList.remove('hide'); $('apErr').textContent = '';
  apEnsureMap(); if (p.map_lat != null && p.map_lng != null) { apMap.setView([p.map_lat, p.map_lng], 16); apSetPt(p.map_lat, p.map_lng); }
  setTimeout(() => apMap.invalidateSize(), 80); scrollTo(0, 0);
}
$('apCancel').onclick = apReset;
$('apSave').onclick = async () => {
  const err = $('apErr'), btn = $('apSave'); err.textContent = '';
  const k = $('apKind').value;
  const fd = new FormData();
  fd.append('kind', k); fd.append('title', $('apTitle').value); fd.append('details', $('apDetails').value); fd.append('location_label', $('apLoc').value);
  if (k === 'sale_home' || k === 'rent_home') { fd.append('area_m2', $('apArea').value); fd.append('rooms', $('apRooms').value); fd.append('floor', $('apFloor').value); }
  if (k === 'rent_shop') { fd.append('area_m2', $('apShopArea').value); fd.append('front_m', $('apFront').value); }
  if (k === 'car_rent') {
    fd.append('car_model', $('apModel').value); fd.append('car_year', $('apYear').value);
    fd.append('fuel', $('apFuel').value); fd.append('ac', $('apAc').value);
    fd.append('mileage_mode', $('apMileage').value);
    if ($('apMileage').value === 'limited') fd.append('km_per_day', $('apKmday').value);
    fd.append('min_age', $('apMinAge').value); fd.append('min_license_years', $('apMinLic').value); fd.append('caution_dzd', $('apCaution').value);
    fd.append('available', $('apAvail').checked ? '1' : '0');
  } else {
    document.querySelectorAll('#apAmens .apam:checked').forEach(x => fd.append('amenities', x.value));
  }
  fd.append('map_lat', $('apLat').value); fd.append('map_lng', $('apLng').value); fd.append('map_url', $('apMapUrl').value);
  fd.append('price', $('apPrice').value); fd.append('price_on_talk', $('apTalk').checked ? '1' : '0');
  fd.append('commission_dzd', $('apComm').value || 0);
  fd.append('owner_name', $('apOwnerName').value); fd.append('owner_phone', $('apOwnerPhone').value);
  fd.append('images', JSON.stringify(apRemoteIn)); fd.append('images_out', JSON.stringify(apRemoteOut));
  apPendingIn.forEach(x => fd.append('img_in', x, 'in.jpg'));
  apPendingOut.forEach(x => fd.append('img_out', x, 'out.jpg'));
  if (!apEdit) fd.append('status', 'approved');
  btn.disabled = true;
  try { apEdit ? await A('properties/' + apEdit, { method: 'PATCH', body: fd }) : await A('properties', { method: 'POST', body: fd }); apReset(); loadProps(); }
  catch (e) { err.textContent = '❌ ' + e.message; }
  btn.disabled = false;
};

// الإعداد العام: سعر الكيلومتر الإضافي المعتمد (دج/كم)
$('apKmxSave').onclick = async () => {
  const e = $('apKmxErr'); e.textContent = '';
  try { const d = await A('settings', jbody('PUT', { km_extra_price: $('apKmx').value || 0 })); KMX = Number(d.settings.km_extra_price || 0); $('apKmx').value = KMX; e.className = 'msg err'; e.textContent = ''; alert('✔ تم حفظ سعر الكيلومتر الإضافي: ' + KMX + ' دج/كم'); }
  catch (err) { e.textContent = '❌ ' + err.message; }
};

function apPatch(id, body) { return A('properties/' + id, jbody('PATCH', body)).then(loadProps).catch(e => alert('❌ ' + e.message)); }
// ⏳ عدّاد تنازلي حيّ (يوم · ساعة · دقيقة) لعودة سيارة الكراء
function apCdText(sec) {
  if (sec <= 0) return '🟢 متاحة الآن';
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  const p = []; if (d > 0) p.push(d + ' يوم'); if (h > 0) p.push(h + ' ساعة'); p.push(m + ' دقيقة');
  return '⏳ ' + p.join(' و ');
}
setInterval(() => {
  document.querySelectorAll('#apTable [data-cd]').forEach(x => { x.textContent = apCdText(Math.floor(Number(x.dataset.cd) - Date.now() / 1000)); });
}, 1000);
async function apToggle(p) {
  const body = {};
  if (p.available) {
    // 🔴 ستُصبح مكريّة → حدّد وقت العودة لحساب العدّاد (أيام أو ساعات)
    const inp = prompt('⏳ حدّد وقت عودة السيارة للكراء:\n• اكتب عدد الأيام (مثال: 3)\n• أو اكتب «ساعات:12» لعدد الساعات', '3');
    if (inp === null) return;
    const v = String(inp).trim();
    const hm = /^(?:ساعات?|ساعة|س)[:\s]*(\d+(?:\.\d+)?)$/.exec(v);
    if (hm) body.return_hours = Number(hm[1]);
    else if (/^\d+(?:\.\d+)?$/.test(v) && Number(v) > 0) body.return_days = Number(v);
  }
  try { await A('properties/' + p.id + '/toggle', jbody('POST', body)); loadProps(); } catch (e) { alert('❌ ' + e.message); }
}
async function apOwnerCode(p) {
  if (p.owner_code) { alert('🔑 كود دخول صاحب السيارة: ' + p.owner_code + '\nسلّمه للمالك — يدخل به من بوابة /partner.html'); return; }
  if (!confirm('توليد كود دخول جديد لصاحب هذه السيارة (CAR-XXXX)؟')) return;
  try { const r = await A('properties/' + p.id + '/owner-code', { method: 'POST' }); alert('🔑 كود دخول صاحب السيارة: ' + r.code + '\nسلّمه للمالك — يدخل به من بوابة /partner.html'); loadProps(); }
  catch (e) { alert('❌ ' + e.message); }
}
async function apNotify(q) {
  if (!confirm('إرسال إشعار لصاحب العرض ' + (q.prop_ref || '') + ' عبر بوت تيليغرام (باسم المنصة وبدون كشف بيانات الزبون)؟')) return;
  try {
    const r = await A('properties/requests/' + q.id + '/notify-owner', { method: 'POST' });
    loadProps();
    if (r.whatsapp) window.open(r.whatsapp, '_blank');
    alert('✔ تم الإرسال عبر تيليغرام: ' + (r.telegram_sent ? 'نجح' : 'فشل (استعمل واتساب المالك)'));
  } catch (e) { alert('❌ ' + e.message); }
}
async function apBooking(q, st) {
  const label = st === 'confirmed' ? 'اعتماد الحجز (وتُصبح السيارة 🔴 مكريّة تلقائياً)' : 'رفض الحجز';
  if (!confirm(label + ' — الطلب #' + q.id + '؟')) return;
  try { await A('properties/requests/' + q.id + '/booking', jbody('POST', { booking_status: st })); loadProps(); }
  catch (e) { alert('❌ ' + e.message); }
}

async function loadProps() {
  apEnsureMap(); setTimeout(() => apMap.invalidateSize(), 80);
  let d; try { d = await A('properties'); }
  catch (e) { $('apTable').textContent = '❌ ' + e.message; return; }
  KMX = Number(d.km_extra_price || 0); $('apKmx').value = KMX;

  const t = $('apTable'); t.textContent = '';
  t.append(el('tr', {}, ...['المرجع', 'العنوان والموقع', 'الفئة', 'السعر', 'العمولة', 'المالك (سري)', 'هاتف المالك (سري)', 'الحالة', 'التوفّر / كود المالك', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.properties || []).forEach(p => {
    const isCar = p.kind === 'car_rent';
    const av = isCar ? el('span', { className: 'tag ' + (p.available ? 'g' : 'r'), textContent: p.available ? '🟢 متاحة' : '🔴 مكريّة' }) : el('span', { textContent: '—' });
    const codeEl = isCar ? el('div', { className: 'msg', style: 'direction:ltr;font-size:12px', textContent: '🔑 ' + (p.owner_code || 'لا كود بعد') }) : '';
    const avCell = el('td', {}, av, codeEl);
    if (isCar && !p.available && p.return_at) {
      const cdiv = el('div', { className: 'msg', style: 'font-weight:800;font-size:12px;color:#c00;margin-top:3px' });
      cdiv.dataset.cd = p.return_at; cdiv.textContent = apCdText(Math.floor(p.return_at - Date.now() / 1000));
      avCell.append(cdiv);
    }
    const acts = el('td', {});
    if (p.status !== 'approved') acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '✅ اعتماد', onclick: () => apPatch(p.id, { status: 'approved' }) }), ' ');
    if (isCar) {
      acts.append(el('button', { type: 'button', className: 'btn sm ' + (p.available ? 'red' : 'green'), textContent: p.available ? '🔴 اجعلها مكريّة' : '🟢 اجعلها متاحة', onclick: () => apToggle(p) }), ' ');
      acts.append(el('button', { type: 'button', className: 'btn sm blue', textContent: '🔑 كود المالك', onclick: () => apOwnerCode(p) }), ' ');
    }
    acts.append(el('button', { type: 'button', className: 'btn sm blue', textContent: '✏️ تعديل', onclick: () => apFill(p) }), ' ');
    acts.append(p.active
      ? el('button', { type: 'button', className: 'btn sm red', textContent: '🗑 إيقاف', onclick: async () => { if (confirm('إيقاف عرض ' + p.ref + '؟')) { await A('properties/' + p.id, { method: 'DELETE' }); loadProps(); } } })
      : el('button', { type: 'button', className: 'btn sm green', textContent: '↩ إعادة', onclick: () => apPatch(p.id, { active: 1 }) }));
    t.append(el('tr', {},
      el('td', { textContent: p.ref }),
      el('td', {}, el('b', { textContent: p.title }), p.location_label ? el('div', { className: 'msg', style: 'font-size:12px', textContent: '📍 ' + p.location_label }) : ''),
      el('td', { textContent: PROP_KIND_AR[p.kind] || p.kind }),
      el('td', { textContent: p.price_on_talk ? '💬 عند التحدث' : money(p.price) }),
      el('td', { textContent: money(p.commission_dzd || 0) }),
      el('td', { textContent: p.owner_name || '—' }),
      el('td', {}, el('a', { href: 'tel:' + (p.contact_phone || ''), textContent: p.contact_phone || '—' })),
      el('td', { textContent: PROP_ST[p.status] || p.status }),
      avCell,
      acts));
  });
  if (!(d.properties || []).length) t.append(el('tr', {}, el('td', { colSpan: 10, textContent: 'لا توجد عروض بعد' })));

  const r = $('apReqs'); r.textContent = '';
  r.append(el('tr', {}, ...['#', 'العرض', 'الزبون (سري للمدير)', 'هاتف الزبون (سري)', 'أيام الكراء', '📸 رخصة السياقة', 'ملاحظة', 'حالة الحجز', 'إشعار المالك', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.requests || []).forEach(q => {
    const isCar = q.prop_kind === 'car_rent';
    const lic = q.license_fid
      ? el('img', { className: 'lic-img', src: licSrc(q.license_fid), title: 'انقر لعرض الحجم الكامل', onclick: () => window.open(licSrc(q.license_fid), '_blank') })
      : el('span', { className: 'msg', textContent: '—' });
    const bk = BOOK_ST[q.booking_status] || [PROP_REQ_ST[q.status] || q.booking_status || '—', ''];
    const reqActs = el('td', {});
    if (isCar && q.booking_status !== 'confirmed') reqActs.append(el('button', { type: 'button', className: 'btn sm green', textContent: '✅ اعتماد الحجز', onclick: () => apBooking(q, 'confirmed') }), ' ');
    if (isCar && q.booking_status !== 'declined') reqActs.append(el('button', { type: 'button', className: 'btn sm red', textContent: '🚫 رفض الحجز', onclick: () => apBooking(q, 'declined') }), ' ');
    reqActs.append(el('button', { type: 'button', className: 'btn sm blue', textContent: '📩 إشعار المالك', onclick: () => apNotify(q) }));
    reqActs.append(' ', blkBtn(q.phone, 'estate', 'PROP-' + q.id));
    r.append(el('tr', {},
      el('td', { textContent: q.id }),
      el('td', {}, el('b', { textContent: q.prop_ref || '—' }), el('div', { className: 'msg', style: 'font-size:12px', textContent: q.prop_title || '' })),
      el('td', { textContent: q.customer_name }),
      el('td', {}, el('a', { href: 'tel:' + q.phone, textContent: q.phone })),
      el('td', { textContent: q.car_days ? q.car_days + ' يوم' : '—' }),
      el('td', {}, lic),
      el('td', { textContent: q.note || '—' }),
      el('td', {}, el('span', { className: 'tag ' + bk[1], textContent: bk[0] })),
      el('td', { textContent: q.owner_notified ? '✅ أُشعر' : '—' }),
      reqActs));
  });
  if (!(d.requests || []).length) r.append(el('tr', {}, el('td', { colSpan: 10, textContent: 'لا توجد طلبات بعد' })));
}
apSyncKind();
window.SERVICE_LOADERS['props'] = loadProps;

// ---------- 🛍️ رواق المنشورات والسوق (اعتماد · عمولة · طلبات المشترين بسرية كاملة) ----------
const MKT_CAT_AR = { phones: '📱 هواتف وإلكترونيات', furniture: '🛋️ أثاث ومنزل', vehicles: '🚲 دراجات ومركبات', clothing: '👕 ملابس وإكسسوارات', misc: '📦 أغراض متنوعة' };
const MKT_COND_AR = { new: '✨ جديد', used: '♻️ مستعمل نظيف' };
const MKT_ST = { pending: '⏳ بانتظار الاعتماد', approved: '✅ معتمد ومنشور', rejected: '🚫 مرفوض' };
const MKT_ORD_ST = { new: '🆕 جديد', contacted: '📩 تم التواصل', closed: '🏁 مغلق' };
const mktArr = v => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
// صور المنشورات غير المعتمدة تتطلّب رمز المدير
const mktImgSrc = fid => API_ROOT + 'photo-market?fid=' + encodeURIComponent(fid) + '&t=' + encodeURIComponent(TOKEN);

const mkPatch = (id, body) => A('market/posts/' + id, jbody('PATCH', body)).then(loadMarket).catch(e => alert('❌ ' + e.message));
async function mkNotify(o) {
  if (!confirm('إرسال إشعار للبائع ' + (o.post_ref || '') + ' عبر بوت تيليغرام (باسم المنصة وبدون كشف بيانات المشتري)؟')) return;
  try {
    const r = await A('market/orders/' + o.id + '/notify-seller', { method: 'POST' });
    loadMarket();
    if (r.whatsapp) window.open(r.whatsapp, '_blank');
    alert('✔ تم الإرسال عبر تيليغرام: ' + (r.telegram_sent ? 'نجح' : 'فشل (استعمل واتساب البائع)'));
  } catch (e) { alert('❌ ' + e.message); }
}
async function mkOrderStatus(o, st) {
  try { await A('market/orders/' + o.id + '/status', jbody('POST', { status: st })); loadMarket(); }
  catch (e) { alert('❌ ' + e.message); }
}

async function loadMarket() {
  let d; try { d = await A('market'); }
  catch (e) { $('mkTable').textContent = '❌ ' + e.message; return; }

  const t = $('mkTable'); t.textContent = '';
  t.append(el('tr', {}, ...['المرجع', 'الغرض', 'القسم', 'الحالة', 'السعر', 'العمولة (دج)', 'البائع (سري)', 'هاتف البائع (سري)', 'حالة النشر', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.posts || []).forEach(p => {
    const imgs = mktArr(p.images);
    const thumb = imgs.length
      ? el('img', { className: 'lic-img', style: 'max-width:90px', src: mktImgSrc(imgs[0]), title: 'انقر لعرض الحجم الكامل', onclick: () => window.open(mktImgSrc(imgs[0]), '_blank') })
      : el('span', { className: 'msg', textContent: '—' });
    const comm = el('input', { type: 'number', min: 0, value: p.commission_dzd || 0, style: 'width:90px;margin:0' });
    const saveComm = el('button', { type: 'button', className: 'btn sm blue', textContent: '💾', title: 'حفظ العمولة', onclick: () => mkPatch(p.id, { commission_dzd: comm.value }) });
    const acts = el('td', {});
    if (p.status !== 'approved') acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '✅ اعتماد ونشر', onclick: () => mkPatch(p.id, { status: 'approved', commission_dzd: comm.value }) }), ' ');
    if (p.status !== 'rejected') acts.append(el('button', { type: 'button', className: 'btn sm', textContent: '🚫 رفض', onclick: () => mkPatch(p.id, { status: 'rejected' }) }), ' ');
    acts.append(el('button', { type: 'button', className: 'btn sm ' + (p.sold ? 'green' : 'blue'), textContent: p.sold ? '↩ متاح للبيع' : '✅ تم البيع', title: p.sold ? 'إلغاء شارة «تم البيع»' : 'تعليم المنشور «تم البيع (تباعت)»', onclick: () => mkPatch(p.id, { sold: p.sold ? 0 : 1 }) }), ' ');
    acts.append(p.active
      ? el('button', { type: 'button', className: 'btn sm red', textContent: '🗑 حذف', onclick: async () => { if (confirm('حذف المنشور ' + p.ref + ' من العرض؟')) { await A('market/posts/' + p.id, { method: 'DELETE' }); loadMarket(); } } })
      : el('button', { type: 'button', className: 'btn sm green', textContent: '↩ إعادة', onclick: () => mkPatch(p.id, { active: 1 }) }));
    t.append(el('tr', {},
      el('td', { textContent: p.ref }),
      el('td', {}, el('b', { textContent: p.title }), el('div', { style: 'margin-top:4px' }, thumb)),
      el('td', { textContent: MKT_CAT_AR[p.category] || p.category }),
      el('td', { textContent: MKT_COND_AR[p.item_condition] || p.item_condition }),
      el('td', { textContent: p.price_on_talk || !p.price ? '💬 عند التحدث' : money(p.price) }),
      el('td', {}, comm, ' ', saveComm),
      el('td', { textContent: p.seller_name || '—' }),
      el('td', {}, el('a', { href: 'tel:' + (p.seller_phone || ''), textContent: p.seller_phone || '—' })),
      el('td', { textContent: (MKT_ST[p.status] || p.status) + (p.active ? '' : ' (موقوف)') + (p.sold ? ' · 🏷️ تم البيع' : '') }),
      acts));
  });
  if (!(d.posts || []).length) t.append(el('tr', {}, el('td', { colSpan: 10, textContent: 'لا توجد منشورات بعد' })));

  const r = $('mkOrders'); r.textContent = '';
  r.append(el('tr', {}, ...['#', 'المنشور', 'المشتري (سري للمدير)', 'هاتف المشتري (سري)', 'ملاحظة', 'حالة الطلب', 'إشعار البائع', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.orders || []).forEach(o => {
    const acts = el('td', {});
    acts.append(el('button', { type: 'button', className: 'btn sm blue', textContent: '📩 إشعار البائع', onclick: () => mkNotify(o) }), ' ');
    if (o.status !== 'contacted') acts.append(el('button', { type: 'button', className: 'btn sm', textContent: '📩 تم التواصل', onclick: () => mkOrderStatus(o, 'contacted') }), ' ');
    if (o.status !== 'closed') acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '🏁 إغلاق', onclick: () => mkOrderStatus(o, 'closed') }), ' ');
    acts.append(blkBtn(o.phone, 'market', 'MKT-' + (o.post_ref || o.id)));
    // 🧠 نافذة الطلب الذكية: طريقة الاستلام + طريقة الدفع (رصيد Go / طلب عادي بمهلة)
    const fillTxt = o.fulfillment === 'pickup' ? '🏪 استلام مباشر' : '🛵 توصيل لباب الدار';
    const payTxt = o.pay_mode === 'go'
      ? `💳 رصيد Go مدفوع${o.delivery_fee_dzd ? ' (+توصيل ' + money(o.delivery_fee_dzd) + ')' : ''}`
      : '💵 طلب عادي (نقداً عند الاستلام)';
    const extra = [];
    if (o.pay_mode === 'go') {
      if (o.custody_dzd) extra.push('🏦 عهدة المقر: ' + money(o.custody_dzd));
      if (o.delivery_order_code) extra.push('🛵 توصيل تلقائي: ' + o.delivery_order_code);
    } else if (o.hold_state === 'active' && o.hold_until) {
      extra.push('⏳ مهلة الحجز حتى ' + new Date(Number(o.hold_until) * 1000).toLocaleTimeString('ar-DZ', { hour: '2-digit', minute: '2-digit' }));
    } else if (o.hold_state === 'expired') extra.push('⌛ انتهت المهلة — أُلغي الحجز');
    r.append(el('tr', {},
      el('td', { textContent: o.id }),
      el('td', {}, el('b', { textContent: o.post_ref || '—' }), el('div', { className: 'msg', style: 'font-size:12px', textContent: o.post_title || '' })),
      el('td', { textContent: o.customer_name }),
      el('td', {}, el('a', { href: 'tel:' + o.phone, textContent: o.phone }), o.address ? el('div', { className: 'msg', style: 'font-size:12px', textContent: '📍 ' + o.address }) : ''),
      el('td', {}, el('div', { style: 'font-size:12px', textContent: fillTxt }), el('div', { style: 'font-size:12px', textContent: payTxt }), ...extra.map(x => el('div', { className: 'msg', style: 'font-size:12px', textContent: x })), o.note ? el('div', { className: 'msg', style: 'font-size:12px', textContent: '💬 ' + o.note }) : ''),
      el('td', { textContent: MKT_ORD_ST[o.status] || o.status }),
      el('td', { textContent: o.owner_notified ? '✅ أُشعر' : '—' }),
      acts));
  });
  if (!(d.orders || []).length) r.append(el('tr', {}, el('td', { colSpan: 8, textContent: 'لا توجد طلبات شراء بعد' })));
}
window.SERVICE_LOADERS['market'] = loadMarket;

// ---------- 🎮 بلاي ستيشن (أجهزة · حجوزات · أسئلة) ----------
const PS_BK_ST = { pending: '⏳ جديد', confirmed: '✅ مؤكّد', done: '🏁 منتهٍ', cancelled: '❌ ملغى' };
const PS_CONS_ST = { available: '🟢 متاح', busy: '🔴 مشغول', maintenance: '🛠️ صيانة' };
const psGames = g => (g || '').split('|').filter(Boolean).join('، ') || '—';
async function loadPs() {
  let d; try { d = await A('ps/consoles'); } catch (e) { $('pstable').textContent = '❌ ' + e.message; return; }
  const c = $('pstable'); c.textContent = '';
  c.append(el('tr', {}, ...['الجهاز', 'الألعاب', 'سعر الساعة', 'الحالة', 'إجراء'].map(x => el('th', { textContent: x }))));
  (d.consoles || []).forEach(x => {
    const acts = el('td', {});
    ['available', 'busy', 'maintenance'].forEach(st => {
      if (x.status === st) return;
      acts.append(el('button', { type: 'button', className: 'btn sm', textContent: PS_CONS_ST[st], onclick: () => A('ps/consoles/' + x.id, jbody('PATCH', { status: st })).then(loadPs).catch(e => alert('❌ ' + e.message)) }), ' ');
    });
    c.append(el('tr', {},
      el('td', { textContent: x.label }),
      el('td', { textContent: psGames(x.games) }),
      el('td', { textContent: money(x.price_hour) }),
      el('td', { textContent: PS_CONS_ST[x.status] || x.status }),
      acts));
  });
  if (!(d.consoles || []).length) c.append(el('tr', {}, el('td', { colSpan: 5, textContent: 'لا أجهزة بعد.' })));

  const b = $('psbookings'); b.textContent = '';
  b.append(el('tr', {}, ...['المرجع', 'الجهاز', 'الزبون', 'الهاتف', 'اللعبة', 'المدة', 'الإجمالي', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.bookings || []).forEach(o => {
    const dev = (d.consoles || []).find(x => x.id === o.console_id);
    const acts = el('td', {});
    if (o.status === 'pending') acts.append(el('button', { type: 'button', className: 'btn sm blue', textContent: '✅ تأكيد', onclick: () => A('ps/bookings/' + o.id, jbody('PATCH', { status: 'confirmed' })).then(loadPs).catch(e => alert('❌ ' + e.message)) }), ' ');
    if (o.status !== 'done' && o.status !== 'cancelled') acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '🏁 إنهاء', onclick: () => A('ps/bookings/' + o.id, jbody('PATCH', { status: 'done' })).then(loadPs).catch(e => alert('❌ ' + e.message)) }), ' ');
    if (o.status !== 'cancelled' && o.status !== 'done') acts.append(el('button', { type: 'button', className: 'btn sm red', textContent: '❌ إلغاء', onclick: () => A('ps/bookings/' + o.id, jbody('PATCH', { status: 'cancelled' })).then(loadPs).catch(e => alert('❌ ' + e.message)) }), ' ');
    acts.append(blkBtn(o.customer_phone, 'ps', o.ref));
    b.append(el('tr', {},
      el('td', { style: 'direction:ltr', textContent: o.ref }),
      el('td', { textContent: dev ? dev.label : '—' }),
      el('td', { textContent: o.customer_name }),
      el('td', {}, el('a', { href: 'tel:' + o.customer_phone, textContent: o.customer_phone })),
      el('td', { textContent: o.game || '—' }),
      el('td', { textContent: o.hours + ' س' }),
      el('td', { textContent: money(o.total) }),
      el('td', { textContent: PS_BK_ST[o.status] || o.status }),
      acts));
  });
  if (!(d.bookings || []).length) b.append(el('tr', {}, el('td', { colSpan: 9, textContent: 'لا حجوزات بعد.' })));

  const q = $('psquestions'); q.textContent = '';
  q.append(el('tr', {}, ...['#', 'الاسم', 'الهاتف', 'السؤال', 'الحالة', 'إجراء'].map(x => el('th', { textContent: x }))));
  (d.questions || []).forEach(x => {
    q.append(el('tr', {},
      el('td', { textContent: x.id }),
      el('td', { textContent: x.customer_name }),
      el('td', {}, el('a', { href: 'tel:' + x.phone, textContent: x.phone })),
      el('td', { textContent: x.question }),
      el('td', { textContent: x.answered ? '✅ تمت الإجابة' : '⏳ بانتظار الرد' }),
      el('td', {}, x.answered ? el('span', { className: 'msg', textContent: '—' }) : el('button', { type: 'button', className: 'btn sm green', textContent: '✅ تمت الإجابة', onclick: () => A('ps/questions/' + x.id + '/answer', { method: 'POST' }).then(loadPs).catch(e => alert('❌ ' + e.message)) }))));
  });
  if (!(d.questions || []).length) q.append(el('tr', {}, el('td', { colSpan: 6, textContent: 'لا أسئلة بعد.' })));
}
window.SERVICE_LOADERS['ps'] = loadPs;

$('psadd').onclick = async () => {
  const em = $('pserr'); em.textContent = '';
  try {
    await A('ps/consoles', jbody('POST', { label: $('psn').value.trim(), games: $('psg').value.trim(), price_hour: $('pspr').value }));
    $('psn').value = $('psg').value = $('pspr').value = '';
    loadPs();
  } catch (e) { em.textContent = e.message; }
};

// ---------- 🌲 الحظيرة الوطنية المداد — صور الزوار (مراجعة · اعتماد · حذف) ----------
const MEDAD_ST = { pending: '⏳ بانتظار الاعتماد', approved: '✅ معتمد ومنشور', rejected: '🚫 مرفوض' };
// صور الحظيرة غير المعتمدة تتطلّب رمز المدير
const medadImgSrc = fid => API_ROOT + 'photo-medad?fid=' + encodeURIComponent(fid) + '&t=' + encodeURIComponent(TOKEN);
const mdPatch = (id, body) => A('medad/photos/' + id, jbody('PATCH', body)).then(loadMedad).catch(e => alert('❌ ' + e.message));

async function loadMedad() {
  const t = $('mdTable'); t.textContent = '';
  let d; try { d = await A('medad'); } catch (e) { t.textContent = '❌ ' + e.message; return; }
  t.append(el('tr', {}, ...['المرجع', 'الصورة', 'صاحب الصورة', 'الوصف', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.photos || []).forEach(p => {
    const imgs = mktArr(p.images);
    const thumb = imgs.length
      ? el('img', { className: 'lic-img', style: 'max-width:90px', src: medadImgSrc(imgs[0]), title: 'انقر لعرض الحجم الكامل', onclick: () => window.open(medadImgSrc(imgs[0]), '_blank') })
      : el('span', { className: 'msg', textContent: '—' });
    const acts = el('td', {});
    if (p.status !== 'approved') acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '✅ اعتماد ونشر', onclick: () => mdPatch(p.id, { status: 'approved', active: 1 }) }), ' ');
    if (p.status !== 'rejected') acts.append(el('button', { type: 'button', className: 'btn sm', textContent: '🚫 رفض', onclick: () => mdPatch(p.id, { status: 'rejected' }) }), ' ');
    acts.append(p.active
      ? el('button', { type: 'button', className: 'btn sm red', textContent: '🗑 حذف', onclick: async () => { if (confirm('حذف صورة ' + p.ref + ' من العرض؟')) { await A('medad/photos/' + p.id, { method: 'DELETE' }); loadMedad(); } } })
      : el('button', { type: 'button', className: 'btn sm green', textContent: '↩ إعادة', onclick: () => mdPatch(p.id, { active: 1 }) }));
    t.append(el('tr', {},
      el('td', { textContent: p.ref }),
      el('td', {}, thumb),
      el('td', { textContent: p.visitor_name || '—' }),
      el('td', { textContent: p.caption || '—' }),
      el('td', { textContent: (MEDAD_ST[p.status] || p.status) + (p.active ? '' : ' (موقوف)') }),
      acts));
  });
  if (!(d.photos || []).length) t.append(el('tr', {}, el('td', { colSpan: 6, textContent: 'لا صور واردة بعد' })));
}
window.SERVICE_LOADERS['medad'] = loadMedad;

// ---------- 💳 محفظة Go + 👑 محلات VIP وعروض التخفيضات (PROMO) ----------
const VIP_ST = { pending: '⏳ بانتظار الاعتماد', approved: '✅ معتمد ومنشور', rejected: '🚫 مرفوض' };
const PROMO_ORD_ST = { new: '🆕 جديد', contacted: '📩 تم التواصل', closed: '🏁 مغلق' };
const VIP_REQ_ST = { pending: '⏳ بانتظار المراجعة', approved: '✅ مفعّل', rejected: '🚫 مرفوض' };
// صور عروض PROMO غير المعتمدة تتطلّب رمز المدير
const goImgSrc = fid => API_ROOT + 'photo-promo?fid=' + encodeURIComponent(fid) + '&t=' + encodeURIComponent(TOKEN);

$('goadd').onclick = async () => {
  const em = $('goerr'); em.textContent = '';
  try {
    const d = await A('go/cards', jbody('POST', { phone: $('goph').value.trim(), balance_dzd: $('gobal').value || 0 }));
    alert('✔ تم إصدار البطاقة: ' + d.code);
    $('goph').value = $('gobal').value = '';
    loadGo();
  } catch (e) { em.textContent = e.message; }
};
async function goTopup(id, act) {
  try { await A('go/topup/' + id + '/' + act, { method: 'POST' }); loadGo(); }
  catch (e) { alert('❌ ' + e.message); }
}
async function goVip(sh) {
  const next = sh.is_vip ? 0 : 1;
  if (!confirm((next ? '👑 تفعيل' : '⛔ إيقاف') + ' اشتراك VIP للمحل: ' + sh.name + '؟')) return;
  try { await A('partners/' + sh.id + '/vip', jbody('POST', { is_vip: next })); loadGo(); }
  catch (e) { alert('❌ ' + e.message); }
}
const promoPatch = (id, body) => A('promos/' + id, jbody('PATCH', body)).then(loadGo).catch(e => alert('❌ ' + e.message));
async function promoDel(p) {
  if (!confirm('حذف عرض ' + p.ref + ' من واجهة VIP الرئيسية؟')) return;
  try { await A('promos/' + p.id, { method: 'DELETE' }); loadGo(); } catch (e) { alert('❌ ' + e.message); }
}
// 🏆 منح/سحب الكأس الذهبية (سومة ممتازة — يبرز العرض في صدارة «🔥 العروض الخاصة»)
async function promoCup(p) {
  const give = p.golden_cup ? 0 : 1;
  if (!confirm(give ? '🏆 منح الكأس الذهبية للعرض ' + p.ref + ' كسومة ممتازة؟' : '↩️ سحب الكأس الذهبية من العرض ' + p.ref + '؟')) return;
  try { await A('promos/' + p.id + '/golden-cup', jbody('POST', { golden_cup: give })); loadGo(); }
  catch (e) { alert('❌ ' + e.message); }
}
// ⚠️ السعر غالي — إلغاء العرض الخاص وإرجاع الرصيد لصاحب المحل (الوضع المدفوع)
async function promoRejectPrice(p) {
  const paid = Number(p.paid_dzd || 0);
  const msg = '⚠️ إلغاء العرض الخاص ' + p.ref + ' («' + (p.title || '') + '»)\n' +
    'سيُزال فوراً من «🔥 العروض الخاصة».' +
    (paid > 0 ? '\n💵 سيُرجَع ' + money(paid) + ' إلى رصيد «رصيد Go» لصاحب المحل.' : '\n(الوضع المجاني — لا رسوم لإرجاعها).') +
    '\n\nهل أنت متأكد؟';
  if (!confirm(msg)) return;
  const reason = (prompt('سبب الإلغاء (اختياري):', 'السعر غالي — لم يُعتمد العرض الخاص') || '').trim();
  try { const d = await A('promos/' + p.id + '/reject-price', jbody('POST', { reason })); loadGo(); alert(d.refunded_dzd > 0 ? '✔ أُلغي العرض وأُرجِع ' + money(d.refunded_dzd) + ' لرصيد Go.' : '✔ أُلغي العرض من العروض الخاصة.'); }
  catch (e) { alert('❌ ' + e.message); }
}
async function promoOrdSt(o, st) {
  try { await A('promo-orders/' + o.id + '/status', jbody('POST', { status: st })); loadGo(); }
  catch (e) { alert('❌ ' + e.message); }
}
async function vipReqAct(id, act) {
  try { await A('vip-shops/requests/' + id + '/' + act, { method: 'POST' }); loadGo(); }
  catch (e) { alert('❌ ' + e.message); }
}
// 🏦 تأكيد تسليم عهدة مقر Theniet Go (ماتن) نقداً لصاحب المحل/البائع
async function custodyCollect(id) {
  if (!confirm('تأكيد تسليم مبلغ العهدة نقداً لصاحبه من مقر Theniet Go (ماتن)؟')) return;
  try { await A('custody/' + id + '/collect', { method: 'POST' }); loadGo(); }
  catch (e) { alert('❌ ' + e.message); }
}

async function loadGo() {
  let d; try { d = await A('go'); } catch (e) { $('gotable').textContent = '❌ ' + e.message; return; }

  const t = $('gotable'); t.textContent = '';
  t.append(el('tr', {}, ...['الكود', 'الهاتف', 'الرصيد', 'الحالة'].map(x => el('th', { textContent: x }))));
  (d.cards || []).forEach(c => t.append(el('tr', {},
    el('td', { style: 'direction:ltr', textContent: c.code }),
    el('td', {}, el('a', { href: 'tel:' + (c.phone || ''), textContent: c.phone || '—' })),
    el('td', { textContent: money(c.balance_dzd) }),
    el('td', { textContent: c.active ? '🟢 نشطة' : '⛔ موقوفة' }))));
  if (!(d.cards || []).length) t.append(el('tr', {}, el('td', { colSpan: 4, textContent: 'لا بطاقات بعد' })));

  const r = $('goreqs'); r.textContent = '';
  r.append(el('tr', {}, ...['#', 'البطاقة', 'الهاتف', 'المبلغ', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.requests || []).forEach(q => {
    const acts = el('td', {});
    if (q.status === 'pending') {
      acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '✅ اعتماد', onclick: () => goTopup(q.id, 'approve') }), ' ');
      acts.append(el('button', { type: 'button', className: 'btn sm red', textContent: '🚫 رفض', onclick: () => goTopup(q.id, 'reject') }));
    } else acts.append('—');
    r.append(el('tr', {},
      el('td', { textContent: q.id }),
      el('td', { style: 'direction:ltr', textContent: q.card_code || '—' }),
      el('td', { textContent: q.phone || '—' }),
      el('td', { textContent: money(q.amount_dzd) }),
      el('td', { textContent: q.status }),
      acts));
  });
  if (!(d.requests || []).length) r.append(el('tr', {}, el('td', { colSpan: 6, textContent: 'لا طلبات شحن بعد' })));

  const s = $('goshops'); s.textContent = '';
  s.append(el('tr', {}, ...['المرجع', 'المحل', 'المنطقة', 'السقف', 'الخصم', 'الحالة', 'اشتراك VIP', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.shops || []).forEach(sh => {
    s.append(el('tr', {},
      el('td', { style: 'direction:ltr', textContent: sh.ref || '—' }),
      el('td', {}, el('b', { textContent: sh.name })),
      el('td', { textContent: sh.area || '—' }),
      el('td', { textContent: money(sh.quota_dzd || 0) }),
      el('td', { textContent: (sh.discount_pct || 0) + '%' }),
      el('td', { textContent: sh.active ? '🟢 نشط' : '⛔ موقوف' }),
      el('td', {}, el('span', { className: 'tag ' + (sh.is_vip ? 'g' : 'r'), textContent: sh.is_vip ? '👑 VIP' : '—' })),
      el('td', {}, el('button', { type: 'button', className: 'btn sm ' + (sh.is_vip ? 'red' : 'green'), textContent: sh.is_vip ? '⛔ إيقاف VIP' : '👑 تفعيل اشتراك VIP', onclick: () => goVip(sh) }))));
  });
  if (!(d.shops || []).length) s.append(el('tr', {}, el('td', { colSpan: 8, textContent: 'لا محلات متعاقدة بعد' })));

  let pd; try { pd = await A('promos'); } catch (e) { $('promoTable').textContent = '❌ ' + e.message; return; }

  const pt = $('promoTable'); pt.textContent = '';
  pt.append(el('tr', {}, ...['المرجع', 'المحل', 'العرض', 'الصور', 'السعر', 'الحالة', '🏆 الكأس', 'رقابة السعر / إجراءات'].map(x => el('th', { textContent: x }))));
  (pd.promos || []).forEach(p => {
    const imgs = mktArr(p.images);
    const thumb = imgs.length
      ? el('img', { className: 'lic-img', style: 'max-width:70px', src: goImgSrc(imgs[0]), title: 'انقر لعرض الحجم الكامل', onclick: () => window.open(goImgSrc(imgs[0]), '_blank') })
      : el('span', { className: 'msg', textContent: '—' });
    const acts = el('td', {});
    // 🏆 منح/سحب الكأس الذهبية (سومة ممتازة) — يُبرز العرض في صدارة «🔥 العروض الخاصة»
    acts.append(el('button', { type: 'button', className: 'btn sm ' + (p.golden_cup ? 'red' : 'green'), textContent: p.golden_cup ? '↩️ إزالة الكأس' : '🏆 الكأس الذهبية', title: 'سومة ممتازة', onclick: () => promoCup(p) }), ' ');
    // ⚠️ السعر غالي — إلغاء فوري من العروض الخاصة + إرجاع الرصيد إن دُفع
    acts.append(el('button', { type: 'button', className: 'btn sm red', textContent: '⚠️ السعر غالي', title: 'إلغاء العرض الخاص وإرجاع الرصيد', onclick: () => promoRejectPrice(p) }), ' ');
    if (p.status !== 'approved') acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '✅ اعتماد ونشر', onclick: () => promoPatch(p.id, { status: 'approved', active: 1 }) }), ' ');
    if (p.status !== 'rejected') acts.append(el('button', { type: 'button', className: 'btn sm', textContent: '🚫 رفض', onclick: () => promoPatch(p.id, { status: 'rejected' }) }), ' ');
    acts.append(p.active
      ? el('button', { type: 'button', className: 'btn sm red', textContent: '🗑 حذف', onclick: () => promoDel(p) })
      : el('button', { type: 'button', className: 'btn sm green', textContent: '↩ إعادة', onclick: () => promoPatch(p.id, { active: 1 }) }));
    const cupCell = p.golden_cup
      ? el('span', { className: 'tag g', textContent: '🏆 كأس ذهبية' })
      : el('span', { className: 'msg', style: 'font-size:12px', textContent: '—' });
    pt.append(el('tr', {},
      el('td', { style: 'direction:ltr', textContent: p.ref }),
      el('td', {}, el('b', { textContent: p.shop_name || '—' }), el('div', { className: 'msg', style: 'font-size:12px', textContent: (p.shop_ref || '') + (p.shop_is_vip ? ' 👑 VIP' : ' ⚠️ غير مشترك VIP') })),
      el('td', {}, el('b', { textContent: p.title }), p.details ? el('div', { className: 'msg', style: 'font-size:12px', textContent: p.details }) : '', p.reject_reason ? el('div', { className: 'msg err', style: 'font-size:12px', textContent: '⚠️ ' + p.reject_reason }) : ''),
      el('td', {}, thumb),
      el('td', {}, el('div', { textContent: money(p.old_price) + ' → ' + money(p.promo_price) + ' (-' + p.discount_pct + '%)' }), Number(p.paid_dzd || 0) > 0 ? el('div', { className: 'msg', style: 'font-size:12px', textContent: '💵 مدفوع: ' + money(p.paid_dzd) + ' (يُرجَع عند الإلغاء)' }) : ''),
      el('td', { textContent: VIP_ST[p.status] || p.status }),
      el('td', {}, cupCell),
      acts));
  });
  if (!(pd.promos || []).length) pt.append(el('tr', {}, el('td', { colSpan: 8, textContent: 'لا عروض PROMO بعد' })));

  const po = $('promoOrders'); po.textContent = '';
  po.append(el('tr', {}, ...['#', 'العرض', 'المحل', 'الزبون (سري للمدير)', 'الهاتف (سري)', 'العنوان', 'ملاحظة', '💰 القيمة / التوجيه', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (pd.orders || []).forEach(o => {
    const acts = el('td', {});
    if (o.status !== 'contacted') acts.append(el('button', { type: 'button', className: 'btn sm', textContent: '📩 تم التواصل', onclick: () => promoOrdSt(o, 'contacted') }), ' ');
    if (o.status !== 'closed') acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '🏁 إغلاق', onclick: () => promoOrdSt(o, 'closed') }));
    const routeTxt = o.routing_mode === 'free' ? '🎁 وضع مجاني — وصل لصاحب المحل مباشرة' : '💳 وضع مدفوع — عبر المدير ثم المشرفين';
    const fillTxt = o.fulfillment === 'pickup' ? '🏪 استلام من المحل' : '🛵 مع التوصيل';
    // 💳/💵 طريقة الدفع والحجز: رصيد Go مدفوع مسبقاً · أو طلب عادي نقداً بمهلة (عدّاد تنازلي)
    const payTxt = o.pay_mode === 'go'
      ? `💳 رصيد Go مدفوع${o.delivery_fee_dzd ? ' (+ توصيل ' + money(o.delivery_fee_dzd) + ')' : ''}`
      : '💵 طلب عادي (نقداً عند الاستلام)';
    const payExtra = [];
    if (o.pay_mode === 'go') {
      if (o.custody_dzd) payExtra.push('🏦 عهدة المقر: ' + money(o.custody_dzd));
      if (o.delivery_order_code) payExtra.push('🛵 توصيل تلقائي: ' + o.delivery_order_code);
    } else if (o.hold_state === 'active' && o.hold_until) {
      payExtra.push('⏳ مهلة الحجز حتى ' + new Date(Number(o.hold_until) * 1000).toLocaleTimeString('ar-DZ', { hour: '2-digit', minute: '2-digit' }));
    } else if (o.hold_state === 'expired') payExtra.push('⌛ انتهت المهلة — أُلغي الحجز');
    po.append(el('tr', {},
      el('td', { textContent: o.id }),
      el('td', {}, el('b', { textContent: o.promo_ref || '—' }), el('div', { className: 'msg', style: 'font-size:12px', textContent: o.promo_title || '' })),
      el('td', { textContent: o.shop_name || '—' }),
      el('td', { textContent: o.customer_name }),
      el('td', {}, el('a', { href: 'tel:' + o.phone, textContent: o.phone })),
      el('td', { textContent: o.address || '—' }),
      el('td', { textContent: o.note || '—' }),
      el('td', {}, el('b', { textContent: money(o.amount_dzd || o.promo_price || 0) }), el('div', { className: 'msg', style: 'font-size:12px', textContent: fillTxt }), el('div', { className: 'msg', style: 'font-size:12px', textContent: routeTxt }), el('div', { className: 'msg', style: 'font-size:12px', textContent: payTxt }), ...payExtra.map(x => el('div', { className: 'msg', style: 'font-size:12px', textContent: x }))),
      el('td', { textContent: PROMO_ORD_ST[o.status] || o.status }),
      acts));
  });
  if (!(pd.orders || []).length) po.append(el('tr', {}, el('td', { colSpan: 10, textContent: 'لا طلبات على عروض VIP بعد' })));

  const vr = $('vipReqs'); vr.textContent = '';
  vr.append(el('tr', {}, ...['#', 'المحل', 'المرجع', 'الهاتف', 'ملاحظة', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (pd.vip_requests || []).forEach(q => {
    const acts = el('td', {});
    if (q.status === 'pending') {
      acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '✅ تفعيل VIP', onclick: () => vipReqAct(q.id, 'approve') }), ' ');
      acts.append(el('button', { type: 'button', className: 'btn sm red', textContent: '🚫 رفض', onclick: () => vipReqAct(q.id, 'reject') }));
    } else acts.append('—');
    vr.append(el('tr', {},
      el('td', { textContent: q.id }),
      el('td', { textContent: q.shop_name || '—' }),
      el('td', { style: 'direction:ltr', textContent: q.shop_ref || '—' }),
      el('td', {}, q.phone ? el('a', { href: 'tel:' + q.phone, textContent: q.phone }) : '—'),
      el('td', { textContent: q.note || '—' }),
      el('td', { textContent: VIP_REQ_ST[q.status] || q.status }),
      acts));
  });
  if (!(pd.vip_requests || []).length) vr.append(el('tr', {}, el('td', { colSpan: 7, textContent: 'لا طلبات اشتراك VIP بعد' })));

  // 🏦 سجل عهدة مقر Theniet Go (ماتن) — متابعة تسليم مبالغ السلع المدفوعة برصيد Go نقداً
  let cd; try { cd = await A('custody'); } catch (e) { $('custodyTable').textContent = '❌ ' + e.message; return; }
  const ct = $('custodyTable'); ct.textContent = '';
  const pend = Number(cd.pending_total || 0), coll = Number(cd.collected_total || 0);
  $('custodyTot').textContent = pend > 0
    ? `💰 تم دفع أسعار سلع عبر رصيد Go! إجمالي المبالغ المستحقة نقداً لأصحابها: ${money(pend)} — تفضّل بتسليمها من محل/مقر Theniet Go (ماتن). (مُسلَّم سابقاً: ${money(coll)})`
    : `✅ لا توجد مبالغ عهدة معلّقة — المُسلَّم سابقاً: ${money(coll)}`;
  ct.append(el('tr', {}, ...['#', 'النوع', 'السلعة', 'صاحب المحل/البائع', 'الزبون', 'المبلغ', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (cd.custody || []).forEach(c => {
    const acts = el('td', {});
    if (c.status === 'pending') acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '✅ تم التسليم', onclick: () => custodyCollect(c.id) }));
    else acts.append('—');
    ct.append(el('tr', {},
      el('td', { textContent: c.id }),
      el('td', { textContent: c.kind === 'promo' ? '🏪 عرض محل' : '🛍️ منشور سوق' }),
      el('td', {}, el('b', { textContent: c.item_title || '—' }), c.note ? el('div', { className: 'msg', style: 'font-size:12px', textContent: c.note }) : ''),
      el('td', {}, el('b', { textContent: c.shop_name || '—' }), c.seller_phone ? el('div', { className: 'msg', style: 'font-size:12px', textContent: c.seller_phone }) : ''),
      el('td', {}, el('span', { textContent: c.customer_name || '—' }), c.customer_phone ? el('div', { className: 'msg', style: 'font-size:12px', textContent: c.customer_phone }) : ''),
      el('td', { textContent: money(c.amount_dzd || 0) }),
      el('td', { textContent: c.status === 'collected' ? '✅ مُسلَّم' : '⏳ معلّق' }),
      acts));
  });
  if (!(cd.custody || []).length) ct.append(el('tr', {}, el('td', { colSpan: 8, textContent: 'لا سجلات عهدة بعد' })));
}
window.SERVICE_LOADERS['go'] = loadGo;

// ---------- 🤝 الشركاء والحسابات المسجّلة (بوابة «ادخل معنا») ----------
const SIGN_KIND = {
  market_seller: '🛍️ بائع رواق', shop: '🏪 محل / بيتزيريا', delivery: '🛵 سائق توصيل',
  taxi: '🚕 سيارة أجرة ولايات', estate: '🏠 عقار / كراء سيارات', pharmacy: '💊 صيدلية',
  bus: '🚌 حافلة نقل', agency: '✈️ وكالة سياحية', cameraman: '📸 مصوّر محترف'
};
async function ptFreeze(kind, s) {
  const next = s.frozen ? 0 : 1;
  const reason = next ? (prompt('🚫 سبب الحظر/التجميد (اختياري):', '') || '') : '';
  try { await A(kind + '/' + s.id + '/freeze', jbody('POST', { frozen: next, reason })); loadPartners(); }
  catch (e) { alert('❌ ' + e.message); }
}

// ===== 🔑 طلبات استرجاع الكود المنسي (شريك أخطأ في الكود وطلب استرجاعه) =====
let RECOV = [];
const waPhone = p => { const d = String(p || '').replace(/\D/g, '').replace(/^00213/, '').replace(/^213/, ''); return '213' + (d.startsWith('0') ? d.slice(1) : d); };
function recovWaLink(r) {
  const msg = `أهلاً بك في منصة Theniet Go في ثنية الحد ✨ بناءً على طلبك لاسترجاع بيانات الدخول، هذا هو الكود الخاص بحسابك (${r.name || 'حسابك'}): ${r.code || '—'}. نتمنى لك عملاً موفقاً معنا!`;
  return 'https://wa.me/' + waPhone(r.phone) + '?text=' + encodeURIComponent(msg);
}
async function recovDone(r) { try { await A('recoveries/' + r.id + '/handled', { method: 'POST' }); } catch { } setTimeout(loadRecov, 900); }
function recovRow(r) {
  const matched = r.matched ? el('span', { className: 'tag g', textContent: '✅ مطابق' }) : el('span', { className: 'tag r', textContent: '❓ غير مطابق' });
  const wa = el('a', {
    className: 'btn sm green', href: recovWaLink(r), target: '_blank', rel: 'noopener',
    textContent: '📲 إرسال الكود على رقمه الآن (واتساب)', onclick: () => recovDone(r)
  });
  return el('tr', {},
    el('td', { textContent: r.id }),
    el('td', {}, el('b', { textContent: r.name || '—' })),
    el('td', { textContent: SIGN_KIND[r.kind] || r.kind || '—' }),
    el('td', { textContent: r.specialization || '—' }),
    el('td', {}, el('a', { href: 'tel:' + r.phone, textContent: r.phone })),
    el('td', { style: 'direction:ltr' }, el('b', { textContent: r.code || '—' })),
    el('td', {}, matched),
    el('td', {}, wa));
}
async function loadRecov() {
  let d; try { d = await A('recoveries'); } catch { return; }
  RECOV = d.recoveries || [];
  const banner = $('recovBox');
  if (banner) {
    banner.textContent = '';
    if (!RECOV.length) banner.classList.add('hide');
    else {
      banner.classList.remove('hide');
      banner.append(
        el('h3', {}, '⚠️ تنبيه: شريك أخطأ في الكود وطلب استرجاعه'),
        el('div', { className: 'msg' }, `يوجد ${RECOV.length} طلب استرجاع بانتظار الإرسال — أرسل الكود من زرّ 📲 (واتساب) أسفل كل حالة.`));
      const bt = el('table', {}, el('tr', {}, ...['#', 'الشريك / المحل', 'النشاط', 'التخصص', 'الهاتف', 'الكود المسجّل', 'المطابقة', 'إجراءات'].map(x => el('th', { textContent: x }))));
      RECOV.forEach(r => bt.append(recovRow(r)));
      banner.append(bt);
    }
  }
  const t = $('ptRecov');
  if (t) {
    t.textContent = '';
    t.append(el('tr', {}, ...['#', 'الشريك / المحل', 'النشاط', 'التخصص', 'الهاتف', 'الكود المسجّل', 'المطابقة', 'إجراءات'].map(x => el('th', { textContent: x }))));
    if (!RECOV.length) t.append(el('tr', {}, el('td', { colSpan: 8, textContent: 'لا طلبات استرجاع حالياً ✅' })));
    else RECOV.forEach(r => t.append(recovRow(r)));
  }
  const c = $('ptRecovCount');
  if (c) c.textContent = RECOV.length ? `⚠️ عدد طلبات الاسترجاع غير المُعالَجة: ${RECOV.length}` : 'لا طلبات استرجاع حالياً ✅';
}
// 🎨 شعار البائع المرفوع من حسابه (يبقى ظاهراً للمدير العام مع كوده المحدَّث)
const sellerLogoImg = fid => API_ROOT + 'storefront-photo?fid=' + encodeURIComponent(fid);
const sellerLogoCell = logo => logo
  ? el('img', { src: sellerLogoImg(logo), alt: '', style: 'width:36px;height:36px;border-radius:9px;object-fit:cover;border:1px solid #253044;vertical-align:middle;margin-inline-end:8px' })
  : el('span', { className: 'tag', style: 'font-size:11px', textContent: '🎨 افتراضي' });

async function loadPartners() {
  let d; try { d = await A('signups'); } catch (e) { $('ptSignups').textContent = '❌ ' + e.message; return; }

  const t = $('ptSignups'); t.textContent = '';
  t.append(el('tr', {}, ...['#', 'الكود', 'النشاط', 'الاسم واللقب', 'الهاتف', 'الحي / المدينة', 'الموقع', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.signups || []).forEach(s => {
    const loc = (s.lat != null && s.lng != null)
      ? el('a', { className: 'btn sm blue', href: 'https://maps.google.com/?q=' + s.lat + ',' + s.lng, target: '_blank', rel: 'noopener', textContent: '🗺 خريطة' })
      : el('span', { className: 'msg', textContent: '—' });
    const isNew = !s.frozen && s.created_at && (Math.floor(Date.now() / 1000) - s.created_at) < 7 * 86400;
    t.append(el('tr', {},
      el('td', { textContent: s.id }),
      el('td', { style: 'direction:ltr', textContent: s.code }),
      el('td', { textContent: SIGN_KIND[s.kind] || s.kind }),
      el('td', {}, sellerLogoCell(s.logo_file_id), el('b', { textContent: s.name }), s.specialization ? el('div', { className: 'msg', style: 'font-size:12px', textContent: '🧩 ' + s.specialization }) : ''),
      el('td', {}, el('a', { href: 'tel:' + s.phone, textContent: s.phone })),
      el('td', { textContent: (s.area || '—') + (s.street ? ' — ' + s.street : '') }),
      el('td', {}, loc),
      el('td', {},
        s.frozen ? el('span', { className: 'tag r', textContent: '❄️ مجمّد' }) : el('span', { className: 'tag g', textContent: '🟢 نشط' }),
        isNew ? el('div', { style: 'margin-top:4px' }, el('span', { className: 'tag g', textContent: '🆕 حساب جديد تحت المراقبة' })) : '',
        s.frozen_reason ? el('div', { className: 'msg', style: 'font-size:12px', textContent: s.frozen_reason }) : ''),
      el('td', {}, el('button', { type: 'button', className: 'btn sm ' + (s.frozen ? 'green' : 'red'), textContent: s.frozen ? '✅ إعادة تفعيل' : '🚫 حظر وتجميد الحساب', onclick: () => ptFreeze('signups', s) }))));
  });
  if (!(d.signups || []).length) t.append(el('tr', {}, el('td', { colSpan: 9, textContent: 'لا حسابات مسجّلة بعد' })));
  $('ptCount').textContent = `إجمالي الحسابات المسجّلة عبر «ادخل معنا»: ${(d.signups || []).length}`;
  loadRecov();

  const sh = $('ptShops'); sh.textContent = '';
  sh.append(el('tr', {}, ...['#', 'المرجع', 'المحل', 'المالك', 'الهاتف', 'التخصص', 'VIP', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.shops || []).forEach(s => {
    const spec = s.specialization ? ((d.specializations || {})[s.specialization] || s.specialization) : '—';
    sh.append(el('tr', {},
      el('td', { textContent: s.id }),
      el('td', { style: 'direction:ltr', textContent: s.ref || '—' }),
      el('td', {}, sellerLogoCell(s.logo_file_id), el('b', { textContent: s.name })),
      el('td', { textContent: s.owner_name || '—' }),
      el('td', {}, s.phone ? el('a', { href: 'tel:' + s.phone, textContent: s.phone }) : '—'),
      el('td', { textContent: spec }),
      el('td', {}, el('span', { className: 'tag ' + (s.is_vip ? 'g' : 'r'), textContent: s.is_vip ? '👑 VIP' : '—' })),
      el('td', {}, s.frozen ? el('span', { className: 'tag r', textContent: '❄️ مجمّد' }) : (s.active ? el('span', { className: 'tag g', textContent: '🟢 نشط' }) : el('span', { className: 'tag r', textContent: '⛔ موقوف' })), s.frozen_reason ? el('div', { className: 'msg', style: 'font-size:12px', textContent: s.frozen_reason }) : ''),
      el('td', {}, el('button', { type: 'button', className: 'btn sm ' + (s.frozen ? 'green' : 'red'), textContent: s.frozen ? '✅ إعادة تفعيل' : '🚫 حظر وتجميد الحساب', onclick: () => ptFreeze('partner', s) }))));
  });
  if (!(d.shops || []).length) sh.append(el('tr', {}, el('td', { colSpan: 9, textContent: 'لا محلات متعاقدة بعد' })));
}
window.SERVICE_LOADERS['partners'] = loadPartners;

// ---------- 👷 عمّال المناوبة الليلية (6 عمّال) ----------
const WK_SRC = { auto: '🔄 تلقائي', manual: '✋ يدوي' };
$('wk-add').onclick = async () => {
  $('wk-err').textContent = '';
  try {
    await A('workers', jbody('POST', { name: $('wk-n').value, phone: $('wk-p').value, pin: $('wk-k').value }));
    ['wk-n', 'wk-p', 'wk-k'].forEach(i => $(i).value = '');
    loadWorkers();
  } catch (e) { $('wk-err').textContent = '❌ ' + e.message; }
};
async function wkPatch(id, body) { try { await A('workers/' + id, jbody('PATCH', body)); loadWorkers(); } catch (e) { alert('❌ ' + e.message); } }
async function loadWorkers() {
  let d; try { d = await A('workers'); } catch (e) { $('wk-table').textContent = '❌ ' + e.message; return; }
  const duty = d.on_duty;
  $('wk-duty').innerHTML = duty
    ? `🌙 العامل المناوب الليلة (${duty.date}): <b>${duty.name}</b> — <a href="tel:${duty.phone}">${duty.phone}</a> <span class="tag g">${WK_SRC[duty.source] || duty.source}</span>`
    : '⚠️ لا يوجد عامل مناوب نشط — كل الطلبات تبقى عند المدير العام حتى إضافة عمّال.';
  const t = $('wk-table'); t.textContent = '';
  t.append(el('tr', {}, ...['الاسم', 'الهاتف', 'الحالة', 'آخر ظهور', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.workers || []).forEach(w => t.append(el('tr', {},
    el('td', { textContent: w.name }),
    el('td', {}, el('a', { href: 'tel:' + w.phone, textContent: w.phone })),
    el('td', { textContent: !w.is_active ? '🚫 موقوف' : w.is_online ? '🟢 أونلاين' : '⚪ أوفلاين' }),
    el('td', { textContent: w.last_seen_at ? hhmm(w.last_seen_at) : '—' }),
    el('td', {},
      el('button', { type: 'button', className: 'btn sm blue', textContent: '📞', title: 'تعديل الهاتف', onclick: () => { const v = prompt('الهاتف الجديد لـ ' + w.name, w.phone); if (v) wkPatch(w.id, { phone: v }); } }), ' ',
      el('button', { type: 'button', className: 'btn sm blue', textContent: '🔑', title: 'تغيير الكود', onclick: () => { const v = prompt('الكود الجديد لـ ' + w.name + ' (6–32 حرفاً/رقماً)'); if (v) wkPatch(w.id, { pin: v }); } }), ' ',
      el('button', { type: 'button', className: 'btn sm ' + (w.is_active ? 'grey' : 'green'), textContent: w.is_active ? 'إيقاف' : 'تفعيل', onclick: () => wkPatch(w.id, { is_active: !w.is_active }) }), ' ',
      el('button', { type: 'button', className: 'btn sm red', textContent: '🗑', onclick: async () => { if (confirm('إيقاف العامل ' + w.name + '؟')) { await A('workers/' + w.id, { method: 'DELETE' }); loadWorkers(); } } })))));
  if (!(d.workers || []).length) t.append(el('tr', {}, el('td', { colSpan: 5, textContent: 'لا عمّال بعد — أضف حتى 6 عمّال مناوبين.' })));

  const acts = (d.workers || []).filter(w => w.is_active);
  const sel = $('wk-ov-worker'); sel.textContent = '';
  sel.append(el('option', { value: '', textContent: '— اختر العامل —' }), ...acts.map(w => el('option', { value: w.id, textContent: w.name })));
  if (!$('wk-ov-date').value) $('wk-ov-date').value = d.today;
  const r = $('wk-roster'); r.textContent = '';
  r.append(el('tr', {}, ...['الليلة', 'العامل المناوب', 'الهاتف', 'المصدر'].map(x => el('th', { textContent: x }))));
  (d.roster || []).forEach(x => r.append(el('tr', {},
    el('td', { textContent: x.date }),
    el('td', {}, el('b', { textContent: x.name })),
    el('td', {}, x.phone ? el('a', { href: 'tel:' + x.phone, textContent: x.phone }) : '—'),
    el('td', { textContent: WK_SRC[x.source] || x.source }))));
  if (!(d.roster || []).length) r.append(el('tr', {}, el('td', { colSpan: 4, textContent: 'لا جدول — أضف عمّالاً أولاً.' })));
}
window.SERVICE_LOADERS['workers'] = loadWorkers;
$('wk-ov-save').onclick = async () => {
  const date = $('wk-ov-date').value, worker_id = $('wk-ov-worker').value;
  if (!date || !worker_id) { alert('اختر التاريخ والعامل'); return; }
  try { await A('workers/override', jbody('POST', { date, worker_id })); loadWorkers(); } catch (e) { alert('❌ ' + e.message); }
};
$('wk-ov-clear').onclick = async () => {
  const date = $('wk-ov-date').value; if (!date) { alert('اختر التاريخ'); return; }
  try { await A('workers/override', jbody('POST', { date })); loadWorkers(); } catch (e) { alert('❌ ' + e.message); }
};

// ---------- 🧑‍💼 مندوب «رصيد Go» والتحصيل الأسبوعي ----------
const AG_KIND = { topup: '⚡ شحن رصيد', collect: '💰 تحصيل أسبوعي' };
$('ag-add').onclick = async () => {
  $('ag-err').textContent = '';
  try {
    const d = await A('agents', jbody('POST', { name: $('ag-n').value, phone: $('ag-p').value }));
    alert('✔ تم إنشاء المندوب بكود الدخول: ' + d.code + '\nسلّمه للمندوب — يدخل به من بوابة /partner');
    ['ag-n', 'ag-p'].forEach(i => $(i).value = '');
    loadAgents();
  } catch (e) { $('ag-err').textContent = '❌ ' + e.message; }
};
async function agPatch(id, body) { try { await A('agents/' + id, jbody('PATCH', body)); loadAgents(); } catch (e) { alert('❌ ' + e.message); } }
async function loadAgents() {
  let d; try { d = await A('agents'); } catch (e) { $('ag-table').textContent = '❌ ' + e.message; return; }
  const t = $('ag-table'); t.textContent = '';
  t.append(el('tr', {}, ...['الكود', 'الاسم', 'الهاتف', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.agents || []).forEach(a => t.append(el('tr', {},
    el('td', { style: 'direction:ltr', textContent: a.code }),
    el('td', { textContent: a.name }),
    el('td', {}, a.phone ? el('a', { href: 'tel:' + a.phone, textContent: a.phone }) : '—'),
    el('td', { textContent: a.is_active ? '🟢 نشط' : '⛔ موقوف' }),
    el('td', {},
      el('button', { type: 'button', className: 'btn sm blue', textContent: '📞', title: 'تعديل الهاتف', onclick: () => { const v = prompt('الهاتف الجديد لـ ' + a.name, a.phone || ''); if (v != null) agPatch(a.id, { phone: v }); } }), ' ',
      el('button', { type: 'button', className: 'btn sm ' + (a.is_active ? 'grey' : 'green'), textContent: a.is_active ? 'إيقاف' : 'تفعيل', onclick: () => agPatch(a.id, { is_active: !a.is_active }) })))));
  if (!(d.agents || []).length) t.append(el('tr', {}, el('td', { colSpan: 5, textContent: 'لا مندوبين بعد.' })));

  let c; try { c = await A('collections'); } catch (e) { $('ag-collect').textContent = '❌ ' + e.message; return; }
  $('ag-week').textContent = 'الأسبوع الحالي: ' + c.week_label + ' — المبلغ المستحق لكل محل مشترك، وحالة التحصيل.';
  const ct = $('ag-collect'); ct.textContent = '';
  ct.append(el('tr', {}, ...['المرجع', 'المحل', 'الشارع/المنطقة', 'المستحق هذا الأسبوع', 'المُحصَّل', 'الحالة'].map(x => el('th', { textContent: x }))));
  (c.shops || []).forEach(s => ct.append(el('tr', {},
    el('td', { style: 'direction:ltr', textContent: s.ref || '—' }),
    el('td', {}, el('b', { textContent: s.name }), s.is_vip ? el('span', { className: 'tag g', textContent: '👑 VIP' }) : ''),
    el('td', { textContent: s.street || s.area || '—' }),
    el('td', { textContent: money(s.due_dzd || 0) }),
    el('td', { textContent: money(s.paid_dzd || 0) }),
    el('td', { textContent: s.paid_dzd ? (s.collected_at ? '✅ استُلم — ' + hhmm(s.collected_at) : '✅ استُلم') : '⏳ لم يُستلم بعد' }))));
  if (!(c.shops || []).length) ct.append(el('tr', {}, el('td', { colSpan: 6, textContent: 'لا محلات متعاقدة بعد.' })));

  const lt = $('ag-log'); lt.textContent = '';
  lt.append(el('tr', {}, ...['#', 'النوع', 'المندوب', 'الهدف', 'الهاتف', 'المبلغ', 'ملاحظة', 'التاريخ'].map(x => el('th', { textContent: x }))));
  (d.log || []).forEach(l => lt.append(el('tr', {},
    el('td', { textContent: l.id }),
    el('td', { textContent: AG_KIND[l.kind] || l.kind }),
    el('td', { textContent: l.agent_name || '—' }),
    el('td', { style: 'direction:ltr', textContent: l.target || '—' }),
    el('td', {}, l.phone ? el('a', { href: 'tel:' + l.phone, textContent: l.phone }) : '—'),
    el('td', { textContent: money(l.amount_dzd || 0) }),
    el('td', { textContent: l.note || '—' }),
    el('td', { textContent: hhmm(l.created_at) }))));
  if (!(d.log || []).length) lt.append(el('tr', {}, el('td', { colSpan: 8, textContent: 'لا عمليات بعد.' })));
}
window.SERVICE_LOADERS['agents'] = loadAgents;

// =====================================================================
//  🎁 10) وضع النشر المجاني/المدفوع + 📸 المصوّر + 💊 الصيدليات + 🚌 الحافلات
// =====================================================================
// ---------- 🎁 مجانية النشر والعروض الترويجية ----------
async function loadFree() {
  const b = $('freeBox'); b.textContent = '';
  let d; try { d = await A('settings'); } catch (e) { b.textContent = '❌ ' + e.message; return; }
  const s = d.settings || {};
  let mode = s.free_mode ? 1 : 0;

  const msg = el('div', { className: 'msg' });
  const toggle = el('button', { type: 'button', className: 'btn big' });
  const drawToggle = () => {
    toggle.textContent = mode ? '🟢 النشر مجاني حالياً (بدون اشتراك وبدون خصم 100 دج)' : '💳 النشر مدفوع (أسبوع مجاني ثم 100 دج أو الاشتراك)';
    toggle.className = 'btn big ' + (mode ? 'green' : 'red');
  };
  const box = el('div', { className: 'checks', style: 'margin-top:10px' });
  const mAllInp = el('input', { type: 'checkbox' }); mAllInp.checked = true; mAllInp.disabled = true;
  box.append(el('label', { style: 'cursor:default' }, mAllInp, ' ✓ كل خدمات المنصة (طلبيات المحلات · التوصيل · الرواق · سيارات الأجرة…)'));
  box.append(el('div', { className: 'msg', style: 'margin-top:6px', textContent: '🎮 قسم البلاي ستيشن مستثنى دائماً — يبقى تحت إدارة المنصة حصراً.' }));
  toggle.onclick = async () => {
    const next = mode ? 0 : 1;
    try {
      await A('settings', jbody('PUT', { free_mode: next, free_sections: 'all' }));
      mode = next; drawToggle();
      msg.className = 'msg'; msg.textContent = '✔ تم الحفظ — ' + (mode ? 'الوضع المجاني مفعّل: الطلبيات تمرّ مباشرة للمزوّد/صاحب المحل مع سجلّ كامل للإدارة (ما عدا البلاي ستيشن).' : 'الوضع المدفوع: تمرّ الطلبيات عبر أسبقية المدير العام ثم المشرفين.');
    } catch (e) { msg.className = 'msg err'; msg.textContent = '❌ ' + e.message; }
  };
  drawToggle();
  // 💳 قفل الاشتراك المدفوع (subscription_required) — يتحكّم بتمويه بيانات الزبون عند انتهاء الاشتراك
  let subReq = Number(s.subscription_required) ? 1 : 0;
  const subMsg = el('div', { className: 'msg' });
  const subToggle = el('button', { type: 'button', className: 'btn big' });
  const drawSub = () => {
    subToggle.textContent = subReq ? '🔒 الاشتراك المدفوع إجباري مفعّل (تُموّه بيانات الزبون عند انتهاء الاشتراك)' : '🟢 الاشتراك غير إجباري — الوضع المجاني الكامل (0 دج مستحقات على المنصة)';
    subToggle.className = 'btn big ' + (subReq ? 'red' : 'green');
  };
  subToggle.onclick = async () => {
    const next = subReq ? 0 : 1;
    try {
      await A('settings', jbody('PUT', { subscription_required: next }));
      subReq = next; drawSub();
      subMsg.className = 'msg';
      subMsg.textContent = '✔ تم الحفظ — ' + (subReq ? 'الاشتراك المدفوع إجباري: عند انتهاء اشتراك أي تاجر/سائق يبقى يستلم الإشعارات الحيّة لكن اسم الزبون ورقمه والتفاصيل تظهر مموّهة (🔒) حتى التجديد.' : 'الوضع المجاني الكامل: لا رسوم اشتراك ولا تمويه — كل الحسابات مفتوحة ومستحقات المنصة 0 دج.');
    } catch (e) { subMsg.className = 'msg err'; subMsg.textContent = '❌ ' + e.message; }
  };
  drawSub();
  // 💎 أسعار باقات الاشتراك — تُحتسب تلقائياً فقط عند تفعيل الاشتراك المدفوع
  const priceWrap = el('div', { className: 'card', style: 'margin-top:12px' });
  priceWrap.append(el('div', { className: 'msg', textContent: '💎 أسعار باقات الاشتراك (دج) — تُحتسب تلقائياً فقط عند تفعيل الاشتراك المدفوع أعلاه:' }));
  const subInp = {};
  [['sub_price_once', 'مرة واحدة'], ['sub_price_month', 'شهري'], ['sub_price_6m', '6 أشهر'], ['sub_price_year', 'سنوي']].forEach(([k, l]) => {
    subInp[k] = el('input', { type: 'number', min: 0, step: 'any', value: s[k] != null ? s[k] : '' });
    priceWrap.append(el('label', { className: 'l', textContent: l }), subInp[k]);
  });
  const subSave = el('button', { type: 'button', className: 'btn big green', textContent: '💾 حفظ أسعار الباقات' });
  const subSaveMsg = el('div', { className: 'msg' });
  subSave.onclick = async () => {
    const body = {};
    ['sub_price_once', 'sub_price_month', 'sub_price_6m', 'sub_price_year'].forEach(k => { body[k] = Number(subInp[k].value || 0); });
    try { await A('settings', jbody('PUT', body)); subSaveMsg.className = 'msg'; subSaveMsg.textContent = '✔ تم حفظ أسعار باقات الاشتراك.'; }
    catch (e) { subSaveMsg.className = 'msg err'; subSaveMsg.textContent = '❌ ' + e.message; }
  };
  priceWrap.append(subSave, subSaveMsg);
  b.append(toggle, el('div', { className: 'msg', textContent: mode ? '🎁 الوضع المجاني: تنشر المحلات عروضها مجاناً وتصل الطلبيات مباشرة للمزوّد/صاحب المحل مع بقاء الرقابة الكاملة للإدارة — ما عدا 🎮 البلاي ستيشن.' : '💳 الوضع المدفوع: أسبوع تجريبي مجاني ثم خصم رسوم النشر من رصيد Go أو اشتراك شهري، والطلبيات عبر أسبقية المدير ثم المشرفين.' }), box, msg,
    el('hr'), subToggle, subMsg, priceWrap);
}
window.SERVICE_LOADERS['free'] = loadFree;

// ---------- 📸 المصوّر + طلبات التصوير ----------
const camPatch = (id, body) => A('cameraman/' + id, jbody('PATCH', body)).then(loadCam).catch(e => alert('❌ ' + e.message));
const prPatch = (id, status) => A('photo-requests/' + id, jbody('PATCH', { status })).then(loadCam).catch(e => alert('❌ ' + e.message));
const PR_ST = { new: '🆕 جديد', done: '✅ منجز', cancelled: '🚫 ملغى' };
async function loadCam() {
  const t = $('cam-table'); t.textContent = '';
  try {
    const d = await A('cameraman');
    t.append(el('tr', {}, ...['الكود', 'الاسم', 'الهاتف', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
    (d.cameraman || []).forEach(c => t.append(el('tr', {},
      el('td', { style: 'direction:ltr', textContent: c.code }),
      el('td', { textContent: c.name }),
      el('td', {}, el('a', { href: 'tel:' + c.phone, textContent: c.phone })),
      el('td', { textContent: c.active ? '🟢 معتمد' : '⛔ موقوف' }),
      el('td', {},
        el('button', { type: 'button', className: 'btn sm blue', textContent: '📞', title: 'تعديل الهاتف', onclick: () => { const v = prompt('الهاتف الجديد لـ ' + c.name, c.phone); if (v) camPatch(c.id, { phone: v }); } }), ' ',
        el('button', { type: 'button', className: 'btn sm', textContent: c.active ? '⛔ إيقاف' : '✅ تفعيل', onclick: () => camPatch(c.id, { active: c.active ? 0 : 1 }) }), ' ',
        el('button', { type: 'button', className: 'btn sm red', textContent: '🗑', onclick: () => { if (confirm('حذف المصوّر ' + c.name + '؟')) A('cameraman/' + c.id, { method: 'DELETE' }).then(loadCam).catch(e => alert('❌ ' + e.message)); } })))));
    if (!(d.cameraman || []).length) t.append(el('tr', {}, el('td', { colSpan: 5, textContent: 'لا يوجد مصوّر معتمد بعد — أضِفه من الأعلى.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }

  const r = $('cam-reqs'); r.textContent = '';
  try {
    const q = await A('photo-requests');
    r.append(el('tr', {}, ...['#', 'التاجر', 'الهاتف', 'الشارع', 'الموقع', 'المصدر', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
    (q.requests || []).forEach(x => r.append(el('tr', {},
      el('td', { textContent: x.id }),
      el('td', { textContent: x.merchant_name || '—' }),
      el('td', {}, el('a', { href: 'tel:' + x.merchant_phone, textContent: x.merchant_phone })),
      el('td', { textContent: x.street || '—' }),
      el('td', {}, (x.lat != null && x.lng != null) ? el('a', { href: 'https://www.google.com/maps/dir/?api=1&destination=' + x.lat + ',' + x.lng + '&travelmode=driving', target: '_blank', rel: 'noopener', textContent: '🧭 GPS' }) : '—'),
      el('td', { textContent: x.source || '—' }),
      el('td', { textContent: PR_ST[x.status] || x.status }),
      el('td', {},
        (x.status !== 'done' ? el('button', { type: 'button', className: 'btn sm green', textContent: '✅ تم', onclick: () => prPatch(x.id, 'done') }) : ''),
        (x.status !== 'done' ? ' ' : ''),
        el('button', { type: 'button', className: 'btn sm red', textContent: '🗑', onclick: () => { if (confirm('حذف الطلب؟')) A('photo-requests/' + x.id, { method: 'DELETE' }).then(loadCam).catch(e => alert('❌ ' + e.message)); } })))));
    if (!(q.requests || []).length) r.append(el('tr', {}, el('td', { colSpan: 8, textContent: 'لا طلبات تصوير بعد.' })));
  } catch (e) { r.textContent = '❌ ' + e.message; }
}
window.SERVICE_LOADERS['cam'] = loadCam;
$('cam-add').onclick = async () => {
  const em = $('cam-err'); em.textContent = '';
  try {
    const payload = { name: $('cam-name').value.trim(), phone: $('cam-phone').value.trim() };
    const cv = $('cam-code').value.trim(); if (cv) payload.code = cv;
    const r = await A('cameraman', jbody('POST', payload));
    alert('✔ تمت إضافة المصوّر — كود الدخول: ' + r.code);
    $('cam-name').value = $('cam-phone').value = $('cam-code').value = '';
    loadCam();
  } catch (e) { em.textContent = e.message; }
};

// ---------- 💊 أكواد الصيدليات (PHM-XXXX) ----------
const phmPatch = (id, body) => A('pharmacies/' + id, jbody('PATCH', body)).then(loadPhm).catch(e => alert('❌ ' + e.message));
async function loadPhm() {
  const t = $('phm-table'); t.textContent = '';
  try {
    const d = await A('pharmacies');
    t.append(el('tr', {}, ...['الكود', 'الصيدلية', 'الهاتف', 'الشارع', 'المناوبة', 'إجراءات'].map(x => el('th', { textContent: x }))));
    (d.pharmacies || []).forEach(p => t.append(el('tr', {},
      el('td', { style: 'direction:ltr', textContent: p.code }),
      el('td', { textContent: p.name }),
      el('td', {}, p.phone ? el('a', { href: 'tel:' + p.phone, textContent: p.phone }) : '—'),
      el('td', { textContent: p.street || (p.location_set ? '—' : '⏳ لم يثبّت الموقع بعد') }),
      el('td', { textContent: p.on_duty ? '🟢 مناوبة حتى ' + hhmm(p.duty_end) : '⚪ متوقفة' }),
      el('td', {},
        el('button', { type: 'button', className: 'btn sm blue', textContent: '📞', title: 'تعديل الهاتف', onclick: () => { const v = prompt('الهاتف الجديد لـ ' + p.name, p.phone || ''); if (v != null) phmPatch(p.id, { phone: v }); } }), ' ',
        el('button', { type: 'button', className: 'btn sm', textContent: p.active ? '⛔ إيقاف' : '✅ تفعيل', onclick: () => phmPatch(p.id, { active: p.active ? 0 : 1 }) }), ' ',
        el('button', { type: 'button', className: 'btn sm red', textContent: '🗑', onclick: () => { if (confirm('حذف الصيدلية ' + p.name + '؟')) A('pharmacies/' + p.id, { method: 'DELETE' }).then(loadPhm).catch(e => alert('❌ ' + e.message)); } })))));
    if (!(d.pharmacies || []).length) t.append(el('tr', {}, el('td', { colSpan: 6, textContent: 'لا صيدليات بعد — أضِف صيدلية وأعطِ الصيدلي كودها.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
window.SERVICE_LOADERS['phm'] = loadPhm;
$('phm-add').onclick = async () => {
  const em = $('phm-err'); em.textContent = '';
  try {
    const payload = { name: $('phm-name').value.trim(), phone: $('phm-phone').value.trim(), street: $('phm-street').value.trim() };
    const cv = $('phm-code').value.trim(); if (cv) payload.code = cv;
    const r = await A('pharmacies', jbody('POST', payload));
    alert('✔ تمت إضافة الصيدلية — كود الدخول: ' + r.code);
    $('phm-name').value = $('phm-phone').value = $('phm-street').value = $('phm-code').value = '';
    loadPhm();
  } catch (e) { em.textContent = e.message; }
};

// ---------- 🚌 أكواد الحافلات وسيارات الأجرة (BUS-XXXX) ----------
const VEH_AR = { bus: '🚌 حافلة', taxi: '🚕 سيارة أجرة جماعية' };
const busPatch = (id, body) => A('bus-drivers/' + id, jbody('PATCH', body)).then(loadBus).catch(e => alert('❌ ' + e.message));
async function loadBus() {
  const t = $('bus-table'); t.textContent = '';
  try {
    const d = await A('bus-drivers');
    t.append(el('tr', {}, ...['الكود', 'السائق', 'الهاتف', 'المركبة', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
    (d.drivers || []).forEach(x => t.append(el('tr', {},
      el('td', { style: 'direction:ltr', textContent: x.code }),
      el('td', { textContent: x.name }),
      el('td', {}, x.phone ? el('a', { href: 'tel:' + x.phone, textContent: x.phone }) : '—'),
      el('td', { textContent: VEH_AR[x.vehicle_type] || x.vehicle_type }),
      el('td', { textContent: x.active ? '🟢 نشط' : '⛔ موقوف' }),
      el('td', {},
        el('button', { type: 'button', className: 'btn sm blue', textContent: '📞', title: 'تعديل الهاتف', onclick: () => { const v = prompt('الهاتف الجديد لـ ' + x.name, x.phone || ''); if (v != null) busPatch(x.id, { phone: v }); } }), ' ',
        el('button', { type: 'button', className: 'btn sm', textContent: x.active ? '⛔ إيقاف' : '✅ تفعيل', onclick: () => busPatch(x.id, { active: x.active ? 0 : 1 }) }), ' ',
        el('button', { type: 'button', className: 'btn sm red', textContent: '🗑', onclick: () => { if (confirm('حذف السائق ' + x.name + '؟')) A('bus-drivers/' + x.id, { method: 'DELETE' }).then(loadBus).catch(e => alert('❌ ' + e.message)); } })))));
    if (!(d.drivers || []).length) t.append(el('tr', {}, el('td', { colSpan: 6, textContent: 'لا سائقين بعد — أضِف سائقاً وأعطِه كوده.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
window.SERVICE_LOADERS['bus'] = loadBus;
$('bus-add').onclick = async () => {
  const em = $('bus-err'); em.textContent = '';
  try {
    const payload = { name: $('bus-name').value.trim(), phone: $('bus-phone').value.trim(), vehicle_type: $('bus-vtype').value };
    const cv = $('bus-code').value.trim(); if (cv) payload.code = cv;
    const r = await A('bus-drivers', jbody('POST', payload));
    alert('✔ تمت إضافة السائق — كود الدخول: ' + r.code);
    $('bus-name').value = $('bus-phone').value = $('bus-code').value = '';
    loadBus();
  } catch (e) { em.textContent = e.message; }
};

// ---------- 🩺/🧪 إدارة الأطباء ومخابر التحاليل (DOC-XXXX / LAB-XXXX) ----------
let CLINIC_ENABLED = 0, CLINIC_SPECS = { doctor: [], lab: [] };
const CLINIC_KIND_AR = { doctor: '🩺 طبيب/عيادة', lab: '🧪 مخبر تحاليل' };
const CLINIC_DEP_AR = { none: '—', held: '🔒 محجوز', settled_visit: '✅ تسوية كشف', forfeited: '⚠️ مصادَر', refunded: '↩️ مُرجَع', paid: '💰 مُسلّم' };
const CLINIC_ST_AR = { waiting: '⏳ انتظار', serving: '📢 قيد الكشف', done: '✅ تمّ', noshow: '⏭️ متغيّب', cancelled: '🏳️ متنازل', auto_skipped: '🚫 أُلغي تلقائياً' };
// 🔑 زرّ التبديل الرئيسي: تفعيل/تعطيل «ضمان العربون بـ رصيد Go للأطباء والمخابر»
function renderClinicEnabled() {
  const b = $('clinicEnabledBtn'); if (!b) return;
  if (CLINIC_ENABLED) {
    b.className = 'btn red';
    b.textContent = '🔴 ضمان العربون بـ رصيد Go للأطباء والمخابر مُفعّل — اضغط 🟢 لتعطيله (الوضع المجاني)';
  } else {
    b.className = 'btn green';
    b.textContent = '💳 تفعيل ضمان العربون بـ رصيد Go للأطباء والمخابر (الحالة الافتراضية: 🟢 الوضع المجاني بدون عربون)';
  }
}
$('clinicEnabledBtn').onclick = async () => {
  const em = $('clinicCfgErr');
  const next = CLINIC_ENABLED ? 0 : 1;
  try {
    await A('settings', jbody('PUT', { clinic_deposit_enabled: next }));
    CLINIC_ENABLED = next; renderClinicEnabled();
    em.className = 'msg'; em.textContent = next ? '✔ فُعّل ضمان العربون بـ رصيد Go للأطباء والمخابر.' : '🟢 أُلغي العربون — الحجز مجاني مع الحماية المجانية (الحظر التلقائي عند التغيّب مرتين).';
  } catch (e) { em.className = 'msg err'; em.textContent = '❌ ' + e.message; }
};
renderClinicEnabled();
$('clinicCfgSave').onclick = async () => {
  const em = $('clinicCfgErr');
  try {
    await A('settings', jbody('PUT', { clinic_deposit_dzd: Number($('clinicDeposit').value || 0), clinic_deposit_commission_pct: Number($('clinicDepCommission').value || 0) }));
    em.className = 'msg'; em.textContent = '✔ تم حفظ إعدادات العربون.';
  } catch (e) { em.className = 'msg err'; em.textContent = '❌ ' + e.message; }
};
function fillClinicSpec() {
  const kind = $('clinic-kind').value;
  $('clinic-spec').innerHTML = (CLINIC_SPECS[kind] || []).map(s => `<option value="${s.key}">${s.label}</option>`).join('');
}
$('clinic-kind').onchange = fillClinicSpec;
const clinicPatch = (id, body) => A('clinics/' + id, jbody('PATCH', body)).then(loadClinics).catch(e => alert('❌ ' + e.message));
async function loadClinics() {
  const t = $('clinic-table'); t.textContent = '';
  try {
    const d = await A('clinics');
    CLINIC_SPECS.doctor = Object.entries(d.med_specialties || {}).map(([key, label]) => ({ key, label }));
    CLINIC_SPECS.lab = Object.entries(d.lab_tests || {}).map(([key, label]) => ({ key, label }));
    if (!$('clinic-spec').innerHTML) fillClinicSpec();
    CLINIC_ENABLED = (d.deposit && Number(d.deposit.enabled)) ? 1 : 0;
    $('clinicDeposit').value = (d.deposit && d.deposit.dzd != null) ? d.deposit.dzd : '';
    $('clinicDepCommission').value = (d.deposit && d.deposit.commission_pct != null) ? d.deposit.commission_pct : '';
    renderClinicEnabled();
    const specAr = {}; [...CLINIC_SPECS.doctor, ...CLINIC_SPECS.lab].forEach(s => specAr[s.key] = s.label);
    t.append(el('tr', {}, ...['الكود', 'النوع', 'الاسم', 'الهاتف', 'التخصص', 'أوقات العمل', 'السعر', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
    (d.clinics || []).forEach(c => t.append(el('tr', {},
      el('td', { style: 'direction:ltr', textContent: c.code }),
      el('td', { textContent: CLINIC_KIND_AR[c.kind] || c.kind }),
      el('td', { textContent: c.name + (c.frozen ? ' ❄️' : '') }),
      el('td', {}, c.phone ? el('a', { href: 'tel:' + c.phone, textContent: c.phone }) : '—'),
      el('td', { textContent: specAr[c.specialty] || c.specialty || '—' }),
      el('td', { textContent: c.hours || '—' }),
      el('td', { textContent: money(c.price || 0) }),
      el('td', { textContent: (c.open ? '🟢 مفتوح' : '🔴 مغلق') + (c.active ? '' : ' · ⛔ موقوف') }),
      el('td', {},
        el('button', { type: 'button', className: 'btn sm blue', textContent: '💬', title: 'تعديل الهاتف', onclick: () => { const v = prompt('الهاتف الجديد لـ ' + c.name, c.phone || ''); if (v != null) clinicPatch(c.id, { phone: v }); } }), ' ',
        el('button', { type: 'button', className: 'btn sm', textContent: '🕐', title: 'تعديل أوقات العمل', onclick: () => { const v = prompt('أوقات العمل لـ ' + c.name, c.hours || ''); if (v != null) clinicPatch(c.id, { hours: v }); } }), ' ',
        el('button', { type: 'button', className: 'btn sm', textContent: '💰', title: 'تعديل السعر', onclick: () => { const v = prompt('سعر الكشف/التحليل (دج) لـ ' + c.name, String(c.price || 0)); if (v != null) clinicPatch(c.id, { price: Number(v || 0) }); } }), ' ',
        el('button', { type: 'button', className: 'btn sm', textContent: c.frozen ? '🔥 إلغاء التجميد' : '❄️ تجميد', onclick: () => clinicPatch(c.id, { frozen: c.frozen ? 0 : 1, frozen_reason: c.frozen ? '' : (prompt('سبب التجميد (اختياري):', '') || '') }) }), ' ',
        el('button', { type: 'button', className: 'btn sm', textContent: c.active ? '⛔ إيقاف' : '✅ تفعيل', onclick: () => clinicPatch(c.id, { active: c.active ? 0 : 1 }) }), ' ',
        el('button', { type: 'button', className: 'btn sm red', textContent: '🗑', onclick: () => { if (confirm('حذف ' + c.name + '؟')) A('clinics/' + c.id, { method: 'DELETE' }).then(loadClinics).catch(e => alert('❌ ' + e.message)); } })))));
    if (!(d.clinics || []).length) t.append(el('tr', {}, el('td', { colSpan: 9, textContent: 'لا أطباء ولا مخابر بعد — أضِف واحداً أو دع الطبيب/المخبر يسجّل ذاتياً من /partner.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
  loadClinicQueue();
}
async function loadClinicQueue() {
  const t = $('clinic-queue-table'); if (!t) return; t.textContent = '';
  try {
    const d = await A('clinics/queue');
    t.append(el('tr', {}, ...['#', 'العيادة/المخبر', 'المريض', 'الهاتف', 'الحالة', 'العربون', 'مستحقات العيادة', 'المتبقي على المريض', 'إجراءات'].map(x => el('th', { textContent: x }))));
    (d.queue || []).forEach(q => t.append(el('tr', {},
      el('td', { textContent: q.ticket_no }),
      el('td', { textContent: (q.clinic_name || '') + ' (' + q.clinic_code + ')' }),
      el('td', { textContent: q.patient_name }),
      el('td', {}, q.patient_phone ? el('a', { href: 'tel:' + q.patient_phone, textContent: q.patient_phone }) : '—'),
      el('td', { textContent: (CLINIC_ST_AR[q.status] || q.status) + (q.on_the_way ? ' · 🚶 في الطريق' : '') + (q.source === 'walkin' ? ' · 🚶' : '') }),
      el('td', { textContent: money(q.deposit_dzd || 0) + ' (' + (CLINIC_DEP_AR[q.deposit_status] || q.deposit_status) + ')' }),
      el('td', { textContent: money(q.clinic_dues_dzd || 0) }),
      el('td', { textContent: money(q.customer_remaining_dzd || 0) }),
      el('td', {}, ['settled_visit', 'forfeited'].includes(q.deposit_status)
        ? el('button', { type: 'button', className: 'btn sm green', textContent: '💵 تسليم العربون', onclick: () => { if (confirm('تأكيد تسليم العربون نقداً للعيادة/المخبر في مقر Theniet Go؟')) A('clinics/queue/' + q.id + '/deposit-paid', { method: 'POST' }).then(loadClinicQueue).catch(e => alert('❌ ' + e.message)); } })
        : '—'))));
    if (!(d.queue || []).length) t.append(el('tr', {}, el('td', { colSpan: 9, textContent: 'لا أدوار مرضى بعد.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
window.SERVICE_LOADERS['clinics'] = loadClinics;
$('clinic-add').onclick = async () => {
  const em = $('clinic-err'); em.textContent = '';
  try {
    const payload = {
      kind: $('clinic-kind').value, name: $('clinic-name').value.trim(), phone: $('clinic-phone').value.trim(),
      specialty: $('clinic-spec').value, hours: $('clinic-hours').value.trim(), price: Number($('clinic-price').value || 0)
    };
    if ($('clinic-lat').value.trim()) payload.lat = Number($('clinic-lat').value.trim());
    if ($('clinic-lng').value.trim()) payload.lng = Number($('clinic-lng').value.trim());
    const r = await A('clinics', jbody('POST', payload));
    alert('✔ تمّت الإضافة — كود الدخول: ' + r.code);
    $('clinic-name').value = $('clinic-phone').value = $('clinic-hours').value = $('clinic-price').value = $('clinic-lat').value = $('clinic-lng').value = '';
    loadClinics();
  } catch (e) { em.textContent = e.message; }
};
fillClinicSpec();

// ---------- 🛠️ إدارة الحرفيين والمهنيين (ART-XXXX) ----------
let ART_FREE = 1;
const ART_PRES_AR = { online: '🟢 متاح اليوم', recent: '🟡 نشط حديثاً', away: '⚪ غير متصل منذ مدة' };
const ART_REQ_ST = { pending: '⏳ قيد المراجعة', accepted: '✅ تم القبول', on_the_way: '🛵 في الطريق', done: '🏁 منجز', cancelled: '❌ ملغى' };
function renderArtEnabled() {
  const b = $('artEnabledBtn'); if (!b) return;
  if (ART_FREE) {
    b.className = 'btn green';
    b.textContent = '🟢 الوضع المجاني للحرفيين مُفعّل — اضغط لتفعيل 💳 الدفع / رصيد Go';
  } else {
    b.className = 'btn red';
    b.textContent = '💳 تفعيل الدفع للحرفيين مُفعّل (اشتراك/رصيد Go) — اضغط للعودة إلى 🟢 الوضع المجاني';
  }
}
const artAction = (ref, action, extra) => A('artisan', jbody('POST', { ref, action, ...(extra || {}) })).then(loadArtisans).catch(e => alert('❌ ' + e.message));
$('artEnabledBtn').onclick = async () => {
  const em = $('artCfgErr');
  const next = ART_FREE ? 0 : 1;
  try {
    await A('settings', jbody('PUT', { artisans_free_mode: next }));
    ART_FREE = next; renderArtEnabled();
    em.className = 'msg'; em.textContent = next ? '🟢 الحرفيون يسجّلون مجاناً بلا أي دفع (الوضع المجاني).' : '💳 فُعّل الدفع للحرفيين — يُطلب اشتراك/رصيد Go قبل ظهور الحرفي للزبائن.';
  } catch (e) { em.className = 'msg err'; em.textContent = '❌ ' + e.message; }
};
renderArtEnabled();
$('artCfgSave').onclick = async () => {
  const em = $('artCfgErr');
  try {
    await A('settings', jbody('PUT', { artisans_fee_dzd: Number($('artFee').value || 0) }));
    em.className = 'msg'; em.textContent = '✔ تم حفظ قيمة الاشتراك/الدفع للحرفيين.';
  } catch (e) { em.className = 'msg err'; em.textContent = '❌ ' + e.message; }
};
async function loadArtisans() {
  const t = $('artTable'); if (!t) return; t.textContent = '';
  try {
    const d = await A('artisans');
    ART_FREE = (d.settings && Number(d.settings.free_mode)) ? 1 : 0;
    $('artFee').value = (d.settings && d.settings.fee_dzd != null) ? d.settings.fee_dzd : '';
    renderArtEnabled();
    if (!d.enabled) {
      t.append(el('tr', {}, el('td', { colSpan: 12, textContent: '⏳ قسم الحرفيين غير مفعّل بعد — يلزم تطبيق ترحيل قاعدة البيانات (migration-all-final.sql).' })));
      loadArtRequests(); return;
    }
    $('artCount').textContent = (d.artisans || []).length + ' حرفيّ/مهنيّ مسجّل.';
    t.append(el('tr', {}, ...['الكود', 'الاسم', 'الهاتف', 'الحرفة', 'التصنيف', 'الخبرة', 'الأوقات', 'التواجد', 'الحالة', 'الوضع', 'الطلبات', 'إجراءات'].map(x => el('th', { textContent: x }))));
    (d.artisans || []).forEach(a => t.append(el('tr', {},
      el('td', { style: 'direction:ltr', textContent: a.ref }),
      el('td', { textContent: a.name + (a.blocked ? ' 🚫' : '') }),
      el('td', {}, a.phone ? el('a', { href: 'tel:' + a.phone, textContent: a.phone }) : '—'),
      el('td', { textContent: a.category_ar || a.category || '—' }),
      el('td', { textContent: (a.tier === 'new' ? ('🆕 جديد' + (a.discount_pct ? ' · 🎁 ' + a.discount_pct + '%' : '')) : '🏅 محترف') + ' · 👍' + (a.rating_up || 0) + ' 👎' + (a.rating_down || 0) }),
      el('td', { textContent: (a.experience_years || 0) + ' سنة' }),
      el('td', { textContent: (a.work_start || '—') + ' → ' + (a.work_end || '—') }),
      el('td', { textContent: ART_PRES_AR[a.presence] || a.presence || '—' }),
      el('td', { textContent: (a.approved ? '✅ معتمد' : '⏳ بانتظار الاعتماد') + (a.active ? '' : ' · ⛔ موقوف') }),
      el('td', { textContent: a.free_mode ? '🟢 مجاني' : '💳 مدفوع ' + money(a.fee_dzd || 0) }),
      el('td', { textContent: (a.pending_requests || 0) + ' / ' + (a.orders_count || 0) }),
      el('td', {},
        (!a.approved ? el('button', { type: 'button', className: 'btn sm green', textContent: '✅ اعتماد', onclick: () => artAction(a.ref, 'approve') }) : ''),
        (!a.approved ? ' ' : ''),
        el('button', { type: 'button', className: 'btn sm', textContent: a.blocked ? '🔥 إلغاء الحظر' : '🚫 حظر', onclick: () => artAction(a.ref, a.blocked ? 'unblock' : 'block') }), ' ',
        el('button', { type: 'button', className: 'btn sm', textContent: a.active ? '⛔ إيقاف' : '✅ تفعيل', onclick: () => artAction(a.ref, a.active ? 'deactivate' : 'activate') }), ' ',
        el('button', { type: 'button', className: 'btn sm blue', textContent: '💳', title: 'تبديل الوضع المجاني/الدفع + قيمة الاشتراك', onclick: () => { const v = prompt('قيمة الاشتراك/الدفع للحرفي ' + a.name + ' (دج):', String(a.fee_dzd || 0)); if (v == null) return; artAction(a.ref, 'fee', { free_mode: a.free_mode ? 0 : 1, fee_dzd: Number(v || 0) }); } }), ' ',
        el('button', { type: 'button', className: 'btn sm', textContent: '🏅', title: 'تغيير التصنيف (مهني محترف / جديد في المهنة) ونسبة التخفيض', onclick: () => { const tier = prompt('التصنيف: اكتب pro للمهني المحترف أو new للجديد في المهنة:', a.tier === 'new' ? 'new' : 'pro'); if (tier == null) return; const t2 = String(tier).trim() === 'new' ? 'new' : 'pro'; let disc = 0; if (t2 === 'new') { const dsc = prompt('نسبة التخفيض التي يقدّمها (0–90%):', String(a.discount_pct || 0)); if (dsc == null) return; disc = Number(dsc || 0); } artAction(a.ref, 'tier', { tier: t2, discount_pct: disc }); } }), ' ',
        ((a.lat != null && a.lng != null) ? el('a', { className: 'btn sm', style: 'text-decoration:none', href: 'https://www.google.com/maps/dir/?api=1&destination=' + a.lat + ',' + a.lng + '&travelmode=driving', target: '_blank', rel: 'noopener', textContent: '🧭' }) : ''), ' ',
        el('button', { type: 'button', className: 'btn sm red', textContent: '🗑', onclick: () => { if (confirm('حذف الحرفيّ ' + a.name + ' وكل أعماله وطلباته؟')) artAction(a.ref, 'delete'); } })))));
    if (!(d.artisans || []).length) t.append(el('tr', {}, el('td', { colSpan: 12, textContent: 'لا حرفيين بعد — دع الحرفي يسجّل نفسه من فضاء «🛠️ الحرفيون والمهنيون» في /partner.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
  loadArtRequests();
}
async function loadArtRequests() {
  const t = $('artReqTable'); if (!t) return; t.textContent = '';
  try {
    const d = await A('artisan-requests');
    $('artReqCount').textContent = (d.requests || []).length + ' طلب زبون.';
    t.append(el('tr', {}, ...['#', 'الحرفيّ', 'الحرفة', 'الزبون', 'الهاتف', 'الموقع', 'الوصف', 'الحالة', 'التاريخ'].map(x => el('th', { textContent: x }))));
    (d.requests || []).forEach(q => t.append(el('tr', {},
      el('td', { textContent: q.id }),
      el('td', { textContent: q.artisan_name || q.ref }),
      el('td', { textContent: q.artisan_category_ar || '—' }),
      el('td', { textContent: q.customer_name || '—' }),
      el('td', {}, q.phone ? el('a', { href: 'tel:' + q.phone, textContent: q.phone }) : '—'),
      el('td', {}, (q.lat != null && q.lng != null) ? el('a', { href: 'https://www.google.com/maps/dir/?api=1&destination=' + q.lat + ',' + q.lng + '&travelmode=driving', target: '_blank', rel: 'noopener', textContent: '🧭 GPS' }) : '—'),
      el('td', { textContent: (q.description || '').slice(0, 80) }),
      el('td', { textContent: (ART_REQ_ST[q.status] || q.status) + (q.delay_minutes ? ' · ⏱ +' + q.delay_minutes + 'د' : '') }),
      el('td', { textContent: q.created_at ? hhmm(q.created_at) : '—' }))));
    if (!(d.requests || []).length) t.append(el('tr', {}, el('td', { colSpan: 9, textContent: 'لا طلبات زبائن على الحرفيين بعد.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
  loadArtLogos();
}
// 🎨 طلبات تصميم الشعار — المدير يرفع الشعار فيظهر فوراً للحرفيّ وللزوار
function artLogoBtn(l) {
  const wrap = el('span', {});
  const inp = el('input', { type: 'file', accept: 'image/*', style: 'display:none' });
  const b = el('button', { type: 'button', className: 'btn sm green', textContent: '📤 رفع وتعيين شعار' });
  b.onclick = () => inp.click();
  inp.onchange = async () => {
    const f = inp.files && inp.files[0]; if (!f) return;
    b.disabled = true; const old = b.textContent; b.textContent = '⏳ جارٍ الرفع…';
    try {
      const fd = new FormData();
      fd.append('ref', l.artisan_ref); fd.append('action', 'logo');
      fd.append('logo', f, 'logo.jpg');
      await A('artisan', { method: 'POST', body: fd });
      loadArtLogos(); loadArtisans();
    } catch (e) { alert('❌ ' + e.message); b.disabled = false; b.textContent = old; }
  };
  wrap.append(b, inp);
  return wrap;
}
async function loadArtLogos() {
  const t = $('artLogoTable'); if (!t) return; t.textContent = '';
  try {
    const d = await A('artisan-logos');
    $('artLogoCount').textContent = (d.requests || []).length + ' طلب شعار.';
    t.append(el('tr', {}, ...['#', 'الحرفيّ', 'الحرفة', 'الهاتف', 'الحالة', 'ملاحظة', 'التاريخ', 'إجراء'].map(x => el('th', { textContent: x }))));
    (d.requests || []).forEach(l => t.append(el('tr', {},
      el('td', { textContent: l.id }),
      el('td', { textContent: (l.artisan_name || l.artisan_ref) + (l.artisan_avatar ? ' 🖼️' : '') }),
      el('td', { textContent: l.artisan_category_ar || '—' }),
      el('td', {}, l.artisan_phone ? el('a', { href: 'tel:' + l.artisan_phone, textContent: l.artisan_phone }) : '—'),
      el('td', { textContent: l.status === 'done' ? '✅ تم التسليم' : '⏳ بانتظار' }),
      el('td', { textContent: l.note || '—' }),
      el('td', { textContent: l.created_at ? hhmm(l.created_at) : '—' }),
      el('td', {}, l.status === 'pending' ? artLogoBtn(l) : '—'))));
    if (!(d.requests || []).length) t.append(el('tr', {}, el('td', { colSpan: 8, textContent: 'لا طلبات تصميم شعار بعد.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
window.SERVICE_LOADERS['artisans'] = loadArtisans;

// =====================================================================
//  📸 مراقبة الستوريات — عرض كل الستوريات مع حذف رقابي + تنبيه لصاحب المحل
// =====================================================================
async function loadStories() {
  const t = $('storyTable'); if (!t) return; t.textContent = '';
  try {
    const d = await A('stories');
    const rows = d.stories || [];
    const live = rows.filter(s => s.active && !s.expired);
    const cnt = $('stModCount'); if (cnt) cnt.textContent = live.length + ' ستوري نشطة · ' + rows.filter(s => !s.active).length + ' محذوفة رقابياً.';
    t.append(el('tr', {}, ...['#', 'المحل', 'الهاتف', 'الصور', 'النص', '❤️ جادور', '👁️', 'الحالة', 'التاريخ', 'إجراء'].map(x => el('th', { textContent: x }))));
    rows.forEach(s => {
      const fids = s.fids || [];
      const thumbs = el('td', {});
      if (fids.length) fids.slice(0, 3).forEach(fid => thumbs.append(el('img', { src: '/api/story-photo?fid=' + encodeURIComponent(fid), style: 'width:38px;height:38px;object-fit:cover;border-radius:8px;margin:2px;vertical-align:middle', onerror: function () { this.style.display = 'none'; } })));
      else thumbs.textContent = '📝 نصّ فقط';
      const status = !s.active ? ('🗑️ محذوف' + (s.deleted_reason ? ' — ' + s.deleted_reason : '')) : (s.expired ? '⌛ منتهية' : '🟢 نشطة');
      const act = (s.active && !s.expired) ? el('button', { type: 'button', className: 'btn sm red', textContent: '🗑️ حذف الستوري', onclick: () => storyModerate(s) }) : '—';
      t.append(el('tr', {},
        el('td', { textContent: s.id }),
        el('td', { textContent: (s.seller_name || s.seller_code || '—') + (s.seller_kind === 'shop' ? ' 🏪' : ' 🛍️') }),
        el('td', {}, s.seller_phone ? el('a', { href: 'tel:' + s.seller_phone, textContent: s.seller_phone }) : '—'),
        thumbs,
        el('td', { textContent: (s.caption || '').slice(0, 70) || '—' }),
        el('td', { textContent: s.jadore_count || 0 }),
        el('td', { textContent: s.views || 0 }),
        el('td', { textContent: status }),
        el('td', { textContent: s.created_at ? hhmm(s.created_at) : '—' }),
        el('td', {}, act)));
    });
    if (!rows.length) t.append(el('tr', {}, el('td', { colSpan: 10, textContent: 'لا ستوريات منشورة بعد.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
async function storyModerate(s) {
  const reason = prompt('سبب حذف ستوري «' + (s.seller_name || s.seller_code) + '» — سيُرسل لصاحب المحل في حسابه:', 'عدم مطابقة الصورة لمعايير الجودة (وضوح/أناقة/ملاءمة).');
  if (reason == null) return;
  try {
    await A('story/delete', jbody('POST', { id: s.id, reason }));
    alert('✅ تم حذف الستوري وأُرسل تنبيه لصاحب المحل في حسابه.');
    loadStories();
  } catch (e) { alert('❌ ' + e.message); }
}
window.SERVICE_LOADERS['stories'] = loadStories;

// =====================================================================
//  🚫 الحظر الشامل (إخلاف الوعد) — زرّ يُستعمل بجانب كل طلب في كل الخدمات
// =====================================================================
function blkBtn(phone, section, ref) {
  return el('button', {
    type: 'button', className: 'btn sm red', textContent: '🚫 حظر الرقم', title: 'حظر الرقم من الحجز في كل الخدمات (إخلاف وعد)',
    onclick: async () => {
      if (!phone) { alert('لا يوجد رقم هاتف لهذا الطلب.'); return; }
      const reason = prompt('اكتب سبب حظر الرقم ' + phone + ' (إخلاف وعد):', '');
      if (reason == null) return;
      if (reason.trim().length < 3) { alert('❌ اكتب سبب الحظر (3 أحرف على الأقل)'); return; }
      try {
        await A('blocked', jbody('POST', { phone, reason: reason.trim(), section: section || '', ref: ref || '' }));
        alert('🚫 تم حظر الرقم ' + phone + ' من جميع خدمات منصة Theniet Go.');
      } catch (e) { alert('❌ ' + e.message); }
    }
  });
}

// ---------- 🚖 سيارات الأجرة عبر الولايات (عروض أصحاب السيارات + الحجوزات) ----------
const TX58_TRIP_AR = { oneway: '🚖 ذهاب فقط', full_day: '📅 يوم كامل', stopover: '🛑 توقف في ولاية أخرى' };
const TX58_BK_ST = { pending: '⏳ بانتظار إشعار الإدارة', notified: '📩 أُشعر صاحب السيارة', confirmed: '✅ مؤكّد', cancelled: '❌ ملغى' };
// 💰 «العربون المحفوظ في مقر Theniet Go (ماتن)» — وصف حالة العربون لكل رحلة
function tx58Dep(b) {
  const dep = Number(b.deposit_dzd) || 0;
  const st = b.deposit_status || 'none';
  if (dep <= 0 && st === 'none') return '—';
  if (st === 'held') return `💰 عربون محفوظ في المقر: ${money(dep)}`;
  if (st === 'completed') return `✅ حضر الزبون — مستحقات السائق: ${money(b.driver_dues_dzd || 0)} (المتبقي على الزبون: ${money(b.customer_remaining_dzd || 0)})`;
  if (st === 'noshow_reported') return `⏳ إبلاغ عدم حضور — بانتظار تأكيدك`;
  if (st === 'noshow') return `❌ إخلاف موعد — تعويض مستحق للسائق: ${money(b.driver_dues_dzd || 0)}`;
  if (st === 'paid') return `💵 سُلّم العربون للسائق في المقر`;
  return '—';
}
async function loadVtc58() {
  // ⚙️ تحميل إعدادات العربون المحفوظ في مقر Theniet Go (ماتن)
  try {
    const st = await A('settings');
    $('tx58Deposit').value = st.settings.taxi58_deposit_dzd || '';
    $('tx58DepCommission').value = st.settings.taxi58_deposit_commission_pct || '';
    TX58_ENABLED = ('taxi58_deposit_enabled' in st.settings) ? (Number(st.settings.taxi58_deposit_enabled) ? 1 : 0) : 1;
    renderTx58Enabled();
    // ⏱ قاعدة الـ30 دقيقة + 💼 قفل عمولة C.Go (القيم مخزّنة بالثواني وتُعرض بالدقائق)
    const dsec = st.settings.taxi_dispatch_secs;
    $('tx58DispatchSecs').value = (dsec != null && dsec !== '') ? Math.round(Number(dsec) / 60) : 30;
    const csec = st.settings.taxi_charge_secs;
    $('tx58ChargeSecs').value = (csec != null && csec !== '') ? Math.round(Number(csec) / 60) : 30;
    const cpct = st.settings.taxi_commission_pct;
    $('tx58CommissionPct').value = (cpct != null && cpct !== '') ? cpct : 10;
  } catch { }
  // عروض أصحاب السيارات
  const t = $('tx58Offers'); t.textContent = '';
  try {
    const d = await A('vtc-offers');
    TX58_OFFERS = d.offers || [];
    fillTxwOffer();
    renderTxwTable();
    t.append(el('tr', {}, ...['الكود', 'الولاية / الدائرة', 'السيارة', 'الانطلاق', 'السعر', 'الشروط', 'صاحب السيارة (سري)', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
    (d.offers || []).forEach(o => {
      const acts = el('td', {});
      acts.append(el('button', { type: 'button', className: 'btn sm ' + (o.active ? 'red' : 'green'), textContent: o.active ? '🔴 إخفاء' : '🟢 إظهار', onclick: () => A('vtc-offers/' + o.id + '/' + (o.active ? 'hide' : 'show'), { method: 'POST' }).then(loadVtc58).catch(e => alert('❌ ' + e.message)) }), ' ');
      acts.append(blkBtn(o.owner_phone, 'taxi', o.code));
      t.append(el('tr', {},
        el('td', { style: 'direction:ltr', textContent: o.code }),
        el('td', { textContent: o.wilaya + (o.daira ? ' — ' + o.daira : '') + (o.commune ? ' / ' + o.commune : '') }),
        el('td', { textContent: [o.car_type, o.car_model].filter(Boolean).join(' ') || '—' }),
        el('td', { textContent: (o.depart_place || 'ثنية الحد') + (o.depart_time ? ' — ⏰ ' + o.depart_time : '') }),
        el('td', { textContent: money(o.price_dzd) }),
        el('td', { textContent: `🚬 ${o.smoking === 'yes' ? 'مسموح' : 'ممنوع'} · 🎵 ${o.music === 'calm' ? 'مسموحة' : 'بدون'} · ❄️ ${o.ac ? 'مكيّف' : 'بدون'}` }),
        el('td', { textContent: o.owner_name || '—' }),
        el('td', { textContent: o.active ? '🟢 ظاهر' : '🔴 مخفي' }),
        acts));
    });
    if (!(d.offers || []).length) t.append(el('tr', {}, el('td', { colSpan: 9, textContent: 'لا عروض بعد — ينشرها أصحاب السيارات من بوابة /partner.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }

  // حجوزات الزوّار (وساطة الإدارة)
  const r = $('tx58Bookings'); r.textContent = '';
  try {
    const d = await A('vtc-offers');
    r.append(el('tr', {}, ...['المرجع', 'السيارة', 'الرحلة', 'الزبون (سري للمدير)', 'هاتف الزبون (سري)', 'السعر', 'الحالة', 'التوزيع / المهلة (30د)', 'العربون (مقر ماتن)', 'إجراءات'].map(x => el('th', { textContent: x }))));
    (d.bookings || []).forEach(b => {
      const acts = el('td', {});
      if (b.status === 'pending' || b.status === 'notified')
        acts.append(el('button', { type: 'button', className: 'btn sm blue', textContent: '📤 إرسال إشعار لصاحب السيارة', onclick: async () => {
          try {
            const rr = await A('vtc-offers/bookings/' + b.id + '/notify', { method: 'POST' });
            loadVtc58();
            if (rr.whatsapp_url) window.open(rr.whatsapp_url, '_blank');
            alert('✔ تم تجهيز إشعار لصاحب السيارة بوجود زبون' + (rr.whatsapp_url ? ' — فُتح واتساب للإرسال.' : ' (بلا رقم صاحب سيارة).'));
          } catch (e) { alert('❌ ' + e.message); }
        } }), ' ');
      if (b.status === 'pending' || b.status === 'notified')
        acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '✅ تأكيد', onclick: () => A('vtc-offers/bookings/' + b.id + '/confirm', { method: 'POST' }).then(loadVtc58).catch(e => alert('❌ ' + e.message)) }), ' ');
      if (b.status !== 'cancelled' && b.status !== 'confirmed')
        acts.append(el('button', { type: 'button', className: 'btn sm red', textContent: '❌ إلغاء', onclick: () => A('vtc-offers/bookings/' + b.id + '/cancel', { method: 'POST' }).then(loadVtc58).catch(e => alert('❌ ' + e.message)) }), ' ');
      // 💰 إدارة العربون المحفوظ: تأكيد إخلاف الموعد (حظر الزبون تلقائياً) ثم تسليم العربون للسائق في المقر
      if (b.deposit_status === 'noshow_reported')
        acts.append(el('button', { type: 'button', className: 'btn sm red', textContent: '✅ تأكيد إخلاف الموعد (حظر الزبون)', title: 'يُسجّل كامل العربون تعويضاً للسائق ويُحظر الزبون تلقائياً', onclick: () => { if (!confirm('تأكيد أن الزبون لم يحضر وأخلف الموعد؟ سيُسجّل كامل العربون تعويضاً للسائق ويُحظر الزبون تلقائياً من كل الخدمات.')) return; A('vtc-offers/bookings/' + b.id + '/noshow-confirm', { method: 'POST' }).then(loadVtc58).catch(e => alert('❌ ' + e.message)); } }), ' ');
      if (b.deposit_status === 'completed' || b.deposit_status === 'noshow')
        acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '💵 تم تسليم العربون للسائق في المقر', title: 'تصفية الحساب المالي لهذه الرحلة', onclick: () => { if (!confirm('تأكيد تسليم العربون نقداً للسائق في مقر Theniet Go (ماتن) وتصفية هذه الرحلة؟')) return; A('vtc-offers/bookings/' + b.id + '/deposit-paid', { method: 'POST' }).then(loadVtc58).catch(e => alert('❌ ' + e.message)); } }), ' ');
      // 🚕 إسناد الطلب لسائق يدوياً (خلال مهلة المدير العام) أو 🔄 تغيير السائق المكلّف
      if (b.status !== 'cancelled')
        acts.append(el('button', { type: 'button', className: 'btn sm blue', textContent: b.dispatch_state === 'assigned' ? '🔄 تغيير السائق المكلّف' : '🚕 إسناد لسائق', title: 'اختر سائقاً يدوياً قبل انتهاء مهلة الـ30 دقيقة — يُسند الطلب فوراً', onclick: () => assignTx58(b) }), ' ');
      // 🗑️ حذف / إلغاء الطلبية نهائياً (صلاحية المدير العام)
      if (b.status !== 'cancelled')
        acts.append(el('button', { type: 'button', className: 'btn sm red', textContent: '🗑️ حذف الطلبية', title: 'إلغاء الطلبية نهائياً (صلاحية المدير العام)', onclick: () => { if (!confirm('حذف/إلغاء الطلبية ' + b.ref + ' نهائياً من لوحة الإدارة؟')) return; A('vtc-offers/bookings/' + b.id, { method: 'DELETE' }).then(loadVtc58).catch(e => alert('❌ ' + e.message)); } }), ' ');
      acts.append(blkBtn(b.customer_phone, 'taxi', b.ref));
      r.append(el('tr', {},
        el('td', { style: 'direction:ltr', textContent: b.ref }),
        el('td', { textContent: [b.car_type, b.car_model].filter(Boolean).join(' ') || '—' }),
        el('td', { textContent: (TX58_TRIP_AR[b.trip_mode] || b.trip_mode) + (b.stopover_wilaya ? ' — توقف: ' + b.stopover_wilaya : '') }),
        el('td', { textContent: b.customer_name || '—' }),
        el('td', {}, el('a', { href: 'tel:' + b.customer_phone, textContent: b.customer_phone })),
        el('td', { textContent: money(b.price_dzd) }),
        el('td', { textContent: TX58_BK_ST[b.status] || b.status }),
        el('td', { textContent: tx58DispatchTxt(b) }),
        el('td', { textContent: tx58Dep(b) }),
        acts));
    });
    if (!(d.bookings || []).length) r.append(el('tr', {}, el('td', { colSpan: 10, textContent: 'لا حجوزات بعد.' })));
  } catch (e) { r.textContent = '❌ ' + e.message; }
}
window.SERVICE_LOADERS['vtc'] = loadVtc58;
// 💳 زرّ تبديل العربون الإجباري للرحلات البعيدة (تفعيل / إلغاء)
let TX58_ENABLED = 1;
function renderTx58Enabled() {
  const b = $('tx58EnabledBtn'); if (!b) return;
  if (TX58_ENABLED) {
    b.className = 'btn red';
    b.textContent = '🔴 العربون الإجباري مفعّل للرحلات البعيدة — اضغط 🟢 لإلغاء العربون (حجز بدون عربون)';
  } else {
    b.className = 'btn green';
    b.textContent = '💳 تفعيل العربون الإجباري للرحلات البعيدة';
  }
}
$('tx58EnabledBtn').onclick = async () => {
  const em = $('tx58CfgErr');
  const next = TX58_ENABLED ? 0 : 1;
  try {
    await A('settings', jbody('PUT', { taxi58_deposit_enabled: next }));
    TX58_ENABLED = next; renderTx58Enabled();
    em.className = 'msg'; em.textContent = next ? '✔ فُعّل العربون الإجباري للرحلات البعيدة.' : '🟢 أُلغي العربون — يُقبل الحجز البعيد بدون عربون.';
  } catch (e) { em.className = 'msg err'; em.textContent = '❌ ' + e.message; }
};
renderTx58Enabled();
// 💾 حفظ إعدادات العربون المحفوظ في مقر Theniet Go (ماتن)
$('tx58CfgSave').onclick = async () => {
  const em = $('tx58CfgErr');
  try {
    await A('settings', jbody('PUT', { taxi58_deposit_dzd: Number($('tx58Deposit').value || 0), taxi58_deposit_commission_pct: Number($('tx58DepCommission').value || 0) }));
    em.className = 'msg'; em.textContent = '✔ تم حفظ إعدادات العربون.';
  } catch (e) { em.className = 'msg err'; em.textContent = '❌ ' + e.message; }
};

// ---------- ⏱ قاعدة الـ30 دقيقة + 💼 محافظ C.Go لسيارات الأجرة عبر الولايات ----------
let TX58_OFFERS = [];
// 🧭 وصف حالة التوزيع ومهلته التنازلية لكل حجز (30:00)
const TX58_DISPATCH_AR = { admin_window: '⏱', assigned: '🚕', awaiting_charge: '💼', cancelled: '🗑️', expired: '⌛' };
function tx58DispatchTxt(b) {
  const st = b.dispatch_state || 'admin_window';
  const cs = b.commission_status || 'none';
  if (st === 'admin_window') return '⏱ عند المدير العام — تحويل تلقائي بعد ' + mmss(b.dispatch_left || 0);
  if (st === 'awaiting_charge') return '💼 بانتظار شحن C.Go — مهلة ' + mmss(b.charge_left || 0) + (b.commission_dzd ? ' (' + money(b.commission_dzd) + ')' : '');
  if (st === 'assigned') return '🚕 أُسند للسائق' + (Number(b.auto_assigned) ? ' (تحويل تلقائي)' : '') + (cs === 'paid' ? ' — عمولة مدفوعة' : cs === 'sub' ? ' — اشتراك نشط' : '');
  if (st === 'cancelled') return '🗑️ ملغى/محذوف';
  if (st === 'expired') return '⌛ انتهت المهلة';
  return (TX58_DISPATCH_AR[st] || '') + ' ' + st + (b.charge_left ? ' — ' + mmss(b.charge_left) : '');
}
// 🚕 إسناد/تغيير السائق: قائمة مرقّمة بأصحاب السيارات النشطين
function assignTx58(b) {
  if (!TX58_OFFERS.length) { alert('لا توجد عروض سيارات بعد — ينشرها أصحاب السيارات من بوابة /partner.'); return; }
  const lines = TX58_OFFERS.map((o, i) =>
    (i + 1) + ') ' + (o.code || ('#' + o.id)) + ' — ' + (o.owner_name || 'بلا اسم') + ' — ' + (o.wilaya || '') +
    (o.car_type ? ' (' + o.car_type + (o.car_model ? ' ' + o.car_model : '') + ')' : '') +
    (o.active ? '' : ' [مخفي]') + ' — رصيد C.Go: ' + money(o.wallet_balance_dzd || o.cgo_balance_dzd || 0) + (o.sub_active ? ' · 💳 اشتراك نشط' : '')
  ).join('\n');
  const ans = prompt('🚕 اختر رقم السائق المكلّف بالرحلة ' + b.ref + ':\n\n' + lines + '\n\n(اكتب رقم السائق من القائمة)', '');
  if (ans == null) return;
  const idx = Number(String(ans).trim());
  if (!idx || idx < 1 || idx > TX58_OFFERS.length) { alert('❌ رقم غير صحيح.'); return; }
  const off = TX58_OFFERS[idx - 1];
  A('vtc-offers/bookings/' + b.id + '/assign', jbody('POST', { offer_id: off.id })).then(r => {
    loadVtc58();
    if (r.dispatch_state === 'awaiting_charge')
      alert('⚠️ أُسندت الرحلة للسائق مع قفل عمولة C.Go — رصيده غير كافٍ، لديه مهلة للشحن وإلا تُحوَّل تلقائياً لسائق آخر.');
    else
      alert('✔ أُسندت الرحلة لـ ' + (off.owner_name || off.code) + ' فوراً' + (r.commission_status === 'paid' ? ' (خُصمت العمولة من رصيد C.Go).' : r.commission_status === 'sub' ? ' (اشتراكه نشط).' : '.'));
  }).catch(e => alert('❌ ' + e.message));
}
// 💼 قائمة أصحاب السيارات في قائمة محافظ C.Go
function fillTxwOffer() {
  const s = $('txwOffer'); if (!s) return;
  const cur = s.value; s.textContent = '';
  s.append(el('option', { value: '', textContent: '— اختر صاحب السيارة —' }));
  TX58_OFFERS.forEach(o => s.append(el('option', { value: String(o.id), textContent: (o.code || ('#' + o.id)) + ' — ' + (o.owner_name || 'بلا اسم') + ' — ' + (o.wilaya || '') })));
  if (cur) s.value = cur;
}
// 💼 جدول أرصدة C.Go واشتراكات أصحاب السيارات
function renderTxwTable() {
  const t = $('txwTable'); if (!t) return;
  t.textContent = '';
  t.append(el('tr', {}, ...['الكود', 'صاحب السيارة', 'الولاية', 'رصيد C.Go', 'الاشتراك', 'الحالة'].map(x => el('th', { textContent: x }))));
  TX58_OFFERS.forEach(o => {
    const exp = Number(o.sub_expires_at) || 0;
    const subTxt = o.sub_active ? ('💳 نشط حتى ' + new Date(exp * 1000).toLocaleDateString('ar-DZ')) : (exp ? ('⌛ منتهٍ — ' + new Date(exp * 1000).toLocaleDateString('ar-DZ')) : '— بلا اشتراك');
    t.append(el('tr', {},
      el('td', { style: 'direction:ltr', textContent: o.code || ('#' + o.id) }),
      el('td', { textContent: o.owner_name || '—' }),
      el('td', { textContent: o.wilaya || '—' }),
      el('td', { textContent: money(o.wallet_balance_dzd || o.cgo_balance_dzd || 0) }),
      el('td', { textContent: subTxt }),
      el('td', { textContent: o.active ? '🟢 ظاهر' : '🔴 مخفي' })));
  });
  if (!TX58_OFFERS.length) t.append(el('tr', {}, el('td', { colSpan: 6, textContent: 'لا أصحاب سيارات بعد.' })));
}
// 💾 حفظ إعدادات قاعدة الـ30 دقيقة + نسبة عمولة C.Go (تُخزّن الثواني وتُدخل الدقائق)
$('tx58RuleSave').onclick = async () => {
  const em = $('tx58RuleErr');
  const dmin = Math.max(1, Math.floor(Number($('tx58DispatchSecs').value || 30)));
  const cmin = Math.max(1, Math.floor(Number($('tx58ChargeSecs').value || 30)));
  const pct = Math.max(0, Math.min(100, Number($('tx58CommissionPct').value || 0)));
  try {
    await A('settings', jbody('PUT', { taxi_dispatch_secs: dmin * 60, taxi_charge_secs: cmin * 60, taxi_commission_pct: pct }));
    em.className = 'msg'; em.textContent = '✔ تم حفظ قاعدة الـ30 دقيقة ونسبة عمولة C.Go.';
  } catch (e) { em.className = 'msg err'; em.textContent = '❌ ' + e.message; }
};
// 💾 تنفيذ تعديل محفظة C.Go + تمديد/تفعيل الاشتراك
$('txwSave').onclick = async () => {
  const em = $('txwErr');
  const offerId = Number($('txwOffer').value || 0);
  if (!offerId) { em.className = 'msg err'; em.textContent = '❌ اختر صاحب السيارة أولاً.'; return; }
  const amount = Math.floor(Number($('txwAmount').value || 0));
  const months = Math.max(0, Math.floor(Number($('txwMonths').value || 0)));
  if (!amount && !months) { em.className = 'msg err'; em.textContent = '❌ أدخل مبلغاً أو عدد أشهر الاشتراك.'; return; }
  try {
    await A('taxi-wallet/adjust', jbody('POST', { offer_id: offerId, amount_dzd: amount, sub_months: months }));
    em.className = 'msg'; em.textContent = '✔ تم تحديث محفظة C.Go' + (months ? ' والاشتراك' : '') + '.';
    $('txwAmount').value = ''; $('txwMonths').value = '';
    loadVtc58();
  } catch (e) { em.className = 'msg err'; em.textContent = '❌ ' + e.message; }
};

// ---------- 🚫 المحظورون + طلبات المراجعة (توضيح / إعادة القبول) ----------
const APL_ST = { pending: '⏳ قيد المراجعة', approved: '✅ مقبول (أُلغي الحظر)', rejected: '❌ مرفوض' };
async function loadBlocked() {
  const t = $('blkTable'); t.textContent = '';
  let d;
  try { d = await A('blocked'); } catch (e) { t.textContent = '❌ ' + e.message; return; }
  t.append(el('tr', {}, ...['الهاتف', 'السبب', 'القسم', 'المرجع', 'تاريخ الحظر', 'إجراء'].map(x => el('th', { textContent: x }))));
  (d.blocked || []).forEach(b => {
    t.append(el('tr', {},
      el('td', {}, el('a', { href: 'tel:' + b.phone, textContent: b.phone })),
      el('td', { textContent: b.reason || '—' }),
      el('td', { textContent: b.section || '—' }),
      el('td', { style: 'direction:ltr', textContent: b.ref || '—' }),
      el('td', { textContent: b.created_at ? new Date(b.created_at * 1000).toLocaleString('ar-DZ') : '—' }),
      el('td', {}, el('button', { type: 'button', className: 'btn sm green', textContent: '↩ إلغاء الحظر', onclick: () => { if (!confirm('إلغاء حظر الرقم ' + b.phone + '؟')) return; A('blocked/' + b.id, { method: 'DELETE' }).then(loadBlocked).catch(e => alert('❌ ' + e.message)); } }))));
  });
  if (!(d.blocked || []).length) t.append(el('tr', {}, el('td', { colSpan: 6, textContent: 'لا أرقام محظورة حالياً.' })));

  const r = $('blkAppeals'); r.textContent = '';
  r.append(el('tr', {}, ...['#', 'الهاتف', 'القسم', 'التبرير / التوضيح', 'سبب الحظر المسجّل', 'الحالة', 'إجراء'].map(x => el('th', { textContent: x }))));
  (d.appeals || []).forEach(a => {
    const acts = el('td', {});
    if (a.status === 'pending') {
      acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '✅ قبول وإلغاء الحظر', onclick: () => A('appeals/' + a.id + '/decide', jbody('POST', { action: 'approve' })).then(loadBlocked).catch(e => alert('❌ ' + e.message)) }), ' ');
      acts.append(el('button', { type: 'button', className: 'btn sm red', textContent: '❌ رفض الطلب', onclick: () => A('appeals/' + a.id + '/decide', jbody('POST', { action: 'reject' })).then(loadBlocked).catch(e => alert('❌ ' + e.message)) }));
    }
    r.append(el('tr', {},
      el('td', { textContent: a.id }),
      el('td', {}, el('a', { href: 'tel:' + a.phone, textContent: a.phone })),
      el('td', { textContent: a.section || '—' }),
      el('td', { textContent: a.reason_text || '—' }),
      el('td', { textContent: a.block_reason || '—' }),
      el('td', { textContent: APL_ST[a.status] || a.status }),
      acts));
  });
  if (!(d.appeals || []).length) r.append(el('tr', {}, el('td', { colSpan: 7, textContent: 'لا طلبات مراجعة.' })));
}
window.SERVICE_LOADERS['blocked'] = loadBlocked;

// ---------- 🌲 رحلات الحظيرة الوطنية المداد بالدور (Queue Lock) ----------
const MDAD_ST = { open: '🟢 رحلة مفتوحة', full: '🟠 امتلأت المقاعد', done: '🏁 انتهت', cancelled: '🚫 ملغاة' };
const MDAD_BK_ST = { pending: '⏳ بانتظار التأكيد', confirmed: '✅ مؤكّد', cancelled: '❌ ملغى' };
const fmtDT = ts => ts ? new Date(ts * 1000).toLocaleString('ar-DZ') : '—';
async function loadMedadTrips() {
  let d;
  try { d = await A('medad-trips'); } catch (e) { $('mdadTrips').textContent = '❌ ' + e.message; return; }
  const t = $('mdadTrips'); t.textContent = '';
  t.append(el('tr', {}, ...['#', 'صاحب الحافلة', 'الكود', 'السعر', 'النوع', 'المقاعد', 'المتبقّي', 'الانطلاق', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.trips || []).forEach(x => {
    const acts = el('td', {});
    if (x.status === 'open' || x.status === 'full') {
      acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '🏁 إنهاء', onclick: () => A('medad-trips/' + x.id, jbody('PATCH', { status: 'done' })).then(loadMedadTrips).catch(e => alert('❌ ' + e.message)) }), ' ');
      acts.append(el('button', { type: 'button', className: 'btn sm red', textContent: '🚫 إلغاء', onclick: () => { if (confirm('إلغاء الرحلة وفتح الدور لصاحب حافلة آخر؟')) A('medad-trips/' + x.id, jbody('PATCH', { status: 'cancelled' })).then(loadMedadTrips).catch(e => alert('❌ ' + e.message)); } }));
    }
    t.append(el('tr', {},
      el('td', { textContent: x.id }),
      el('td', { textContent: x.driver_name || '—' }),
      el('td', { style: 'direction:ltr', textContent: x.driver_code || '—' }),
      el('td', { textContent: money(x.price_dzd) }),
      el('td', { textContent: x.family ? '👨‍👩‍👧‍👦 عائلية' : '🚻 عامة' }),
      el('td', { textContent: `${x.seats_taken}/${x.seats_total}` }),
      el('td', { textContent: Math.max(0, (x.seats_total || 0) - (x.seats_taken || 0)) }),
      el('td', { textContent: fmtDT(x.depart_at) }),
      el('td', { textContent: MDAD_ST[x.status] || x.status }),
      acts));
  });
  if (!(d.trips || []).length) t.append(el('tr', {}, el('td', { colSpan: 10, textContent: 'لا رحلات بعد — يُطلقها صاحب الحافلة من بوابة /partner.' })));

  const r = $('mdadBookings'); r.textContent = '';
  r.append(el('tr', {}, ...['المرجع', 'الرحلة', 'الزبون (سري للمدير)', 'الهاتف (سري)', 'المقاعد', 'السعر', 'الحالة', 'إجراء'].map(x => el('th', { textContent: x }))));
  (d.bookings || []).forEach(b => {
    const acts = el('td', {}, blkBtn(b.customer_phone, 'medad', b.ref));
    r.append(el('tr', {},
      el('td', { style: 'direction:ltr', textContent: b.ref }),
      el('td', { textContent: (b.driver_name || '—') + ' — ' + (b.driver_code || '') }),
      el('td', { textContent: b.customer_name || '—' }),
      el('td', {}, el('a', { href: 'tel:' + b.customer_phone, textContent: b.customer_phone })),
      el('td', { textContent: b.seats }),
      el('td', { textContent: money(b.price_dzd) }),
      el('td', { textContent: MDAD_BK_ST[b.status] || b.status }),
      acts));
  });
  if (!(d.bookings || []).length) r.append(el('tr', {}, el('td', { colSpan: 8, textContent: 'لا حجوزات بعد.' })));
}
window.SERVICE_LOADERS['mdad'] = loadMedadTrips;

// ---------- ✈️ الوكالات السياحية (AGY-XXXX) ----------
const AGY_TRIP_AR = { day: '☀️ يوم واحد', week: '🗓️ أسبوع', hotel: '🏨 مبيت / إقامة' };
const AGY_TRIP_ST = { pending: '⏳ قيد المراجعة', approved: '✅ معتمدة', rejected: '❌ مرفوضة' };
const AGY_BK_ST = { pending: '⏳ جديد', contacted: '📞 تم التواصل', confirmed: '✅ مؤكّد', cancelled: '❌ ملغى' };
const MEAL_ICON = { breakfast: '☕', dinner: '🍽️', full: '🥗' };
async function loadAgencies() {
  let d;
  try { d = await A('agencies'); } catch (e) { $('agyList').textContent = '❌ ' + e.message; return; }

  const t = $('agyList'); t.textContent = '';
  t.append(el('tr', {}, ...['الكود', 'الاسم', 'الهاتف', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.agencies || []).forEach(a => {
    t.append(el('tr', {},
      el('td', { style: 'direction:ltr', textContent: a.code }),
      el('td', { textContent: a.name }),
      el('td', {}, a.phone ? el('a', { href: 'tel:' + a.phone, textContent: a.phone }) : '—'),
      el('td', { textContent: a.active ? '🟢 نشطة' : '⛔ موقوفة' }),
      el('td', {},
        el('button', { type: 'button', className: 'btn sm', textContent: a.active ? '⛔ إيقاف' : '✅ تفعيل', onclick: () => A('agencies/' + a.id, jbody('PATCH', { active: a.active ? 0 : 1 })).then(loadAgencies).catch(e => alert('❌ ' + e.message)) }), ' ',
        el('button', { type: 'button', className: 'btn sm red', textContent: '🗑', onclick: () => { if (confirm('حذف الوكالة ' + a.name + ' وكل رحلاتها؟')) A('agencies/' + a.id, { method: 'DELETE' }).then(loadAgencies).catch(e => alert('❌ ' + e.message)); } }))));
  });
  if (!(d.agencies || []).length) t.append(el('tr', {}, el('td', { colSpan: 5, textContent: 'لا وكالات بعد — أنشئ وكالة وأعطِها كودها.' })));

  const tr = $('agyTrips'); tr.textContent = '';
  tr.append(el('tr', {}, ...['#', 'الوكالة', 'العنوان', 'النوع', 'بالغ', 'طفل', 'الوجبات', 'الصور', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.trips || []).forEach(x => {
    let imgs = []; try { imgs = JSON.parse(x.images || '[]'); } catch { }
    const imgCell = el('td', {});
    imgs.slice(0, 4).forEach(fid => imgCell.append(el('img', { src: '/api/photo-agency?fid=' + encodeURIComponent(fid) + '&t=' + encodeURIComponent(TOKEN), style: 'height:34px;border-radius:6px;margin:2px' })));
    const acts = el('td', {});
    if (x.status !== 'approved') acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '✅ اعتماد', onclick: () => A('agency-trips/' + x.id, jbody('PATCH', { status: 'approved' })).then(loadAgencies).catch(e => alert('❌ ' + e.message)) }), ' ');
    if (x.status !== 'rejected') acts.append(el('button', { type: 'button', className: 'btn sm', textContent: '❌ رفض', onclick: () => A('agency-trips/' + x.id, jbody('PATCH', { status: 'rejected' })).then(loadAgencies).catch(e => alert('❌ ' + e.message)) }), ' ');
    acts.append(el('button', { type: 'button', className: 'btn sm red', textContent: '🗑', onclick: () => { if (confirm('حذف الرحلة؟')) A('agency-trips/' + x.id, { method: 'DELETE' }).then(loadAgencies).catch(e => alert('❌ ' + e.message)); } }));
    tr.append(el('tr', {},
      el('td', { textContent: x.id }),
      el('td', { textContent: (x.agency_name || '—') + ' — ' + (x.agency_code || '') }),
      el('td', { textContent: x.title || '—' }),
      el('td', { textContent: AGY_TRIP_AR[x.trip_type] || x.trip_type }),
      el('td', { textContent: money(x.adult_price_dzd) }),
      el('td', { textContent: money(x.child_price_dzd) }),
      el('td', { textContent: String(x.meals || '').split(',').filter(Boolean).map(m => MEAL_ICON[m] || '').join(' ') || '—' }),
      imgCell,
      el('td', { textContent: (AGY_TRIP_ST[x.status] || x.status) + (x.active ? '' : ' · 🔴 مخفية') }),
      acts));
  });
  if (!(d.trips || []).length) tr.append(el('tr', {}, el('td', { colSpan: 10, textContent: 'لا رحلات بعد.' })));

  const bk = $('agyBookings'); bk.textContent = '';
  bk.append(el('tr', {}, ...['المرجع', 'الوكالة / الرحلة', 'الزبون', 'الهاتف', 'بالغون', 'أطفال', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.bookings || []).forEach(b => {
    const acts = el('td', {});
    if (b.status !== 'confirmed' && b.status !== 'cancelled') acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '✅ تأكيد', onclick: () => A('agency-bookings/' + b.id + '/status', jbody('POST', { status: 'confirmed' })).then(loadAgencies).catch(e => alert('❌ ' + e.message)) }), ' ');
    if (b.status === 'pending') acts.append(el('button', { type: 'button', className: 'btn sm blue', textContent: '📞 تم التواصل', onclick: () => A('agency-bookings/' + b.id + '/status', jbody('POST', { status: 'contacted' })).then(loadAgencies).catch(e => alert('❌ ' + e.message)) }), ' ');
    if (b.status !== 'cancelled') acts.append(el('button', { type: 'button', className: 'btn sm red', textContent: '❌ إلغاء', onclick: () => A('agency-bookings/' + b.id + '/status', jbody('POST', { status: 'cancelled' })).then(loadAgencies).catch(e => alert('❌ ' + e.message)) }), ' ');
    acts.append(blkBtn(b.customer_phone, 'agency', b.ref));
    bk.append(el('tr', {},
      el('td', { style: 'direction:ltr', textContent: b.ref }),
      el('td', { textContent: (b.agency_name || '—') + ' — ' + (b.title || '') }),
      el('td', { textContent: b.customer_name || '—' }),
      el('td', {}, el('a', { href: 'tel:' + b.customer_phone, textContent: b.customer_phone })),
      el('td', { textContent: b.adults }),
      el('td', { textContent: b.children }),
      el('td', { textContent: AGY_BK_ST[b.status] || b.status }),
      acts));
  });
  if (!(d.bookings || []).length) bk.append(el('tr', {}, el('td', { colSpan: 8, textContent: 'لا حجوزات بعد.' })));
}
window.SERVICE_LOADERS['agy'] = loadAgencies;
$('agyAdd').onclick = async () => {
  const em = $('agyErr'); em.textContent = '';
  try {
    const r = await A('agencies', jbody('POST', { name: $('agyName').value.trim(), phone: $('agyPhone').value.trim() }));
    alert('✔ تم إنشاء الوكالة — كود الدخول: ' + r.code);
    $('agyName').value = $('agyPhone').value = '';
    loadAgencies();
  } catch (e) { em.textContent = e.message; }
};

// =====================================================================
//  📊 12) المداخيل وتقسيم الأرباح اليومية + 📇 الدليل الشامل + رقابة المشرفين
// =====================================================================
async function svAct(id, action, body) {
  try { await A('supervisors/' + id + '/' + action, jbody('POST', body || {})); } catch (e) { alert('❌ ' + e.message); }
}
// 🛡️ جدول المشرفين (يظهر في تبويب السائقين) مع أزرار الرقابة الفورية
async function loadSupervisors() {
  let d; try { d = await A('supervisors'); } catch (e) { $('svtable').textContent = '❌ ' + e.message; return; }
  const lim = d.strike_limit || 3, t = $('svtable'); t.textContent = '';
  t.append(el('tr', {}, ...['الكود', 'الاسم', 'الهاتف', 'المخالفات', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.supervisors || []).forEach(s => t.append(el('tr', {},
    el('td', { style: 'direction:ltr', textContent: s.code || '—' }),
    el('td', { textContent: s.name }),
    el('td', {}, s.phone ? el('a', { href: 'tel:' + s.phone, textContent: s.phone }) : '—'),
    el('td', { textContent: (s.offline_strikes || 0) + ' / ' + lim }),
    el('td', { textContent: s.banned ? '🚫 محظور' : s.frozen ? '🧊 مجمّد' : s.on_duty ? '🟢 مناوب' : '⚪ نشط' }),
    el('td', {},
      el('button', { type: 'button', className: 'btn sm green', textContent: '➕ استبدال', onclick: () => { const name = prompt('اسم المشرف الجديد مكان ' + s.name); if (name) svAct(s.id, 'replace', { name }); } }), ' ',
      el('button', { type: 'button', className: 'btn sm red', textContent: '🚫 حظر', onclick: () => svAct(s.id, 'ban') }), ' ',
      el('button', { type: 'button', className: 'btn sm grey', textContent: '🗑️ حذف', onclick: async () => { if (confirm('حذف المشرف ' + s.name + ' نهائياً؟')) { try { await A('supervisors/' + s.id, { method: 'DELETE' }); loadSupervisors(); loadFinance(); } catch (e) { alert('❌ ' + e.message); } } } }), ' ',
      el('button', { type: 'button', className: 'btn sm blue', textContent: '♻️', title: 'تصفير المخالفات', onclick: () => svAct(s.id, 'reset') }), ' ',
      el('button', { type: 'button', className: 'btn sm blue', textContent: '🌙', title: 'تفعيل/إلغاء المناوبة', onclick: () => svAct(s.id, 'duty') }), ' ',
      el('button', { type: 'button', className: 'btn sm', textContent: '➕ مخالفة', title: 'تسجيل خروج/تأخر يدوي', onclick: () => svAct(s.id, 'strike') })))));
  if (!(d.supervisors || []).length) t.append(el('tr', {}, el('td', { colSpan: 6, textContent: 'لا مشرفين بعد — أضِف مشرفاً من الأعلى.' })));
}
window.SERVICE_LOADERS['drivers'] = () => { refreshDrivers(); loadSupervisors(); };
$('svadd').onclick = async () => {
  $('sverr').textContent = '';
  try {
    const r = await A('supervisors', jbody('POST', { name: $('svn').value, phone: $('svp').value }));
    if (r.code) alert('✔ تمت إضافة المشرف — كود الدخول: ' + r.code);
    $('svn').value = $('svp').value = '';
    loadSupervisors();
  } catch (e) { $('sverr').textContent = '❌ ' + e.message; }
};

// 🚨 بطاقة مشرف مجمّد تلقائياً + أزرار فورية
function finFrozenCard(sv, limit) {
  const w = el('div', { className: 'dis-warn' });
  w.append(
    el('div', {}, el('b', { textContent: '🚨 ' + sv.name + (sv.phone ? ' — ' + sv.phone : '') })),
    el('div', { className: 'msg', textContent: `❌ عدد مرات الخروج/التأخر عن الرد: ${sv.offline_strikes || 0} (الحدّ ${limit}) — تم تجميد الحساب تلقائياً.` }));
  w.append(el('div', { className: 'row' },
    el('button', { type: 'button', className: 'btn sm red', textContent: '🚫 حظر المشرف', onclick: () => { if (confirm('حظر ' + sv.name + '؟')) svAct(sv.id, 'ban').then(loadFinance); } }), ' ',
    el('button', { type: 'button', className: 'btn sm grey', textContent: '🗑️ حذف المشرف', onclick: async () => { if (confirm('حذف ' + sv.name + ' نهائياً؟')) { try { await A('supervisors/' + sv.id, { method: 'DELETE' }); loadFinance(); loadSupervisors(); } catch (e) { alert('❌ ' + e.message); } } } }), ' ',
    el('button', { type: 'button', className: 'btn sm green', textContent: '➕ إضافة مشرف جديد مكانه', onclick: () => { const name = prompt('اسم المشرف الجديد مكان ' + sv.name); if (!name) return; const phone = prompt('هاتفه (اختياري)', ''); svAct(sv.id, 'replace', { name, phone: phone || '' }).then(loadFinance); } }), ' ',
    el('button', { type: 'button', className: 'btn sm blue', textContent: '♻️ تصفير المخالفات', onclick: () => svAct(sv.id, 'reset').then(loadFinance) })));
  return w;
}

// 📊 تبويب المداخيل وتقسيم الأرباح اليومية
async function loadFinance() {
  let d; try { d = await A('finance'); } catch (e) { $('finSections').textContent = '❌ ' + e.message; return; }
  const g = $('finSections'); g.textContent = '';
  (d.sections || []).forEach(s => g.append(el('div', { className: 'fin-card' },
    el('div', { className: 'fi', textContent: s.icon }),
    el('div', { className: 'fl', textContent: s.label }),
    el('div', { className: 'fa', textContent: money(s.today_dzd) }),
    el('div', { className: 'ft', textContent: 'الإجمالي: ' + money(s.total_dzd) }))));
  $('finTotal').textContent = `📅 ${d.date} — إجمالي أرباح المنصة اليوم: ${money(d.total_today_dzd)} · الإجمالي الكلي: ${money(d.total_all_dzd)}`;

  $('finShare').value = d.manager_share_dzd;
  const dd = d.distribution || {};
  $('finCalc').innerHTML = `💵 إجمالي أرباح اليوم: <b>${money(dd.total_today_dzd)}</b> − 🛡️ حصة المدير العام: <b>${money(dd.manager_share_dzd)}</b> = ➗ المبلغ المتبقي: <b>${money(dd.remaining_dzd)}</b><br>👥 المشرفون النشطون المنضبطون: <b>${dd.admins_count}</b> ⇒ 💰 نصيب كل مشرف بالتساوي: <b>${money(dd.per_admin_dzd)}</b>`;

  const t = $('finAdmins'); t.textContent = '';
  t.append(el('tr', {}, ...['#', 'المشرف', 'الهاتف', 'المخالفات', 'نصيبه اليوم'].map(x => el('th', { textContent: x }))));
  (dd.admins || []).forEach((a, i) => t.append(el('tr', {},
    el('td', { textContent: i + 1 }),
    el('td', { textContent: a.name }),
    el('td', {}, a.phone ? el('a', { href: 'tel:' + a.phone, textContent: a.phone }) : '—'),
    el('td', { textContent: a.offline_strikes || 0 }),
    el('td', { textContent: money(a.share_dzd) }))));
  if (!(dd.admins || []).length) t.append(el('tr', {}, el('td', { colSpan: 5, textContent: 'لا مشرفين نشطين — أضِف مشرفاً من تبويب السائقين.' })));
  $('finSaved').textContent = d.saved ? `✅ آخر توزيع محفوظ (${d.saved.dist_date}): ${money(d.saved.per_admin_dzd)} لكل مشرف × ${d.saved.admins_count} مشرف.` : 'لم يُحفَظ توزيع اليوم بعد.';

  const fz = $('finFrozen'); fz.textContent = '';
  const frozen = d.frozen_supervisors || [];
  if (!frozen.length) fz.append(el('div', { className: 'msg', textContent: '✅ لا مشرفين مجمّدين حالياً — الجميع منضبط.' }));
  else frozen.forEach(sv => fz.append(finFrozenCard(sv, d.strike_limit || 3)));
}
window.SERVICE_LOADERS['finance'] = loadFinance;
$('finSave').onclick = async () => {
  try { await A('finance/save', jbody('POST', { manager_share_dzd: Number($('finShare').value || 0) })); loadFinance(); }
  catch (e) { alert('❌ ' + e.message); }
};

// 📇 تبويب الدليل الشامل للزبائن والشركاء (بحث موحّد)
async function loadDirectory() {
  const q = $('dirQ').value.trim();
  let d; try { d = await A('directory' + (q ? '?q=' + encodeURIComponent(q) : '')); } catch (e) { $('dirTable').textContent = '❌ ' + e.message; return; }
  $('dirCount').textContent = `📇 عدد النتائج: ${d.count}${q ? ' — البحث: «' + q + '»' : ''}`;
  const t = $('dirTable'); t.textContent = '';
  t.append(el('tr', {}, ...['الاسم واللقب', 'رقم الهاتف الكامل', 'الصفة', 'الكود'].map(x => el('th', { textContent: x }))));
  (d.items || []).forEach(r => t.append(el('tr', {},
    el('td', { textContent: r.name }),
    el('td', {}, r.phone ? el('a', { href: 'tel:' + r.phone, textContent: r.phone, style: 'direction:ltr' }) : '—'),
    el('td', { textContent: r.role }),
    el('td', { style: 'direction:ltr', textContent: r.code || '—' }))));
  if (!(d.items || []).length) t.append(el('tr', {}, el('td', { colSpan: 4, textContent: 'لا نتائج مطابقة.' })));
}
window.SERVICE_LOADERS['directory'] = loadDirectory;
$('dirGo').onclick = loadDirectory;
$('dirQ').onkeydown = e => { if (e.key === 'Enter') loadDirectory(); };

// 📒 تبويب سجل الديون والمستحقات (شحال نسال لكل محل وحساب)
const DEBT_KIND_AR = { driver: '🚗 سائق توصيل/طاكسي', shop: '🏪 محل', owner: '🚖 صاحب سيارة ولايات' };
async function loadDebts() {
  let d;
  try { d = await A('debts'); } catch (e) { $('dbTotals').textContent = '❌ ' + e.message; $('dbTable').textContent = ''; $('dbSettled').textContent = ''; return; }
  const t = d.totals || {};
  $('dbTotals').innerHTML = `📊 <b>إجمالي الحسابات والمحلات المدينين:</b> ${t.accounts || 0} · 💰 <b>المبلغ الإجمالي المستحق للمنصة:</b> ${money(t.total_dzd || 0)}<br>🤝 سلفات سلفلي: ${money(t.salefni_dzd || 0)} · 🧾 عمولات متراكمة: ${money(t.commission_dzd || 0)} · 📅 مستحقات أسبوعية: ${money(t.weekly_dzd || 0)}` + (d.free_mode ? '<br>ℹ️ الوضع المجاني مفعّل حالياً — لا تُحتسب عمولات ولا سلف.' : '');
  const debtors = (d.rows || []).filter(r => (r.total_dzd || 0) > 0);
  const tb = $('dbTable'); tb.textContent = '';
  tb.append(el('tr', {}, ...['النوع', 'الاسم', 'الهاتف', 'الرصيد الحالي', 'سلفلي', 'عمولات', 'أسبوعية', 'المجموع المستحق', 'إجراء'].map(x => el('th', { textContent: x }))));
  debtors.forEach(r => tb.append(el('tr', {},
    el('td', { textContent: DEBT_KIND_AR[r.kind] || r.kind }),
    el('td', { textContent: r.name || '—' }),
    el('td', {}, r.phone ? el('a', { href: 'tel:' + r.phone, textContent: r.phone, style: 'direction:ltr' }) : '—'),
    el('td', { textContent: money(r.balance_dzd || 0) }),
    el('td', { textContent: money(r.salefni_dzd || 0) }),
    el('td', { textContent: money(r.commission_dzd || 0) }),
    el('td', { textContent: money(r.weekly_dzd || 0) }),
    el('td', { className: 'kv b', textContent: money(r.total_dzd || 0) }),
    el('td', {}, el('button', { type: 'button', className: 'btn sm green', textContent: '✅ تأكيد التسديد', onclick: () => settleDebt(r) })))));
  if (!debtors.length) tb.append(el('tr', {}, el('td', { colSpan: 9, textContent: '✅ لا ديون ولا مستحقات حالياً — كل الحسابات مصفّاة.' })));
  const st = d.settlements || [], ts2 = $('dbSettled'); ts2.textContent = '';
  ts2.append(el('tr', {}, ...['التاريخ', 'النوع', 'الاسم', 'الهاتف', 'المبلغ المسدَّد'].map(x => el('th', { textContent: x }))));
  st.forEach(s => ts2.append(el('tr', {},
    el('td', { textContent: new Date((s.created_at || 0) * 1000).toLocaleString('ar-DZ') }),
    el('td', { textContent: DEBT_KIND_AR[s.account_kind] || s.account_kind }),
    el('td', { textContent: s.name || '—' }),
    el('td', {}, s.phone ? el('a', { href: 'tel:' + s.phone, textContent: s.phone, style: 'direction:ltr' }) : '—'),
    el('td', { textContent: money(s.amount_dzd || 0) }))));
  if (!st.length) ts2.append(el('tr', {}, el('td', { colSpan: 5, textContent: 'لا عمليات تسديد بعد.' })));
}
async function settleDebt(r) {
  if (!confirm(`تأكيد تسديد دين/مستحقات «${r.name || ''}» بمبلغ ${money(r.total_dzd || 0)} وتصفيره بالكامل؟`)) return;
  try {
    await A('debt/settle', jbody('POST', { kind: r.kind, id: r.id, phone: r.phone || undefined }));
    alert('✅ تمّ تصفير الدين وتسجيل عملية التسديد.');
    loadDebts();
  } catch (e) { alert('❌ ' + e.message); }
}
window.SERVICE_LOADERS['debts'] = loadDebts;

// ---------- 🔍 خدمة التوريد «مالقيتش حاجتك؟ كوموندي ونجيبوهالك!» ----------
const SRQ_ST = { pending_admin: '⏳ بانتظار المدير', approved: '🟢 معتمد — لدى المحلات', shop_accepted: '🙋 محل قبِله', ready_pickup: '📦 جاهز للاستلام', rejected: '🚫 مرفوض', missing: '↩️ السلعة مفقودة' };
const srqImg = fid => API_ROOT + 'shop-request-photo?fid=' + encodeURIComponent(fid) + '&t=' + encodeURIComponent(TOKEN);
const srqDecide = (id, body) => A('shop-requests/' + id + '/decide', { method: 'POST', json: body }).then(loadSourcing).catch(e => alert('❌ ' + e.message));
async function srqApprove(id) {
  const pay_mode = $('srqPayMode').value === 'deposit' ? 'deposit' : 'free';
  const deposit_dzd = Number($('srqDeposit').value || 0);
  try { await A('shop-requests/' + id + '/decide', { method: 'POST', json: { action: 'approve', pay_mode, deposit_dzd } }); loadSourcing(); }
  catch (e) { alert('❌ ' + e.message); }
}
async function srqPickup(id) {
  let r = null;
  try { r = await A('shop-requests/' + id + '/pickup', { method: 'POST', json: {} }); }
  catch { r = null; /* المحل بلا موقع GPS مثبّت — نطلب إحداثيات يدوية */ }
  if (!r) {
    const lat = prompt('المحل بلا موقع مثبّت — أدخل خط العرض (lat) لنقطة الاستلام:'); if (lat == null) return;
    const lng = prompt('خط الطول (lng) لنقطة الاستلام:'); if (lng == null) return;
    const label = prompt('وصف نقطة الاستلام (اسم الشارع / المحل):') || '';
    try { r = await A('shop-requests/' + id + '/pickup', { method: 'POST', json: { lat, lng, label } }); }
    catch (e) { alert('❌ ' + e.message); return; }
  }
  alert('✔ تم تثبيت موقع الاستلام وتوليد رسالة التبشير للزبون.\n\n' + (r.message || ''));
  if (r.wa_link && confirm('افتح واتساب الزبون لإرسال رسالة التبشير الآن؟')) window.open(r.wa_link, '_blank');
  loadSourcing();
}
async function loadSourcing() {
  const t = $('srqTable');
  try {
    const d = await A('shop-requests');
    $('srqPayMode').value = d.pay_mode === 'deposit' ? 'deposit' : 'free';
    $('srqDeposit').value = d.deposit_dzd || '';
    const c = d.counts || {}, list = d.requests || [];
    $('srqCount').textContent = `الإجمالي: ${list.length} · ⏳ بانتظار الموافقة: ${c.pending_admin || 0} · 🟢 معتمدة: ${c.approved || 0} · 🙋 مقبولة من محل: ${c.shop_accepted || 0} · 📦 جاهزة: ${c.ready_pickup || 0} · ↩️ مفقودة: ${c.missing || 0} · 🚫 مرفوضة: ${c.rejected || 0}`;
    t.textContent = '';
    t.append(el('tr', {}, ...['المرجع', 'التخصص', 'الزبون', 'المطلوب والصور', 'الوضع', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
    list.forEach(q => {
      const fields = [];
      if (q.brand) fields.push('🏷 ' + q.brand);
      if (q.size) fields.push('📐 ' + q.size);
      if (q.color) fields.push('🎨 ' + q.color);
      if (q.car_type) fields.push('🚗 ' + q.car_type);
      if (q.car_year) fields.push('📅 ' + q.car_year);
      if (q.specs) fields.push('⚙️ ' + q.specs);
      if (q.qty) fields.push('🔢 ' + q.qty);
      if (q.budget_dzd) fields.push('💰 ≤ ' + money(q.budget_dzd));
      if (q.area) fields.push('📍 ' + q.area);
      const reqCell = el('td');
      reqCell.append(el('b', { textContent: q.item_text }));
      if (fields.length) reqCell.append(el('div', { className: 'msg', textContent: fields.join(' · ') }));
      if (q.note) reqCell.append(el('div', { className: 'msg', textContent: '💬 ' + q.note }));
      reqCell.append(el('div', { className: 'msg', textContent: `🏬 محلات التخصص المعنيّة: ${q.shops_count || 0}` }));
      (q.images || []).forEach(fid => reqCell.append(el('a', { href: srqImg(fid), target: '_blank', rel: 'noopener' }, el('img', { className: 'lic-img', src: srqImg(fid) }))));
      const acts = el('td');
      if (q.status === 'pending_admin') {
        acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '✅ موافق', onclick: () => srqApprove(q.id) }), ' ',
          el('button', { type: 'button', className: 'btn sm red', textContent: '🚫 رفض', onclick: () => srqDecide(q.id, { action: 'reject' }) }));
      }
      if (['approved', 'shop_accepted', 'ready_pickup'].includes(q.status)) {
        if (q.status === 'shop_accepted') acts.append(el('button', { type: 'button', className: 'btn sm blue', textContent: '📍 تحديد موقع الاستلام وإرسال التبشير', onclick: () => srqPickup(q.id) }), ' ');
        acts.append(el('button', { type: 'button', className: 'btn sm red', textContent: '↩️ السلعة مفقودة', title: 'إرجاع الضمان لرصيد Go للزبون', onclick: () => srqDecide(q.id, { action: 'missing' }) }));
      }
      if (q.status === 'ready_pickup' && q.pickup_label) acts.append(el('div', { className: 'msg', textContent: '📍 ' + q.pickup_label }));
      t.append(el('tr', {},
        el('td', { style: 'direction:ltr', textContent: q.ref }),
        el('td', { textContent: q.specialization_label || q.specialization }),
        el('td', {}, el('div', { textContent: q.customer_name }), el('a', { href: 'tel:' + q.customer_phone, textContent: q.customer_phone, style: 'direction:ltr' })),
        reqCell,
        el('td', { textContent: (q.pay_mode === 'deposit' ? '💳 ضمان ' + money(q.deposit_dzd || 0) : '🟢 مجاناً') + (q.deposit_refunded ? ' (أُرجِع)' : '') }),
        el('td', { textContent: SRQ_ST[q.status] || q.status }),
        acts));
    });
    if (!list.length) t.append(el('tr', {}, el('td', { colSpan: 7, textContent: 'لا طلبات توريد بعد.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
async function loadSourcingSmart() {
  const t = $('srcAdmTable'); if (!t) return;
  try {
    const d = await A('sourcing');
    const list = d.requests || [], shops = d.shops || {};
    const st = { pending: '⏳ لدى الإدارة', routed: '🏪 وُجّه للمحلات', approved: '✅ موافق عليه', rejected: '🚫 مرفوض' };
    $('srcAdmCount').textContent = 'الطلبات: ' + list.length;
    t.textContent = '';
    t.append(el('tr', {}, ...['الزبون', 'الفئة', 'السلعة', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
    list.forEach(q => {
      const req = el('td');
      req.append(el('b', { textContent: q.title }));
      if (q.description) req.append(el('div', { className: 'msg', textContent: q.description }));
      if (q.color || q.size) req.append(el('div', { className: 'msg', textContent: [q.color && ('لون: ' + q.color), q.size && ('مقاس/موديل: ' + q.size)].filter(Boolean).join(' · ') }));
      if (q.image) req.append(el('a', { href: q.image, target: '_blank', rel: 'noopener' }, el('img', { className: 'lic-img', src: q.image })));
      const acts = el('td');
      if (q.status === 'pending' || q.status === 'routed') {
        const date = el('input', { type: 'text', placeholder: 'موعد التوفير' });
        const sel = el('select');
        sel.append(el('option', { value: '', textContent: 'اختر المحل' }));
        (shops[q.category] || []).forEach(s => sel.append(el('option', { value: s.key, textContent: (s.name || 'محل') + ' · ' + (s.phone || '') })));
        acts.append(date, sel,
          el('button', { type: 'button', className: 'btn sm green', textContent: '✅ موافقة', onclick: async () => {
            try { await A('sourcing/' + q.id + '/decide', jbody('POST', { action: 'approve', delivery_date: date.value, shop_key: sel.value })); loadSourcing(); }
            catch (e) { alert('❌ ' + e.message); }
          } }), ' ',
          el('button', { type: 'button', className: 'btn sm red', textContent: '🚫 رفض', onclick: async () => {
            try { await A('sourcing/' + q.id + '/decide', jbody('POST', { action: 'reject' })); loadSourcing(); }
            catch (e) { alert('❌ ' + e.message); }
          } }));
        if (q.status === 'pending') acts.append(' ', el('button', { type: 'button', className: 'btn sm blue', textContent: 'توجيه للمحلات الآن', onclick: async () => {
          try { await A('sourcing/' + q.id + '/decide', jbody('POST', { action: 'route' })); loadSourcing(); }
          catch (e) { alert('❌ ' + e.message); }
        } }));
      } else if (q.status === 'approved') acts.append(el('div', { className: 'msg', textContent: (q.shop_name || '') + ' · ' + (q.delivery_date || '') }));
      t.append(el('tr', {},
        el('td', {}, el('div', { textContent: q.user_name || '' }), el('a', { href: 'tel:' + q.user_phone, textContent: q.user_phone || '', style: 'direction:ltr' })),
        el('td', { textContent: q.category_label || q.category }),
        req,
        el('td', { textContent: st[q.status] || q.status }),
        acts));
    });
    if (!list.length) t.append(el('tr', {}, el('td', { colSpan: 5, textContent: 'لا طلبات بعد.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
const loadSourcingBase = loadSourcing;
loadSourcing = async function () { await loadSourcingBase(); await loadSourcingSmart(); };
window.SERVICE_LOADERS['sourcing'] = loadSourcing;
$('srqCfgSave').onclick = async () => {
  const em = $('srqCfgErr');
  try { await A('settings', jbody('PUT', { sourcing_pay_mode: $('srqPayMode').value, sourcing_deposit_dzd: Number($('srqDeposit').value || 0) })); em.className = 'msg'; em.textContent = '✔ تم حفظ إعدادات خدمة التوريد.'; }
  catch (e) { em.className = 'msg err'; em.textContent = '❌ ' + e.message; }
};

// ---------- 🛡️ شكاوى الزبائن والرقابة (حماية الزبون) ----------
const cmpImg = fid => API_ROOT + 'complaint-photo?fid=' + encodeURIComponent(fid) + '&t=' + encodeURIComponent(TOKEN);
const CMP_ST = { pending: '⏳ بانتظار التحقيق', resolved: '✅ تمّت المعالجة', rejected: '🚫 مرفوضة' };
const CMP_PARTY = { driver: '🚖 سائق', shop: '🏪 محل/تاجر/وكالة', clinic: '🩺 عيادة/مخبر' };
async function loadComplaints() {
  const t = $('cmpTable');
  try {
    const d = await A('complaints');
    const c = d.counts || {}, list = d.complaints || [];
    $('cmpCount').textContent = `الإجمالي: ${list.length} · ⏳ بانتظار التحقيق: ${c.pending || 0} · ✅ معالَجة: ${c.resolved || 0} · 🚫 مرفوضة: ${c.rejected || 0}`;
    t.textContent = '';
    t.append(el('tr', {}, ...['المرجع', 'الطرف المشتكى منه', 'نوع المشكلة', 'التفاصيل والدليل', 'الزبون', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
    list.forEach(q => {
      const partyCell = el('td');
      partyCell.append(el('div', { textContent: (CMP_PARTY[q.party_type] || '') + ' ' + q.party_name }));
      if (q.party_ref) partyCell.append(el('div', { className: 'msg', style: 'direction:ltr', textContent: q.party_ref }));
      const det = el('td');
      det.append(el('div', { className: 'msg', textContent: q.details }));
      if (q.admin_note) det.append(el('div', { className: 'msg', textContent: '📝 ' + q.admin_note }));
      (q.evidence || []).forEach(fid => det.append(el('a', { href: cmpImg(fid), target: '_blank', rel: 'noopener' }, el('img', { className: 'lic-img', src: cmpImg(fid) }))));
      const cust = el('td');
      cust.append(el('div', { textContent: q.customer_name || 'زائر' }));
      cust.append(el('a', { href: 'tel:' + q.customer_phone, style: 'direction:ltr', textContent: q.customer_phone }));
      const acts = el('td');
      acts.append(el('button', { type: 'button', className: 'btn sm blue', textContent: '📞 اتصال بالزبون', onclick: () => { location.href = 'tel:' + q.customer_phone; } }), ' ');
      acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '📲 واتساب', onclick: () => window.open('https://wa.me/213' + String(q.customer_phone || '').replace(/^0/, '') + '?text=' + encodeURIComponent('اعتذار من منصة Theniet Go بخصوص شكواك رقم ' + q.ref), '_blank') }), ' ');
      if (q.status === 'pending') {
        acts.append(el('button', { type: 'button', className: 'btn sm red', textContent: '🚫 تجميد/حظر المخالف', onclick: () => cmpFreeze(q.id, q.party_name) }), ' ');
        acts.append(el('button', { type: 'button', className: 'btn sm', textContent: '✅ تسوية', onclick: () => cmpDecide(q.id, 'resolve') }), ' ');
        acts.append(el('button', { type: 'button', className: 'btn sm', textContent: '🗑 رفض', onclick: () => cmpDecide(q.id, 'reject') }));
      }
      t.append(el('tr', {},
        el('td', { style: 'direction:ltr', textContent: q.ref }),
        partyCell,
        el('td', { textContent: q.category_label || q.category }),
        det, cust,
        el('td', { textContent: CMP_ST[q.status] || q.status }),
        acts));
    });
    if (!list.length) t.append(el('tr', {}, el('td', { colSpan: 7, textContent: 'لا شكاوى حتى الآن — الحمد لله.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
async function cmpFreeze(id, name) {
  if (!confirm('تأكيد: 🚫 تجميد/حظر المتعامل «' + name + '» فوراً؟\nسيُمنع من الدخول والنشر ويُحظر رقمه من الحجز في كل الخدمات.')) return;
  try {
    const r = await A('complaints/action', jbody('POST', { id, action: 'freeze' }));
    alert(r.frozen ? '✅ تمّ تجميد المتعامل المخالف وحظر رقمه.' : '⚠️ سُجّل الإجراء، لكن تعذّر إيجاد سجلّ المتعامل — راجع الاسم يدوياً.');
    loadComplaints();
  } catch (e) { alert('❌ ' + e.message); }
}
async function cmpDecide(id, action) {
  try { await A('complaints/action', jbody('POST', { id, action })); loadComplaints(); }
  catch (e) { alert('❌ ' + e.message); }
}
window.SERVICE_LOADERS['complaints'] = loadComplaints;

// ---------- ⛔ شكاوى وبلاغات المستخدمين (منظومة تواصل الزبائن) ----------
const RP_ST = { pending: '⏳ بانتظار المعالجة', resolved: '✅ تمّت المعالجة', rejected: '🗑 مرفوض' };
const rpImg = fid => API_ROOT + 'report-photo?fid=' + encodeURIComponent(fid) + '&t=' + encodeURIComponent(TOKEN);
async function loadReports() {
  const t = $('rpTable'); if (!t) return;
  try {
    const d = await A('reports');
    const c = d.counts || {}, list = d.reports || [];
    const cc = $('rpCount'); if (cc) cc.textContent = `الإجمالي: ${list.length} · ⏳ بانتظار المعالجة: ${c.pending || 0} · ✅ معالَجة: ${c.resolved || 0} · 🗑 مرفوضة: ${c.rejected || 0}`;
    t.textContent = '';
    t.append(el('tr', {}, ...['#', 'المُشتكي', 'المُشتكى منه', 'سبب الشكوى وتفاصيلها', '📸 الدليل (لقطة شاشة)', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
    list.forEach(q => {
      const rep = el('td');
      rep.append(el('div', { textContent: q.reporter_name || 'زائر' }));
      if (q.reporter_phone) rep.append(el('a', { href: 'tel:' + q.reporter_phone, style: 'direction:ltr', textContent: q.reporter_phone }));
      const repd = el('td');
      repd.append(el('div', { textContent: q.reported_name || 'مستخدم' }));
      if (q.reported_phone) repd.append(el('a', { href: 'tel:' + q.reported_phone, style: 'direction:ltr', textContent: q.reported_phone }));
      const det = el('td');
      det.append(el('div', { className: 'msg', textContent: q.reason }));
      if (q.context) det.append(el('div', { className: 'msg', textContent: '📎 ' + q.context }));
      if (q.admin_note) det.append(el('div', { className: 'msg', textContent: '📝 ' + q.admin_note }));
      // 📸 لقطة الشاشة كدليل (من جدول report_evidence)
      const shot = el('td');
      if (q.screenshot_fid) {
        shot.append(el('a', { href: rpImg(q.screenshot_fid), target: '_blank', rel: 'noopener', title: 'افتح لقطة الشاشة بالحجم الكامل' },
          el('img', { src: rpImg(q.screenshot_fid), alt: 'لقطة شاشة', style: 'width:76px;height:76px;object-fit:cover;border-radius:8px;border:1px solid #d4af37;display:block' })));
      } else shot.append(el('span', { className: 'msg', textContent: '—' }));
      const acts = el('td');
      if (q.status === 'pending') {
        acts.append(el('button', { type: 'button', className: 'btn sm red', textContent: '⛔ حظر الحساب المخالف', onclick: () => rpBlock(q.id, q.reported_name, q.reported_phone) }), ' ');
        acts.append(el('button', { type: 'button', className: 'btn sm', textContent: '✅ تسوية', onclick: () => rpDecide(q.id, 'resolve') }), ' ');
        acts.append(el('button', { type: 'button', className: 'btn sm', textContent: '🗑 رفض', onclick: () => rpDecide(q.id, 'dismiss') }));
      }
      t.append(el('tr', {},
        el('td', { style: 'direction:ltr', textContent: '#' + q.id }),
        rep, repd, det, shot,
        el('td', { textContent: RP_ST[q.status] || q.status }),
        acts));
    });
    if (!list.length) t.append(el('tr', {}, el('td', { colSpan: 7, textContent: 'لا بلاغات حتى الآن — الحمد لله.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
async function rpBlock(id, name, phone) {
  if (!confirm('تأكيد: ⛔ حظر الحساب المخالف «' + (name || phone || '') + '» نهائياً من منصة Theniet Go؟\nسيُمنع من الدخول والمراسلة وإرسال طلبات الإضافة في كل الخدمات.')) return;
  try { await A('reports/action', jbody('POST', { id, action: 'block_user' })); alert('✅ تمّ حظر الحساب المخالف نهائياً.'); loadReports(); }
  catch (e) { alert('❌ ' + e.message); }
}
async function rpDecide(id, action) {
  try { await A('reports/action', jbody('POST', { id, action })); loadReports(); }
  catch (e) { alert('❌ ' + e.message); }
}
window.SERVICE_LOADERS['reports'] = loadReports;

// ---------- 💎 محفظة المجوهرات وكبار الداعمين VIP (توقيع matene) ----------
let JW_WIRED = false;
async function loadJewels() {
  const t = $('jwTable'); if (!t) return;
  if (!JW_WIRED) {
    JW_WIRED = true;
    const rb = $('jwRecharge'); if (rb) rb.onclick = jwRecharge;
    const rl = $('jwReload'); if (rl) rl.onclick = () => loadJewels();
    const sb = $('jwSearch'); if (sb) sb.addEventListener('keydown', e => { if (e.key === 'Enter') loadJewels(); });
  }
  const q = (($('jwSearch') && $('jwSearch').value) || '').trim();
  try {
    const d = await A('jewels' + (q ? '?q=' + encodeURIComponent(q) : ''));
    const msg = $('jwMsg'); if (msg) msg.textContent = d.enabled ? '' : '⚠️ منظومة المجوهرات غير مفعّلة بعد — طبّق ملف الترحيل migration-all-final.sql.';
    const list = d.wallets || [];
    t.textContent = '';
    t.append(el('tr', {}, ...['الحساب (الهاتف)', '💎 رصيد المجوهرات', 'آخر تحديث', 'إجراء'].map(x => el('th', { textContent: x }))));
    list.forEach(w => {
      const c = el('td');
      c.append(el('button', { type: 'button', className: 'btn sm', textContent: '➕ شحن', onclick: () => { if ($('jwPhone')) $('jwPhone').value = w.phone; if ($('jwAmount')) $('jwAmount').focus(); } }));
      t.append(el('tr', {},
        el('td', { style: 'direction:ltr', textContent: w.phone }),
        el('td', { style: 'font-weight:800;color:#d4af37', textContent: '💎 ' + (w.jewels || 0) }),
        el('td', { className: 'msg', textContent: w.updated_at ? new Date(w.updated_at * 1000).toLocaleString('ar') : '—' }),
        c));
    });
    if (!list.length) t.append(el('tr', {}, el('td', { colSpan: 4, textContent: 'لا أرصدة بعد.' })));
    const tt = $('jwTop');
    if (tt) {
      tt.textContent = '';
      tt.append(el('tr', {}, ...['الترتيب', 'الحساب', '💎 مجموع الدعم'].map(x => el('th', { textContent: x }))));
      const top = d.top || [];
      top.forEach((r, i) => tt.append(el('tr', {},
        el('td', { textContent: (i === 0 ? '👑 ' : '') + '#' + (i + 1) }),
        el('td', { style: 'direction:ltr', textContent: r.phone }),
        el('td', { style: 'font-weight:800;color:#d4af37', textContent: '💎 ' + (r.jewels || 0) }))));
      if (!top.length) tt.append(el('tr', {}, el('td', { colSpan: 3, textContent: '—' })));
    }
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
async function jwRecharge() {
  const phone = (($('jwPhone') && $('jwPhone').value) || '').trim();
  const amount = Number(($('jwAmount') && $('jwAmount').value) || 0);
  if (!phone) { alert('أدخل رقم هاتف الحساب'); return; }
  if (!amount) { alert('أدخل عدد المجوهرات (موجب للشحن أو سالب للخصم)'); return; }
  try {
    const d = await A('jewels/recharge', jbody('POST', { phone, amount, note: (($('jwNote') && $('jwNote').value) || '').trim() }));
    if ($('jwAmount')) $('jwAmount').value = ''; if ($('jwNote')) $('jwNote').value = '';
    const msg = $('jwMsg'); if (msg) msg.textContent = '✅ رصيد الحساب الآن: 💎 ' + d.jewels;
    loadJewels();
  } catch (e) { alert('❌ ' + e.message); }
}
window.SERVICE_LOADERS['jewels'] = loadJewels;

// ---------- 💵 التسليم النقدي / سحب رصيد Go (بتصوير بطاقة التعريف) ----------
let CO_WIRED = false, CO_PHOTO = null, CO_TARGET = null;
async function loadCashout() {
  const t = $('coTable'); if (!t) return;
  if (!CO_WIRED) {
    CO_WIRED = true;
    const ph = $('coPhone'); if (ph) ph.addEventListener('change', coLookup);
    const lk = $('coLookup'); if (lk) lk.onclick = coLookup;
    const go = $('coGo'); if (go) go.onclick = coSubmit;
    const rl = $('coReload'); if (rl) rl.onclick = () => loadCashout();
    const sb = $('coSearch'); if (sb) sb.addEventListener('keydown', e => { if (e.key === 'Enter') loadCashout(); });
    const fi = $('coIdCard');
    if (fi) fi.onchange = function () {
      const f = this.files && this.files[0]; CO_PHOTO = f || null;
      const nm = $('coIdName'); if (nm) nm.textContent = f ? '📎 ' + f.name.slice(0, 24) : '';
    };
  }
  const q = (($('coSearch') && $('coSearch').value) || '').trim();
  try {
    const d = await A('cashouts' + (q ? '?q=' + encodeURIComponent(q) : ''));
    const cc = $('coRecCount');
    if (cc) cc.textContent = d.enabled === false ? '⚠️ منظومة السحب النقدي غير مفعّلة بعد — طبّق ملف الترحيل migration-all-final.sql.' : `عدد العمليات الموثّقة: ${(d.proofs || []).length}`;
    t.textContent = '';
    t.append(el('tr', {}, ...['التاريخ والساعة', 'صاحب الحساب', 'المبلغ نقداً', 'الرصيد بعده', 'المُسلِّم', 'بطاقة التعريف', 'ملاحظة'].map(x => el('th', { textContent: x }))));
    (d.proofs || []).forEach(p => {
      const who = el('td');
      who.append(el('div', { textContent: p.target_name || '—' }));
      who.append(el('div', { className: 'msg', style: 'direction:ltr;font-size:11px', textContent: p.target_phone || '' }));
      const op = el('td', { textContent: (p.operator_kind === 'partner' ? '🏪 ' : '👑 ') + (p.operator_name || '—') + (p.shop_code ? ' (' + p.shop_code + ')' : '') });
      const idc = el('td');
      if (p.id_photo_fid) idc.append(el('a', { href: '/api/contact/media?fid=' + encodeURIComponent(p.id_photo_fid), target: '_blank', rel: 'noopener', textContent: '📸 عرض البطاقة' }));
      else idc.textContent = '—';
      t.append(el('tr', {},
        el('td', { className: 'msg', textContent: p.created_at ? new Date(p.created_at * 1000).toLocaleString('ar') : '—' }),
        who,
        el('td', { style: 'font-weight:800;color:#d4af37', textContent: money(p.amount_dzd || 0) }),
        el('td', { textContent: money(p.balance_after || 0) }),
        op, idc,
        el('td', { className: 'msg', textContent: p.note || '✅ موثّق' })));
    });
    if (!(d.proofs || []).length) t.append(el('tr', {}, el('td', { colSpan: 7, textContent: 'لا عمليات تسليم نقدي موثّقة بعد.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
async function coLookup() {
  const box = $('coPreview');
  const phone = (($('coPhone') && $('coPhone').value) || '').trim();
  if (!phone) { if (box) box.textContent = '⚠️ أدخل رقم هاتف صاحب الحساب أولاً.'; return; }
  if (box) box.textContent = '⏳ جارٍ جلب بيانات الحساب…';
  try {
    const d = await A('users');
    const u = (d.users || []).find(x => x.phone === phone);
    if (!u) { CO_TARGET = null; if (box) box.textContent = '⚠️ لا يوجد حساب بهذا الرقم «' + phone + '» — تحقّق جيداً قبل تسليم أي مبلغ.'; return; }
    CO_TARGET = u;
    if (box) {
      box.textContent = '';
      box.append(el('div', { style: 'font-weight:800;color:#f5d76e', textContent: '👤 ' + (u.name || 'بدون اسم') + (u.official ? ' 👑 موثّق' : '') }),
        el('div', { style: 'direction:ltr', textContent: '📱 ' + u.phone }),
        el('div', { textContent: '💳 رصيد Go الحالي: ' + money(u.go_balance || 0) }),
        el('div', { className: 'msg', textContent: u.blocked ? '⛔ حساب محظور — تأكّد جيداً قبل التسليم.' : '✅ تأكّد أن هذا هو الحساب الشخصي الفعلي قبل التسليم.' }));
    }
  } catch (e) { if (box) box.textContent = '❌ ' + e.message; }
}
async function coSubmit() {
  const msg = $('coMsg');
  const phone = (($('coPhone') && $('coPhone').value) || '').trim();
  const amount = Math.floor(Number(($('coAmount') && $('coAmount').value) || 0));
  if (!phone) { alert('أدخل رقم هاتف صاحب الحساب'); return; }
  if (!(amount > 0)) { alert('أدخل المبلغ المُسلَّم نقداً بالدج'); return; }
  if (!CO_PHOTO) { alert('📸 صوّر بطاقة التعريف الوطنية كوثيقة إثبات إلزامية'); return; }
  if (!confirm('تأكيد: تسليم ' + amount + ' دج نقداً لصاحب الحساب ' + phone + ' وخصمها فوراً من رصيد Go؟')) return;
  const btn = $('coGo'); if (btn) { btn.disabled = true; btn.textContent = '⏳…'; }
  if (msg) msg.textContent = '';
  try {
    const fd = new FormData();
    fd.append('target_phone', phone);
    fd.append('amount', String(amount));
    fd.append('note', (($('coNote') && $('coNote').value) || '').trim());
    fd.append('id_photo', CO_PHOTO, CO_PHOTO.name || 'id_card.jpg');
    const d = await api('wallet/cashout', { token: TOKEN, body: fd }).catch(e => { if (e.status === 401) logout(); throw e; });
    if (msg) msg.textContent = '✅ تمّ تسليم ' + money(d.amount || amount) + ' — رصيد الحساب الآن: ' + money(d.balance || 0) + ' · وُثّقت البطاقة في السجل.';
    if ($('coAmount')) $('coAmount').value = ''; if ($('coNote')) $('coNote').value = '';
    CO_PHOTO = null; CO_TARGET = null;
    const fi = $('coIdCard'); if (fi) fi.value = ''; if ($('coIdName')) $('coIdName').textContent = '';
    loadCashout();
  } catch (e) { if (msg) msg.textContent = '❌ ' + e.message; }
  finally { if (btn) { btn.disabled = false; btn.textContent = '✅ تأكيد تسليم المبلغ وخصم الرصيد'; } }
}
window.SERVICE_LOADERS['cashout'] = loadCashout;

// ---------- 💬 رسائل الحساب الرسمي Theniet Go (ردّ المدير باسم المنصة) ----------
let OF_PHONE = null, OF_WIRED = false;
async function loadOfficial() {
  const t = $('ofList'); if (!t) return;
  if (!OF_WIRED) {
    OF_WIRED = true;
    const sb = $('ofSend'); if (sb) sb.onclick = ofSend;
    const inp = $('ofInput'); if (inp) inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ofSend(); } });
  }
  try {
    const d = await A('official/conversations');
    const list = d.conversations || [];
    const cc = $('ofCount'); if (cc) cc.textContent = `عدد المحادثات: ${list.length}`;
    t.textContent = '';
    t.append(el('tr', {}, ...['الزبون', 'آخر رسالة', 'غير مقروء', 'إجراءات'].map(x => el('th', { textContent: x }))));
    list.forEach(q => {
      const who = el('td');
      who.append(el('div', { textContent: (q.online ? '🟢 ' : '⚪ ') + (q.name || 'زبون') }));
      who.append(el('div', { className: 'msg', style: 'direction:ltr;font-size:11px', textContent: q.phone || '' }));
      const last = el('td', { className: 'msg', textContent: (q.last_mine ? '👑 ' : '') + (q.last_body || '') });
      const un = el('td', { textContent: q.unread ? '🔴 ' + q.unread : '—' });
      const acts = el('td');
      acts.append(el('button', { type: 'button', className: 'btn sm', textContent: '💬 فتح', onclick: () => openOfficial(q) }), ' ');
      acts.append(el('button', { type: 'button', className: 'btn sm red', textContent: '⛔ حظر', onclick: () => ofBlock(q) }));
      t.append(el('tr', {}, who, last, un, acts));
    });
    if (!list.length) t.append(el('tr', {}, el('td', { colSpan: 4, textContent: 'لا محادثات مع الحساب الرسمي حتى الآن — الحمد لله.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
async function openOfficial(q) {
  OF_PHONE = q.phone;
  const head = $('ofChatHead');
  if (head) { head.textContent = ''; head.append(el('b', { style: 'color:#f5d76e', textContent: '👑 Theniet Go' }), document.createTextNode(` — محادثة مع ${q.name || 'زبون'} `), el('span', { style: 'direction:ltr;color:#9aa8a0', textContent: q.phone || '' })); }
  const inp = $('ofInput'), sb = $('ofSend');
  if (inp) inp.disabled = false;
  if (sb) sb.disabled = false;
  await ofLoadMsgs();
  if (inp) inp.focus();
}
async function ofLoadMsgs() {
  const box = $('ofMsgs'); if (!box || !OF_PHONE) return;
  try {
    const d = await A('official/messages?phone=' + encodeURIComponent(OF_PHONE));
    box.textContent = '';
    (d.messages || []).forEach(m => {
      box.append(el('div', { style: m.mine ? 'align-self:flex-end;background:rgba(212,175,55,.2);border-radius:10px 10px 2px 10px;padding:6px 10px;max-width:80%;white-space:pre-wrap' : 'align-self:flex-start;background:rgba(255,255,255,.07);border-radius:10px 10px 10px 2px;padding:6px 10px;max-width:80%;white-space:pre-wrap', textContent: (m.mine ? '👑 ' : '') + m.body }));
    });
    box.scrollTop = box.scrollHeight;
  } catch (e) { box.textContent = '❌ ' + e.message; }
}
async function ofSend() {
  const inp = $('ofInput'); if (!inp || !OF_PHONE) return;
  const text = (inp.value || '').trim(); if (!text) return;
  const sb = $('ofSend'); if (sb) sb.disabled = true;
  try { await A('official/reply', jbody('POST', { phone: OF_PHONE, text })); inp.value = ''; await ofLoadMsgs(); }
  catch (e) { alert('❌ ' + e.message); }
  finally { if (sb) sb.disabled = false; }
}
async function ofBlock(q) {
  if (!confirm('تأكيد: ⛔ حظر «' + (q.name || q.phone) + '» نهائياً من منصة Theniet Go؟\nسيُمنع من الدخول والمراسلة والمكالمات وطلبات الإضافة في كل الخدمات.')) return;
  try { await A('official/block', jbody('POST', { phone: q.phone })); alert('✅ تمّ حظر الحساب المخالف نهائياً.'); loadOfficial(); }
  catch (e) { alert('❌ ' + e.message); }
}
window.SERVICE_LOADERS['official'] = loadOfficial;

// ---------- 💼 محفظة التجار المغلقة «رصيد C.Go» (CGO-XXXX) ----------
let CGO_KINDS = {};
async function loadCgo() {
  try {
    const d = await A('cgo'); CGO_KINDS = d.kinds || {};
    const sel = $('cgoShop'); sel.textContent = '';
    sel.append(el('option', { value: '', textContent: '— اختر المحل —' }));
    (d.shops || []).forEach(s => sel.append(el('option', { value: String(s.id), textContent: `${s.name} (${s.ref})${s.specialization ? ' — ' + s.specialization : ''}` })));
    const ks = $('cgoKind'); ks.textContent = '';
    ['topup', 'sub', 'vip', 'promo', 'fee', 'adjust'].forEach(k => { if (CGO_KINDS[k]) ks.append(el('option', { value: k, textContent: CGO_KINDS[k] })); });
    const t = $('cgoTable'); t.textContent = '';
    t.append(el('tr', {}, ...['كود المحفظة', 'المحل', 'الرصيد (دج)', 'الباقة', 'انتهاء الاشتراك', 'إجمالي C.Go Bonus'].map(x => el('th', { textContent: x }))));
    (d.wallets || []).forEach(w => t.append(el('tr', {},
      el('td', { style: 'direction:ltr', textContent: w.code }),
      el('td', { textContent: w.shop_name_now || w.name || '—' }),
      el('td', { textContent: money(w.balance_dzd) }),
      el('td', { textContent: w.sub_plan || '—' }),
      el('td', { textContent: w.sub_expires_at ? new Date(w.sub_expires_at * 1000).toLocaleDateString('ar-DZ') : '—' }),
      el('td', { textContent: '+' + money(w.bonus_total_dzd || 0) }))));
    if (!(d.wallets || []).length) t.append(el('tr', {}, el('td', { colSpan: 6, textContent: 'لا محافظ بعد — تُنشأ تلقائياً عند أول عملية على المحل.' })));
    const lg = $('cgoLedger'); lg.textContent = '';
    lg.append(el('tr', {}, ...['التاريخ', 'المحفظة', 'المبلغ', 'النوع', 'السبب', 'المنفّذ'].map(x => el('th', { textContent: x }))));
    (d.ledger || []).forEach(x => lg.append(el('tr', {},
      el('td', { textContent: new Date(x.created_at * 1000).toLocaleString('ar-DZ') }),
      el('td', { style: 'direction:ltr', textContent: x.code }),
      el('td', { textContent: money(x.amount_dzd) }),
      el('td', { textContent: CGO_KINDS[x.kind] || x.kind }),
      el('td', { textContent: x.reason || '—' }),
      el('td', { textContent: x.actor || '—' }))));
    if (!(d.ledger || []).length) lg.append(el('tr', {}, el('td', { colSpan: 6, textContent: 'لا حركات بعد.' })));
    // 💵 الجرد المالي: دراهم جايين / دراهم غايبين + قائمة الديون المستحقة
    const pt = $('cgoPaidTotal'), dt = $('cgoDebtTotal'), nt = $('cgoPayNote'), dtab = $('cgoDebtTable');
    if (pt) pt.textContent = money(d.paid_total || 0) + ' دج';
    if (dt) dt.textContent = money(d.debt_total || 0) + ' دج';
    if (nt) { nt.className = 'msg'; nt.textContent = d.pay_enabled ? '' : '⚠️ منظومة تصنيف الشحن غير مفعّلة بعد — طبّق ملف الترحيل migration-all-final.sql لتفعيل «دراهم جايين / دراهم غايبين».'; }
    if (dtab) {
      dtab.textContent = '';
      dtab.append(el('tr', {}, ...['المحل', 'الهاتف', 'المبلغ (دج)', 'تاريخ الشحن', 'ملاحظة', 'إجراء'].map(x => el('th', { textContent: x }))));
      (d.debts || []).forEach(x => {
        const st = el('button', { type: 'button', className: 'btn sm green', textContent: '✅ تم القبض / تسديد الدين' });
        st.onclick = () => cgoSettle(x.id, st);
        dtab.append(el('tr', {},
          el('td', { textContent: (x.shop_name || '—') + (x.shop_ref ? ' (' + x.shop_ref + ')' : '') }),
          el('td', { style: 'direction:ltr', textContent: x.shop_phone || '—' }),
          el('td', { style: 'font-weight:800;color:#f87171', textContent: money(x.amount_dzd) }),
          el('td', { className: 'msg', textContent: x.created_at ? new Date(x.created_at * 1000).toLocaleString('ar-DZ') : '—' }),
          el('td', { className: 'msg', textContent: x.reason || '—' }),
          el('td', {}, st)));
      });
      if (!(d.debts || []).length) dtab.append(el('tr', {}, el('td', { colSpan: 6, textContent: 'لا ديون مستحقة حالياً 🎉' })));
    }
  } catch (e) { $('cgoTable').textContent = '❌ ' + e.message; }
}
// ✅ تم القبض / تسديد الدين — تحويل المبلغ من «دراهم غايبين» إلى «دراهم جايين» + تسجيل تاريخ التسديد
async function cgoSettle(id, btn) {
  const row = btn && btn.closest ? btn.closest('tr') : null;
  const shop = row ? (row.children[0] && row.children[0].textContent) : '';
  const amt = row ? (row.children[2] && row.children[2].textContent) : '';
  if (!confirm('تأكيد القبض / تسديد دين «' + shop + '» بمبلغ ' + amt + '؟\nسينتقل المبلغ من «دراهم غايبين» إلى «دراهم جايين» ويُسجّل تاريخ التسديد.')) return;
  if (btn) { btn.disabled = true; btn.textContent = '⏳…'; }
  try { await A('cgo/settle', jbody('POST', { id })); await loadCgo(); }
  catch (e) { alert('❌ ' + e.message); if (btn) { btn.disabled = false; btn.textContent = '✅ تم القبض / تسديد الدين'; } }
}
window.SERVICE_LOADERS['cgo'] = loadCgo;
// ===== 🔑 تسوية مستحقات matene: إدخال كود التسوية + التحقق + تأكيد التصفية =====
async function loadSettle() {
  const t = $('stTable'); if (!t) return;
  try {
    const d = await A('settlements');
    const en = d.enabled, st = d.stats || {};
    const uu = $('stUnused'), ud = $('stUnusedDzd'), su = $('stUsed'), sd = $('stUsedDzd');
    if (uu) uu.textContent = en ? String(st.unused || 0) : '—';
    if (ud) ud.textContent = en ? money(st.unused_dzd || 0) : 'غير مفعّل';
    if (su) su.textContent = en ? String(st.used || 0) : '—';
    if (sd) sd.textContent = en ? money(st.used_dzd || 0) : '';
    const m = $('stMsg');
    if (m && !en) { m.className = 'msg err'; m.textContent = '⚠️ منظومة التسوية غير مفعّلة بعد — طبّق ملف الترحيل migration-all-final.sql.'; }
    t.textContent = '';
    t.append(el('tr', {}, ...['كود التسوية', 'الحساب', 'النوع', 'السلعة / الطلبية', 'المبلغ (دج)', 'الحالة', 'التاريخ'].map(x => el('th', { textContent: x }))));
    (d.codes || []).forEach(x => t.append(el('tr', {},
      el('td', { style: 'direction:ltr;font-weight:900;color:#f5d76e', textContent: x.code }),
      el('td', { textContent: x.account_name || '—' }),
      el('td', { textContent: x.account_kind === 'driver' ? '🛵 سائق توصيل' : '🏪 تاجر' }),
      el('td', { textContent: (x.product_name || '—') + (x.order_ref ? ' (' + x.order_ref + ')' : '') }),
      el('td', { style: 'font-weight:800', textContent: money(x.amount_dzd) }),
      el('td', { textContent: x.status === 'used' ? '✅ مُصفّاة' + (x.used_at ? ' — ' + new Date(x.used_at * 1000).toLocaleDateString('ar-DZ') : '') : '⏳ غير مُصفّاة' }),
      el('td', { className: 'msg', textContent: x.created_at ? new Date(x.created_at * 1000).toLocaleString('ar-DZ') : '—' }))));
    if (!(d.codes || []).length) t.append(el('tr', {}, el('td', { colSpan: 7, textContent: 'لا أكواد تسوية بعد.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
window.SERVICE_LOADERS['settle'] = loadSettle;
function renderSettleResult(s, valid) {
  const r = $('stResult'); if (!r) return;
  r.textContent = '';
  const box = el('div', { style: 'margin-top:10px;padding:14px;border-radius:14px;border:1px solid ' + (valid ? 'rgba(16,185,129,.5)' : 'rgba(239,68,68,.5)') + ';background:' + (valid ? 'rgba(16,185,129,.1)' : 'rgba(239,68,68,.1)') });
  box.append(el('div', { style: 'font-size:16px;font-weight:900;color:#f5d76e;direction:ltr;text-align:center', textContent: '🔑 ' + s.code }));
  box.append(el('div', { style: 'margin-top:8px', textContent: '👤 ' + (s.account_name || '—') + ' — ' + (s.account_kind === 'driver' ? '🛵 سائق توصيل' : '🏪 تاجر') }));
  box.append(el('div', { textContent: '📦 ' + (s.product_name || '—') + (s.order_ref ? ' — طلبية ' + s.order_ref : '') }));
  box.append(el('div', { style: 'font-weight:900;color:#34d399;margin-top:6px', textContent: '💰 المبلغ: ' + money(s.amount_dzd) + ' دج' }));
  if (s.status === 'used') box.append(el('div', { className: 'msg', style: 'color:#f87171', textContent: '⚠️ مُستعمل ومُصفّى سابقاً — لا يمكن استعماله مرتين.' }));
  else {
    const b = el('button', { type: 'button', className: 'btn green', style: 'margin-top:10px', textContent: '✅ تأكيد التسليم وتصفية المبلغ' });
    b.onclick = () => settleNow(s, b);
    box.append(b);
  }
  r.append(box);
}
async function settleNow(s, btn) {
  if (!confirm('تأكيد تسليم مستحقات «' + (s.account_name || '') + '» بمبلغ ' + money(s.amount_dzd) + ' دج؟\nسيُخصم المبلغ من ديونه ويصبح الكود مُستعملاً ولا يُستعمل مرتين أبداً.')) return;
  if (btn) { btn.disabled = true; btn.textContent = '⏳ جارٍ التصفية…'; }
  try {
    const d = await A('settlement/settle', jbody('POST', { code: s.code }));
    alert(d.already ? ('⚠️ ' + d.message) : ('✅ تمّت تصفية ' + money(d.amount_dzd) + ' دج لصالح ' + (d.account_name || '') + ' — وأُشعر باستلام مستحقاته.'));
    $('stResult').textContent = ''; $('stCode').value = '';
    const m = $('stMsg'); m.className = 'msg'; m.textContent = d.message || '✅ تمّت التصفية.';
    loadSettle();
  } catch (e) { alert('❌ ' + e.message); if (btn) { btn.disabled = false; btn.textContent = '✅ تأكيد التسليم وتصفية المبلغ'; } }
}
if ($('stVerify')) $('stVerify').onclick = async () => {
  const code = ($('stCode').value || '').trim();
  const m = $('stMsg'), r = $('stResult'); r.textContent = '';
  if (!code) { m.className = 'msg err'; m.textContent = 'اكتب كود التسوية أولاً (مثال: #MTN-1A2B).'; return; }
  m.className = 'msg'; m.textContent = '⏳ جارٍ التحقق من الكود…';
  try {
    const d = await A('settlement/verify', jbody('POST', { code }));
    m.className = 'msg'; m.textContent = d.message || '';
    if (d.found && d.settlement) renderSettleResult(d.settlement, !!d.valid);
  } catch (e) { m.className = 'msg err'; m.textContent = '❌ ' + e.message; }
};
$('cgoSave').onclick = async () => {
  const em = $('cgoErr'); em.textContent = '';
  const shop_id = Number($('cgoShop').value);
  if (!shop_id) { em.textContent = 'اختر المحل أولاً'; return; }
  const kind = $('cgoKind').value;
  const amount = Number($('cgoAmount').value);
  const payEl = document.querySelector('input[name="cgoPay"]:checked');
  const payment_status = payEl ? payEl.value : '';
  // 💵 التصنيف إلزامي عند شحن رصيد موجب (topup/adjust) للمحل أو الشريك
  if ((kind === 'topup' || kind === 'adjust') && amount > 0 && payment_status !== 'paid' && payment_status !== 'debt') {
    em.textContent = 'حدّد نوع الدفع قبل التأكيد: 💵 مدفوع نقداً أو ⏳ دين (كريدي)'; return;
  }
  const body = { shop_id, kind, amount_dzd: amount, reason: $('cgoReason').value, payment_status };
  if (kind === 'sub') { body.months = Number($('cgoMonths').value) || 12; if ($('cgoPlan').value.trim()) body.plan = $('cgoPlan').value.trim(); }
  try { const r = await A('cgo/adjust', { method: 'POST', json: body }); em.className = 'msg'; em.textContent = `✔ تم التنفيذ — الرصيد التجاري الجديد: ${money(r.balance_dzd)}` + (r.payment_status === 'debt' ? ' · ⏳ دين (دراهم غايبين)' : (r.payment_status === 'paid' ? ' · 💵 مدفوع نقداً' : '')); $('cgoAmount').value = ''; $('cgoReason').value = ''; loadCgo(); }
  catch (e) { em.className = 'msg err'; em.textContent = '❌ ' + e.message; }
};

// 📊 شريط الإحصائيات الحيّة أعلى لوحة الإدارة (زوار المنصة + تثبيتات الهواتف)
//  يقرأ الأرقام الحقيقية من GET /api/analytics/stats (مع رجوع احتياطي إلى /api/admin/analytics) — تحديث كل 8 ثوانٍ
async function loadAnalytics() {
  try {
    let d = null;
    try { d = await api('analytics/stats'); } catch (e) { d = null; }
    if (!d) d = await A('analytics');
    const tv = $('an-todayviews'), tt = $('an-totalviews'), ti = $('an-totalinstalls'), it = $('an-todayinstalls');
    if (tv) tv.textContent = String(d.today_views || 0);
    if (tt) tt.textContent = 'إجمالي الزوار الكلي: ' + String(d.total_views || 0);
    if (ti) ti.textContent = String(d.total_installs || 0);
    if (it) it.textContent = 'تثبيتات اليوم: ' + String(d.today_installs || 0);
  } catch (e) { /* تجاهل الخطأ المؤقت */ }
}
// 🔄 زرّ تحديث الإحصائيات يدوياً (GET /api/analytics/stats)
{ const anBtn = $('anRefresh'), anMsg = $('anMsg'); if (anBtn) anBtn.onclick = async () => { if (anMsg) { anMsg.className = 'msg'; anMsg.textContent = '⏳ جارٍ تحديث الإحصائيات…'; } await loadAnalytics(); await loadViews(); if (anMsg) { anMsg.className = 'msg'; anMsg.textContent = '✅ تم تحديث الإحصائيات الحيّة'; } }; }

// 👁️ بطاقة عدّاد الزوار الحيّ (أعلى لوحة الإدارة)
async function loadViews() {
  const box = $('viewsBox');
  try {
    const d = await A('views');
    box.textContent = '';
    box.append(el('h3', { textContent: '👁️ عدد زوار الموقع (Page Views)' }));
    box.append(el('div', { className: 'vz-grid' },
      el('div', { className: 'vz-card' },
        el('div', { className: 'vz-i', textContent: '📅' }),
        el('div', { className: 'vz-l', textContent: 'زوار اليوم' }),
        el('div', { className: 'vz-a', textContent: String(d.today || 0) })),
      el('div', { className: 'vz-card' },
        el('div', { className: 'vz-i', textContent: '🌍' }),
        el('div', { className: 'vz-l', textContent: 'إجمالي الزيارات' }),
        el('div', { className: 'vz-a', textContent: String(d.total || 0) }))));
    const days = d.days || [];
    if (days.length) box.append(el('div', { className: 'msg', style: 'margin-top:6px', textContent: '📈 آخر 7 أيام: ' + days.map(x => `${x.day} (${x.views})`).join(' · ') }));
    else box.append(el('div', { className: 'msg', textContent: 'لم تُسجَّل زيارات بعد — تُحسب تلقائياً مع كل دخول للموقع.' }));
    // 📲 عدّاد تثبيت المنصة على هواتف الزوار
    box.append(el('h3', { style: 'margin-top:14px', textContent: '📲 عدد الزوار الذين ثبّتوا المنصة على هواتفهم' }));
    box.append(el('div', { className: 'vz-grid' },
      el('div', { className: 'vz-card' },
        el('div', { className: 'vz-i', textContent: '📲' }),
        el('div', { className: 'vz-l', textContent: 'تثبيتات اليوم' }),
        el('div', { className: 'vz-a', textContent: String(d.installs_today || 0) })),
      el('div', { className: 'vz-card' },
        el('div', { className: 'vz-i', textContent: '📱' }),
        el('div', { className: 'vz-l', textContent: 'إجمالي التثبيتات' }),
        el('div', { className: 'vz-a', textContent: String(d.installs_total || 0) }))));
    if (!d.installs_total) box.append(el('div', { className: 'msg', style: 'margin-top:6px', textContent: 'لم يُسجَّل أي تثبيت بعد — يُحسب تلقائياً عند تثبيت الزائر للمنصة على هاتفه 📲' }));
  } catch (e) { box.textContent = '❌ ' + e.message; }
}

// 📰 تبويب الأخبار وإعلانات الوفيات (النشر بالكود الخاص + الإشراف)
const NEWS_KIND_AR = { obituary: '🕊️ إعلان وفاة', news: '📢 خبر ومستجدات' };
async function nwPub(body) { try { await A('news/publisher', jbody('POST', body)); loadNews(); } catch (e) { alert('❌ ' + e.message); } }
async function nwMod(body) { try { await A('news/moderate', jbody('POST', body)); loadNews(); } catch (e) { alert('❌ ' + e.message); } }
async function nwCmt(id) { try { await A('news/comment', jbody('POST', { id, action: 'delete' })); loadNews(); } catch (e) { alert('❌ ' + e.message); } }
// ✍️ نشر خبر محلي مباشرةً من لوحة الإدارة (المدير العام والمراقبون — بلا كود ناشر)
async function nwCreate() {
  const t = ($('nwn-title') && $('nwn-title').value || '').trim();
  const b = ($('nwn-body') && $('nwn-body').value || '').trim();
  const f = $('nwn-img') && $('nwn-img').files && $('nwn-img').files[0];
  const m = $('nwn-msg'); if (m) { m.className = 'msg'; m.textContent = ''; }
  if (!b && !f) { if (m) { m.className = 'msg err'; m.textContent = '❌ اكتب نصّ الخبر أو أرفق صورة'; } return; }
  if (m) m.textContent = '⏳ جارٍ النشر…';
  try {
    const fd = new FormData();
    fd.append('title', t); fd.append('body', b);
    if (f) fd.append('image', f, f.name || 'news.jpg');
    const r = await A('news/create', { body: fd });
    if (m) { m.className = 'msg ok'; m.textContent = '✅ تم نشر الخبر (' + (r.ref || '') + ')'; }
    if ($('nwn-title')) $('nwn-title').value = ''; if ($('nwn-body')) $('nwn-body').value = '';
    if ($('nwn-img')) $('nwn-img').value = '';
    loadNews();
  } catch (e) { if (m) { m.className = 'msg err'; m.textContent = '❌ ' + e.message; } }
}
// 📥 مراجعة اقتراح زائر: نشر (يُحوَّل لخبر رسمي) · رفض · حذف
async function nwSg(id, action) { try { await A('news/suggestion', jbody('POST', { id, action })); loadNews(); } catch (e) { alert('❌ ' + e.message); } }
async function loadNews() {
  let d;
  try { d = await A('news'); } catch (e) { $('nw-table').textContent = '❌ ' + e.message; $('nwp-table').textContent = ''; $('nwc-table').textContent = ''; return; }

  // 🔑 الناشرون المعتمدون
  const pt = $('nwp-table'); pt.textContent = '';
  pt.append(el('tr', {}, ...['الكود', 'الاسم', 'الهاتف', 'الحالة', 'إجراء'].map(x => el('th', { textContent: x }))));
  (d.publishers || []).forEach(p => pt.append(el('tr', {},
    el('td', { style: 'direction:ltr;font-weight:800', textContent: p.code }),
    el('td', { textContent: p.name }),
    el('td', {}, p.phone ? el('a', { href: 'tel:' + p.phone, textContent: p.phone, style: 'direction:ltr' }) : '—'),
    el('td', { textContent: p.active ? '🟢 معتمد' : '❄️ موقوف' }),
    el('td', {},
      el('button', { type: 'button', className: 'btn sm blue', textContent: '📋 نسخ الكود', onclick: () => { try { navigator.clipboard.writeText(p.code); } catch { } alert('📋 كود الناشر: ' + p.code); } }), ' ',
      el('button', { type: 'button', className: 'btn sm ' + (p.active ? 'grey' : 'green'), textContent: p.active ? '❄️ إيقاف' : '✅ تفعيل', onclick: () => nwPub({ id: p.id, action: 'toggle' }) }), ' ',
      el('button', { type: 'button', className: 'btn sm red', textContent: '🗑', title: 'حذف الناشر', onclick: () => { if (confirm('حذف الناشر ' + p.name + '؟')) nwPub({ id: p.id, action: 'delete' }); } })))));
  if (!(d.publishers || []).length) pt.append(el('tr', {}, el('td', { colSpan: 5, textContent: 'لا ناشرين بعد — أنشئ ناشراً معتمداً أعلاه.' })));

  // 📰 المنشورات
  const t = $('nw-table'); t.textContent = '';
  t.append(el('tr', {}, ...['المرجع', 'النوع', 'التفاصيل', 'الناشر', '👁️', '❤️', '💬', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.posts || []).forEach(p => {
    const info = el('td');
    if (p.kind === 'obituary') {
      info.append(el('b', { textContent: (p.deceased_name || '—') + ' رحمه الله' }));
      info.append(el('div', { className: 'msg', textContent: `⏱ ${p.burial_time || '—'}${p.burial_time_extra ? ' — ' + p.burial_time_extra : ''}` }));
      if (p.neighborhood) info.append(el('div', { className: 'msg', textContent: '🏠 ' + p.neighborhood }));
    } else {
      if (p.title) info.append(el('b', { textContent: p.title }));
      if (p.body) info.append(el('div', { className: 'msg', textContent: p.body.slice(0, 120) }));
    }
    t.append(el('tr', {},
      el('td', { style: 'direction:ltr', textContent: p.ref || '—' }),
      el('td', { textContent: NEWS_KIND_AR[p.kind] || p.kind }),
      info,
      el('td', { textContent: p.publisher_name || '—' }),
      el('td', { textContent: p.views || 0 }),
      el('td', { textContent: p.likes_count || 0 }),
      el('td', { textContent: p.comments_count || 0 }),
      el('td', { textContent: p.status === 'published' ? '🟢 منشور' : '🙈 مخفي' }),
      el('td', {},
        el('a', { className: 'btn sm grey', target: '_blank', rel: 'noopener', href: '/news#p' + p.id, textContent: '👁️ عرض' }), ' ',
        el('button', { type: 'button', className: 'btn sm blue', textContent: p.status === 'published' ? '🙈 إخفاء' : '✅ نشر', onclick: () => nwMod({ id: p.id, action: p.status === 'published' ? 'hide' : 'publish' }) }), ' ',
        el('button', { type: 'button', className: 'btn sm red', textContent: '🗑', title: 'حذف نهائي', onclick: () => { if (confirm('حذف هذا المنشور نهائياً مع تعليقاته وإعجاباته؟')) nwMod({ id: p.id, action: 'delete' }); } }))));
  });
  if (!(d.posts || []).length) t.append(el('tr', {}, el('td', { colSpan: 9, textContent: 'لا منشورات بعد.' })));

  // 💬 التعليقات
  const ct = $('nwc-table'); ct.textContent = '';
  ct.append(el('tr', {}, ...['الوقت', 'المنشور', 'الاسم', 'التعليق', 'إجراء'].map(x => el('th', { textContent: x }))));
  (d.comments || []).forEach(c => ct.append(el('tr', {},
    el('td', { textContent: hhmm(c.created_at) }),
    el('td', { style: 'direction:ltr', textContent: c.post_ref || ('#' + c.post_id) }),
    el('td', { textContent: c.name || '—' }),
    el('td', { textContent: c.text }),
    el('td', {}, el('button', { type: 'button', className: 'btn sm red', textContent: '🗑 حذف', onclick: () => { if (confirm('حذف هذا التعليق وإخفاؤه عن الزوّار؟')) nwCmt(c.id); } })))));
  if (!(d.comments || []).length) ct.append(el('tr', {}, el('td', { colSpan: 5, textContent: 'لا تعليقات بعد.' })));

  // 📥 اقتراحات الأخبار من الزوّار (بانتظار مراجعة المدير العام/المراقبين)
  const st = $('nwsg-table');
  if (st) {
    st.textContent = '';
    st.append(el('tr', {}, ...['الوقت', 'المُقترِح', 'الهاتف', 'العنوان', 'التفاصيل', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
    let sd = { suggestions: [] };
    try { sd = await A('news/suggestions'); } catch { sd = { suggestions: [] }; }
    (sd.suggestions || []).forEach(s => {
      const stt = s.status === 'published' ? '🟢 منشور' : s.status === 'rejected' ? '🚫 مرفوض' : '⏳ بانتظار المراجعة';
      const acts = el('td');
      if (s.image_file_id) acts.append(el('a', { className: 'btn sm grey', target: '_blank', rel: 'noopener', href: '/api/news-photo?fid=' + encodeURIComponent(s.image_file_id), textContent: '🖼️ صورة' }), ' ');
      if (s.status !== 'published') acts.append(el('button', { type: 'button', className: 'btn sm green', textContent: '✅ نشر', onclick: () => nwSg(s.id, 'publish') }), ' ');
      if (s.status === 'pending') acts.append(el('button', { type: 'button', className: 'btn sm grey', textContent: '🚫 رفض', onclick: () => nwSg(s.id, 'reject') }), ' ');
      acts.append(el('button', { type: 'button', className: 'btn sm red', textContent: '🗑', title: 'حذف نهائي', onclick: () => { if (confirm('حذف هذا الاقتراح نهائياً؟')) nwSg(s.id, 'delete'); } }));
      st.append(el('tr', {},
        el('td', { textContent: hhmm(s.created_at) }),
        el('td', { textContent: s.name || '—' }),
        el('td', {}, s.phone ? el('a', { href: 'tel:' + s.phone, textContent: s.phone, style: 'direction:ltr' }) : '—'),
        el('td', { textContent: s.title || '—' }),
        el('td', { textContent: (s.body || '').slice(0, 140) }),
        el('td', { textContent: stt }),
        acts));
    });
    if (!(sd.suggestions || []).length) st.append(el('tr', {}, el('td', { colSpan: 7, textContent: 'لا اقتراحات من الزوّار بعد.' })));
  }
}
window.SERVICE_LOADERS['news'] = loadNews;

// ---------- 🩸 نداءات التبرع بالدم (إغلاق بعد اكتمال التبرع · إعادة فتح · حذف نهائي) ----------
const blPatch = (id, status) => A('blood/' + id, jbody('PATCH', { status })).then(loadBlood).catch(e => alert('❌ ' + e.message));
const blDel = id => A('blood/' + id, { method: 'DELETE' }).then(loadBlood).catch(e => alert('❌ ' + e.message));
async function loadBlood() {
  const t = $('bloodTable'); t.textContent = '';
  let d; try { d = await A('blood'); } catch (e) { t.textContent = '❌ ' + e.message; return; }
  t.append(el('tr', {}, ...['المرجع', 'الفصيلة المطلوبة', 'هاتف التواصل', 'المكان', 'وقت النشر', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
  (d.calls || []).forEach(c => {
    const open = c.status === 'open';
    t.append(el('tr', {},
      el('td', { style: 'direction:ltr', textContent: c.ref || '—' }),
      el('td', {}, el('b', { style: 'color:#e11d48;font-size:16px;direction:ltr', textContent: c.blood_type })),
      el('td', {}, el('a', { href: 'tel:' + c.phone, style: 'direction:ltr', textContent: c.phone })),
      el('td', { textContent: c.place || 'ثنية الحد' }),
      el('td', { textContent: hhmm(c.created_at) }),
      el('td', { textContent: open ? '🚨 نداء نشط' : '✅ مُغلق' }),
      el('td', {},
        el('button', { type: 'button', className: 'btn sm ' + (open ? 'red' : 'green'), textContent: open ? '🚫 إغلاق' : '↩ إعادة فتح', title: open ? 'إغلاق النداء بعد اكتمال التبرع' : 'إعادة إظهار النداء للزوّار', onclick: () => blPatch(c.id, open ? 'closed' : 'open') }), ' ',
        el('button', { type: 'button', className: 'btn sm red', textContent: '🗑 حذف', title: 'حذف نهائي', onclick: () => { if (confirm('حذف هذا النداء نهائياً ببياناته؟')) blDel(c.id); } }))));
  });
  if (!(d.calls || []).length) t.append(el('tr', {}, el('td', { colSpan: 7, textContent: 'لا نداءات تبرع بالدم بعد.' })));
}
window.SERVICE_LOADERS['blood'] = loadBlood;

// ---------- 💼 التوظيف وعروض العمل وطلبات الشغل (إشراف المدير العام) ----------
const jobModerate = (id, status) => A('jobs/moderate', jbody('POST', { id, status })).then(loadJobs).catch(e => alert('❌ ' + e.message));
async function loadJobs() {
  const ot = $('jobsOffersTable'), at = $('jobsAppsTable'), st = $('jobsSeekersTable');
  if (ot) ot.textContent = ''; if (at) at.textContent = ''; if (st) st.textContent = '';
  let d; try { d = await A('jobs'); } catch (e) { if (ot) ot.textContent = '❌ ' + e.message; return; }
  // 📢 عروض التوظيف
  if (ot) {
    ot.append(el('tr', {}, ...['المرجع', 'النطاق', 'الجهة', 'المنصب', 'الجهة المُعلِنة', 'التواصل', 'الحالة', 'إجراءات'].map(x => el('th', { textContent: x }))));
    (d.offers || []).forEach(o => {
      const pub = o.status === 'published';
      ot.append(el('tr', {},
        el('td', { style: 'direction:ltr', textContent: o.ref || '—' }),
        el('td', { textContent: (d.scopes || {})[o.scope] || o.scope || '—' }),
        el('td', { textContent: (d.issuers || {})[o.issuer] || o.issuer || '—' }),
        el('td', { textContent: o.title || '—' }),
        el('td', { textContent: o.org_name || '—' }),
        el('td', { style: 'direction:ltr', textContent: o.contact || '—' }),
        el('td', { textContent: pub ? '✅ منشور' : (o.status === 'hidden' ? '🚫 مخفي' : (o.status || '—')) }),
        el('td', {},
          el('button', { type: 'button', className: 'btn sm ' + (pub ? 'red' : 'green'), textContent: pub ? '🚫 إخفاء' : '↩ نشر', onclick: () => jobModerate(o.id, pub ? 'hidden' : 'published') }),
          ' ',
          el('button', { type: 'button', className: 'btn sm red', textContent: '🗑 رفض', onclick: () => { if (confirm('رفض هذا العرض وإخفاؤه؟')) jobModerate(o.id, 'rejected'); } }))));
    });
    if (!(d.offers || []).length) ot.append(el('tr', {}, el('td', { colSpan: 8, textContent: 'لا عروض توظيف بعد.' })));
  }
  // 📝 طلبات الترشّح على العروض
  if (at) {
    at.append(el('tr', {}, ...['رقم العرض', 'الاسم واللقب', 'الهاتف', 'المستوى الدراسي', 'الخبرة', 'ملاحظة', 'الوقت'].map(x => el('th', { textContent: x }))));
    (d.applications || []).forEach(a => {
      at.append(el('tr', {},
        el('td', { style: 'direction:ltr', textContent: String(a.job_id || '—') }),
        el('td', { textContent: a.full_name || '—' }),
        el('td', {}, el('a', { href: 'tel:' + a.phone, style: 'direction:ltr', textContent: a.phone || '—' })),
        el('td', { textContent: a.education || '—' }),
        el('td', { textContent: a.experience || '—' }),
        el('td', { textContent: a.note || '—' }),
        el('td', { textContent: hhmm(a.created_at) })));
    });
    if (!(d.applications || []).length) at.append(el('tr', {}, el('td', { colSpan: 7, textContent: 'لا ترشّحات بعد.' })));
  }
  // 🙋 طلبات العمل «مطلوب عمل»
  if (st) {
    st.append(el('tr', {}, ...['الاسم واللقب', 'الهاتف', 'المستوى الدراسي', 'الحرفة / الخبرة', 'ملاحظة', 'الوقت', 'تواصل'].map(x => el('th', { textContent: x }))));
    (d.seekers || []).forEach(s => {
      const nm = s.full_name || s.name || '';
      const wa = s.phone ? ('https://wa.me/213' + String(s.phone).replace(/^0/, '') + '?text=' + encodeURIComponent('مرحباً ' + nm + ' 👋 من منصة Theniet Go — بخصوص طلبك للعمل.')) : '';
      st.append(el('tr', {},
        el('td', { textContent: nm || '—' }),
        el('td', {}, el('a', { href: 'tel:' + s.phone, style: 'direction:ltr', textContent: s.phone || '—' })),
        el('td', { textContent: s.education || '—' }),
        el('td', { textContent: s.skill || '—' }),
        el('td', { textContent: s.note || '—' }),
        el('td', { textContent: hhmm(s.created_at) }),
        el('td', {}, wa ? el('a', { className: 'btn sm green', href: wa, target: '_blank', rel: 'noopener', textContent: '💬 واتساب' }) : el('span', { textContent: '—' }))));
    });
    if (!(d.seekers || []).length) st.append(el('tr', {}, el('td', { colSpan: 7, textContent: 'لا طلبات عمل بعد.' })));
  }
}
window.SERVICE_LOADERS['jobs'] = loadJobs;

$('nwp-add').onclick = async () => {
  const em = $('nwp-err'); em.textContent = '';
  try {
    const r = await A('news/publisher', jbody('POST', { name: $('nwp-name').value.trim(), phone: $('nwp-phone').value.trim() }));
    $('nwp-name').value = ''; $('nwp-phone').value = '';
    alert('✅ تمّ إنشاء الناشر المعتمد.\nاسمه: ' + r.name + '\nكود الدخول: ' + r.code + '\n\nسلّمه له ليستخدمه في صفحة 📰 أخبار ثنية الحد.');
    loadNews();
  } catch (e) { em.textContent = '❌ ' + e.message; }
};
// ✍️ ربط زر النشر المباشر للخبر المحلي (المدير العام والمراقبون)
if ($('nwn-pub')) $('nwn-pub').onclick = nwCreate;

if (TOKEN) start();

// ---------- 🛡️ مراقبو Theniet Go + 🕐 النيابة المؤقتة (Auto-Revert on Login) ----------
let MOD_WIRED = false;
async function loadModerators() {
  const t = $('modTable'); if (!t) return;
  if (!MOD_WIRED) {
    MOD_WIRED = true;
    const add = $('modAdd'), rl = $('modReload'), gr = $('delGrant'), rv = $('delRevert');
    if (add) add.onclick = () => modSet(1);
    if (rl) rl.onclick = () => loadModerators();
    if (gr) gr.onclick = delGrant;
    if (rv) rv.onclick = delRevert;
    const mp = $('modPhone'); if (mp) mp.addEventListener('keydown', e => { if (e.key === 'Enter') modSet(1); });
  }
  const nowS = Math.floor(Date.now() / 1000);
  try {
    const d = await A('moderators');
    const msg = $('modMsg'); if (msg) msg.textContent = d.enabled ? '' : '⚠️ حقل المراقبين غير مفعّل بعد — طبّق ملف الترحيل migration-all-final.sql.';
    const mods = d.moderators || [];
    t.textContent = '';
    t.append(el('tr', {}, ...['الحساب (الهاتف)', 'الاسم', 'عيّنه', 'التاريخ', 'إجراء'].map(x => el('th', { textContent: x }))));
    mods.forEach(m => t.append(el('tr', {},
      el('td', { style: 'direction:ltr', textContent: m.phone }),
      el('td', { textContent: m.name || m.display_name || '—' }),
      el('td', { className: 'msg', textContent: m.moderated_by || '—' }),
      el('td', { className: 'msg', textContent: m.moderated_at ? new Date(m.moderated_at * 1000).toLocaleString('ar') : '—' }),
      el('td', {}, el('button', { type: 'button', className: 'btn sm red', textContent: '🗑 إلغاء', onclick: () => modSetBy(m.phone, 0) })))));
    if (!mods.length) t.append(el('tr', {}, el('td', { colSpan: 5, textContent: 'لا مراقبين بعد — عيّن أول مراقب من الأعلى.' })));
    const dt = $('delTable');
    if (dt) {
      dt.textContent = '';
      dt.append(el('tr', {}, ...['المراقب النائب', 'مُنحت في', 'تنتهي', 'الحالة', 'ملاحظة'].map(x => el('th', { textContent: x }))));
      const dels = d.delegates || [];
      dels.slice(0, 30).forEach(x => {
        const ended = !Number(x.active) || (Number(x.expires_at) && Number(x.expires_at) <= nowS);
        dt.append(el('tr', {},
          el('td', { style: 'direction:ltr', textContent: (x.moderator_name || '') + ' ' + (x.moderator_phone || '') }),
          el('td', { className: 'msg', textContent: x.granted_at ? new Date(x.granted_at * 1000).toLocaleString('ar') : '—' }),
          el('td', { className: 'msg', textContent: Number(x.expires_at) ? new Date(Number(x.expires_at) * 1000).toLocaleString('ar') : '♾️ مفتوحة' }),
          el('td', { textContent: ended ? '⏹ منتهية' : '🟢 نشطة حالياً' }),
          el('td', { className: 'msg', textContent: x.note || '—' })));
      });
      if (!dels.length) dt.append(el('tr', {}, el('td', { colSpan: 5, textContent: 'لا نيابات بعد.' })));
    }
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
async function modSet(on) {
  const phone = (($('modPhone') && $('modPhone').value) || '').trim();
  if (!phone) { alert('أدخل رقم هاتف الحساب'); return; }
  modSetBy(phone, on);
}
async function modSetBy(phone, on) {
  try {
    await A('moderator', jbody('POST', { phone, moderator: on }));
    const msg = $('modMsg'); if (msg) msg.textContent = on ? '✅ تمّ تعيين المراقب 🛡️' : '✅ تمّ إلغاء صفة المراقب';
    if (on && $('modPhone')) $('modPhone').value = '';
    loadModerators();
  } catch (e) { alert('❌ ' + e.message); }
}
async function delGrant() {
  const phone = (($('delPhone') && $('delPhone').value) || '').trim();
  if (!phone) { alert('أدخل رقم هاتف المراقب النائب'); return; }
  const hours = Number(($('delHours') && $('delHours').value) || 0);
  const note = (($('delNote') && $('delNote').value) || '').trim();
  try {
    await A('delegate', jbody('POST', { action: 'grant', phone, hours, note }));
    const msg = $('delMsg'); if (msg) msg.textContent = '✅ تمّ منح النيابة المؤقتة — تُنهى تلقائياً عند تسجيل دخولك مجدداً.';
    if ($('delPhone')) $('delPhone').value = ''; if ($('delNote')) $('delNote').value = '';
    loadModerators();
  } catch (e) { alert('❌ ' + e.message); }
}
async function delRevert() {
  if (!confirm('إنهاء كل النيابات الجارية واستعادة كامل صلاحيات الإدارة الآن؟')) return;
  try {
    const d = await A('delegate', jbody('POST', { action: 'revert' }));
    const msg = $('delMsg'); if (msg) msg.textContent = '✅ تمّ إنهاء ' + (d.reverted || 0) + ' نيابة واستعادة الصلاحيات.';
    loadModerators();
  } catch (e) { alert('❌ ' + e.message); }
}
window.SERVICE_LOADERS['moderators'] = loadModerators;

// ---------- 🤝 المبادرات الخيرية قيد المراجعة + 🛡️ بلاغات المنشورات ----------
let CH_WIRED = false;
const chDocUrl = fid => API_ROOT + 'contact/media?fid=' + encodeURIComponent(fid);
async function loadCharity() {
  const box = $('chList'); if (!box) return;
  if (!CH_WIRED) {
    CH_WIRED = true;
    if ($('chReload')) $('chReload').onclick = () => loadCharity();
    if ($('prReload')) $('prReload').onclick = () => loadPostReports();
  }
  try {
    const d = await A('charity/queue');
    const cc = $('chCount'); if (cc) cc.textContent = d.enabled ? ('⏳ قيد المراجعة: ' + (d.posts || []).length) : '⚠️ منظومة المبادرات غير مفعّلة — طبّق ملف الترحيل.';
    box.textContent = '';
    (d.posts || []).forEach(p => {
      const card = el('div', { className: 'card' });
      card.style.cssText = 'border:1px solid #d4af37;border-radius:12px;margin:8px 0;padding:10px';
      card.append(el('div', { style: 'font-weight:800', textContent: '#' + p.id + ' · ' + (p.author_name || 'مستخدم') + ' · ' + (p.phone_masked || '') }));
      if (p.body) card.append(el('div', { className: 'msg', textContent: p.body }));
      if (p.charity_total_dzd) card.append(el('div', { textContent: '💰 المبلغ الإجمالي المطلوب: ' + p.charity_total_dzd + ' دج' }));
      const docs = Array.isArray(p.charity_docs) ? p.charity_docs : [];
      if (docs.length) {
        const g = el('div'); g.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin:6px 0';
        docs.forEach(fid => g.append(el('a', { href: chDocUrl(fid), target: '_blank', rel: 'noopener', title: 'افتح الوثيقة بالحجم الكامل' }, el('img', { src: chDocUrl(fid), style: 'width:84px;height:84px;object-fit:cover;border-radius:8px;border:1px solid #d4af37;display:block' }))));
        card.append(g);
      } else card.append(el('div', { className: 'msg', textContent: '⚠️ لا وثائق مرفقة — تحقّق من السبب قبل الاعتماد.' }));
      card.append(el('div', {},
        el('button', { type: 'button', className: 'btn sm green', textContent: '✅ اعتماد ونشر للجميع', onclick: () => chReview(p.id, 'approve') }), ' ',
        el('button', { type: 'button', className: 'btn sm red', textContent: '🚫 رفض', onclick: () => chReview(p.id, 'reject') })));
      box.append(card);
    });
    if (!(d.posts || []).length) box.append(el('div', { className: 'msg', textContent: 'لا مبادرات قيد المراجعة حالياً.' }));
    loadPostReports();
  } catch (e) { box.textContent = '❌ ' + e.message; }
}
async function chReview(id, action) {
  let reason = '';
  if (action === 'reject') { reason = prompt('اكتب سبب الرفض ليصل لصاحب المبادرة:') || ''; if (!reason.trim()) return; }
  else if (!confirm('اعتماد المبادرة ونشرها لكل مستخدمي التطبيق مع إشعار الجميع؟')) return;
  try { await A('charity/review', jbody('POST', { post_id: id, action, reason })); loadCharity(); }
  catch (e) { alert('❌ ' + e.message); }
}
window.SERVICE_LOADERS['charity'] = loadCharity;

const POST_REPORT_ST = { open: '🆕 بلاغ جديد', handled: '✅ تمّت التسوية', dismissed: '🗑 مرفوض' };
async function loadPostReports() {
  const t = $('prTable'); if (!t) return;
  try {
    const d = await A('post-reports');
    const cc = $('prCount'); if (cc) cc.textContent = d.enabled ? ('إجمالي البلاغات: ' + (d.reports || []).length) : '⚠️ نظام بلاغات المنشورات غير مفعّل.';
    t.textContent = '';
    t.append(el('tr', {}, ...['#', 'المنشور', 'المُبلِّغ', 'سبب التبليغ', 'الحالة', 'إجراء'].map(x => el('th', { textContent: x }))));
    (d.reports || []).forEach(r => {
      const reason = el('td');
      reason.append(el('div', { className: 'msg', textContent: r.reason || '—' }));
      if (r.details) reason.append(el('div', { className: 'msg', textContent: r.details }));
      const act = el('td');
      if (r.status === 'open') {
        act.append(el('button', { type: 'button', className: 'btn sm green', textContent: '✅ تسوية', onclick: () => prHandle(r.id, 'handled') }), ' ',
          el('button', { type: 'button', className: 'btn sm grey', textContent: '🗑 رفض', onclick: () => prHandle(r.id, 'dismissed') }));
      } else act.append(el('span', { className: 'msg', textContent: '—' }));
      t.append(el('tr', {},
        el('td', { textContent: '#' + r.id }),
        el('td', {}, el('a', { href: '/social#post' + r.post_id, target: '_blank', rel: 'noopener', textContent: '👁️ منشور #' + r.post_id })),
        el('td', { textContent: r.reporter_name || (r.reporter_phone || '—') }),
        reason,
        el('td', { textContent: POST_REPORT_ST[r.status] || r.status }),
        act));
    });
    if (!(d.reports || []).length) t.append(el('tr', {}, el('td', { colSpan: 6, textContent: 'لا بلاغات بعد.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
async function prHandle(id, status) {
  try { await A('post-reports', jbody('POST', { id, status })); loadPostReports(); }
  catch (e) { alert('❌ ' + e.message); }
}

// =====================================================================
//  💳🛡️ رواق الشحن والرصيد + 💎 اقتصاد المجوهرات + 🛡️ وكلاء الشحن والمناوبة
// =====================================================================
// ---------- 💳 طلبات الشحن الواردة + العدّاد الحيّ ----------
let TU_WIRED = false;
const TU_KIND = { gems: '💎 مجوهرات', go: '💵 رصيد Go' };
const TU_ST = { pending: ['⏳ قيد الانتظار', 'tu-pending'], located: ['📍 أُرسل مكان التوجّه', 'tu-located'], done: ['✅ مُفعَّل ومُشحون', 'tu-done'], cancelled: ['❌ ملغى', 'tu-pending'] };
async function loadTopup() {
  const t = $('tuTable'); if (!t) return;
  if (!TU_WIRED) {
    TU_WIRED = true;
    if ($('tuReload')) $('tuReload').onclick = () => loadTopup();
    if ($('tuFilter')) $('tuFilter').onchange = () => loadTopup();
  }
  const filt = ($('tuFilter') && $('tuFilter').value) || '';
  t.textContent = '... جارٍ التحميل';
  try {
    const d = await A('topup/requests' + (filt ? '?status=' + encodeURIComponent(filt) : ''));
    const msg = $('tuMsg');
    if (msg) msg.textContent = d.enabled ? '' : '⚠️ منظومة الشحن غير مفعّلة بعد — طبّق ملف الترحيل migration-all-final.sql.';
    // 📊 العدّاد الحيّ: كم شُحن من رصيد ومجوهرات، وكم قُبض نقداً
    try {
      const st = await A('agent-stats');
      const s2 = $('tuStats');
      if (s2) s2.textContent = st.enabled ? ('📊 العدّاد الحيّ — عدد العمليات: ' + st.count + ' · 💎 مجوهرات مشحونة: ' + st.gems + ' · 💵 رصيد Go: ' + st.go + ' دج · 🟢 مقبوض نقداً: ' + st.cash + ' دج · 🔴 دين: ' + st.credit + ' دج') : '';
    } catch { }
    const list = d.requests || [];
    t.textContent = '';
    t.append(el('tr', {}, ...['#', 'الزبون', 'النوع', 'المبلغ / الباقة', 'الحالة', 'الدفع', 'إجراء'].map(x => el('th', { textContent: x }))));
    list.forEach(r => {
      const stt = TU_ST[r.status] || [r.status, 'tu-pending'];
      const act = el('td');
      if (r.status !== 'done' && r.status !== 'cancelled') {
        act.append(el('button', { type: 'button', className: 'btn sm blue', textContent: '📍 إرسال مكان التوجّه', onclick: () => tuLoc(r.id) }));
        const sel = el('select', { style: 'margin:4px 0' },
          el('option', { value: 'cash', textContent: '🟢 دراهم جايين (نقداً)' }),
          el('option', { value: 'credit', textContent: '🔴 دين (دراهم غايبين)' }));
        act.append(el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin-top:4px' }, sel,
          el('button', { type: 'button', className: 'btn sm green', textContent: '✅ تفعيل وشحن', onclick: () => tuActivate(r.id, sel.value) })));
      } else if (r.status === 'done') {
        act.append(el('span', { className: 'msg', textContent: '🛡️ ' + (r.agent_name || 'الإدارة العامة') }));
      }
      t.append(el('tr', {},
        el('td', { textContent: '#' + r.id }),
        el('td', {}, el('div', { style: 'font-weight:800', textContent: r.name || 'زبون' }), el('div', { className: 'msg', style: 'direction:ltr', textContent: r.phone || '' })),
        el('td', { textContent: TU_KIND[r.kind] || r.kind }),
        el('td', { textContent: r.kind === 'gems' ? ('💎 ' + (r.gems || 0) + ' (' + (r.amount_dzd || 0) + ' دج)') : ('💵 ' + (r.amount_dzd || 0) + ' دج') }),
        el('td', {}, el('span', { className: 'tu-badge ' + stt[1], textContent: stt[0] }), r.location_text ? el('div', { className: 'msg', textContent: r.location_text }) : el('span')),
        el('td', { className: 'msg', textContent: r.paid_kind === 'cash' ? '🟢 نقداً' : (r.paid_kind === 'credit' ? '🔴 دين' : '—') }),
        act));
    });
    if (!list.length) t.append(el('tr', {}, el('td', { colSpan: 7, textContent: 'لا طلبات شحن بعد.' })));
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
async function tuLoc(id) {
  const loc = prompt('اكتب مكان التوجّه للدفع والشحن (يُرسل للزبون برسالة تلقائية فورية):', 'مكتب Theniet Go — ثنية الحد');
  if (!loc || !loc.trim()) return;
  try { await A('topup/location', jbody('POST', { id, location: loc.trim() })); const m = $('tuMsg'); if (m) m.textContent = '📍 أُرسل مكان التوجّه للزبون.'; loadTopup(); }
  catch (e) { alert('❌ ' + e.message); }
}
async function tuActivate(id, paid_kind) {
  if (!confirm('تفعيل وشحن حساب الزبون فوراً؟')) return;
  try { await A('topup/activate', jbody('POST', { id, paid_kind })); const m = $('tuMsg'); if (m) m.textContent = '✅ تم التفعيل وشحن الرصيد.'; loadTopup(); }
  catch (e) { alert('❌ ' + e.message); }
}
window.SERVICE_LOADERS['topup'] = loadTopup;

// ---------- 💎 اقتصاد المجوهرات وباقات الشحن ومنع التحايل ----------
let GEM_WIRED = false;
async function loadGems() {
  const pkgT = $('gemPkgs'); if (!pkgT) return;
  if (!GEM_WIRED) { GEM_WIRED = true; if ($('gemSave')) $('gemSave').onclick = gemSave; }
  try {
    const d = await A('settings'); const S = d.settings || {};
    if ($('gemWelcome')) $('gemWelcome').value = (S.welcome_gems != null ? S.welcome_gems : 10000);
    if ($('gemRecvPct')) $('gemRecvPct').value = (S.gift_recv_pct != null ? S.gift_recv_pct : 60);
    pkgT.textContent = '';
    pkgT.append(el('tr', {}, ...['الباقة', 'السعر (دج)', 'عدد المجوهرات (💎)'].map(x => el('th', { textContent: x }))));
    for (let i = 1; i <= 4; i++) {
      const dzd = el('input', { type: 'number', min: '0', step: '50', value: (S['pkg' + i + '_dzd'] != null ? S['pkg' + i + '_dzd'] : '') }); dzd.id = 'gempkg' + i + 'dzd';
      const gems = el('input', { type: 'number', min: '0', step: '50', value: (S['pkg' + i + '_gems'] != null ? S['pkg' + i + '_gems'] : '') }); gems.id = 'gempkg' + i + 'gems';
      pkgT.append(el('tr', {}, el('td', { textContent: '💳 باقة ' + i }), el('td', {}, dzd), el('td', {}, gems)));
    }
    const m = $('gemMsg'); if (m) { m.className = 'msg'; m.textContent = ''; }
  } catch (e) { pkgT.textContent = '❌ ' + e.message; }
}
async function gemSave() {
  const body = {
    welcome_gems: Math.max(0, Math.floor(Number(($('gemWelcome') && $('gemWelcome').value) || 0) || 0)),
    gift_recv_pct: Math.min(100, Math.max(0, Math.floor(Number(($('gemRecvPct') && $('gemRecvPct').value) || 0) || 0)))
  };
  for (let i = 1; i <= 4; i++) {
    body['pkg' + i + '_dzd'] = Math.max(0, Math.floor(Number(($('gempkg' + i + 'dzd') && $('gempkg' + i + 'dzd').value) || 0) || 0));
    body['pkg' + i + '_gems'] = Math.max(0, Math.floor(Number(($('gempkg' + i + 'gems') && $('gempkg' + i + 'gems').value) || 0) || 0));
  }
  const m = $('gemMsg');
  try { await A('settings', jbody('PUT', body)); if (m) { m.className = 'msg'; m.textContent = '✔ تم حفظ إعدادات الاقتصاد والباقات.'; } }
  catch (e) { if (m) { m.className = 'msg err'; m.textContent = '❌ ' + e.message; } }
}
window.SERVICE_LOADERS['gems'] = loadGems;

// ---------- 🛡️💳 وكلاء الشحن والرصيد + 🔄 المناوبة اليومية ----------
let AG_WIRED = false;
async function loadReagents() {
  const t = $('agTable'); if (!t) return;
  if (!AG_WIRED) {
    AG_WIRED = true;
    if ($('agAdd')) $('agAdd').onclick = agAdd;
    if ($('agReload')) $('agReload').onclick = () => loadReagents();
    if ($('dutySet')) $('dutySet').onclick = dutySet;
    if ($('dutyClear')) $('dutyClear').onclick = dutyClear;
  }
  try {
    const d = await A('recharge-agents');
    const m = $('agMsg'); if (m) m.textContent = d.enabled ? '' : '⚠️ نظام وكلاء الشحن غير مفعّل بعد — طبّق ملف الترحيل.';
    const list = d.agents || [];
    t.textContent = '';
    t.append(el('tr', {}, ...['الحساب (الهاتف)', 'الاسم', 'عيّنه في', 'إجراء'].map(x => el('th', { textContent: x }))));
    list.forEach(a => {
      const duty = d.duty && d.duty === a.phone;
      t.append(el('tr', {},
        el('td', { style: 'direction:ltr', textContent: a.phone + (duty ? ' 🔄' : '') }),
        el('td', { textContent: (a.name || a.display_name || '—') }),
        el('td', { className: 'msg', textContent: a.recharge_at ? new Date(a.recharge_at * 1000).toLocaleString('ar') : '—' }),
        el('td', {}, el('button', { type: 'button', className: 'btn sm red', textContent: '🗑 إلغاء الوكالة', onclick: () => agSet(a.phone, 0) }))));
    });
    if (!list.length) t.append(el('tr', {}, el('td', { colSpan: 4, textContent: 'لا وكلاء شحن بعد — عيّن واحداً بالأعلى.' })));
    const ds = $('dutySelect');
    if (ds) {
      ds.textContent = '';
      ds.append(el('option', { value: '', textContent: '— اختر المسؤول المناوب —' }));
      list.forEach(a => ds.append(el('option', { value: a.phone, textContent: (a.name || a.display_name || a.phone) + ' · ' + a.phone })));
      if (d.duty) ds.value = d.duty;
    }
    const dm = $('dutyMsg'); if (dm) dm.textContent = d.duty ? ('🔄 مناوب اليوم: ' + d.duty + ' (' + (d.duty_date || '') + ')') : 'لا مناوب معيَّن اليوم.';
  } catch (e) { t.textContent = '❌ ' + e.message; }
}
async function agAdd() {
  const phone = (($('agPhone') && $('agPhone').value) || '').trim();
  if (!phone) { alert('أدخل رقم هاتف الحساب'); return; }
  agSet(phone, 1);
}
async function agSet(phone, on) {
  try {
    await A('recharge-agent', jbody('POST', { phone, agent: on }));
    const m = $('agMsg'); if (m) m.textContent = on ? '✅ تم تعيين وكيل الشحن 🛡️💳' : '✅ تم إلغاء الوكالة';
    if (on && $('agPhone')) $('agPhone').value = '';
    loadReagents();
  } catch (e) { alert('❌ ' + e.message); }
}
async function dutySet() {
  const phone = (($('dutySelect') && $('dutySelect').value) || '').trim();
  if (!phone) { alert('اختر المسؤول المناوب'); return; }
  try { await A('platform-duty', jbody('POST', { action: 'set', phone })); const m = $('dutyMsg'); if (m) m.textContent = '✅ تم تعيين مناوب اليوم 🔄'; loadReagents(); }
  catch (e) { alert('❌ ' + e.message); }
}
async function dutyClear() {
  if (!confirm('إلغاء مناوبة اليوم؟ سيعود المناوب إلى وضع الشحن فقط.')) return;
  try { await A('platform-duty', jbody('POST', { action: 'clear' })); const m = $('dutyMsg'); if (m) m.textContent = '✅ تم إلغاء المناوبة'; loadReagents(); }
  catch (e) { alert('❌ ' + e.message); }
}
window.SERVICE_LOADERS['ragents'] = loadReagents;
