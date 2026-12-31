// ===== صفحة الطلب =====
let CFGD = null, service = 'delivery', pickupP, dropP, photoBlob = null, placeBlob = null, lastLookup = '';
// 🛵🚖 منطقة التسعيرة الموحّدة: 'local' (داخل ثنية الحد) أو 'far' (منطقة/مسافة بعيدة) — تُضبط من لوحة الإدارة
let zone = 'local';
// 🛵🚖 سعر المنطقة الثابت الذي حدّده المدير (لا حساب مسافة) لخدمات التوصيل/الطرود/الطاكسي
function zoneFee(S) { return Math.max(0, Math.floor(Number(zone === 'far' ? S.far_fee_dzd : S.local_fee_dzd) || (zone === 'far' ? 200 : 100))); }
const ZONE_SERVICES = ['delivery', 'parcel', 'taxi'];

const LAYOUT = {
  delivery: { pickup: false, dropT: '📍 موقع التسليم (موقعك)', note: '📝 ما الذي تريد طلبه؟', ph: 'اكتب طلبك بالتفصيل (المنتجات، الكميات...)' },
  parcel: { pickup: true, pickupT: '📍 نقطة الاستلام (من أين نأخذ الطرد؟)', dropT: '🏁 نقطة التسليم (أين نوصل الطرد؟)', note: '📝 وصف الطرد', ph: 'ما هو الطرد؟ اسم المستلم وهاتفه...' },
  taxi: { pickup: true, pickupT: '📍 نقطة الانطلاق (أين أنت؟)', dropT: '🏁 الوجهة (إلى أين؟)', note: '📝 ملاحظات للسائق', ph: 'مثال: عندي حقائب / أنتظر أمام...' },
  seat: { pickup: true, pickupT: '📍 نقطة الانطلاق (أين أنت؟)', dropT: '🏁 الوجهة (إلى أين؟)', note: '📝 ملاحظات', ph: 'اكتب ملاحظتك للسائق هنا (اختياري)...' }
};
const primary = () => service === 'delivery' ? dropP : pickupP;

// 🛵🚖 التبويبان الكبيران (فصل تام): التوصيل السريع مقابل الطاكسي المحلي
const BIG_SVC = [
  { k: 'delivery', ic: '🛵', t: 'طلب توصيل أغراض / مشتريات', s: 'نجلب من المحل ونوصل لبابك' },
  { k: 'taxi', ic: '🚖', t: 'طلب طاكسي محلي', s: 'تنقّل في ثنية الحد' }
];
// 📦💺 الخدمات الأخرى تبقى متوفرة كأزرار ثانوية خفيفة
const OTHER_SVC = ['parcel', 'seat'];

function buildServiceTabs() {
  const box = $('svc'), other = $('svcOther');
  BIG_SVC.forEach(o => {
    const b = el('button', { type: 'button', className: 'bigtab' },
      el('span', { className: 'ic', textContent: o.ic }),
      el('span', { textContent: o.t }),
      el('small', { textContent: o.s }));
    b.dataset.s = o.k; b.onclick = () => setService(o.k); box.append(b);
  });
  OTHER_SVC.forEach(k => { const b = el('button', { type: 'button', textContent: SERVICES[k] }); b.dataset.s = k; b.onclick = () => setService(k); other.append(b); });
}
function setService(s) {
  const prevPrimary = primary(); service = s;
  document.querySelectorAll('#svc button,#svcOther button').forEach(b => b.classList.toggle('on', b.dataset.s === s));
  const L = LAYOUT[s];
  $('pickupBox').classList.toggle('hide', !L.pickup);
  if (L.pickup) pickupP.setTitle(L.pickupT);
  dropP.setTitle(L.dropT);
  $('shopRow').classList.toggle('hide', s !== 'delivery');
  $('itemsRow').classList.toggle('hide', s !== 'delivery');
  $('seatRow').classList.toggle('hide', s !== 'seat' && s !== 'taxi');
  $('seatsL').textContent = s === 'taxi' ? '👥 عدد الركاب' : '💺 عدد المقاعد';
  // 🛵🚖 بطاقة التسعيرة الموحّدة: تظهر لخدمات التسعيرة (توصيل/طرود/طاكسي) فقط
  $('zoneCard').classList.toggle('hide', !ZONE_SERVICES.includes(s));
  // 📸 الوصفة الطبية: تظهر فقط في تبويب 🛵 طلب توصيل أغراض، وتختفي تماماً في الطاكسي وبقية الخدمات
  $('ordBox').classList.toggle('hide', s !== 'delivery');
  if (s === 'seat') loadNight(); else $('nightBox').classList.add('hide');
  $('noteL').textContent = L.note; $('note').placeholder = L.ph;
  // نقل موقع الزبون الأساسي بين الأقسام إن كان محدداً
  const np = primary();
  if (prevPrimary !== np && prevPrimary.isSet() && !np.isSet()) { const st = prevPrimary.st; np.apply(st.lat, st.lng, st.src === 'hood' ? 'hood' : 'pin', st.hood_id); prevPrimary.clear(); }
  setTimeout(() => { pickupP.refresh(); dropP.refresh(); }, 50);
  syncMode();
  render();
}

function quote() {
  const S = CFGD.settings, L = LAYOUT[service];
  if (!dropP.isSet() || (L.pickup && !pickupP.isSet())) return null;
  const seats = Number($('seats').value) || 1, items = service === 'delivery' ? Math.max(0, Math.floor(Number($('items').value) || 0)) : 0;
  // 🛵🚖 خدمات التسعيرة الموحّدة (توصيل/طرود/طاكسي): سعر المنطقة الثابت من الإدارة (لا حساب مسافة)
  const fee_base = ZONE_SERVICES.includes(service)
    ? zoneFee(S)
    : calcBaseFee(S, service, L.pickup ? pickupP.resolved() : null, dropP.resolved(), seats);
  return { ...calcTotals({ service, items_total: items, fee_base, fee_override: null }, S), items, fee_base };
}
// مزامنة أرقام التسعيرة المعروضة في بطاقة خيارات المنطقة مع إعدادات المدير
function syncZoneLabels() {
  if (!CFGD) return;
  const S = CFGD.settings, lf = Math.max(0, Math.floor(Number(S.local_fee_dzd) || 100)), ff = Math.max(0, Math.floor(Number(S.far_fee_dzd) || 200));
  $('zLocal').textContent = money(lf); $('zFar').textContent = money(ff);
}
function render() {
  const p = $('price'), q = quote(), S = CFGD.settings;
  p.textContent = '';
  p.append(el('h3', { textContent: '💰 تفاصيل السعر' }));
  if (!q) { p.append(el('div', { className: 'msg', textContent: 'حدّد الموقع لحساب السعر تلقائياً' })); return; }
  const line = (a, b, c = '') => el('div', { className: 'line ' + c }, el('span', { textContent: a }), el('span', { textContent: b }));
  if (service === 'delivery') p.append(line('المنتجات', money(q.items)));
  // 🛵🚖 توضيح نوع الوجهة بجانب السعر ليعرف الزبون أساس التسعيرة (داخل المدينة / منطقة بعيدة)
  const zt = zone === 'far' ? '🗺️ منطقة / مسافة بعيدة' : '🏙️ داخل ثنية الحد';
  const feeLabel = ZONE_SERVICES.includes(service) ? (service === 'taxi' ? `الأجرة (${zt})` : `التوصيل (${zt})`) : 'الأجرة';
  p.append(line(feeLabel, q.free ? '0 دج (مجاني)' : money(q.fee)));
  p.append(line('الإجمالي', money(q.total), 'tot'));
  // 🤝 واجهة العمولة: توضيح عمولة خدمة المنصة على الطلبية (وضع مدفوع)
  if (!Number(S.free_mode) && Number(S.driver_commission_dzd) > 0)
    p.append(el('div', { className: 'tip', textContent: `🤝 عمولة خدمة المنصة على الطلبية: ${money(S.driver_commission_dzd)} (يتحمّلها السائق — لا تُضاف على مبلغك)` }));
  if (q.free) p.append(el('div', { className: 'promo', textContent: '🎉 مبروك! حصلت على توصيل مجاني لطلبك' }));
  else if (service === 'delivery' && S.free_delivery_threshold > 0)
    p.append(el('div', { className: 'tip', textContent: `🚚 التوصيل مجاني عند تجاوز مشترياتك ${money(S.free_delivery_threshold)}` + (q.items > 0 ? ` — بقي ${money(S.free_delivery_threshold - q.items)}` : '') }));
  if (service === 'delivery') p.append(el('div', { className: 'msg', style: 'font-size:13px', textContent: 'السعر النهائي لمشترياتك يؤكده السائق عند الشراء.' }));
}

// 🛵🚖 مستمع خيارات التسعيرة: يحدّث السعر المعروض فوراً ويُظهر/يخفي حقل اسم المنطقة البعيدة
function setZone(z) {
  zone = (z === 'far') ? 'far' : 'local';
  document.querySelectorAll('input[name="thzone"]').forEach(r => { r.checked = (r.value === zone); });
  $('farNameWrap').classList.toggle('hide', zone !== 'far');
  render();
}

// ===== سجل الزبائن: تعبئة تلقائية =====
async function lookup() {
  const ph = normPhone($('phone').value);
  if (!ph || ph === lastLookup) return;
  lastLookup = ph;
  try {
    const c = await api('customer?phone=' + ph);
    if (!c.found) { $('crm').textContent = ''; return; }
    if (!$('name').value.trim()) $('name').value = c.name;
    const pp = primary();
    if (!pp.isSet()) pp.fill(c);
    $('crm').textContent = `👋 أهلاً بعودتك ${c.name} — تم ملء بياناتك، يمكنك تعديلها إذا غيّرت مكانك`;
    render();
  } catch (e) { /* التعبئة اختيارية */ }
}

// ===== الصورة =====
$('pic').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    photoBlob = await compressImage(f);
    $('prev').src = URL.createObjectURL(photoBlob); $('prev').classList.remove('hide'); $('rmPic').classList.remove('hide');
  } catch (er) { $('err').textContent = er.message; $('pic').value = ''; }
};
$('rmPic').onclick = () => { photoBlob = null; $('pic').value = ''; $('prev').classList.add('hide'); $('rmPic').classList.add('hide'); };

// 📷 صورة المكان الذي يتواجد فيه الزبون (تُرسل مع إحداثيات GPS ضمن بيانات الطلب)
$('placePic').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    placeBlob = await compressImage(f);
    $('placePrev').src = URL.createObjectURL(placeBlob); $('placePrev').classList.remove('hide'); $('rmPlacePic').classList.remove('hide');
  } catch (er) { $('err').textContent = er.message; $('placePic').value = ''; }
};
$('rmPlacePic').onclick = () => { placeBlob = null; $('placePic').value = ''; $('placePrev').classList.add('hide'); $('rmPlacePic').classList.add('hide'); };

// 📍 رسالة تثبيت الموقع البارزة (تظهر فور تحديد الموقع أو إرسال الطلب)
function showLocPinned() { const b = $('locPinned'); if (b) b.classList.remove('hide'); }

// ===== 📡 الرادار الذكي / ✍️ الطلب اليدوي =====
const MODE_SERVICES = ['delivery', 'taxi'];   // الطاكسي المحلي + التوصيل السريع
let orderMode = 'manual', chosenDriverId = null, radarTimer = null, radarDrivers = [];

const modeSupported = () => MODE_SERVICES.includes(service);
// موقع الزبون المرجعي للرادار: في التوصيل = موقع التسليم · في الطاكسي = نقطة الانطلاق
function radarLoc() { const p = primary(); return p && p.isSet() ? p.resolved() : null; }
function fmtDist(m) { return m < 1000 ? (m + ' م') : ((m / 1000).toFixed(m < 10000 ? 2 : 1) + ' كم'); }

function syncMode() {
  const box = $('modeBox');
  if (!modeSupported()) { box.classList.add('hide'); stopRadar(); return; }
  box.classList.remove('hide');
  setMode(orderMode);
}
function setMode(mode) {
  orderMode = (mode === 'radar') ? 'radar' : 'manual'; chosenDriverId = null;
  document.querySelectorAll('#modeBox .modeBtn').forEach(b => b.classList.toggle('on', b.dataset.mode === orderMode));
  $('modeHint').textContent = orderMode === 'radar'
    ? '📡 نبحث عن أقرب سائق/طاكسي متصل إليك ونرتّبهم بالمسافة — اضغط على من تريده فتُرسل الطلبية له فوراً.'
    : '✍️ املأ بياناتك ومكان الانطلاق والوصول ثم اضغط إرسال الطلب (يصل للإدارة/السائقين بالطريقة العادية).';
  if (orderMode === 'radar') { $('radarWrap').classList.remove('hide'); startRadar(); }
  else { $('radarWrap').classList.add('hide'); clearRadar(); stopRadar(); }
}
function stopRadar() { if (radarTimer) { clearInterval(radarTimer); radarTimer = null; } }
// تصفير مكوّنات الرادار البصري (النقاط + عدّاد المسافة + القائمة)
function clearRadar() {
  $('radarList').textContent = ''; $('radarDots').textContent = ''; $('radarDist').textContent = '—';
}

async function startRadar() {
  await refreshRadar();
  stopRadar();
  radarTimer = setInterval(refreshRadar, 8000);   // تحديث تلقائي كل 8 ثوانٍ
}
async function refreshRadar() {
  if (orderMode !== 'radar' || !modeSupported()) return;
  const msg = $('radarMsg'), loc = radarLoc();
  if (!loc || loc.lat == null) { clearRadar(); msg.className = 'msg err'; msg.textContent = '📍 حدّد موقعك أولاً (GPS أو اختر حيّك) ليعمل الرادار.'; return; }
  try {
    const d = await api(`radar/drivers?lat=${loc.lat}&lng=${loc.lng}&service=${service}`);
    drawRadar(d.drivers || []);
  } catch (e) { msg.className = 'msg err'; msg.textContent = '❌ ' + e.message; }
}
function drawRadar(drivers) {
  radarDrivers = drivers;
  const list = $('radarList'), msg = $('radarMsg'), dots = $('radarDots'), distTxt = $('radarDist');
  list.textContent = ''; dots.textContent = '';
  if (!drivers.length) {
    distTxt.textContent = '—';
    msg.className = 'msg'; msg.textContent = '🔍 لا يوجد سائق/طاكسي متصل الآن — جرّب الطلب اليدوي أو أعد المحاولة بعد قليل.';
    return;
  }
  const loc = radarLoc(), far = Math.max(drivers[drivers.length - 1].distance_m, 1);
  distTxt.textContent = fmtDist(drivers[0].distance_m);      // 💡 عدّاد أقرب مسافة في قلب الرادار
  msg.className = 'msg ok'; msg.textContent = `📡 وجدنا ${drivers.length} قريبين منك — من الأقرب:`;
  drivers.forEach((dr, i) => {
    // 📍 نقطة مضيئة تمثّل موقع السائق/الطاكسي باتجاهه ومسافته النسبية على الرادار
    if (loc && loc.lat != null && dr.lat != null && dr.lng != null) {
      const ang = Math.atan2(dr.lat - loc.lat, dr.lng - loc.lng);
      const rad = 0.16 + 0.34 * Math.min(1, dr.distance_m / far);
      const dot = el('div', { className: 'radar-dotp' });
      dot.style.left = (50 + Math.cos(ang) * rad * 50).toFixed(1) + '%';
      dot.style.top = (50 - Math.sin(ang) * rad * 50).toFixed(1) + '%';
      dots.append(dot);
    }
    const item = el('div', { className: 'radar-item' + (chosenDriverId === dr.id ? ' sel' : ''), title: 'اضغط لإرسال طلبك له فوراً' });
    item.append(el('span', { textContent: `${i + 1}. ${dr.service === 'taxi' ? '🚕' : '🛵'} ${dr.name}` }),
      el('span', { className: 'dist', textContent: fmtDist(dr.distance_m) }));
    // ⭐ إضافة السائق إلى «سائقيني المفضّلين» (قائمة خاصة لكل زبون)
    const star = el('button', { type: 'button', className: 'radar-fav', title: '⭐ أضِف إلى سائقيني المفضّلين', textContent: '⭐' });
    star.onclick = e => { e.stopPropagation(); addFavDriver(dr, star); };
    item.append(star);
    item.onclick = () => sendToDriver(dr);
    list.append(item);
  });
}
// ⭐ إضافة سائق إلى قائمة الزبون المفضّلين (تُعرض في شريط «⭐ سائقيني المفضّلين» أعلى الصفحة)
async function addFavDriver(dr, btn) {
  const ph = normPhone($('phone').value);
  if (!ph) { alert('📞 اكتب رقم هاتفك أولاً لإضافة السائق إلى مفضّلتك.'); return; }
  btn.disabled = true;
  try {
    await api('favorites/add', { json: { role: 'customer', phone: ph, name: $('name').value.trim(), peer_kind: 'driver', driver_id: dr.id } });
    btn.textContent = '✔️';
    alert('⭐ تم إضافة ' + dr.name + ' إلى «سائقيني المفضّلين».');
    if (window.__loadFavDrivers) window.__loadFavDrivers();
  } catch (e) { alert('❌ ' + e.message); btn.disabled = false; }
}
async function sendToDriver(dr) {
  if (!confirm(`إرسال طلبك فوراً إلى: ${dr.name} (يبعد ${fmtDist(dr.distance_m)})؟`)) return;
  chosenDriverId = dr.id; drawRadar(radarDrivers);
  await submit();
}

// ===== الإرسال =====
async function submit() {
  const err = $('err'); err.textContent = '';
  const L = LAYOUT[service], ph = normPhone($('phone').value), name = $('name').value.trim();
  if (!ph) return err.textContent = 'اكتب رقم هاتف صحيح (مثال 05XXXXXXXX)';
  if (name.length < 2) return err.textContent = 'اكتب اسمك';
  if (!dropP.isSet()) return err.textContent = L.pickup ? 'حدّد نقطة التسليم / الوجهة' : 'حدّد موقعك: GPS أو اختر حيّك';
  if (L.pickup && !pickupP.isSet()) return err.textContent = 'حدّد نقطة الاستلام / الانطلاق';
  if (service === 'delivery' && !$('note').value.trim() && !photoBlob) return err.textContent = 'اكتب طلبك أو أرفق صورة';
  const data = { service, phone: ph, name, note: $('note').value.trim(), drop: dropP.payload() };
  if (L.pickup) data.pickup = pickupP.payload();
  else if (service === 'delivery' && pickupP.isSet()) data.pickup = pickupP.payload(); // 🛵 الوضع المجاني: موقع استلام البضاعة من المحل
  if (service === 'delivery') { data.items_total = Math.max(0, Math.floor(Number($('items').value) || 0)); data.pickup_label = $('shop').value.trim(); }
  if (service === 'seat' || service === 'taxi') data.seats = Number($('seats').value);
  // 🛵🚖 منطقة التسعيرة المختارة (داخل المدينة / منطقة بعيدة) + اسم المنطقة البعيدة إن وُجد
  if (ZONE_SERVICES.includes(service)) { data.zone = zone; const zn = $('farName').value.trim(); if (zone === 'far' && zn) data.zone_label = zn; }
  // 📡 الرادار الذكي: إسناد الطلبية فوراً للسائق/الطاكسي الذي اختاره الزبون من دائرة الأقرب
  if (orderMode === 'radar' && chosenDriverId) data.driver_id = chosenDriverId;
  const fd = new FormData(); fd.append('data', JSON.stringify(data));
  if (photoBlob) fd.append('photo', photoBlob, 'photo.jpg');
  if (placeBlob) fd.append('place_photo', placeBlob, 'place.jpg');
  const btn = $('send'); btn.disabled = true; btn.textContent = '⏳ جاري الإرسال...';
  try {
    const r = await api('order', { body: fd });
    try { localStorage.setItem('th_last', JSON.stringify({ code: r.code, k: r.k })); } catch { }
    stopRadar();
    success(r);
  } catch (e) { err.textContent = '❌ ' + e.message; }
  btn.disabled = false; btn.textContent = '✅ إرسال الطلب';
}
$('send').onclick = submit;
function success(r) {
  const d = $('done'); d.textContent = '';
  showLocPinned();   // 📍 تنبيه بارز: تم تثبيت الموقع
  const link = location.origin + '/track?id=' + r.code + '&k=' + r.k;
  d.append(el('h3', { textContent: '🎉 تم استلام طلبك' }),
    el('div', { style: 'margin:10px 0;padding:14px;border-radius:14px;text-align:center;font-weight:800;font-size:15px;line-height:1.7;color:#062b1b;background:linear-gradient(135deg,#f6e27a,#d4af37)', textContent: 'تم تسجيل طلبيتك بنجاح! ادخل الآن إلى قسم (تتبع الآن) لمتابعة المندوب خطوة بخطوة' }),
    el('a', { className: 'btn green big', href: '/track.html', textContent: '📍 تتبع الآن' }),
    el('div', { style: 'margin:10px 0;padding:14px;border-radius:14px;text-align:center;font-weight:800;font-size:15px;line-height:1.6;color:#062b1b;background:linear-gradient(135deg,#34d399,#059669)', textContent: '📍 تم تثبيت موقعك بنجاح! من فضلك ابقَ في مكانك ولا تتحرك حتى يصلك السائق.' }),
    el('div', { className: 'msg', textContent: 'رقم طلبك: ' + r.code }),
    el('div', { className: 'line' }, el('span', { textContent: 'الإجمالي' }), el('b', { textContent: r.free_delivery ? money(r.total) + ' (توصيل مجاني 🎉)' : money(r.total) })),
    el('p', { textContent: 'احتفظ برابط التتبع لمتابعة حالة طلبك وتعديله أو إلغائه قبل المراجعة.' }),
    el('a', { className: 'btn green big', href: link, textContent: '📍 تتبع طلبي' }),
    el('button', { type: 'button', className: 'btn grey big', style: 'margin-top:8px', textContent: '📋 نسخ رابط التتبع', onclick: async e => { try { await navigator.clipboard.writeText(link); e.target.textContent = '✔ تم النسخ'; } catch { prompt('انسخ الرابط', link); } } }),
    el('button', { type: 'button', className: 'btn blue big', style: 'margin-top:8px', textContent: '➕ طلب جديد', onclick: () => location.reload() }));
  d.classList.remove('hide'); $('formBox').classList.add('hide'); scrollTo(0, 0);
}

// ===== البدء =====
(async function init() {
  try { if (localStorage.getItem('th_last')) { const l = JSON.parse(localStorage.getItem('th_last')); $('lastLink').href = `/track?id=${l.code}&k=${l.k}`; $('lastLink').classList.remove('hide'); } } catch { }
  try { CFGD = await api('config'); } catch (e) { $('formBox').textContent = '❌ ' + e.message; return; }
  const center = { lat: CFGD.settings.center_lat, lng: CFGD.settings.center_lng }, hoods = CFGD.neighborhoods;
  const onLoc = () => { if (primary().isSet()) showLocPinned(); render(); if (orderMode === 'radar' && modeSupported()) refreshRadar(); };
  pickupP = new LocPicker($('pickupBox'), { title: '', hoods, center, onChange: onLoc });
  dropP = new LocPicker($('dropBox'), { title: '', hoods, center, onChange: onLoc });
  loadAvailability($('avail'));
  buildServiceTabs();
  // 🛵🚖 ضبط أرقام التسعيرة من إعدادات المدير + ربط خيارات المنطقة (داخل المدينة / منطقة بعيدة)
  syncZoneLabels(); setZone('local');
  document.querySelectorAll('input[name="thzone"]').forEach(r => r.addEventListener('change', () => setZone(r.value)));
  $('farName').addEventListener('input', render);
  document.querySelectorAll('#modeBox .modeBtn').forEach(b => b.onclick = () => setMode(b.dataset.mode));
  const qp = new URLSearchParams(location.search);
  const q = qp.get('s'); setService(SERVICES[q] ? q : 'delivery');
  // 🛵 تعبئة تلقائية عند القدوم من بطاقة المحل/السوق (زرّ التوصيل لباب المنزل في الوضع المجاني):
  //    اسم المحل + موقعه → مكان استلام البضاعة · اسم السلعة → تفاصيل الطلب
  const shopQ = (qp.get('shop') || '').trim();
  if (shopQ) $('shop').value = shopQ;
  const itemQ = (qp.get('item') || '').trim();
  if (itemQ && !$('note').value.trim()) $('note').value = itemQ;
  const pLat = qp.get('pickup_lat'), pLng = qp.get('pickup_lng');
  if (pLat != null && pLng != null && service === 'delivery') {
    const la = Number(pLat), ln = Number(pLng);
    if (Number.isFinite(la) && Number.isFinite(ln)) { setService('delivery'); try { pickupP.apply(la, ln, 'pin'); } catch { } }
  }
  ['items', 'seats'].forEach(i => $(i).addEventListener('input', render));
  $('phone').addEventListener('input', () => { if (normPhone($('phone').value) && $('phone').value.replace(/\D/g, '').length >= 10) lookup(); });
  $('phone').addEventListener('blur', lookup);
  render();
})();

// ===== مسارات الليل (من حي ← إلى حي) داخل قسم حجز المقعد =====
// تُعرض فقط داخل نافذة 20:00–07:00 (يقررها الخادم). لا أسماء ولا هواتف تظهر هنا.
async function loadNight() {
  const box = $('nightBox');
  let d;
  try { d = await api('night-pools'); } catch { box.classList.add('hide'); return; }
  if (!d.is_night_window) { box.classList.add('hide'); return; }
  box.textContent = ''; box.classList.remove('hide');
  box.append(el('h3', { textContent: '🌙 مسارات الليل (تجميع ركاب)' }));
  if (!d.pools.length) { box.append(el('div', { className: 'msg', textContent: 'لا توجد مجموعات ليلية مفتوحة الآن' })); return; }
  d.pools.forEach(p => {
    const left = Math.max(0, Math.floor((p.expires_at - Date.now() / 1000) / 60));
    const card = el('div', { className: 'pool' },
      el('div', { className: 'route', textContent: `من ${p.from_name} ← إلى ${p.to_name}` }),
      el('div', { className: 'kv2', textContent: '📍 نقطة التجمع: ' + p.pickup_label }),
      el('div', { className: 'kv2', textContent: '💰 سعر المقعد: ' + money(p.seat_price) }),
      el('div', { className: 'kv2', textContent: `💺 المقاعد المتبقية: ${p.remaining_seats}` }),
      el('div', { className: 'kv2', textContent: `⏳ المهلة: حتى ${clock(p.expires_at)} (بعد ${left} دقيقة)` }));
    const form = el('div', { className: 'hide', style: 'margin-top:8px' });
    const nm = el('input', { placeholder: 'الاسم واللقب', value: $('name').value }), ph = el('input', { type: 'tel', inputmode: 'numeric', placeholder: '05XXXXXXXX', value: $('phone').value });
    const sc = el('select', {}, ...Array.from({ length: Math.min(4, p.remaining_seats) }, (_, i) => el('option', { value: i + 1, textContent: (i + 1) + ' مقعد' })));
    const msg = el('div', { className: 'msg' }), go = el('button', { type: 'button', className: 'btn green big', textContent: '✅ إرسال طلب الحجز' });
    go.onclick = async () => {
      msg.className = 'msg'; msg.textContent = '';
      if (!normPhone(ph.value)) { msg.className = 'msg err'; msg.textContent = 'اكتب رقم هاتف صحيح'; return; }
      go.disabled = true;
      try { const r = await api(`night-pools/${p.id}/book`, { json: { name: nm.value, phone: normPhone(ph.value), seats: Number(sc.value) } }); msg.textContent = '✔ ' + r.message; form.querySelectorAll('input,select,button').forEach(x => x.disabled = true); }
      catch (e) { msg.className = 'msg err'; msg.textContent = '❌ ' + e.message; go.disabled = false; }
    };
    form.append(nm, ph, sc, go, msg);
    card.append(el('button', { type: 'button', className: 'btn sm blue', style: 'margin-top:6px', textContent: '💺 احجز مقعداً', onclick: () => form.classList.toggle('hide') }), form);
    box.append(card);
  });
  box.append(el('div', { className: 'msg', style: 'font-size:12px', textContent: 'المقعد لا يُحتسب إلا بعد تأكيد المدير لطلبك عبر الهاتف.' }));
}
