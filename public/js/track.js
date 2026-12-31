// ===== صفحة التتبع =====
const qs = new URLSearchParams(location.search);
let ID = (qs.get('id') || '').toUpperCase(), K = qs.get('k') || '', lastSig = '', editing = false, tmap = null, tlayer = null, busy = false, dmark = null;
const STEPS = [['pending', '⏳', 'قيد المراجعة'], ['accepted', '✅', 'تم القبول'], ['on_the_way', '🛵', 'في الطريق'], ['delivered', '🏁', 'تم التوصيل']];
const STEP_IDX = { pending: 0, accepted: 1, alt_proposed: 1, alt_approved: 1, alt_rejected: 1, on_the_way: 2, delivered: 3 };
const photoUrl = (o, w) => `${API_ROOT}photo?id=${encodeURIComponent(o.code)}&k=${encodeURIComponent(K)}&w=${w}`;

async function load(phone) {
  try {
    const d = await api('track?id=' + encodeURIComponent(ID) + (K ? '&k=' + encodeURIComponent(K) : '&phone=' + encodeURIComponent(phone || '')));
    if (!K && d.order.k) { K = d.order.k; history.replaceState(null, '', `/track?id=${ID}&k=${K}`); }
    // 🔗 نحفظ رقم الزبون ليتمكّن من مكالمة السائق داخل التطبيق (POST /api/calls/start بمعرّف رمزي)
    const ph = window.normPhone ? window.normPhone(phone) : null;
    if (ph) { try { localStorage.setItem('th_cust_phone', ph); } catch (e) { } }
    $('verify').classList.add('hide'); $('err').classList.add('hide'); $('view').classList.remove('hide');
    if (d.order.rated) $('rateCard').classList.add('hide');
    draw(d.order);
    drawLoc(d.order);
    if (d.order.item_type === 'gift') { const g = await loadGift(d.order); drawGift(d.order, g); }
    else { const gc = $('giftCard'); if (gc) gc.classList.add('hide'); }
  } catch (e) {
    if (!K || e.status === 403 || e.status === 404) { if (!$('view').classList.contains('hide') && K) return; K = ''; $('view').classList.add('hide'); $('verify').classList.remove('hide'); $('vid').value = ID; }
    $('err').textContent = e.message; $('err').classList.remove('hide');
  }
}
$('vgo').onclick = () => { ID = $('vid').value.trim().toUpperCase(); if (ID) load($('vph').value); };

// ===== 📍 مشاركة موقع الزبون الدقيق مع السائق (يظهر فوراً في لوحة السائق) =====
let locBusy = false;
function drawLoc(o) {
  const m = $('locMsg'); if (!m) return;
  if (o && o.customer_loc) {
    m.style.color = '#059669';
    m.textContent = `✔ تم مشاركة موقعك الدقيق مع السائق — آخر تحديث ${new Date(o.customer_loc.at * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}. يمكنك تحديثه في أي وقت.`;
    $('locBtn').textContent = '📍 تحديث موقعك الدقيق للسائق (GPS)';
  }
}
$('locBtn').onclick = () => {
  if (locBusy) return;
  const m = $('locMsg'), btn = $('locBtn');
  if (!navigator.geolocation) { m.style.color = '#dc2626'; m.textContent = '⚠️ المتصفح لا يدعم تحديد الموقع (GPS)'; return; }
  locBusy = true; btn.disabled = true; m.style.color = ''; m.textContent = '⏳ جارٍ التقاط موقعك الدقيق…';
  navigator.geolocation.getCurrentPosition(async p => {
    try {
      await api('track/locate', { json: { id: ID, k: K, lat: p.coords.latitude, lng: p.coords.longitude } });
      m.style.color = '#059669';
      m.textContent = `✔ تم إرسال موقعك الدقيق للسائق (${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}) — سيصلك لباب الدار.`;
      btn.textContent = '📍 تحديث موقعك الدقيق للسائق (GPS)';
      lastSig = ''; load();
    } catch (e) { m.style.color = '#dc2626'; m.textContent = '❌ ' + e.message; }
    btn.disabled = false; locBusy = false;
  }, () => {
    m.style.color = '#dc2626'; m.textContent = '⚠️ تعذّر التقاط الموقع — شغّل GPS واسمح للمتصفح بالوصول للموقع.';
    btn.disabled = false; locBusy = false;
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
};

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
  drawCalc(o);
  drawOrderChat(o);
  // الخريطة + موقع السائق الحيّ
  const pts = [o.pickup, o.drop].filter(Boolean);
  if (pts.length || o.driver_loc) {
    $('mapCard').classList.remove('hide');
    if (!tmap) { tmap = L.map('tmap'); L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { attribution: '&copy; Esri &mdash; OpenStreetMap', maxZoom: 19 }).addTo(tmap); }
    if (tlayer) tmap.removeLayer(tlayer);
    tlayer = L.featureGroup(pts.map((p, i) => L.marker([p.lat, p.lng]).bindTooltip(pts.length === 2 ? (i === 0 ? '1 — الاستلام' : '2 — التسليم') : 'موقعك'))).addTo(tmap);
    if (o.driver_loc) {
      if (!dmark) dmark = L.circleMarker([o.driver_loc.lat, o.driver_loc.lng], { radius: 9, color: '#136c37', fillColor: '#22c55e', fillOpacity: 1, weight: 2 }).bindTooltip('🛵 السائق الآن').addTo(tmap);
      else dmark.setLatLng([o.driver_loc.lat, o.driver_loc.lng]);
      const info = $('drvInfo'); info.classList.remove('hide');
      info.textContent = `🛵 موقع السائق الحيّ — آخر تحديث: ${new Date(o.driver_loc.at * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
      tlayer.addLayer(dmark);
    } else { dmark = null; $('drvInfo').classList.add('hide'); }
    tmap.fitBounds(tlayer.getBounds().pad(0.4), { maxZoom: 16 }); setTimeout(() => tmap.invalidateSize(), 80);
  }
  drawRate(o);
  drawActions(o);
  drawCall(o);
  drawShareTrip(o);
}
function drawShareTrip(o) {
  let box = $('shareTrip');
  if (!box) {
    box = el('div', { className: 'card hide', id: 'shareTrip' });
    $('view').append(box);
  }
  if (o.service !== 'taxi' && o.service !== 'seat') { box.classList.add('hide'); return; }
  box.classList.remove('hide'); box.textContent = '';
  const link = location.origin + '/track?id=' + encodeURIComponent(o.code) + '&k=' + encodeURIComponent(K);
  const text = 'أنا في رحلة طاكسي مع Theniet Go. الانطلاق: ' + ((o.pickup && o.pickup.label) || 'ثنية الحد') + ' — الوصول: ' + ((o.drop && o.drop.label) || 'الوجهة') + '. تابع المسار الحي: ' + link;
  box.append(el('button', { type: 'button', className: 'btn big', style: 'width:100%;background:#1877f2;color:#fff', textContent: 'مشاركة مسار الرحلة على فيسبوك (Facebook)', onclick: () => {
    window.open('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(link) + '&quote=' + encodeURIComponent(text), '_blank', 'noopener');
  } }));
}

function showStarModal(o) {
  if (document.getElementById('starModal') || o.rated) return;
  const ov = el('div', { id: 'starModal' });
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.62);z-index:80;display:flex;align-items:center;justify-content:center;padding:16px';
  const box = el('div', { className: 'card' });
  box.style.cssText = 'max-width:420px;width:100%;text-align:center';
  box.append(el('h3', { textContent: '⭐ قيّم السائق' }));
  box.append(el('div', { className: 'msg', textContent: 'انتهت الخدمة. اختر من نجمة إلى خمس نجوم.' }));
  let stars = 0;
  const row = el('div', { style: 'display:flex;justify-content:center;gap:6px;font-size:34px;margin:10px 0' });
  const btns = [];
  for (let i = 1; i <= 5; i++) {
    const b = el('button', { type: 'button', textContent: '⭐' });
    b.style.cssText = 'background:none;border:0;cursor:pointer;filter:grayscale(1);font-size:34px;padding:0';
    b.onclick = () => { stars = i; btns.forEach((x, j) => x.style.filter = j < i ? 'none' : 'grayscale(1)'); };
    btns.push(b); row.append(b);
  }
  const cmt = el('textarea', { rows: 2, maxLength: 500, placeholder: 'ملاحظة اختيارية' });
  const msg = el('div', { className: 'msg err' });
  box.append(row, cmt, el('button', { type: 'button', className: 'btn green big', textContent: 'حفظ التقييم', onclick: async () => {
    if (!stars) { msg.textContent = 'اختر عدد النجوم أولاً'; return; }
    try {
      await api('rate', { json: { id: ID, k: K, stars, manners: stars, speed: stars, item_match: 'yes', comment: cmt.value } });
      o.rated = true; ov.remove(); $('rateCard').classList.add('hide');
    } catch (e) { msg.textContent = e.message; }
  } }), msg);
  ov.append(box); document.body.append(ov);
}

// ===== بطاقة التقييم بعد التسليم =====
function drawRate(o) {
  const c = $('rateCard');
  if (o.status !== 'delivered' || o.rated) { c.classList.add('hide'); return; }
  showStarModal(o);
  c.classList.remove('hide');
  if (c.dataset.built) return;
  c.dataset.built = '1';
  c.append(el('h3', { textContent: '✨ رأيك يهمنا — قيّم تجربتك مع التوصيل' }));
  const stars = (label) => {
    const wrap = el('div', { style: 'margin:8px 0' });
    const btns = [];
    let v = 0;
    const row = el('div', { style: 'display:flex;gap:4px;font-size:26px' });
    for (let i = 1; i <= 5; i++) {
      const s = el('button', { type: 'button', textContent: '⭐' });
      s.style.cssText = 'width:auto;background:none;border:0;cursor:pointer;filter:grayscale(1);font-size:26px;padding:0 2px';
      s.onclick = () => { v = i; btns.forEach((b, j) => b.style.filter = j < i ? 'none' : 'grayscale(1)'); };
      btns.push(s); row.append(s);
    }
    wrap.append(el('b', { textContent: label }), row);
    return { box: wrap, get: () => v };
  };
  const m = stars('🤝 التعامل والأخلاق'), sp = stars('⚡ سرعة التوصيل');
  c.append(m.box, sp.box);
  const match = el('div', { className: 'row' });
  let mv = null;
  const mb = (txt, val, cls) => { const b = el('button', { type: 'button', className: 'btn ' + cls, textContent: txt }); b.onclick = () => { mv = val; }; return b; };
  match.append(mb('✅ نعم، مطابقة 100%', 'yes', 'green'), mb('⚠️ يوجد ملاحظة / اختلاف', 'note', 'red'));
  const cmt = el('textarea', { rows: 2, maxLength: 500, placeholder: 'تعليقك (اختياري)' });
  const msg = el('div', { className: 'msg err' });
  c.append(el('div', { style: 'margin-top:10px', textContent: '📦 هل البضاعة وصلتك مطابقة تماماً؟' }), match, cmt,
    el('button', { type: 'button', className: 'btn green big', style: 'margin-top:8px', textContent: '📩 إرسال التقييم', onclick: async () => {
      msg.textContent = '';
      if (!m.get() || !sp.get()) { msg.textContent = 'اختر نجوم التعامل والسرعة أولاً'; return; }
      if (!mv) { msg.textContent = 'اختر: مطابقة أم ملاحظة؟'; return; }
      try {
        await api('rate', { json: { id: ID, k: K, manners: m.get(), speed: sp.get(), item_match: mv, comment: cmt.value } });
        o.rated = true; c.classList.add('hide');
        alert('✅ شكراً لك! تم حفظ تقييمك.');
      } catch (e) { msg.textContent = '❌ ' + e.message; }
    } }), msg);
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
    el('button', { type: 'button', className: 'btn blue', textContent: '✏️ تعديل الطلبية', onclick: () => { editing = true; form.classList.remove('hide'); btns.classList.add('hide'); } }),
    el('button', { type: 'button', className: 'btn red', textContent: '❌ إلغاء الطلب', onclick: () => act({ action: 'cancel' }, 'هل أنت متأكد من إلغاء الطلب؟') }));
  a.append(el('div', { className: 'msg', textContent: 'يمكنك تعديل قائمة المشتريات ما دامت الطلبية لم تصل إلى مرحلة الشراء.' }), btns, form);
}

// ===== 🎁 بطاقة الهدية الحقيقية (اشتراها لك صديق من محل في المنصة) + التتبّع والتواصل الذكي =====
let GIFT = null, giftSig = '';
async function loadGift(o) {
  if (!o || o.item_type !== 'gift') return null;
  if (GIFT && GIFT.order_code === o.code) return GIFT;
  try {
    const d = await api('gifts/product?order=' + encodeURIComponent(o.code));
    if (d && d.gift) { GIFT = d.gift; giftSig = ''; }
  } catch (e) { }
  return GIFT;
}
function drawGift(o, g) {
  const c = $('giftCard'); if (!c) return;
  if (!o || o.item_type !== 'gift') { c.classList.add('hide'); return; }
  const phase = (o.status === 'on_the_way' || (g && g.status === 'on_the_way')) ? 'on_the_way'
    : (o.status === 'delivered' || (g && g.status === 'delivered')) ? 'delivered' : 'preparing';
  const sig = o.code + '|' + o.status + '|' + phase + '|' + (g ? (g.status + '|' + (g.driver ? g.driver.name : '')) : '');
  if (sig === giftSig) return;
  giftSig = sig;
  c.classList.remove('hide');
  c.style.cssText = 'border:2px solid #d4af37;background:linear-gradient(160deg,rgba(212,175,55,.16),rgba(10,15,13,.5))';
  c.textContent = '';
  const from = g ? g.from_name : (String(o.note || '').replace(/^🎁\s*هدية من\s*/, '').split('—')[0] || '').trim();
  c.append(el('h3', { style: 'color:#d4af37;margin:0 0 6px', textContent: '🎁 مفاجأة من ' + (from || 'صديقك') + '!' }));
  c.append(el('div', { className: 'msg', textContent: 'اشترى لك هدية حقيقية' + (g ? ' (' + (g.product_name || 'هدية') + ')' : '') + (g && g.shop_name ? ' من محل ' + g.shop_name : '') + ' وهي الآن قيد التجهيز والتوصيل إليك!' }));
  if (g && g.product_image) c.append(el('img', { src: '/api/storefront-photo?fid=' + encodeURIComponent(g.product_image), alt: '', style: 'max-width:100%;border-radius:10px;margin-top:6px;border:1px solid #253044' }));
  if (g && g.gift_note) c.append(el('div', { className: 'kv', style: 'margin-top:6px', textContent: '💬 ' + g.gift_note }));
  const stTxt = phase === 'on_the_way' ? '🛵 الهدية خرجت مع سائق التوصيل' : phase === 'delivered' ? '🏁 وصلت الهدية إليك' : '⏳ الهدية قيد التجهيز في المحل';
  c.append(el('div', { className: 'row', style: 'margin-top:8px' }, el('b', { textContent: stTxt }), el('span', { className: 'badge s-' + o.status, textContent: STATUS_AR[o.status] || '' })));
  const btns = el('div', { className: 'btns', style: 'margin-top:8px' });
  btns.append(el('button', {
    type: 'button', className: 'btn blue big', textContent: '📍 تتبع الهدية', onclick: () => {
      const m = $('mapCard'); if (m && !m.classList.contains('hide')) window.scrollTo({ top: m.offsetTop - 60, behavior: 'smooth' });
    }
  }));
  if (g && g.shop_code && phase !== 'delivered') btns.append(el('button', {
    type: 'button', className: 'btn', style: 'background:#0f766e;color:#fff', textContent: '💬 تواصل مع صاحب المحل', onclick: () => {
      if (window.SOC && SOC.openContact) SOC.openContact(g.shop_code, g.shop_name || 'صاحب المحل', {});
      else alert('⚠️ خدمة المحادثة غير متاحة الآن — حدّث الصفحة.');
    }
  }));
  if (phase === 'on_the_way') btns.append(el('button', {
    type: 'button', className: 'btn big', style: 'background:linear-gradient(135deg,#10b981,#059669);color:#fff', textContent: '📞 مكالمة سائق التوصيل', onclick: async () => {
      if (!window.SOC || !SOC.startCall) { alert('⚠️ خدمة المكالمات غير متاحة الآن — حدّث الصفحة.'); return; }
      if (!SOC.phone()) { await SOC.ensurePhone({ title: '📞 مكالمة السائق', note: 'أكّد رقم هاتفك لربط مكالمة استلام الهدية بأمان.' }); }
      if (!SOC.phone()) return;
      SOC.startCall(null, { to_alias: 'ord:' + ID + ':driver', context: 'order', name: 'سائق الهدية' });
    }
  }));
  c.append(btns);
}

// ===== 📞 مكالمة صوتية مجانية مع سائق الطلبية (WebRTC داخل التطبيق) — دون كشف أي رقم هاتف =====
function drawCall(o) {
  const c = $('callCard'); if (!c) return;
  if (o.item_type === 'gift') { c.classList.add('hide'); c.textContent = ''; return; } // 🎁 بطاقة الهدية تتولّى زرّ المكالمة
  const active = (o.status === 'accepted' || o.status === 'on_the_way');
  if (!active) { c.classList.add('hide'); c.textContent = ''; return; }
  c.classList.remove('hide'); c.textContent = '';
  c.append(el('h3', { textContent: '📞 مكالمة السائق — مجانية داخل التطبيق' }));
  c.append(el('div', { className: 'msg', textContent: 'تحدّث مع سائق طلبيتك مباشرة بضغطة واحدة، عبر مكالمة صوتية مشفّرة داخل التطبيق — دون كشف أو استعمال أي رقم هاتف.' }));
  c.append(el('button', {
    type: 'button', className: 'btn big', style: 'width:100%;background:linear-gradient(135deg,#10b981,#059669);color:#fff',
    textContent: '📞 اتصل بالسائق الآن', onclick: async () => {
      if (!window.SOC || !SOC.startCall) { alert('⚠️ خدمة المكالمات غير متاحة الآن — حدّث الصفحة.'); return; }
      if (!SOC.phone()) { await SOC.ensurePhone({ title: '📞 مكالمة السائق', note: 'أكّد رقم هاتفك المستعمل في الطلب لربط المكالمة بطلبيتك بأمان.' }); }
      if (!SOC.phone()) return;
      SOC.startCall(null, { to_alias: 'ord:' + ID + ':driver', context: 'order', name: 'سائق الطلبية' });
    }
  }));
}

async function act(body, confirmText) {
  if (busy || (confirmText && !confirm(confirmText))) return;
  busy = true;
  try { const d = await api('track/update', { json: { id: ID, k: K, ...body } }); lastSig = ''; editing = false; draw(d.order); }
  catch (e) { alert('❌ ' + e.message); }
  busy = false;
}

function custPhone() { try { return localStorage.getItem('th_cust_phone') || ''; } catch (e) { return ''; } }
function drawCalc(o) {
  const c = $('calcCard'); if (!c) return;
  c.classList.remove('hide'); c.textContent = '';
  const price = Math.max(0, Math.round(Number(o.items_total) || 0));
  const qty0 = Math.max(1, Math.floor(Number(o.items_qty) || 1));
  c.append(el('h3', { textContent: '🧮 حاسبة الكمية وسعر التوصيل' }));
  c.append(el('div', { className: 'msg', textContent: 'سعر المشتريات × الكمية + 100 دج توصيل موحّد.' }));
  const priceIn = el('input', { type: 'number', min: 0, value: price });
  const qtyIn = el('input', { type: 'number', min: 1, max: 99, value: qty0 });
  const out = el('div', { className: 'line tot' });
  const paint = () => {
    const p = Math.max(0, Math.round(Number(priceIn.value) || 0));
    const q = Math.max(1, Math.floor(Number(qtyIn.value) || 1));
    out.textContent = '';
    out.append(el('span', { textContent: 'المبلغ المستحق' }), el('b', { textContent: money(p * q + 100) }));
  };
  priceIn.oninput = paint; qtyIn.oninput = paint; paint();
  c.append(line('سعر المشتريات', money(price)), el('label', { className: 'l', textContent: 'سعر المشتريات (دج)' }), priceIn,
    el('label', { className: 'l', textContent: 'الكمية' }), qtyIn,
    line('التوصيل الموحّد', '100 دج'), out);
}
let chatSig = '';
async function compressChatImage(file) {
  const bmp = await createImageBitmap(file);
  let w = bmp.width, h = bmp.height, max = 720;
  if (w > max || h > max) { const s = max / Math.max(w, h); w = Math.round(w * s); h = Math.round(h * s); }
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  let q = 0.72, data = '';
  for (let i = 0; i < 10; i++) {
    canvas.width = w; canvas.height = h; ctx.drawImage(bmp, 0, 0, w, h);
    data = canvas.toDataURL('image/jpeg', q);
    const bytes = Math.ceil((data.length - data.indexOf(',') - 1) * 3 / 4);
    if (bytes < 55 * 1024) return data;
    q -= 0.08;
    if (q < 0.32) { w = Math.max(240, Math.round(w * 0.8)); h = Math.max(240, Math.round(h * 0.8)); q = 0.58; }
  }
  return data;
}
function chatPhotoSrc(mid) {
  return API_ROOT + 'orders/chat/photo?id=' + encodeURIComponent(ID) + '&k=' + encodeURIComponent(K) + '&mid=' + mid + (custPhone() ? '&phone=' + encodeURIComponent(custPhone()) : '');
}
async function drawOrderChat(o) {
  const c = $('chatCard'); if (!c || !ID || !K) return;
  c.classList.remove('hide');
  if (!c.dataset.built) {
    c.dataset.built = '1';
    c.append(el('button', { type: 'button', className: 'btn big', style: 'width:100%;margin-bottom:8px;background:linear-gradient(135deg,#10b981,#059669);color:#fff', textContent: '💬 محادثة فورية مع السائق', onclick: () => { const t = $('chatTxt'); if (t) t.focus(); } }));
    c.append(el('h3', { textContent: '📷 مراسلة سريعة مع السائق' }));
    c.append(el('div', { className: 'msg', textContent: 'أرسل صورة الغرض المطلوب، أو استقبل صورة المنتج من المحل قبل الشراء.' }));
    const list = el('div', { id: 'chatList', style: 'max-height:240px;overflow:auto;margin:8px 0' });
    const txt = el('input', { id: 'chatTxt', maxLength: 400, placeholder: 'اكتب رسالة…' });
    const cam = el('input', { id: 'chatCam', type: 'file', accept: 'image/*', capture: 'environment', style: 'display:none' });
    const gal = el('input', { id: 'chatGal', type: 'file', accept: 'image/*', style: 'display:none' });
    const msg = el('div', { className: 'msg', id: 'chatMsg' });
    const send = async (image) => {
      msg.textContent = '';
      try {
        await api('orders/chat', { json: { id: ID, k: K, phone: custPhone(), body: txt.value, image: image || '' } });
        txt.value = ''; chatSig = ''; await refreshChat();
      } catch (e) { msg.textContent = '❌ ' + e.message; }
    };
    cam.onchange = async () => { if (cam.files[0]) { msg.textContent = '⏳ جارٍ ضغط الصورة…'; try { await send(await compressChatImage(cam.files[0])); } catch (e) { msg.textContent = '❌ تعذّر تجهيز الصورة'; } cam.value = ''; } };
    gal.onchange = async () => { if (gal.files[0]) { msg.textContent = '⏳ جارٍ ضغط الصورة…'; try { await send(await compressChatImage(gal.files[0])); } catch (e) { msg.textContent = '❌ تعذّر تجهيز الصورة'; } gal.value = ''; } };
    c.append(list, txt, el('div', { className: 'row', style: 'margin-top:8px' },
      el('button', { type: 'button', className: 'btn', textContent: '📷 كاميرا', onclick: () => cam.click() }),
      el('button', { type: 'button', className: 'btn grey', textContent: '🖼️ المعرض', onclick: () => gal.click() }),
      el('button', { type: 'button', className: 'btn green', textContent: 'إرسال', onclick: () => send('') })), cam, gal, msg);
  }
  refreshChat();
}
async function refreshChat() {
  const list = $('chatList'); if (!list || !ID || !K) return;
  try {
    const d = await api('orders/chat?id=' + encodeURIComponent(ID) + '&k=' + encodeURIComponent(K) + (custPhone() ? '&phone=' + encodeURIComponent(custPhone()) : ''));
    const sig = JSON.stringify(d.messages || []);
    if (sig === chatSig) return;
    chatSig = sig; list.textContent = '';
    (d.messages || []).forEach(m => {
      const row = el('div', { style: 'margin:6px 0;padding:8px;border-radius:10px;background:' + (m.sender === 'customer' ? 'rgba(212,175,55,.12)' : 'rgba(16,185,129,.12)') });
      row.append(el('b', { textContent: m.sender === 'customer' ? 'أنت' : 'السائق' }));
      if (m.body) row.append(el('div', { textContent: m.body }));
      if (m.has_image) row.append(el('img', { src: chatPhotoSrc(m.id), alt: 'صورة', style: 'max-width:100%;border-radius:8px;margin-top:6px' }));
      list.append(row);
    });
    if (!(d.messages || []).length) list.append(el('div', { className: 'msg', textContent: 'لا رسائل بعد — أرسل صورة أو رسالة للسائق.' }));
    list.scrollTop = list.scrollHeight;
  } catch (e) { }
}
function renderHistory(rows) {
  const box = $('histBox'); if (!box) return;
  box.classList.remove('hide'); box.textContent = '';
  box.append(el('h3', { textContent: '📚 سجل الطلبيات السابقة والمنتهية' }));
  if (!rows.length) { box.append(el('div', { className: 'msg', textContent: 'لا توجد طلبيات سابقة بعد.' })); return; }
  rows.forEach(o => {
    const card = el('div', { className: 'card', style: 'margin:8px 0' });
    const when = o.created_at ? new Date(o.created_at * 1000).toLocaleString('ar-DZ') : '';
    card.append(el('div', { className: 'row' }, el('b', { textContent: o.code + ' — ' + (SERVICES[o.service] || o.service) }), el('span', { className: 'badge s-' + o.status, textContent: (o.status === 'delivered' || o.status === 'cancelled') ? 'لقد انتهت' : (STATUS_AR[o.status] || o.status) })));
    if (when) card.append(el('div', { className: 'msg', textContent: when }));
    if (o.note) card.append(el('div', { textContent: '🛍 ' + o.note }));
    card.append(line('السعر', money(o.total)));
    card.append(el('button', { type: 'button', className: 'btn', textContent: 'عرض التفاصيل', onclick: () => { ID = o.code; K = o.k || ''; lastSig = ''; load(); } }));
    box.append(card);
  });
}
async function bootHistory() {
  const phone = custPhone();
  if (!phone) { $('verify').classList.remove('hide'); $('vid').value = ID; return; }
  try {
    const d = await api('orders/my-history?phone=' + encodeURIComponent(phone));
    $('verify').classList.add('hide');
    if (d.active) { ID = d.active.code; K = d.active.k || ''; await load(); }
    else { $('view').classList.add('hide'); $('err').classList.add('hide'); }
    renderHistory(d.history || []);
    if (!d.active && !(d.history || []).length) {
      $('err').textContent = 'لا توجد طلبيات على حسابك بعد. يمكنك إدخال رمز الطلب إن وصلك رابط تتبّع.';
      $('err').classList.remove('hide');
      $('verify').classList.remove('hide');
    }
  } catch (e) {
    $('verify').classList.remove('hide'); $('vid').value = ID;
    $('err').textContent = e.message; $('err').classList.remove('hide');
  }
}
if (ID && K) load().then(() => { if (custPhone()) api('orders/my-history?phone=' + encodeURIComponent(custPhone())).then(d => renderHistory((d.history || []).concat(d.active && d.active.code !== ID ? [d.active] : []))).catch(() => { }); }); else bootHistory();
setInterval(() => { if (K && !document.hidden && !busy) { load(); refreshChat(); } }, 10000);
