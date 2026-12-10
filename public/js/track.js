// ===== صفحة التتبع =====
const qs = new URLSearchParams(location.search);
let ID = (qs.get('id') || '').toUpperCase(), K = qs.get('k') || '', lastSig = '', editing = false, tmap = null, tlayer = null, busy = false;
const STEPS = [['pending', '⏳', 'قيد المراجعة'], ['accepted', '✅', 'تم القبول'], ['on_the_way', '🛵', 'في الطريق'], ['delivered', '🏁', 'تم التوصيل']];
const STEP_IDX = { pending: 0, accepted: 1, alt_proposed: 1, alt_approved: 1, alt_rejected: 1, on_the_way: 2, delivered: 3 };
const photoUrl = (o, w) => `${API_ROOT}photo?id=${encodeURIComponent(o.code)}&k=${encodeURIComponent(K)}&w=${w}`;

async function load(phone) {
  try {
    const d = await api('track?id=' + encodeURIComponent(ID) + (K ? '&k=' + encodeURIComponent(K) : '&phone=' + encodeURIComponent(phone || '')));
    if (!K && d.order.k) { K = d.order.k; history.replaceState(null, '', `/track?id=${ID}&k=${K}`); }
    $('verify').classList.add('hide'); $('err').classList.add('hide'); $('view').classList.remove('hide');
    draw(d.order);
  } catch (e) {
    if (!K || e.status === 403 || e.status === 404) { if (!$('view').classList.contains('hide') && K) return; K = ''; $('view').classList.add('hide'); $('verify').classList.remove('hide'); $('vid').value = ID; }
    $('err').textContent = e.message; $('err').classList.remove('hide');
  }
}
$('vgo').onclick = () => { ID = $('vid').value.trim().toUpperCase(); if (ID) load($('vph').value); };

function line(a, b, cls = '') { return el('div', { className: 'line ' + cls }, el('span', { textContent: a }), el('span', { textContent: b })); }

function draw(o) {
  const sig = JSON.stringify(o);
  if (sig === lastSig || editing) return;
  lastSig = sig;
  // الرأس + الخطوات
  const h = $('head'); h.textContent = '';
  h.append(el('div', { className: 'row' }, el('b', { textContent: o.code + ' — ' + SERVICES[o.service] }), el('span', { className: 'badge s-' + o.status, textContent: STATUS_AR[o.status] })));
  if (o.status === 'cancelled') h.append(el('div', { className: 'banner red', textContent: '❌ تم إلغاء هذا الطلب' }));
  else {
    const cur = STEP_IDX[o.status];
    const box = el('div', { className: 'steps' });
    STEPS.forEach((s, i) => box.append(el('div', { className: 'st ' + (i < cur || o.status === 'delivered' ? 'done' : i === cur ? 'now' : '') }, el('i', { textContent: s[1] }), s[2])));
    h.append(box);
    if (o.status === 'alt_approved') h.append(el('div', { className: 'banner green', textContent: '✅ وافقت على البديل — جاري الشراء والتوصيل' }));
    if (o.status === 'alt_rejected') h.append(el('div', { className: 'banner red', textContent: '🚫 رفضتَ البديل — سنتواصل معك' }));
  }
  // صندوق البديل
  const ab = $('altBox'); ab.textContent = '';
  if (o.alt.state === 'proposed') {
    ab.classList.remove('hide');
    ab.append(el('h3', { textContent: '⚠️ المنتج المطلوب غير متوفر — لدينا بديل لك' }));
    if (o.alt.has_photo) ab.append(el('img', { src: photoUrl(o, 'alt'), alt: 'صورة البديل' }));
    ab.append(el('div', { className: 'msg', style: 'font-size:18px', textContent: o.alt.name || 'بديل' }));
    if (o.alt.note) ab.append(el('div', { textContent: o.alt.note }));
    if (o.alt.price != null) {
      ab.append(line('السعر الجديد للمنتجات', money(o.alt.price)));
      ab.append(line('التوصيل', o.alt.new_fee === 0 ? '0 دج (مجاني 🎉)' : money(o.alt.new_fee)));
      ab.append(line('الإجمالي بعد الموافقة', money(o.alt.new_total), 'tot'));
    } else ab.append(el('div', { className: 'msg', textContent: 'نفس السعر السابق' }));
    ab.append(el('div', { className: 'btns' },
      el('button', { type: 'button', className: 'btn green big', textContent: '✅ نعم، أوافق على البديل', onclick: () => act({ action: 'alt_accept' }, 'تأكيد الموافقة على البديل؟') }),
      el('button', { type: 'button', className: 'btn red big', textContent: '❌ لا، أرفض البديل (إلغاء هذا المنتج)', onclick: () => act({ action: 'alt_reject' }, 'هل تريد رفض البديل وإلغاء هذا المنتج؟') })));
  } else ab.classList.add('hide');
  // التفاصيل
  const d = $('detail'); d.textContent = '';
  d.append(el('h3', { textContent: '🧾 تفاصيل الطلب' }));
  if (o.pickup) d.append(line('📍 الاستلام / الانطلاق', o.pickup.label || 'موقع على الخريطة'));
  if (o.drop) d.append(line(o.service === 'delivery' ? '📍 التسليم' : '🏁 التسليم / الوجهة', o.drop.label || 'موقع على الخريطة'));
  if (o.service === 'seat') d.append(line('💺 المقاعد', String(o.seats)));
  if (o.note) d.append(el('div', { className: 'kv', style: 'margin:8px 0;white-space:pre-wrap', textContent: '📝 ' + o.note }));
  if (o.has_photo) d.append(el('a', { href: photoUrl(o, 'orig'), target: '_blank' }, el('img', { className: 'photo-prev', src: photoUrl(o, 'orig'), alt: 'صورة الطلب', style: 'max-height:220px' })));
  if (o.service === 'delivery') d.append(line('🛍 المنتجات', money(o.items_total)));
  d.append(line(o.service === 'delivery' || o.service === 'parcel' ? '🚚 التوصيل' : '🚕 الأجرة', o.free_delivery ? '0 دج (مجاني 🎉)' : money(o.fee)));
  d.append(line('💰 الإجمالي', money(o.total), 'tot'));
  if (o.free_delivery) d.append(el('div', { className: 'promo', textContent: '🎉 مبروك! حصلت على توصيل مجاني لطلبك' }));
  // الخريطة
  const pts = [o.pickup, o.drop].filter(Boolean);
  if (pts.length) {
    $('mapCard').classList.remove('hide');
    if (!tmap) { tmap = L.map('tmap'); L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap', maxZoom: 19 }).addTo(tmap); }
    if (tlayer) tmap.removeLayer(tlayer);
    tlayer = L.featureGroup(pts.map((p, i) => L.marker([p.lat, p.lng]).bindTooltip(pts.length === 2 ? (i === 0 ? '1 — الاستلام' : '2 — التسليم') : 'موقعك'))).addTo(tmap);
    tmap.fitBounds(tlayer.getBounds().pad(0.4), { maxZoom: 16 }); setTimeout(() => tmap.invalidateSize(), 80);
  }
  drawActions(o);
}

function drawActions(o) {
  const a = $('actions'); a.textContent = '';
  if (!o.can_edit) { a.classList.add('hide'); return; }
  a.classList.remove('hide');
  const note = el('textarea', { rows: 3, value: o.note, maxLength: 1000 }), items = el('input', { type: 'number', min: 0, value: o.items_total });
  const form = el('div', { className: 'hide' }, el('label', { className: 'l', textContent: '📝 الملاحظات / تفاصيل الطلب' }), note,
    ...(o.service === 'delivery' ? [el('label', { className: 'l', textContent: '🛍 قيمة المشتريات التقريبية (دج)' }), items] : []),
    el('div', { className: 'row', style: 'margin-top:8px' },
      el('button', { type: 'button', className: 'btn green', textContent: '💾 حفظ التعديل', onclick: async () => { editing = false; await act({ action: 'edit', note: note.value, items_total: o.service === 'delivery' ? items.value : undefined }); } }),
      el('button', { type: 'button', className: 'btn grey', textContent: 'إلغاء', onclick: () => { editing = false; form.classList.add('hide'); btns.classList.remove('hide'); } })));
  const btns = el('div', { className: 'row' },
    el('button', { type: 'button', className: 'btn blue', textContent: '✏️ تعديل الطلب أو الملاحظات', onclick: () => { editing = true; form.classList.remove('hide'); btns.classList.add('hide'); } }),
    el('button', { type: 'button', className: 'btn red', textContent: '❌ إلغاء الطلب', onclick: () => act({ action: 'cancel' }, 'هل أنت متأكد من إلغاء الطلب؟') }));
  a.append(el('div', { className: 'msg', textContent: 'يمكنك التعديل أو الإلغاء ما دام الطلب قيد المراجعة.' }), btns, form);
}

async function act(body, confirmText) {
  if (busy || (confirmText && !confirm(confirmText))) return;
  busy = true;
  try { const d = await api('track/update', { json: { id: ID, k: K, ...body } }); lastSig = ''; editing = false; draw(d.order); }
  catch (e) { alert('❌ ' + e.message); }
  busy = false;
}

if (ID && K) load(); else { $('verify').classList.remove('hide'); $('vid').value = ID; }
setInterval(() => { if (K && !document.hidden && !busy) load(); }, 6000);
