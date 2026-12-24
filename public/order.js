// ===== صفحة الطلب =====
let CFGD = null, service = 'delivery', pickupP, dropP, photoBlob = null, lastLookup = '';

const LAYOUT = {
  delivery: { pickup: false, dropT: '📍 موقع التسليم (موقعك)', note: '📝 ما الذي تريد طلبه؟', ph: 'اكتب طلبك بالتفصيل (المنتجات، الكميات...)' },
  parcel: { pickup: true, pickupT: '📍 نقطة الاستلام (من أين نأخذ الطرد؟)', dropT: '🏁 نقطة التسليم (أين نوصل الطرد؟)', note: '📝 وصف الطرد', ph: 'ما هو الطرد؟ اسم المستلم وهاتفه...' },
  taxi: { pickup: true, pickupT: '📍 نقطة الانطلاق (أين أنت؟)', dropT: '🏁 الوجهة (إلى أين؟)', note: '📝 ملاحظات للسائق', ph: 'مثال: عندي حقائب / أنتظر أمام...' },
  seat: { pickup: true, pickupT: '📍 نقطة الانطلاق (أين أنت؟)', dropT: '🏁 الوجهة (إلى أين؟)', note: '📝 ملاحظات', ph: 'اكتب ملاحظتك للسائق هنا (اختياري)...' }
};
const primary = () => service === 'delivery' ? dropP : pickupP;

function buildServiceTabs() {
  const box = $('svc');
  Object.keys(SERVICES).forEach(k => { const b = el('button', { type: 'button', textContent: SERVICES[k], onclick: () => setService(k) }); b.dataset.s = k; box.append(b); });
}
function setService(s) {
  const prevPrimary = primary(); service = s;
  document.querySelectorAll('#svc button').forEach(b => b.classList.toggle('on', b.dataset.s === s));
  const L = LAYOUT[s];
  $('pickupBox').classList.toggle('hide', !L.pickup);
  if (L.pickup) pickupP.setTitle(L.pickupT);
  dropP.setTitle(L.dropT);
  $('shopRow').classList.toggle('hide', s !== 'delivery');
  $('itemsRow').classList.toggle('hide', s !== 'delivery');
  $('seatRow').classList.toggle('hide', s !== 'seat');
  if (s === 'seat') loadNight(); else $('nightBox').classList.add('hide');
  $('noteL').textContent = L.note; $('note').placeholder = L.ph;
  // نقل موقع الزبون الأساسي بين الأقسام إن كان محدداً
  const np = primary();
  if (prevPrimary !== np && prevPrimary.isSet() && !np.isSet()) { const st = prevPrimary.st; np.apply(st.lat, st.lng, st.src === 'hood' ? 'hood' : 'pin', st.hood_id); prevPrimary.clear(); }
  setTimeout(() => { pickupP.refresh(); dropP.refresh(); }, 50);
  render();
}

function quote() {
  const S = CFGD.settings, L = LAYOUT[service];
  if (!dropP.isSet() || (L.pickup && !pickupP.isSet())) return null;
  const seats = Number($('seats').value) || 1, items = service === 'delivery' ? Math.max(0, Math.floor(Number($('items').value) || 0)) : 0;
  const fee_base = calcBaseFee(S, service, L.pickup ? pickupP.resolved() : null, dropP.resolved(), seats);
  return { ...calcTotals({ service, items_total: items, fee_base, fee_override: null }, S), items, fee_base };
}
function render() {
  const p = $('price'), q = quote(), S = CFGD.settings;
  p.textContent = '';
  p.append(el('h3', { textContent: '💰 تفاصيل السعر' }));
  if (!q) { p.append(el('div', { className: 'msg', textContent: 'حدّد الموقع لحساب السعر تلقائياً' })); return; }
  const line = (a, b, c = '') => el('div', { className: 'line ' + c }, el('span', { textContent: a }), el('span', { textContent: b }));
  if (service === 'delivery') p.append(line('المنتجات', money(q.items)));
  p.append(line(service === 'delivery' || service === 'parcel' ? 'التوصيل' : 'الأجرة', q.free ? '0 دج (مجاني)' : money(q.fee)));
  p.append(line('الإجمالي', money(q.total), 'tot'));
  if (q.free) p.append(el('div', { className: 'promo', textContent: '🎉 مبروك! حصلت على توصيل مجاني لطلبك' }));
  else if (service === 'delivery' && S.free_delivery_threshold > 0)
    p.append(el('div', { className: 'tip', textContent: `🚚 التوصيل مجاني عند تجاوز مشترياتك ${money(S.free_delivery_threshold)}` + (q.items > 0 ? ` — بقي ${money(S.free_delivery_threshold - q.items)}` : '') }));
  if (service === 'delivery') p.append(el('div', { className: 'msg', style: 'font-size:13px', textContent: 'السعر النهائي لمشترياتك يؤكده السائق عند الشراء.' }));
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

// ===== الإرسال =====
$('send').onclick = async () => {
  const err = $('err'); err.textContent = '';
  const L = LAYOUT[service], ph = normPhone($('phone').value), name = $('name').value.trim();
  if (!ph) return err.textContent = 'اكتب رقم هاتف صحيح (مثال 05XXXXXXXX)';
  if (name.length < 2) return err.textContent = 'اكتب اسمك';
  if (!dropP.isSet()) return err.textContent = L.pickup ? 'حدّد نقطة التسليم / الوجهة' : 'حدّد موقعك: GPS أو اختر حيّك';
  if (L.pickup && !pickupP.isSet()) return err.textContent = 'حدّد نقطة الاستلام / الانطلاق';
  if (service === 'delivery' && !$('note').value.trim() && !photoBlob) return err.textContent = 'اكتب طلبك أو أرفق صورة';
  const data = { service, phone: ph, name, note: $('note').value.trim(), drop: dropP.payload() };
  if (L.pickup) data.pickup = pickupP.payload();
  if (service === 'delivery') { data.items_total = Math.max(0, Math.floor(Number($('items').value) || 0)); data.pickup_label = $('shop').value.trim(); }
  if (service === 'seat') data.seats = Number($('seats').value);
  const fd = new FormData(); fd.append('data', JSON.stringify(data));
  if (photoBlob) fd.append('photo', photoBlob, 'photo.jpg');
  const btn = $('send'); btn.disabled = true; btn.textContent = '⏳ جاري الإرسال...';
  try {
    const r = await api('order', { body: fd });
    try { localStorage.setItem('th_last', JSON.stringify({ code: r.code, k: r.k })); } catch { }
    success(r);
  } catch (e) { err.textContent = '❌ ' + e.message; }
  btn.disabled = false; btn.textContent = '✅ إرسال الطلب';
};
function success(r) {
  const d = $('done'); d.textContent = '';
  const link = location.origin + '/track?id=' + r.code + '&k=' + r.k;
  d.append(el('h3', { textContent: '🎉 تم استلام طلبك' }),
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
  pickupP = new LocPicker($('pickupBox'), { title: '', hoods, center, onChange: render });
  dropP = new LocPicker($('dropBox'), { title: '', hoods, center, onChange: render });
  loadAvailability($('avail'));
  buildServiceTabs();
  const q = new URLSearchParams(location.search).get('s'); setService(SERVICES[q] ? q : 'delivery');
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
