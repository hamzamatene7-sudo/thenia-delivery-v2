/* =====================================================================
   Theniet Go — المنظومة التفاعلية المشتركة
   ❤️ متابعة المحلات + 🎬 الستوريات (24h) + ❤️ جادور + 🔔 إشعارات فورية
   تُستعمل في: index.html · shops.html (وبوابة التاجر partner.html)
   ===================================================================== */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const api = (p, o) => (window.api ? window.api(p, o) : socApi(p, o));
  const norm = p => (window.normPhone ? window.normPhone(p) : socNorm(p));
  const LS_P = 'th_cust_phone', LS_N = 'th_cust_name', LS_AV = 'th_cust_avatar';
  // 🗜️ ضغط الصورة داخل المتصفح (Canvas) قبل الرفع: يستعمل compressImage العام في common.js، ويحوي بديلاً مستقلاً عند غيابه
  function vrCompressImg(file, max, q) {
    if (typeof compressImage === 'function') return compressImage(file, max || 500, q || 0.75);
    return new Promise((res, rej) => {
      try {
        const url = URL.createObjectURL(file), im = new Image();
        im.onload = () => {
          const k = Math.min(1, (max || 500) / Math.max(im.width, im.height)), c = document.createElement('canvas');
          c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
          c.toBlob(b => b ? res(b) : rej(new Error('تعذّر ضغط الصورة')), 'image/jpeg', q || 0.75);
        };
        im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('ملف الصورة غير صالح')); };
        im.src = url;
      } catch (e) { rej(e); }
    });
  }
  // 🔡 تحويل أي Blob/ملف إلى Data URL (Base64) ليُخزَّن مباشرة في قاعدة بيانات D1 بلا أي مسار رفع خارجي
  function vrToDataURL(blob) {
    return new Promise((res, rej) => {
      try {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result || ''));
        fr.onerror = () => rej(new Error('تعذّر قراءة الملف'));
        fr.readAsDataURL(blob);
      } catch (e) { rej(e); }
    });
  }
  // 🧩 احتياطي مستقل: يتيح تشغيل منظومة التواصل والمكالمات في أي صفحة حتى دون تحميل common.js
  function socNorm(p) {
    let d = String(p == null ? '' : p).replace(/\D/g, '');
    if (d.startsWith('00213')) d = '0' + d.slice(5);
    else if (d.startsWith('213')) d = '0' + d.slice(3);
    else if (/^[567]\d{8}$/.test(d)) d = '0' + d;
    return /^0\d{8,9}$/.test(d) ? d : null;
  }
  async function socApi(path, o) {
    o = o || {};
    const base = ((window.API_BASE || '').replace(/\/+$/, '')) + '/api/';
    const h = {}; let body = o.body;
    if (o.token) h.authorization = 'Bearer ' + o.token;
    if (o.json !== undefined) { h['content-type'] = 'application/json'; body = JSON.stringify(o.json); }
    let r;
    try { r = await fetch(base + path, { method: o.method || (body ? 'POST' : 'GET'), headers: h, body }); }
    catch (e) { throw new Error('تعذّر الاتصال بالخادم، تحقق من الإنترنت'); }
    const dd = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(dd.error || 'حدث خطأ'); e.status = r.status; e.data = dd; throw e; }
    return dd;
  }

  const SOC = window.SOC = {};
  SOC.phone = () => { try { return norm(localStorage.getItem(LS_P)); } catch (e) { return null; } };
  SOC.name = () => { try { return (localStorage.getItem(LS_N) || '').trim(); } catch (e) { return ''; } };
  SOC.set = (ph, nm) => { try { if (ph) localStorage.setItem(LS_P, ph); if (nm != null) localStorage.setItem(LS_N, nm); } catch (e) { } };

  // 🎙️ قيود التقاط الصوت الحقيقي (كتم الصدى + إزالة الضجيج + تحكّم تلقائي بالكسب) — تُستعمل في الغرف الصوتية والمكالمات
  const MIC_AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  const micGetUserMedia = () => navigator.mediaDevices.getUserMedia({ audio: MIC_AUDIO, video: false });

  // 🎬 تحميل واجهة يوتيوب الرسمية (YouTube IFrame Player API) مرة واحدة فقط — تُستعمل في مشغّل الغرفة الصوتية
  let ytApiPromise = null;
  function loadYTApi() {
    if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
    if (ytApiPromise) return ytApiPromise;
    ytApiPromise = new Promise(resolve => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () { try { if (typeof prev === 'function') prev(); } catch (e) { } resolve(window.YT); };
      if (!document.getElementById('yt_iframe_api')) {
        const s = document.createElement('script');
        s.id = 'yt_iframe_api'; s.src = 'https://www.youtube.com/iframe_api'; s.async = true;
        (document.head || document.documentElement).appendChild(s);
      }
    });
    return ytApiPromise;
  }

  // 🔓 فتح قفل التشغيل التلقائي (Autoplay Unlock) — نُجهّز مشغّل يوتيوب مخفيّاً في الخلفية لحظة الدخول للغرفة
  //    فيصبح المتصفّح مصرّحاً للفيديو بالعمل بالصوت والصورة فوراً دون أن يلمس الزائر الشاشة إطلاقاً
  let ytPrewarm = null;
  function vrPrewarmYt() {
    try {
      loadYTApi().then(YT => {
        if (!YT || !YT.Player || ytPrewarm) return;
        if (document.getElementById('ytPrewarmBox')) return;
        const box = document.createElement('div');
        box.id = 'ytPrewarmBox';
        box.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:2px;height:2px;opacity:0;pointer-events:none;overflow:hidden';
        const box2 = document.createElement('div'); box2.id = 'ytPrewarmTarget'; box.appendChild(box2);
        (document.body || document.documentElement).appendChild(box);
        try { ytPrewarm = new YT.Player('ytPrewarmTarget', { height: 2, width: 2, playerVars: { autoplay: 1, mute: 1, controls: 0, playsinline: 1, rel: 0 } }); } catch (e) { }
      }).catch(() => { });
    } catch (e) { }
  }
  function vrDestroyPrewarm() {
    try { if (ytPrewarm && ytPrewarm.destroy) ytPrewarm.destroy(); } catch (e) { }
    ytPrewarm = null;
    try { const b = document.getElementById('ytPrewarmBox'); if (b && b.parentNode) b.parentNode.removeChild(b); } catch (e) { }
  }

  // 🔊 فتح قفل الوسائط نهائياً (Unlock Media) عند أول لمسة/ضغطة من الزائر —
  //    يستأنف AudioContext + يشغّل مقطعاً صامتاً داخل نفس الحدث فيمنح المتصفّح تصريحاً دائماً
  //    بتشغيل يوتيوب بالصوت والصورة تلقائياً لاحقاً دون أن يلمس الزائر شاشة الفيديو إطلاقاً.
  let _vrAc = null, _vrPrimeEl = null, _vrUnlockBound = false;
  // 🔊 سجلّ كل عناصر <audio> للتيارات الواردة (WebRTC) — يُستأنف تشغيلها فور فتح قفل الاستماع أو لمس أي زرّ
  const _vrRemoteAudio = [];
  // =====================================================================
  // 🎙️ محرك الصوت المستقل تماماً (Global Audio Engine)
  //    يعيش على window مباشرةً ولا تلمسه أي دالة تحديث دوري (setInterval) إطلاقاً.
  //    المايك يبثّ باستمرار طالما window.myMicEnabled === true، ولا يتوقف إلا بضغطة
  //    زرّ الكتم أو بالخروج من الغرفة — مهما تمّ تحديث واجهة الغرفة.
  // =====================================================================
  if (typeof window.myMicEnabled !== 'boolean') window.myMicEnabled = false;   // ✅ المصدر الوحيد للحقيقة لحالة المايك
  if (window.myMicStream === undefined) window.myMicStream = null;             // 🎙️ MediaStream الميكروفون (يبقى حياً ما دام مفعّلاً)
  if (window.myAudioLoop === undefined) window.myAudioLoop = null;             // 🎧 حلقة بثّ الصوت الاحتياطية (MediaRecorder Relay)
  if (!window.rtcPeers || typeof window.rtcPeers !== 'object') window.rtcPeers = {};   // 🔗 أقران WebRTC (PeerConnection لكل متحدث)
  if (window.myUserId === undefined) window.myUserId = null;                   // 🆔 معرّف المستخدم الحالي (لتجاهل صوته: sender_id !== myUserId)
  // 🧹 تصفير محرك الصوت بالكامل (يُستدعى عند الدخول والخروج فقط — لا من الاقتراع)
  function vrEngineReset() {
    try { if (window.myMicStream) window.myMicStream.getTracks().forEach(t => { try { t.stop(); } catch (e) { } }); } catch (e) { }
    try { if (window.myAudioLoop && window.myAudioLoop.state && window.myAudioLoop.state !== 'inactive') window.myAudioLoop.stop(); } catch (e) { }
    try { Object.keys(window.rtcPeers).forEach(k => { try { window.rtcPeers[k].pc.close(); } catch (e) { } }); } catch (e) { }
    try { window.rtcPeers = {}; } catch (e) { }
    window.myMicEnabled = false; window.myMicStream = null; window.myAudioLoop = null; window.myUserId = null;
  }
  function vrSilentWav() {
    const n = 400, sr = 8000, buf = new ArrayBuffer(44 + n), dv = new DataView(buf);
    const put = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    put(0, 'RIFF'); dv.setUint32(4, 36 + n, true); put(8, 'WAVE'); put(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true);
    put(36, 'data'); dv.setUint32(40, n, true);
    for (let i = 0; i < n; i++) dv.setUint8(44 + i, 128);   // صمت (PCM 8-bit)
    return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  }
  function vrUnlockMedia() {
    try {   // 1) استئناف سياق الصوت داخل حدث المستخدم
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) { if (!_vrAc) _vrAc = new AC(); if (_vrAc.state === 'suspended') _vrAc.resume().catch(() => { }); }
    } catch (e) { }
    try {   // 2) تشغيل مقطع صامت (Blessing) داخل نفس الضغطة → يفتح قفل تشغيل الفيديو بالصوت
      if (!_vrPrimeEl) { _vrPrimeEl = new Audio(vrSilentWav()); try { _vrPrimeEl.setAttribute('playsinline', ''); } catch (e) { } _vrPrimeEl.volume = 0.001; }
      const pr = _vrPrimeEl.play(); if (pr && pr.catch) pr.catch(() => { });
    } catch (e) { }
    vrPrewarmYt();   // نُجهّز مشغّل يوتيوب المخفي مبكّراً حتى يكون جاهزاً لحظة الدخول
    try {   // 3) شغّل مشغّل اليوتيوب المخفي وفكّ كتمه فوراً إن كان جاهزاً (يُمنح التصريح داخل نفس الضغطة)
      if (ytPrewarm && ytPrewarm.playVideo) { try { ytPrewarm.unMute(); } catch (e) { } try { ytPrewarm.setVolume(85); } catch (e) { } ytPrewarm.playVideo(); }
    } catch (e) { }
    // 🔊 تشغيل فوري لكل تيارات المتحدثين الواردة (WebRTC) — ليسمع الزائر والمستمعون الجميع تلقائياً دون أي ضغطة
    try { _vrRemoteAudio.forEach(a => { try { const p = a.play(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }); } catch (e) { }
    window.__vrUnlocked = true;
  }
  SOC.unlockMedia = vrUnlockMedia;
  // 📌 ربط أول لمسة/ضغطة في أي مكان بالصفحة (مرحلة الالتقاط) لفتح القفل تلقائياً ثم إزالة المستمع
  function vrBindUnlock() {
    if (_vrUnlockBound) return; _vrUnlockBound = true;
    const h = () => {
      try { vrUnlockMedia(); } catch (e) { }
      try { ['pointerdown', 'touchstart', 'mousedown', 'click', 'keydown'].forEach(ev => document.removeEventListener(ev, h, true)); } catch (e) { }
    };
    try { document.addEventListener('pointerdown', h, { capture: true, passive: true }); } catch (e) { document.addEventListener('pointerdown', h, true); }
    try { document.addEventListener('touchstart', h, { capture: true, passive: true }); } catch (e) { document.addEventListener('touchstart', h, true); }
    document.addEventListener('click', h, true);
  }
  vrBindUnlock();

  function logoUrl(code, logo) { return logo ? '/api/storefront-photo?fid=' + encodeURIComponent(logo) : ''; }

  // 🎨 أيقونات خطية ذهبية فخمة (#D4AF37) بديل إيموجي الكيبورد في الهيدر — أسلوب موحّد (Feather/Lucide)
  const _gi = p => '<svg class="tgi" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#D4AF37" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  const HDR_ICO = {
    bell: _gi('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
    msg: _gi('<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>'),
    users: _gi('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'),
    store: _gi('<path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9"/><path d="M9 20v-6h6v6"/>'),
    posts: _gi('<path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2zm0 0a2 2 0 0 1-2-2v-9h4"/><path d="M18 14h-8"/><path d="M15 18h-5"/><path d="M10 6h8v4h-8z"/>'),
    user: _gi('<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'),
    crown: _gi('<path d="M3 7l4 5 5-7 5 7 4-5v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>'),
    // 🛒 سلة المشتريات + 💳 محفظة/بطاقة الشحن (SVG ذهبي — بدون إيموجي كيبورد)
    cart: _gi('<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/>'),
    wallet: _gi('<path d="M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2"/><path d="M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/><path d="M21 10h-5a2 2 0 0 0 0 4h5z"/>'),
    // 🌐 التواصل الاجتماعي — كرة أرضية ذهبية أنيقة (Golden Globe) لمجتمع ثنية الحد
    socSocial: _gi('<circle cx="12" cy="12" r="9.2"/><path d="M2.8 12h18.4"/><path d="M12 2.8a13.6 13.6 0 0 1 3.9 9.2 13.6 13.6 0 0 1-3.9 9.2 13.6 13.6 0 0 1-3.9-9.2A13.6 13.6 0 0 1 12 2.8z"/><path d="M4.6 6.6a10.6 10.6 0 0 0 0 10.8M19.4 6.6a10.6 10.6 0 0 1 0 10.8"/>')
  };

  // 🆕 مجموعة أيقونات SVG ذهبية لواجهات Theniet Go (رسائل · محادثة · أصدقاء · مكالمة) — بلا إيموجي الكيبورد
  const _ui = p => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#D4AF37" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  const UI_ICO = {
    search: _ui('<circle cx="11" cy="11" r="7"/><path d="M20.5 20.5l-3.6-3.6"/>'),
    compose: _ui('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
    phone: _ui('<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.6a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.5-1.2a2 2 0 0 1 2.1-.5c.8.3 1.7.6 2.6.7a2 2 0 0 1 1.7 2z"/>'),
    hangup: _ui('<path d="M10.7 13.3a16 16 0 0 0 3.3 2.6l1.5-1.2a2 2 0 0 1 2.1-.5c.8.3 1.7.6 2.6.7a2 2 0 0 1 1.7 2v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.6 19.6 0 0 1-4.4-3.4"/><path d="M2 2l20 20"/>'),
    video: _ui('<rect x="2" y="6" width="14" height="12" rx="3"/><path d="M16 10.5 22 7v10l-6-3.5z"/>'),
    info: _ui('<circle cx="12" cy="12" r="9.2"/><path d="M12 11v5"/><path d="M12 7.6h.01"/>'),
    back: _ui('<path d="M9 6l6 6-6 6"/>'),
    image: _ui('<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M4 17l4.5-4.5 3.5 3.5 3-3L20 17"/>'),
    mic: _ui('<rect x="9" y="2.5" width="6" height="11.5" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/><path d="M8.5 21h7"/>'),
    micOff: _ui('<path d="M9 5.5A3 3 0 0 1 15 6v4.5"/><path d="M9 9v2.5a3 3 0 0 0 4.6 2.5"/><path d="M18.5 11a6.5 6.5 0 0 1-1.4 4"/><path d="M5.5 11a6.5 6.5 0 0 0 6.5 6.5c.6 0 1.2-.1 1.7-.2"/><path d="M12 17.5V21"/><path d="M8.5 21h7"/><path d="M3 3l18 18"/>'),
    spk: _ui('<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>'),
    spkOff: _ui('<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M16 9.5l4 5M20 9.5l-4 5"/>'),
    smile: _ui('<circle cx="12" cy="12" r="9.2"/><path d="M8.5 14.5a4.2 4.2 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01"/>'),
    send: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#161206" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12l16-8-6 8 6 8z"/></svg>',
    chats: _ui('<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/>'),
    people: _ui('<path d="M17 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9.5" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9"/><path d="M16 3.2a4 4 0 0 1 0 7.6"/>'),
    bell: _ui('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
    menu: _ui('<path d="M3 6h18"/><path d="M3 12h18"/><path d="M3 18h18"/>'),
    plus: _ui('<path d="M12 5v14"/><path d="M5 12h14"/>'),
    gift: _ui('<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8"/><path d="M12 8S10.5 3.5 8.5 3.5a2.2 2.2 0 0 0 0 4.5M12 8s1.5-4.5 3.5-4.5a2.2 2.2 0 0 1 0 4.5"/>'),
    game: _ui('<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 11v3M5.5 12.5h3"/><path d="M16 11.5h.01M18.5 14h.01"/>'),
    card: _ui('<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20"/>'),
    user: _ui('<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'),
    ban: _ui('<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>'),
    shield: _ui('<path d="M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10z"/>'),
    check: _ui('<path d="M20 6L9 17l-5-5"/>'),
    trash: _ui('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/>')
  };

  // ---------------------------------------------------------------
  //  التنسيقات (تُحقن مرّة واحدة)
  // ---------------------------------------------------------------
  const CSS = `
  .soc-stories{margin:10px auto;max-width:640px;background:linear-gradient(160deg,rgba(212,175,55,.07),rgba(255,255,255,.03));border:1px solid var(--line,rgba(212,175,55,.22));border-radius:16px;padding:10px 12px}
  .soc-stories.hide{display:none}
  .soc-st-head{display:flex;align-items:center;justify-content:space-between;font-weight:800;font-size:13.5px;color:#f5d76e;margin-bottom:8px}
  .soc-st-head span{font-size:11px;font-weight:600;color:#9aa8a0}
  .soc-st-row{display:flex;gap:12px;overflow-x:auto;padding-bottom:4px;scrollbar-width:thin}
  .soc-st-row::-webkit-scrollbar{height:5px}.soc-st-row::-webkit-scrollbar-thumb{background:rgba(212,175,55,.4);border-radius:9px}
  .soc-st{flex:0 0 auto;width:72px;background:none;border:0;cursor:pointer;color:#f4f4f0;font-family:inherit;padding:0}
  .soc-st-ring{width:66px;height:66px;border-radius:50%;padding:3px;position:relative;background:conic-gradient(from 45deg,#f5d76e,#d4af37,#10b981,#f5d76e,#d4af37);box-shadow:0 0 0 1px rgba(212,175,55,.55),0 0 15px rgba(212,175,55,.6),0 3px 12px rgba(0,0,0,.4)}
  .soc-st-ring.seen{background:rgba(255,255,255,.18);box-shadow:0 2px 8px rgba(0,0,0,.35)}
  .soc-st-in{width:100%;height:100%;border-radius:50%;overflow:hidden;background:#0f1714;display:flex;align-items:center;justify-content:center;font-size:24px;border:2px solid #0a0f0d}
  .soc-st-in img{width:100%;height:100%;object-fit:cover}
  .soc-st-name{margin-top:6px;font-size:10.5px;color:#cfe6dc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:72px}
  .soc-st-live{position:absolute;bottom:-3px;left:50%;transform:translateX(-50%);background:#ef4444;color:#fff;font-size:9px;font-weight:800;border-radius:999px;padding:1px 7px;border:1.5px solid #0a0f0d;z-index:2}
  .soc-follow{display:inline-flex;align-items:center;gap:6px;border:1px solid rgba(212,175,55,.5);background:rgba(212,175,55,.12);color:#f5d76e;border-radius:999px;padding:6px 12px;font-family:inherit;font-weight:800;font-size:12.5px;cursor:pointer;transition:.15s;white-space:nowrap}
  .soc-follow:hover{background:rgba(212,175,55,.22)}
  .soc-follow.on{background:rgba(16,185,129,.16);border-color:rgba(16,185,129,.55);color:#34d399}
  .soc-f-n{background:rgba(0,0,0,.28);border-radius:999px;padding:0 7px;font-size:11px;min-width:18px;text-align:center}
  .soc-row-actions{margin-top:9px;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
  .soc-locked{margin-top:9px;padding:10px 12px;border-radius:12px;background:rgba(212,175,55,.1);border:1px dashed rgba(212,175,55,.5);color:#f5d76e;font-weight:700;font-size:13px;line-height:1.7}
  .soc-feed-btn{display:flex;align-items:center;gap:8px;margin:12px auto;max-width:640px;width:100%;border:1px solid rgba(244,63,94,.5);background:linear-gradient(160deg,rgba(244,63,94,.14),rgba(255,255,255,.03));color:#ffd7de;border-radius:14px;padding:12px 15px;font-family:inherit;font-weight:800;font-size:14.5px;cursor:pointer}
  .soc-feed-btn span{font-size:11.5px;font-weight:600;color:#9aa8a0}
  .soc-bell{position:relative;background:none;border:0;color:#f5d76e;font-size:22px;cursor:pointer;padding:4px 6px}
  .soc-bell .bdg{position:absolute;top:-2px;right:-3px;background:#ef4444;color:#fff;border-radius:999px;font-size:10px;font-weight:800;min-width:17px;height:17px;line-height:17px;padding:0 4px;text-align:center;font-family:Cairo,system-ui,sans-serif}
  .tgi{display:block;pointer-events:none}
  .soc-bell .tgi{width:20px;height:20px}
  .soc-ubtn .tgi{width:20px;height:20px}
  .soc-ubtn img+.tgi,.soc-bell img+.tgi{display:none}
  /* 💬🔔💳 أزرار الهيدر النصّية (SVG ذهبي + كلمة + شارة العدد) — بلا إيموجي كيبورد */
  .soc-txtbtn{position:relative;display:inline-flex;align-items:center;gap:6px;background:rgba(212,175,55,.1);border:1px solid var(--line,rgba(212,175,55,.22));color:#f5d76e;font:inherit;font-size:12.5px;font-weight:800;border-radius:999px;padding:7px 13px;cursor:pointer;white-space:nowrap}
  .soc-txtbtn .tgi{width:20px;height:20px}
  .soc-txtbtn .lbl{font-size:12.5px;line-height:1}
  .soc-txtbtn .bdg{position:absolute;top:-6px;right:-6px;background:#D4AF37;color:#0B0D12;border-radius:999px;min-width:18px;height:18px;line-height:18px;font-size:11px;font-weight:800;padding:0 4px;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.45);font-family:Cairo,system-ui,sans-serif}
  .soc-drop{position:absolute;top:120%;left:0;z-index:9999;width:min(340px,92vw);max-height:70vh;overflow:auto;background:#141b20;border:1px solid rgba(212,175,55,.35);border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.55);padding:6px}
  .soc-drop.hide{display:none}
  .soc-note{padding:10px 12px;border-radius:10px;cursor:pointer;border-bottom:1px solid rgba(255,255,255,.06)}
  .soc-note:hover{background:rgba(212,175,55,.1)}
  .soc-note b{display:block;font-size:13px;color:#f5d76e}
  .soc-note small{display:block;font-size:11.5px;color:#cfe6dc;margin-top:2px}
  .soc-note.unread{border-right:3px solid #ef4444}
  .soc-empty{padding:16px;text-align:center;color:#9aa8a0;font-size:13px}
  .soc-ov{position:fixed;inset:0;z-index:100000;background:rgba(3,6,5,.93);display:flex;align-items:center;justify-content:center;padding:12px;font-family:Cairo,system-ui,sans-serif;direction:rtl}
  .soc-ov.hide{display:none}
  .soc-sheet{width:100%;max-width:460px;max-height:92vh;overflow:auto;background:#101613;border:1px solid rgba(212,175,55,.35);border-radius:18px;padding:16px;color:#f4f4f0}
  .soc-sheet h3{margin:0 0 12px;font-size:17px;color:#f5d76e}
  .soc-sheet .x{float:left;background:none;border:0;color:#9aa8a0;font-size:20px;cursor:pointer}
  .soc-field{width:100%;box-sizing:border-box;margin-top:6px;margin-bottom:10px;padding:11px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.35);color:#f4f4f0;font-family:inherit;font-size:15px}
  .soc-prime{width:100%;padding:12px;border:0;border-radius:12px;font-weight:800;cursor:pointer;background:linear-gradient(135deg,#d4af37,#b8912a);color:#161206;font-family:inherit;font-size:15px}
  .soc-feed-item{padding:12px;border-radius:12px;border:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.03);margin-bottom:10px;cursor:pointer}
  .soc-feed-item:hover{border-color:rgba(212,175,55,.45)}
  .soc-fi-top{display:flex;align-items:center;gap:9px;margin-bottom:6px}
  .soc-fi-logo{width:34px;height:34px;border-radius:50%;overflow:hidden;background:#0f1714;display:flex;align-items:center;justify-content:center;font-size:17px;flex:0 0 auto}
  .soc-fi-logo img{width:100%;height:100%;object-fit:cover}
  .soc-fi-name{font-weight:800;color:#f5d76e;font-size:13px}
  .soc-fi-time{font-size:10.5px;color:#9aa8a0;margin-right:auto}
  .soc-fi-t{font-weight:700;font-size:14px;margin-bottom:4px}
  .soc-fi-p{font-size:13px;color:#34d399;font-weight:800}
  .soc-fi-p s{color:#9aa8a0;font-weight:600;margin-right:6px}
  .soc-story-card{position:relative;width:100%;max-width:420px;aspect-ratio:9/16;background:#000;border-radius:16px;overflow:hidden;display:flex;align-items:center;justify-content:center}
  .soc-story-card img{width:100%;height:100%;object-fit:contain}
  .soc-story-ph{font-size:70px;color:#d4af37}
  .soc-story-top{position:absolute;top:0;left:0;right:0;display:flex;align-items:center;gap:9px;padding:12px;background:linear-gradient(180deg,rgba(0,0,0,.75),transparent);z-index:3}
  .soc-story-top .nm{font-weight:800;color:#fff;font-size:13.5px}
  .soc-story-top .x{margin-right:auto;background:none;border:0;color:#fff;font-size:22px;cursor:pointer}
  .soc-story-cap{position:absolute;bottom:76px;left:0;right:0;padding:12px 16px;background:linear-gradient(0deg,rgba(0,0,0,.8),transparent);color:#fff;font-size:14px;line-height:1.7;z-index:3}
  .soc-bars{position:absolute;top:6px;left:8px;right:8px;display:flex;gap:4px;z-index:4}
  .soc-bars i{flex:1;height:3px;border-radius:2px;background:rgba(255,255,255,.3);overflow:hidden}
  .soc-bars i b{display:block;height:100%;width:0;background:#fff}
  .soc-story-acts{position:absolute;bottom:14px;left:0;right:0;z-index:5;display:flex;align-items:center;justify-content:center;gap:10px;padding:0 14px}
  .soc-jadore{display:flex;align-items:center;gap:8px;background:rgba(0,0,0,.55);border:1px solid rgba(244,63,94,.55);color:#ff6b81;border-radius:999px;padding:10px 16px;font-family:inherit;font-weight:900;font-size:14px;cursor:pointer;backdrop-filter:blur(4px)}
  .soc-jadore.on{background:rgba(244,63,94,.22);color:#ff8fa3}
  .soc-jadore .n{background:rgba(255,255,255,.14);border-radius:999px;padding:1px 9px;font-size:12.5px}
  .soc-now{display:flex;align-items:center;gap:8px;background:linear-gradient(135deg,#d4af37,#b8912a);border:0;color:#161206;border-radius:999px;padding:11px 22px;font-family:inherit;font-weight:900;font-size:15px;cursor:pointer;box-shadow:0 6px 20px rgba(212,175,55,.45)}
  .soc-snav{position:absolute;top:0;bottom:0;width:38%;z-index:2;background:none;border:0;cursor:pointer}
  .soc-snav.l{left:0}.soc-snav.r{right:0}
  .soc-prod{display:flex;gap:12px;align-items:center;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:10px}
  .soc-prod .ph{width:64px;height:64px;border-radius:12px;background:#0f1714;display:flex;align-items:center;justify-content:center;font-size:28px;flex:0 0 auto}
  .soc-prod img{width:64px;height:64px;border-radius:12px;object-fit:cover;background:#0f1714;flex:0 0 auto}
  .soc-qty{display:flex;align-items:center;gap:14px;justify-content:center;margin:12px 0 6px}
  .soc-qty button{width:46px;height:46px;border-radius:12px;border:1px solid rgba(212,175,55,.5);background:rgba(212,175,55,.12);color:#f5d76e;font-size:22px;font-weight:900;cursor:pointer;font-family:inherit;line-height:1}
  .soc-qty b{font-size:22px;min-width:46px;text-align:center}
  .soc-sum{display:flex;justify-content:space-between;align-items:center;font-weight:900;color:#f5d76e;font-size:17px;margin:8px 0;padding:10px 12px;border-radius:12px;background:rgba(212,175,55,.1);border:1px solid rgba(212,175,55,.28)}
  .soc-pick{display:flex;gap:10px;margin:8px 0 12px}
  .soc-pick button{flex:1;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.3);color:#f4f4f0;border-radius:12px;padding:12px 8px;font-family:inherit;font-weight:800;font-size:13.5px;cursor:pointer;transition:.15s}
  .soc-pick button.on{border-color:rgba(212,175,55,.7);background:rgba(212,175,55,.16);color:#f5d76e}
  .soc-geo{display:inline-flex;align-items:center;gap:6px;margin-bottom:10px;border:1px solid rgba(16,185,129,.5);background:rgba(16,185,129,.12);color:#34d399;border-radius:999px;padding:8px 14px;font-family:inherit;font-weight:800;font-size:12.5px;cursor:pointer}
  .soc-toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);z-index:100000;background:#141b20;border:1px solid rgba(212,175,55,.45);color:#f4f4f0;padding:11px 18px;border-radius:12px;font-family:Cairo,system-ui,sans-serif;font-size:13.5px;font-weight:700;box-shadow:0 12px 40px rgba(0,0,0,.5);max-width:92vw;text-align:center}
  /* 👥 منظومة تواصل الزبائن */
  .soc-tabs{display:flex;gap:6px;margin:4px 0 12px;flex-wrap:wrap}
  .soc-tabs button{flex:1;min-width:78px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.3);color:#cfe6dc;border-radius:10px;padding:8px 6px;font-family:inherit;font-weight:800;font-size:12.5px;cursor:pointer}
  .soc-tabs button.on{border-color:rgba(212,175,55,.7);background:rgba(212,175,55,.16);color:#f5d76e}
  .soc-fr-bar{display:flex;gap:12px;overflow-x:auto;padding:6px 2px 12px;scrollbar-width:thin}
  .soc-fr-bar::-webkit-scrollbar{height:5px}.soc-fr-bar::-webkit-scrollbar-thumb{background:rgba(212,175,55,.4);border-radius:9px}
  .soc-fr{flex:0 0 auto;width:66px;background:none;border:0;cursor:pointer;color:#f4f4f0;font-family:inherit;padding:0;text-align:center}
  .soc-fr-av{position:relative;width:58px;height:58px;margin:0 auto;border-radius:50%;background:#0f1714;border:2px solid rgba(212,175,55,.5);display:flex;align-items:center;justify-content:center;font-size:24px;overflow:visible}
  .soc-fr-av img{width:100%;height:100%;border-radius:50%;object-fit:cover}
  .soc-fr-dot{position:absolute;bottom:1px;left:1px;width:13px;height:13px;border-radius:50%;background:#6b7280;border:2px solid #0a0f0d}
  .soc-fr-dot.on{background:#22c55e;box-shadow:0 0 8px rgba(34,197,94,.9)}
  .soc-fr-un{position:absolute;top:-4px;right:-4px;background:#ef4444;color:#fff;border-radius:999px;font-size:10px;font-weight:800;min-width:17px;height:17px;line-height:17px;padding:0 4px;text-align:center}
  .soc-fr-name{margin-top:5px;font-size:10.5px;color:#cfe6dc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .soc-fr-onl{font-size:10px;color:#22c55e;font-weight:800}
  .soc-u{display:flex;align-items:center;gap:10px;padding:10px;border-radius:12px;border:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.03);margin-bottom:8px}
  .soc-u-av{width:46px;height:46px;border-radius:50%;overflow:hidden;background:#0f1714;border:2px solid rgba(212,175,55,.45);display:flex;align-items:center;justify-content:center;font-size:21px;flex:0 0 auto}
  .soc-u-av img{width:100%;height:100%;object-fit:cover}
  .soc-u-main{flex:1;min-width:0}
  .soc-u-nm{font-weight:800;font-size:13.5px;color:#f5d76e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .soc-u-sub{font-size:11.5px;color:#9aa8a0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .soc-u-act{display:flex;gap:6px;flex-wrap:wrap}
  .soc-mini{border:1px solid rgba(212,175,55,.5);background:rgba(212,175,55,.12);color:#f5d76e;border-radius:9px;padding:6px 10px;font-family:inherit;font-weight:800;font-size:12px;cursor:pointer;white-space:nowrap}
  .soc-mini.ok{border-color:rgba(16,185,129,.55);background:rgba(16,185,129,.16);color:#34d399}
  .soc-mini.no{border-color:rgba(239,68,68,.5);background:rgba(239,68,68,.12);color:#fca5a5}
  .soc-mini.block{border-color:rgba(239,68,68,.6);background:rgba(239,68,68,.2);color:#fecaca}
  .soc-mini.gift{border-color:rgba(212,175,55,.7);background:linear-gradient(135deg,rgba(212,175,55,.28),rgba(212,175,55,.1));color:#f5d76e}
  /* نافذة المحادثة */
  .soc-chat{width:100%;max-width:470px;height:min(88vh,640px);background:#0c1210;border:1px solid rgba(212,175,55,.35);border-radius:18px;display:flex;flex-direction:column;overflow:hidden;color:#f4f4f0}
  .soc-chat-top{display:flex;align-items:center;gap:9px;padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.08);background:#101613}
  .soc-chat-top .soc-u-av{width:40px;height:40px;font-size:18px}
  .soc-chat-nm{font-weight:800;font-size:14px;color:#f5d76e}
  .soc-chat-st{font-size:11px;color:#9aa8a0}
  .soc-chat-st.on{color:#22c55e;font-weight:800}
  .soc-go-badge{margin-inline-start:auto;flex:0 0 auto;background:linear-gradient(135deg,#f6e27a,#d4af37);color:#2a2106;border-radius:999px;padding:5px 10px;font-weight:900;font-size:12px;box-shadow:0 0 0 1px rgba(255,236,170,.7),0 0 14px rgba(212,175,55,.45);white-space:nowrap}
  .soc-chat-top>div:nth-child(3){min-width:0;flex:1}
  .soc-compose{flex-wrap:wrap}
  .soc-chat-lux{width:46px;height:46px;border:0;border-radius:14px;cursor:pointer;background:linear-gradient(160deg,#ffe9a0,#c8961e);box-shadow:0 4px 0 #7a5a10,0 8px 16px rgba(0,0,0,.35);display:grid;place-items:center;flex:0 0 auto}
  .soc-chat-lux svg{width:28px;height:28px}
  .soc-luxcard{max-width:86%;margin:8px auto;padding:12px;border-radius:16px;text-align:center;background:radial-gradient(circle at 50% 0,rgba(255,220,120,.28),rgba(12,16,14,.2));border:1px solid rgba(212,175,55,.55)}
  .soc-luxcard .sig{margin-top:6px;font-family:"Dancing Script",cursive;color:#f5d76e;font-size:18px}
  .soc-mapcard{max-width:86%;border-radius:14px;overflow:hidden;border:1px solid rgba(212,175,55,.45);background:#101613}
  .soc-mapcard iframe{width:100%;height:140px;border:0;display:block}
  .soc-mapcard a{display:block;text-align:center;padding:9px;color:#161206;background:linear-gradient(135deg,#f6e27a,#d4af37);font-weight:900;text-decoration:none}
  .soc-chal{max-width:88%;margin:8px 0;padding:12px;border-radius:16px;background:linear-gradient(160deg,#1b2438,#0c1210);border:1px solid rgba(212,175,55,.5);text-align:center}
  .soc-chal .logo{font-size:42px;line-height:1}
  .soc-chal button{margin-top:8px;border:0;border-radius:12px;padding:9px 14px;font:inherit;font-weight:900;background:linear-gradient(135deg,#34d399,#059669);color:#042015;cursor:pointer}
  .soc-playlive{display:inline-flex;align-items:center;gap:4px;margin-top:4px;border:0;border-radius:999px;padding:4px 9px;font:inherit;font-weight:900;font-size:11px;color:#fff;cursor:pointer;background:linear-gradient(135deg,#f43f5e,#f59e0b);box-shadow:0 0 12px rgba(244,63,94,.75);animation:socPlayGlow 1.2s ease-in-out infinite}
  @keyframes socPlayGlow{50%{box-shadow:0 0 18px rgba(251,191,36,.95);filter:brightness(1.12)}}
  .soc-takebot{display:block;width:100%;margin-top:8px;border:0;border-radius:12px;padding:11px;font:inherit;font-weight:900;cursor:pointer;color:#1a1204;background:linear-gradient(135deg,#ffe08a,#f59e0b);box-shadow:0 0 16px rgba(245,158,11,.8)}
  .soc-chat-acts{margin-right:auto;display:flex;gap:6px}
  .soc-chat-body{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px}
  .soc-msg{max-width:80%;padding:9px 12px;border-radius:14px;font-size:13.5px;line-height:1.6;word-break:break-word}
  .soc-msg.me{align-self:flex-start;background:linear-gradient(135deg,#d4af37,#b8912a);color:#161206;border-bottom-right-radius:4px}
  .soc-msg.you{align-self:flex-end;background:rgba(255,255,255,.09);color:#f4f4f0;border-bottom-left-radius:4px}
  .soc-msg small{display:block;font-size:10px;opacity:.7;margin-top:3px}
  .soc-chat-foot{display:flex;gap:8px;padding:10px;border-top:1px solid rgba(255,255,255,.08);background:#101613}
  .soc-chat-foot input{flex:1;padding:11px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.35);color:#f4f4f0;font-family:inherit;font-size:15px}
  .soc-chat-foot button{padding:0 18px;border:0;border-radius:12px;background:linear-gradient(135deg,#d4af37,#b8912a);color:#161206;font-weight:900;font-size:15px;cursor:pointer;font-family:inherit}
  .soc-reasons{display:flex;flex-wrap:wrap;gap:7px;margin:6px 0 10px}
  .soc-reasons button{border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.3);color:#f4f4f0;border-radius:999px;padding:7px 13px;font-family:inherit;font-weight:700;font-size:12.5px;cursor:pointer}
  .soc-reasons button.on{border-color:rgba(212,175,55,.7);background:rgba(212,175,55,.16);color:#f5d76e}
  .soc-ver{color:#22c55e;font-size:11px;font-weight:800}
  .soc-uname{font-size:11px;font-weight:800;color:#f5d76e;max-width:78px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1.1;text-align:center}
  .soc-th{cursor:pointer}
  .soc-th:hover{border-color:rgba(212,175,55,.45)}
  .soc-th-off{border-color:rgba(212,175,55,.6);background:linear-gradient(160deg,rgba(212,175,55,.12),rgba(255,255,255,.03));box-shadow:0 0 14px rgba(212,175,55,.22)}
  .soc-call{width:min(340px,92vw);background:linear-gradient(170deg,#151519,#0b0c10);border:1px solid rgba(212,175,55,.5);border-radius:24px;padding:26px 20px;text-align:center;color:#ffffff;box-shadow:0 24px 60px rgba(0,0,0,.6)}
  .soc-call-av{width:104px;height:104px;margin:0 auto 14px;border-radius:50%;overflow:hidden;border:3px solid rgba(212,175,55,.7);display:flex;align-items:center;justify-content:center;font-size:48px;background:#0f1714;box-shadow:0 0 26px rgba(212,175,55,.5);animation:socPulse 1.6s infinite}
  .soc-call-av img{width:100%;height:100%;object-fit:cover}
  @keyframes socPulse{0%,100%{box-shadow:0 0 22px rgba(212,175,55,.4)}50%{box-shadow:0 0 40px rgba(212,175,55,.85)}}
  .soc-call-nm{font-size:19px;font-weight:900;color:#f5d76e}
  .soc-call-st{margin-top:6px;font-size:13px;color:#cfe6dc}
  .soc-call-acts{margin-top:20px;display:flex;gap:16px;justify-content:center}
  .soc-call-btn{width:60px;height:60px;border-radius:50%;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;font-size:26px;cursor:pointer;display:flex;align-items:center;justify-content:center}
  .soc-call-btn.acc{background:linear-gradient(135deg,#10b981,#059669);border-color:#34d399}
  .soc-call-btn.end{background:linear-gradient(135deg,#ef4444,#b91c1c);border-color:#f87171}
  .soc-call-btn.mute.on{background:#f59e0b;border-color:#fbbf24}
  /* 📹 مكالمة الفيديو: فيديو الطرف الآخر يملأ البطاقة + فيديو لك في زاوية معكوسة */
  .soc-call.soc-call-video{width:min(430px,96vw);min-height:min(620px,86vh);padding:14px;position:relative;display:flex;flex-direction:column;justify-content:flex-end;overflow:hidden}
  .soc-call-rvid{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:#05070a;border-radius:22px;z-index:0}
  .soc-call-lvid{position:absolute;top:14px;left:14px;width:92px;height:126px;object-fit:cover;border-radius:14px;border:2px solid rgba(212,175,55,.85);background:#05070a;z-index:3;transform:scaleX(-1);box-shadow:0 6px 18px rgba(0,0,0,.5)}
  .soc-call-video .soc-call-av{position:relative;z-index:2;width:76px;height:76px;margin:0 auto 8px}
  .soc-call-video .soc-call-nm,.soc-call-video .soc-call-st,.soc-call-video .soc-call-timer,.soc-call-video .soc-call-acts{position:relative;z-index:2}
  /* ⚧🎂 أزرار الجنس + مفاتيح الخصوصية */
  .soc-pick2{display:flex;gap:8px;margin:2px 0 8px}
  .soc-pick2 button{flex:1;padding:11px 8px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.3);color:#f4f4f0;border-radius:12px;font-family:inherit;font-weight:800;font-size:13px;cursor:pointer}
  .soc-pick2 button.on{border-color:rgba(212,175,55,.75);background:rgba(212,175,55,.18);color:#f5d76e}
  .soc-priv{display:flex;gap:8px;margin:2px 0 10px}
  .soc-priv button{flex:1;padding:9px 6px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.3);color:#cfe6dc;border-radius:10px;font-family:inherit;font-weight:700;font-size:11.5px;cursor:pointer;line-height:1.4}
  .soc-priv button.on{border-color:rgba(212,175,55,.75);background:rgba(212,175,55,.18);color:#f5d76e}
  /* 💰 محفظة رصيد Go */
  .soc-wallet{background:linear-gradient(150deg,rgba(212,175,55,.16),rgba(16,185,129,.08));border:1px solid rgba(212,175,55,.5);border-radius:14px;padding:12px 14px;margin:4px 0 12px;display:flex;align-items:center;justify-content:space-between;gap:10px}
  .soc-wallet b{font-size:19px;color:#f5d76e;font-weight:900}
  /* 🧱 جدار المنشورات */
  .soc-wall{margin:12px auto;max-width:640px;padding:0 6px}
  .soc-post{border:1px solid rgba(255,255,255,.1);background:linear-gradient(160deg,rgba(255,255,255,.045),rgba(255,255,255,.015));border-radius:16px;padding:12px;margin-bottom:12px}
  .soc-post-top{display:flex;align-items:center;gap:10px;margin-bottom:8px}
  .soc-post-top .soc-u-av{width:42px;height:42px;font-size:19px}
  .soc-post-nm{font-weight:800;font-size:13.5px;color:#f5d76e}
  .soc-post-t{font-size:11px;color:#9aa8a0}
  .soc-post-body{font-size:14px;line-height:1.75;color:#f4f4f0;white-space:pre-wrap;word-break:break-word;margin:4px 0 8px}
  .soc-post-img{width:100%;max-height:340px;object-fit:cover;border-radius:12px;border:1px solid rgba(255,255,255,.1);margin:4px 0 8px}
  .soc-shared{border:1px dashed rgba(212,175,55,.45);border-radius:12px;padding:8px 10px;margin:4px 0 8px;background:rgba(212,175,55,.05)}
  .soc-shared .lbl{font-size:11.5px;color:#f5d76e;font-weight:800}
  /* 🎬 مشغّل الفيديو النظيف بهوية Theniet Go — إطار موحّد يُخفي الشريط الخارجي (بلا شعارات فيسبوك/يوتيوب) */
  .soc-vid{margin:6px 0 8px;background:#000;border:1px solid rgba(212,175,55,.28);border-radius:14px;overflow:hidden;width:100%}
  .soc-vid iframe,.soc-vid video{display:block;width:100%;aspect-ratio:16/9;border:0;background:#000}
  .soc-vid video{object-fit:contain}
  .soc-vid-link{display:inline-flex;align-items:center;gap:8px;margin:6px 0 8px;padding:10px 14px;border-radius:12px;background:rgba(212,175,55,.1);border:1px solid rgba(212,175,55,.4);color:#f5d76e;font-weight:800;font-size:13px;text-decoration:none}
  .soc-react{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;border-top:1px solid rgba(255,255,255,.08);padding-top:8px}
  .soc-react button{border:1px solid rgba(255,255,255,.14);background:rgba(0,0,0,.28);color:#dfe9e4;border-radius:999px;padding:6px 11px;font-family:inherit;font-weight:800;font-size:13px;cursor:pointer}
  .soc-react button.on{border-color:rgba(212,175,55,.8);background:rgba(212,175,55,.2);color:#f5d76e}
  .soc-react button .n{font-size:11.5px;opacity:.9;margin-inline-start:3px}
  .soc-cmt{border-top:1px solid rgba(255,255,255,.08);margin-top:8px;padding-top:8px}
  .soc-cmt .row{display:flex;gap:8px;font-size:13px;color:#dfe9e4;padding:4px 0;line-height:1.6}
  .soc-cmt .row .av{width:26px;height:26px;flex:0 0 auto;border-radius:50%;overflow:hidden;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.08);font-size:13px}
  .soc-cmt .row .av img{width:100%;height:100%;object-fit:cover}
  .soc-cmt .row b{color:#f5d76e;font-weight:800;font-size:12.5px}
  .soc-cmt-in{display:flex;gap:7px;margin-top:7px}
  .soc-cmt-in input{flex:1;padding:9px 11px;border-radius:11px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.35);color:#f4f4f0;font-family:inherit;font-size:14px}
  .soc-cmt-in button{padding:0 14px;border:0;border-radius:11px;background:linear-gradient(135deg,#d4af37,#b8912a);color:#161206;font-weight:900;cursor:pointer;font-family:inherit}
  .soc-cmt .row.reply{margin-inline-start:28px;padding-inline-start:12px;border-inline-start:2px solid rgba(212,175,55,.45)}
  .soc-cmt .c-act{display:flex;gap:8px;margin-top:3px}
  .soc-cmt .c-act button{border:0;background:none;color:#9aa8a0;font:800 11.5px Cairo,system-ui,sans-serif;cursor:pointer;padding:0}
  .soc-cmt .priv{display:inline-block;margin-inline-start:6px;font-size:10.5px;color:#f5d76e}
  .soc-cmt-lock{display:flex;align-items:center;gap:6px;margin-top:6px;font-size:11.5px;color:#cfe6dc;cursor:pointer}
  .soc-prev{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:8px}
  .soc-prev figure{position:relative;margin:0;aspect-ratio:1;border-radius:12px;overflow:hidden;border:1px solid rgba(255,255,255,.12);background:#111}
  .soc-prev img{width:100%;height:100%;object-fit:cover;display:block}
  .soc-prev button{position:absolute;top:4px;left:4px;width:24px;height:24px;border:0;border-radius:50%;background:rgba(0,0,0,.72);color:#fff;cursor:pointer;font-size:13px}
  .soc-av-ch{display:grid;place-items:center;width:100%;height:100%;border-radius:50%;background:#171922;color:#f5d76e;font-weight:900;font-size:18px;border:2px solid #0b0c10}
  .soc-prof{text-align:center}
  .soc-prof .av{width:108px;height:108px;margin:0 auto;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:linear-gradient(145deg,#3a4656,#232b35);color:#fff;font-size:42px;font-weight:900;border:3px solid #d4af37;box-shadow:0 8px 24px rgba(212,175,55,.28)}
  .soc-prof .av img{width:100%;height:100%;object-fit:cover}
  .soc-prof h4{margin:10px 0 4px;font-size:20px;color:#f5d76e}
  .soc-prof .badge{display:inline-block;margin:4px 4px 0;padding:3px 10px;border-radius:999px;background:rgba(212,175,55,.14);color:#f5d76e;font-size:12px;font-weight:800}
  .soc-prof .seen{margin-top:6px;font-size:12.5px;color:#9aa8a0}
  .soc-prof-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:12px 0}
  .soc-prof-stats div{padding:10px 6px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}
  .soc-prof-stats b{display:block;color:#f5d76e;font-size:16px}
  .soc-prof-stats small{color:#9aa8a0;font-size:11px}
  .soc-prof-tabs{display:flex;gap:6px;margin:10px 0}
  .soc-prof-tabs button{flex:1;border:1px solid rgba(255,255,255,.12);background:rgba(0,0,0,.25);color:#dfe9e4;border-radius:12px;padding:9px;font:800 13px Cairo,system-ui,sans-serif;cursor:pointer}
  .soc-prof-tabs button.on{border-color:#d4af37;color:#f5d76e;background:rgba(212,175,55,.14)}
  .soc-prof-post{text-align:right;padding:10px;margin-top:8px;border-radius:14px;border:1px solid rgba(255,255,255,.08);background:rgba(0,0,0,.22)}
  .soc-prof-post img{width:100%;max-height:180px;object-fit:cover;border-radius:10px;margin-top:6px}
  /* 🎁 هدايا المنشورات + 💝 التبرع برصيد Go + 🤝 المبادرة الخيرية */
  .soc-gift-strip{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 4px;padding:7px 8px;border-radius:12px;background:linear-gradient(135deg,rgba(212,175,55,.14),rgba(212,175,55,.05));border:1px solid rgba(212,175,55,.4)}
  .soc-gift-chip{display:inline-flex;align-items:center;gap:5px;border:1px solid rgba(212,175,55,.5);background:rgba(0,0,0,.32);color:#f5e7b0;border-radius:999px;padding:4px 9px;font-size:17px;cursor:pointer;font-family:inherit;line-height:1}
  .soc-gift-chip .gwho{font-size:10.5px;color:#dfe9e4;font-weight:700}
  .soc-charity{margin:6px 0;padding:10px;border-radius:13px;background:linear-gradient(135deg,rgba(220,38,38,.16),rgba(212,175,55,.14));border:1px solid rgba(212,175,55,.55)}
  .soc-charity-btn{width:100%;border:0;border-radius:12px;padding:12px 14px;background:linear-gradient(135deg,#e0b84a,#c0392b);color:#fff;font-weight:900;font-size:15px;cursor:pointer;font-family:inherit;display:flex;flex-direction:column;gap:3px;align-items:center}
  .soc-charity-btn span{font-size:11.5px;font-weight:700;opacity:.95}
  .soc-charity-total{margin-top:8px;text-align:center;font-weight:900;color:#f5d76e;font-size:14px}
  .soc-charity-hidden{margin-top:8px;text-align:center;font-size:12px;color:#9aa8a0}
  .soc-charity-verify{margin-top:8px;font-size:11.5px;line-height:1.7;color:#ffd9d3;background:rgba(192,57,43,.22);border:1px solid rgba(220,38,38,.55);border-radius:10px;padding:8px 10px}
  /* 🤝🚨 زرّا «حالة إنسانية» و«بلاغ مفقود» في أعلى نموذج النشر + حقول المفقود + خريطة الرؤية */
  .soc-comp-kinds{display:flex;gap:8px;margin-bottom:9px}
  .soc-kind-btn{flex:1;border:1px solid rgba(212,175,55,.5);background:linear-gradient(135deg,rgba(212,175,55,.16),rgba(212,175,55,.05));color:#f5d76e;font-family:inherit;font-weight:900;font-size:12.5px;border-radius:12px;padding:10px 8px;cursor:pointer;line-height:1.4}
  .soc-kind-btn.on{border-color:#d4af37;background:linear-gradient(135deg,#e0b84a,#b8912a);color:#161206;box-shadow:0 0 12px rgba(212,175,55,.55)}
  .soc-kind-btn.danger{border-color:rgba(239,68,68,.6);background:linear-gradient(135deg,rgba(239,68,68,.22),rgba(239,68,68,.06));color:#ffb3b3}
  .soc-kind-btn.danger.on{border-color:#ef4444;background:linear-gradient(135deg,#ef4444,#b91c1c);color:#fff;box-shadow:0 0 12px rgba(239,68,68,.6)}
  .soc-miss-fields{display:flex;flex-direction:column;gap:8px;margin-top:4px;padding:11px;border-radius:13px;border:1px solid rgba(239,68,68,.55);background:linear-gradient(135deg,rgba(239,68,68,.12),rgba(0,0,0,.2))}
  .soc-miss-fields .soc-hint{font-size:11.5px;color:#ffb3b3;font-weight:700}
  #socComposer[data-mode="normal"] .soc-charity-only,#socComposer[data-mode="normal"] .soc-miss-only,
  #socComposer[data-mode="charity"] .soc-miss-only,
  #socComposer[data-mode="missing"] .soc-charity-only,#socComposer[data-mode="missing"] .soc-photo-tool,#socComposer[data-mode="missing"] .soc-normal-media,#socComposer[data-mode="missing"] #socCompBody{display:none!important}
  .soc-comp-tools{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:10px}
  .soc-comp-tools .soc-mini,.soc-comp-tools select{width:100%;min-width:0;margin:0;justify-content:center;text-align:center}
  .soc-comp-tools .soc-mini{display:flex;align-items:center;gap:6px;min-height:42px;border-radius:12px;padding:8px}
  .soc-miss-photo{display:flex;align-items:center;justify-content:center;gap:8px;min-height:48px;border:1.5px dashed rgba(239,68,68,.7);border-radius:12px;background:rgba(239,68,68,.12);color:#fecaca;font-weight:900;cursor:pointer}
  .soc-vidprev{position:relative;margin-top:8px;border-radius:14px;overflow:hidden;border:1px solid rgba(255,255,255,.12);background:#0b0e11}
  .soc-vidprev iframe,.soc-vidprev video{display:block;width:100%;aspect-ratio:16/9;border:0;background:#000}
  .soc-vidprev button{position:absolute;top:8px;left:8px;width:28px;height:28px;border:0;border-radius:50%;background:rgba(0,0,0,.75);color:#fff;cursor:pointer}
  #socCompGo{width:100%!important;margin-top:10px;min-height:46px;border-radius:12px}
  @media(max-width:520px){.soc-comp-tools{grid-template-columns:1fr 1fr}}
  .soc-sight-btn{display:block;width:100%;margin:7px 0;border:1px solid rgba(239,68,68,.65);background:linear-gradient(135deg,rgba(239,68,68,.22),rgba(212,175,55,.1));color:#ffd9d3;font-family:inherit;font-weight:900;font-size:13px;border-radius:11px;padding:10px;cursor:pointer}
  .soc-sight-row{margin-top:7px;border:1px solid rgba(239,68,68,.5);border-radius:12px;padding:8px;background:rgba(0,0,0,.3)}
  .soc-sight-row .ss-time{font-size:12px;color:#f5d76e;font-weight:800;margin-bottom:5px}
  .soc-sight-row .ss-map{width:100%;height:150px;border-radius:10px;border:1px solid rgba(212,175,55,.4);overflow:hidden}
  .soc-missing{margin:6px 0;padding:11px;border-radius:14px;border:1.5px solid rgba(239,68,68,.75);background:linear-gradient(160deg,rgba(239,68,68,.2),rgba(0,0,0,.28));box-shadow:0 0 16px rgba(239,68,68,.28)}
  .soc-missing .sm-alert{display:flex;align-items:center;gap:7px;font-weight:900;color:#ffe0e0;font-size:14px;background:rgba(220,38,38,.35);border-radius:10px;padding:8px 10px;margin-bottom:8px}
  .soc-missing .sm-alert .pulse{animation:socMissPulse 1.1s ease-in-out infinite}
  @keyframes socMissPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.55;transform:scale(1.18)}}
  .soc-missing .sm-grid{display:grid;grid-template-columns:auto 1fr;gap:5px 10px;font-size:13px;line-height:1.7}
  .soc-missing .sm-k{color:#f5d76e;font-weight:800;white-space:nowrap}
  .soc-missing .sm-call{display:inline-flex;align-items:center;gap:6px;margin-top:9px;border:0;border-radius:11px;padding:11px 15px;background:linear-gradient(135deg,#22c55e,#15803d);color:#fff;font-family:inherit;font-weight:900;font-size:14px;text-decoration:none;cursor:pointer}
  .soc-map-pick{width:100%;height:260px;border-radius:12px;border:1px solid rgba(212,175,55,.45);margin:8px 0}
  .soc-map-pick .leaflet-container,.soc-sight-row .ss-map .leaflet-container{background:#0a0f0d}
  .soc-gift-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:6px}
  .soc-gift-pick{display:flex;flex-direction:column;align-items:center;gap:4px;padding:10px 4px;border-radius:13px;border:1px solid rgba(255,255,255,.14);background:rgba(0,0,0,.3);color:#f4f4f0;cursor:pointer;font-family:inherit}
  .soc-gift-pick:hover{border-color:rgba(212,175,55,.75);background:rgba(212,175,55,.14)}
  .soc-gift-pick .gi{font-size:26px;line-height:1}
  .soc-gift-pick .gn{font-size:10.5px;font-weight:800;text-align:center}
  .soc-gift-pick .gp{font-size:10.5px;color:#f5d76e;font-weight:900}
  .soc-gift-zoom{position:fixed;inset:0;z-index:100001;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.82);padding:20px}
  .soc-gift-stage{display:flex;flex-direction:column;align-items:center;gap:14px;text-align:center}
  .soc-gift-stage .big{font-size:120px;line-height:1;filter:drop-shadow(0 10px 30px rgba(212,175,55,.6));animation:socGiftPop 1.1s ease-out}
  .soc-gift-stage .who{color:#f5d76e;font-weight:900;font-size:16px}
  .soc-gift-stage .nm{color:#dfe9e4;font-weight:700;font-size:13.5px}
  .soc-gift-stage .sig{color:#9aa8a0;font-size:11.5px;letter-spacing:1px}
  /* 🧽 هدية سبونج بوب — SVG ملوّن متحرّك (بديل إيموجي الكيبورد 🧽/😍) بعيون قلبين نابضين وقفز مبهج */
  .sponge-svg{height:32px;width:auto;display:inline-block;vertical-align:middle}
  @keyframes spgHop{0%,100%{transform:translateY(0)}50%{transform:translateY(-9px)}}
  @keyframes spgBeat{0%,100%{transform:scale(1)}30%{transform:scale(1.3)}60%{transform:scale(.94)}}
  .sponge-svg .spg-hop{animation:spgHop .9s ease-in-out infinite}
  .sponge-svg .spg-beat{transform-box:fill-box;transform-origin:center;animation:spgBeat .8s ease-in-out infinite}
  .sponge-svg .spg-beat:last-of-type{animation-delay:.14s}
  .soc-gift-item b .sponge-svg{height:30px}
  .soc-gift-pick .gi .sponge-svg{height:34px;display:block;margin:0 auto}
  .soc-gift-chip .sponge-svg{height:22px}
  .soc-gift-log .sponge-svg,.soc-gifter-row .sponge-svg{height:20px}
  .soc-gift-stage .big .sponge-svg{height:180px;display:block}
  .soc-gift-stage .em .sponge-svg{height:180px;display:block;filter:drop-shadow(0 0 26px rgba(245,215,110,.85))}
  .horse-svg,.tiger-svg{height:32px;width:auto;display:inline-block;vertical-align:middle}
  .soc-gift-item b .horse-svg,.soc-gift-item b .tiger-svg{height:30px}
  .soc-gift-pick .gi .horse-svg,.soc-gift-pick .gi .tiger-svg{height:34px;display:block;margin:0 auto}
  .soc-gift-chip .horse-svg,.soc-gift-chip .tiger-svg{height:22px}
  .soc-gift-log .horse-svg,.soc-gift-log .tiger-svg,.soc-gifter-row .horse-svg,.soc-gifter-row .tiger-svg{height:20px}
  .soc-gift-stage .big .horse-svg,.soc-gift-stage .big .tiger-svg{height:180px;display:block}
  .soc-gift-stage .em .horse-svg,.soc-gift-stage .em .tiger-svg{height:180px;display:block;filter:drop-shadow(0 0 26px rgba(245,215,110,.85))}
  .horse-svg .horse-run{animation:horseRun .9s ease-in-out infinite}
  @keyframes horseRun{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
  .horse-svg .hl{transform-box:fill-box;transform-origin:top center;animation:horseLeg .5s ease-in-out infinite alternate}
  .horse-svg .hl2{animation-delay:.12s}.horse-svg .hl3{animation-delay:.06s}.horse-svg .hl4{animation-delay:.18s}
  @keyframes horseLeg{from{transform:rotate(-15deg)}to{transform:rotate(15deg)}}
  .horse-svg .mane{transform-box:fill-box;transform-origin:bottom right;animation:horseMane .8s ease-in-out infinite alternate}
  .horse-svg .m2{animation-delay:.15s}.horse-svg .m3{animation-delay:.3s}
  @keyframes horseMane{from{transform:rotate(-6deg)}to{transform:rotate(6deg)}}
  .horse-svg .tail{transform-box:fill-box;transform-origin:right center;animation:horseTail .7s ease-in-out infinite alternate}
  @keyframes horseTail{from{transform:rotate(-8deg)}to{transform:rotate(8deg)}}
  .soc-gift-stage .em.gallop{animation:socGallop 3.6s ease-in-out forwards;position:relative;left:-38%}
  @keyframes socGallop{0%{left:-42%;transform:translateY(12px)}25%{transform:translateY(-20px)}50%{transform:translateY(8px)}75%{transform:translateY(-22px)}100%{left:56%;transform:translateY(-6px)}}
  .tiger-svg .tiger-head{transform-box:fill-box;transform-origin:center;animation:tigerRoar 1.4s ease-in-out infinite}
  @keyframes tigerRoar{0%,100%{transform:scale(1)}45%{transform:scale(1.06)}}
  .tiger-svg .tiger-jaw{transform-box:fill-box;transform-origin:top center;animation:tigerJaw .85s ease-in-out infinite}
  @keyframes tigerJaw{0%,100%{transform:scaleY(1)}50%{transform:scaleY(1.6)}}
  .tiger-svg .tiger-eyes{animation:tigerGlow 1.3s ease-in-out infinite}
  @keyframes tigerGlow{0%,100%{filter:drop-shadow(0 0 3px rgba(255,120,0,.6))}50%{filter:drop-shadow(0 0 12px rgba(255,200,0,1))}}
  .soc-gift-stage .em.tigerpulse{animation:socTiger 1.6s ease-in-out infinite}
  @keyframes socTiger{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}
  /* 🎁 الهدايا الجديدة المرسومة بالكود (Custom Animated SVG — بلا إيموجي كيبورد) بتوقيع matene hamza */
  .gfxgift{height:32px;width:auto;display:inline-block;vertical-align:middle}
  .gfxp{width:26px;height:26px;display:block}
  .gfx-sig{font-size:8.5px;fill:#c9a227;font-family:'Cairo',sans-serif;font-weight:700;letter-spacing:.4px}
  .soc-gift-item b .gfxgift{height:30px}
  .soc-gift-pick .gi .gfxgift{height:34px;display:block;margin:0 auto}
  .soc-gift-chip .gfxgift{height:22px}
  .soc-gift-log .gfxgift,.soc-gifter-row .gfxgift{height:20px}
  .soc-gift-stage .big .gfxgift,.soc-gift-stage .em .gfxgift{height:190px;display:block;filter:drop-shadow(0 0 26px rgba(245,215,110,.85))}
  .soc-gift-stage .em.wave{animation:socWaveG 4.6s ease-in-out forwards}
  @keyframes socWaveG{0%{transform:scale(.7) rotate(-4deg);opacity:0}20%{transform:scale(1.1) rotate(2deg);opacity:1}80%{transform:scale(1);opacity:1}100%{transform:scale(1.08);opacity:0}}
  /* 🇩🇿 علم الجزائر الخفّاق */
  .dzflag-svg .dz-wave{transform-box:fill-box;transform-origin:left center;animation:dzWave 1.6s ease-in-out infinite}
  @keyframes dzWave{0%,100%{transform:skewY(0deg) scaleX(1)}25%{transform:skewY(-3deg) scaleX(.985)}75%{transform:skewY(3deg) scaleX(.985)}}
  /* 🏹 طفل كيوبيد */
  .cupid-svg .cp-fly{transform-box:fill-box;transform-origin:center;animation:cpFly 2.2s ease-in-out infinite}
  @keyframes cpFly{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-10px) rotate(2deg)}}
  .cupid-svg .cp-wing{transform-box:fill-box;transform-origin:right center;animation:cpWingW .5s ease-in-out infinite alternate}
  .cupid-svg .cp-w2{transform-origin:left center}
  @keyframes cpWingW{from{transform:scaleX(.82)}to{transform:scaleX(1.06)}}
  .cupid-svg .cp-arrow{transform-box:fill-box;transform-origin:left center;animation:cpArrow 2.2s ease-in-out infinite}
  @keyframes cpArrow{0%,60%,100%{transform:translateX(0)}30%{transform:translateX(14px)}}
  /* 💋 قبلة الحب المتفجّرة */
  .lovekiss-svg .lk-lips{transform-box:fill-box;transform-origin:center;animation:lkPulse .9s ease-in-out infinite}
  @keyframes lkPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}
  .soc-gift-stage .em.burst{animation:lkBurst 3.4s ease-in-out forwards}
  @keyframes lkBurst{0%{transform:scale(.7);opacity:0}25%{transform:scale(1.25);opacity:1}70%{transform:scale(1);opacity:1}100%{transform:scale(1.5);opacity:0}}
  /* 🐱 رقصة القطط */
  .catdance-svg .ct-dance{transform-box:fill-box;transform-origin:bottom center}
  .catdance-svg .ct-left{animation:ctDance .7s ease-in-out infinite}
  .catdance-svg .ct-right{animation:ctDance .7s ease-in-out infinite;animation-delay:.35s}
  @keyframes ctDance{0%,100%{transform:translateY(0) rotate(-5deg)}50%{transform:translateY(-9px) rotate(5deg)}}
  .catdance-svg .ct-tail{transform-box:fill-box;transform-origin:left center;animation:ctTail .6s ease-in-out infinite alternate}
  .catdance-svg .ct-right .ct-tail{transform-origin:right center}
  @keyframes ctTail{from{transform:rotate(-12deg)}to{transform:rotate(14deg)}}
  /* ✨ الخط العربي الفني (السلام عليكم · مرحباً) */
  .sl-ar,.mr-ar{font-size:33px;font-weight:900;fill:#f7e08a;font-family:'Cairo','Amiri',serif}
  .salam-svg .sl-ar,.marhaba-svg .mr-ar{animation:gfxGlow 1.8s ease-in-out infinite}
  @keyframes gfxGlow{0%,100%{filter:drop-shadow(0 0 4px rgba(245,215,110,.7))}50%{filter:drop-shadow(0 0 15px rgba(255,225,120,1))}}
  .salam-svg .sl-spark,.marhaba-svg .mr-spark{transform-box:fill-box;transform-origin:center;animation:gfxSpark 1.4s ease-in-out infinite}
  @keyframes gfxSpark{0%,100%{opacity:.4;transform:scale(.85)}50%{opacity:1;transform:scale(1.15)}}
  /* 👑 التاج الملكي النازل */
  .soc-gift-stage .em.crown-drop{animation:rcDrop 4.2s ease-in-out forwards}
  @keyframes rcDrop{0%{transform:translateY(-46vh) scale(.4);opacity:0}25%{transform:translateY(0) scale(1.15);opacity:1}45%{transform:translateY(6px) scale(.72)}80%{transform:translateY(2px) scale(.62);opacity:1}100%{transform:translateY(-14vh) scale(.5);opacity:0}}
  .royalcrown-svg .rc-crown{transform-box:fill-box;transform-origin:center bottom;animation:rcShine 1.5s ease-in-out infinite}
  @keyframes rcShine{0%,100%{filter:drop-shadow(0 0 8px rgba(245,215,110,.6))}50%{filter:drop-shadow(0 0 22px rgba(255,225,120,1))}}
  /* 💰 صندوق الكنز الذهبي */
  .treasure-svg .tr-lid{transform-box:fill-box;transform-origin:left bottom;animation:trLid 1.2s ease-in-out infinite alternate}
  @keyframes trLid{from{transform:rotate(-4deg)}to{transform:rotate(-16deg)}}
  .treasure-svg .tr-coins{transform-box:fill-box;transform-origin:center;animation:trCoins 1.1s ease-in-out infinite}
  @keyframes trCoins{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
  /* 💳🛡️ رواق الشحن والرصيد (نافذة الزبون) */
  .soc-topup-tabs{display:flex;gap:8px;margin-bottom:10px}
  .soc-topup-tabs button{flex:1;border:1px solid rgba(212,175,55,.45);border-radius:12px;background:rgba(212,175,55,.08);color:#e8f0ec;font:inherit;font-weight:900;padding:11px;cursor:pointer}
  .soc-topup-tabs button.on{background:linear-gradient(135deg,#d4af37,#8a6a10);color:#161206;border-color:#f5d76e}
  .soc-topup-packs{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin:6px 0}
  .soc-topup-pack{display:flex;flex-direction:column;align-items:center;gap:3px;border:1px solid rgba(212,175,55,.4);border-radius:13px;background:rgba(212,175,55,.08);color:#f4f4f0;padding:12px;font:inherit;cursor:pointer}
  .soc-topup-pack.on{border-color:#f5d76e;background:linear-gradient(160deg,rgba(212,175,55,.32),rgba(212,175,55,.1));box-shadow:0 0 14px rgba(212,175,55,.45)}
  .soc-topup-pack b{font-size:18px;color:#f5d76e}
  .soc-topup-pack span{font-size:12.5px;font-weight:800}
  .soc-topup-quick{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}
  .soc-topup-quick button{flex:1;min-width:70px;border:1px solid rgba(212,175,55,.4);border-radius:11px;background:rgba(212,175,55,.08);color:#f5d76e;font:inherit;font-weight:900;padding:9px;cursor:pointer}
  .soc-topup-quick button:hover{background:rgba(212,175,55,.22)}
  /* 🌐 أيقونة التواصل الاجتماعي الذهبية + 🛍️ زرّ العودة العائم إلى خدمات ثنية الحد */
  .soc-ubtn.soc-social-gold{border:1px solid rgba(212,175,55,.75);background:linear-gradient(160deg,rgba(212,175,55,.28),rgba(212,175,55,.08));box-shadow:0 0 10px rgba(212,175,55,.45)}
  .soc-social-gold svg{filter:drop-shadow(0 0 4px rgba(245,215,110,.85))}
  .soc-back-services{position:fixed;top:10px;inset-inline-start:12px;z-index:100050;border:1px solid rgba(212,175,55,.8);background:linear-gradient(160deg,#1c2a24,#0f1714);color:#f5d76e;font-family:inherit;font-weight:900;font-size:13.5px;padding:11px 16px;border-radius:999px;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.5),0 0 18px rgba(212,175,55,.4)}
  .soc-back-services:hover{background:rgba(212,175,55,.2)}
  @keyframes socGiftPop{0%{transform:scale(.3) rotate(-12deg);opacity:0}45%{transform:scale(1.25) rotate(6deg);opacity:1}75%{transform:scale(.96) rotate(-2deg)}100%{transform:scale(1) rotate(0);opacity:1}}
  .soc-heart-glow{animation:socHeartGlow 1s ease-in-out 3}
  @keyframes socHeartGlow{0%,100%{filter:drop-shadow(0 0 6px rgba(239,68,68,.6))}50%{filter:drop-shadow(0 0 40px rgba(239,68,68,1))}}
  .soc-charity-btn-mini{border:1px solid rgba(212,175,55,.7);background:rgba(212,175,55,.16);color:#f5d76e;border-radius:999px;padding:6px 11px;font-family:inherit;font-weight:800;font-size:13px;cursor:pointer}
  .soc-charity-btn-mini.on{background:linear-gradient(135deg,#e0b84a,#c0392b);color:#fff;border-color:#e0b84a}
  .soc-charity-row{display:flex;gap:8px;align-items:stretch;margin-bottom:8px}
  .soc-charity-row .soc-charity-btn{width:auto;flex:1}
  .soc-charity-row .soc-charity-btn-mini{flex:0 0 auto;display:flex;align-items:center;justify-content:center;padding:0 14px}
  .soc-docs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(108px,1fr));gap:8px;margin-top:8px}
  .soc-docs-grid img{width:100%;border-radius:11px;border:1px solid rgba(212,175,55,.5);display:block;cursor:zoom-in}
  .soc-charity-badge{display:inline-block;font-size:11px;font-weight:900;border-radius:999px;padding:3px 9px;margin-bottom:6px}
  .soc-charity-badge.pending{background:rgba(234,179,8,.18);color:#fde047;border:1px solid rgba(234,179,8,.6)}
  .soc-charity-badge.rejected{background:rgba(239,68,68,.18);color:#fca5a5;border:1px solid rgba(239,68,68,.6)}
  /* 💬 محادثة البائع */
  .soc-anon{display:flex;align-items:center;gap:7px;font-size:12px;color:#cfe6dc;background:rgba(212,175,55,.09);border:1px solid rgba(212,175,55,.4);border-radius:11px;padding:8px 10px;margin-bottom:8px;cursor:pointer}
  .soc-anon.on{background:rgba(34,197,94,.14);border-color:rgba(34,197,94,.55);color:#bbf7d0}
  .soc-anon b{margin-right:auto}
  .soc-att{display:flex;gap:6px}
  .soc-att button{width:38px;height:38px;flex:0 0 auto;border-radius:50%;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.07);color:#fff;font-size:17px;cursor:pointer;font-family:inherit}
  .soc-att button.rec{background:linear-gradient(135deg,#ef4444,#b91c1c);border-color:#f87171;animation:socPulse 1s infinite}
  .soc-cmsg-img{max-width:200px;border-radius:12px;border:1px solid rgba(255,255,255,.12);display:block}
  .soc-cmsg audio{max-width:210px}
  .soc-cmsg-loc{display:inline-block;font-size:12.5px;color:#f5d76e;text-decoration:none;background:rgba(212,175,55,.14);border:1px solid rgba(212,175,55,.45);border-radius:10px;padding:6px 10px;font-weight:800}
  /* 🎮 العب مع صديقك: بطاقة الدعوة + قائمة الألعاب + نافذة اللعب */
  .soc-gcard{max-width:82%;border:1px solid rgba(212,175,55,.6);border-radius:16px;padding:12px 14px;background:linear-gradient(135deg,#141109,#0b0f17 60%);box-shadow:0 10px 26px rgba(0,0,0,.4);color:#f4f4f0}
  .soc-gcard.me{align-self:flex-start}
  .soc-gcard.you{align-self:flex-end}
  .soc-gcard .t{font-weight:800;font-size:14px;color:#f5d76e;line-height:1.7}
  .soc-gcard .s{font-size:11px;opacity:.7;margin-top:4px}
  .soc-gcard .play{margin-top:9px;width:100%;border:0;border-radius:11px;padding:11px;background:linear-gradient(135deg,#d4af37,#b8912a);color:#161206;font-weight:900;font-size:14px;cursor:pointer;font-family:inherit}
  .soc-gpick{display:flex;flex-direction:column;gap:10px}
  .soc-gpick button{display:flex;align-items:center;gap:12px;border:1px solid rgba(212,175,55,.45);border-radius:14px;background:rgba(212,175,55,.08);color:#f4f4f0;padding:14px;font:inherit;font-weight:800;font-size:16px;cursor:pointer;text-align:right}
  .soc-gpick button b{font-size:24px}
  .soc-gpick button small{margin-right:auto;color:#9aa8a0;font-weight:600;font-size:12px}
  .soc-game{position:fixed;inset:0;z-index:99999;background:radial-gradient(900px 500px at 50% -10%,#1a1710 0%,#05080a 60%);display:flex;align-items:center;justify-content:center;font-family:Cairo,system-ui,sans-serif;direction:rtl}
  .soc-game-wrap{width:100%;height:100%;max-width:560px;display:flex;flex-direction:column;padding:10px;gap:8px;box-sizing:border-box}
  .soc-game-top{display:flex;align-items:center;gap:6px;flex-wrap:wrap;color:#f5d76e;font-weight:900;font-size:15px}
  .soc-gbtn{border:1px solid rgba(212,175,55,.5);background:rgba(212,175,55,.12);color:#f5d76e;border-radius:10px;padding:8px 10px;font:inherit;font-weight:800;font-size:12px;cursor:pointer}
  .soc-gbtn.no{border-color:rgba(239,68,68,.5);background:rgba(239,68,68,.14);color:#fca5a5}
  .soc-game-body{flex:1;overflow:auto;display:flex;align-items:center;justify-content:center}
  .soc-game-foot{display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:center;color:#cfe6dc;font-size:13px}
  .soc-game-foot button{border:0;border-radius:12px;padding:12px 16px;background:linear-gradient(135deg,#d4af37,#b8912a);color:#161206;font:inherit;font-weight:900;cursor:pointer}
  .soc-game-foot button.ghost{background:rgba(255,255,255,.1);color:#f4f4f0}
  /* 💬 إشعار الرسائل الخاص داخل شاشة اللعب (Private Toast) — يراه اللاعب وحده */
  .soc-pt-wrap{position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:100001;display:flex;flex-direction:column;gap:8px;width:min(94vw,420px);pointer-events:none}
  .soc-pt{pointer-events:auto;display:flex;align-items:center;gap:10px;background:linear-gradient(160deg,#141b20,#0d1418);border:1px solid rgba(212,175,55,.6);border-radius:16px;padding:10px 12px;box-shadow:0 16px 50px rgba(0,0,0,.6),0 0 0 1px rgba(212,175,55,.15);animation:socPtIn .35s ease}
  @keyframes socPtIn{from{opacity:0;transform:translateY(-14px)}to{opacity:1;transform:none}}
  .soc-pt .av{width:42px;height:42px;border-radius:50%;overflow:hidden;flex:0 0 auto;display:flex;align-items:center;justify-content:center;font-size:22px;background:#0f1714;border:2px solid rgba(212,175,55,.55)}
  .soc-pt .av img{width:100%;height:100%;object-fit:cover}
  .soc-pt .mn{flex:1;min-width:0}
  .soc-pt .nm{color:#f5d76e;font-weight:900;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .soc-pt .bd{color:#e7efe9;font-size:12.5px;line-height:1.5;max-height:2.9em;overflow:hidden;text-overflow:ellipsis}
  .soc-pt .rp{flex:0 0 auto;border:0;border-radius:11px;padding:8px 11px;background:linear-gradient(135deg,#d4af37,#b8912a);color:#161206;font:inherit;font-weight:900;font-size:12px;cursor:pointer}
  .soc-pt .xx{flex:0 0 auto;border:1px solid rgba(255,255,255,.2);background:transparent;color:#cfe6dc;border-radius:50%;width:24px;height:24px;line-height:1;cursor:pointer;font-size:12px}
  .soc-track{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;max-width:320px;width:100%}
  .soc-cell{aspect-ratio:1;border:1px solid rgba(255,255,255,.12);border-radius:9px;display:flex;align-items:center;justify-content:center;font-size:16px;background:rgba(255,255,255,.04);min-width:0}
  .soc-cell.fin{border-color:#d4af37;background:rgba(212,175,55,.16)}
  .soc-die{font-size:40px}
  .soc-uno{display:flex;flex-direction:column;gap:10px;width:100%;max-width:420px}
  .soc-uno .discard{align-self:center;width:78px;height:110px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:900;color:#fff;border:3px solid #fff;box-shadow:0 8px 20px rgba(0,0,0,.5)}
  .soc-uno .hand{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}
  .soc-uno .hand button{width:52px;height:74px;border-radius:10px;border:2px solid #fff;color:#fff;font-weight:900;font-size:18px;cursor:pointer}
  .soc-uno .hand button.dim{opacity:.4}
  /* 🎮 صالة الألعاب العامة: خيار 🌐 غرفة/📩 دعوة + شريط الغرفة + زرّ الصالة في قائمة التواصل */
  .soc-hall-pick{display:flex;flex-direction:column;gap:10px}
  .soc-hall-pick button{display:flex;align-items:center;gap:12px;border:1px solid rgba(212,175,55,.45);border-radius:14px;background:rgba(212,175,55,.08);color:#f4f4f0;padding:14px;font:inherit;cursor:pointer;text-align:right}
  .soc-hall-pick button b{font-size:26px}
  .soc-hall-pick button span{display:flex;flex-direction:column;gap:2px}
  .soc-hall-pick button strong{font-weight:900;font-size:15px}
  .soc-hall-pick button small{color:#9aa8a0;font-weight:600;font-size:11.5px}
  .soc-hall-pick button.inv{border-color:rgba(59,130,246,.5);background:rgba(59,130,246,.1)}
  .soc-room-st{font-size:11.5px;font-weight:700;color:#cfe6dc;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);border-radius:9px;padding:5px 8px}
  .soc-hall-btn{width:100%;margin:2px 0 8px;border:1px solid rgba(212,175,55,.5);background:linear-gradient(135deg,rgba(212,175,55,.22),rgba(212,175,55,.08));color:#f5d76e;border-radius:12px;padding:11px;font:inherit;font-weight:900;font-size:14px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px}
  .soc-hall-btn .g-ico{filter:drop-shadow(0 1px 2px rgba(0,0,0,.6))}
  /* ⏱️ مؤقّت الدور 15ث + 🤖 الروبوت البديل · 👑 جاكارو · 👁️ المشاهدة · ⭐ ملف اللاعب */
  .soc-turn-timer{font-weight:900;font-size:12.5px;color:#f5d76e;background:rgba(212,175,55,.12);border:1px solid rgba(212,175,55,.45);border-radius:999px;padding:4px 10px}
  .soc-jack{display:flex;flex-direction:column;gap:12px;width:100%;max-width:400px}
  .soc-jack .lane{border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:8px;background:rgba(255,255,255,.03)}
  .soc-jack .lane b{font-size:12.5px;color:#cfe6dc;display:block;margin-bottom:5px}
  .soc-jack .cells{display:grid;grid-template-columns:repeat(11,1fr);gap:3px}
  .soc-jack .jc{aspect-ratio:1;border:1px solid rgba(255,255,255,.1);border-radius:6px;display:flex;align-items:center;justify-content:center;font-size:11px;background:rgba(255,255,255,.03);min-width:0;overflow:hidden}
  .soc-jack .jc.fin{border-color:#d4af37;background:rgba(212,175,55,.18)}
  .soc-empty{text-align:center;color:#9aa8a0;font-size:13px;font-weight:700;padding:22px 8px}
  /* 🎱 8 بول — عدّاد الكرات المُسقطة تحت صورة كل لاعب */
  .soc-pk{display:inline-flex;gap:3px;flex-wrap:wrap;align-items:center;vertical-align:middle}
  .soc-pk i{width:15px;height:15px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:8.5px;font-weight:900;color:#101418;font-style:normal;border:1px solid rgba(0,0,0,.55);box-shadow:inset 0 1px 1px rgba(255,255,255,.55)}
  /* 🃏 UNO — طاولة دائرية مضيئة + مروحة أوراق حقيقية + زرّ UNO! */
  .uno-wrap{display:flex;flex-direction:column;gap:10px;width:100%;max-width:430px;margin:0 auto}
  .uno-table{position:relative;width:100%;max-width:352px;aspect-ratio:1/1;margin:0 auto;border-radius:50%;background:radial-gradient(circle at 50% 40%,#3f8ee6,#17509c 62%,#0a2f66);box-shadow:0 18px 46px rgba(0,0,0,.6),inset 0 0 70px rgba(120,200,255,.35)}
  .uno-arrows{position:absolute;inset:9%;border-radius:50%;border:2px dashed rgba(198,238,255,.5);animation:unoSpin 9s linear infinite}
  @keyframes unoSpin{to{transform:rotate(360deg)}}
  .uno-pseat{position:absolute;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:2px;z-index:3}
  .uno-pseat.top{top:6px}
  .uno-pseat.bot{bottom:6px}
  .uno-pseat b{font-size:11px;font-weight:800;color:#eaf4ff;max-width:118px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-shadow:0 1px 3px rgba(0,0,0,.7)}
  .uno-pseat .av{width:46px;height:46px;border-radius:50%;overflow:hidden;display:flex;align-items:center;justify-content:center;border:2.5px solid rgba(212,175,55,.85);background:#0f1714;font-size:22px;box-shadow:0 5px 14px rgba(0,0,0,.5)}
  .uno-pseat .av img{width:100%;height:100%;object-fit:cover}
  .uno-count{position:absolute;font-weight:900;font-size:12px;color:#fff;background:linear-gradient(135deg,#e23b3b,#8f1b1b);border:2px solid #fff;border-radius:999px;min-width:26px;text-align:center;padding:2px 6px;z-index:4;box-shadow:0 3px 8px rgba(0,0,0,.5)}
  .uno-count.top{top:52px;right:20%}
  .uno-count.bot{bottom:52px;left:20%}
  .uno-center{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
  .uno-discard{width:74px;height:106px;border-radius:13px;display:flex;align-items:center;justify-content:center;border:4px solid #fff;box-shadow:0 10px 26px rgba(0,0,0,.55)}
  .uno-discard .uv{font-size:30px;font-weight:900;line-height:1;display:flex;align-items:center;justify-content:center}
  .uno-discard .uv svg{width:38px;height:38px;display:block}
  .uno-discard .uv .pv{font-size:30px}
  .uno-colorchip{position:absolute;bottom:15%;left:50%;transform:translateX(-50%);width:58px;height:15px;border-radius:999px;box-shadow:0 0 16px rgba(255,255,255,.55);border:2px solid rgba(255,255,255,.9)}
  .uno-dir{position:absolute;top:12%;left:50%;transform:translateX(-50%);display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;color:#dff1ff;background:rgba(0,0,0,.38);border-radius:999px;padding:3px 10px;z-index:3}
  .uno-fan{display:flex;justify-content:center;align-items:flex-end;min-height:110px;padding-top:6px}
  .uno-fan .ucard{margin:0 -6px}
  .ucard{width:66px;height:96px;border-radius:11px;border:3px solid #fff;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 8px 18px rgba(0,0,0,.5);transition:transform .13s;font-weight:900;padding:0}
  .ucard:active{transform:translateY(-9px)}
  .ucard .uv{font-size:26px;font-weight:900;line-height:1;display:flex;align-items:center;justify-content:center}
  .ucard .uv svg{width:34px;height:34px;display:block}
  .ucard .uv .pv{font-size:26px}
  .ucard.wild{border-color:#fff;box-shadow:0 0 0 3px rgba(212,175,55,.75),0 8px 18px rgba(0,0,0,.5)}
  .ucard.dim{opacity:.42;filter:grayscale(.4)}
  .uno-call{border:0;border-radius:12px;padding:10px 16px;font:inherit;font-weight:900;font-size:14px;cursor:pointer;background:linear-gradient(135deg,#ffd257,#e0a712);color:#2b1000;box-shadow:0 0 18px rgba(255,210,80,.8);animation:socVsPulse 1.1s infinite}
  .uno-pick{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
  .uno-pick button{height:66px;border-radius:14px;border:3px solid rgba(255,255,255,.85);cursor:pointer}
  /* 👑 جاكارو مجنونة — طاولة خشبية دائرية بحفر + حلقة وسطى ملوّنة + كرات زجاجية 3D + مروحة أوراق */
  .jack-wrap{display:flex;flex-direction:column;align-items:center;gap:8px;width:100%;max-width:430px;margin:0 auto}
  .jack-cv{display:block;margin:0 auto;border-radius:20px;touch-action:none;box-shadow:0 16px 42px rgba(0,0,0,.62)}
  .jack-hand{display:flex;justify-content:center;align-items:flex-end;min-height:116px;padding-top:2px}
  .jack-hand .jcard{margin:0 -7px}
  .jcard{position:relative;width:62px;height:92px;border-radius:10px;background:linear-gradient(160deg,#ffffff,#eae6dd);border:1px solid #c9c3b6;box-shadow:0 8px 18px rgba(0,0,0,.5);cursor:pointer;transition:transform .13s;overflow:hidden;padding:0;font:inherit}
  .jcard:active{transform:translateY(-9px)}
  .jcard.sel{transform:translateY(-15px);box-shadow:0 0 0 3px #f5d76e,0 12px 22px rgba(0,0,0,.6)}
  .jcard .rk{position:absolute;top:3px;right:5px;font-size:14px;font-weight:900;color:#1b1e24;line-height:1}
  .jcard .suit{position:absolute;top:20px;right:5px;width:14px;height:14px}
  .jcard .big{position:absolute;left:0;right:0;bottom:16px;text-align:center;font-size:24px;font-weight:900;color:#14171c;letter-spacing:-1px;line-height:1}
  .jcard .tag{position:absolute;left:0;right:0;bottom:3px;text-align:center;font-size:8.5px;font-weight:800;color:#8a8f98;letter-spacing:.4px}
  .jcard.red .rk,.jcard.red .big{color:#d32029}
  .jcard.dim{opacity:.45;filter:grayscale(.4)}
  .jcard.jk{background:linear-gradient(160deg,#2a2140,#15111f);border-color:#f5d76e}
  .jcard.jk .rk,.jcard.jk .big{color:#f5d76e;font-size:19px}
  .soc-live-badge{display:inline-flex;align-items:center;gap:2px;margin-right:4px;font-size:10px;font-weight:900;color:#04120d;background:linear-gradient(135deg,#22c55e,#15803d);border-radius:999px;padding:1px 7px;vertical-align:middle}
  .soc-spect-note{text-align:center;font-size:12px;color:#f5d76e;background:rgba(212,175,55,.1);border:1px dashed rgba(212,175,55,.5);border-radius:12px;padding:8px;margin-top:6px}
  .soc-prof-card{border:1px solid rgba(212,175,55,.35);border-radius:14px;background:rgba(212,175,55,.06);padding:12px;margin-top:10px}
  .soc-prof-stats{display:flex;gap:8px;justify-content:space-between;text-align:center;margin:8px 0}
  .soc-prof-stats>div{flex:1;background:rgba(0,0,0,.25);border-radius:11px;padding:8px 4px}
  .soc-prof-stats b{display:block;font-size:16px;color:#f5d76e}
  .soc-prof-stats small{font-size:10.5px;color:#9aa8a0}
  .soc-gifter-row{display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:10px;background:rgba(255,255,255,.045);margin-top:6px}
  .soc-gifter-row .rk{font-size:17px}
  .soc-gifter-row .nm{flex:1;font-size:12.5px;font-weight:700}
  .soc-gifter-row b{color:#f5d76e;font-size:12px}
  .soc-gift-log{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
  .soc-gift-log span{font-size:11.5px;border:1px solid rgba(212,175,55,.35);border-radius:999px;padding:3px 8px;background:rgba(212,175,55,.08)}
  .soc-xpbar{height:8px;border-radius:999px;background:rgba(0,0,0,.35);overflow:hidden;border:1px solid rgba(212,175,55,.3)}
  .soc-xpbar i{display:block;height:100%;background:linear-gradient(90deg,#d4af37,#f5d76e)}
  .soc-live-row{display:flex;flex-direction:column;gap:6px;margin-top:6px}
  .soc-live-row .soc-live-badge{width:100%;justify-content:space-between;padding:7px 10px;border-radius:12px}
  .soc-live-row .soc-live-badge button{border:0;border-radius:999px;padding:4px 10px;font-weight:900;font-size:11.5px;background:#04120d;color:#f5d76e;cursor:pointer}
  /* 💬 شريط الدردشة الكتابية في الأسفل + 🎙️ زرّ المايك داخل اللعبة */
  .soc-game-chat{display:flex;flex-direction:column;gap:6px;border-top:1px solid rgba(212,175,55,.35);background:rgba(10,12,14,.72);border-radius:14px;padding:8px;backdrop-filter:blur(6px)}
  .soc-gchat-log{max-height:92px;overflow:auto;display:flex;flex-direction:column;gap:3px;font-size:12.5px;color:#dbe6f0}
  .soc-gchat-log .sys{color:#9aa8a0;font-style:italic}
  .soc-gchat-log .me{color:#f5d76e}
  .soc-gchat-row{display:flex;gap:6px;align-items:center}
  .soc-gchat-row input{flex:1;min-width:0;border:1px solid rgba(212,175,55,.4);border-radius:11px;background:rgba(255,255,255,.06);color:#f4f4f0;padding:9px 10px;font:inherit;font-size:13px}
  .soc-gchat-row button{border:1px solid rgba(212,175,55,.45);background:rgba(212,175,55,.14);color:#f5d76e;border-radius:11px;padding:9px 11px;font:inherit;font-weight:800;font-size:13px;cursor:pointer;white-space:nowrap}
  .soc-emojis{display:flex;gap:5px;flex-wrap:wrap;justify-content:center}
  .soc-emojis button{border:0;background:rgba(255,255,255,.08);border-radius:10px;font-size:19px;padding:5px 9px;cursor:pointer;line-height:1}
  .soc-mic-btn.on{background:linear-gradient(135deg,#22c55e,#15803d)!important;color:#04120d!important;border-color:#22c55e!important}
  .soc-mic-btn.live{animation:socMic 1.3s infinite}
  @keyframes socMic{0%,100%{box-shadow:0 0 0 0 rgba(34,197,94,.6)}50%{box-shadow:0 0 0 9px rgba(34,197,94,0)}}
  .soc-float-layer{position:fixed;inset:0;z-index:100000;pointer-events:none;overflow:hidden}
  .soc-float-emoji{position:absolute;bottom:96px;font-size:38px;animation:socFloatUp 2.4s ease-out forwards;text-align:center}
  @keyframes socFloatUp{0%{transform:translateY(0) scale(.6);opacity:0}15%{opacity:1}100%{transform:translateY(-46vh) scale(1.35);opacity:0}}
  .soc-float-name{display:block;font-size:11px;color:#f5d76e;font-weight:800}
  /* 🎮 صالة الألعاب 2.0 — أيقونات 3D SVG + أزرار فخمة + لوبي VS + بطاقة اللاعب السريعة */
  .g-ico{display:inline-block;vertical-align:-4px;filter:drop-shadow(0 1.5px 1.5px rgba(0,0,0,.55))}
  .soc-game-top{display:flex;align-items:center;gap:6px;background:linear-gradient(180deg,rgba(24,22,16,.95),rgba(10,12,15,.8));border:1px solid rgba(212,175,55,.3);border-radius:16px;padding:7px 9px;flex-wrap:nowrap;overflow:hidden}
  .soc-game-top .gm-ttl{display:flex;align-items:center;gap:5px;min-width:0;flex:1 1 auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:14px;color:#f5d76e}
  .soc-game-top #gmRoom{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .soc-game-top .soc-gbtn{flex:0 0 auto;padding:7px 9px}
  .soc-gviewers{flex:0 0 auto;display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:900;color:#bdf3ff;background:rgba(34,211,238,.14);border:1px solid rgba(34,211,238,.4);border-radius:999px;padding:4px 9px}
  /* 🧰 شريط الأزرار السفلية (النتيجة · دعوة · هدية · شحن · تبليغ) */
  .soc-game-acts{display:flex;gap:6px;flex-wrap:nowrap;overflow-x:auto;padding:1px;scrollbar-width:none}
  .soc-game-acts::-webkit-scrollbar{display:none}
  .soc-game-acts .soc-gbtn{flex:0 0 auto}
  .soc-gbtn{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;flex:0 0 auto;border:1px solid rgba(212,175,55,.55);background:linear-gradient(180deg,#3a3218,#241d0b);color:#ffe8a3;border-radius:12px;padding:8px 11px;font:inherit;font-weight:800;font-size:12px;cursor:pointer;box-shadow:0 2px 0 rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.2),inset 0 -2px 4px rgba(0,0,0,.4)}
  .soc-gbtn:active{transform:translateY(1px)}
  .soc-gbtn.c{border-color:rgba(34,211,238,.6);background:linear-gradient(180deg,#0e3440,#08222b);color:#bdf3ff}
  .soc-gbtn.g{border-color:rgba(34,197,94,.6);background:linear-gradient(180deg,#123a22,#0a2415);color:#c9ffd8}
  .soc-gbtn.no{border-color:rgba(239,68,68,.6);background:linear-gradient(180deg,#3d1414,#250a0a);color:#ffd0d0}
  .soc-game-body{position:relative}
  /* 🥊 شاشة المواجهة والانتظار (Pre-Game Lobby & VS) */
  .soc-lobby{position:absolute;inset:0;z-index:9;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:radial-gradient(700px 420px at 50% 18%,rgba(28,44,92,.9),rgba(4,8,14,.97));border-radius:18px;padding:16px;text-align:center;overflow:auto}
  .soc-lobby.gone,.soc-game-body.gm-live>.soc-lobby{display:none!important;visibility:hidden!important;pointer-events:none!important;height:0!important;overflow:hidden!important}
  .soc-lobby .logo{filter:drop-shadow(0 10px 26px rgba(212,175,55,.5));animation:socLobbyFloat 3s ease-in-out infinite}
  @keyframes socLobbyFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-9px)}}
  .soc-lobby h3{margin:2px 0;color:#ffe8a3;font-weight:900;font-size:20px}
  .soc-lobby .sub{color:#9aa8a0;font-size:12.5px}
  .soc-lobby .seats{display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;margin-top:2px}
  .soc-seat{width:74px;display:flex;flex-direction:column;align-items:center;gap:5px}
  .soc-seat .av{width:56px;height:56px;border-radius:50%;border:2.5px solid rgba(212,175,55,.75);background:#0f1714;display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:25px;cursor:pointer;position:relative}
  .soc-seat .av img{width:100%;height:100%;object-fit:cover}
  .soc-seat.empty .av{border-style:dashed;border-color:rgba(255,255,255,.3);background:rgba(255,255,255,.05);cursor:default}
  .soc-seat .nm{font-size:10.5px;font-weight:800;color:#e7efe9;max-width:72px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .soc-seat .lv{font-size:9.5px;font-weight:900;color:#04120d;background:linear-gradient(135deg,#22c55e,#15803d);border-radius:999px;padding:1px 7px}
  .soc-seat .bot{font-size:9.5px;font-weight:900;color:#08222b;background:linear-gradient(135deg,#22d3ee,#0e7490);border-radius:999px;padding:1px 7px}
  .soc-vs{font-size:32px;font-weight:900;color:#ffd970;text-shadow:0 0 18px rgba(212,175,55,.9),0 3px 0 #7a5d12;animation:socVsPulse 1.6s infinite}
  @keyframes socVsPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.14)}}
  .soc-lobby .acts{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:4px}
  .soc-lobby .acts button{display:inline-flex;align-items:center;gap:7px;border:0;border-radius:14px;padding:13px 22px;font:inherit;font-weight:900;font-size:15px;cursor:pointer}
  .soc-lobby .acts .go{background:linear-gradient(135deg,#ffd257,#e0a712);color:#241d0b;box-shadow:0 4px 0 #8a6b17}
  .soc-lobby .acts .inv{background:linear-gradient(135deg,#5be07a,#1a9d43);color:#04160b;box-shadow:0 4px 0 #0d5c26}
  .soc-lobby .acts button:active{transform:translateY(2px);box-shadow:none}
  .soc-lobby .rdy{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:800;color:#9aa8a0;background:rgba(255,255,255,.06);border-radius:999px;padding:5px 12px}
  /* 🎲 صندوق النرد التفاعلي 3D (يظهر بجانب اللاعب صاحب الدور) */
  .lu-dice{position:absolute;width:58px;height:58px;border-radius:15px;background:linear-gradient(155deg,#ffffff,#f1e7cd);border:2.5px solid #d4af37;box-shadow:0 9px 20px rgba(0,0,0,.5),inset 0 2px 5px rgba(255,255,255,.95),inset 0 -3px 6px rgba(150,120,40,.28);display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr);gap:2px;padding:8px;cursor:pointer;z-index:4;transition:transform .16s;touch-action:manipulation}
  .lu-dice:active{transform:scale(.94)}
  .lu-dice.p0{top:4%;left:4%}
  .lu-dice.p1{bottom:4%;right:4%}
  .lu-dice .pip{width:9px;height:9px;border-radius:50%;align-self:center;justify-self:center;background:radial-gradient(circle at 34% 28%,#5a5a5a,#111);box-shadow:0 1px 1px rgba(255,255,255,.7);visibility:hidden}
  .lu-dice.roll{animation:luRoll .62s cubic-bezier(.32,1.5,.5,1)}
  @keyframes luRoll{0%{transform:rotate(0) scale(1)}45%{transform:rotate(320deg) scale(1.2)}100%{transform:rotate(720deg) scale(1)}}
  /* ⭐ بطاقة اللاعب السريعة داخل غرفة اللعب */
  .soc-qp{display:flex;flex-direction:column;gap:10px;align-items:center;text-align:center}
  .soc-qp .av{width:88px;height:88px;border-radius:50%;border:3px solid rgba(212,175,55,.8);overflow:hidden;display:flex;align-items:center;justify-content:center;font-size:38px;background:#0f1714;box-shadow:0 8px 26px rgba(0,0,0,.5)}
  .soc-qp .av img{width:100%;height:100%;object-fit:cover}
  .soc-qp .nm{font-weight:900;font-size:17px;color:#f4f4f0}
  .soc-qp .lv{font-size:12px;font-weight:900;color:#241d0b;background:linear-gradient(135deg,#ffd257,#e0a712);border-radius:999px;padding:2px 12px}
  .soc-qp .acts{display:grid;grid-template-columns:1fr 1fr;gap:9px;width:100%;margin-top:4px}
  .soc-qp .acts button{display:flex;align-items:center;justify-content:center;gap:8px;border:1px solid rgba(212,175,55,.5);background:rgba(212,175,55,.1);color:#ffe8a3;border-radius:13px;padding:13px 8px;font:inherit;font-weight:800;font-size:12.5px;cursor:pointer}
  .soc-qp .acts button.full{grid-column:1/-1}
  .soc-qp .acts button.g{border-color:rgba(34,197,94,.55);background:rgba(34,197,94,.14);color:#c9ffd8}
  .soc-qp .acts button.c{border-color:rgba(34,211,238,.55);background:rgba(34,211,238,.12);color:#bdf3ff}
  /* 🧑‍🤝‍🧑 شريط اللاعبين حول الطاولة */
  .soc-gplayers{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;padding:2px}
  .soc-gpl{display:flex;flex-direction:column;align-items:center;gap:3px;cursor:pointer}
  .soc-gpl .av{width:42px;height:42px;border-radius:50%;border:2px solid rgba(212,175,55,.6);overflow:hidden;display:flex;align-items:center;justify-content:center;font-size:20px;background:#0f1714}
  .soc-gpl .av img{width:100%;height:100%;object-fit:cover}
  .soc-gpl.turn .av{border-color:#22c55e;box-shadow:0 0 0 3px rgba(34,197,94,.35)}
  .soc-gpl .nm{font-size:10px;font-weight:800;color:#e7efe9;max-width:66px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .soc-gpl .bd{font-size:9px;font-weight:900;color:#04160b;background:linear-gradient(135deg,#22c55e,#15803d);border-radius:999px;padding:0 6px}
  .soc-gpl .bd.bot{color:#08222b;background:linear-gradient(135deg,#22d3ee,#0e7490)}
  /* 🃏 بطاقة ترحيبية أنيقة داخل دردشة الغرفة (صورة + مستوى + إضافة صديق) */
  .soc-welcome{display:flex;align-items:center;gap:9px;background:linear-gradient(160deg,rgba(212,175,55,.14),rgba(212,175,55,.03));border:1px solid rgba(212,175,55,.45);border-radius:14px;padding:9px 10px;margin:6px 0}
  .soc-welcome .av{width:42px;height:42px;border-radius:50%;overflow:hidden;flex:0 0 auto;border:2px solid rgba(212,175,55,.7);display:flex;align-items:center;justify-content:center;font-size:20px;background:#0f1714}
  .soc-welcome .av img{width:100%;height:100%;object-fit:cover}
  .soc-welcome .tx{flex:1;min-width:0}
  .soc-welcome .tx b{font-size:13px;color:#fff}
  .soc-welcome .tx small{display:block;font-size:11px;color:#9aa8a0;margin-top:2px}
  .soc-welcome .lv{font-size:9.5px;font-weight:900;color:#04120d;background:linear-gradient(135deg,#22c55e,#15803d);border-radius:999px;padding:1px 7px}
  .soc-welcome .add{flex:0 0 auto;display:inline-flex;align-items:center;gap:5px;border:0;border-radius:11px;padding:7px 10px;font:inherit;font-weight:900;font-size:11.5px;cursor:pointer;background:linear-gradient(135deg,#5be07a,#1a9d43);color:#04160b}
  /* ✉️ أزرار قبول الصداقة وردّ الشكر داخل صندوق الرسائل */
  .soc-inbox-acts{display:flex;gap:7px;margin-top:8px;flex-wrap:wrap}
  .soc-inbox-acts button{display:inline-flex;align-items:center;gap:6px;border:0;border-radius:11px;padding:8px 12px;font:inherit;font-weight:900;font-size:12px;cursor:pointer}
  .soc-inbox-acts .acc{background:linear-gradient(135deg,#5be07a,#1a9d43);color:#04160b}
  .soc-inbox-acts .thx{background:linear-gradient(135deg,#ffd257,#e0a712);color:#241d0b}
  .soc-inbox-gift{border:1px solid rgba(212,175,55,.45)!important;background:linear-gradient(160deg,rgba(212,175,55,.14),rgba(212,175,55,.04))!important;border-radius:14px!important}
  /* 🎁 صندوق الهدايا الـ7 + المؤثّرات (بتوقيع matene) */
  .soc-gift-bal{text-align:center;font-weight:800;color:#f5d76e;margin-bottom:8px}
  .soc-gift-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
  .soc-gift-item{display:flex;align-items:center;gap:9px;border:1px solid rgba(212,175,55,.4);border-radius:13px;background:rgba(212,175,55,.08);color:#f4f4f0;padding:10px;font:inherit;cursor:pointer;text-align:right}
  .soc-gift-item b{font-size:24px}
  .soc-gift-item span{flex:1;font-weight:800;font-size:12.5px}
  .soc-gift-item small{color:#f5d76e;font-weight:800;font-size:11.5px}
  .soc-gift-sign{margin-top:10px;text-align:center;font-size:11.5px;color:#9aa8a0;font-weight:800}
  .soc-gift-stage{position:fixed;inset:0;z-index:100001;pointer-events:none;display:flex;align-items:center;justify-content:center;overflow:hidden}
  .soc-gift-stage .box{text-align:center;animation:socPop .5s ease-out}
  @keyframes socPop{0%{transform:scale(.3);opacity:0}60%{transform:scale(1.12)}100%{transform:scale(1);opacity:1}}
  .soc-gift-stage .em{font-size:118px;line-height:1;filter:drop-shadow(0 0 26px rgba(245,215,110,.85))}
  .soc-gift-stage .em.pulse{animation:socBeat .9s infinite}
  @keyframes socBeat{0%,100%{transform:scale(1)}50%{transform:scale(1.22)}}
  .soc-gift-stage .em.drive{animation:socDrive 3.2s linear forwards;position:relative;left:-30%}
  @keyframes socDrive{0%{left:-40%}100%{left:60%}}
  .soc-gift-stage .cap{font-size:17px;font-weight:900;color:#f5d76e;margin-top:6px}
  .soc-gift-stage .brand{margin-top:6px;font-size:13px;font-weight:900;color:#fff}
  .soc-gift-stage .sig{font-size:11px;color:#cfe6dc;letter-spacing:1px}
  .soc-gift-heartfx{position:fixed;inset:0;z-index:100001;pointer-events:none;background:radial-gradient(circle at 50% 50%,rgba(239,68,68,.5),rgba(239,68,68,.15) 55%,transparent 78%);animation:socFlash 3s forwards}
  @keyframes socFlash{0%{opacity:0}20%{opacity:1}80%{opacity:1}100%{opacity:0}}
  .soc-fall{position:absolute;top:-40px;font-size:26px;animation:socFall linear forwards}
  @keyframes socFall{0%{transform:translateY(-40px) rotate(0)}100%{transform:translateY(108vh) rotate(360deg)}}
  .soc-fire{position:absolute;font-size:34px;animation:socFire 1.1s ease-out forwards}
  @keyframes socFire{0%{opacity:0;transform:scale(.2)}40%{opacity:1}100%{opacity:0;transform:scale(1.6)}}
  /* 💍✨ مؤثّرات الهدايا الجديدة (خاتم ألماس · ساعة ذهبية · نسر · شخصية كرتونية) — بتوقيع matene hamza */
  .soc-gift-stage .em.shine{animation:socShine 1.4s ease-in-out infinite}
  @keyframes socShine{0%,100%{transform:scale(1);filter:drop-shadow(0 0 22px rgba(190,230,255,.9))}50%{transform:scale(1.14);filter:drop-shadow(0 0 46px rgba(255,255,255,1))}}
  .soc-gift-stage .em.glow{animation:socGold 1.6s ease-in-out infinite}
  @keyframes socGold{0%,100%{filter:drop-shadow(0 0 24px rgba(245,215,110,.8))}50%{filter:drop-shadow(0 0 52px rgba(255,215,0,1))}}
  .soc-gift-stage .em.fly{animation:socFly 3.4s ease-in-out forwards;position:relative;left:-40%}
  @keyframes socFly{0%{left:-45%;transform:translateY(18px) rotate(-8deg)}50%{transform:translateY(-26px) rotate(6deg)}100%{left:55%;transform:translateY(-6px) rotate(-4deg)}}
  .soc-gift-stage .em.hop{animation:socHop .8s ease-in-out infinite}
  @keyframes socHop{0%,100%{transform:translateY(0) scale(1)}30%{transform:translateY(-34px) scale(1.08)}60%{transform:translateY(0) scale(.96)}}
  /* 🤝 ميثاق الاحترام */
  .soc-charter .t{font-size:15px;font-weight:900;color:#f5d76e;line-height:1.9;text-align:center}
  .soc-charter .b{margin-top:12px;font-size:13px;color:#e6efe9;line-height:1.9;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:12px}
  .soc-charter .ok{margin-top:12px;width:100%;border:0;border-radius:12px;padding:12px;background:linear-gradient(135deg,#d4af37,#b8912a);color:#161206;font:inherit;font-weight:900;font-size:15px;cursor:pointer}
  .soc-ev-shot{max-width:100%;border-radius:10px;border:1px solid #dbe3f2;margin-top:6px;cursor:zoom-in}
  .soc-vip-row{display:flex;align-items:center;gap:10px;padding:8px 4px;border-bottom:1px solid rgba(255,255,255,.08)}
  .soc-vip-row .rk{font-weight:900;color:#f5d76e;width:26px;text-align:center}
  /* 🛍️🎁 بطاقة هدية المنتج الحقيقية داخل المحادثة (ذهبي/أسود) */
  .soc-pgcard{max-width:88%;border:1px solid rgba(212,175,55,.75);border-radius:18px;overflow:hidden;background:linear-gradient(160deg,#1b1508,#0a0d12 68%);box-shadow:0 12px 34px rgba(0,0,0,.5),0 0 0 1px rgba(212,175,55,.16);color:#f4f4f0}
  .soc-pgcard.me{align-self:flex-start}
  .soc-pgcard.you{align-self:flex-end}
  .soc-pgcard .ph{position:relative;height:132px;background:#0c1116 center/cover no-repeat;display:flex;align-items:center;justify-content:center;font-size:46px;overflow:hidden}
  .soc-pgcard .ph img{width:100%;height:100%;object-fit:cover}
  .soc-pgcard .ph .frm{position:absolute;inset:0;background:linear-gradient(180deg,transparent 45%,rgba(10,13,18,.85))}
  .soc-pgcard .bd{padding:12px 14px 14px}
  .soc-pgcard .sur{font-weight:900;font-size:13.5px;color:#f5d76e;display:flex;align-items:center;gap:6px}
  .soc-pgcard .gd{font-size:12.5px;line-height:1.75;color:#e7efe9;margin-top:5px}
  .soc-pgcard .gd b{color:#f5d76e}
  .soc-pgcard .shop{font-size:11.5px;color:#9aa8a0;margin-top:6px}
  .soc-pgcard .acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:11px}
  .soc-pgcard .acts button,.soc-pgcard .acts a{flex:1;min-width:112px;text-align:center;text-decoration:none;border:1px solid rgba(212,175,55,.5);background:rgba(212,175,55,.14);color:#f5d76e;border-radius:11px;padding:10px 8px;font:inherit;font-weight:800;font-size:12.5px;cursor:pointer;box-sizing:border-box}
  .soc-pgcard .acts button.go,.soc-pgcard .acts a.go{background:linear-gradient(135deg,#d4af37,#b8912a);color:#161206;border:0}
  .soc-pgcard .st{font-size:11px;opacity:.78;margin-top:8px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .soc-pgcard .st .badge{border:1px solid rgba(212,175,55,.5);border-radius:999px;padding:2px 8px;font-weight:800;background:rgba(212,175,55,.12)}
  .soc-pgcard .st .badge.on{border-color:rgba(34,197,94,.6);background:rgba(34,197,94,.16);color:#bbf7d0}
  /* 🛍️🎁 نافذة اختيار الهدية */
  .soc-gf-search{display:flex;gap:8px;margin-bottom:10px}
  .soc-gf-search input{flex:1;min-width:0;border:1px solid rgba(212,175,55,.5);border-radius:12px;background:rgba(255,255,255,.06);color:#f4f4f0;padding:12px;font:inherit;font-size:15px}
  .soc-gf-search button{border:0;border-radius:12px;padding:12px 14px;background:linear-gradient(135deg,#d4af37,#b8912a);color:#161206;font:inherit;font-weight:900;cursor:pointer}
  .soc-gf-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;max-height:52vh;overflow:auto}
  .soc-gf-item{border:1px solid rgba(212,175,55,.35);border-radius:14px;overflow:hidden;background:rgba(255,255,255,.03);cursor:pointer;text-align:right;padding:0;font:inherit;color:#f4f4f0}
  .soc-gf-item .im{height:104px;background:#0c1116 center/cover no-repeat;display:flex;align-items:center;justify-content:center;font-size:34px}
  .soc-gf-item .im img{width:100%;height:100%;object-fit:cover}
  .soc-gf-item .bd{padding:8px 10px}
  .soc-gf-item .nm{font-weight:800;font-size:13px;line-height:1.5;color:#fff}
  .soc-gf-item .pr{font-weight:900;color:#f5d76e;font-size:13.5px;margin-top:3px}
  .soc-gf-item .sh{font-size:11px;color:#9aa8a0;margin-top:3px}
  .soc-gf-confirm .row{display:flex;align-items:center;gap:12px;margin-bottom:10px}
  .soc-gf-confirm .row img{width:76px;height:76px;object-fit:cover;border-radius:12px;border:1px solid rgba(212,175,55,.4)}
  .soc-gf-confirm .row .ph{width:76px;height:76px;border-radius:12px;background:rgba(212,175,55,.12);display:flex;align-items:center;justify-content:center;font-size:34px}
  .soc-gf-qty{display:flex;align-items:center;gap:10px;margin:8px 0}
  .soc-gf-qty button{width:40px;height:40px;border-radius:11px;border:1px solid rgba(212,175,55,.5);background:rgba(212,175,55,.12);color:#f5d76e;font-size:20px;font-weight:900;cursor:pointer}
  .soc-gf-qty b{min-width:40px;text-align:center;font-size:17px;color:#fff}
  .soc-gf-total{font-weight:900;color:#f5d76e;font-size:15px;margin:8px 0}
  /* ============================================================
     🆕 هوية Theniet Go الفخمة (أسود ملكي #0b0c10 · ذهبي #D4AF37 · أبيض نقي)
     قائمة المحادثات والقصص · شاشة المحادثة · الأصدقاء وطلبات الصداقة · شاشة المكالمة
     ============================================================ */
  .hide{display:none!important}
  /* 🧭 رأس داخلي ذهبي + بحث */
  .soc-appbar{display:flex;align-items:center;gap:10px;padding:10px 2px 6px}
  .soc-appbar .ttl{display:flex;align-items:center;gap:9px;font-weight:900;font-size:19px;color:#D4AF37;letter-spacing:.3px}
  .soc-appbar .ttl svg{width:23px;height:23px;flex:0 0 auto}
  .soc-appbar .ttl span{display:block;line-height:1.15}
  .soc-appbar .ttl small{display:block;font-size:10.5px;font-weight:700;color:#9aa8a0;letter-spacing:0;margin-top:2px}
  .soc-appbar .sp{margin-inline-start:auto}
  .soc-iconbtn{width:40px;height:40px;flex:0 0 auto;border-radius:50%;border:1px solid rgba(212,175,55,.4);background:rgba(212,175,55,.1);display:flex;align-items:center;justify-content:center;cursor:pointer;color:#D4AF37}
  .soc-iconbtn:hover{background:rgba(212,175,55,.22)}
  .soc-iconbtn svg{width:20px;height:20px}
  .soc-search{display:flex;align-items:center;gap:9px;margin:2px 0 10px;padding:12px 15px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid rgba(212,175,55,.2)}
  .soc-search svg{width:19px;height:19px;flex:0 0 auto}
  .soc-search input{flex:1;min-width:0;border:0;background:transparent;color:#fff;font-family:inherit;font-size:14.5px;outline:none}
  .soc-search input::placeholder{color:#7d8a84}
  /* 🟢 شريط الأصدقاء المتصلين والقصص والحالات */
  .soc-onb{display:flex;gap:14px;overflow-x:auto;padding:4px 2px 12px;scrollbar-width:none}
  .soc-onb::-webkit-scrollbar{display:none}
  .soc-on{flex:0 0 auto;width:76px;background:none;border:0;cursor:pointer;color:#fff;font-family:inherit;padding:0;text-align:center;position:relative}
  .soc-on-av{position:relative;width:66px;height:66px;margin:0 auto;border-radius:50%;background:#0f1714;border:2px solid rgba(212,175,55,.5);display:flex;align-items:center;justify-content:center;font-size:27px}
  .soc-on-av img{width:100%;height:100%;border-radius:50%;object-fit:cover}
  .soc-on-dot{position:absolute;bottom:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#6b7280;border:2.5px solid #0b0c10}
  .soc-on-dot.on{background:#22c55e;box-shadow:0 0 9px rgba(34,197,94,.95)}
  .soc-on-name{margin-top:6px;font-size:11px;color:#e8efe9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .soc-on-note{position:absolute;top:-13px;left:50%;transform:translateX(-50%);background:#fff;color:#0b0c10;font-size:10px;font-weight:800;border-radius:14px;padding:3px 9px;max-width:112px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 4px 12px rgba(0,0,0,.45);z-index:2}
  .soc-on-add{position:absolute;bottom:0;right:2px;width:25px;height:25px;border-radius:50%;background:linear-gradient(135deg,#e0b84a,#D4AF37);color:#0b0c10;font-size:18px;font-weight:900;display:flex;align-items:center;justify-content:center;border:2.5px solid #0b0c10;line-height:1}
  /* 💬 قائمة المحادثات المرتّبة */
  .soc-newbar{display:flex;align-items:center;gap:10px;padding:11px 13px;margin:2px 0 8px;border-radius:15px;background:linear-gradient(120deg,rgba(212,175,55,.16),rgba(212,175,55,.04));border:1px solid rgba(212,175,55,.38);cursor:pointer}
  .soc-newbar b{flex:1;color:#f5d76e;font-size:13.5px;font-weight:800}
  .soc-newbar .badge{background:#D4AF37;color:#0b0c10;font-size:10.5px;font-weight:900;border-radius:999px;padding:2px 9px}
  .soc-rows{display:flex;flex-direction:column;gap:3px}
  .soc-mrow{display:flex;align-items:center;gap:12px;padding:11px 10px;border-radius:16px;cursor:pointer;border:1px solid transparent;transition:.15s}
  .soc-mrow:hover{background:rgba(212,175,55,.08);border-color:rgba(212,175,55,.24)}
  .soc-mrow-av{position:relative;width:54px;height:54px;flex:0 0 auto;border-radius:50%;background:#0f1714;border:2px solid rgba(212,175,55,.4);display:flex;align-items:center;justify-content:center;font-size:23px}
  .soc-mrow-av img{width:100%;height:100%;border-radius:50%;object-fit:cover}
  .soc-mrow-dot{position:absolute;bottom:1px;left:1px;width:13px;height:13px;border-radius:50%;background:#6b7280;border:2.5px solid #0b0c10}
  .soc-mrow-dot.on{background:#22c55e;box-shadow:0 0 8px rgba(34,197,94,.9)}
  .soc-mrow-main{flex:1;min-width:0}
  .soc-mrow-nm{display:flex;align-items:center;gap:6px;font-weight:800;font-size:14.5px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .soc-mrow-sub{margin-top:2px;font-size:12.5px;color:#9aa8a0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .soc-mrow-sub.un{color:#e6d8a8;font-weight:700}
  .soc-mrow-meta{display:flex;flex-direction:column;align-items:flex-start;gap:5px;flex:0 0 auto}
  .soc-mrow-time{font-size:11px;color:#9aa8a0;white-space:nowrap}
  .soc-mrow-bdg{background:#D4AF37;color:#0b0c10;border-radius:999px;min-width:20px;height:20px;line-height:20px;font-size:11.5px;font-weight:900;padding:0 6px;text-align:center}
  /* 📱 شريط التنقّل السفلي */
  .soc-mnav{position:sticky;bottom:0;display:flex;gap:4px;margin-top:12px;padding:8px 4px;border-top:1px solid rgba(212,175,55,.2);background:linear-gradient(0deg,#0b0c10,#0b0c10f7);z-index:7}
  .soc-mnav button{flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;border:0;background:none;color:#7d8a84;font-family:inherit;font-weight:800;font-size:10.5px;cursor:pointer;padding:5px 2px;border-radius:12px;position:relative}
  .soc-mnav button svg{width:23px;height:23px;stroke:#7d8a84}
  .soc-mnav button.on{color:#D4AF37}
  .soc-mnav button.on svg{stroke:#D4AF37}
  .soc-mnav button .n{position:absolute;top:0;inset-inline-end:14px;background:#ef4444;color:#fff;border-radius:999px;font-size:10px;font-weight:900;min-width:16px;height:16px;line-height:16px;padding:0 4px;text-align:center}
  /* 🏷️ أزرار كبسولية */
  .soc-caps{display:flex;gap:8px;overflow-x:auto;padding:2px 0 10px;scrollbar-width:none}
  .soc-caps::-webkit-scrollbar{display:none}
  .soc-caps button{flex:0 0 auto;display:flex;align-items:center;gap:7px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#dfe9e4;border-radius:999px;padding:9px 16px;font-family:inherit;font-weight:800;font-size:13px;cursor:pointer;white-space:nowrap}
  .soc-caps button.on{border-color:#D4AF37;background:linear-gradient(135deg,rgba(212,175,55,.3),rgba(212,175,55,.08));color:#f5d76e}
  .soc-caps button .c{background:#22c55e;color:#04120d;border-radius:999px;font-size:11px;font-weight:900;padding:1px 8px}
  /* 🎴 بطاقة طلب الصداقة + الأزرار الكبيرة */
  .soc-req{display:flex;align-items:center;gap:12px;padding:12px;border-radius:16px;border:1px solid rgba(212,175,55,.16);background:rgba(255,255,255,.04);margin-bottom:10px}
  .soc-req-av{width:58px;height:58px;flex:0 0 auto;border-radius:50%;overflow:hidden;background:#0f1714;border:2px solid rgba(212,175,55,.45);display:flex;align-items:center;justify-content:center;font-size:25px;cursor:pointer}
  .soc-req-av img{width:100%;height:100%;object-fit:cover}
  .soc-req-main{flex:1;min-width:0}
  .soc-req-nm{font-weight:800;font-size:15px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .soc-req-sub{margin-top:2px;font-size:12px;color:#9aa8a0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .soc-req-acts{display:flex;gap:8px;flex:0 0 auto}
  .soc-big{border:0;border-radius:12px;padding:11px 20px;font-family:inherit;font-weight:900;font-size:14px;cursor:pointer;min-width:76px}
  .soc-big.ok{background:linear-gradient(135deg,#e0b84a,#D4AF37);color:#161206;box-shadow:0 4px 14px rgba(212,175,55,.4)}
  .soc-big.no{background:#2a2f34;color:#dfe9e4;border:1px solid rgba(255,255,255,.12)}
  /* 💬 شاشة المحادثة: رأس + بطاقة الصديق + شريط كتابة نحيف */
  .soc-chat{position:relative;background:#0b0c10;border-color:rgba(212,175,55,.3)}
  .soc-chat-top{background:#0b0c10;border-bottom-color:rgba(212,175,55,.2)}
  .soc-chat-icos{margin-inline-start:0;display:flex;gap:7px}
  .soc-cico{width:38px;height:38px;flex:0 0 auto;border-radius:50%;border:1px solid rgba(212,175,55,.35);background:rgba(212,175,55,.08);display:flex;align-items:center;justify-content:center;cursor:pointer;color:#D4AF37}
  .soc-cico:hover{background:rgba(212,175,55,.2)}
  .soc-cico svg{width:20px;height:20px}
  .soc-fcard{align-self:center;text-align:center;padding:18px 16px 16px;max-width:300px}
  .soc-fcard-av{width:96px;height:96px;margin:0 auto 12px;border-radius:50%;overflow:hidden;background:#0f1714;border:3px solid rgba(212,175,55,.6);display:flex;align-items:center;justify-content:center;font-size:44px;box-shadow:0 0 26px rgba(212,175,55,.35)}
  .soc-fcard-av img{width:100%;height:100%;object-fit:cover}
  .soc-fcard-nm{font-weight:900;font-size:18px;color:#fff}
  .soc-fcard-sub{margin-top:5px;font-size:12.5px;color:#9aa8a0}
  .soc-fcard-btn{margin-top:13px;border:1px solid rgba(212,175,55,.55);background:rgba(212,175,55,.12);color:#f5d76e;border-radius:999px;padding:9px 18px;font-family:inherit;font-weight:800;font-size:13px;cursor:pointer}
  .soc-compose{display:flex;align-items:center;gap:8px;padding:9px 10px;border-top:1px solid rgba(212,175,55,.18);background:#0b0c10}
  .soc-compose .soc-cico{width:36px;height:36px;border-color:transparent;background:rgba(255,255,255,.06)}
  .soc-compose input{flex:1;min-width:0;padding:11px 15px;border-radius:999px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.06);color:#fff;font-family:inherit;font-size:15px;outline:none}
  .soc-compose input::placeholder{color:#7d8a84}
  .soc-compose .snd{width:40px;height:40px;flex:0 0 auto;border:0;border-radius:50%;background:linear-gradient(135deg,#e0b84a,#D4AF37);display:flex;align-items:center;justify-content:center;cursor:pointer}
  .soc-pluspop{position:absolute;bottom:62px;inset-inline-start:10px;z-index:20;display:flex;flex-direction:column;gap:6px;background:#141b20;border:1px solid rgba(212,175,55,.35);border-radius:14px;padding:8px;box-shadow:0 18px 50px rgba(0,0,0,.6);min-width:196px}
  .soc-pluspop button{display:flex;align-items:center;gap:10px;border:0;background:none;color:#f4f4f0;font-family:inherit;font-weight:800;font-size:13px;padding:9px 10px;border-radius:10px;cursor:pointer;text-align:right}
  .soc-pluspop button:hover{background:rgba(212,175,55,.14)}
  .soc-chat-dm{background:#0b0c10;border-color:rgba(212,175,55,.42)}
  .soc-chat-dm .soc-chat-top{gap:8px;padding:10px 12px;background:linear-gradient(180deg,#14110a,#0b0c10);border-bottom:1px solid rgba(212,175,55,.28)}
  .soc-chat-dm .soc-chat-top .soc-u-av{width:42px;height:42px;border-radius:50%;overflow:hidden;border:2px solid #d4af37;box-shadow:0 0 12px rgba(212,175,55,.35)}
  .soc-chat-dm .soc-chat-nm{color:#fff;font-size:15px}
  .soc-chat-dm .soc-chat-body{background:radial-gradient(circle at 50% 0,rgba(212,175,55,.08),transparent 42%),#0b0c10}
  .soc-chat-dm .soc-compose{flex-wrap:nowrap;gap:6px;padding:8px 8px 10px;background:#0b0c10;border-top:1px solid rgba(212,175,55,.22)}
  .soc-chat-dm .soc-compose .soc-cico,.soc-chat-dm .soc-barbtn{width:38px;height:38px;border:0;border-radius:50%;background:rgba(255,255,255,.06);color:#f5d76e;display:grid;place-items:center;cursor:pointer;flex:0 0 auto;padding:0}
  .soc-chat-dm .soc-compose .soc-cico svg,.soc-chat-dm .soc-barbtn svg{width:22px;height:22px}
  .soc-chat-dm .soc-compose input{height:42px;padding:0 16px;border-radius:999px;border:1px solid rgba(212,175,55,.28);background:#16181d;color:#fff;font-size:15px}
  .soc-chat-dm .soc-compose input::placeholder{color:#9aa39c}
  .soc-chat-dm .soc-chat-lux{width:40px;height:40px;border-radius:50%;box-shadow:0 3px 0 #7a5a10}
  .soc-chat-dm .soc-chat-lux svg{width:24px;height:24px}
  .soc-chat-dm .soc-cam{background:#111!important;border:1px solid rgba(212,175,55,.45)!important}
  .soc-chat-dm .soc-compose .snd{width:38px;height:38px}
  .soc-ov.soc-dm{padding:0;align-items:stretch;justify-content:stretch;background:#0b0c10;z-index:99999}
  .soc-ov.soc-dm .soc-chat-dm{position:fixed;inset:0;z-index:99999;width:100%;max-width:none;height:100%;max-height:none;border:0;border-radius:0}
  .soc-chat-dm .soc-chat-top{gap:8px;padding:calc(8px + env(safe-area-inset-top)) 10px 8px;min-height:64px}
  .soc-chat-who{display:flex;align-items:center;gap:8px;min-width:0;flex:1;border:0;background:transparent;color:inherit;padding:0;cursor:pointer;font-family:inherit;text-align:right}
  .soc-chat-who .soc-u-av{width:42px;height:42px;border-radius:50%;overflow:hidden;border:2px solid #d4af37;flex:0 0 auto}
  .soc-chat-id{min-width:0;display:flex;flex-direction:column;align-items:flex-start}
  .soc-chat-dm .soc-chat-nm{display:block;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:15px;line-height:1.2}
  .soc-chat-dm .soc-chat-st{font-size:11px;line-height:1.3;margin-top:2px}
  .soc-chat-dm .soc-chat-top>div:nth-child(3){flex:0 0 auto}
  .soc-chat-side{margin-inline-start:auto;display:flex;align-items:center;gap:6px;flex:0 0 auto;width:auto}
  .soc-chat-dm .soc-go-badge{margin:0;padding:4px 8px;font-size:11px;box-shadow:0 0 0 1px rgba(255,236,170,.55)}
  .soc-chat-dm .soc-chat-body{padding:14px 12px 10px}
  .soc-chat-dm .soc-compose{position:relative;gap:6px;padding:8px 10px calc(10px + env(safe-area-inset-bottom));align-items:center}
  .soc-chat-dm .soc-compose input{flex:1 1 auto;min-width:0;height:46px;font-size:15px}
  .soc-chat-dm .soc-compose .soc-cico,.soc-chat-dm .soc-compose .snd,.soc-chat-dm .soc-chat-lux{width:42px;height:42px}
  .soc-chat-dm .soc-pluspop{position:absolute;left:10px;right:10px;bottom:calc(100% + 8px);inset-inline:10px;min-width:0;display:flex;flex-direction:column;gap:4px;padding:8px;border-radius:16px;background:#14161c}
  .soc-chat-dm .soc-pluspop button{width:100%;justify-content:flex-start;padding:12px 12px;font-size:14px}
  .soc-chat-dm .soc-pluspop button svg{width:22px;height:22px;flex:0 0 auto}
  .soc-chat-keep{display:none!important}
  .soc-gpick{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .soc-gpick button{border:1px solid rgba(212,175,55,.35);background:#141b20;color:#f5d76e;border-radius:14px;padding:12px 8px;font-family:inherit;font-weight:900;cursor:pointer}
  /* 📞 شاشة المكالمة: العدّاد الحيّ + الأزرار */
  .soc-call-timer{margin-top:6px;font-size:32px;font-weight:900;color:#fff;letter-spacing:2px;font-variant-numeric:tabular-nums}
  .soc-call-btn svg{width:25px;height:25px;stroke:#fff}
  .soc-call-btn.mute.on{background:#f59e0b;border-color:#fbbf24}
  .soc-call-btn.mute.on svg{stroke:#161206}
  /* 🖼️🎙️ رسائل الوسائط في المحادثة الخاصة */
  .soc-msg .soc-img{display:block;margin:-4px -6px 2px;border-radius:12px;overflow:hidden;line-height:0}
  .soc-msg .soc-img img{width:100%;max-width:250px;max-height:320px;object-fit:cover;border-radius:12px;display:block}
  .soc-msg .soc-voice{display:flex;align-items:center;gap:8px;min-width:200px}
  .soc-msg .soc-voice svg{width:22px;height:22px;flex:0 0 auto;stroke:#D4AF37}
  .soc-msg .soc-voice audio{width:100%;height:34px}
  .soc-msg .soc-cap{margin-top:4px}
  .soc-cico.rec{background:#ef4444!important;border-color:#fca5a5!important;animation:socRecPulse 1.1s infinite}
  .soc-cico.rec svg{stroke:#fff}
  @keyframes socRecPulse{0%,100%{box-shadow:0 0 0 0 rgba(239,68,68,.6)}50%{box-shadow:0 0 0 7px rgba(239,68,68,0)}}
  `;
  function injectCSS() { if ($('soc-css')) return; const s = document.createElement('style'); s.id = 'soc-css'; s.textContent = CSS; document.head.appendChild(s); }
  function toast(msg) { const t = document.createElement('div'); t.className = 'soc-toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }
  SOC.toast = toast;

  // ---------------------------------------------------------------
  //  🔐 نظام الحساب السحابي (Cloud Account Sync): إنشاء حساب جديد / تسجيل الدخول
  //     الهوية = رقم الهاتف + كلمة السر (تُشفَّر SHA-256 في الخادم) — والرقم محميّ لا يُعرض للغرباء.
  // ---------------------------------------------------------------
  function afterAuth(phone, name) {
    SOC.set(phone, name || '');
    try { SOC.loadProfile(); SOC.refreshFollowCount(); SOC.refreshFriends(); } catch (e) { }
  }
  // نافذة موحّدة بخيارَي العمل: 🆕 إنشاء حساب جديد · 🔑 تسجيل الدخول لحسابي  ⇒ ترجع رقم الهاتف أو null
  SOC.auth = function (opts) {
    opts = opts || {};
    return new Promise(resolve => {
      const ov = document.createElement('div'); ov.className = 'soc-ov';
      ov.innerHTML = `<div class="soc-sheet">
        <button class="x" type="button">✕</button>
        <h3>${esc(opts.title || '👤 حسابي')}</h3>
        <div style="font-size:12.5px;color:#9aa8a0;line-height:1.8;margin-bottom:10px">${esc(opts.note || 'أنشئ حسابك أو سجّل الدخول برقم هاتفك وكلمة السر لتحصل على صورتك وقائمة متابَعاتك وأصدقائك وسجل محادثاتك في كل مرّة تدخل من أي هاتف.')}</div>
        <div class="soc-tabs">
          <button type="button" data-auth-tab="reg" class="on">🆕 إنشاء حساب جديد</button>
          <button type="button" data-auth-tab="log">🔑 تسجيل الدخول لحسابي</button>
        </div>
        <div data-auth-pane="reg">
          <div style="display:flex;align-items:center;gap:12px;margin:4px 0 10px">
            <div class="soc-u-av" id="auAv" style="width:64px;height:64px;font-size:28px">👤</div>
            <label class="soc-mini" style="display:inline-block">📷 اختر صورة شخصية<input id="auFile" type="file" accept="image/*" style="display:none"></label>
          </div>
          <label style="font-size:12px;color:#9aa8a0">👤 الاسم *</label>
          <input class="soc-field" id="auFirst" maxlength="40" placeholder="الاسم">
          <label style="font-size:12px;color:#9aa8a0">👥 اللقب *</label>
          <input class="soc-field" id="auLast" maxlength="40" placeholder="اللقب">
          <label style="font-size:12px;color:#9aa8a0">📱 رقم الهاتف *</label>
          <input class="soc-field" id="auPhone" type="tel" inputmode="tel" maxlength="12" placeholder="05XXXXXXXX" style="direction:ltr;text-align:center">
          <div style="font-size:11.5px;color:#9aa8a0;margin-top:6px">🔐 خصوصية رقم الهاتف (مضبوط افتراضياً على الإخفاء):</div>
          <div class="soc-priv" id="auPhonePriv">
            <button type="button" data-v="0" class="on">🔒 إخفاء رقم هاتفي عن الناس</button>
            <button type="button" data-v="1">👁️ إظهار رقم هاتفي في حسابي</button>
          </div>
          <label style="font-size:12px;color:#9aa8a0">🔑 كلمة السر * (6 أحرف أو أكثر)</label>
          <input class="soc-field" id="auPass" type="password" maxlength="60" placeholder="كلمة السر" style="direction:ltr;text-align:center">
          <label style="font-size:12px;color:#9aa8a0">⚧ الجنس *</label>
          <div class="soc-pick2" id="auGender">
            <button type="button" data-g="m">👨 ذكر</button>
            <button type="button" data-g="f">👩 أنثى</button>
          </div>
          <label style="font-size:12px;color:#9aa8a0">🎂 تاريخ الميلاد (YYYY-MM-DD)</label>
          <input class="soc-field" id="auBirth" type="date" maxlength="10" style="direction:ltr;text-align:center">
          <div style="font-size:11.5px;color:#9aa8a0;margin-top:6px">🔐 خصوصية تاريخ الميلاد (مضبوط افتراضياً على الإخفاء):</div>
          <div class="soc-priv" id="auBirthPriv">
            <button type="button" data-v="0" class="on">🔒 إخفاء تاريخ ميلادي عن الزوار</button>
            <button type="button" data-v="1">👁️ إظهار تاريخ ميلادي في حسابي</button>
          </div>
          <div id="auMsg" style="font-size:12.5px;color:#f87171;min-height:16px;margin-bottom:6px"></div>
          <button class="soc-prime" type="button" id="auReg">🆕 إنشاء حسابي</button>
        </div>
        <div data-auth-pane="log" class="hide">
          <label style="font-size:12px;color:#9aa8a0">📱 رقم الهاتف</label>
          <input class="soc-field" id="alPhone" type="tel" inputmode="tel" maxlength="12" placeholder="05XXXXXXXX" style="direction:ltr;text-align:center">
          <label style="font-size:12px;color:#9aa8a0">🔑 كلمة السر</label>
          <input class="soc-field" id="alPass" type="password" maxlength="60" placeholder="كلمة السر" style="direction:ltr;text-align:center">
          <div id="alMsg" style="font-size:12.5px;color:#f87171;min-height:16px;margin-bottom:6px"></div>
          <button class="soc-prime" type="button" id="alGo">🔑 تسجيل الدخول لحسابي</button>
        </div>
        <div style="font-size:11.5px;color:#9aa8a0;text-align:center;margin-top:10px">🔒 رقمك مخفي تماماً عن بقية المستخدمين — وكلمة سرّك تُشفَّر (SHA-256) قبل تخزينها.</div>
      </div>`;
      document.body.appendChild(ov);
      let avatarFile = null;
      let auGender = null, auShowPhone = 0, auShowBirth = 0;
      // ⚧ الجنس
      ov.querySelectorAll('#auGender button').forEach(b => b.onclick = () => {
        auGender = b.dataset.g;
        ov.querySelectorAll('#auGender button').forEach(x => x.classList.toggle('on', x === b));
      });
      // 🔐 خصوصية رقم الهاتف (افتراضياً إخفاء)
      ov.querySelectorAll('#auPhonePriv button').forEach(b => b.onclick = () => {
        auShowPhone = Number(b.dataset.v) ? 1 : 0;
        ov.querySelectorAll('#auPhonePriv button').forEach(x => x.classList.toggle('on', x === b));
      });
      // 🔐 خصوصية تاريخ الميلاد (افتراضياً إخفاء)
      ov.querySelectorAll('#auBirthPriv button').forEach(b => b.onclick = () => {
        auShowBirth = Number(b.dataset.v) ? 1 : 0;
        ov.querySelectorAll('#auBirthPriv button').forEach(x => x.classList.toggle('on', x === b));
      });
      const close = v => { ov.remove(); resolve(v); };
      ov.querySelector('.x').onclick = () => close(null);
      ov.addEventListener('click', e => { if (e.target === ov) close(null); });
      const tab = k => {
        ov.querySelectorAll('[data-auth-tab]').forEach(b => b.classList.toggle('on', b.dataset.authTab === k));
        ov.querySelectorAll('[data-auth-pane]').forEach(p => p.classList.toggle('hide', p.dataset.authPane !== k));
      };
      ov.querySelectorAll('[data-auth-tab]').forEach(b => b.onclick = () => tab(b.dataset.authTab));
      ov.querySelector('#auFile').onchange = function () {
        const f = this.files && this.files[0]; if (!f) return; avatarFile = f;
        const av = ov.querySelector('#auAv'); av.innerHTML = '';
        const img = document.createElement('img'); img.src = URL.createObjectURL(f); av.appendChild(img);
      };
      // 🆕 إنشاء حساب جديد
      ov.querySelector('#auReg').onclick = async () => {
        const first = (ov.querySelector('#auFirst').value || '').trim();
        const last = (ov.querySelector('#auLast').value || '').trim();
        const phone = norm(ov.querySelector('#auPhone').value.trim());
        const pass = ov.querySelector('#auPass').value || '';
        const birth = (ov.querySelector('#auBirth').value || '').trim();
        const msg = ov.querySelector('#auMsg');
        if (first.length < 2) { msg.textContent = '❌ اكتب اسمك'; return; }
        if (last.length < 2) { msg.textContent = '❌ اكتب لقبك'; return; }
        if (!phone) { msg.textContent = '❌ رقم غير صحيح — اكتب 05XXXXXXXX'; return; }
        if (pass.length < 6) { msg.textContent = '❌ كلمة السر 6 أحرف على الأقل'; return; }
        if (!auGender) { msg.textContent = '❌ اختر الجنس (👨 ذكر / 👩 أنثى)'; return; }
        if (birth && !/^\d{4}-\d{2}-\d{2}$/.test(birth)) { msg.textContent = '❌ تاريخ الميلاد غير صحيح — الصيغة YYYY-MM-DD'; return; }
        msg.textContent = '⏳ جارٍ إنشاء حسابك…';
        try {
          const fd = new FormData();
          fd.append('first_name', first); fd.append('last_name', last);
          fd.append('phone', phone); fd.append('password', pass);
          fd.append('gender', auGender); fd.append('birthdate', birth);
          fd.append('show_phone', String(auShowPhone)); fd.append('show_birthdate', String(auShowBirth));
          if (avatarFile) fd.append('avatar', avatarFile);
          const d = await api('users/register', { body: fd });
          afterAuth(d.phone || phone, (d.profile && d.profile.name) || (first + ' ' + last));
          toast('✅ تم إنشاء حسابك — مرحباً بك في Theniet Go 👑');
          close(d.phone || phone);
        } catch (e) {
          msg.textContent = '⚠️ ' + (e.message || 'تعذّر إنشاء الحساب');
          if (e.status === 409) tab('log');   // الرقم مُسجَّل مسبقاً ⇒ انتقل تلقائياً إلى تسجيل الدخول
        }
      };
      // 🔑 تسجيل الدخول لحسابي
      ov.querySelector('#alGo').onclick = async () => {
        const phone = norm(ov.querySelector('#alPhone').value.trim());
        const pass = ov.querySelector('#alPass').value || '';
        const msg = ov.querySelector('#alMsg');
        if (!phone) { msg.textContent = '❌ رقم غير صحيح — اكتب 05XXXXXXXX'; return; }
        if (!pass) { msg.textContent = '❌ اكتب كلمة السر'; return; }
        msg.textContent = '⏳ جارٍ تسجيل الدخول…';
        try {
          const d = await api('users/login', { json: { phone, password: pass } });
          afterAuth(d.phone || phone, (d.profile && d.profile.name) || SOC.name());
          toast('✅ تم تسجيل الدخول' + (d.official ? ' — حساب المنصة الرسمي 👑' : ''));
          close(d.phone || phone);
        } catch (e) { msg.textContent = '⚠️ ' + (e.message || 'تعذّر تسجيل الدخول'); }
      };
      ov.querySelector('#auPhone').addEventListener('keydown', e => { if (e.key === 'Enter') ov.querySelector('#auReg').click(); });
      ov.querySelector('#alPass').addEventListener('keydown', e => { if (e.key === 'Enter') ov.querySelector('#alGo').click(); });
      setTimeout(() => { const i = ov.querySelector('#auFirst'); if (i) i.focus(); }, 80);
    });
  };
  SOC.askPhone = function (opts) { return SOC.auth(opts); };   // 🔁 نافذة الهوية الموحّدة (إنشاء حساب / تسجيل دخول)
  SOC.ensurePhone = function (opts) { const p = SOC.phone(); return p ? Promise.resolve(p) : SOC.askPhone(opts); };
  // 🚪 تسجيل الخروج / تبديل الحساب
  SOC.logout = function () {
    try { localStorage.removeItem('th_cust_phone'); localStorage.removeItem('th_cust_name'); localStorage.removeItem(LS_AV); } catch (e) { }
    PROFILE = null; paintUserBtn();
    try { SOC.refreshFriends(); SOC.refreshFollowCount(); } catch (e) { }
    toast('🚪 تم تسجيل الخروج');
  };

  // طلب الإذن بالإشعارات (مرّة واحدة)
  SOC.askNotifPerm = function () {
    try {
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => { });
    } catch (e) { }
  };

  // ---------------------------------------------------------------
  //  ❤️ زرّ المتابعة
  // ---------------------------------------------------------------
  SOC.followBtn = function (code, o) {
    o = o || {}; const f = !!o.following;
    return `<button type="button" class="soc-follow${f ? ' on' : ''}" data-code="${esc(code)}" data-name="${esc(o.name || '')}" data-followers="${o.followers || 0}" data-following="${f ? 1 : 0}"><span class="soc-f-ico">${f ? '✔️' : '➕'}</span><span class="soc-f-txt">${f ? 'متابَع' : 'متابعة'}</span><span class="soc-f-n">${o.followers || 0}</span></button>`;
  };
  function paintFollow(btn) {
    const f = btn.dataset.following === '1';
    btn.classList.toggle('on', f);
    const i = btn.querySelector('.soc-f-ico'), t = btn.querySelector('.soc-f-txt'), n = btn.querySelector('.soc-f-n');
    if (i) i.textContent = f ? '✔️' : '➕'; if (t) t.textContent = f ? 'متابَع' : 'متابعة'; if (n) n.textContent = btn.dataset.followers || 0;
  }
  async function onFollowClick(btn) {
    const code = btn.dataset.code, name = btn.dataset.name || 'هذا المحل';
    if (btn.dataset.busy) return; btn.dataset.busy = '1';
    try {
      const phone = await SOC.ensurePhone({ title: '➕ تابع ' + name, note: 'نحتاج رقمك حتى تصلك إشعارات المحل فوراً عند نشر منتج أو تخفيض أو ستوري جديد.' });
      if (!phone) return;
      const follow = btn.dataset.following !== '1';
      const d = await api('shop/follow', { json: { code, phone, name: SOC.name(), action: follow ? 'follow' : 'unfollow' } });
      btn.dataset.following = d.following ? '1' : '0';
      btn.dataset.followers = d.followers || 0;
      paintFollow(btn);
      if (d.following) { SOC.askNotifPerm(); toast('✔️ صرت تابع ' + name + ' — ستصلك إشعاراته 🔔'); }
      else toast('أُلغي متابعة ' + name);
      window.dispatchEvent(new CustomEvent('soc-follow-change', { detail: { code, following: !!d.following } }));
    } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر المتابعة')); }
    finally { delete btn.dataset.busy; }
  }
  async function hydrateOne(btn) {
    if (btn.dataset.hydrated) return; btn.dataset.hydrated = '1';
    const phone = SOC.phone();
    try {
      const r = await api('shop/follow-status?code=' + encodeURIComponent(btn.dataset.code) + (phone ? ('&phone=' + encodeURIComponent(phone)) : ''));
      btn.dataset.followers = r.followers || 0; btn.dataset.following = r.following ? '1' : '0'; paintFollow(btn);
    } catch (e) { }
  }
  let io = null;
  function observe(btn) {
    if (!('IntersectionObserver' in window)) { hydrateOne(btn); return; }
    if (!io) io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); hydrateOne(e.target); } }), { rootMargin: '150px' });
    io.observe(btn);
  }
  SOC.wire = function (root) {
    (root || document).querySelectorAll('.soc-follow').forEach(btn => {
      if (btn.dataset.socWired) return; btn.dataset.socWired = '1';
      btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onFollowClick(btn); });
      observe(btn);
    });
  };

  // ---------------------------------------------------------------
  //  🎬 شريط الستوريات (24h) + عارض الستوري + ❤️ جادور
  // ---------------------------------------------------------------
  let STORY_DATA = { stories: [], shops: [] };
  SOC.mountStories = async function (el) {
    if (!el) return;
    el.innerHTML = '<div class="soc-st-load" style="color:#9aa8a0;font-size:12.5px;text-align:center">🎬 جارٍ تحميل الستوريات…</div>';
    const phone = SOC.phone();
    let d;
    try { d = await api('stories' + (phone ? ('?phone=' + encodeURIComponent(phone)) : '')); }
    catch (e) { el.innerHTML = ''; return; }
    STORY_DATA = { stories: d.stories || [], shops: d.shops || [] };
    if (!STORY_DATA.shops.length) { el.innerHTML = ''; el.classList.add('hide'); return; }
    el.classList.remove('hide');
    el.innerHTML = `<div class="soc-st-head">🎬 ستوريات المحلات <span>تختفي تلقائياً بعد 24 ساعة</span></div>
      <div class="soc-st-row">${STORY_DATA.shops.map(sh => {
      const lg = logoUrl(sh.seller_code, sh.seller_logo);
      const seen = localStorage.getItem('soc_seen_' + sh.seller_code);
      const area = sh.seller_area ? `<div class="soc-st-name" style="color:#9aa8a0">${esc(sh.seller_area)}</div>` : '';
      return `<button class="soc-st" type="button" data-st="${esc(sh.seller_code)}">
          <div class="soc-st-ring${seen ? ' seen' : ''}"><div class="soc-st-in">${lg ? `<img src="${esc(lg)}" alt="" onerror="this.parentNode.textContent='🏪'">` : '🏪'}</div>${sh.count ? '<span class="soc-st-live">LIVE</span>' : ''}</div>
          <div class="soc-st-name">${esc(sh.seller_name || 'محل')}</div>${area}
        </button>`;
    }).join('')}</div>`;
    el.querySelectorAll('[data-st]').forEach(b => b.onclick = () => openStoryViewer(b.dataset.st, el));
  };
  // 🎬 عارض الستوري التفاعلي (Full-Screen) — يدعم حتى 3 صور، كل صورة 5 ثوانٍ،
  //    تنقّل بالنقر يميناً/يساراً + ❤️ جادور بعدّاد حيّ + 🛍️ اطلب الآن.
  function openStoryViewer(code, mountEl) {
    const list = STORY_DATA.stories.filter(s => s.seller_code === code);
    if (!list.length) return;
    let si = 0, pi = 0, timer = null;
    const ov = document.createElement('div'); ov.className = 'soc-ov';
    document.body.appendChild(ov);
    const shotsOf = st => (st.fids && st.fids.length) ? st.fids : (st.fid ? [st.fid] : []);
    const clear = () => { clearTimeout(timer); };
    const close = () => { clear(); ov.remove(); };
    function next() {
      const st = list[si], n = shotsOf(st).length || 1;
      if (pi + 1 < n) pi++;
      else { si = (si + 1) % list.length; pi = 0; }
      render();
    }
    function prev() {
      if (pi - 1 >= 0) pi--;
      else { si = (si - 1 + list.length) % list.length; pi = Math.max(0, (shotsOf(list[si]).length || 1) - 1); }
      render();
    }
    function render() {
      const st = list[si];
      const shots = shotsOf(st);
      const n = shots.length || 1;
      if (pi >= n) pi = n - 1; if (pi < 0) pi = 0;
      const lg = logoUrl(st.seller_code, st.seller_logo);
      const fid = shots[pi];
      const img = fid ? `<img src="/api/story-photo?fid=${encodeURIComponent(fid)}" alt="" onerror="this.parentNode.innerHTML='<div class=&quot;soc-story-ph&quot;>🎬</div>'">` : `<div class="soc-story-ph">🎬</div>`;
      const bars = (shots.length ? shots.map((_, i) => `<i><b style="width:${i < pi ? 100 : 0}%"></b></i>`).join('') : `<i><b style="width:0"></b></i>`);
      const orderBtn = st.product ? `<button class="soc-now" type="button">🛍️ اطلب الآن</button>` : '';
      ov.innerHTML = `<div class="soc-story-card">
        <div class="soc-bars">${bars}</div>
        <div class="soc-story-top">
          <div class="soc-fi-logo">${lg ? `<img src="${esc(lg)}" alt="" onerror="this.parentNode.textContent='🏪'">` : '🏪'}</div>
          <div class="nm">${esc(st.seller_name || 'محل')}${st.seller_area ? ' · ' + esc(st.seller_area) : ''}</div>
          <button class="x" type="button">✕</button>
        </div>
        ${img}
        ${st.caption ? `<div class="soc-story-cap">${esc(st.caption)}</div>` : ''}
        <button class="soc-snav r" type="button" aria-label="التالي"></button>
        <button class="soc-snav l" type="button" aria-label="السابق"></button>
        <div class="soc-story-acts">
          <button class="soc-jadore${st.reacted ? ' on' : ''}" type="button">❤️ جادور <span class="n">${st.jadore_count || 0}</span></button>
          ${orderBtn}
        </div>
      </div>`;
      ov.querySelector('.x').onclick = close;
      ov.querySelector('.soc-snav.r').onclick = next;
      ov.querySelector('.soc-snav.l').onclick = prev;
      ov.querySelector('.soc-jadore').onclick = () => jadore(st);
      const nb = ov.querySelector('.soc-now'); if (nb) nb.onclick = () => openStoryOrder(st);
      ov.addEventListener('click', e => { if (e.target === ov) close(); });
      clear();
      const bar = ov.querySelectorAll('.soc-bars b')[pi];
      if (bar) { bar.style.transition = 'none'; bar.style.width = '0'; requestAnimationFrame(() => { bar.style.transition = 'width 5s linear'; bar.style.width = '100%'; }); }
      timer = setTimeout(next, 5000);
    }
    async function jadore(st) {
      try {
        const phone = await SOC.ensurePhone({ title: '❤️ جادور', note: 'نحتاج رقمك لتسجيل تفاعلك ❤️ على ستوري المحل.' });
        if (!phone) return;
        const d = await api('story/jadore', { json: { story_id: st.id, phone } });
        st.jadore_count = d.jadore_count; st.reacted = d.reacted;
        const btn = ov.querySelector('.soc-jadore');
        if (btn) { btn.classList.toggle('on', !!st.reacted); btn.querySelector('.n').textContent = d.jadore_count || 0; }
      } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر التفاعل')); }
    }
    render();
    try { localStorage.setItem('soc_seen_' + code, '1'); } catch (e) { }
    if (mountEl) { const r = mountEl.querySelector('[data-st="' + code + '"] .soc-st-ring'); if (r) r.classList.add('seen'); }
  }
  SOC.openStory = openStoryViewer;

  // 🛍️ الطلب الفوري من داخل الستوري — كمية (+/-) · إجمالي تلقائي · 🏪 استلام أو 🛵 توصيل
  function openStoryOrder(st) {
    const p = st.product; if (!p) return;
    let qty = 1, fulfill = 'pickup', geo = null;
    const ov = document.createElement('div'); ov.className = 'soc-ov';
    const img = p.image ? `/api/storefront-photo?fid=${encodeURIComponent(p.image)}` : '';
    const mapLink = (st.seller_lat != null && st.seller_lng != null) ? `https://www.google.com/maps?q=${st.seller_lat},${st.seller_lng}` : '';
    ov.innerHTML = `<div class="soc-sheet">
      <button class="x" type="button">✕</button>
      <h3>🛍️ اطلب الآن</h3>
      <div class="soc-prod">${img ? `<img src="${esc(img)}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'ph',textContent:'📦'}))">` : `<div class="ph">📦</div>`}
        <div><div style="font-weight:800">${esc(p.name)}</div><div style="color:#34d399;font-weight:800;margin-top:4px">${esc(p.price_dzd)} دج <span style="color:#9aa8a0;font-weight:600;font-size:12px">/ الوحدة</span></div></div></div>
      <div class="soc-qty"><button type="button" id="socQm">−</button><b id="socQv">1</b><button type="button" id="socQp">+</button></div>
      <div class="soc-sum"><span>💰 الإجمالي</span><span id="socTot">${esc(p.price_dzd)} دج</span></div>
      <label style="font-size:12px;color:#9aa8a0">الاسم *</label>
      <input class="soc-field" id="socOName" maxlength="60" placeholder="اسمك" value="${esc(SOC.name())}">
      <label style="font-size:12px;color:#9aa8a0">رقم الهاتف *</label>
      <input class="soc-field" id="socOPhone" type="tel" inputmode="tel" maxlength="12" placeholder="05XXXXXXXX" style="direction:ltr;text-align:center" value="${esc(SOC.phone() || '')}">
      <label style="font-size:12px;color:#9aa8a0">طريقة الاستلام *</label>
      <div class="soc-pick">
        <button type="button" data-f="pickup" class="on">🏪 الاستلام من المحل</button>
        <button type="button" data-f="delivery">🛵 التوصيل إلى منزلي</button>
      </div>
      <div id="socPickupBox">
        <div class="soc-locked" style="margin:0 0 10px">🏪 ${esc(st.seller_name || 'المحل')} — ${esc(st.seller_area || 'ثنية الحد')}${mapLink ? `<br><a href="${mapLink}" target="_blank" rel="noopener" style="display:inline-block;margin-top:8px;background:rgba(212,175,55,.16);border:1px solid rgba(212,175,55,.5);color:#f5d76e;border-radius:10px;padding:8px 14px;text-decoration:none;font-weight:800">📍 موقع المحل على الخريطة (GPS)</a>` : ''}</div>
      </div>
      <div id="socDelivBox" class="hide">
        <button type="button" class="soc-geo" id="socGeo">📍 حدّد موقعي على الخريطة (GPS)</button>
        <label style="font-size:12px;color:#9aa8a0">عنوان التوصيل (الحي / المكان) *</label>
        <input class="soc-field" id="socOAddr" maxlength="160" placeholder="مثال: حي 20 أوت، قرب المسجد">
      </div>
      <div id="socOMsg" style="font-size:12.5px;color:#f87171;min-height:16px;margin:6px 0"></div>
      <button class="soc-prime" type="button" id="socOOk">✅ تأكيد الطلب</button>
    </div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.querySelector('.x').onclick = close;
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    const unit = Math.max(0, Math.floor(Number(p.price_dzd) || 0));
    const setQty = k => { qty = Math.max(1, Math.min(99, qty + k)); $('socQv').textContent = qty; $('socTot').textContent = (unit * qty) + ' دج'; };
    $('socQm').onclick = () => setQty(-1);
    $('socQp').onclick = () => setQty(1);
    ov.querySelectorAll('.soc-pick button').forEach(b => b.onclick = () => {
      fulfill = b.dataset.f;
      ov.querySelectorAll('.soc-pick button').forEach(x => x.classList.toggle('on', x === b));
      $('socPickupBox').classList.toggle('hide', fulfill !== 'pickup');
      $('socDelivBox').classList.toggle('hide', fulfill !== 'delivery');
    });
    $('socGeo').onclick = () => {
      if (!navigator.geolocation) { toast('⚠️ الجهاز لا يدعم تحديد الموقع'); return; }
      $('socGeo').textContent = '⏳ جارٍ تحديد موقعك…';
      navigator.geolocation.getCurrentPosition(pos => {
        geo = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const a = $('socOAddr'); if (a && !a.value.trim()) a.value = 'GPS: ' + geo.lat.toFixed(5) + ', ' + geo.lng.toFixed(5);
        $('socGeo').textContent = '✅ تم تحديد موقعك';
      }, () => { $('socGeo').textContent = '📍 حدّد موقعي على الخريطة (GPS)'; toast('⚠️ تعذّر تحديد الموقع — اكتب العنوان يدويّاً'); });
    };
    $('socOOk').onclick = async () => {
      const name = ($('socOName').value || '').trim();
      const phone = norm($('socOPhone').value.trim());
      const address = ($('socOAddr') ? $('socOAddr').value : '').trim();
      const msg = $('socOMsg');
      if (name.length < 2) { msg.textContent = '❌ اكتب اسمك'; return; }
      if (!phone) { msg.textContent = '❌ رقم هاتف غير صحيح — اكتب 05XXXXXXXX'; return; }
      if (fulfill === 'delivery' && address.length < 3) { msg.textContent = '❌ اكتب الحي / عنوان التوصيل'; return; }
      SOC.set(phone, name);
      const ok = $('socOOk'); ok.disabled = true; ok.textContent = '⏳ جارٍ الإرسال…';
      try {
        const d = await api('story/order', { json: { story_id: st.id, product_id: p.id, qty, customer_name: name, phone, fulfillment: fulfill, address: address || null, note: geo ? ('GPS ' + geo.lat.toFixed(5) + ',' + geo.lng.toFixed(5)) : '' } });
        toast(`✅ تم إرسال طلبك (${d.ref}) — ${unit * qty} دج${d.fulfillment === 'delivery' ? ' مع التوصيل 🛵' : ' — استلام من المحل 🏪'}${d.delivery_code ? ' · ' + d.delivery_code : ''}`);
        close();
      } catch (e) { msg.textContent = '⚠️ ' + (e.message || 'تعذّر إرسال الطلب'); ok.disabled = false; ok.textContent = '✅ تأكيد الطلب'; }
    };
    setTimeout(() => { const i = $('socOName'); if (i && !i.value) i.focus(); }, 100);
  }
  SOC.openStoryOrder = openStoryOrder;

  // ---------------------------------------------------------------
  //  ❤️ متابَعاتي — تبويب + قائمة المنشورات (الأحدث أولاً)
  // ---------------------------------------------------------------
  SOC.mountFeed = function (el) {
    if (!el) return;
    el.innerHTML = `<button type="button" class="soc-feed-btn" id="socFeedBtn">🏪 متابَعاتي <span>جديد المحلات التي أتابعها — منشورات وعروض وستوريات مرتّبة من الأحدث</span></button>`;
    $('socFeedBtn').onclick = () => SOC.openFeed();
  };
  SOC.openFeed = async function () {
    const phone = SOC.phone();
    const ov = document.createElement('div'); ov.className = 'soc-ov';
    ov.innerHTML = `<div class="soc-sheet"><button class="x" type="button">✕</button><h3>🏪 متابَعاتي</h3><div id="socFeedBody"><div class="soc-empty">⏳ جارٍ التحميل…</div></div></div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.querySelector('.x').onclick = close;
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    const body = ov.querySelector('#socFeedBody');
    if (!phone) { body.innerHTML = `<div class="soc-empty">🏪 اضغط ➕ متابعة على أي محل لتصلك منشوراته هنا فوراً.</div>`; return; }
    let d;
    try { d = await api('my/feed', { json: { phone } }); }
    catch (e) { body.innerHTML = `<div class="soc-empty">⚠️ ${esc(e.message)}</div>`; return; }
    const items = d.items || [];
    if (!items.length) { body.innerHTML = `<div class="soc-empty">لا جديد بعد من المحلات التي تتابعها — تابع المزيد من المحلات! 🏪</div>`; return; }
    body.innerHTML = items.map(it => feedItemHTML(it)).join('');
    body.querySelectorAll('[data-feed-story]').forEach(b => b.onclick = () => { close(); SOC.openStory(b.dataset.feedStory); });
    body.querySelectorAll('[data-feed-shop]').forEach(b => b.onclick = () => { close(); location.href = '/shops.html#s-' + b.dataset.feedShop; });
  };
  function relTime(sec) {
    const m = Math.floor(Date.now() / 1000 - (sec || 0));
    if (m < 60) return 'الآن'; if (m < 3600) return 'منذ ' + Math.floor(m / 60) + ' د';
    if (m < 86400) return 'منذ ' + Math.floor(m / 3600) + ' س'; return 'منذ ' + Math.floor(m / 86400) + ' ي';
  }
  function feedItemHTML(it) {
    if (it.type === 'promo') {
      const p = it.promo;
      const lg = logoUrl(p.shop_code, p.shop_logo);
      const price = p.locked ? `<div class="soc-locked">🔒 عرض حصري لمتابعي المحل — اضغط متابعة للاستفادة من التخفيض</div>`
        : `<div class="soc-fi-p">${esc(p.promo_price)} دج <s>${esc(p.old_price)} دج</s> -${p.discount_pct}%</div>`;
      return `<div class="soc-feed-item" data-feed-shop="${esc(p.shop_code || '')}">
        <div class="soc-fi-top"><div class="soc-fi-logo">${lg ? `<img src="${esc(lg)}" onerror="this.parentNode.textContent='🏪'">` : '🏪'}</div>
        <div class="soc-fi-name">🔥 ${esc(p.shop_name || 'محل')}</div><div class="soc-fi-time">${relTime(it.created_at)}</div></div>
        <div class="soc-fi-t">${esc(p.title)}</div>${price}</div>`;
    }
    if (it.type === 'product') {
      const s = it.seller || {}, p = it.product || {};
      const lg = logoUrl(s.code, s.logo);
      const price = p.locked ? `<div class="soc-locked">🔒 عرض حصري لمتابعي المحل — اضغط متابعة للاستفادة من التخفيض</div>`
        : `<div class="soc-fi-p">${esc(p.promo_price || p.price)} دج${p.promo_price ? ' <s>' + esc(p.price) + ' دج</s>' : ''}</div>`;
      return `<div class="soc-feed-item" data-feed-shop="${esc(s.code || '')}">
        <div class="soc-fi-top"><div class="soc-fi-logo">${lg ? `<img src="${esc(lg)}" onerror="this.parentNode.textContent='🏪'">` : '🏪'}</div>
        <div class="soc-fi-name">📦 ${esc(s.name || 'محل')}</div><div class="soc-fi-time">${relTime(it.created_at)}</div></div>
        <div class="soc-fi-t">${esc(p.name || '')}</div>${price}</div>`;
    }
    const st = it.story || {};
    return `<div class="soc-feed-item" data-feed-story="${esc(st.seller_code || '')}">
      <div class="soc-fi-top"><div class="soc-fi-logo">🎬</div>
      <div class="soc-fi-name">🎬 ${esc(st.seller_name || 'محل')}</div><div class="soc-fi-time">${relTime(it.created_at)}</div></div>
      <div class="soc-fi-t">${esc(st.caption || 'ستوري جديد')}</div>
      <div class="soc-fi-p">❤️ ${st.jadore_count || 0} جادور</div></div>`;
  }

  // ---------------------------------------------------------------
  //  🔔 جرس الإشعارات داخل التطبيق
  // ---------------------------------------------------------------
  let lastNotifId = Number(localStorage.getItem('soc_lastnotif') || 0);
  SOC.mountBell = function (el) {
    if (!el) return;
    el.classList.add('soc-bell-wrap');
    el.style.position = 'relative';
    // afterbegin: يحافظ على زرّ 🛒 السلة الذي أضافه common.js بجانب الجرس
    el.insertAdjacentHTML('afterbegin', `<button type="button" class="soc-txtbtn" id="socBellBtn" aria-label="الإشعارات">${HDR_ICO.bell}<span class="lbl">الإشعارات</span><span class="bdg hide" id="socBellBdg">0</span></button>
      <div class="soc-drop hide" id="socDrop"><div class="soc-empty">لا إشعارات بعد</div></div>`);
    $('socBellBtn').onclick = () => { const d = $('socDrop'); d.classList.toggle('hide'); if (!d.classList.contains('hide')) SOC.loadNotifs(true); };
    document.addEventListener('click', e => { if (!el.contains(e.target)) $('socDrop').classList.add('hide'); });
    SOC.loadNotifs(false);
    setInterval(() => SOC.loadNotifs(false), 45000);
  };
  SOC.loadNotifs = async function (open) {
    const phone = SOC.phone(); if (!phone) return;
    let d; try { d = await api('notifications?phone=' + encodeURIComponent(phone)); } catch (e) { return; }
    const items = d.items || [], unread = d.unread || 0;
    const bdg = $('socBellBdg'); if (bdg) { bdg.textContent = unread; bdg.classList.toggle('hide', !unread); }
    const drop = $('socDrop');
    if (drop) {
      drop.innerHTML = items.length ? items.map(n => `<div class="soc-note${n.is_read ? '' : ' unread'}" data-nk="${esc(n.kind)}" data-nref="${esc(n.ref_id || '')}" data-nurl="${esc(n.link || '')}">
        <b>${esc(n.title || '🔔 جديد')}</b><small>${esc(n.body || '')}</small>
        <small style="color:#9aa8a0">${relTime(n.created_at)}${n.seller_name ? ' · ' + esc(n.seller_name) : ''}</small></div>`).join('')
        : '<div class="soc-empty">🔔 لا إشعارات بعد — تابع المحلات لتصلك أخبارها!</div>';
      drop.querySelectorAll('[data-nk]').forEach(b => b.onclick = () => {
        SOC.markRead();
        const k = b.dataset.nk, u = b.dataset.nurl || '', ref = b.dataset.nref || '';
        $('socDrop').classList.add('hide');
        if (k === 'story') { SOC.openStory(null); return; }
        // 👑 إشعارات الحساب الرسمي والمكالمات ⇒ فتح مركز الرسائل
        if (u === '#messages' || k === 'official_msg' || k === 'official_welcome' || k === 'call') { SOC.openMessages(); return; }
        // 👥 إشعارات منظومة الأصدقاء: طلب إضافة · قبول · رسالة خاصة
        if (k === 'friend_req' || k === 'friend_accept' || u === '#friends') { SOC.openFriends(); return; }
        if (k === 'friend_msg') { const other = threadOther(ref); if (other) { SOC.openChat(other); return; } SOC.openFriends(); return; }
        if (u === '#wall') { SOC.openPosts(); return; }   // 📰 إشعارات المنشورات ⇒ نافذة المنشورات
        if (k === 'sourcing' || k === 'sourcing_ok' || k === 'sourcing_shop' || (u && u.indexOf('sourcing') >= 0)) { location.href = u || '/shops.html#sourcing'; return; }
        location.href = u || '/shops.html';
      });
    }
    // إشعار محلي للعنصر الأحدث (مرّة واحدة)
    const top = items[0];
    if (top && Number(top.id) > lastNotifId && lastNotifId !== 0) {
      try {
        if ('Notification' in window && Notification.permission === 'granted' && navigator.serviceWorker && navigator.serviceWorker.controller)
          navigator.serviceWorker.controller.postMessage({ type: 'show-notification', title: top.title || '🔔 جديد', body: top.body || '', url: '/shops.html', tag: 'thenia-' + top.id });
        else toast((top.title || '🔔 جديد') + ' — ' + (top.body || ''));
      } catch (e) { }
    }
    if (top) { lastNotifId = Number(top.id); try { localStorage.setItem('soc_lastnotif', String(lastNotifId)); } catch (e) { } }
  };
  SOC.markRead = function () { const phone = SOC.phone(); if (!phone) return; api('notifications/read', { json: { phone } }).then(() => { const b = $('socBellBdg'); if (b) b.classList.add('hide'); }).catch(() => { }); };

  // ===============================================================
  //  👥 منظومة تواصل الزبائن: 👤 حسابي · الأصدقاء · المحادثة الخاصة · الحظر والبلاغ
  // ===============================================================
  const userAvatarUrl = fid => { const s = String(fid || ''); if (!s) return ''; return /^data:/i.test(s) ? s : ('/api/user-avatar?fid=' + encodeURIComponent(s)); };
  SOC.userAvatarUrl = userAvatarUrl;
  let PROFILE = null;
  SOC.PROFILE = () => PROFILE;
  let FRIENDS = { friends: [], incoming: [], outgoing: [], blocked: [], online: 0, unread: 0 };
  SOC.FRIENDS = () => FRIENDS;

  // 🟢 نبضة الحضور كل 30 ثانية (تُحدّث last_seen لدى الخادم ليظهر الآخرون أونلاين)
  let pingTimer = null;
  SOC.startPing = function () {
    const beat = () => { const ph = SOC.phone(); if (!ph) return; api('users/ping', { json: { phone: ph, name: SOC.name() } }).catch(() => { }); };
    beat(); if (!pingTimer) pingTimer = setInterval(beat, 30000);
  };

  // 👤 جلب الملف الشخصي وحفظه
  SOC.loadProfile = async function () {
    const ph = SOC.phone(); if (!ph) { PROFILE = null; paintUserBtn(); return null; }
    try { const d = await api('users/profile?phone=' + encodeURIComponent(ph)); PROFILE = d.profile || null; } catch (e) { }
    // 🖼️ لا نمسح الصورة المخزّنة محلياً أبداً بسبب ردٍّ فارغ عابر — نحدّثها فقط إن وصلت صورة صالحة (الحذف يتم فقط بطلب صريح من المستخدم)
    try { const fid = (PROFILE && PROFILE.avatar_fid) || ''; if (fid) localStorage.setItem(LS_AV, fid); } catch (e) { }
    paintUserBtn(); return PROFILE;
  };
  function userAvatarHTML(fid, fallback) { const u = userAvatarUrl(fid); return u ? `<img src="${esc(u)}" alt="" onerror="this.parentNode.textContent='${fallback || '👤'}'">` : (fallback || '👤'); }
  SOC.userAvatarHTML = userAvatarHTML;

  function paintUserBtn() {
    const b = $('socUserBtn'); if (!b) return;
    let fid = (PROFILE && PROFILE.avatar_fid) || '';
    // 📌 نستعمل الصورة المخزّنة محلياً دائماً كاحتياطٍ ثابت حتى لو لم يُرجع السيرفر الصورة (لا تختفي أبداً عند التحديث)
    if (!fid) { try { fid = localStorage.getItem(LS_AV) || ''; } catch (e) { } }
    const off = !!(PROFILE && (PROFILE.official || PROFILE.verified));   // 👑 حساب المنصة الرسمي
    const letter = esc(((PROFILE && PROFILE.name) || SOC.name() || '؟').trim()[0] || '؟');
    b.innerHTML = fid ? userAvatarHTML(fid, letter) : (off ? HDR_ICO.crown : `<span class="soc-av-ch">${letter}</span>`);
    b.title = (PROFILE && PROFILE.name) ? ('👤 ' + PROFILE.name) : '👤 حسابي';
    const nm = $('socUserName');
    if (nm) {
      const name = (PROFILE && PROFILE.name) || SOC.name() || '';
      nm.textContent = name ? (off ? '👑 ' + name : name) : '';
      nm.classList.toggle('hide', !name);
    }
  }
  function paintFriendsBadge(n) { const b = $('socFrBdg'); if (b) { b.textContent = n; b.classList.toggle('hide', !n); } }

  // 🧩 تركيب زرّ 👤 حسابي (السطر الأول يساراً، متناظر مع 🛒 السلة و ❤️ متابَعاتي يميناً)
  SOC.mountUser = function (el) {
    if (!el) return;
    el.innerHTML = `<button type="button" class="soc-ubtn" id="socUserBtn" title="حسابي — الملف الشخصي ومحفظة Go والمجوهرات">${HDR_ICO.user}</button>
      <span class="soc-uname hide" id="socUserName"></span>`;
    $('socUserBtn').onclick = async () => {
      if (!SOC.phone()) { await SOC.ensurePhone({ title: '👤 حسابي', note: 'أدخل رقمك واسمك لفتح ملفك الشخصي.' }); }
      if (SOC.phone()) SOC.openUserFile(SOC.phone());
    };
    SOC.loadProfile();
    SOC.refreshFriends();
  };

  // 👥 تحميل حالة الأصدقاء (قائمة الأصدقاء + الطلبات الواردة/الصادرة + المحظورون)
  SOC.refreshFriends = async function () {
    const ph = SOC.phone(); if (!ph) { FRIENDS = { friends: [], incoming: [], outgoing: [], blocked: [], online: 0, unread: 0 }; paintFriendsBadge(0); return FRIENDS; }
    try {
      const d = await api('friends?phone=' + encodeURIComponent(ph));
      FRIENDS = { friends: d.friends || [], incoming: d.incoming || [], outgoing: d.outgoing || [], blocked: d.blocked || [], online: d.online || 0, unread: d.unread || 0, official: d.official || null };
      const badge = (FRIENDS.incoming || []).length + (FRIENDS.unread || 0);
      paintFriendsBadge(badge);
      paintMsgBadge(badge);
    } catch (e) { }
    return FRIENDS;
  };
  function threadOther(ref) { const s = String(ref || ''); if (s.indexOf('F:') !== 0) return null; const p = s.slice(2).split('~').filter(x => x && x !== SOC.phone()); return p[0] || null; }

  function sheet(title, inner) {
    const ov = document.createElement('div'); ov.className = 'soc-ov';
    ov.innerHTML = `<div class="soc-sheet"><button class="x" type="button">✕</button><h3>${title}</h3><div class="soc-sheet-body">${inner}</div></div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.querySelector('.x').onclick = close;
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    return { ov, close, body: ov.querySelector('.soc-sheet-body') };
  }

  // 👤 نافذة حسابي: صورة شخصية + الاسم الظاهر + نبذة (رقمك يبقى مخفياً عن الغرباء)
  SOC.openProfile = async function () {
    const ph = SOC.phone();
    if (!ph) { await SOC.ensurePhone({ title: '👤 حسابي', note: 'أدخل رقمك واسمك لإنشاء حسابك الشخصي وصورتك على منصة Theniet Go.' }); }
    const phone = SOC.phone(); if (!phone) return;
    await SOC.loadProfile();
    const p = PROFILE || {};
    let gpHTML = '';                                     // ⭐🎮 بطاقة ملف لاعب Theniet Games (نيفو + داعمون)
    try { gpHTML = gameProfileHTML(await fetchGameProfile(phone), true); } catch (e) { }
    const off = !!(p.official || p.verified);   // 👑 حساب المنصة الرسمي الموثّق
    const s = sheet(off ? '👑 حساب المنصة الرسمي <span style="color:#f5d76e">✔️</span>' : '👤 حسابي', `
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:12px">
        <div class="soc-u-av" id="pfAv" style="width:74px;height:74px;font-size:34px">${userAvatarHTML(p.avatar_fid, '👤')}</div>
        <div style="flex:1">
          <label class="soc-mini" style="display:inline-block">📷 اختر صورة شخصية<input id="pfFile" type="file" accept="image/*" style="display:none"></label>
          ${p.avatar_fid ? '<button class="soc-mini no" type="button" id="pfDel" style="margin-right:6px">🗑️ حذف الصورة</button>' : ''}
          <div style="font-size:11.5px;color:#9aa8a0;margin-top:6px">تُعرض صورتك لأصدقائك فقط · رقمك <b style="color:#f5d76e">${esc(phone ? phone.slice(0, 2) + '••••' + phone.slice(-2) : '')}</b> مخفي عن الغرباء 🔒</div>
        </div>
      </div>
      <div class="soc-wallet">
        <div><div style="font-size:11.5px;color:#9aa8a0">💰 رصيدي Go</div><b id="pfBal">${(Number(p.go_balance) || 0)} دج</b></div>
        <button class="soc-mini ok" type="button" id="pfTransfer" style="font-size:13px;padding:10px 12px">💸 إرسال رصيد Go إلى صديق</button>
      </div>
      <button class="soc-mini ok" type="button" id="pfTopup" style="width:100%;margin-top:8px;font-size:13.5px;padding:11px">💳 رواق الشحن والرصيد (مجوهرات 💎 / رصيد Go 💵)</button>
      <label style="font-size:12px;color:#9aa8a0">👤 الاسم الظاهر</label>
      ${gpHTML}
      <input class="soc-field" id="pfName" maxlength="60" placeholder="اسمك الظاهر للآخرين" value="${esc(p.name || SOC.name() || '')}">
      <label style="font-size:12px;color:#9aa8a0">📝 نبذة قصيرة (اختياري)</label>
      <input class="soc-field" id="pfBio" maxlength="200" placeholder="تعريف مختصر عنك" value="${esc(p.bio || '')}">
      <label style="font-size:12px;color:#9aa8a0">⚧ الجنس</label>
      <div class="soc-pick2" id="pfGender">
        <button type="button" data-g="m"${p.gender === 'm' ? ' class="on"' : ''}>👨 ذكر</button>
        <button type="button" data-g="f"${p.gender === 'f' ? ' class="on"' : ''}>👩 أنثى</button>
      </div>
      <label style="font-size:12px;color:#9aa8a0">🎂 تاريخ الميلاد (YYYY-MM-DD)</label>
      <input class="soc-field" id="pfBirth" type="date" style="direction:ltr;text-align:center" value="${esc(p.birthdate || '')}">
      <div style="font-size:11.5px;color:#9aa8a0;margin-top:6px">🔐 خصوصية تاريخ الميلاد:</div>
      <div class="soc-priv" id="pfBirthPriv">
        <button type="button" data-v="0"${!p.show_birthdate ? ' class="on"' : ''}>🔒 إخفاء تاريخ ميلادي عن الزوار</button>
        <button type="button" data-v="1"${p.show_birthdate ? ' class="on"' : ''}>👁️ إظهار تاريخ ميلادي في حسابي</button>
      </div>
      <div style="font-size:11.5px;color:#9aa8a0;margin-top:6px">🔐 خصوصية رقم الهاتف:</div>
      <div class="soc-priv" id="pfPhonePriv">
        <button type="button" data-v="0"${!p.show_phone ? ' class="on"' : ''}>🔒 إخفاء رقم هاتفي عن الناس</button>
        <button type="button" data-v="1"${p.show_phone ? ' class="on"' : ''}>👁️ إظهار رقم هاتفي في حسابي</button>
      </div>
      ${off ? '<div style="font-size:12px;color:#f5d76e;background:rgba(212,175,55,.1);border:1px solid #d4af37;border-radius:10px;padding:8px 10px;margin:4px 0 8px">👑 <b>حساب المنصة الرسمي الموثّق</b> ✔️ — تصفّح كالمستخدمين واستقبل رسائل ومكالمات الزبائن وردّ عليهم باسم Theniet Go مباشرة.</div>' : ''}
      <div id="pfMsg" style="font-size:12.5px;color:#f87171;min-height:16px;margin:4px 0"></div>
      <button class="soc-prime" type="button" id="pfSave">💾 حفظ الحساب</button>
      <button class="soc-mini no" type="button" id="pfLogout" style="width:100%;margin-top:8px;padding:10px">🚪 تسجيل الخروج / تبديل الحساب</button>`);
    let removeAvatar = false, avatarFile = null, avatarData = null;
    bindGameProfile(s.ov, phone);
    let pfGender = p.gender || null, pfShowPhone = p.show_phone ? 1 : 0, pfShowBirth = p.show_birthdate ? 1 : 0;
    s.ov.querySelectorAll('#pfGender button').forEach(b => b.onclick = () => {
      pfGender = b.dataset.g;
      s.ov.querySelectorAll('#pfGender button').forEach(x => x.classList.toggle('on', x === b));
    });
    s.ov.querySelectorAll('#pfPhonePriv button').forEach(b => b.onclick = () => {
      pfShowPhone = Number(b.dataset.v) ? 1 : 0;
      s.ov.querySelectorAll('#pfPhonePriv button').forEach(x => x.classList.toggle('on', x === b));
    });
    s.ov.querySelectorAll('#pfBirthPriv button').forEach(b => b.onclick = () => {
      pfShowBirth = Number(b.dataset.v) ? 1 : 0;
      s.ov.querySelectorAll('#pfBirthPriv button').forEach(x => x.classList.toggle('on', x === b));
    });
    s.ov.querySelector('#pfTransfer').onclick = () => SOC.transferGo(phone, Number(p.go_balance) || 0, () => SOC.loadProfile());
    const pfTu = s.ov.querySelector('#pfTopup'); if (pfTu) pfTu.onclick = () => SOC.openTopup();
    s.ov.querySelector('#pfFile').onchange = function () {
      const f = this.files && this.files[0]; if (!f) return;
      removeAvatar = false;
      const av = s.ov.querySelector('#pfAv');
      const old = av.innerHTML; av.innerHTML = '<span style="font-size:11px;color:#9aa8a0">⏳ جارٍ الضغط…</span>';
      // 🗜️ ضغط تلقائي (Canvas · 300×300 · جودة 0.72 · <40KB) قبل الرفع — يضمن قبول الصورة وحفظها دائماً في قاعدة البيانات
      vrCompressImg(f, 300, 0.72).then(function (blob) {
        avatarFile = new File([blob], 'avatar.jpg', { type: 'image/jpeg' });
        try { const fr = new FileReader(); fr.onload = function () { avatarData = String(fr.result || ''); }; fr.readAsDataURL(blob); } catch (e) { avatarData = null; }
        av.innerHTML = ''; const img = document.createElement('img'); img.src = URL.createObjectURL(blob); av.appendChild(img);
      }).catch(function () { avatarFile = null; avatarData = null; av.innerHTML = old; toast('⚠️ تعذّر معالجة الصورة'); });
    };
    const del = s.ov.querySelector('#pfDel');
    if (del) del.onclick = () => { removeAvatar = true; avatarFile = null; avatarData = null; s.ov.querySelector('#pfAv').innerHTML = '👤'; del.remove(); };
    s.ov.querySelector('#pfSave').onclick = async () => {
      const name = (s.ov.querySelector('#pfName').value || '').trim();
      const bio = (s.ov.querySelector('#pfBio').value || '').trim();
      const birth = (s.ov.querySelector('#pfBirth').value || '').trim();
      const msg = s.ov.querySelector('#pfMsg');
      if (name.length < 2) { msg.textContent = '❌ اكتب اسمك الظاهر'; return; }
      if (birth && !/^\d{4}-\d{2}-\d{2}$/.test(birth)) { msg.textContent = '❌ تاريخ الميلاد غير صحيح — الصيغة YYYY-MM-DD'; return; }
      msg.textContent = '⏳ جارٍ الحفظ…';
      try {
        const fd = new FormData(); fd.append('phone', phone); fd.append('name', name); fd.append('bio', bio);
        if (pfGender) fd.append('gender', pfGender);
        fd.append('birthdate', birth); fd.append('show_phone', String(pfShowPhone)); fd.append('show_birthdate', String(pfShowBirth));
        if (avatarFile) fd.append('avatar', avatarFile);
        if (avatarData) fd.append('avatar_data', avatarData);
        if (removeAvatar) fd.append('remove_avatar', '1');
        const d = await api('users/profile', { body: fd });
        PROFILE = d.profile || PROFILE; SOC.set(phone, name);
        // 🖼️ نُثبّت الصورة محلياً عند نجاح الحفظ، ونمسحها فقط عند الحذف الصريح (طلب المستخدم) — لا نمسحها أبداً بسبب ردٍّ فارغ عابر
        try { const fid = (PROFILE && PROFILE.avatar_fid) || ''; if (fid) localStorage.setItem(LS_AV, fid); else if (removeAvatar) localStorage.removeItem(LS_AV); } catch (e) { }
        paintUserBtn();
        toast('✅ تم حفظ حسابك بنجاح'); s.close();
      } catch (e) { msg.textContent = '⚠️ ' + (e.message || 'تعذّر الحفظ'); }
    };
    s.ov.querySelector('#pfLogout').onclick = () => { s.close(); SOC.logout(); };   // 🚪 تسجيل الخروج / تبديل الحساب
  };

  // 💸 نافذة إرسال رصيد Go إلى صديق (اختيار صديق من القائمة أو بالاسم + المبلغ + تأكيد)
  SOC.transferGo = async function (me, balance, onDone) {
    if (!me) { me = SOC.phone(); }
    if (!me) return;
    let friends = [];
    try { const d = await api('friends?phone=' + encodeURIComponent(me)); friends = d.friends || []; } catch (e) { }
    const s = sheet('💸 إرسال رصيد Go إلى صديق', `
      <div class="soc-wallet"><span style="font-size:12.5px;color:#cfe6dc">💰 رصيدك الحالي</span><b id="trBal">${Number(balance) || 0} دج</b></div>
      <label style="font-size:12px;color:#9aa8a0">👥 اختر الصديق *</label>
      <select class="soc-field" id="trTo" style="direction:rtl">
        <option value="">— اختر من قائمة أصدقائك —</option>
        ${friends.map(f => `<option value="${esc(f.phone)}">${esc(f.name || 'صديق')} · ${esc(f.masked || '')}</option>`).join('')}
      </select>
      <div style="font-size:11.5px;color:#9aa8a0;text-align:center;margin:2px 0">أو اكتب اسم الصديق للحساب غير الموجود في القائمة:</div>
      <input class="soc-field" id="trName" maxlength="60" placeholder="اسم الصديق">
      <label style="font-size:12px;color:#9aa8a0">💵 المبلغ (دج) *</label>
      <input class="soc-field" id="trAmt" type="number" min="1" max="1000000" inputmode="numeric" placeholder="مثال: 500" style="direction:ltr;text-align:center">
      <label style="font-size:12px;color:#9aa8a0">📝 ملاحظة (اختياري)</label>
      <input class="soc-field" id="trNote" maxlength="120" placeholder="سبب التحويل…">
      <div id="trMsg" style="font-size:12.5px;color:#f87171;min-height:16px;margin:6px 0"></div>
      <button class="soc-prime" type="button" id="trOk">✅ تأكيد التحويل</button>`);
    const amtEl = s.ov.querySelector('#trAmt');
    s.ov.querySelector('#trOk').onclick = async () => {
      const toPhone = (s.ov.querySelector('#trTo').value || '').trim();
      const toName = (s.ov.querySelector('#trName').value || '').trim();
      const amt = Math.floor(Number(amtEl.value) || 0);
      const note = (s.ov.querySelector('#trNote').value || '').trim();
      const msg = s.ov.querySelector('#trMsg');
      if (!toPhone && toName.length < 2) { msg.textContent = '❌ اختر صديقاً من القائمة أو اكتب اسمه'; return; }
      if (!(amt > 0)) { msg.textContent = '❌ اكتب مبلغاً صحيحاً بالدج'; return; }
      const ok = s.ov.querySelector('#trOk'); ok.disabled = true; ok.textContent = '⏳ جارٍ التحويل…';
      try {
        const payload = { from_phone: me, amount: amt, note };
        if (toPhone) payload.to_phone = toPhone; else payload.to_name = toName;
        const d = await api('users/transfer-balance', { json: payload });
        const bal = s.ov.querySelector('#trBal'); if (bal) bal.textContent = (Number(d.balance) || 0) + ' دج';
        toast(`✅ تم تحويل ${d.amount} دج إلى ${d.to_masked || 'صديقك'} — رصيدك: ${d.balance} دج`);
        if (onDone) onDone();
        s.close();
      } catch (e) { msg.textContent = '⚠️ ' + (e.message || 'تعذّر التحويل'); ok.disabled = false; ok.textContent = '✅ تأكيد التحويل'; }
    };
  };

  // 👥 نافذة تواصل الأصدقاء والرسائل — الترتيب: 🟢 أونلاين + قروب ← 👥 مستخدمون فاتحون ← 📥/📤 الطلبات ← 💬 سجل المحادثات
  SOC.openFriends = async function () {
    const ph0 = SOC.phone();
    if (!ph0) { await SOC.ensurePhone({ title: '👥 تواصل الأصدقاء', note: 'أدخل رقمك للبحث عن أصدقائك وتبادل الرسائل داخل التطبيق بأمان.' }); }
    const phone = SOC.phone(); if (!phone) return;
    const s = sheet('💬 تواصل الأصدقاء والرسائل', `<div id="frBody"><div class="soc-empty">⏳ جارٍ التحميل…</div></div>`);
    let DISC = null;
    async function render() {
      await SOC.refreshFriends();
      const body = s.ov.querySelector('#frBody'); if (!body) return;
      const fr = FRIENDS.friends || [], inc = FRIENDS.incoming || [], out = FRIENDS.outgoing || [], bl = FRIENDS.blocked || [];
      // 💬 سجل المحادثات الخاصة والجماعية (الأحدث أولاً)
      let th = { threads: [] }, gr = { groups: [] };
      try { th = await api('messages/threads?phone=' + encodeURIComponent(phone)); } catch (e) { }
      try { gr = await api('friends/groups?phone=' + encodeURIComponent(phone)); } catch (e) { }
      const convo = (th.threads || []).map(t => ({ kind: 'dm', at: t.last_at || 0, t }))
        .concat((gr.groups || []).map(g => ({ kind: 'grp', at: g.last_at || 0, g })))
        .sort((a, b) => (b.at || 0) - (a.at || 0));
      const convoHTML = convo.map(row => {
        if (row.kind === 'grp') {
          const g = row.g;
          return `<div class="soc-u" data-grp="${g.id}"><div class="soc-u-av">👥</div>
            <div class="soc-u-main"><div class="soc-u-nm">${esc(g.name || 'مجموعة')} <span style="font-size:11px;color:#9aa8a0">(${g.member_count || 0} أعضاء)</span></div>
            <div class="soc-u-sub">${g.last_body ? (g.last_from ? esc(g.last_from) + ': ' : '') + esc(g.last_body) : '👥 مجموعة جماعية'}</div></div>
            <div class="soc-u-act">${g.unread ? `<span class="soc-fr-un" style="position:static">${g.unread}</span>` : ''}</div></div>`;
        }
        const t = row.t, o = t.other_info || {};
        const av = o.official ? '👑' : userAvatarHTML(o.avatar_fid, '👤');
        return `<div class="soc-u ${o.official ? 'soc-th-off' : ''}" data-thphone="${esc(t.other)}">
          <div class="soc-u-av">${av}</div>
          <div class="soc-u-main"><div class="soc-u-nm">${esc(o.name || 'مستخدم')} ${o.official ? '<span class="soc-ver">✔️ موثّق</span>' : ''} ${(o.online && !o.official) ? '<span style="color:#22c55e;font-size:11px">🟢</span>' : ''} ${t.pinned ? '<span style="font-size:10px;color:#f5d76e">📌</span>' : ''}</div>
            <div class="soc-u-sub">${esc((t.last_mine ? 'أنت: ' : '') + chatPreview(t.last_kind, t.last_body))}</div></div>
          <div class="soc-u-act">${t.unread ? `<span class="soc-fr-un" style="position:static">${t.unread}</span>` : ''}</div></div>`;
      }).join('');
      // 1) شريط الأصدقاء المتصلين الآن + زرّ 👥 إنشاء قروب
      const onlineFr = fr.filter(f => f.online);
      const barList = onlineFr.length ? onlineFr : fr;
      let barHTML = barList.map(f => `<button class="soc-fr" type="button" data-fphone="${esc(f.phone)}">
          <div class="soc-fr-av">${userAvatarHTML(f.avatar_fid, '👤')}<span class="soc-fr-dot${f.online ? ' on' : ''}"></span>${f.unread ? `<span class="soc-fr-un">${f.unread}</span>` : ''}</div>
          <div class="soc-fr-name">${esc(f.name || 'صديق')}</div>
          <div class="soc-fr-onl">${f.online ? '🟢 أونلاين' : ''}${f.playing && !f.playing_private ? `<button type="button" class="soc-playlive" data-livegame="${esc(f.playing)}" data-liveroom="${num0(f.room_no)}" data-livearena="${f.playing_arena ? '1' : '0'}">يلعب ${esc((GAMES[f.playing] && GAMES[f.playing].name) || 'لعبة')} الآن</button>` : ''}</div>
        </button>`).join('');
      if (fr.length) barHTML = `<button class="soc-fr" type="button" id="frNewGroup"><div class="soc-fr-av" style="border-style:dashed;color:#f5d76e;font-size:26px">👥</div><div class="soc-fr-name">إنشاء قروب</div><div class="soc-fr-onl" style="color:#f5d76e">➕ مع الأصدقاء</div></button>` + barHTML;
      else barHTML = '<div class="soc-empty" style="padding:8px">لا أصدقاء بعد — أرسل ➕ إضافة من الشريط أدناه.</div>';
      // 🎮 أصدقاء يلعبون الآن داخل Theniet Games + زرّ 👁️ مشاهدة اللعب الحيّة
      const playFr = fr.filter(f => f.playing && !f.playing_private);
      const liveHTML = playFr.length ? `<div style="font-weight:800;color:#f5d76e;font-size:13px;margin:8px 0 2px">🎮 أصدقاؤك يلعبون الآن</div>
        <div class="soc-live-row">` + playFr.map(f => {
        const g = GAMES[f.playing] || { icon: '🎮', name: 'لعبة' };
        return `<div class="soc-live-badge">${gicon('hall', 13)} <b>${esc(f.name || 'صديق')}</b> · ${gameIco(f.playing, 15)} ${esc(g.name)}<button type="button" data-watch="${esc(f.phone)}" data-wgame="${esc(f.playing)}" data-wroom="${num0(f.room_no)}">${gicon('eye', 12)} شاهد اللعب</button></div>`;
      }).join('') + `</div>` : '';
      // 3) 📥 الواردة + 📤 المرسلة
      const incHTML = inc.length ? inc.map(r => `<div class="soc-req">
          <div class="soc-req-av" data-frfile="${esc(r.phone)}">${userAvatarHTML(r.avatar_fid, '👤')}</div>
          <div class="soc-req-main"><div class="soc-req-nm">${esc(r.name || 'مستخدم')}</div><div class="soc-req-sub">${esc(r.masked || 'طلب صداقة جديد')}</div></div>
          <div class="soc-req-acts"><button class="soc-big ok" type="button" data-acc="${esc(r.phone)}">تأكيد</button><button class="soc-big no" type="button" data-rej="${esc(r.phone)}">حذف</button></div>
        </div>`).join('') : '<div class="soc-empty" style="padding:8px">لا طلبات واردة.</div>';
      const outHTML = out.length ? out.map(r => userRow(r, `<span style="font-size:11.5px;color:#9aa8a0">⏳ في انتظار القبول</span><button class="soc-mini no" type="button" data-cancel="${esc(r.phone)}">↩️ إلغاء</button><button class="soc-mini block" type="button" data-blk="${esc(r.phone)}">🚫 حظر</button>`)).join('') : '<div class="soc-empty" style="padding:8px">لا طلبات مرسلة.</div>';
      const blHTML = bl.length ? bl.map(r => userRow(r, `<button class="soc-mini" type="button" data-ublk="${esc(r.phone)}">↩️ إلغاء الحظر</button>`)).join('') : '<div class="soc-empty" style="padding:8px">لا مستخدمين محظورين.</div>';
      body.innerHTML = `
        <div class="soc-appbar">
          <div class="ttl">${UI_ICO.people}<span>الأصدقاء<small>أصدقاء · اقتراحات · طلبات الصداقة</small></span></div>
          <button class="soc-iconbtn sp" type="button" id="frSearchBtn" title="بحث">${UI_ICO.search}</button>
        </div>
        <div class="soc-caps">
          <button type="button" data-fcap="on" class="on">🟢 أصدقاء متصلون الآن <span class="c">${onlineFr.length || fr.length}</span></button>
          <button type="button" data-fcap="sug">الاقتراحات</button>
          <button type="button" data-fcap="mine">أصدقاؤك <span class="c">${fr.length}</span></button>
        </div>
        <div class="soc-appbar" style="padding:8px 2px 2px">
          <div class="ttl" style="font-size:15px">${UI_ICO.plus}<span>طلبات الصداقة <span style="color:#ef4444">${inc.length}</span></span></div>
        </div>
        <div>${incHTML}</div>
        <div data-fpane="on">
          <div class="soc-fr-bar">${barHTML}</div>
          ${liveHTML}
        </div>
        <div data-fpane="sug" class="hide">
          <div style="font-weight:800;color:#f5d76e;font-size:13px;margin:8px 0 4px">👥 مستخدمون فاتحون حسابات في المنصة <span style="font-weight:600;color:#9aa8a0;font-size:11px">(أشخاص لا تعرفهم بعد — أرسل لهم إضافة)</span></div>
          <div class="soc-fr-bar" id="frDisc"><div class="soc-empty" style="padding:8px">⏳…</div></div>
        </div>
        <div data-fpane="mine" class="hide">
          <div style="font-weight:800;color:#f5d76e;font-size:13px;margin:8px 0 4px">👥 أصدقاؤك</div>
          <div>${fr.length ? fr.map(f => `<div class="soc-u" data-fphone="${esc(f.phone)}" style="cursor:pointer"><div class="soc-u-av">${userAvatarHTML(f.avatar_fid, '👤')}</div><div class="soc-u-main"><div class="soc-u-nm">${esc(f.name || 'صديق')} ${f.online ? '<span style="color:#22c55e;font-size:11px">🟢</span>' : ''}${f.playing && !f.playing_private ? ` <button type="button" class="soc-playlive" data-livegame="${esc(f.playing)}" data-liveroom="${num0(f.room_no)}" data-livearena="${f.playing_arena ? '1' : '0'}">يلعب ${esc((GAMES[f.playing] && GAMES[f.playing].name) || 'لعبة')} الآن</button>` : ''}</div><div class="soc-u-sub">${f.unread ? (f.unread + ' رسالة جديدة') : 'اضغط للمحادثة'}</div></div></div>`).join('') : '<div class="soc-empty" style="padding:8px">لا أصدقاء بعد.</div>'}</div>
        </div>
        <button type="button" class="soc-hall-btn" id="frHall">${gicon('hall', 18)} صالة الألعاب — لودو · 8 بول · أونو · جاكارو</button>
        <div style="font-weight:800;color:#f5d76e;font-size:13px;margin:14px 0 2px">💬 سجل المحادثات (خاصة وجماعية) — الأحدث أولاً</div>
        <div>${convoHTML || '<div class="soc-empty" style="padding:8px">لا محادثات بعد — ابدأ مع صديق 💬</div>'}</div>
        <details style="margin-top:14px"><summary style="cursor:pointer;color:#9aa8a0;font-size:12.5px;font-weight:700">🔍 البحث بالاسم · 📤 المرسلة · 🚫 المحظورون</summary>
          <input class="soc-field" id="frQ" maxlength="60" placeholder="🔍 ابحث عن مستخدم بالاسم الظاهر…" style="margin-top:8px">
          <div id="frResults"></div>
          <div style="font-weight:800;color:#f5d76e;font-size:12.5px;margin:10px 0 2px">📤 شكون بعثتلو إضافة (طلبات مرسلة)</div>
          <div>${outHTML}</div>
          <div style="font-weight:800;color:#f5d76e;font-size:12.5px;margin:10px 0 2px">🚫 المحظورون</div>
          <div>${blHTML}</div>
        </details>`;
      // ربط الأحداث
      const goPane = name => {
        body.querySelectorAll('[data-fcap]').forEach(x => x.classList.toggle('on', x.dataset.fcap === name));
        body.querySelectorAll('[data-fpane]').forEach(p => p.classList.toggle('hide', p.dataset.fpane !== name));
        if (name === 'sug') loadDiscover();
      };
      body.querySelectorAll('[data-fcap]').forEach(b => b.onclick = () => goPane(b.dataset.fcap));
      const frSearchBtn = body.querySelector('#frSearchBtn'); if (frSearchBtn) frSearchBtn.onclick = () => { const det = body.querySelector('details'); if (det) det.open = true; const qi = body.querySelector('#frQ'); if (qi) qi.focus(); };
      body.querySelectorAll('.soc-fr').forEach(b => b.onclick = e => { if (e.target.closest('.soc-playlive')) return; if (b.dataset.fphone) { s.close(); SOC.openChat(b.dataset.fphone); } });
      body.querySelectorAll('.soc-playlive').forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); s.close(); SOC.joinPublicLive({ game: b.dataset.livegame, room_no: num0(b.dataset.liveroom), arena: b.dataset.livearena === '1' }); });
      const ng = body.querySelector('#frNewGroup'); if (ng) ng.onclick = () => openNewGroup();
      const hb = body.querySelector('#frHall'); if (hb) hb.onclick = () => { s.close(); SOC._gameCtx = null; SOC.openHall(); };
      body.querySelectorAll('[data-grp]').forEach(el => el.onclick = () => { s.close(); SOC.openGroupChat(Number(el.dataset.grp)); });
      body.querySelectorAll('[data-thphone]').forEach(el => el.onclick = () => { s.close(); SOC.openChat(el.dataset.thphone); });
      body.querySelectorAll('.soc-u[data-fphone]').forEach(el => el.onclick = () => { s.close(); SOC.openChat(el.dataset.fphone); });
      body.querySelectorAll('[data-frfile]').forEach(b => b.onclick = () => SOC.openUserFile(b.dataset.frfile));
      body.querySelectorAll('[data-watch]').forEach(b => b.onclick = () => { s.close(); SOC.spectateGame(b.dataset.wgame, num0(b.dataset.wroom)); });
      body.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => respond(b.dataset.acc, 'accept'));
      body.querySelectorAll('[data-rej]').forEach(b => b.onclick = () => respond(b.dataset.rej, 'reject'));
      body.querySelectorAll('[data-blk]').forEach(b => b.onclick = () => doBlock(b.dataset.blk, render));
      body.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => cancelReq(b.dataset.cancel));
      body.querySelectorAll('[data-ublk]').forEach(b => b.onclick = () => doUnblock(b.dataset.ublk, render));
      loadDiscover();
      const q = body.querySelector('#frQ'); if (q) { let tmr = null; q.oninput = () => { clearTimeout(tmr); tmr = setTimeout(doSearch, 350); }; }
    }
    // 2) الشريط الأفقي: مستخدمون فاتحون حسابات (غير مضافين) + ➕ إضافة صديق
    async function loadDiscover() {
      const box = s.ov.querySelector('#frDisc'); if (!box) return;
      if (!DISC) { box.innerHTML = '<div class="soc-empty" style="padding:8px">⏳…</div>'; try { const d = await api('users/discover?me=' + encodeURIComponent(phone)); DISC = d.users || []; } catch (e) { box.innerHTML = `<div class="soc-empty" style="padding:8px">⚠️ ${esc(e.message)}</div>`; return; } }
      const list = DISC.filter(u => u.rel === 'none');
      if (!list.length) { box.innerHTML = '<div class="soc-empty" style="padding:8px">لا مستخدمين جدد حالياً — عُد لاحقاً.</div>'; return; }
      box.innerHTML = list.map(u => `<div class="soc-fr soc-disc">
        <div class="soc-fr-av" data-file="${esc(u.phone)}">${userAvatarHTML(u.avatar_fid, '👤')}<span class="soc-fr-dot${u.online ? ' on' : ''}"></span></div>
        <div class="soc-fr-name">${esc(u.name || 'مستخدم')}</div>
        <button class="soc-mini" type="button" data-add="${esc(u.phone)}" style="margin-top:4px">➕ إضافة صديق</button>
        <button class="soc-mini gift" type="button" data-gift="${esc(u.phone)}" data-gname="${esc(u.name || '')}" title="🎁 أرسل هدية" style="margin-top:4px">🎁 هدية</button></div>`).join('');
      box.querySelectorAll('[data-add]').forEach(b => b.onclick = () => sendReq(b.dataset.add));
      box.querySelectorAll('[data-gift]').forEach(b => b.onclick = () => SOC.giftToUser(b.dataset.gift, b.dataset.gname));
      box.querySelectorAll('.soc-disc .soc-fr-av[data-file]').forEach(b => b.onclick = () => SOC.openUserFile(b.dataset.file));
    }
    // 👥 نافذة إنشاء قروب مع الأصدقاء
    function openNewGroup() {
      const fr = FRIENDS.friends || [];
      const gs = sheet('👥 إنشاء قروب مع الأصدقاء', `
        <label style="font-size:12px;color:#9aa8a0">👥 اسم القروب</label>
        <input class="soc-field" id="ngName" maxlength="60" placeholder="مثال: أصدقاء الحي">
        <label style="font-size:12px;color:#9aa8a0">➕ اختر الأصدقاء</label>
        <div>${fr.length ? fr.map(f => `<label class="soc-u" style="cursor:pointer;gap:8px"><input type="checkbox" value="${esc(f.phone)}" data-ngm style="width:20px;height:20px;flex:0 0 auto"><div class="soc-u-av">${userAvatarHTML(f.avatar_fid, '👤')}</div><div class="soc-u-main"><div class="soc-u-nm">${esc(f.name || 'صديق')}</div><div class="soc-u-sub">${f.online ? '🟢 أونلاين' : '⚪ غير متصل'}</div></div></label>`).join('') : '<div class="soc-empty">لا أصدقاء لإضافتهم.</div>'}</div>
        <div id="ngMsg" style="font-size:12.5px;color:#f87171;min-height:16px;margin:6px 0"></div>
        <button class="soc-prime" type="button" id="ngOk">👥 إنشاء القروب</button>`);
      gs.ov.querySelector('#ngOk').onclick = async () => {
        const name = (gs.ov.querySelector('#ngName').value || '').trim();
        const members = [...gs.ov.querySelectorAll('[data-ngm]:checked')].map(x => x.value);
        const msg = gs.ov.querySelector('#ngMsg');
        if (!name) { msg.textContent = '❌ اكتب اسم القروب'; return; }
        if (!members.length) { msg.textContent = '❌ اختر صديقاً واحداً على الأقل'; return; }
        msg.textContent = '⏳ جارٍ الإنشاء…';
        try { const d = await api('friends/groups/create', { json: { phone, name, members } }); toast('✅ تم إنشاء القروب'); gs.close(); render(); if (d.id) SOC.openGroupChat(d.id); }
        catch (e) { msg.textContent = '⚠️ ' + (e.message || 'تعذّر الإنشاء'); }
      };
    }
    async function doSearch() {
      const body = s.ov.querySelector('#frBody'); if (!body) return;
      const qEl = body.querySelector('#frQ'); if (!qEl) return;
      const q = (qEl.value || '').trim();
      const res = body.querySelector('#frResults'); if (!res) return;
      if (q.length < 2) { res.innerHTML = '<div class="soc-empty" style="padding:8px">اكتب حرفين على الأقل للبحث.</div>'; return; }
      res.innerHTML = '<div class="soc-empty" style="padding:8px">⏳ جارٍ البحث…</div>';
      try {
        const d = await api('users/search?me=' + encodeURIComponent(phone) + '&q=' + encodeURIComponent(q));
        const users = d.users || [];
        if (!users.length) { res.innerHTML = '<div class="soc-empty" style="padding:8px">لا نتائج بهذا الاسم.</div>'; return; }
        res.innerHTML = users.map(u => {
          let act = '';
          if (u.rel === 'friends') act = `<button class="soc-mini ok" type="button" data-chat="${esc(u.phone)}">💬 محادثة</button>`;
          else if (u.rel === 'pending_out') act = '<span style="font-size:11.5px;color:#9aa8a0">⏳ طلب مُرسَل</span>';
          else if (u.rel === 'pending_in') act = `<button class="soc-mini ok" type="button" data-acc="${esc(u.phone)}">✅ قبول</button>`;
          else if (u.rel === 'blocked') act = '<span style="font-size:11.5px;color:#fca5a5">🚫 محظور</span>';
          else act = `<button class="soc-mini" type="button" data-add="${esc(u.phone)}">➕ إضافة</button>`;
          return userRow(u, act + `<button class="soc-mini gift" type="button" data-gift="${esc(u.phone)}" data-gname="${esc(u.name || '')}" title="🎁 أرسل هدية">🎁</button><button class="soc-mini" type="button" data-file="${esc(u.phone)}">👤 ملف</button>`);
        }).join('');
        res.querySelectorAll('[data-add]').forEach(b => b.onclick = () => sendReq(b.dataset.add));
        res.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => respond(b.dataset.acc, 'accept'));
        res.querySelectorAll('[data-chat]').forEach(b => b.onclick = () => { s.close(); SOC.openChat(b.dataset.chat); });
        res.querySelectorAll('[data-gift]').forEach(b => b.onclick = () => SOC.giftToUser(b.dataset.gift, b.dataset.gname));
        res.querySelectorAll('[data-file]').forEach(b => b.onclick = () => SOC.openUserFile(b.dataset.file));
      } catch (e) { res.innerHTML = `<div class="soc-empty" style="padding:8px">⚠️ ${esc(e.message)}</div>`; }
    }
    async function sendReq(to, after) {
      try { const d = await api('friends/request', { json: { from_phone: phone, to_phone: to } }); toast(d.status === 'friends' ? '✅ أصبحتما صديقين' : '📨 أُرسل طلب الإضافة'); DISC = null; if (after) after(); render(); }
      catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإرسال')); }
    }
    async function cancelReq(to) {
      try { await api('friends/respond', { json: { phone, from_phone: to, action: 'cancel' } }); toast('↩️ تم إلغاء الطلب'); render(); }
      catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإلغاء')); }
    }
    async function respond(from, action) {
      try { await api('friends/respond', { json: { phone, from_phone: from, action } }); toast(action === 'accept' ? '✅ تم القبول' : action === 'reject' ? 'تم الرفض' : '🚫 تم الحظر'); render(); }
      catch (e) { toast('⚠️ ' + (e.message || 'تعذّر التنفيذ')); }
    }
    async function doBlock(target, after) {
      try { await api('friends/block', { json: { phone, target } }); toast('🚫 تم حظر المستخدم'); if (after) after(); }
      catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الحظر')); }
    }
    async function doUnblock(target, after) {
      try { await api('friends/unblock', { json: { phone, target } }); toast('↩️ أُلغي الحظر'); if (after) after(); }
      catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإلغاء')); }
    }
    render();
  };
  function userRow(u, actions) {
    return `<div class="soc-u">
      <div class="soc-u-av">${userAvatarHTML(u.avatar_fid, '👤')}</div>
      <div class="soc-u-main"><div class="soc-u-nm">${esc(u.name || 'مستخدم')} ${u.online ? '<span style="color:#22c55e;font-size:11px">🟢</span>' : ''}</div>
        <div class="soc-u-sub">${esc(u.masked || '')}${u.bio ? ' · ' + esc(u.bio) : ''}</div></div>
      <div class="soc-u-act">${actions || ''}</div>
    </div>`;
  }

  function memberBadge(card) {
    if (!card || !card.created_at) return 'عضو في ثنية الحد';
    if (card.is_new) return 'عضو جديد';
    const d = Number(card.days) || 0;
    if (d < 30) return 'عضو منذ ' + d + ' يوم';
    const m = Math.floor(d / 30);
    if (m < 12) return 'عضو منذ ' + m + (m === 1 ? ' شهر' : ' أشهر');
    const y = Math.floor(m / 12);
    return 'عضو منذ ' + y + (y === 1 ? ' سنة' : ' سنوات');
  }
  function lastSeenLabel(card) {
    if (card && card.online) return '🟢 متصل الآن';
    if (!card || !card.last_seen) return 'آخر ظهور غير معروف';
    const m = Math.max(0, Math.floor(Date.now() / 1000 - card.last_seen));
    if (m < 60) return 'آخر ظهور الآن';
    if (m < 3600) return 'آخر ظهور منذ ' + Math.floor(m / 60) + ' دقيقة';
    if (m < 86400) return 'آخر ظهور منذ ' + Math.floor(m / 3600) + ' ساعة';
    return 'آخر ظهور منذ ' + Math.floor(m / 86400) + ' يوم';
  }
  function waLinkOf(phone) {
    const d = String(phone || '').replace(/\D/g, '');
    const intl = d.indexOf('0') === 0 ? '213' + d.slice(1) : d;
    return 'https://wa.me/' + intl;
  }

  // 👤 ملف شخصي متطور: عضوية + آخر ظهور + إحصائيات + هاتف + غرفة + منشورات
  SOC.openUserFile = async function (phone) {
    if (!phone) return;
    const me = SOC.phone();
    const mine = !!(me && me === phone);
    let u = null, rel = mine ? 'self' : 'none', card = null, gp = null;
    try { const d = await api('users/profile?phone=' + encodeURIComponent(phone) + '&me=' + encodeURIComponent(me || '')); u = d.profile || null; } catch (e) { }
    try { card = await api('users/card?phone=' + encodeURIComponent(phone) + '&me=' + encodeURIComponent(me || '')); if (card && card.rel) rel = card.rel; } catch (e) { }
    if (me && !mine) { try { const d = await api('friends/chat/messages?phone=' + encodeURIComponent(me) + '&with=' + encodeURIComponent(phone)); if (d.other) { u = Object.assign({}, u, d.other); } if (d.rel) rel = d.rel; } catch (e) { } }
    const nm = (u && u.name) || 'مستخدم';
    const privileged = !!(u && u.admin) || mine;
    const realPhone = privileged ? ((u && u.phone) || phone) : ((u && u.phone_visible && u.phone) ? u.phone : '');
    try { gp = await fetchGameProfile(phone); } catch (e) { }
    const lvl = gp && gp.enabled !== false ? (num0(gp.level) || 1) : '—';
    const letter = esc((nm.trim()[0]) || '؟');
    const av = (u && u.avatar_fid) ? userAvatarHTML(u.avatar_fid, letter) : letter;
    const acts = mine
      ? `<button class="soc-mini ok" type="button" id="ufEdit">✏️ تعديل الحساب</button>`
      : `${rel === 'friends' ? `<button class="soc-mini ok" type="button" id="ufChat">✉️ مراسلة</button>` : rel === 'pending_out' ? '<span style="font-size:12px;color:#9aa8a0">⏳ طلب مُرسَل</span>' : rel === 'blocked' ? '<span style="font-size:12px;color:#fca5a5">🚫 محظور</span>' : `<button class="soc-mini" type="button" id="ufAdd">➕ إضافة صديق</button>`}
        <button class="soc-mini gift" type="button" id="ufGift">🎁 إرسال هدية</button>`;
    const phoneCard = realPhone ? `<div class="soc-prof-post" style="text-align:center">
        <div style="font-weight:800;color:#f5d76e">📞 ${esc(realPhone)}</div>
        <div class="soc-u-act" style="justify-content:center;margin-top:8px">
          <a class="soc-mini ok" href="tel:${esc(realPhone)}">📞 اتصال</a>
          <a class="soc-mini ok" href="${esc(waLinkOf(realPhone))}" target="_blank" rel="noopener">💬 واتساب</a>
        </div></div>` : '';
    const s = sheet(mine ? '👤 ملفي الشخصي' : '👤 ملف العضو', `
      <div class="soc-prof">
        <div class="av">${av}</div>
        <h4>${esc(nm)}</h4>
        ${card && card.playing && !card.playing.priv ? `<button type="button" class="soc-playlive" id="ufPlayLive">يلعب ${esc((GAMES[card.playing.game] && GAMES[card.playing.game].name) || 'لعبة')} الآن</button>` : ''}
        <div><span class="badge">${esc(memberBadge(card))}</span></div>
        <div class="seen">${esc(lastSeenLabel(card))}</div>
        ${u && u.bio ? `<div style="font-size:12.5px;color:#cfe6dc;margin-top:8px">${esc(u.bio)}</div>` : ''}
      </div>
      <div class="soc-prof-stats">
        <div><b>${card ? (card.friends || 0) : 0}</b><small>الأصدقاء</small></div>
        <div><b>${card ? (card.posts || 0) : 0}</b><small>المنشورات</small></div>
        <div><b>⭐ ${esc(String(lvl))} · 🎁 ${card ? (card.gifts || 0) : 0}</b><small>المستوى والهدايا</small></div>
      </div>
      ${phoneCard}
      <div class="soc-u-act" style="justify-content:center;margin:10px 0">${acts}</div>
      <div class="soc-prof-tabs"><button type="button" class="on" data-pt="room">🎙️ غرفته الصوتية</button><button type="button" data-pt="posts">🧱 منشوراته</button></div>
      <div id="ufRoom"></div>
      <div id="ufPosts" class="hide"></div>
      ${mine ? '' : `<div style="font-weight:800;color:#f5d76e;font-size:13px;margin:12px 0 6px">🛡️ الحماية الفورية</div>
      <div class="soc-u-act">
        <button class="soc-mini block" type="button" id="ufBlock">🚫 حظر المستخدم</button>
        <button class="soc-mini no" type="button" id="ufReport">🛡️ إرسال شكوى للإدارة</button>
      </div>`}`);
    const roomBox = s.ov.querySelector('#ufRoom'), postsBox = s.ov.querySelector('#ufPosts');
    if (card && card.room) {
      roomBox.innerHTML = `<div class="soc-prof-post"><b style="color:#f5d76e">${esc(card.room.name || 'غرفة صوتية')}</b>
        <div style="font-size:12px;color:#9aa8a0;margin-top:4px">${card.room.is_private ? '🔒 غرفة بكلمة سرّ' : '🌍 غرفة مفتوحة'}</div>
        <button class="soc-prime" type="button" id="ufLive" style="margin-top:8px">🔴 دخول الغرفة الآن LIVE</button></div>`;
      roomBox.querySelector('#ufLive').onclick = () => { s.close(); SOC.voiceEnter(card.room.id); };
    } else roomBox.innerHTML = '<div class="soc-empty" style="padding:10px">لا توجد غرفة صوتية مفتوحة الآن.</div>';
    postsBox.innerHTML = '<div class="soc-empty" style="padding:10px">⏳ جارٍ تحميل المنشورات…</div>';
    loadPosts(me, phone, false, '').then(posts => {
      postsBox.innerHTML = posts.length ? posts.map(p => { const src = (p.images && p.images[0]) ? fbSrc(p.images[0]) : (p.photo ? postMedia(p.photo) : ''); return `<div class="soc-prof-post"><div style="font-size:11px;color:#9aa8a0">${relTime(p.created_at)}${p.is_sale ? ' · 🏷️ إعلان بيع' : ''}</div><div>${esc(p.body || '')}</div>${src ? `<img src="${esc(src)}" alt="">` : ''}</div>`; }).join('') : '<div class="soc-empty" style="padding:10px">لا منشورات بعد.</div>';
    }).catch(e => { postsBox.innerHTML = `<div class="soc-empty">⚠️ ${esc(e.message)}</div>`; });
    s.ov.querySelectorAll('[data-pt]').forEach(b => b.onclick = () => {
      s.ov.querySelectorAll('[data-pt]').forEach(x => x.classList.toggle('on', x === b));
      roomBox.classList.toggle('hide', b.dataset.pt !== 'room');
      postsBox.classList.toggle('hide', b.dataset.pt !== 'posts');
    });
    const liveB = s.ov.querySelector('#ufPlayLive'); if (liveB) liveB.onclick = () => { s.close(); SOC.joinPublicLive(card.playing); };
    const ed = s.ov.querySelector('#ufEdit'); if (ed) ed.onclick = () => { s.close(); SOC.openProfile(); };
    const c = s.ov.querySelector('#ufChat'); if (c) c.onclick = () => { s.close(); SOC.openChat(phone); };
    const gf = s.ov.querySelector('#ufGift'); if (gf) gf.onclick = () => { s.close(); SOC.giftToUser(phone, nm); };
    const a = s.ov.querySelector('#ufAdd'); if (a) a.onclick = async () => { try { const d = await api('friends/request', { json: { from_phone: me, to_phone: phone } }); toast(d.status === 'friends' ? '✅ أصبحتما صديقين' : '📨 أُرسل الطلب'); s.close(); } catch (e) { toast('⚠️ ' + e.message); } };
    const blk = s.ov.querySelector('#ufBlock'); if (blk) blk.onclick = () => { s.close(); SOC.confirmBlock(phone, nm); };
    const rp = s.ov.querySelector('#ufReport'); if (rp) rp.onclick = () => { s.close(); SOC.openReport(phone, nm); };
  };

  // 🚫 تأكيد الحظر الفوري
  SOC.confirmBlock = function (phone, name) {
    const s = sheet('🚫 حظر المستخدم', `
      <div style="font-size:13.5px;color:#cfe6dc;line-height:1.8;margin-bottom:12px">هل تريد حظر <b style="color:#f5d76e">${esc(name || 'هذا المستخدم')}</b>؟<br>سيمنعه ذلك فوراً من مراسلتك أو إرسال طلبات إضافة لك مرة أخرى.</div>
      <button class="soc-prime" type="button" id="blkOk" style="background:linear-gradient(135deg,#ef4444,#b91c1c);color:#fff">🚫 نعم، احظر المستخدم</button>`);
    s.ov.querySelector('#blkOk').onclick = async () => {
      const me = SOC.phone(); if (!me) { s.close(); return; }
      try { await api('friends/block', { json: { phone: me, target: phone } }); toast('🚫 تم حظر المستخدم نهائياً'); s.close(); SOC.refreshFriends(); }
      catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الحظر')); }
    };
  };

  // 🛡️ نافذة إرسال شكوى للإدارة
  const REPORT_REASONS = ['إزعاج ومراسلة متكررة', 'كلام غير لائق', 'احتيال ومحاولة نصب', 'محتوى مسيء', 'حساب مزيّف'];
  SOC.openReport = function (phone, name) {
    let reason = REPORT_REASONS[0];
    const s = sheet('🛡️ شكوى للإدارة', `
      <div style="font-size:12.5px;color:#9aa8a0;margin-bottom:8px">المُشتكى منه: <b style="color:#f5d76e">${esc(name || 'مستخدم')}</b></div>
      <div style="font-size:12.5px;color:#9aa8a0">اختر سبب الشكوى:</div>
      <div class="soc-reasons">${REPORT_REASONS.map((r, i) => `<button type="button" data-r="${i}" class="${i === 0 ? 'on' : ''}">${esc(r)}</button>`).join('')}</div>
      <label style="font-size:12px;color:#9aa8a0">📝 تفاصيل إضافية (اختياري)</label>
      <textarea class="soc-field" id="rpCtx" maxlength="500" rows="3" placeholder="اشرح ما حدث ليصل البلاغ للإدارة بوضوح…" style="resize:vertical"></textarea>
      <div id="rpMsg" style="font-size:12.5px;color:#f87171;min-height:16px;margin:4px 0"></div>
      <button class="soc-prime" type="button" id="rpOk">🛡️ إرسال الشكوى للمدير العام</button>`);
    s.ov.querySelectorAll('.soc-reasons button').forEach(b => b.onclick = () => {
      s.ov.querySelectorAll('.soc-reasons button').forEach(x => x.classList.toggle('on', x === b));
      reason = REPORT_REASONS[Number(b.dataset.r)];
    });
    s.ov.querySelector('#rpOk').onclick = async () => {
      const me = SOC.phone();
      const ctx = (s.ov.querySelector('#rpCtx').value || '').trim();
      const msg = s.ov.querySelector('#rpMsg'); msg.textContent = '⏳ جارٍ الإرسال…';
      try {
        await api('users/report', { json: { reporter_phone: me, reporter_name: SOC.name(), reported_phone: phone, reported_name: name, reason, context: ctx } });
        msg.style.color = '#34d399'; msg.textContent = '✅ وصل بلاغك للإدارة — سنتّخذ الإجراء اللازم. شكراً لك.';
        toast('🛡️ تم إرسال الشكوى للإدارة'); setTimeout(() => s.close(), 1400);
      } catch (e) { msg.style.color = '#f87171'; msg.textContent = '⚠️ ' + (e.message || 'تعذّر إرسال الشكوى'); }
    };
  };

  // 💬 نافذة المحادثة الخاصة بين صديقين
  let chatPoll = null;
  SOC.openChat = async function (other) {
    const me0 = SOC.phone();
    if (!me0) { await SOC.ensurePhone({ title: '💬 المحادثة', note: 'أدخل رقمك لبدء المحادثة مع أصدقائك داخل التطبيق.' }); }
    const me = SOC.phone(); if (!me || !other) return;
    let head = null;
    const ov = document.createElement('div'); ov.className = 'soc-ov soc-dm';
    const ICO_CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="#f5d76e" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h2l1.2-1.6A1.5 1.5 0 0 1 10.9 4h2.2a1.5 1.5 0 0 1 1.2.6L15.5 6h2A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.2" r="3.2"/></svg>';
    const ICO_MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="#f5d76e" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3.5" width="6" height="10" rx="3"/><path d="M6.5 11.5a5.5 5.5 0 0 0 11 0"/><path d="M12 17v3.5"/><path d="M8.5 20.5h7"/></svg>';
    const ICO_GPS = '<svg viewBox="0 0 24 24" fill="none" stroke="#f5d76e" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s6.5-5.4 6.5-10.2A6.5 6.5 0 0 0 5.5 10.8C5.5 15.6 12 21 12 21z"/><circle cx="12" cy="10.6" r="2.2"/></svg>';
    const ICO_PAD = '<svg viewBox="0 0 24 24" fill="none" stroke="#f5d76e" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="10" rx="4"/><path d="M8 11v4M6 13h4"/><circle cx="16" cy="12" r="1"/><circle cx="18.2" cy="14.2" r="1"/></svg>';
    ov.innerHTML = `<div class="soc-chat soc-chat-dm">
      <div class="soc-chat-top">
        <button class="soc-cico" type="button" id="chBack" title="رجوع">${UI_ICO.back}</button>
        <button class="soc-chat-who" type="button" id="chWho" title="الملف الشخصي">
          <div class="soc-u-av" id="chAv">👤</div>
          <div class="soc-chat-id"><div class="soc-chat-nm" id="chNm">صديق</div><div class="soc-chat-st" id="chSt">⏳…</div></div>
        </button>
        <div class="soc-chat-side">
          <button class="soc-go-badge" type="button" id="chGoBal" title="رصيد شحن Go">رصيد Go: …</button>
          <button class="soc-cico" type="button" id="chCall" title="مكالمة صوتية مجانية"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#D4AF37" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.2 3.8c.4-.5 1.2-.6 1.8-.2l2 1.4c.6.4.8 1.2.4 1.8L10.2 9c1.3 2.4 3.4 4.5 5.8 5.8l2.2-1.2c.6-.4 1.4-.2 1.8.4l1.4 2c.4.6.3 1.4-.2 1.8l-1.5 1.2c-.7.6-1.7.8-2.6.5A16.8 16.8 0 0 1 4.5 6.9c-.3-.9-.1-1.9.5-2.6z"/></svg></button>
        </div>
      </div>
      <div class="soc-chat-body" id="chBody"><div class="soc-empty">⏳ جارٍ التحميل…</div></div>
      <div class="soc-compose">
        <button class="soc-cico" type="button" id="chPlus" title="إضافة">${UI_ICO.plus}</button>
        <input id="chIn" maxlength="1000" placeholder="اكتب رسالة...">
        <button class="soc-cico" type="button" id="chMic" title="رسالة صوتية">${ICO_MIC}</button>
        <button class="soc-chat-lux" type="button" id="chLux" title="صندوق الهدايا الكرتونية الفاخرة"><svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="chLuxG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4c2"/><stop offset="1" stop-color="#d4af37"/></linearGradient></defs><rect x="10" y="26" width="44" height="28" rx="6" fill="url(#chLuxG)" stroke="#7a5a10" stroke-width="2"/><rect x="8" y="18" width="48" height="12" rx="4" fill="#f6e27a" stroke="#7a5a10" stroke-width="2"/><rect x="29" y="18" width="6" height="36" fill="#b45309"/><path d="M32 18c-8-12-18-8-14 0 3 5 10 4 14 0zm0 0c8-12 18-8 14 0-3 5-10 4-14 0z" fill="none" stroke="#b45309" stroke-width="3"/><circle cx="46" cy="16" r="7" fill="#c41e3a"/><path d="M42 16h8M46 12v8" stroke="#fff" stroke-width="1.6"/></svg></button>
        <button class="snd" type="button" id="chSend" title="إرسال">${UI_ICO.send}</button>
        <div class="soc-pluspop hide" id="chPlusPop">
          <button type="button" id="chImg">${ICO_CAM} إرسال صورة</button>
          <button type="button" id="chLoc">${ICO_GPS} إرسال موقعي</button>
          <button type="button" id="chGameBar">${ICO_PAD} دعوة لعبة</button>
        </div>
        <div class="soc-chat-keep" hidden>
          <button type="button" id="chClose">✕</button>
          <button type="button" id="chInfo">i</button>
          <button type="button" id="chLocBar">loc</button>
          <button type="button" id="chGift">gift</button>
          <button type="button" id="chChallenge">challenge</button>
          <button type="button" id="chGames">games</button>
          <button type="button" id="chSmile">smile</button>
          <button type="button" id="chTopup">topup</button>
          <button type="button" id="chBlock">block</button>
          <button type="button" id="chReport">report</button>
        </div>
        <div class="soc-pluspop hide" id="chEmojiPop" style="min-width:210px;flex-flow:row wrap">
          ${['😀', '😂', '❤️', '👍', '🙏', '🔥', '😍', '🎉', '😢', '😮', '🌟', '☕'].map(x => `<button type="button" data-emo="${x}" style="justify-content:center;font-size:20px;padding:6px 8px;flex:0 0 auto">${x}</button>`).join('')}
        </div>
      </div>
    </div>`;
    document.body.appendChild(ov);
    let vmReset = null;   // 🎙️ إيقاف أي تسجيل صوتي جارٍ عند إغلاق المحادثة
    const close = () => { if (chatPoll) { clearInterval(chatPoll); chatPoll = null; } try { if (vmReset) vmReset(); } catch (e) { } ov.remove(); SOC.refreshFriends(); };
    ov.querySelector('#chClose').onclick = close;
    ov.querySelector('#chBack').onclick = close;
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    ov.querySelector('#chBlock').onclick = () => { close(); SOC.confirmBlock(other, (head && head.name) || 'المستخدم'); };
    ov.querySelector('#chReport').onclick = () => SOC.openReport(other, (head && head.name) || 'المستخدم');
    ov.querySelector('#chCall').onclick = () => SOC.startCall(other, { name: (head && head.name) || 'مستخدم', avatar_fid: head && head.avatar_fid });
    ov.querySelector('#chInfo').onclick = () => SOC.openUserFile(other);
    ov.querySelector('#chWho').onclick = () => SOC.openUserFile(other);
    ov.querySelector('#chGoBal').onclick = () => SOC.openTopup();
    if (isOfficialPhone(other)) { ov.querySelector('#chCall').style.display = 'none'; }
    const paintGo = bal => { const el = ov.querySelector('#chGoBal'); if (el) el.textContent = 'Go ' + (Number(bal) || 0); };
    const refreshGo = () => api('users/balance?phone=' + encodeURIComponent(me)).then(d => paintGo(d && d.balance)).catch(() => paintGo(0));
    refreshGo();
    // ➕ قائمة الإضافة · 😊 الرموز التعبيرية
    const plusPop = ov.querySelector('#chPlusPop'), emoPop = ov.querySelector('#chEmojiPop');
    ov.querySelector('#chPlus').onclick = () => { emoPop.classList.add('hide'); plusPop.classList.toggle('hide'); };
    ov.querySelector('#chSmile').onclick = () => { plusPop.classList.add('hide'); emoPop.classList.toggle('hide'); };
    ov.querySelector('#chLocBar').onclick = () => ov.querySelector('#chLoc').click();
    emoPop.querySelectorAll('[data-emo]').forEach(b => b.onclick = () => { const inp = ov.querySelector('#chIn'); inp.value = (inp.value || '') + b.dataset.emo; inp.focus(); });
    ov.addEventListener('click', e => {
      if (!e.target.closest('#chPlusPop') && !e.target.closest('#chPlus')) plusPop.classList.add('hide');
      if (!e.target.closest('#chEmojiPop') && !e.target.closest('#chSmile')) emoPop.classList.add('hide');
    });
    // 🖼️ إرسال صورة: اختيار الملف → ضغط داخل المتصفح (Canvas) → حفظ مباشر في قاعدة البيانات (Data URL)
    const chImg = ov.querySelector('#chImg');
    chImg.onclick = () => {
      plusPop.classList.add('hide');
      const fi = document.createElement('input'); fi.type = 'file'; fi.accept = 'image/*';
      fi.onchange = async () => {
        const f = fi.files && fi.files[0]; if (!f) return;
        chImg.disabled = true; toast('🖼️ جارٍ ضغط الصورة وإرسالها…');
        try {
          // 🗜️ ضغط تلقائي: أقصى بعد 550px · JPEG · جودة 0.68 → حجم أقل من 55KB يمرّ في D1 بسرعة
          const blob = await vrCompressImg(f, 550, 0.68);
          const dataUrl = await vrToDataURL(blob);
          await api('friends/chat/send', { json: { from_phone: me, to_phone: other, from_name: SOC.name() || '', kind: 'image', media_type: 'image/jpeg', media_data: dataUrl } });
          await load(true);
        } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر إرسال الصورة')); }
        finally { chImg.disabled = false; }
      };
      fi.click();
    };
    // 🎙️ رسالة صوتية: ضغطة تبدأ التسجيل · ضغطة ثانية توقف وترسل
    const chMic = ov.querySelector('#chMic');
    let vmRec = null, vmChunks = [], vmStream = null, vmT0 = 0, vmTmr = null;
    const vmStopTimer = () => { if (vmTmr) { clearInterval(vmTmr); vmTmr = null; } };
    vmReset = function () {
      try { if (vmStream) vmStream.getTracks().forEach(t => t.stop()); } catch (e) { }
      vmStream = null; vmRec = null; vmChunks = []; vmStopTimer();
      chMic.classList.remove('rec'); chMic.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#f5d76e" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3.5" width="6" height="10" rx="3"/><path d="M6.5 11.5a5.5 5.5 0 0 0 11 0"/><path d="M12 17v3.5"/><path d="M8.5 20.5h7"/></svg>';
      const inp = ov.querySelector('#chIn'); if (inp) inp.placeholder = 'اكتب رسالة...';
    };
    const vmMime = () => {
      try { const c = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']; for (const m of c) { if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) return m; } } catch (e) { }
      return '';
    };
    chMic.onclick = async () => {
      if (vmRec) { try { vmRec.stop(); } catch (e) { } return; }   // ⏹️ إيقاف وإرسال
      if (!window.MediaRecorder) { toast('🎙️ متصفّحك لا يدعم التسجيل الصوتي'); return; }
      try {
        vmStream = await micGetUserMedia();
        vmChunks = [];
        const mime = vmMime();
        // 🎙️ تسجيل خفيف: audio/webm بمعدّل بت منخفض 16000 bps → حجم أقل من 60KB
        vmRec = new MediaRecorder(vmStream, mime ? { mimeType: mime, audioBitsPerSecond: 16000 } : { audioBitsPerSecond: 16000 });
        vmRec.ondataavailable = e => { if (e.data && e.data.size) vmChunks.push(e.data); };
        vmRec.onstop = async () => {
          const blob = new Blob(vmChunks, { type: (vmRec && vmRec.mimeType) || 'audio/webm' });
          const dur = Math.round((Date.now() - vmT0) / 1000);
          vmReset();
          if (blob.size < 800 || dur < 1) { toast('🎙️ التسجيل قصير جداً'); return; }
          toast('🎙️ جارٍ إرسال الرسالة الصوتية…');
          try {
            // 📥 حفظ مباشر في قاعدة البيانات (Data URL) — بلا أي مسار رفع خارجي
            const dataUrl = await vrToDataURL(blob);
            await api('friends/chat/send', { json: { from_phone: me, to_phone: other, from_name: SOC.name() || '', kind: 'voice', media_type: blob.type || 'audio/webm', media_data: dataUrl } });
            await load(true);
          } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر إرسال الرسالة الصوتية')); }
        };
        vmRec.start();
        vmT0 = Date.now();
        chMic.classList.add('rec'); chMic.innerHTML = UI_ICO.send;
        const inp = ov.querySelector('#chIn'); if (inp) inp.placeholder = '⏺ 00:00 — اضغط الزرّ الأحمر للإرسال';
        vmTmr = setInterval(() => {
          const s = Math.floor((Date.now() - vmT0) / 1000);
          const inp2 = ov.querySelector('#chIn');
          if (inp2) inp2.placeholder = '⏺ ' + String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0') + ' — اضغط الزرّ الأحمر للإرسال';
        }, 500);
      } catch (e) { toast('⚠️ تعذّر الوصول إلى الميكروفون'); vmReset(); }
    };
    let lastId = 0;
    const luxSeen = {};
    const body = ov.querySelector('#chBody');
    // 🎴 بطاقة تعريف الصديق في وسط بداية المحادثة
    function fcHTML() { return ''; }
    function bindCard() { }
    function paintHead() {
      if (!head) return;
      ov.querySelector('#chAv').innerHTML = userAvatarHTML(head.avatar_fid, '👤');
      ov.querySelector('#chNm').textContent = head.name || 'صديق';
      const st = ov.querySelector('#chSt'); st.textContent = head.online ? '🟢 متصل الآن' : 'نشط منذ فترة'; st.classList.toggle('on', !!head.online);
    }
    function paintMsgs(list) {
      const card = fcHTML();
      if (!list.length) { body.innerHTML = card + '<div class="soc-empty">💬 لا رسائل بعد — ابدأ المحادثة!</div>'; bindCard(); return; }
      const who = m => m.mine ? 'أنا' : esc((head && head.name) || 'صديق');
      body.innerHTML = card + list.map(m => {
        // 🎁👥 رسالة تعارف من غرفة اللعب (هدية + طلب صداقة) — تبقى في صندوق الرسائل حتى لو غادر المُرسل الغرفة
        if (m.kind === 'game_social') {
          const acts = m.mine ? '' : `<div class="soc-inbox-acts"><button type="button" class="acc" data-acc="${esc(other)}">${gicon('check', 15)} قبول الصداقة</button><button type="button" class="thx" data-thx="${esc(other)}">${gicon('clap', 15)} ردّ الشكر</button></div>`;
          return `<div class="soc-msg ${m.mine ? 'me' : 'you'} soc-inbox-gift">${esc(m.body)}${acts}<small>${who(m)} · ${relTime(m.created_at)}</small></div>`;
        }
        // 🖼️🎙️ رسالة وسائط (صورة / تسجيل صوتي) — تُعرض مباشرة من مُمرّر الوسائط المخزَّن في D1
        const murl = m.media || (m.media_fid ? ('/api/friends/chat/media?fid=' + encodeURIComponent(m.media_fid)) : '');
        if (murl && (m.kind === 'image' || m.kind === 'voice')) {
          const url = murl;
          const cap = m.body ? `<div class="soc-cap">${esc(m.body)}</div>` : '';
          const inner = m.kind === 'image'
            ? `<a class="soc-img" href="${esc(url)}" target="_blank" rel="noopener"><img src="${esc(url)}" alt="صورة" loading="lazy"></a>`
            : `<div class="soc-voice">${UI_ICO.mic}<audio controls preload="none" src="${esc(url)}"></audio></div>`;
          return `<div class="soc-msg ${m.mine ? 'me' : 'you'}">${inner}${cap}<small>${who(m)} · ${relTime(m.created_at)}</small></div>`;
        }
        if (m.kind === 'location') {
          let lat = '', lng = '';
          try { const j = JSON.parse(m.body || '{}'); lat = j.lat; lng = j.lng; } catch (e) { }
          const maps = 'https://www.google.com/maps?q=' + encodeURIComponent(lat + ',' + lng);
          const embed = 'https://maps.google.com/maps?q=' + encodeURIComponent(lat + ',' + lng) + '&z=15&output=embed';
          return `<div class="soc-msg ${m.mine ? 'me' : 'you'}"><div class="soc-mapcard"><iframe title="خريطة الموقع" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="${esc(embed)}"></iframe><a href="${esc(maps)}" target="_blank" rel="noopener">فتح الموقع في خرائط جوجل (Google Maps)</a></div><small>${who(m)} · ${relTime(m.created_at)}</small></div>`;
        }
        if (m.kind === 'lux_gift' || String(m.body || '').indexOf('🎁LUX|') === 0) {
          const p = String(m.body || '').split('|');
          const key = p[1] || '', fromN = p[2] || (m.from_name || 'صديق'), giftN = p.slice(3).join('|') || 'هدية فاخرة';
          const art = key === 'lion' ? '<div style="font-size:54px;line-height:1">🦁</div>' : ((typeof VRART !== 'undefined') ? VRART.svg(key, 72) : '🎁');
          return `<div class="soc-luxcard" data-lux="${esc(String(m.id))}" data-luxkey="${esc(key)}" data-luxfrom="${esc(fromN)}"><div>${art}</div><b>${esc(fromN)}</b> أهدى <b>${esc(giftN)}</b><div class="sig">matene hamza</div><small>${who(m)} · ${relTime(m.created_at)}</small></div>`;
        }
        const g = parseGame(m.body);
        if (g) {
          const G = GAMES[g.gid] || { icon: '🎮', name: g.gid };
          if (g.kind === 'challenge') {
            const raw = String(g.text || '');
            if (raw.indexOf('A~') === 0) {
              const bits = raw.split('~');
              const roomNo = num0(bits[1]);
              const sender = bits[2] || m.from_name || 'صديقك';
              const key = bits[3] || '';
              const line = 'أرسل لك ' + sender + ' دعوة للعب ' + G.name + ' في غرفة خاصة — اضغط للانضمام';
              return `<div class="soc-chal ${m.mine ? 'me' : 'you'}"><div class="logo">${gameIco(g.gid, 46)}</div><div class="t">${esc(line)}</div><button type="button" data-aroom="${roomNo}" data-akey="${esc(key)}">اضغط للانضمام</button><div class="s">${who(m)} · ${relTime(m.created_at)}</div></div>`;
            }
            const bits = raw.split('|');
            const roomNo = num0(bits[0]);
            const sender = bits[1] || m.from_name || 'صديقك';
            const line = 'أرسل لك ' + sender + ' دعوة للعب ' + G.name + ' — اضغط للانضمام الآن';
            return `<div class="soc-chal ${m.mine ? 'me' : 'you'}"><div class="logo">${gameIco(g.gid, 46)}</div><div class="t">${esc(line)}</div><button type="button" data-chal="${esc(g.gid)}" data-croom="${roomNo}">اضغط للانضمام الآن</button><div class="s">${who(m)} · ${relTime(m.created_at)}</div></div>`;
          }
          const title = g.kind === 'result' ? ('🏆 نتيجة ' + G.name) : ('🎮 دعوة للعب ' + G.name + ' معك الآن!');
          const sub = g.text ? `<div class="s">${esc(g.text)}</div>` : '';
          return `<div class="soc-gcard ${m.mine ? 'me' : 'you'}"><div class="t">${title}</div>${sub}<button class="play" type="button" data-gplay="${esc(g.gid)}">▶️ ابدأ اللعب الآن</button><div class="s">${who(m)} · ${relTime(m.created_at)}</div></div>`;
        }
        const gc = parseGift(m.body);
        if (gc) return `<div class="soc-pgcard ${m.mine ? 'me' : 'you'}" data-gcard="${esc(gc)}" data-gmine="${m.mine ? '1' : '0'}"><div class="bd"><div class="gd">🎁 ⏳ جارٍ تحميل بطاقة الهدية…</div></div></div>`;
        return `<div class="soc-msg ${m.mine ? 'me' : 'you'}">${esc(m.body)}<small>${who(m)} · ${relTime(m.created_at)}</small></div>`;
      }).join('');
      body.querySelectorAll('[data-gplay]').forEach(b => b.onclick = () => SOC.openGame(b.dataset.gplay));
      body.querySelectorAll('[data-chal]').forEach(b => b.onclick = () => { close(); SOC.joinInvitedGame(b.dataset.chal, num0(b.dataset.croom)); });
      body.querySelectorAll('[data-aroom]').forEach(b => b.onclick = () => { close(); location.href = '/games.html?room=' + encodeURIComponent(b.dataset.aroom) + '&k=' + encodeURIComponent(b.dataset.akey || ''); });
      // 👥✅ قبول الصداقة و🙏 ردّ الشكر مباشرة من داخل صندوق الرسائل (لا تضيع أي هدية أو تواصل)
      body.querySelectorAll('[data-acc]').forEach(b => b.onclick = async () => {
        b.disabled = true;
        try { await api('friends/respond', { json: { phone: me, from_phone: b.dataset.acc, action: 'accept' } }); toast('✅ تم قبول طلب الصداقة'); await load(true); }
        catch (e) { toast('⚠️ ' + (e.message || 'تعذّر القبول')); b.disabled = false; }
      });
      body.querySelectorAll('[data-thx]').forEach(b => b.onclick = async () => {
        b.disabled = true;
        try { await api('friends/chat/send', { json: { from_phone: me, to_phone: b.dataset.thx || other, from_name: SOC.name(), text: '🙏 شكراً على هديتك! 🎁' } }); toast('💬 أُرسل ردّ الشكر'); await load(true); }
        catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإرسال')); b.disabled = false; }
      });
      bindCard();
      fillGiftCards(body);
      body.scrollTop = body.scrollHeight;
    }
    async function load(initial) {
      try {
        const d = await api('friends/chat/messages?phone=' + encodeURIComponent(me) + '&with=' + encodeURIComponent(other));
        head = d.other || head;
        // 🎮 رسائل التعارف من غرفة اللعب (هدية + طلب صداقة) تبقى مرئية حتى قبل قبول الصداقة
        if (d.rel !== 'friends' && d.rel !== 'game_social' && !d.sale_chat) { body.innerHTML = '<div class="soc-empty">🔒 المحادثة متاحة بين الأصدقاء المقبولين فقط.</div>'; return; }
        paintHead();
        const list = d.messages || [];
        const newest = list.length ? list[list.length - 1].id : 0;
        if (initial || newest !== lastId) {
          paintMsgs(list); lastId = newest;
          list.forEach(m => {
            if (m.kind !== 'lux_gift' && String(m.body || '').indexOf('🎁LUX|') !== 0) return;
            if (luxSeen[m.id]) return;
            luxSeen[m.id] = 1;
            if (!initial) SOC.playChatLuxGift(m);
          });
          refreshGo();
          if (!initial && newest > 0) { /* تنبيه فوري */ toast('💬 رسالة جديدة من ' + ((head && head.name) || 'صديق')); }
        }
      } catch (e) { if (initial) body.innerHTML = `<div class="soc-empty">⚠️ ${esc(e.message)}</div>`; }
    }
    async function sendText(text) {
      text = String(text || '').trim(); if (!text) return;
      await api('friends/chat/send', { json: { from_phone: me, to_phone: other, from_name: SOC.name(), text } });
      await load(true);
    }
    async function send() {
      const inp = ov.querySelector('#chIn'); const text = (inp.value || '').trim(); if (!text) return;
      inp.value = ''; inp.disabled = true;
      try { await sendText(text); }
      catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإرسال')); inp.value = text; }
      finally { inp.disabled = false; inp.focus(); }
    }
    SOC._gameCtx = { other, send: sendText };   // سياق الألعاب: إرسال بطاقة الدعوة/النتيجة لنفس الصديق
    ov.querySelector('#chGift').onclick = () => SOC.openGiftPicker(other, { friendName: (head && head.name) || 'صديقك', reload: () => load(true) });
    ov.querySelector('#chLux').onclick = () => SOC.openChatLuxGifts(other, { reload: () => load(true), onBal: paintGo });
    ov.querySelector('#chLoc').onclick = () => {
      plusPop.classList.add('hide');
      if (!navigator.geolocation) { toast('⚠️ جهازك لا يدعم تحديد الموقع'); return; }
      toast('📍 جارٍ التقاط موقعك…');
      navigator.geolocation.getCurrentPosition(async pos => {
        try {
          await api('friends/chat/send', { json: { from_phone: me, to_phone: other, from_name: SOC.name() || '', kind: 'location', lat: pos.coords.latitude, lng: pos.coords.longitude } });
          await load(true);
        } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر إرسال الموقع')); }
      }, () => toast('⚠️ تعذّر قراءة الموقع — اسمح بالوصول إلى الموقع'), { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
    };
    ov.querySelector('#chGameBar').onclick = () => {
      plusPop.classList.add('hide');
      const names = { ludo: 'لودو', jackaroo: 'جاكارو مجنونة', pool: '8 بول بلياردو', uno: 'أونو', domino: 'الدومينو الملكي' };
      const sx = sheet('اختر لعبة', `<div class="soc-gpick">${['ludo', 'jackaroo', 'pool', 'uno', 'domino'].map(id => `<button type="button" data-ag="${id}">${gameIco(id, 28)}<div>${names[id]}</div></button>`).join('')}</div>`);
      sx.body.querySelectorAll('[data-ag]').forEach(b => b.onclick = async () => {
        const gid = b.dataset.ag; sx.close();
        const teamGame = ['ludo', 'jackaroo', 'pool', 'domino'].includes(gid);
        let teams = 0;
        if (teamGame) {
          teams = await new Promise(resolve => {
            const pick = sheet('وضع اللعب', `<div class="soc-gpick"><button type="button" data-tm="0">فردي</button><button type="button" data-tm="1">2 ضد 2</button></div>`);
            let done = false;
            const finish = v => { if (done) return; done = true; pick.close(); resolve(v); };
            pick.body.querySelectorAll('[data-tm]').forEach(x => x.onclick = () => finish(+x.dataset.tm));
            pick.ov.querySelector('.x').onclick = () => finish(-1);
            pick.ov.addEventListener('click', e => { if (e.target === pick.ov) finish(-1); });
          });
          if (teams < 0) return;
        }
        toast('جارٍ إنشاء غرفة خاصة…');
        try {
          const d = await api('games/arena/join', { json: { phone: me, name: SOC.name() || '', game: gid, priv: 1, cap: teams ? 4 : (gid === 'pool' ? 2 : 4), teams } });
          const key = (d.keys && d.keys.play) || '';
          const sender = String(SOC.name() || 'صديقك').replace(/[~|]/g, ' ');
          await sendText(gameTag('challenge', gid, 'A~' + d.room + '~' + sender + '~' + key));
          close();
          location.href = '/games.html?room=' + encodeURIComponent(d.room) + '&k=' + encodeURIComponent(key);
        } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر إرسال الدعوة')); }
      });
    };
    ov.querySelector('#chChallenge').onclick = () => {
      plusPop.classList.add('hide');
      const sx = sheet('تحدّي لعبة', ['ludo', 'jackaroo', 'uno', 'pool'].map(id => {
        const G = GAMES[id];
        return `<button type="button" class="soc-u" data-cg="${id}" style="width:100%;text-align:right"><div class="soc-u-av">${gameIco(id, 22)}</div><div class="soc-u-main"><div class="soc-u-nm">${esc(G.name)}</div><div class="soc-u-sub">${esc(G.note)}</div></div></button>`;
      }).join(''));
      sx.body.querySelectorAll('[data-cg]').forEach(b => b.onclick = async () => {
        const gid = b.dataset.cg; sx.close();
        toast('🎮 جارٍ إنشاء غرفة خاصة وانتظار صديقك…');
        try {
          const d = await api('games/join', { json: { game: gid, phone: me, name: SOC.name(), room_no: 0, private: 1 } });
          const sender = SOC.name() || 'صديقك';
          await sendText(gameTag('challenge', gid, d.room_no + '|' + sender));
          close();
          SOC.openGame(gid, { mode: 'room', private: true, room_no: d.room_no, seat: d.seat, rev: d.rev, turn: d.turn, state: d.state, players: d.players });
        } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر إرسال التحدي')); }
      });
    };
    ov.querySelector('#chSend').onclick = send;
    ov.querySelector('#chGames').onclick = () => SOC.openHall();
    const chTu = ov.querySelector('#chTopup'); if (chTu) chTu.onclick = () => SOC.openTopup();
    ov.querySelector('#chIn').addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
    await load(true);
    if (chatPoll) clearInterval(chatPoll);
    chatPoll = setInterval(() => { if (!document.body.contains(ov)) { clearInterval(chatPoll); chatPoll = null; return; } load(false); }, 6000);
  };

  // 👥 نافذة المحادثة الجماعية (قروب الأصدقاء)
  let grpPoll = null;
  SOC.openGroupChat = async function (groupId) {
    const me0 = SOC.phone();
    if (!me0) { await SOC.ensurePhone({ title: '👥 المحادثة الجماعية', note: 'أدخل رقمك للدخول إلى محادثة مجموعتك.' }); }
    const me = SOC.phone(); const gid = Number(groupId); if (!me || !gid) return;
    if (grpPoll) { clearInterval(grpPoll); grpPoll = null; }
    let info = null;
    const ov = document.createElement('div'); ov.className = 'soc-ov';
    ov.innerHTML = `<div class="soc-chat">
      <div class="soc-chat-top">
        <div class="soc-u-av" id="gcAv">👥</div>
        <div><div class="soc-chat-nm" id="gcNm">قروب</div><div class="soc-chat-st" id="gcSt">⏳…</div></div>
        <div class="soc-chat-acts">
          <button class="soc-mini" type="button" id="gcClose" title="إغلاق">✕</button>
        </div>
      </div>
      <div class="soc-chat-body" id="gcBody"><div class="soc-empty">⏳ جارٍ التحميل…</div></div>
      <div class="soc-chat-foot"><input id="gcIn" maxlength="1000" placeholder="اكتب رسالتك للقروب…"><button type="button" id="gcSend">➤</button></div>
    </div>`;
    document.body.appendChild(ov);
    const close = () => { if (grpPoll) { clearInterval(grpPoll); grpPoll = null; } ov.remove(); SOC.refreshFriends(); };
    ov.querySelector('#gcClose').onclick = close;
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    const body = ov.querySelector('#gcBody');
    let lastId = 0;
    function paintHead() {
      if (!info) return;
      ov.querySelector('#gcNm').textContent = info.name || 'قروب';
      const n = info.member_count || (info.members || []).length;
      const st = ov.querySelector('#gcSt'); st.textContent = '👥 ' + n + ' عضو' + (info.mine ? ' · أنا المالك' : ''); st.classList.add('on');
    }
    function paintMsgs(list) {
      if (!list.length) { body.innerHTML = '<div class="soc-empty">💬 لا رسائل بعد — ابدأ الحديث مع القروب!</div>'; return; }
      body.innerHTML = list.map(m => {
        const who = m.mine ? 'أنا' : esc(m.from_name || 'عضو');
        return `<div class="soc-msg ${m.mine ? 'me' : 'you'}">${esc(m.body)}<small>${who} · ${relTime(m.created_at)}</small></div>`;
      }).join('');
      body.scrollTop = body.scrollHeight;
    }
    async function load(initial) {
      try {
        const d = await api('friends/groups/messages?phone=' + encodeURIComponent(me) + '&group=' + gid);
        if (!d.found) { body.innerHTML = '<div class="soc-empty">🔒 هذه المجموعة غير متاحة لك.</div>'; return; }
        info = d.group || info; paintHead();
        const list = d.messages || [];
        const newest = list.length ? list[list.length - 1].id : 0;
        if (initial || newest !== lastId) { paintMsgs(list); lastId = newest; if (!initial && newest > 0) toast('💬 رسالة جديدة في ' + ((info && info.name) || 'قروب')); }
      } catch (e) { if (initial) body.innerHTML = `<div class="soc-empty">⚠️ ${esc(e.message)}</div>`; }
    }
    async function send() {
      const inp = ov.querySelector('#gcIn'); const text = (inp.value || '').trim(); if (!text) return;
      inp.value = ''; inp.disabled = true;
      try { await api('friends/groups/send', { json: { phone: me, group: gid, text } }); await load(true); }
      catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإرسال')); inp.value = text; }
      finally { inp.disabled = false; inp.focus(); }
    }
    ov.querySelector('#gcSend').onclick = send;
    ov.querySelector('#gcIn').addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
    await load(true);
    grpPoll = setInterval(() => { if (!document.body.contains(ov)) { clearInterval(grpPoll); grpPoll = null; return; } load(false); }, 6000);
  };

  // ===============================================================
  //  💬 إشعار الرسائل الخاص داخل شاشة اللعب (Private In-Game Message Toast)
  //     يراه اللاعب وحده فقط ولا يظهر لبقية لاعبي الغرفة — مع زرّ ردّ سريع.
  // ===============================================================
  SOC._ptWatch = { poll: null, seen: null };
  function ptLayer() {
    let w = document.querySelector('.soc-pt-wrap');
    if (!w) { w = document.createElement('div'); w.className = 'soc-pt-wrap'; document.body.appendChild(w); }
    return w;
  }
  function ptShow(info) {
    if (!info) return;
    const w = ptLayer();
    const card = document.createElement('div'); card.className = 'soc-pt';
    card.innerHTML = `<div class="av">${userAvatarHTML(info.avatar_fid, '👤')}</div>
      <div class="mn"><div class="nm">💬 ${esc(info.name || 'صديق')}</div><div class="bd">${esc(info.body || '')}</div></div>
      <button class="rp" type="button" title="ردّ سريع دون مغادرة اللعبة">💬 ردّ</button>
      <button class="xx" type="button" title="إغلاق الإشعار">✕</button>`;
    const kill = () => card.remove();
    card.querySelector('.xx').onclick = kill;
    card.querySelector('.rp').onclick = () => { kill(); SOC.openChat(info.phone); };
    w.appendChild(card);
    setTimeout(() => card.remove(), 12000);
  }
  SOC.startGameMsgWatch = function () {
    const me = SOC.phone(); if (!me) return;
    const st = SOC._ptWatch;
    if (st.poll) return;
    st.seen = null;                                  // أول سحب = خطّ الأساس (بلا إشعارات قديمة)
    st.poll = setInterval(async () => {
      try {
        const d = await api('friends/messages/threads?phone=' + encodeURIComponent(me));
        const map = {};
        (d.threads || []).forEach(t => { if (t && t.other && !t.pinned) map[t.other] = { unread: t.unread || 0, body: t.last_body || '', info: t.other_info || {} }; });
        if (st.seen === null) { st.seen = map; return; }
        Object.keys(map).forEach(k => {
          const cur = map[k], was = st.seen[k];
          if ((cur.unread || 0) > (was ? (was.unread || 0) : 0)) {
            ptShow({ phone: k, name: cur.info.name, avatar_fid: cur.info.avatar_fid, body: cur.body });
          }
        });
        st.seen = map;
      } catch (e) { }
    }, 5000);
  };
  SOC.stopGameMsgWatch = function () {
    const st = SOC._ptWatch;
    if (st.poll) { clearInterval(st.poll); st.poll = null; }
    st.seen = null;
    const w = document.querySelector('.soc-pt-wrap'); if (w) w.remove();
  };

  // ===============================================================
  //  🎨 أيقونات صالة الألعاب Custom 3D SVG (Glossy Metallic & Neon)
  //   ⚠️ يُمنع منعاً باتاً استخدام إيموجي الكيبورد في أي زرّ أو شارة داخل صالة الألعاب
  // ===============================================================
  const GICO = {
    hall: '<path d="M4 10.6 12 4l8 6.6V20a1 1 0 0 1-1 1h-4.6v-5.4H9.6V21H5a1 1 0 0 1-1-1z" fill="url(#gGold)"/>',
    room: '<path d="M6.4 3.2h9a1 1 0 0 1 1 1v15.6a1 1 0 0 1-1 1h-9z" fill="url(#gGold)"/><circle cx="13.5" cy="12" r="1.15" fill="#6b5210"/><path d="M2.6 4.4h3.6v15.2H2.6z" fill="url(#gGold2)"/>',
    switch: '<path d="M3.4 8h11.8l-2.5-2.5 1.5-1.5 4.4 4.4-4.4 4.4-1.5-1.5L15.2 8H3.4z" fill="url(#gCyan)"/><path d="M20.6 16H8.8l2.5-2.5-1.5-1.5-4.4 4.4 4.4 4.4 1.5-1.5L8.8 18h11.8z" fill="url(#gCyan)"/>',
    invite: '<circle cx="10" cy="7.8" r="3.5" fill="url(#gGreen)"/><path d="M3.6 20.2c0-3.5 2.9-6.3 6.4-6.3s6.4 2.8 6.4 6.3z" fill="url(#gGreen)"/><path d="M18.6 4v6M21.6 7h-6" stroke="url(#gGreen)" stroke-width="2.2" stroke-linecap="round" fill="none"/>',
    friend: '<circle cx="10" cy="7.8" r="3.5" fill="url(#gCyan)"/><path d="M3.6 20.2c0-3.5 2.9-6.3 6.4-6.3s6.4 2.8 6.4 6.3z" fill="url(#gCyan)"/><path d="M18.6 4v6M21.6 7h-6" stroke="url(#gCyan)" stroke-width="2.2" stroke-linecap="round" fill="none"/>',
    gift: '<rect x="3" y="9.2" width="18" height="10.8" rx="1.6" fill="url(#gGold)"/><rect x="2" y="6.4" width="20" height="3.6" rx="1.2" fill="url(#gGold2)"/><rect x="10.6" y="6.4" width="2.8" height="13.6" fill="#8a6b17"/><path d="M12 6.6C11 3.6 8.4 3 7.4 4.3s1.4 2.3 4.6 2.3zm0 0c1-3 3.6-3.6 4.6-2.3S15.2 6.6 12 6.6z" fill="url(#gPink)"/>',
    topup: '<circle cx="12" cy="12" r="8.6" fill="url(#gGold)"/><circle cx="12" cy="12" r="6.1" fill="none" stroke="#7a5d12" stroke-width=".9"/><path d="M12 8.2v7.6M8.2 12h7.6" stroke="#6b5210" stroke-width="2.1" stroke-linecap="round"/>',
    mic: '<rect x="9" y="2.8" width="6" height="11" rx="3" fill="url(#gCyan)"/><path d="M6 11.4a6 6 0 0 0 12 0" fill="none" stroke="url(#gCyan)" stroke-width="2" stroke-linecap="round"/><path d="M12 17.4V21M9 21h6" stroke="url(#gCyan)" stroke-width="2" stroke-linecap="round"/>',
    micOff: '<rect x="9" y="2.8" width="6" height="11" rx="3" fill="url(#gRed)"/><path d="M6 11.4a6 6 0 0 0 12 0" fill="none" stroke="url(#gRed)" stroke-width="2" stroke-linecap="round"/><path d="M12 17.4V21M9 21h6" stroke="url(#gRed)" stroke-width="2" stroke-linecap="round"/><path d="M3.6 3.6 20.4 20.4" stroke="#ff5a5a" stroke-width="2.2" stroke-linecap="round"/>',
    spk: '<path d="M4 9.4h3.4L12 5.2v13.6L7.4 14.6H4z" fill="url(#gCyan)"/><path d="M15.4 8.6a5 5 0 0 1 0 6.8M17.8 6.2a8.4 8.4 0 0 1 0 11.6" fill="none" stroke="url(#gCyan)" stroke-width="2" stroke-linecap="round"/>',
    spkOff: '<path d="M4 9.4h3.4L12 5.2v13.6L7.4 14.6H4z" fill="url(#gRed)"/><path d="M15.4 8.6a5 5 0 0 1 0 6.8M17.8 6.2a8.4 8.4 0 0 1 0 11.6" fill="none" stroke="url(#gRed)" stroke-width="2" stroke-linecap="round"/><path d="M3.6 3.6 20.4 20.4" stroke="#ff5a5a" stroke-width="2.2" stroke-linecap="round"/>',
    send: '<path d="M3.2 11.2 20.8 3.4l-7.6 17.4-2.7-7.4z" fill="url(#gCyan)"/><path d="M10.5 13.4 20.8 3.4" stroke="#0a2a33" stroke-width="1.1"/>',
    report: '<path d="M12 3 4.6 6v6c0 4.6 3.2 7.7 7.4 9 4.2-1.3 7.4-4.4 7.4-9V6z" fill="url(#gRed)"/><path d="M12 7.4v5.6M12 16.2h.01" stroke="#fff" stroke-width="2.1" stroke-linecap="round"/>',
    exit: '<path d="M14.4 3H18a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3.6v-2H18V5h-3.6z" fill="url(#gRed)"/><path d="M3.4 12h10.4M10.4 8.6 14 12l-3.6 3.4" fill="none" stroke="url(#gRed)" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
    share: '<circle cx="18" cy="5" r="3" fill="url(#gCyan)"/><circle cx="6" cy="12" r="3" fill="url(#gCyan)"/><circle cx="18" cy="19" r="3" fill="url(#gCyan)"/><path d="M8.6 13.5 15.4 17M15.4 7 8.6 10.5" stroke="url(#gCyan)" stroke-width="1.9" stroke-linecap="round"/>',
    play: '<path d="M8 5.2v13.6L19 12z" fill="url(#gGreen)"/>',
    trophy: '<path d="M7 3.6h10v4.8a5 5 0 0 1-10 0z" fill="url(#gGold)"/><path d="M7 4.6H4.4V6a3 3 0 0 0 3 3M17 4.6h2.6V6a3 3 0 0 1-3 3" fill="none" stroke="url(#gGold)" stroke-width="1.5"/><path d="M11 13h2v4h3.2v2.4H7.8V17H11z" fill="url(#gGold2)"/>',
    crown: '<path d="M4 8.2l3.7 3L12 4.2l4.3 7L20 8.2v8.6H4z" fill="url(#gGold)"/><rect x="4" y="17.2" width="16" height="2.6" rx="1" fill="url(#gGold2)"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="3.6" fill="url(#gSilver)"/><circle cx="8.6" cy="8.6" r="1.5" fill="#2b2f33"/><circle cx="15.4" cy="15.4" r="1.5" fill="#2b2f33"/><circle cx="12" cy="12" r="1.5" fill="#2b2f33"/>',
    pool: '<circle cx="12" cy="12" r="8.6" fill="#0c0c0c"/><circle cx="12" cy="12" r="4.1" fill="#fff"/><circle cx="12" cy="12" r="2.1" fill="#0c0c0c"/>',
    uno: '<rect x="2.6" y="6.6" width="8.6" height="12.4" rx="1.6" transform="rotate(-13 6.9 12.8)" fill="url(#gPurple)"/><rect x="12" y="5.2" width="9" height="13" rx="1.7" transform="rotate(11 16.5 11.7)" fill="url(#gPink)"/><ellipse cx="16.6" cy="11.6" rx="3.1" ry="4.3" transform="rotate(11 16.6 11.6)" fill="#fff" opacity=".85"/>',
    ludo: '<rect x="3" y="3" width="18" height="18" rx="3.2" fill="url(#gBlue)"/><rect x="3.6" y="3.6" width="6.8" height="6.8" rx="1.6" fill="#ef4444"/><rect x="13.6" y="3.6" width="6.8" height="6.8" rx="1.6" fill="#22c55e"/><rect x="3.6" y="13.6" width="6.8" height="6.8" rx="1.6" fill="#3b82f6"/><rect x="13.6" y="13.6" width="6.8" height="6.8" rx="1.6" fill="#eab308"/><rect x="9.2" y="9.2" width="5.6" height="5.6" fill="#fff"/>',
    jack: '<rect x="5.4" y="3.4" width="11" height="15.4" rx="2" transform="rotate(-9 11 11)" fill="#fff"/><path d="M11 7.4v8M7.4 11.4h7.2" stroke="#d4af37" stroke-width="1.5" stroke-linecap="round"/><circle cx="17.4" cy="17.2" r="4.4" fill="url(#gGreen)"/>',
    user: '<circle cx="12" cy="8.2" r="3.9" fill="url(#gCyan)"/><path d="M4.4 20.6c0-4 3.4-7.2 7.6-7.2s7.6 3.2 7.6 7.2z" fill="url(#gCyan)"/>',
    chat: '<path d="M4 5.2h16a1.4 1.4 0 0 1 1.4 1.4v8.2A1.4 1.4 0 0 1 20 16.2H9.6L5 20v-3.8H4A1.4 1.4 0 0 1 2.6 14.8V6.6A1.4 1.4 0 0 1 4 5.2z" fill="url(#gGreen)"/>',
    close: '<path d="M6 6 18 18M18 6 6 18" stroke="url(#gRed)" stroke-width="2.7" stroke-linecap="round" fill="none"/>',
    check: '<path d="M4.6 12.6 9.8 17.8 19.4 6.4" fill="none" stroke="url(#gGreen)" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round"/>',
    bell: '<path d="M12 2.8a5.5 5.5 0 0 0-5.5 5.5c0 5-2 6.1-2 6.1h15s-2-1.1-2-6.1A5.5 5.5 0 0 0 12 2.8z" fill="url(#gGold)"/><path d="M9.9 18.4a2.1 2.1 0 0 0 4.2 0z" fill="url(#gGold2)"/>',
    eye: '<path d="M2.4 12S5.9 5.6 12 5.6 21.6 12 21.6 12 18.1 18.4 12 18.4 2.4 12 2.4 12z" fill="url(#gCyan)"/><circle cx="12" cy="12" r="2.9" fill="#0b1b20"/>',
    robot: '<rect x="4.8" y="8" width="14.4" height="10" rx="2.8" fill="url(#gCyan)"/><circle cx="9.4" cy="12.8" r="1.5" fill="#0b1b20"/><circle cx="14.6" cy="12.8" r="1.5" fill="#0b1b20"/><path d="M12 8V5.2M9.2 18v2M14.8 18v2" stroke="url(#gCyan)" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="4.4" r="1.5" fill="url(#gCyan)"/>',
    star: '<path d="M12 3.2 14.8 9l6.3.7-4.7 4.3 1.3 6.2L12 17.2l-5.7 3 1.3-6.2L2.9 9.7 9.2 9z" fill="url(#gGold)"/>',
    lock: '<rect x="5" y="10" width="14" height="10.2" rx="2.2" fill="url(#gGold)"/><path d="M8.4 10V7.6a3.6 3.6 0 0 1 7.2 0V10" fill="none" stroke="url(#gGold)" stroke-width="2"/>',
    vs: '<path d="M13.4 2 4 14.2h5.6L8.2 22 20 9.4h-6z" fill="url(#gGold)"/>',
    react: '<circle cx="12" cy="12" r="9" fill="url(#gGold)"/><circle cx="8.8" cy="10.2" r="1.3" fill="#3a2d05"/><circle cx="15.2" cy="10.2" r="1.3" fill="#3a2d05"/><path d="M7.6 14.2c1 2 2.6 3.1 4.4 3.1s3.4-1.1 4.4-3.1z" fill="#3a2d05"/>',
    clap: '<path d="M7.4 11.2V20H4.2v-8.8zM9.8 20.2h6.4a2 2 0 0 0 1.9-1.6l1.2-6a2 2 0 0 0-1.9-2.4H13l.7-3.4a2 2 0 0 0-3.9-1z" fill="url(#gCyan)"/>',
    fire: '<path d="M12.6 2.4c.4 3.1-2.6 4.2-2.6 7.2a3.1 3.1 0 0 0 6.2 0c0-1.3-.7-2.1-.7-2.1 2.3 1.3 3.3 3.5 3.3 5.6A6.9 6.9 0 1 1 8 9.6c1.7-2.9 4.4-4 4.6-7.2z" fill="url(#gPink)"/>',
    cool: '<circle cx="12" cy="12" r="9" fill="url(#gGold)"/><path d="M4.3 10.4h15.4l-.7 2.8a2.7 2.7 0 0 1-2.7 2.2h-1a2.7 2.7 0 0 1-2.7-2.7h-1.2a2.7 2.7 0 0 1-2.7 2.7h-1a2.7 2.7 0 0 1-2.7-2.2z" fill="#1b1b1b"/>'
  };
  const GICONS = ['gGold:#fff3c4:#d4af37:#8a6b17', 'gGold2:#ffe9a8:#c9a230:#7a5d12', 'gCyan:#c8f6ff:#22d3ee:#0e7490', 'gGreen:#c9ffd8:#22c55e:#14532d', 'gRed:#ffd0d0:#ef4444:#7f1d1d', 'gPurple:#e9d5ff:#a855f7:#581c87', 'gBlue:#cfe0ff:#3b82f6:#1e3a8a', 'gSilver:#ffffff:#c3cbd1:#7c858c', 'gPink:#ffd9f0:#f472b6:#9d174d'];
  let _gDefs = false;
  function gDefs() {
    if (_gDefs || !document.body) return; _gDefs = true;
    const d = document.createElement('div');
    d.setAttribute('aria-hidden', 'true'); d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    d.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"><defs>' +
      GICONS.map(s => { const a = s.split(':'); return '<linearGradient id="' + a[0] + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + a[1] + '"/><stop offset=".5" stop-color="' + a[2] + '"/><stop offset="1" stop-color="' + a[3] + '"/></linearGradient>'; }).join('') +
      '</defs></svg>';
    document.body.appendChild(d);
  }
  // 🖼️ يعيد أيقونة SVG مفردة (يستعمل تعريفات متدرجات لامعة مشتركة — لمعان ثلاثي الأبعاد)
  function gicon(name, size) {
    gDefs();
    const p = GICO[name] || GICO.dice;
    return '<svg class="g-ico" viewBox="0 0 24 24" width="' + (size || 20) + '" height="' + (size || 20) + '" aria-hidden="true">' + p + '</svg>';
  }
  SOC.gicon = gicon; SOC.GICO = GICO; window.gicon = gicon;

  // ===============================================================
  //  🎮 العب مع صديقك: قائمة الألعاب + بطاقة الدعوة + نافذة اللعب داخل التطبيق
  // ===============================================================
  const GAME_TAG = '🎮GAME|';
  const GAMES = {
    ludo: { gi: 'ludo', icon: '🎲', name: 'لودو', note: 'سباق الزهر — من يصل أولاً يفوز' },
    pool: { gi: 'pool', icon: '🎱', name: '8 بول بلياردو', note: 'أسقط أكبر عدد من الكرات' },
    uno:  { gi: 'uno', icon: '🃏', name: 'أونو', note: 'تخلّص من أوراقك قبل صديقك' },
    jackaroo: { gi: 'jack', icon: '👑', name: 'جاكارو مجنونة', note: 'سباق التاج — أعِد قطعك الأربع إلى البيت أولاً' }
  };
  const gameIco = (gid, size) => gicon((GAMES[gid] && GAMES[gid].gi) || 'dice', size || 20);
  // 🎭 تفاعلات الغرفة بأيقونات SVG (بديل إيموجي الكيبورد) — تُرسل بمفاتيح نصّية وتُعرض كأيقونة
  const REACT_ICON = { react: 'react', clap: 'clap', fire: 'fire', cool: 'cool' };
  const reactHTML = (k, size) => (REACT_ICON[k] ? gicon(REACT_ICON[k], size || 34) : esc(String(k || '')));
  function gameTag(kind, gid, text) { return GAME_TAG + kind + '|' + gid + '|' + String(text || '').replace(/\|/g, '/').slice(0, 700); }
  function chatPreview(kind, body) {
    const k = kind || '', b = String(body || '');
    if (k === 'location') return '📍 موقع على الخريطة';
    if (k === 'lux_gift') { const p = b.split('|'); return '🎁 ' + (p.slice(3).join('|') || 'هدية فاخرة'); }
    if (k === 'voice') return '🎙️ رسالة صوتية';
    if (k === 'image') return '🖼️ صورة';
    if (b.indexOf('🎮GAME|challenge|') === 0) return '🎮 دعوة للعب';
    return b;
  }
  function parseGame(body) {
    const s = String(body || '');
    if (s.slice(0, GAME_TAG.length) !== GAME_TAG) return null;
    const p = s.slice(GAME_TAG.length).split('|');
    const kind = p[0], gid = p[1], text = p.slice(2).join('|');
    if (!GAMES[gid]) return null;
    return { kind, gid, text };
  }

  // ===============================================================
  //  🛍️🎁 هدية منتج حقيقي لصديق من محلات المنصة (Real Product Gift + Delivery)
  // ===============================================================
  const GIFT_TAG = '🎁GIFT|';
  const PG_CODE_RE = /^GF-[0-9A-F]{3,12}$/;
  function parseGift(body) {
    const s = String(body || '');
    if (s.slice(0, GIFT_TAG.length) !== GIFT_TAG) return null;
    const code = s.slice(GIFT_TAG.length).trim().toUpperCase();
    return PG_CODE_RE.test(code) ? code : null;
  }
  const CHAT_LUX = [
    ['hamza_santa', 'بابا نويل والأرز — matene hamza', 100],
    ['lux_heart', 'قلب الياقوت', 50],
    ['lux_bouquet', 'باقة ورد ملكية', 200],
    ['lux_ring', 'خاتم الألماس', 500],
    ['lux_treasure', 'كنز الذهب', 1000],
    ['lux_falcon', 'الصقر الملكي', 1500],
    ['lion', 'الأسد الملكي', 5000],
    ['lux_crown', 'التاج الذهبي', 2000],
    ['lux_car', 'سيارة رياضية فاخرة', 3000],
    ['lux_jet', 'الطائرة الخاصة', 4000],
    ['lux_ship', 'السفينة الذهبية', 6000],
    ['lux_palace', 'القصر الملكي', 10000]
  ];
  SOC.playChatLuxGift = function (m) {
    const p = String((m && m.body) || '').split('|');
    const key = p[1] || '', fromN = p[2] || (m && m.from_name) || 'صديق', giftN = p.slice(3).join('|') || 'هدية فاخرة';
    try { if (typeof VRART !== 'undefined') VRART.mount(); } catch (e) { }
    if (key === 'hamza_santa' && SOC.santaGift && SOC.santaGift.show) {
      try { const se = SOC.santaGift.show(document.body, fromN, 'صديقك', giftN, (typeof VRSFX !== 'undefined' && VRSFX.ctx) ? VRSFX.ctx() : null); setTimeout(() => { try { se.remove(); } catch (e) { } }, SOC.santaGift.ms || 4000); } catch (e) { }
      return;
    }
    if (key === 'lion') { try { SOC.playGiftFx('lion', fromN); } catch (e) { } }
    const meta = (typeof VRART !== 'undefined') ? VRART.meta(key) : { snd: 'chime', c: '#ffc93c' };
    try { if (typeof VRSFX !== 'undefined') VRSFX.play(meta.snd || 'chime'); } catch (e) { }
    const layer = document.createElement('div');
    layer.style.cssText = 'position:fixed;inset:0;z-index:99998;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:radial-gradient(circle at 50% 40%,rgba(40,28,8,.55),rgba(0,0,0,.72));pointer-events:none;direction:rtl;font-family:Cairo,sans-serif;color:#fff';
    const art = key === 'lion' ? '<div style="font-size:92px">🦁</div>' : ((typeof VRART !== 'undefined') ? VRART.svg(key, 120) : '🎁');
    layer.innerHTML = art + '<div style="font-weight:900;font-size:18px">' + esc(fromN) + ' أهدى ' + esc(giftN) + '</div><div style="font-family:Dancing Script,cursive;color:#f5d76e;font-size:28px">matene hamza</div>';
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 3400);
  };
  SOC.openChatLuxGifts = function (other, opts) {
    opts = opts || {};
    const me = SOC.phone(); if (!me || !other) return;
    let key = null, sending = false, bal = null;
    const cards = CHAT_LUX.map(g => {
      const art = g[0] === 'lion' ? '<div style="font-size:42px">🦁</div>' : ((typeof VRART !== 'undefined') ? VRART.svg(g[0], 56) : '🎁');
      return `<button type="button" class="vr-gi" data-k="${g[0]}" style="--c:#d4af37">${art}<span>${esc(g[1])}</span><small>${g[2]} دج</small></button>`;
    }).join('');
    const sx = sheet('صندوق الهدايا الكرتونية الفاخرة', `
      <div class="vr-gb-head"><span class="vr-gb-bal">رصيد Go: <b id="clBal">…</b></span><span class="vr-royal">matene hamza</span></div>
      <div class="vr-gb">${cards}</div>
      <button type="button" class="soc-prime" id="clSend" disabled>اختر هدية</button>`);
    const paint = () => {
      const g = CHAT_LUX.find(x => x[0] === key);
      const btn = sx.body.querySelector('#clSend');
      btn.disabled = !g || sending;
      btn.textContent = sending ? 'جارٍ الإرسال…' : !g ? 'اختر هدية' : (bal != null && bal < g[2] ? 'الرصيد غير كافٍ — اشحن الآن' : ('إرسال ' + g[1] + ' · ' + g[2] + ' دج'));
    };
    sx.body.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { key = b.dataset.k; sx.body.querySelectorAll('[data-k]').forEach(x => x.classList.toggle('on', x === b)); paint(); });
    sx.body.querySelector('#clSend').onclick = async () => {
      const g = CHAT_LUX.find(x => x[0] === key); if (!g || sending) return;
      if (bal != null && bal < g[2]) { sx.close(); SOC.openTopup(); return; }
      sending = true; paint();
      try {
        const d = await api('friends/chat/gift', { json: { from_phone: me, to_phone: other, from_name: SOC.name() || '', gift_key: key } });
        if (opts.onBal) opts.onBal(d.balance);
        sx.close();
        SOC.playChatLuxGift({ body: '🎁LUX|' + key + '|' + (SOC.name() || 'أنا') + '|' + g[1], from_name: SOC.name() });
        if (opts.reload) await opts.reload();
      } catch (e) { sending = false; paint(); toast('⚠️ ' + (e.message || 'تعذّر إرسال الهدية')); }
    };
    api('users/balance?phone=' + encodeURIComponent(me)).then(d => { bal = Number(d && d.balance) || 0; const el = sx.body.querySelector('#clBal'); if (el) el.textContent = bal + ' دج'; paint(); }).catch(() => { });
    paint();
  };
  SOC.joinPublicLive = async function (info) {
    info = info || {};
    const gid = info.game, room = num0(info.room_no);
    if (!gid || !room) { toast('⚠️ لا يمكن تحديد الطاولة'); return; }
    if (info.arena) { location.href = '/games.html?room=' + encodeURIComponent(room) + '&mode=watch'; return; }
    const me = SOC.phone(); if (!me) { toast('⚠️ أدخل رقمك أولاً'); return; }
    try {
      const d = await gameNetJoin(gid, room);
      SOC.openGame(gid, { mode: 'room', room_no: d.room_no, seat: d.seat, rev: d.rev, turn: d.turn, state: d.state, players: d.players });
    } catch (e) {
      try { await SOC.spectateGame(gid, room); }
      catch (e2) { toast('⚠️ ' + ((e2 && e2.message) || e.message || 'تعذّر دخول الطاولة')); }
    }
  };
  function pgImg(x) { return !x ? '' : (/^https?:/i.test(x) ? x : ('/api/storefront-photo?fid=' + encodeURIComponent(x))); }
  const PG_STATUS = {
    preparing: ['⏳ قيد التجهيز في المحل', ''],
    on_the_way: ['🛵 سائق التوصيل في الطريق إليك', 'on'],
    delivered: ['🏁 وصلت — استلمها 🎁', 'on'],
    cancelled: ['❌ أُلغيت الهدية', '']
  };
  function pgCardHTML(g, mine) {
    const st = PG_STATUS[g.status] || PG_STATUS.preparing;
    const img = pgImg(g.product_image);
    const ph = img ? `<img src="${esc(img)}" alt="" onerror="this.remove()"><div class="frm"></div>` : '🎁';
    const sur = mine ? '🎁 أرسلتَ هدية حقيقية' : '🎁 مفاجأة — هدية حقيقية لك!';
    const gd = mine
      ? `أرسلتَ إلى <b>${esc(g.to_name || 'صديقك')}</b> هدية حقيقية: <b>${esc(g.product_name)}</b> × ${g.qty} من محل <b>${esc(g.shop_name || '')}</b>.`
      : `<b>${esc(g.from_name || 'صديقك')}</b> اشترى لك هدية حقيقية: <b>${esc(g.product_name)}</b> × ${g.qty} من محل <b>${esc(g.shop_name || '')}</b> — ${g.status === 'delivered' ? 'وقد وصلت إليك 🎉' : 'وهي الآن قيد التجهيز والتوصيل إليك!'}`;
    const acts = [];
    const ocode = g.order_code, k = g.k;
    if (!mine && g.status === 'preparing') {
      if (g.shop_code) acts.push(`<button type="button" data-gshop="${esc(g.shop_code)}" data-gshopname="${esc('محل ' + (g.shop_name || ''))}">💬 تواصل مع صاحب المحل</button>`);
      if (ocode && k) acts.push(`<a class="go" href="/track?id=${encodeURIComponent(ocode)}&k=${encodeURIComponent(k)}" target="_blank" rel="noopener">📍 تتبع الهدية</a>`);
    } else if (!mine && g.status === 'on_the_way') {
      if (ocode && k) acts.push(`<a class="go" href="/track?id=${encodeURIComponent(ocode)}&k=${encodeURIComponent(k)}" target="_blank" rel="noopener">🛵 تتبع سائق التوصيل</a>`);
      if (ocode) acts.push(`<button type="button" data-gcall="${esc(ocode)}" data-gdrv="${esc((g.driver && g.driver.name) || 'سائق التوصيل')}">💬📞 تواصل ومكالمة مع السائق</button>`);
    } else if (g.status === 'delivered' && g.shop_code) {
      acts.push(`<button type="button" data-gshop="${esc(g.shop_code)}" data-gshopname="${esc('محل ' + (g.shop_name || ''))}">💬 شكر صاحب المحل</button>`);
      if (ocode && k) acts.push(`<a href="/track?id=${encodeURIComponent(ocode)}&k=${encodeURIComponent(k)}" target="_blank" rel="noopener">📍 راجع الطلبية</a>`);
    } else if (mine) {
      if (ocode && k) acts.push(`<a href="/track?id=${encodeURIComponent(ocode)}&k=${encodeURIComponent(k)}" target="_blank" rel="noopener">📍 تتبع الهدية</a>`);
      if (g.shop_code) acts.push(`<button type="button" data-gshop="${esc(g.shop_code)}" data-gshopname="${esc('محل ' + (g.shop_name || ''))}">💬 المحل</button>`);
    }
    return `<div class="ph">${ph}</div>
      <div class="bd">
        <div class="sur">${sur}</div>
        <div class="gd">${gd}</div>
        <div class="shop">🏪 ${esc(g.shop_name || 'محل')}${g.address ? ' · 📍 ' + esc(g.address) : ''}</div>
        ${acts.length ? `<div class="acts">${acts.join('')}</div>` : ''}
        <div class="st"><span class="badge ${st[1]}">${st[0]}</span><span>💰 ${Math.round((g.price_dzd || 0) * (g.qty || 1))} دج</span></div>
      </div>`;
  }
  function bindGiftCard(el, g) {
    el.querySelectorAll('[data-gshop]').forEach(b => b.onclick = () => SOC.openContact(b.dataset.gshop, b.dataset.gshopname || 'المحل'));
    el.querySelectorAll('[data-gcall]').forEach(b => b.onclick = async () => {
      if (!SOC.phone()) { await SOC.ensurePhone({ title: '📞 مكالمة السائق', note: 'أكّد رقمك لربط المكالمة بهديّتك بأمان.' }); }
      if (!SOC.phone()) return;
      SOC.startCall(null, { to_alias: 'ord:' + b.dataset.gcall + ':driver', context: 'order', name: b.dataset.gdrv || 'سائق التوصيل' });
    });
  }
  // يملأ بطاقات الهدايا (التي تُرسم كعنصر مُبهم) بتفاصيلها الحقيقية من الخادم
  const PG_CACHE = new Map();
  async function fillGiftCards(scope) {
    const cards = scope.querySelectorAll('[data-gcard]');
    for (const el of cards) {
      if (el.dataset.done) continue;
      const code = el.dataset.gcard, mine = el.dataset.gmine === '1';
      let gift = PG_CACHE.get(code);
      if (!gift) {
        try { const d = await api('gifts/product?code=' + encodeURIComponent(code)); gift = d.gift; PG_CACHE.set(code, gift); }
        catch (e) { gift = null; }
      }
      if (gift) { el.innerHTML = pgCardHTML(gift, mine); bindGiftCard(el, gift); }
      else { el.innerHTML = '<div class="bd"><div class="gd">🎁 هدية حقيقية من محلات المنصة</div></div>'; }
      el.dataset.done = '1';
    }
  }
  // 🛍️🎁 نافذة اختيار الهدية وشراءها مع التوصيل
  SOC.openGiftPicker = async function (other, opts) {
    opts = opts || {};
    if (!SOC.phone()) { await SOC.ensurePhone({ title: '🛍️🎁 هدية لصديق', note: 'أدخل رقمك لتشتري هدية حقيقية لصديقك من محلات المنصة مع خدمة التوصيل.' }); }
    const me = SOC.phone(); if (!me || !other) return;
    const who = opts.friendName || 'صديقك';
    const s = sheet('🛍️🎁 أهدِ ' + esc(who) + ' منتجاً من المحلات', `
      <div style="font-size:12.5px;color:#9aa8a0;margin-bottom:10px">ابحث عن الهدية (عطر، ساعة، باقة ورد، حلويات، هاتف…) وسنعرضها لك فوراً بالصورة والسعر واسم المحل.</div>
      <div class="soc-gf-search"><input id="gfQ" maxlength="60" placeholder="اكتب اسم الهدية…"><button type="button" id="gfGo">🔍 ابحث</button></div>
      <div class="soc-gf-grid" id="gfGrid"><div class="soc-empty">🔎 اكتب اسماً وابحث في كل منتجات المحلات…</div></div>`);
    const grid = s.body.querySelector('#gfGrid'), q = s.body.querySelector('#gfQ');
    let items = [];
    async function search() {
      const term = (q.value || '').trim();
      grid.innerHTML = '<div class="soc-empty">⏳ جارٍ البحث في منتجات المحلات…</div>';
      try {
        const d = await api('gifts/products/search?q=' + encodeURIComponent(term));
        items = d.items || [];
        if (!items.length) { grid.innerHTML = '<div class="soc-empty">😕 لا توجد نتائج — جرّب اسماً آخر (عطر، ساعة، ورد…).</div>'; return; }
        grid.innerHTML = items.map(it => {
          const img = pgImg(it.image);
          return `<button type="button" class="soc-gf-item" data-i="${items.indexOf(it)}">
            <div class="im">${img ? `<img src="${esc(img)}" alt="" onerror="this.remove()">` : '🎁'}</div>
            <div class="bd"><div class="nm">${esc(it.name)}</div><div class="pr">${Math.round(it.price)} دج</div><div class="sh">🏪 ${esc(it.shop_name)}${it.shop_area ? ' — ' + esc(it.shop_area) : ''}</div></div></button>`;
        }).join('');
        grid.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const it = items[Number(b.dataset.i)]; if (it) { s.close(); confirmGift(it); } });
      } catch (e) { grid.innerHTML = `<div class="soc-empty">⚠️ ${esc(e.message)}</div>`; }
    }
    s.body.querySelector('#gfGo').onclick = search;
    q.addEventListener('keydown', e => { if (e.key === 'Enter') search(); });
    search();

    function confirmGift(it) {
      let qty = 1, busy = false;
      const c = sheet('🎁 تأكيد شراء الهدية', `
        <div class="soc-gf-confirm">
          <div class="row">
            ${it.image ? `<img src="${esc(pgImg(it.image))}" alt="" onerror="this.remove()">` : '<div class="ph">🎁</div>'}
            <div><div style="font-weight:800">${esc(it.name)}</div><div style="color:#f5d76e;font-weight:900;margin-top:3px">${Math.round(it.price)} دج للوحدة</div><div style="font-size:11px;color:#9aa8a0;margin-top:3px">🏪 ${esc(it.shop_name)} · المتوفّر ${it.stock_qty}</div></div>
          </div>
          <div class="soc-gf-qty"><button type="button" id="gfMinus">−</button><b id="gfQty">1</b><button type="button" id="gfPlus">+</button><span style="font-size:12px;color:#9aa8a0">الكمية</span></div>
          <label style="font-size:12px;color:#9aa8a0">📍 عنوان توصيل الهدية (اتركه فارغاً لاستخدام موقع ${esc(who)} المسجّل في حسابه)</label>
          <input class="soc-field" id="gfAddr" maxlength="200" placeholder="مثال: حي النصر، عمارة 5 — ثنية الحد">
          <label style="font-size:12px;color:#9aa8a0">✍️ رسالة مع الهدية (اختياري)</label>
          <input class="soc-field" id="gfNote" maxlength="200" placeholder="كل عام وأنت بخير 🎉">
          <div class="soc-gf-total">💰 الإجمالي: <b id="gfTotal">${Math.round(it.price)} دج</b> — الهدية + التوصيل مدفوعان مقدّماً</div>
          <div id="gfMsg" style="font-size:12px;color:#fca5a5;min-height:16px"></div>
          <div style="display:flex;gap:8px;margin-top:6px">
            <button type="button" class="soc-mini" id="gfBack" style="flex:0 0 auto">↩ رجوع</button>
            <button type="button" id="gfPay" style="flex:1;border:0;border-radius:12px;padding:12px;background:linear-gradient(135deg,#d4af37,#b8912a);color:#161206;font:inherit;font-weight:900;font-size:14px;cursor:pointer">🛍️🎁 تأكيد الشراء مع التوصيل</button>
          </div>
        </div>`);
      const setQty = v => { qty = Math.max(1, Math.min(20, Math.min(it.stock_qty, v))); c.body.querySelector('#gfQty').textContent = qty; c.body.querySelector('#gfTotal').textContent = Math.round(it.price * qty) + ' دج'; };
      c.body.querySelector('#gfMinus').onclick = () => setQty(qty - 1);
      c.body.querySelector('#gfPlus').onclick = () => setQty(qty + 1);
      c.body.querySelector('#gfBack').onclick = () => { c.close(); SOC.openGiftPicker(other, opts); };
      c.body.querySelector('#gfPay').onclick = async () => {
        if (busy) return; busy = true;
        const btn = c.body.querySelector('#gfPay'), msg = c.body.querySelector('#gfMsg');
        btn.disabled = true; msg.style.color = '#9aa8a0'; msg.textContent = '⏳ جارٍ تنفيذ الشراء والتوصيل…';
        try {
          const d = await api('gifts/product/send', { json: {
            from_phone: me, from_name: SOC.name(), from_avatar: (PROFILE && PROFILE.avatar_fid) || '',
            to_phone: other, to_name: opts.friendName || '', product_id: it.product_id, shop_code: it.shop_code, qty,
            address: (c.body.querySelector('#gfAddr').value || '').trim(), note: (c.body.querySelector('#gfNote').value || '').trim()
          } });
          c.close();
          toast('🎁 تم إرسال الهدية إلى ' + who + ' — كود ' + d.gift_code);
          if (typeof opts.reload === 'function') opts.reload();
        } catch (e) { msg.style.color = '#fca5a5'; msg.textContent = '❌ ' + (e.message || 'تعذّر إتمام الشراء'); }
        busy = false; btn.disabled = false;
      };
    }
  };
  // ---------------------------------------------------------------
  //  🌐 طبقة شبكة الغرف العامة (join · switch · leave · room · state)
  // ---------------------------------------------------------------
  async function gameNetJoin(gid, roomNo) {
    return await api('games/join', { json: { game: gid, phone: SOC.phone(), name: SOC.name(), room_no: roomNo || 0 } });
  }
  async function gameNetSwitch(gid, curNo) {
    return await api('games/switch', { json: { game: gid, phone: SOC.phone(), name: SOC.name(), room_no: curNo || 0 } });
  }
  async function gameNetLeave(gid) {
    const me = SOC.phone(); if (!me) return;
    try { await api('games/leave', { json: { game: gid, phone: me } }); } catch (e) { }
  }
  async function gameNetRoom(gid, roomNo) {
    return await api('games/room?game=' + encodeURIComponent(gid) + '&phone=' + encodeURIComponent(SOC.phone() || '') + '&room_no=' + encodeURIComponent(roomNo));
  }
  async function gameNetState(gid, roomNo, state, turn) {
    return await api('games/state', { json: { game: gid, phone: SOC.phone(), room_no: roomNo, state: state, turn: turn } });
  }
  function num0(v) { const n = Number(v); return isFinite(n) ? n : 0; }
  // 🏆 تسجيل نتيجة مباراة (انتصار/خسارة) ⇒ يرفع ⭐ النيفو تلقائياً على الخادم
  function reportGameResult(gid, win) {
    const me = SOC.phone(); if (!me) return;
    api('games/result', { json: { phone: me, name: SOC.name(), win: !!win } }).catch(() => { });
  }
  // 👁️ المشاهدة الحيّة: الانضمام كمشاهد لغرفة صديق (يُعاد كامل حالة الغرفة للعرض الحيّ)
  async function gameNetSpectate(gid, roomNo) {
    return await api('games/spectate', { json: { game: gid, phone: SOC.phone(), name: SOC.name(), room_no: roomNo } });
  }

  // ---------------------------------------------------------------
  //  ⭐🎮 بطاقة ملف لاعب Theniet Games: النيفو + 🏆 الربح/❌ الخسارة
  //   + 👑 أفضل 3 داعمين (🥇🥈🥉) + 🎁 سجل الهدايا + 🔐 زرّ الخصوصية 👁️/🔒
  // ---------------------------------------------------------------
  async function fetchGameProfile(phone) {
    if (!phone) return null;
    try { return await api('games/profile?phone=' + encodeURIComponent(phone) + '&me=' + encodeURIComponent(SOC.phone() || '')); }
    catch (e) { return null; }
  }
  function gameProfileHTML(d, isMine) {
    if (!d || !d.enabled) return '';
    const lvl = num0(d.level) || 1, per = num0(d.xp_per_level) || 100, into = num0(d.xp) % per;
    const pct = Math.max(0, Math.min(100, Math.round(into / per * 100)));
    let h = `<div class="soc-prof-card">
      <div class="hd" style="font-weight:800;color:#f5d76e;font-size:13px">🎮 ملف لاعب Theniet Games</div>
      <div class="soc-prof-stats">
        <div><b>⭐ ${lvl}</b><small>المستوى (نيفو)</small></div>
        <div><b>🏆 ${num0(d.wins)}</b><small>مرات الربح</small></div>
        <div><b>❌ ${num0(d.losses)}</b><small>مرات الخسارة</small></div>
      </div>
      <div class="soc-xpbar"><i style="width:${pct}%"></i></div>
      <div style="font-size:11px;color:#9aa8a0;text-align:center;margin-top:4px">${into} / ${per} خبرة نحو المستوى ${lvl + 1}</div>`;
    if (isMine) {
      const show = num0(d.show_gifts, 1) ? 1 : 0;
      h += `<div style="font-size:11.5px;color:#9aa8a0;margin-top:10px">🔐 خصوصية هداياي وداعميّ:</div>
      <div class="soc-priv" id="gpPriv">
        <button type="button" data-v="1"${show ? ' class="on"' : ''}>👁️ إظهار هداياي والداعمين للجميع</button>
        <button type="button" data-v="0"${!show ? ' class="on"' : ''}>🔒 إخفاء الهدايا عن الزوار</button>
      </div>`;
    }
    if (d.hidden) {
      h += `<div class="soc-empty" style="padding:8px">🔒 أخفى صاحب الحساب هداياه وداعميه عن الزوار.</div>`;
    } else {
      h += `<div class="hd" style="font-weight:800;color:#f5d76e;font-size:13px;margin-top:10px">👑 منصة التتويج — أفضل 3 داعمين</div>`;
      const g = d.gifters || [];
      h += g.length ? g.map(x => `<div class="soc-gifter-row"><span class="rk">${x.rank === 1 ? '🥇' : x.rank === 2 ? '🥈' : '🥉'}</span><span class="nm">${esc(x.name)} <span style="font-size:10.5px;color:#9aa8a0">${esc(x.phone || '')}</span></span><b>${num0(x.spent)} 💎 · ${num0(x.count)}</b></div>`).join('')
        : '<div class="soc-empty" style="padding:8px">لا داعمين بعد — لم تُستقبل هدايا حتى الآن.</div>';
      const gifts = d.gifts || [];
      if (gifts.length) {
        h += `<div class="hd" style="font-weight:800;color:#f5d76e;font-size:13px;margin-top:10px">🎁 سجل الهدايا المستلمة</div><div class="soc-gift-log">` +
          gifts.map(x => { const c = (d.catalog && d.catalog[x.gift_key]) || {}; return `<span>${giftIconOf(x.gift_key, c.icon)} ${esc(x.from_name)}</span>`; }).join('') + `</div>`;
      }
    }
    return h + `</div>`;
  }
  // 🔐 يربط زرّ الخصوصية (👁️/🔒) في بطاقة الملف — لصاحب الحساب فقط
  function bindGameProfile(root, phone) {
    const priv = root.querySelector('#gpPriv'); if (!priv) return;
    priv.querySelectorAll('button').forEach(b => b.onclick = async () => {
      const show = num0(b.dataset.v) ? 1 : 0;
      priv.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      try { await api('games/privacy', { json: { phone: phone, show_gifts: show } }); toast(show ? '👁️ هداياك وداعموك ظاهرون للجميع' : '🔒 أخفيت هداياك وداعميّ عن الزوار'); }
      catch (e) { toast('⚠️ ' + (e.message || 'تعذّر التحديث')); }
    });
  }

  // ---------------------------------------------------------------
  //  🎮 صالة الألعاب: اختيار اللعبة ثم 🌐 غرفة عامة أو 📩 دعوة صديق
  // ---------------------------------------------------------------
  function hallCanInvite() { const c = SOC._gameCtx; return !!(c && c.send && !c.raw); }
  SOC.openHall = function () {
    const s = sheet('صالة الألعاب', `<div class="soc-gpick">` +
      Object.keys(GAMES).map(k => `<button type="button" data-g="${k}"><b>${gameIco(k, 26)}</b> ${GAMES[k].name}<small>${GAMES[k].note}</small></button>`).join('') +
      `</div><div style="font-size:11.5px;color:#9aa8a0;margin-top:10px">اختر لعبة: ادخل غرفة عامة للعب مع المتواجدين الآن، أو أرسل دعوة لصديقك، ويمكنك الانتقال فوراً إلى غرفة أخرى من زرّ تبديل الغرفة في الأعلى.</div>`);
    s.body.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { const gid = b.dataset.g; s.close(); SOC.gameModePick(gid); });
  };
  SOC.gamePick = SOC.openHall;   // 🔁 توافق مع أي نداء قديم للصالة
  // خياران واضحان لكل لعبة: غرفة خاصة (مع صديقك فقط) · غرفة عامة (لاعبون أونلاين + روبوت تلقائي)
  SOC.gameModePick = function (gid) {
    const G = GAMES[gid]; if (!G) return;
    const s = sheet(G.name, `<div class="soc-hall-pick">
      <button type="button" data-m="priv"><b>${gicon('lock', 26)}</b><span><strong>العب مع صديقك فقط (غرفة خاصة)</strong><small>أرسل دعوة مباشرة لصديقك داخل المحادثة لتلعبا معاً وحدكما</small></span></button>
      <button type="button" class="inv" data-m="pub"><b>${gicon('room', 26)}</b><span><strong>دخول غرفة عامة (لعب عام)</strong><small>انضمّ فوراً للاعبين المتواجدين — وإن لم يوجد أحد يلعب معك روبوت تلقائياً</small></span></button>
    </div><div style="font-size:11.5px;color:#9aa8a0;margin-top:10px">يمكنك تبديل الغرفة في أي وقت بزرّ تبديل الغرفة في الأعلى.</div>`);
    s.body.querySelectorAll('[data-m]').forEach(b => b.onclick = () => {
      const m = b.dataset.m; s.close();
      if (m === 'priv') SOC.enterPrivateRoom(gid);
      else SOC.enterPublicRoom(gid);
    });
  };
  // 👥 غرفة خاصة: إنشاء غرفة لا تدخلها إلا أنت + دعوة صديقك داخل المحادثة
  SOC.enterPrivateRoom = async function (gid) {
    const me = SOC.phone(); if (!me) { toast('⚠️ أدخل رقمك أولاً'); return; }
    if (!(await SOC.showCharter())) return;
    toast('🔒 جارٍ إنشاء غرفتك الخاصة…');
    let d;
    try { d = await api('games/join', { json: { game: gid, phone: me, name: SOC.name(), room_no: 0, private: 1 } }); }
    catch (e) { toast('⚠️ ' + (e.message || 'تعذّر إنشاء الغرفة')); return; }
    SOC.openGame(gid, { mode: 'room', private: true, room_no: d.room_no, seat: d.seat, rev: d.rev, turn: d.turn, state: d.state, players: d.players });
    // أرسل دعوة لصديقك فوراً إن كانت هناك محادثة مفتوحة
    if (hallCanInvite()) { try { await SOC.sendGameInvite(gid, d.room_no); } catch (e) { } }
    else toast('🔒 غرفة خاصة رقم ' + d.room_no + ' — افتح محادثة صديقك وأرسل له 🎮 الدعوة');
  };
  // 🌐 دخول غرفة عامة (أو تبديلها): join/switch ثم فتح شاشة اللعب في وضع الغرفة (مع مزامنة أونلاين + 🤖 روبوت)
  SOC.enterPublicRoom = async function (gid, curNo) {
    const me = SOC.phone(); if (!me) { toast('⚠️ أدخل رقمك أولاً'); return; }
    if (!(await SOC.showCharter())) return;
    toast('🌐 جارٍ البحث عن غرفة…');
    let d;
    try { d = curNo ? await gameNetSwitch(gid, curNo) : await gameNetJoin(gid, 0); }
    catch (e) { toast('⚠️ ' + (e.message || 'تعذّر دخول الغرفة')); return; }
    SOC.openGame(gid, { mode: 'room', room_no: d.room_no, seat: d.seat, rev: d.rev, turn: d.turn, state: d.state, players: d.players });
  };
  // 🎟️ الدخول مباشرة إلى طاولة دعوة صديق
  SOC.joinInvitedGame = async function (gid, roomNo) {
    const me = SOC.phone(); if (!me) { toast('⚠️ أدخل رقمك أولاً'); return; }
    if (!GAMES[gid]) return;
    if (!(await SOC.showCharter())) return;
    let d;
    try { d = await gameNetJoin(gid, roomNo); }
    catch (e) { toast('⚠️ ' + (e.message || 'تعذّر دخول الغرفة')); return; }
    SOC.openGame(gid, { mode: 'room', private: !!d.private, room_no: d.room_no, seat: d.seat, rev: d.rev, turn: d.turn, state: d.state, players: d.players });
  };
  // 👁️ المشاهدة الحيّة: مشاهدة صديق يلعب الآن (Spectator) — يرى اللعب ويرسل الهدايا، وينضمّ للجولة القادمة تلقائياً
  SOC.spectateGame = async function (gid, roomNo) {
    const me = SOC.phone(); if (!me) { toast('⚠️ أدخل رقمك أولاً'); return; }
    if (!GAMES[gid] || !num0(roomNo)) { toast('⚠️ لا يمكن تحديد الغرفة'); return; }
    toast('👁️ جارٍ الدخول كمشاهد…');
    let d;
    try { d = await gameNetSpectate(gid, roomNo); }
    catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الدخول للمشاهدة')); return; }
    SOC.openGame(gid, { mode: 'room', spectate: true, room_no: d.room_no, seat: -1, rev: d.rev, turn: d.turn, state: d.state, players: d.players });
  };
  // ⭐🎮 بطاقة التعارف السريعة: تظهر عند الضغط على أي لاعب داخل غرفة اللعب (صورة + مستوى + 3 أزرار SVG)
  SOC.gameQuickProfile = function (phone, name, avatar_fid) {
    const me = SOC.phone();
    if (!phone || phone === me) return;
    const s = sheet('بطاقة اللاعب', `<div class="soc-qp">
      <div class="av">${userAvatarHTML(avatar_fid, '👤')}</div>
      <div class="nm">${esc(name || 'لاعب')}</div>
      <div class="lv" id="qpLv">LV …</div>
      <div style="font-size:11.5px;color:#9aa8a0">تعارف سريع داخل غرفة اللعب · هدايا بتوقيع matene hamza</div>
      <div class="acts">
        <button type="button" class="g" id="qpFriend">${gicon('friend', 18)} إضافة صديق</button>
        <button type="button" class="c" id="qpGift">${gicon('gift', 18)} إرسال هدية</button>
        <button type="button" class="full" id="qpProfile">${gicon('user', 18)} عرض البروفيل الكامل</button>
      </div></div>`);
    // ⭐ المستوى الحقيقي (النيفو) للاعب من ملفه
    fetchGameProfile(phone).then(gp => {
      const el = s.body.querySelector('#qpLv'); if (!el) return;
      if (gp && gp.enabled) el.textContent = 'LV ' + (num0(gp.level) || 1) + ' · ' + num0(gp.wins) + ' فوز';
      else el.textContent = 'LV —';
    }).catch(() => { });
    // 👥 إضافة صديق + حفظ الطلب في صندوق الرسائل وإشعار المُستلِم (حتى لو غادر الغرفة أو بدّلها)
    s.body.querySelector('#qpFriend').onclick = async () => {
      try { await api('games/social', { json: { from_phone: me, to_phone: phone, from_name: SOC.name(), friend: true } }); toast('📨 أُرسل طلب الصداقة إلى ' + (name || 'اللاعب')); }
      catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإرسال')); }
    };
    // 🎁 إرسال هدية + حفظها في صندوق الرسائل مع طلب الصداقة تلقائياً
    s.body.querySelector('#qpGift').onclick = () => {
      s.close();
      SOC.openGiftBox({
        to_phone: phone, to_name: name || '', context: 'game',
        onSent: (k, g) => { api('games/social', { json: { from_phone: me, to_phone: phone, from_name: SOC.name(), gift: true, gift_name: (g && g.name) || '', friend: true } }).catch(() => { }); }
      });
    };
    // 👤 عرض البروفيل الكامل (النيفو + الداعمون + سجل الهدايا)
    s.body.querySelector('#qpProfile').onclick = () => { s.close(); SOC.openUserFile(phone); };
  };
  SOC.sendGameInvite = function (gid, roomNo) {
    const G = GAMES[gid]; if (!G) return;
    const ctx = SOC._gameCtx;
    if (!ctx || !ctx.send) { toast('⚠️ افتح محادثة صديق أولاً'); return; }
    const payload = roomNo ? gameTag('invite', gid, '🔒 غرفة خاصة #' + roomNo) : gameTag('invite', gid, '');
    return Promise.resolve(ctx.send(payload)).then(() => toast('🎮 أُرسلت دعوة ' + G.name + ' لصديقك!')).catch(e => toast('⚠️ ' + (e.message || 'تعذّر الإرسال')));
  };
  // 👥 اختيار صديق لمشاركة النتيجة عند عدم وجود محادثة مفتوحة (يُحلّ فقط عند الاختيار)
  function pickFriendToShare() {
    return new Promise(async resolve => {
      let friends = [];
      try { const d = await api('friends?phone=' + encodeURIComponent(SOC.phone() || '')); friends = d.friends || []; } catch (e) { }
      const s = sheet('🏆 مشاركة النتيجة — اختر صديقاً', friends.length
        ? friends.map(f => `<button type="button" class="soc-u" data-p="${esc(f.phone)}" style="width:100%;text-align:right"><div class="soc-u-av">${userAvatarHTML(f.avatar_fid, '👤')}</div><div class="soc-u-main"><div class="soc-u-nm">${esc(f.name || 'صديق')}</div></div></button>`).join('')
        : '<div class="soc-empty">لا أصدقاء بعد — أضِف صديقاً من «👥 زبائن ثنية الحد» ثم شارك نتيجتك.</div>');
      s.body.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { s.close(); resolve({ phone: b.dataset.p }); });
    });
  }
  SOC.shareGameResult = function (gid, text) {
    const G = GAMES[gid] || { name: 'اللعبة' };
    const ctx = SOC._gameCtx;
    const tagPayload = gameTag('result', gid, text || 'انتهت اللعبة');
    const plainPayload = '🏆 نتيجة ' + G.name + ': ' + (text || 'انتهت اللعبة');
    (async () => {
      if (ctx && ctx.send) { await ctx.send(ctx.raw ? plainPayload : tagPayload); return; }
      const pick = await pickFriendToShare();
      if (!pick) return;
      await api('friends/chat/send', { json: { from_phone: SOC.phone(), to_phone: pick.phone, from_name: SOC.name(), text: tagPayload } });
    })().then(() => toast('🏆 شُوركت نتيجتك في المحادثة')).catch(e => toast('⚠️ ' + (e.message || 'تعذّر الإرسال')));
  };

  // 🖥️ شاشة اللعب الموحّدة: وضع «فردي» (دعوة صديق/تمرير الجهاز) أو «غرفة عامة» (شبكة + مزامنة)
  //    الشريط العلوي: 🔄 تبديل الغرفة · 🏆 مشاركة النتيجة في المحادثة · ❌ خروج
  SOC.openGame = function (gid, opts) {
    opts = opts || {};
    const G = GAMES[gid]; if (!G) return;
    if (document.querySelector('.soc-game')) return;
    const mode = opts.mode === 'room' ? 'room' : 'local';
    const isPrivate = !!opts.private;
    const ov = document.createElement('div'); ov.className = 'soc-game';
    ov.innerHTML = `<div class="soc-game-wrap">
      <div class="soc-game-top">
        <button type="button" class="soc-gbtn no" id="gmExit" title="العودة إلى المحادثة">${gicon('exit', 16)} خروج</button>
        <b class="gm-ttl">${gameIco(gid, 20)} ${esc(G.name)} <span id="gmRoom"></span></b>
        <span class="soc-gviewers hide" id="gmViewers" title="عدد المشاهدين">${gicon('eye', 14)} <b id="gmViewersN">0</b></span>
        <button type="button" class="soc-gbtn c" id="gmSwitch" title="الانتقال فوراً إلى غرفة/طاولة أخرى">${gicon('switch', 16)}</button>
      </div>
      <div class="soc-gplayers" id="gmPlayers"></div>
      <div class="soc-game-body" id="gmBody"></div>
      <div class="soc-game-foot" id="gmFoot"></div>
      <div class="soc-game-acts" id="gmActs">
        <button type="button" class="soc-gbtn" id="gmShare" title="إرسال نتيجة الفوز في المحادثة">${gicon('trophy', 16)} النتيجة</button>
        <button type="button" class="soc-gbtn g" id="gmInvite" title="ادعُ أصدقاءك للعب في نفس الغرفة">${gicon('invite', 16)} دعوة</button>
        <button type="button" class="soc-gbtn" id="gmGift" title="صندوق الهدايا الفخمة">${gicon('gift', 16)} هدية</button>
        <button type="button" class="soc-gbtn" id="gmTopup" title="رواق الشحن والرصيد">${gicon('topup', 16)} شحن</button>
        <button type="button" class="soc-gbtn no" id="gmReport" title="تبليغ مع لقطة شاشة">${gicon('report', 16)} تبليغ</button>
      </div>
      <div class="soc-game-chat hide" id="gmChat">
        <div class="soc-gchat-log" id="gmLog"></div>
        <div class="soc-emojis" id="gmEmoji"><button type="button" data-e="react" title="ضحك">${gicon('react', 22)}</button><button type="button" data-e="clap" title="تصفيق">${gicon('clap', 22)}</button><button type="button" data-e="fire" title="حماس">${gicon('fire', 22)}</button><button type="button" data-e="cool" title="رائع">${gicon('cool', 22)}</button></div>
        <div class="soc-gchat-row">
          <button type="button" id="gmMic" class="soc-mic-btn" title="فتح / كتم المايك للتحدث مع لاعبي الغرفة">${gicon('micOff', 16)} فتح المايك</button>
          <input id="gmIn" maxlength="200" placeholder="اكتب رسالة للاعبين...">
          <button type="button" id="gmSend" title="إرسال">${gicon('send', 18)}</button>
        </div>
      </div>
    </div>`;
    document.body.appendChild(ov);
    SOC.startGameMsgWatch();   // 💬 إشعار الرسائل الخاص داخل شاشة اللعب (يراه اللاعب وحده)

    const spectate = !!opts.spectate;
    const net = {
      mode: mode, gid: gid,
      seat: (typeof opts.seat === 'number') ? opts.seat : (spectate ? -1 : 0),
      room_no: opts.room_no || 0,
      rev: num0(opts.rev),
      turn: num0(opts.turn),
      state: opts.state || null,
      players: opts.players || [],
      spectate: spectate,
      push: function () { },
      onUpdate: null,
      onEnd: null,
      isBot: function (s) { const p = (net.players || []).filter(x => num0(x.seat) === num0(s))[0]; return !!(p && p.bot); }
    };
    // 🏆 عند انتهاء المباراة: تسجيل النتيجة مرّة واحدة فقط لرفع ⭐ النيفو تلقائياً (لا يُسجَّل للمشاهد)
    let resultReported = false;
    net.onEnd = function (win) {
      if (resultReported) return; resultReported = true;
      if (!spectate) reportGameResult(gid, !!win);
    };
    // 👁️ زرّ الانضمام للّعب من وضع المشاهدة (يفتح لك مقعداً في الجولة القادمة)
    if (spectate) {
      const jb = document.createElement('button');
      jb.type = 'button'; jb.className = 'soc-gbtn g'; jb.id = 'gmJoinPlay'; jb.title = 'اترك المشاهدة وانضمّ للّعب في الجولة القادمة';
      jb.innerHTML = gicon('play', 16) + ' انضم للعب';
      jb.onclick = () => { close(); SOC.enterPublicRoom(gid, 0); };
      ov.querySelector('#gmSwitch').parentNode.insertBefore(jb, ov.querySelector('#gmSwitch'));
    }
    const takeBotSeat = async seat => {
      try {
        const d = await api('games/take-bot', { json: { game: gid, phone: SOC.phone(), name: SOC.name(), room_no: net.room_no, seat: seat } });
        close();
        SOC.openGame(gid, { mode: 'room', private: !!d.private, room_no: d.room_no, seat: d.seat, rev: d.rev, turn: d.turn, state: d.state, players: d.players });
      } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر النزول مكان الروبوت')); }
    };
    const paintTakeBot = () => {
      if (!spectate) return;
      const bot = (net.players || []).find(p => p.bot);
      let b = ov.querySelector('#gmTakeBot');
      if (bot && !b) {
        b = document.createElement('button');
        b.type = 'button'; b.id = 'gmTakeBot'; b.className = 'soc-takebot';
        b.textContent = 'انضم مكان الروبوت (Take Bot\'s Seat)';
        b.onclick = () => takeBotSeat(num0(bot.seat));
        const wrap = ov.querySelector('.soc-game-wrap');
        wrap.insertBefore(b, ov.querySelector('#gmPlayers'));
      }
      if (b) b.style.display = bot ? 'block' : 'none';
    };

    let poll = null, evPoll = null, autoJoined = false;
    const stopPoll = () => { if (poll) { clearInterval(poll); poll = null; } };
    const stopEvPoll = () => { if (evPoll) { clearInterval(evPoll); evPoll = null; } };
    const roomEl = ov.querySelector('#gmRoom');
    const paintRoom = () => {
      if (mode !== 'room') { roomEl.textContent = ''; return; }
      const opp = (net.players || []).filter(p => !p.me)[0];
      const tag = spectate ? 'مشاهد' : (isPrivate ? 'خاصة' : 'غرفة');
      const opTxt = opp ? (' · ' + (opp.name || 'لاعب') + (opp.bot ? ' 🤖' : '')) : ' · بانتظار خصم…';
      roomEl.textContent = '· ' + tag + ' #' + net.room_no + opTxt;   // 🧹 سطر واحد نظيف داخل رأس الغرفة
    };
    // 🧑‍🤝‍🧑 شريط اللاعبين حول الطاولة: صورة + اسم + شارة الحالة — النقر على لاعب يفتح بطاقة التعارف السريعة
    const playersEl = ov.querySelector('#gmPlayers');
    const paintPlayers = () => {
      const list = (net.players || []).slice().sort((a, b) => num0(a.seat) - num0(b.seat));
      if (mode !== 'room' || !list.length) { playersEl.innerHTML = ''; return; }
      playersEl.innerHTML = list.map(p => {
        const seat = num0(p.seat);
        const isTurn = !spectate && num0(net.turn) === seat;
        const bd = p.bot ? '<span class="bd bot">روبوت</span>' : (p.me ? '<span class="bd">أنا</span>' : (p.fresh ? '<span class="bd">متصل</span>' : ''));
        const ph = p.phone && !/•/.test(p.phone) ? p.phone : '';
        const take = spectate && p.bot ? '<button type="button" class="soc-takebot" data-takebot="' + seat + '">انضم مكان الروبوت (Take Bot\'s Seat)</button>' : '';
        return `<div class="soc-gpl${isTurn ? ' turn' : ''}" data-p="${esc(ph)}" data-n="${esc(p.name || '')}" data-a="${esc(p.avatar_fid || '')}" data-me="${p.me ? '1' : '0'}" data-bot="${p.bot ? '1' : '0'}" data-seat="${seat}"><div class="av">${userAvatarHTML(p.avatar_fid, '👤')}</div><div class="nm">${esc(p.name || 'لاعب')}</div>${bd}${take}</div>`;
      }).join('');
      playersEl.querySelectorAll('.soc-gpl').forEach(el => el.onclick = e => {
        if (e.target.closest('[data-takebot]')) { takeBotSeat(num0(e.target.closest('[data-takebot]').dataset.takebot)); return; }
        if (spectate && el.dataset.bot === '1') { takeBotSeat(num0(el.dataset.seat)); return; }
        if (el.dataset.me === '1' || el.dataset.bot === '1' || !el.dataset.p) return;
        SOC.gameQuickProfile(el.dataset.p, el.dataset.n, el.dataset.a);
      });
      paintTakeBot();
    };

    // 💬 شريط الدردشة السفلي + 🎙️ المايك (يظهر في وضع الغرفة فقط)
    const chatEl = ov.querySelector('#gmChat'), logEl = ov.querySelector('#gmLog');
    const logAdd = html => { const d = document.createElement('div'); d.innerHTML = html; logEl.appendChild(d); logEl.scrollTop = logEl.scrollHeight; while (logEl.childElementCount > 60) logEl.removeChild(logEl.firstChild); };
    // 🃏 بطاقة ترحيبية أنيقة لكل لاعب يدخل الغرفة: صورته + مستواه (LV) + زرّ إضافة صديق فوري
    const welcomed = {};
    function addWelcome(p) {
      const ph = p.phone && !/•/.test(p.phone) ? p.phone : null;
      if (!ph || welcomed[ph]) return; welcomed[ph] = 1;
      const w = document.createElement('div'); w.className = 'soc-welcome';
      w.innerHTML = `<div class="av">${userAvatarHTML(p.avatar_fid, '👤')}</div>
        <div class="tx"><b>${esc(p.name || 'لاعب')}</b> <span class="lv">LV …</span><small>مرحباً بك في غرفة ${esc(G.name)} — أضفه كصديق وتنافسا في التصنيف!</small></div>
        <button type="button" class="add">${gicon('friend', 15)} إضافة صديق</button>`;
      w.querySelector('.add').onclick = async () => {
        const b = w.querySelector('.add'); b.disabled = true;
        try { await api('games/social', { json: { from_phone: SOC.phone(), to_phone: ph, from_name: SOC.name(), friend: true } }); toast('📨 أُرسل طلب الصداقة إلى ' + (p.name || 'اللاعب')); }
        catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإرسال')); b.disabled = false; }
      };
      fetchGameProfile(ph).then(gp => { if (gp && gp.enabled) { const lv = w.querySelector('.lv'); if (lv) lv.textContent = 'LV ' + (num0(gp.level) || 1); } }).catch(() => { });
      logEl.appendChild(w); logEl.scrollTop = logEl.scrollHeight;
    }
    function floatEmoji(emo, name) {
      let layer = document.querySelector('.soc-float-layer');
      if (!layer) { layer = document.createElement('div'); layer.className = 'soc-float-layer'; document.body.appendChild(layer); }
      const el = document.createElement('div'); el.className = 'soc-float-emoji';
      el.style.left = (10 + Math.random() * 74) + '%';
      el.innerHTML = reactHTML(emo, 40) + '<span class="soc-float-name">' + esc(name || '') + '</span>';
      layer.appendChild(el); setTimeout(() => el.remove(), 2500);
    }
    const postEv = (kind, payload) => api('games/event', { json: { game: gid, phone: SOC.phone(), name: SOC.name(), room_no: net.room_no, kind: kind, payload: payload || '' } }).catch(() => { });

    // 🎙️ صوت الغرفة: 🚀 ZegoCloud الفوري (الأساسي) + WebRTC المحلي (بديل تلقائي) — يُطلب إذن الميكروفون عند الضغط فقط
    let micStream = null, micPC = null, micOn = false, botTimer = null;
    let zgOk = false; const zgUids = {}, zgAudio = {};
    const zgRid = 'g:' + gid + ':' + num0(net.room_no);
    const micBtn = ov.querySelector('#gmMic');
    // 🎬 استقبال صوت اللاعبين فوراً عبر ZegoCloud (عند انضمام أي لاعب للغرفة)
    const zgPlay = function (sid, ms, uid) {
      try { zgUids[uid] = 1; if (uid) zgUids[String(uid).replace(/[^0-9A-Za-z_-]/g, '')] = 1; } catch (e) { }
      // التشغيل يتم داخل المحرك مرة واحدة حتى لا يتكرر صوت المتحدث
    };
    const zgStop = function (sid, uid) {
      try { delete zgUids[uid]; } catch (e) { }
      try { if (zgAudio[uid]) { zgAudio[uid].pause(); delete zgAudio[uid]; } } catch (e) { }
    };
    if (mode === 'room' && SOC.phone()) {
      SOC.zego.join('room_' + gid + '_' + num0(net.room_no), String(SOC.phone() || ''), SOC.name(), { onStream: zgPlay, offStream: zgStop })
        .then(ok => { zgOk = !!ok; })
        .catch(() => { zgOk = false; });
    }
    function newMicPC(withOffer) {
      return new Promise(async resolve => {
        const pc = new RTCPeerConnection(CALL_ICE);
        micPC = pc;
        try { if (micStream) micStream.getTracks().forEach(t => pc.addTrack(t, micStream)); } catch (e) { }
        pc.onicecandidate = ev => { if (ev.candidate) postEv('rtc', JSON.stringify({ t: 'ice', c: ev.candidate })); };
        pc.ontrack = ev => { try { const a = new Audio(); a.srcObject = ev.streams[0]; a.autoplay = true; a.play().catch(() => { }); } catch (e) { } };
        if (withOffer) { const off = await pc.createOffer(); await pc.setLocalDescription(off); postEv('rtc', JSON.stringify({ t: 'offer', sdp: off })); }
        resolve(pc);
      });
    }
    async function micEnable() {
      try { micStream = await micGetUserMedia(); }
      catch (e) { toast('⚠️ تعذّر الوصول للميكروفون — اسمح بالإذن من المتصفح'); return; }
      micOn = true; micBtn.classList.add('on'); micBtn.classList.add('live'); micBtn.innerHTML = gicon('mic', 16) + ' كتم المايك';
      postEv('mic', 'on'); logAdd('<div class="sys">' + gicon('mic', 14) + ' فتحت المايك — تحدّث الآن مع اللاعبين</div>');
      // ☁️ أولاً: البثّ الفوري عبر ZegoCloud (جودة عالية وزمن شبه معدوم)
      if (zgOk) {
        try { const zok = await SOC.zego.publish('room_' + gid + '_' + num0(net.room_no) + '_' + String(SOC.phone() || ''), null, false); if (zok) return; zgOk = false; }
        catch (e) { console.error('رفض المتصفح إذن الميكروفون', e); zgOk = false; }
      }
      await newMicPC(true);   // 🔁 البديل التلقائي: WebRTC المحلي
    }
    function micDisable() {
      micOn = false; micBtn.classList.remove('on'); micBtn.classList.remove('live'); micBtn.innerHTML = gicon('micOff', 16) + ' فتح المايك';
      postEv('mic', 'off'); logAdd('<div class="sys">' + gicon('micOff', 14) + ' كتمت المايك</div>');
      try { SOC.zego.unpublish(); } catch (e) { }   // ☁️ إيقاف بثّ Zego فوراً
      try { if (micStream) micStream.getTracks().forEach(t => t.stop()); } catch (e) { }
      try { if (micPC) micPC.close(); } catch (e) { }
      micStream = null; micPC = null;
    }
    async function handleRtc(payload, fromPhone) {
      let m; try { m = JSON.parse(payload); } catch (e) { return; }
      if (!m || !m.t) return;
      if (zgOk && fromPhone && SOC.zego.heard(fromPhone)) return;   // 🚫 صوته يصل فوراً عبر Zego — لا نكرّره
      if (m.t === 'offer') {
        if (!micOn) return;                                  // نستقبل الصوت فقط إن فتحنا المايك بأنفسنا
        const pc = micPC || await newMicPC(false);
        try { await pc.setRemoteDescription(m.sdp); const ans = await pc.createAnswer(); await pc.setLocalDescription(ans); postEv('rtc', JSON.stringify({ t: 'answer', sdp: ans })); } catch (e) { }
      } else if (m.t === 'answer') { try { if (micPC) await micPC.setRemoteDescription(m.sdp); } catch (e) { } }
      else if (m.t === 'ice') { try { if (micPC) await micPC.addIceCandidate(m.c); } catch (e) { } }
    }
    micBtn.onclick = () => { if (micOn) micDisable(); else micEnable(); };

    let lastChatter = null, evCursor = 0;
    function handleEvents(events) {
      for (const e of events) {
        if (e.mine) continue;                                // رسائلي ظهرت محلياً
        if (e.kind === 'chat') { lastChatter = { name: e.name, phone: e.phone || (lastChatter && lastChatter.phone) }; logAdd(`<div><b style="color:#f5d76e">${esc(e.name)}</b>: ${esc(e.payload || '')}</div>`); }
        else if (e.kind === 'react') { lastChatter = { name: e.name, phone: e.phone || (lastChatter && lastChatter.phone) }; floatEmoji(e.payload, e.name); }
        else if (e.kind === 'gift') { const gk = String(e.payload || '').split('|')[0]; SOC.playGiftFx(gk, e.name); logAdd(`<div class="sys">🎁 ${esc(e.name)} أهدى هدية</div>`); }
        else if (e.kind === 'mic') { logAdd(`<div class="sys">🎙️ ${esc(e.name)} ${e.payload === 'on' ? 'فتح المايك' : 'كتم المايك'}</div>`); }
        else if (e.kind === 'rtc') { handleRtc(e.payload, e.phone); }
      }
    }
    const startEvPoll = () => {
      stopEvPoll();
      evPoll = setInterval(async () => {
        if (!document.body.contains(ov)) { stopEvPoll(); return; }
        try {
          const d = await api('games/events?game=' + encodeURIComponent(gid) + '&phone=' + encodeURIComponent(SOC.phone() || '') + '&room_no=' + encodeURIComponent(net.room_no) + '&since=' + evCursor);
          if (!d || d.gone) return;
          evCursor = num0(d.cursor) || evCursor;
          handleEvents(d.events || []);
        } catch (e) { }
      }, 1300);
    };

    const close = () => {
      stopPoll(); stopEvPoll(); clearTimeout(botTimer);
      try { SOC.stopGameMsgWatch(); } catch (e) { }
      try { micDisable(); } catch (e) { }
      try { SOC.zego.leave(); } catch (e) { }   // ☁️ مغادرة غرفة Zego عند الخروج
      try { if (net._cleanup) net._cleanup(); } catch (e) { }
      try { if (GAMES._cleanup) { GAMES._cleanup(); GAMES._cleanup = null; } } catch (e) { }
      ov.remove();
    };

    // 🥊 شاشة المواجهة والانتظار (Pre-Game Lobby & VS Matchmaking): شعار اللعبة 3D + مقاعد دائرية + VS ذهبية
    const bodyEl = ov.querySelector('#gmBody');
    let lobbyLayer = null;
    const lvFetched = {};
    const seatHTML = p => p
      ? `<div class="soc-seat" data-p="${esc(p.phone && !/•/.test(p.phone) ? p.phone : '')}" data-n="${esc(p.name || '')}" data-a="${esc(p.avatar_fid || '')}" data-me="${p.me ? '1' : '0'}" data-bot="${p.bot ? '1' : '0'}"><div class="av">${userAvatarHTML(p.avatar_fid, '👤')}</div><div class="nm">${esc(p.name || 'لاعب')}</div>${p.bot ? '<div class="bot">روبوت</div>' : '<div class="lv">LV</div>'}</div>`
      : `<div class="soc-seat empty"><div class="av">${gicon('user', 22)}</div><div class="nm">مقعد شاغر</div></div>`;
    function paintLobby() {
      if (!lobbyLayer || !document.body.contains(lobbyLayer)) return;
      const ps = (net.players || []).slice(0, 4);
      const seats = [ps[0] || null, ps[1] || null];
      lobbyLayer.innerHTML = `<div class="logo">${gameIco(gid, 84)}</div>
        <h3>${G.name}</h3>
        <div class="sub">${mode === 'room' ? ('غرفة #' + net.room_no + ' — بانتظار بدء اللعبة') : 'لعبة سريعة — استعد للانطلاق'}</div>
        <div class="seats">${seats.map(seatHTML).join('<span class="soc-vs">VS</span>')}</div>
        <div class="rdy">${gicon('check', 12)} ${seats.filter(Boolean).length}/2 لاعب · تُكمل المقاعد الشاغرة تلقائياً بروبوت ذكي فوري</div>
        <div class="acts">
          <button type="button" class="go" id="lbGo">${gicon('play', 18)} استعد</button>
          ${mode === 'room' ? '' : `<button type="button" class="inv" id="lbPub">${gicon('room', 18)} مطابقة عامة</button>`}
          <button type="button" class="inv" id="lbInv">${gicon('invite', 18)} دعوة أصدقاء</button>
        </div>`;
      lobbyLayer.querySelector('#lbGo').onclick = () => { hideLobby(); };
      const lbPub = lobbyLayer.querySelector('#lbPub'); if (lbPub) lbPub.onclick = () => { close(); SOC.enterPublicRoom(gid); };
      lobbyLayer.querySelector('#lbInv').onclick = () => { if (SOC.voiceInviteMenu) SOC.voiceInviteMenu('game', gid, ''); };
      lobbyLayer.querySelectorAll('.soc-seat').forEach(el => el.onclick = () => { if (el.dataset.me === '1' || el.dataset.bot === '1' || !el.dataset.p) return; SOC.gameQuickProfile(el.dataset.p, el.dataset.n, el.dataset.a); });
      seats.forEach((p, i) => {
        if (!p) return; const ph = p.phone && !/•/.test(p.phone) ? p.phone : null; if (!ph || lvFetched[ph]) return;
        lvFetched[ph] = 1;
        fetchGameProfile(ph).then(gp => { if (!gp || !gp.enabled || !lobbyLayer) return; const el = lobbyLayer.querySelectorAll('.soc-seat')[i]; const lv = el && el.querySelector('.lv'); if (lv) lv.textContent = 'LV ' + (num0(gp.level) || 1); }).catch(() => { });
      });
    }
    function showLobby() {
      if (lobbyLayer) return;
      lobbyLayer = document.createElement('div'); lobbyLayer.className = 'soc-lobby';
      bodyEl.appendChild(lobbyLayer);
      paintLobby();
    }
    // 🧹 إخفاء شاشة «بانتظار بدء اللعبة VS» نهائياً — تُستدعى بمجرد بدء اللعب حتى لا تغطّي اللوح
    function hideLobby() {
      try {
        (ov.querySelectorAll ? ov.querySelectorAll('.soc-lobby') : []).forEach(el => {
          el.classList.add('gone');
          el.style.setProperty('display', 'none', 'important');
          el.remove();
        });
      } catch (e) { }
      lobbyLayer = null;
      try { const b = ov.querySelector('#gmBody'); if (b) b.classList.add('gm-live'); } catch (e) { }
    }
    net.dismissLobby = hideLobby;
    // 🖐️ أي لمسة على اللوح (خارج أزرار اللوبي) تُزيل شاشة VS فوراً ويكون اللعب ظاهراً باللمس
    bodyEl.addEventListener('pointerdown', e => {
      if (!lobbyLayer) return;
      if (e.target && e.target.closest && e.target.closest('button')) return;
      hideLobby();
    });

    if (mode === 'room') {
      chatEl.classList.remove('hide');
      logAdd('<div class="sys">' + CHARTER_TEXT + '</div>');
      // 👁️ المشاهد يقرأ اللعب فقط: لا يكتب حالة الغرفة، والمايك مكتوم (يتفاعل بالهدايا والدردشة)
      if (spectate) micBtn.classList.add('hide');
      net.push = spectate ? function () { } : function (state, turn) {
        net.turn = (typeof turn === 'number') ? turn : net.turn;
        gameNetState(gid, net.room_no, state, net.turn).then(r => { if (r && typeof r.rev === 'number') net.rev = r.rev; }).catch(() => { });
      };
      const startPoll = () => {
        stopPoll();
        poll = setInterval(async () => {
          if (!document.body.contains(ov)) { stopPoll(); return; }
          try {
            const d = await gameNetRoom(gid, net.room_no);
            if (!d || d.gone) { stopPoll(); toast('⚠️ انتهت الغرفة'); close(); return; }
            net.players = d.players || []; paintRoom(); paintPlayers(); paintTakeBot();
            const vEl = ov.querySelector('#gmViewers');
            if (vEl) { const vn = num0(d.viewers); const n2 = ov.querySelector('#gmViewersN'); if (n2) n2.textContent = vn; vEl.classList.toggle('hide', vn <= 0); }   // 👁️ عدّاد المشاهدين الحيّ
            if (lobbyLayer && ((net.players || []).filter(p => !p.me).length >= 1 || net.state)) hideLobby();   // 🧹 بدء اللعب أو وصول الخصم ⇒ إخفاء VS نهائياً
            if (lobbyLayer) paintLobby();
            (net.players || []).forEach(p => { if (!p.me && !p.bot) addWelcome(p); });
            if (typeof d.rev === 'number' && d.rev !== net.rev) {
              net.rev = d.rev; net.turn = num0(d.turn);
              if (net.onUpdate) net.onUpdate(d.state, net.seat, net.players);
            }
            // 👁️➡️🎮 بعد انتهاء الجولة: يدخل المشاهد تلقائياً الجولة القادمة ليلعب معهم
            if (spectate && !autoJoined && GAMES._over && GAMES._over()) {
              autoJoined = true; toast('🎮 انتهت الجولة — انضممت للّعب!');
              close(); SOC.enterPublicRoom(gid, 0);
            }
          } catch (e) { /* تجاهل أخطاء الشبكة المؤقتة */ }
        }, 450);
      };
      ov.querySelector('#gmSwitch').onclick = async () => {
        if (spectate) { close(); SOC.enterPublicRoom(gid, 0); return; }   // 👁️ المشاهد يترك المشاهدة ويلعب
        stopPoll(); stopEvPoll();
        try {
          const d = await gameNetSwitch(gid, net.room_no);
          net.room_no = d.room_no; net.seat = d.seat; net.rev = num0(d.rev); net.turn = num0(d.turn);
          net.state = d.state; net.players = d.players || [];
          paintRoom(); paintPlayers();
          if (net.onUpdate) net.onUpdate(d.state, net.seat, net.players);
          startPoll(); startEvPoll();
          toast('🔄 انتقلت إلى غرفة رقم ' + d.room_no + ' 🌐');
        } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر تبديل الغرفة')); startPoll(); startEvPoll(); }
      };
      paintRoom(); paintPlayers(); startPoll(); startEvPoll();
      (net.players || []).forEach(p => { if (!p.me && !p.bot) addWelcome(p); });
      // إرسال نص/تفاعل إلى لاعبي نفس الغرفة
      const inp = ov.querySelector('#gmIn');
      const sendChat = () => { const txt = (inp.value || '').trim(); if (!txt) return; inp.value = ''; logAdd(`<div class="me"><b>أنا</b>: ${esc(txt)}</div>`); postEv('chat', txt); };
      ov.querySelector('#gmSend').onclick = sendChat;
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') sendChat(); });
      ov.querySelectorAll('#gmEmoji [data-e]').forEach(b => b.onclick = () => { const emo = b.dataset.e; floatEmoji(emo, 'أنا'); postEv('react', emo); });
      // 🛡️ تبليغ مع لقطة شاشة عن آخر لاعب تفاعل في الغرفة
      ov.querySelector('#gmReport').onclick = () => {
        const tgt = lastChatter && lastChatter.phone;
        if (!tgt) { toast('⚠️ لا يمكن تحديد اللاعب للتبليغ عنه — انتظر رسالة أو تفاعلاً منه'); return; }
        SOC.reportWithShot({ target: tgt, targetName: lastChatter.name, context: 'لعبة ' + G.name + ' — غرفة #' + net.room_no, el: ov.querySelector('.soc-game-wrap') });
      };
    } else {
      // في الوضع الفردي (لعب مع صديق على نفس الجهاز): الزرّ 🎮 يحوّل اللاعب فوراً إلى غرفة عامة
      ov.querySelector('#gmSwitch').onclick = () => { close(); SOC.enterPublicRoom(gid); };
      ov.querySelector('#gmReport').classList.add('hide');
    }

    ov.querySelector('#gmShare').onclick = () => { const r = GAMES._result ? GAMES._result() : (G.result ? G.result() : ''); if (r) SOC.shareGameResult(gid, r); };
    // 📤 شارك / ادعُ أصدقاءك (داخل المنصة وخارجها) إلى هذه اللعبة
    if (ov.querySelector('#gmInvite')) ov.querySelector('#gmInvite').onclick = () => { if (SOC.voiceInviteMenu) SOC.voiceInviteMenu('game', gid, ''); };
    // 🎁 هدية: في الغرفة تُبثّ لمشاهدة اللاعبين، وفي الوضع الفردي تُرسل للصديق
    ov.querySelector('#gmGift').onclick = () => {
      const opp = mode === 'room' ? (net.players || []).filter(p => !p.me && !p.bot)[0] : null;
      SOC.openGiftBox({
        context: mode === 'room' ? 'game' : 'chat', game: gid, room_no: mode === 'room' ? net.room_no : null,
        to_phone: opp && opp.phone && !/•/.test(opp.phone) ? opp.phone : null,
        to_name: opp ? opp.name : null,
        onSent: mode === 'room' ? (k) => { logAdd('<div class="sys">🎁 أهديت هدية للغرفة</div>'); postEv('gift', k); } : null
      });
    };
    const gmTu = ov.querySelector('#gmTopup'); if (gmTu) gmTu.onclick = () => SOC.openTopup();
    ov.querySelector('#gmExit').onclick = () => { if (mode === 'room') { close(); gameNetLeave(gid); toast('❌ خرجت من الغرفة'); } else close(); };

    GAMES._result = null; GAMES._cleanup = null; GAMES._over = null;
    G.mount(ov.querySelector('#gmBody'), ov.querySelector('#gmFoot'), net);
    const boardReady = () => ((net.players || []).filter(p => !p.me).length >= 1) || !!net.state;
    if (mode === 'room' && !boardReady()) showLobby();
    else hideLobby();
  };

  // ---------------------------------------------------------------
  //  ⏱️ مؤقّت الدور (15 ثانية) + 🤖 الروبوت البديل عند الغفلة (وضع الغرفة فقط)
  //   • بعد 15 ثانية دون لعب ⇒ يلعب النظام عنك النقلة الأولى تلقائياً
  //   • إن بقيت غائباً ⇒ يتولّى 🤖 روبوت اللعب مكانك حتى نهاية المباراة (يُلغى بأي لمسة منك)
  // ---------------------------------------------------------------
  function gameTurnGuard(net) {
    const g = { timer: null, auto: false, left: 0, key: 0, host: null, fire: null };
    g.tickPaint = () => { const el = g.host ? g.host.querySelector('.soc-turn-timer') : null; if (el) el.textContent = g.auto ? '🤖 الروبوت يلعب مكانك…' : ('⏱️ ' + g.left + ' ث'); };
    g.stop = () => { if (g.timer) { clearInterval(g.timer); g.timer = null; } };
    g.arm = (host, startLeft, fireFn) => {
      g.stop(); g.host = host; g.fire = fireFn; g.left = num0(startLeft) || 15;
      const k = ++g.key;
      g.tickPaint();
      g.timer = setInterval(() => {
        if (k !== g.key) return;
        if (!g.host || !document.body.contains(g.host)) { g.stop(); return; }
        g.left--;
        g.tickPaint();
        if (g.left <= 0) { g.stop(); g.auto = true; try { g.fire(); } catch (e) { } }
      }, 1000);
    };
    g.userActed = () => { g.auto = false; g.stop(); };   // 🖐️ عاد اللاعب ⇒ إلغاء الروبوت البديل
    g.clear = () => { g.auto = false; g.stop(); };
    return g;
  }

  // 🎲 لودو كلاسيكي حقيقي على رقعة 15×15 (4 بيوت + 16 قطعة زجاجية + نرد) — فردي/غرفة + مزامنة + 🤖 + ⏱️15ث
  function mountLudo(body, foot, net) {
    const local = net.mode !== 'room';
    const meSeat = num0(net.seat);
    const START = [0, 26];                        // خانتا الانطلاق على الحلقة (52 خانة)
    const SAFE = { 0: 1, 8: 1, 13: 1, 21: 1, 26: 1, 34: 1, 39: 1, 47: 1 };   // خانات آمنة (نجمة)
    const RING = [[1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0], [7, 0], [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6], [14, 7], [14, 8], [13, 8], [12, 8], [11, 8], [10, 8], [9, 8], [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14], [7, 14], [6, 14], [6, 13], [6, 12], [6, 11], [6, 10], [6, 9], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8], [0, 7], [0, 6]];
    const HOME = [[[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [7, 7]], [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [7, 7]]];
    const HCOL = ['#ef4444', '#eab308'];          // المقعدان النشطان: 🔴 أحمر (أعلى-يسار) · 🟡 أصفر (أسفل-يمين)
    // 🏠 البيوت الأربعة كلاسيكية Ludo King في الزوايا: أحمر أعلى-يسار · أخضر أعلى-يمين · أصفر أسفل-يمين · أزرق أسفل-يسار
    const HOUSES = [
      { x: 0, y: 0, c: '#ef4444' },   // 🔴 أعلى يسار (مقعد 0)
      { x: 9, y: 0, c: '#22c55e' },   // 🟢 أعلى يمين
      { x: 9, y: 9, c: '#eab308' },   // 🟡 أسفل يمين (مقعد 1)
      { x: 0, y: 9, c: '#3b82f6' }    // 🔵 أسفل يسار
    ];
    const fresh = () => ({ tok: [[-1, -1, -1, -1], [-1, -1, -1, -1]], turn: 0, last: 0, over: false });
    const blank = fresh();
    let S = (net.state && net.state.tok) ? Object.assign(fresh(), net.state) : blank;
    let legal = [];                               // القطع القابلة للحركة بعد الرمي (تنتظر اختيار اللاعب)
    let botTimer = null;
    const guard = gameTurnGuard(net);             // ⏱️ 15ث + 🤖 الروبوت البديل عند الغفلة (وضع الغرفة)
    const baseIsBot = net.isBot;
    net.isBot = function (s) { return baseIsBot(s) || (!local && num0(s) === meSeat && guard.auto); };
    // ---- 🎯 رقعة HiDPI Retina مربّعة كاملة + 🎲 صندوق النرد التفاعلي 3D ----
    const stage = document.createElement('div');
    stage.style.cssText = 'position:relative;display:block;width:100%;max-width:420px;margin:0 auto';
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;width:100%;aspect-ratio:1/1;border-radius:18px;touch-action:none;box-shadow:0 12px 34px rgba(0,0,0,.55)';
    const diceEl = document.createElement('div');
    diceEl.className = 'lu-dice p0';
    diceEl.title = 'ارمِ النرد';
    diceEl.innerHTML = '<i class="pip"></i><i class="pip"></i><i class="pip"></i><i class="pip"></i><i class="pip"></i><i class="pip"></i><i class="pip"></i><i class="pip"></i><i class="pip"></i>';
    stage.appendChild(canvas); stage.appendChild(diceEl);
    body.innerHTML = ''; body.appendChild(stage);
    const DIE_PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
    const paintDie = v => { const on = DIE_PIPS[v] || []; for (let i = 0; i < 9; i++) { const p = diceEl.children[i]; if (p) p.style.visibility = on.indexOf(i) >= 0 ? 'visible' : 'hidden'; } };
    paintDie(0);
    const ctx = canvas.getContext('2d');
    let X = 360, CS = 24, DPR = 1;
    const px = (c, r) => ({ x: c * CS + CS / 2, y: r * CS + CS / 2 });
    const cellAt = a => RING[((a % 52) + 52) % 52];
    const absCell = (seat, t) => (START[seat] + t) % 52;
    const baseXY = (seat, k) => { const h = seat === 0 ? { x: 0, y: 0 } : { x: 9, y: 9 }; const cc = k % 2, rr = Math.floor(k / 2); return { x: (h.x + 1.55 + cc * 2) * CS, y: (h.y + 1.55 + rr * 2) * CS }; };
    const cellXY = (seat, t) => { if (t < 0 || t > 57) return null; if (t <= 51) { const c = cellAt(absCell(seat, t)); return px(c[0], c[1]); } const h = HOME[seat][t - 52]; return px(h[0], h[1]); };
    function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
    // 🔊 أصوات واقعية مولّدة داخلياً (WebAudio) — بلا أي ملفات خارجية
    let ac = null;
    function sfx(f, d, vol, type) { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); const o = ac.createOscillator(), g = ac.createGain(); o.type = type || 'triangle'; o.frequency.value = f; g.gain.value = vol; g.connect(ac.destination); o.connect(g); const t = ac.currentTime; g.gain.exponentialRampToValueAtTime(0.0001, t + (d || 0.07)); o.start(t); o.stop(t + (d || 0.07)); } catch (e) { } }
    // 🎯 دبوس لودو لامع ثلاثي الأبعاد (3D Glossy Pin)
    function pin(cx, cy, rad, col) {
      ctx.beginPath(); ctx.ellipse(cx, cy + rad * 0.85, rad * 0.95, rad * 0.42, 0, 0, 7); ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fill();
      const g = ctx.createRadialGradient(cx - rad * 0.4, cy - rad * 0.5, rad * 0.08, cx, cy, rad);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.36, col); g.addColorStop(1, 'rgba(0,0,0,.55)');
      ctx.beginPath(); ctx.arc(cx, cy, rad, 0, 7); ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = Math.max(1, rad * 0.18); ctx.strokeStyle = 'rgba(255,231,150,.9)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx - rad * 0.32, cy - rad * 0.38, rad * 0.34, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.fill();
      ctx.beginPath(); ctx.arc(cx - rad * 0.16, cy - rad * 0.16, rad * 0.13, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fill();
    }
    // ⭐ نجمة ذهبية (الخانات الآمنة)
    function star(cx, cy, r, col) {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) { const ang = -Math.PI / 2 + i * Math.PI / 5, rr = (i % 2) ? r * 0.46 : r, sx = cx + Math.cos(ang) * rr, sy = cy + Math.sin(ang) * rr; if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy); }
      ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = 1; ctx.stroke();
    }
    // ➡️ سهم خانة الانطلاق
    function arrow(c, r, col) {
      const p = px(c, r);
      ctx.beginPath();
      ctx.moveTo(p.x - CS * 0.22, p.y - CS * 0.07); ctx.lineTo(p.x + CS * 0.14, p.y - CS * 0.07); ctx.lineTo(p.x + CS * 0.14, p.y - CS * 0.24); ctx.lineTo(p.x + CS * 0.36, p.y); ctx.lineTo(p.x + CS * 0.14, p.y + CS * 0.24); ctx.lineTo(p.x + CS * 0.14, p.y + CS * 0.07); ctx.lineTo(p.x - CS * 0.22, p.y + CS * 0.07); ctx.closePath();
      ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.1; ctx.stroke();
    }
    // ⬜ خانة مسار مرسومة بدقّة (مربّع مستدير الحواف)
    function cellSq(c, r, fill, stroke) {
      const x = c * CS + CS * 0.05, y = r * CS + CS * 0.05, s = CS * 0.9;
      rrect(x, y, s, s, CS * 0.18); ctx.fillStyle = fill; ctx.fill();
      ctx.strokeStyle = stroke || 'rgba(120,110,90,.42)'; ctx.lineWidth = 1; ctx.stroke();
    }
    let anim = null, burst = null, raf = null;
    function animPos() { if (!anim) return null; const pts = anim.pts; if (anim.i >= pts.length - 1) return pts[pts.length - 1]; const a = pts[anim.i], b = pts[anim.i + 1]; return { x: a.x + (b.x - a.x) * anim.t, y: a.y + (b.y - a.y) * anim.t }; }
    function render() {
      ctx.clearRect(0, 0, X, X);
      // 🟦 خلفية ملكية زرقاء داكنة محيطة بالرقعة
      const bg = ctx.createLinearGradient(0, 0, X, X);
      bg.addColorStop(0, '#1c2f78'); bg.addColorStop(0.5, '#0e1a4d'); bg.addColorStop(1, '#1c2f78');
      ctx.fillStyle = bg; rrect(0, 0, X, X, 18); ctx.fill();
      ctx.strokeStyle = 'rgba(212,175,55,.75)'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.fillStyle = '#f7f4ea'; rrect(1.5, 1.5, X - 3, X - 3, 16); ctx.fill();
      // 🏠 البيوت الأربعة الكبيرة في الزوايا + 4 دوائر بيضاء بداخل كل بيت
      HOUSES.forEach(hh => {
        ctx.fillStyle = hh.c; rrect(hh.x * CS + CS * 0.28, hh.y * CS + CS * 0.28, CS * 5.44, CS * 5.44, 14); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.94)'; rrect((hh.x + 0.9) * CS, (hh.y + 0.9) * CS, CS * 4.2, CS * 4.2, 12); ctx.fill();
        for (let k = 0; k < 4; k++) { const cc = k % 2, rr = Math.floor(k / 2), cx = (hh.x + 1.55 + cc * 2) * CS, cy = (hh.y + 1.55 + rr * 2) * CS; ctx.beginPath(); ctx.arc(cx, cy, CS * 0.62, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 1.4; ctx.stroke(); }
      });
      // ⬜ مسار الحلقة الأبيض الناصع (52 خانة مقسّمة بدقّة)
      for (let i = 0; i < 52; i++) cellSq(RING[i][0], RING[i][1], '#ffffff');
      // 🔴🟡 خانتا الانطلاق الملوّنتان + الأسهم
      cellSq(RING[START[0]][0], RING[START[0]][1], HCOL[0]);
      cellSq(RING[START[1]][0], RING[START[1]][1], HCOL[1]);
      arrow(RING[START[0]][0], RING[START[0]][1], HCOL[0]);
      arrow(RING[START[1]][0], RING[START[1]][1], HCOL[1]);
      // 🎨 ممرّات البيت الملوّنة
      HCOL.forEach((col, seat) => { HOME[seat].forEach((h, idx) => { if (idx === HOME[seat].length - 1) return; cellSq(h[0], h[1], col, 'rgba(0,0,0,.22)'); }); });
      // ⭐ النجمة الذهبية الآمنة (خانات النجمة)
      for (const key in SAFE) { const ki = num0(key); if (ki === START[0] || ki === START[1]) continue; const c = RING[ki]; if (!c) continue; const p = px(c[0], c[1]); star(p.x, p.y, CS * 0.34, '#f3c64b'); }
      // 🏆 المثلث المركزي الرباعي الملوّن للفوز
      const ctr = px(7, 7), hs = CS * 1.5, qL = ctr.x - hs, qR = ctr.x + hs, qT = ctr.y - hs, qB = ctr.y + hs;
      const tri = (ax, ay, bx, by, cx2, cy2, col) => { ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx2, cy2); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); };
      tri(qL, qT, qR, qT, ctr.x, ctr.y, '#22c55e');   // 🟢 أعلى
      tri(qR, qT, qR, qB, ctr.x, ctr.y, HCOL[1]);      // 🟡 يمين
      tri(qR, qB, qL, qB, ctr.x, ctr.y, '#3b82f6');   // 🔵 أسفل
      tri(qL, qB, qL, qT, ctr.x, ctr.y, HCOL[0]);      // 🔴 يسار
      ctx.beginPath(); ctx.rect(qL, qT, hs * 2, hs * 2); ctx.strokeStyle = 'rgba(120,90,30,.55)'; ctx.lineWidth = 2; ctx.stroke();
      // 🎯 القطع الـ16 اللامعة (المسموح نقلها تنبض ذهبياً) + القطعة المتحرّكة + انفجار الأكل
      const pulse = 0.5 + 0.5 * Math.sin(Date.now() / 220);
      for (let seat = 0; seat < 2; seat++) for (let k = 0; k < 4; k++) {
        if (anim && anim.seat === seat && anim.k === k) continue;
        const t = S.tok[seat][k];
        const p = t < 0 ? baseXY(seat, k) : cellXY(seat, Math.min(t, 57));
        if (!p) continue;
        if (canAct() && seat === S.turn && legal.indexOf(k) >= 0) { ctx.beginPath(); ctx.arc(p.x, p.y, CS * (0.5 + 0.16 * pulse), 0, 7); ctx.fillStyle = 'rgba(255,214,64,' + (0.3 + 0.4 * pulse) + ')'; ctx.fill(); }
        pin(p.x, p.y, CS * 0.36, HCOL[seat]);
      }
      if (anim) { const ap = animPos(); if (ap) pin(ap.x, ap.y, CS * 0.4, HCOL[anim.seat]); }
      if (burst) { const kk = Math.min(1, (Date.now() - burst.t0) / 520); ctx.beginPath(); ctx.arc(burst.x, burst.y, CS * (0.35 + kk * 1.5), 0, 7); ctx.strokeStyle = 'rgba(255,232,120,' + (1 - kk) + ')'; ctx.lineWidth = 5 * (1 - kk) + 1; ctx.stroke(); }
    }
    // 🔁 حلقة الرسم: تنبض القطع المسموح بها + تُحرّك القطعة خطوة بخطوة + تُظهر الانفجار
    function loop() {
      let more = false;
      if (anim) {
        anim.t += 0.26;
        if (anim.t >= 1) { anim.t = 0; anim.i++; try { sfx(540 + Math.random() * 140, 0.04, 0.05, 'square'); } catch (e) { } if (anim.i >= anim.pts.length - 1) { const cb = anim.end; anim = null; if (cb) cb(); } }
        if (anim) more = true;
      }
      if (burst) { if (Date.now() - burst.t0 < 560) more = true; else burst = null; }
      if (legal.length && !anim) more = true;
      render();
      raf = more ? requestAnimationFrame(loop) : null;
    }
    function kick() { if (!raf) raf = requestAnimationFrame(loop); }
    function fit() {
      const avail = Math.max(240, Math.min(stage.clientWidth || body.clientWidth || 360, 420));
      X = avail; CS = X / 15;
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(X * DPR); canvas.height = Math.round(X * DPR);
      canvas.style.width = '100%'; canvas.style.height = 'auto';
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      render();
    }
    const canAct = () => !S.over && (local || (S.turn === meSeat && !guard.auto));
    const who = s => local ? (s === 0 ? 'أنت' : 'صديقك') : (s === meSeat ? 'أنت' : 'الخصم');
    function legalMoves(seat, d) { const out = []; for (let k = 0; k < 4; k++) { const t = S.tok[seat][k]; if (t === 57) continue; if (t < 0) { if (d === 6) out.push(k); continue; } if (t + d <= 57) out.push(k); } return out; }
    function applyMove(seat, k, d) {
      const tok = S.tok.map(a => a.slice());
      tok[seat][k] = tok[seat][k] < 0 ? 0 : Math.min(57, tok[seat][k] + d);
      let captured = false;
      const nt = tok[seat][k];
      if (nt <= 51) {
        const cell = absCell(seat, nt);
        if (!SAFE[cell]) { const opp = 1 - seat; for (let j = 0; j < 4; j++) { const ot = tok[opp][j]; if (ot >= 0 && ot <= 51 && absCell(opp, ot) === cell) { tok[opp][j] = -1; captured = true; } } }
      }
      return { tok: tok, captured: captured, done: tok[seat].every(x => x === 57) };
    }
    function paintTurnTimer() {
      const el = foot.querySelector('.soc-turn-timer'); if (!el) return;
      if (local || S.over) { el.style.display = 'none'; return; }
      el.style.display = '';
      if (guard.auto) el.textContent = '🤖 الروبوت يلعب مكانك…';
      else if (S.turn === meSeat) el.textContent = '⏱️ ' + (guard.left || 15) + ' ث';
      else el.textContent = '⏳ دور الخصم…';
    }
    function armGuard() { if (local || S.over || S.turn !== meSeat) { guard.stop(); return; } if (guard.auto) return; guard.arm(foot, 15, () => { guard.auto = true; paintTurnTimer(); autoNow(); }); }
    function autoNow() { if (!local && S && !S.over && S.turn === meSeat) { if (legal.length) movePiece(meSeat, legal[0], S.last); else doRoll(); } }
    const onBack = () => { if (guard.auto) { guard.userActed(); paintTurnTimer(); armGuard(); } };
    body.addEventListener('pointerdown', onBack); foot.addEventListener('pointerdown', onBack);
    function movePiece(seat, k, d) {
      if (anim) return;
      if (!guard.auto) guard.stop();
      const from = S.tok[seat][k];
      const r = applyMove(seat, k, d);
      legal = [];
      const extra = (d === 6 || r.captured);
      const over = r.done;
      const finish = () => {
        S = { tok: r.tok, turn: over ? seat : (extra ? seat : 1 - seat), last: d, over: over };
        if (r.captured) toast('🔥 أصبت قطعة الخصم وأعدتها إلى بيته!');
        if (extra && !over) toast('🎲 حصلت على دور إضافي!');
        paint(); net.push(S, S.turn);            // ⚡ انتقال الدور في نفس اللحظة
        if (over && net.onEnd) net.onEnd(seat === (local ? 0 : meSeat));
        botTurn();
      };
      // 🚶 بناء مسار الحركة خطوة بخطوة (خانة بخانة)
      const pts = [];
      if (from < 0) { const b = baseXY(seat, k), c = cellXY(seat, 0); if (b) pts.push(b); if (c) pts.push(c); }
      else { for (let t = from; t <= Math.min(57, from + d); t++) { const p = cellXY(seat, t); if (p) pts.push(p); } }
      if (pts.length >= 2) {
        anim = {
          seat: seat, k: k, pts: pts, i: 0, t: 0,
          end: () => {
            if (r.captured) { const lp = pts[pts.length - 1]; burst = { x: lp.x, y: lp.y, t0: Date.now() }; try { sfx(110, 0.32, 0.1, 'sawtooth'); } catch (e) { } }
            finish();
          }
        };
        try { sfx(320, 0.06, 0.045, 'triangle'); } catch (e) { }
        kick();
      } else finish();
    }
    function doRoll() {
      if (S.over || anim) return;
      const d = 1 + Math.floor(Math.random() * 6); const seat = S.turn;
      paintDie(d);
      diceEl.classList.remove('roll'); void diceEl.offsetWidth; diceEl.classList.add('roll');
      try { sfx(190, 0.14, 0.06, 'square'); } catch (e) { }
      if (!guard.auto) guard.stop();
      const moves = legalMoves(seat, d);
      if (!moves.length) { S = Object.assign({}, S, { last: d, turn: 1 - seat }); legal = []; paint(); net.push(S, S.turn); botTurn(); return; }
      if (moves.length === 1) { legal = moves; movePiece(seat, moves[0], d); return; }
      legal = moves;
      if (moves.length === 1) { movePiece(seat, moves[0], d); return; }
      S = Object.assign({}, S, { last: d }); paint(); botTurn();   // انتظر اختيار اللاعب
    }
    function roll() {
      if (!canAct()) { toast(local ? 'انتهت اللعبة' : (guard.auto ? '🤖 الروبوت يلعب عنك الآن — المس الشاشة للعودة' : '⏳ ليس دورك')); return; }
      if (guard.auto) guard.userActed();
      if (anim) { toast('⏳ القطعة تتحرّك…'); return; }
      if (legal.length) { toast('اختر قطعة متوهّجة للتحرّك'); return; }
      doRoll();
    }
    diceEl.addEventListener('click', () => roll());
    function paint() {
      render();
      if (S.over) {
        diceEl.style.display = 'none';
        const w = local ? (S.turn === 0 ? 'فزت أنت! 🎉' : 'فاز صديقك! 🎉') : (S.turn === meSeat ? 'فزت أنت! 🎉' : 'فاز الخصم!');
        foot.innerHTML = `<b style="color:#f5d76e;font-size:16px">${w}</b>` + (local ? `<button type="button" id="luAgain" class="ghost">${gicon('switch', 15)} لعبة جديدة</button>` : '') + '<span class="soc-turn-timer" style="display:none"></span>';
      } else {
        const awaiting = legal.length > 0;
        diceEl.style.display = awaiting ? 'none' : '';
        diceEl.classList.toggle('p0', S.turn !== 1);
        diceEl.classList.toggle('p1', S.turn === 1);
        foot.innerHTML = `<span>الدور: <b>${who(S.turn)}</b>${S.last ? ' · الزهر: ' + S.last : ''}</span>` +
          (awaiting ? '<span style="font-size:12px;color:#f5d76e">اختر قطعة متوهّجة</span>' : `<button type="button" id="luRoll"${canAct() ? '' : ' disabled style="opacity:.45"'}>${gicon('dice', 16)} ارمِ الزهر</button>`) +
          '<span class="soc-turn-timer"></span>';
      }
      const rb = foot.querySelector('#luRoll'); if (rb) rb.onclick = roll;
      const ab = foot.querySelector('#luAgain'); if (ab) ab.onclick = () => { S = fresh(); legal = []; anim = null; burst = null; paintDie(0); paint(); net.push(S, S.turn); };
      paintTurnTimer(); armGuard();
      if (legal.length || burst) kick();
    }
    function botTurn() {
      if (local || S.over || net.spectate) return;
      if (!net.isBot || !net.isBot(S.turn)) return;
      clearTimeout(botTimer);
      botTimer = setTimeout(() => {
        if (!document.body.contains(body) || !S || S.over || anim || !net.isBot(S.turn)) return;
        if (legal.length) movePiece(S.turn, legal[Math.floor(Math.random() * legal.length)], S.last);
        else doRoll();
      }, 700);
    }
    canvas.addEventListener('pointerdown', e => {
      if (anim || !canAct() || !legal.length) return;
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) * X / r.width, y = (e.clientY - r.top) * X / r.height;
      for (const k of legal) {
        const t = S.tok[S.turn][k];
        const p = t < 0 ? baseXY(S.turn, k) : cellXY(S.turn, Math.min(t, 57));
        if (p && Math.hypot(p.x - x, p.y - y) < CS * 0.85) { movePiece(S.turn, k, S.last); return; }
      }
    });
    const onRe = () => fit(); window.addEventListener('resize', onRe);
    GAMES._result = () => S.over ? (local ? (S.turn === 0 ? 'فزت في لودو! 🎉' : 'فاز صديقك في لودو') : (S.turn === meSeat ? 'فزت في لودو! 🎉' : 'خسرت في لودو')) : 'لعبة لودو جارية…';
    GAMES._over = () => !!S.over;
    GAMES._cleanup = () => { clearTimeout(botTimer); botTimer = null; guard.clear(); window.removeEventListener('resize', onRe); if (raf) { cancelAnimationFrame(raf); raf = null; } anim = null; burst = null; };
    net.onUpdate = st => { if (st && st.tok) { S = Object.assign(fresh(), st); legal = []; paint(); } };
    if (!local && meSeat === 0 && !net.state) net.push(S, S.turn);   // مهيّئ الحالة لخصمي
    fit(); paint();
  }

  // 🎱 8 بول بلياردو — طاولة زرقاء فاخرة بإطار أسود وزوايا ذهبية + 6 حفر + 16 كرة مرقّمة 3D + عصا خشبية + خط تصويب ليزري
  function mountPool(body, foot, net) {
    const local = net.mode !== 'room';
    const meSeat = num0(net.seat);
    const guard = gameTurnGuard(net);     // ⏱️ 15ث + 🤖 الروبوت البديل عند الغفلة (وضع الغرفة)
    const baseIsBot = net.isBot;
    net.isBot = function (s) { return baseIsBot(s) || (!local && num0(s) === meSeat && guard.auto); };
    // ---- أبعاد الطاولة (منطقة اللعب الداخلية + الإطار الأسود المذهّب) ----
    const TW = 300, TH = 520, R = 11.5, FR = 20, POCK = 15, BR = 0.86;
    const W = TW + FR * 2, H = TH + FR * 2, L = FR, TP = FR;
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;margin:0 auto;border-radius:18px;touch-action:none;box-shadow:0 14px 36px rgba(0,0,0,.6)';
    body.innerHTML = ''; body.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    const pockets = [[L + 5, TP + 5], [L + TW / 2, TP - 3], [L + TW - 5, TP + 5], [L + 5, TP + TH - 5], [L + TW / 2, TP + TH + 3], [L + TW - 5, TP + TH - 5]];
    const BCOL = { 1: '#f5c518', 2: '#2b6cff', 3: '#e23b3b', 4: '#7b3fbf', 5: '#e8801f', 6: '#1f9d55', 7: '#8b2635', 8: '#14171c', 9: '#f5c518', 10: '#2b6cff', 11: '#e23b3b', 12: '#7b3fbf', 13: '#e8801f', 14: '#1f9d55', 15: '#8b2635' };
    const isStripe = n => n > 8;
    const groupOf = n => n === 8 ? 8 : (n < 8 ? 's' : 't');
    let ac = null, DPR = 1, cuePotted = false;
    function sfx(f, d, vol, type) { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), g = ac.createGain(); o.type = type || 'triangle'; o.frequency.value = f; g.gain.value = vol; g.connect(ac.destination); o.connect(g); const t = ac.currentTime; g.gain.exponentialRampToValueAtTime(0.0001, t + (d || 0.07)); o.start(t); o.stop(t + (d || 0.07)); } catch (e) { } }
    function rack() {
      const cx = L + TW / 2, top = TP + 66, rowh = R * 1.76;
      const order = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15];   // مثلث البداية (8 في المنتصف)
      const balls = [{ x: cx, y: TP + TH - 92, vx: 0, vy: 0, n: 0, in: false, cue: true }];
      let k = 0;
      for (let r = 0; r < 5; r++) { const n = r + 1, y = top + (4 - r) * rowh; for (let i = 0; i < n; i++) balls.push({ x: cx + (i - (n - 1) / 2) * (R * 2.04), y: y, vx: 0, vy: 0, n: order[k++], in: false }); }
      return { balls: balls, groups: [null, null], potted: [[], []], turn: 0, over: false, win: -1, msg: '' };
    }
    let S = (net.state && net.state.balls) ? net.state : ((local || meSeat === 0) ? rack() : null);
    let aim = null, raf = null, potBefore = null, botT = null, onMsg = '';
    const all = () => (S ? S.balls : []);
    const cueBall = () => all().filter(b => b.cue)[0];
    const canAct = () => !!S && !S.over && (local || (S.turn === meSeat && !guard.auto));
    const seatName = s => local ? (s === 0 ? 'أنت' : 'صديقك') : (s === meSeat ? 'أنت' : 'الخصم');
    function paintTurnTimer() {
      const el = foot.querySelector('.soc-turn-timer'); if (!el) return;
      if (local || !S || S.over) { el.style.display = 'none'; return; }
      el.style.display = '';
      if (guard.auto) el.textContent = '🤖 الروبوت يلعب مكانك…';
      else if (S.turn === meSeat) el.textContent = '⏱️ ' + (guard.left || 15) + ' ث';
      else el.textContent = '⏳ دور الخصم…';
    }
    function armGuard() { if (local || !S || S.over || S.turn !== meSeat) { guard.stop(); return; } if (guard.auto) return; guard.arm(foot, 15, () => { guard.auto = true; paintTurnTimer(); autoNow(); }); }
    function autoNow() { if (!local && S && !S.over && S.turn === meSeat) botShot(true); }
    const onBack = () => { if (guard.auto) { guard.userActed(); paintTurnTimer(); armGuard(); } };
    body.addEventListener('pointerdown', onBack); foot.addEventListener('pointerdown', onBack);
    // ---- فيزياء التصادم والارتداد ودخول الحفر ----
    function step() {
      let moving = false;
      for (const b of all()) {
        if (b.in) continue;
        b.x += b.vx; b.y += b.vy; b.vx *= 0.992; b.vy *= 0.992;
        if (Math.hypot(b.vx, b.vy) < 0.07) { b.vx = 0; b.vy = 0; }
        const x0 = L + R, x1 = L + TW - R, y0 = TP + R, y1 = TP + TH - R;
        if (b.x < x0) { b.x = x0; b.vx = Math.abs(b.vx) * BR; sfx(170, 0.05, 0.04, 'square'); }
        if (b.x > x1) { b.x = x1; b.vx = -Math.abs(b.vx) * BR; sfx(170, 0.05, 0.04, 'square'); }
        if (b.y < y0) { b.y = y0; b.vy = Math.abs(b.vy) * BR; sfx(170, 0.05, 0.04, 'square'); }
        if (b.y > y1) { b.y = y1; b.vy = -Math.abs(b.vy) * BR; sfx(170, 0.05, 0.04, 'square'); }
        for (const p of pockets) if (Math.hypot(b.x - p[0], b.y - p[1]) < POCK) {
          if (b.cue) { cuePotted = true; b.x = L + TW / 2; b.y = TP + TH - 92; b.vx = b.vy = 0; sfx(90, 0.18, 0.06, 'sine'); }
          else if (!b.in) { b.in = true; b.vx = b.vy = 0; sfx(130, 0.22, 0.07, 'sine'); }
        }
        if (b.vx || b.vy) moving = true;
      }
      const act = all().filter(b => !b.in);
      for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {
        const a = act[i], b = act[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d > 0 && d < 2 * R) {
          const nx = dx / d, ny = dy / d, ov = 2 * R - d;
          a.x -= nx * ov / 2; a.y -= ny * ov / 2; b.x += nx * ov / 2; b.y += ny * ov / 2;
          const p = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          if (p > 0) { a.vx -= p * nx * 0.97; a.vy -= p * ny * 0.97; b.vx += p * nx * 0.97; b.vy += p * ny * 0.97; moving = true; if (p > 1.6) sfx(420 + Math.random() * 180, 0.05, 0.05, 'square'); }
        }
      }
      return moving;
    }
    function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
    function drawCue(x, y, ang, pull) {
      const back = R + 6 + pull;
      const bx = x - Math.cos(ang) * back, by = y - Math.sin(ang) * back;
      const tx = bx - Math.cos(ang) * 150, ty = by - Math.sin(ang) * 150;
      const g = ctx.createLinearGradient(bx, by, tx, ty);
      g.addColorStop(0, '#f2e0b4'); g.addColorStop(0.18, '#c9a86a'); g.addColorStop(1, '#6b4a24');
      ctx.strokeStyle = g; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx - Math.cos(ang) * 7, by - Math.sin(ang) * 7); ctx.stroke();
    }
    function ball3D(b) {
      if (b.in) return;
      const col = b.cue ? '#f8f8f4' : BCOL[b.n];
      ctx.save();
      ctx.beginPath(); ctx.ellipse(b.x + 1.4, b.y + 2.6, R * 0.95, R * 0.72, 0, 0, 7); ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fill();
      const g = ctx.createRadialGradient(b.x - R * 0.35, b.y - R * 0.4, R * 0.12, b.x, b.y, R);
      if (b.cue) { g.addColorStop(0, '#ffffff'); g.addColorStop(0.7, '#f2f2ee'); g.addColorStop(1, '#c9c9c2'); }
      else if (isStripe(b.n)) { g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#ffffff'); g.addColorStop(0.64, col); g.addColorStop(1, col); }
      else { g.addColorStop(0, '#ffffff'); g.addColorStop(0.34, col); g.addColorStop(1, col); }
      ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, 7); ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.stroke();
      if (!b.cue) {
        ctx.beginPath(); ctx.arc(b.x, b.y, R * 0.52, 0, 7); ctx.fillStyle = '#f8f8f4'; ctx.fill();
        ctx.fillStyle = '#16181c'; ctx.font = '900 ' + (R * 0.78) + 'px Cairo,system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(b.n), b.x, b.y + 0.5);
      }
      ctx.beginPath(); ctx.arc(b.x - R * 0.32, b.y - R * 0.36, R * 0.26, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fill();
      ctx.restore();
    }
    function render() {
      ctx.clearRect(0, 0, W, H);
      const fg = ctx.createLinearGradient(0, 0, W, H); fg.addColorStop(0, '#22262e'); fg.addColorStop(0.5, '#0c0f12'); fg.addColorStop(1, '#22262e');
      ctx.fillStyle = fg; roundRect(0, 0, W, H, 18); ctx.fill();
      ctx.strokeStyle = 'rgba(212,175,55,.75)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = 'rgba(212,175,55,.5)'; ctx.lineWidth = 3; ctx.strokeRect(L - 4, TP - 4, TW + 8, TH + 8);
      const fh = ctx.createLinearGradient(L, TP, L + TW, TP + TH);
      fh.addColorStop(0, '#2073d6'); fh.addColorStop(0.5, '#1a63bd'); fh.addColorStop(1, '#155099');
      ctx.fillStyle = fh; ctx.fillRect(L, TP, TW, TH);
      ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(L, TP + TH / 2); ctx.lineTo(L + TW, TP + TH / 2); ctx.stroke();
      for (const p of pockets) { const g = ctx.createRadialGradient(p[0], p[1], 2, p[0], p[1], POCK); g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,.5)'); ctx.beginPath(); ctx.arc(p[0], p[1], POCK, 0, 7); ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(212,175,55,.5)'; ctx.lineWidth = 2; ctx.stroke(); }
      const cue = cueBall();
      if (aim && cue && !cue.in && !S.over) {
        const ang = Math.atan2(aim.y - cue.y, aim.x - cue.x);
        ctx.save(); ctx.shadowColor = '#5ef2ff'; ctx.shadowBlur = 14; ctx.strokeStyle = '#7af6ff'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(cue.x, cue.y); ctx.lineTo(cue.x + Math.cos(ang) * 460, cue.y + Math.sin(ang) * 460); ctx.stroke(); ctx.restore();
        ctx.beginPath(); ctx.arc(aim.x, aim.y, 5, 0, 7); ctx.fillStyle = 'rgba(245,215,110,.95)'; ctx.fill();
        drawCue(cue.x, cue.y, ang, aim.p * 26);
      }
      for (const b of all()) ball3D(b);
    }
    function fit() {
      const avail = Math.min(body.clientWidth || 330, 360);
      const k = Math.min(avail / W, 1.4);
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * k * DPR); canvas.height = Math.round(H * k * DPR);
      canvas.style.width = Math.round(W * k) + 'px'; canvas.style.height = Math.round(H * k) + 'px';
      ctx.setTransform(k * DPR, 0, 0, k * DPR, 0, 0);
      render();
    }
    function counterHTML(seat) {
      const arr = (S.potted && S.potted[seat]) || [];
      return '<span class="soc-pk">' + arr.map(n => {
        const c = BCOL[n], st = isStripe(n);
        const bg = st ? 'linear-gradient(180deg,#fff 40%,' + c + ' 42%,' + c + ' 100%)' : c;
        return `<i style="background:${bg}">${n}</i>`;
      }).join('') + '</span>';
    }
    function paintFoot() {
      if (!S) { foot.innerHTML = '<span>⏳ بانتظار بدء اللعبة…</span>'; return; }
      if (S.over) {
        const iWin = (S.win === (local ? 0 : meSeat));
        foot.innerHTML = `<b style="color:#f5d76e;font-size:15px">${gicon(iWin ? 'trophy' : 'dice', 16)} ${iWin ? 'فزت في 8 بول!' : 'فاز الخصم — حظ أوفر!'}</b>` + (local ? `<button type="button" id="plAgain" class="ghost">${gicon('switch', 15)} من جديد</button>` : '') + '<span class="soc-turn-timer" style="display:none"></span>';
      } else {
        foot.innerHTML = `<span>الدور: ${gicon('user', 13)} <b>${seatName(S.turn)}</b>${onMsg ? ' · ' + esc(onMsg) : ''}</span>` + counterHTML(meSeat) + (local ? `<button type="button" id="plAgain" class="ghost">${gicon('switch', 15)} من جديد</button>` : '') + '<span class="soc-turn-timer" style="display:none"></span>';
      }
      const ab = foot.querySelector('#plAgain'); if (ab) ab.onclick = again;
      paintTurnTimer(); armGuard();
    }
    function again() { S = rack(); aim = null; potBefore = []; onMsg = ''; cuePotted = false; paintFoot(); render(); net.push(S, S.turn); }
    function settle() {
      const inNums = all().filter(b => !b.cue && b.in).map(b => b.n);
      const prev = potBefore || [];
      const just = inNums.filter(n => prev.indexOf(n) < 0);
      potBefore = inNums.slice();
      const seat = S.turn, opp = 1 - seat;
      const groups = S.groups.slice(), potted = S.potted.map(a => a.slice());
      let over = false, win = -1, pass = cuePotted, msg = '';
      const eightIn = just.indexOf(8) >= 0;
      if (eightIn) {
        const g = groups[seat];
        const cleared = g && potted[seat].filter(n => groupOf(n) === g).length >= 7;
        win = cleared ? seat : opp; over = true;
        msg = cleared ? (seatName(seat) + ' أدخل الكرة 8 وحسم المباراة!') : (seatName(seat) + ' أدخل الكرة 8 مبكراً — خسر الجولة!');
      } else {
        const nonEight = just.filter(n => n !== 8);
        if (!groups[seat] && nonEight.length) { const g0 = groupOf(nonEight[0]); groups[seat] = g0; groups[opp] = g0 === 's' ? 't' : 's'; msg = seatName(seat) + ' اختار ' + (g0 === 's' ? 'الممتلئة' : 'المخطّطة'); }
        const mine = nonEight.filter(n => groupOf(n) === groups[seat]).length;
        const theirs = nonEight.filter(n => groupOf(n) === groups[opp]).length;
        pass = !(mine && !theirs && !cuePotted);
        if (just.length) msg = just.map(n => '#' + n).join(' ') + ' في الحفرة' + (pass ? ' — دور ' + seatName(opp) : ' — أكمل!');
        if (cuePotted) msg = 'الكرة البيضاء في الحفرة — دور ' + seatName(opp);
      }
      just.forEach(n => potted[seat].push(n));
      all().forEach(b => { b.vx = 0; b.vy = 0; });
      S = { balls: S.balls, groups: groups, potted: potted, turn: over ? seat : (pass ? opp : seat), over: over, win: win, msg: msg };
      cuePotted = false; onMsg = msg;
      paintFoot(); net.push(S, S.turn);
      if (over && net.onEnd) net.onEnd(win === (local ? 0 : meSeat));
      botShot();
    }
    // 🤖 ضربة الروبوت التلقائية: يصوّب نحو كرة من مجموعته (وتتولّى مكانك أيضاً عند الغفلة)
    function botShot(immediate) {
      if (local || net.spectate || !S || S.over || !net.isBot || !net.isBot(S.turn)) return;
      clearTimeout(botT);
      botT = setTimeout(() => {
        if (!document.body.contains(body) || !S || S.over || !net.isBot(S.turn) || raf) return;
        const cue = cueBall(); if (!cue || cue.in) return;
        const g = S.groups[S.turn];
        let targets = all().filter(b => !b.in && !b.cue && b.n !== 8 && (!g || groupOf(b.n) === g));
        if (!targets.length) targets = all().filter(b => !b.in && !b.cue && b.n !== 8);
        if (!targets.length) targets = all().filter(b => !b.in && !b.cue);
        const tg = targets.length ? targets[Math.floor(Math.random() * Math.min(targets.length, 3))] : null;
        let ang = tg ? Math.atan2(tg.y - cue.y, tg.x - cue.x) : -Math.PI / 2;
        ang += (Math.random() - 0.5) * 0.16;
        const pw = 15 * (0.72 + Math.random() * 0.28);
        cue.vx = Math.cos(ang) * pw; cue.vy = Math.sin(ang) * pw;
        raf = requestAnimationFrame(loop);
      }, immediate ? 320 : 1200);
    }
    function loop() { const m = step(); render(); if (m) raf = requestAnimationFrame(loop); else { raf = null; settle(); } }
    const pos = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
    let dragging = false;
    canvas.addEventListener('pointerdown', e => {
      if (raf || !canAct() || !S) return;
      const cue = cueBall(); if (!cue || cue.in) return;
      const p = pos(e), d = Math.hypot(p.x - cue.x, p.y - cue.y);
      aim = { x: p.x, y: p.y, p: Math.max(0.15, Math.min(1, d / 210)) }; dragging = true; render();
    });
    canvas.addEventListener('pointermove', e => {
      if (!dragging || raf || !aim) return;
      const cue = cueBall(); if (!cue) return;
      const p = pos(e), d = Math.hypot(p.x - cue.x, p.y - cue.y);
      aim.x = p.x; aim.y = p.y; aim.p = Math.max(0.15, Math.min(1, d / 210)); render();
    });
    canvas.addEventListener('pointerup', () => {
      if (!dragging || !aim || raf) { dragging = false; aim = null; render(); return; }
      const cue = cueBall();
      if (!cue || cue.in || !canAct()) { dragging = false; aim = null; render(); return; }
      const ang = Math.atan2(aim.y - cue.y, aim.x - cue.x), pw = 6 + aim.p * 15;
      cue.vx = Math.cos(ang) * pw; cue.vy = Math.sin(ang) * pw;
      sfx(220, 0.08, 0.05, 'square');
      dragging = false; aim = null; raf = requestAnimationFrame(loop);
    });
    GAMES._result = () => {
      if (!S) return 'لعبة 8 بول';
      const iWin = (S.win === (local ? 0 : meSeat));
      const sc = (S.potted[meSeat] || []).length + ' - ' + (S.potted[1 - meSeat] || []).length;
      return S.over ? (iWin ? 'فزت في 8 بول (' + sc + ')' : 'خسرت في 8 بول (' + sc + ')') : 'لعبة 8 بول جارية…';
    };
    GAMES._over = () => !!(S && S.over);
    GAMES._cleanup = () => { if (raf) cancelAnimationFrame(raf); raf = null; clearTimeout(botT); guard.clear(); window.removeEventListener('resize', onRe); };
    net.onUpdate = st => { if (st && st.balls) { S = st; aim = null; potBefore = all().filter(b => !b.cue && b.in).map(b => b.n); paintFoot(); render(); } };
    if (!local && meSeat === 0 && !net.state) net.push(S, S.turn);   // مهيّئ الحالة لخصمي
    const onRe = () => fit(); window.addEventListener('resize', onRe);
    fit(); paintFoot();
  }

  // 🃏 أونو — طاولة دائرية مضيئة بأسهم دوّارة + مروحة أوراق حقيقية (+4 +2 Skip Reverse Wild) + زرّ UNO! المتوهّج
  function mountUno(body, foot, net) {
    const local = net.mode !== 'room';
    const meSeat = num0(net.seat);
    const guard = gameTurnGuard(net);     // ⏱️ 15ث + 🤖 الروبوت البديل عند الغفلة (وضع الغرفة)
    const baseIsBot = net.isBot;
    net.isBot = function (s) { return baseIsBot(s) || (!local && num0(s) === meSeat && guard.auto); };
    const CC = { r: '#d92b2b', y: '#e6b800', g: '#22a44a', b: '#2b6cff', w: '#171b22' };
    const CNAME = { r: 'أحمر', y: 'أصفر', g: 'أخضر', b: 'أزرق' };
    const unoSym = v => v === 'skip' ? '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.4" fill="none" stroke="currentColor" stroke-width="2.6"/><line x1="6.4" y1="17.6" x2="17.6" y2="6.4" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>'
      : v === 'rev' ? '<svg viewBox="0 0 24 24"><path d="M7 9h8a4 4 0 1 1 0 8h-2" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M10 6 7 9l3 3" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
        : v === 'w4' ? '<b class="pv">+4</b>' : v === 'd2' ? '<b class="pv">+2</b>'
          : v === 'wild' ? '<svg viewBox="0 0 24 24"><circle cx="9" cy="9" r="5.2" fill="#ef4444"/><circle cx="15" cy="9" r="5.2" fill="#3b82f6"/><circle cx="9" cy="15" r="5.2" fill="#22c55e"/><circle cx="15" cy="15" r="5.2" fill="#eab308"/></svg>'
            : esc(String(v));
    function deck() { const d = []; for (const c of ['r', 'y', 'g', 'b']) { d.push({ c: c, v: '0' }); for (let n = 1; n <= 9; n++) { d.push({ c: c, v: '' + n }); d.push({ c: c, v: '' + n }); } ['skip', 'rev', 'd2'].forEach(v => { d.push({ c: c, v: v }); d.push({ c: c, v: v }); }); } for (let i = 0; i < 4; i++) { d.push({ c: 'w', v: 'wild' }); d.push({ c: 'w', v: 'w4' }); } return d; }
    function sh(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    function drawFrom(pile) { if (!pile.length) { const nd = sh(deck()); for (const x of nd) pile.push(x); } return pile.pop(); }
    function initGame() { const pile = sh(deck()); const hands = [[], []]; for (let i = 0; i < 7; i++) { hands[0].push(pile.pop()); hands[1].push(pile.pop()); } let top = pile.pop(); while (top.c === 'w') { pile.unshift(top); top = pile.pop(); } return { hands: hands, pile: pile, top: top, color: top.c, turn: 0, over: false, called: [false, false], winner: -1, msg: '' }; }
    let S = (net.state && net.state.hands) ? net.state : null;
    let botT = null;
    const handSeat = () => local ? S.turn : meSeat;
    const canAct = () => !!S && !S.over && (local || (S.turn === meSeat && !guard.auto));
    const seatName = s => local ? (s === 0 ? 'أنت' : 'صديقك') : (s === meSeat ? 'أنت' : 'الخصم');
    const playable = cd => !!S && (cd.c === 'w' || cd.c === S.color || cd.v === S.top.v);
    const avBox = fid => { const u = userAvatarUrl(fid); return u ? `<span class="av"><img src="${esc(u)}" alt=""></span>` : `<span class="av">${gicon('user', 20)}</span>`; };
    function paintTurnTimer() {
      const el = foot.querySelector('.soc-turn-timer'); if (!el) return;
      if (local || !S || S.over) { el.style.display = 'none'; return; }
      el.style.display = '';
      if (guard.auto) el.textContent = '🤖 الروبوت يلعب مكانك…';
      else if (S.turn === meSeat) el.textContent = '⏱️ ' + (guard.left || 15) + ' ث';
      else el.textContent = '⏳ دور الخصم…';
    }
    function armGuard() { if (local || !S || S.over || S.turn !== meSeat) { guard.stop(); return; } if (guard.auto) return; guard.arm(foot, 15, () => { guard.auto = true; paintTurnTimer(); autoNow(); }); }
    function autoNow() { if (!local && S && !S.over && S.turn === meSeat) botMove(true); }
    const onBack = () => { if (guard.auto) { guard.userActed(); paintTurnTimer(); armGuard(); } };
    body.addEventListener('pointerdown', onBack); foot.addEventListener('pointerdown', onBack);
    function cardHTML(cd, dim) {
      const bg = cd.c === 'w' ? 'linear-gradient(135deg,#232833,#141821)' : CC[cd.c];
      return `<button type="button" class="ucard${dim ? ' dim' : ''}${cd.c === 'w' ? ' wild' : ''}" style="background:${bg};color:${cd.c === 'y' ? '#2b2100' : '#fff'}" data-k="${cd.c}|${cd.v}"><span class="uv">${unoSym(cd.v)}</span></button>`;
    }
    function paint() {
      if (!S) { body.innerHTML = '<div class="soc-empty">' + gicon('uno', 40) + '<br>بانتظار بدء اللعبة…</div>'; foot.innerHTML = ''; return; }
      const hs = handSeat(), me = S.hands[hs] || [], oppSeat = 1 - hs;
      const oppP = (net.players || []).filter(p => num0(p.seat) === (local ? oppSeat : 1 - meSeat))[0] || {};
      const meP = (net.players || []).filter(p => num0(p.seat) === meSeat)[0] || {};
      const oppN = (S.hands[oppSeat] || []).length;
      const discBg = S.top.c === 'w' ? CC[S.color] : CC[S.top.c];
      body.innerHTML = `<div class="uno-wrap">
        <div class="uno-table" style="--dir:${S.turn === 0 ? 'normal' : 'reverse'}">
          <div class="uno-arrows"></div>
          <div class="uno-pseat top">${avBox(oppP.avatar_fid)}<b>${esc(oppP.name || seatName(oppSeat))}</b></div>
          <div class="uno-pseat bot">${avBox(meP.avatar_fid)}<b>${esc(meP.name || seatName(meSeat))}</b></div>
          <span class="uno-count top">${oppN}</span>
          <span class="uno-count bot">${me.length}</span>
          <div class="uno-center">
            <div class="uno-discard" style="background:${discBg};color:${S.top.c === 'y' ? '#2b2100' : '#fff'}"><span class="uv">${unoSym(S.top.v)}</span></div>
            <div class="uno-colorchip" style="background:${CC[S.color]}"></div>
            <div class="uno-dir">${gicon('switch', 14)} ${CNAME[S.color] || ''}</div>
          </div>
        </div>
        <div class="uno-fan" id="unoHand">${me.map(c => cardHTML(c, !canAct() || !playable(c))).join('')}</div>
      </div>`;
      body.querySelectorAll('#unoHand [data-k]').forEach(b => b.onclick = () => playCard(b));
      let fh = `<span>الدور: ${gicon('user', 13)} <b>${seatName(S.turn)}</b>${S.msg ? ' · ' + esc(S.msg) : ''}</span>`;
      if (S.over) {
        const iWin = S.winner === (local ? 0 : meSeat);
        fh = `<b style="color:#f5d76e;font-size:15px">${gicon(iWin ? 'trophy' : 'dice', 16)} ${iWin ? 'فزت في أونو!' : 'فاز ' + seatName(S.winner) + '!'}</b>` + (local ? `<button type="button" id="unoAgain" class="ghost">${gicon('switch', 15)} لعبة جديدة</button>` : '');
      } else {
        if (me.length === 1 && !S.called[hs]) fh += `<button type="button" id="unoCall" class="uno-call">UNO!</button>`;
        if (canAct()) fh += `<button type="button" id="unoDraw" class="ghost">${gicon('uno', 15)} اسحب</button>`;
        if (local && S.turn === 1) fh += `<button type="button" id="unoP2" class="ghost">${gicon('eye', 15)} أوراق الخصم</button>`;
      }
      foot.innerHTML = fh + '<span class="soc-turn-timer" style="display:none"></span>';
      const db = foot.querySelector('#unoDraw'); if (db) db.onclick = drawNew;
      const ab = foot.querySelector('#unoAgain'); if (ab) ab.onclick = () => { S = initGame(); paint(); net.push(S, S.turn); };
      const cb = foot.querySelector('#unoCall'); if (cb) cb.onclick = callUno;
      const p2 = foot.querySelector('#unoP2'); if (p2) p2.onclick = () => { toast('أوراق الخصم: ' + (S.hands[1] || []).map(c => c.c === 'w' ? 'ملوّن' : CNAME[c.c] + ' ' + c.v).join(' ، ')); };
      paintTurnTimer(); armGuard(); botMove();
    }
    function applyPlay(cd, color) {
      if (!S || S.over) return;
      const hands = S.hands.map(h => h.slice());
      const seat = S.turn, opp = 1 - seat;
      const idx = hands[seat].findIndex(x => x.c === cd.c && x.v === cd.v); if (idx < 0) return;
      hands[seat].splice(idx, 1);
      const pile = S.pile.slice();
      let skip = false, msg = '';
      if (cd.v === 'skip') { skip = true; msg = 'تم تخطّي ' + seatName(opp) + '!'; }
      else if (cd.v === 'rev') { skip = true; msg = 'عكس الاتجاه!'; }
      else if (cd.v === 'd2') { for (let i = 0; i < 2; i++) hands[opp].push(drawFrom(pile)); skip = true; msg = seatName(opp) + ' سحب ورقتين!'; }
      else if (cd.v === 'w4') { for (let i = 0; i < 4; i++) hands[opp].push(drawFrom(pile)); skip = true; msg = seatName(opp) + ' سحب 4 أوراق!'; }
      const over = !hands[seat].length;
      const called = S.called.slice(); if (hands[seat].length > 1) called[seat] = false;
      S = { hands: hands, pile: pile, top: cd, color: cd.c === 'w' ? (color || 'r') : cd.c, turn: over ? seat : (skip ? seat : opp), over: over, called: called, winner: over ? seat : -1, msg: msg };
      if (over && net.onEnd) net.onEnd(seat === (local ? 0 : meSeat));
      paint(); net.push(S, S.turn);
    }
    function chooseColor() {
      return new Promise(res => {
        const s = sheet('اختر اللون', `<div class="uno-pick">${['r', 'y', 'g', 'b'].map(c => `<button type="button" data-c="${c}" style="background:${CC[c]}"></button>`).join('')}</div>`);
        s.body.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { s.close(); res(b.dataset.c); });
      });
    }
    async function playCard(b) {
      if (!S || S.over) return;
      if (!canAct()) { toast('⏳ ليس دورك'); return; }
      const kv = b.dataset.k.split('|'), cd = { c: kv[0], v: kv[1] };
      if (!playable(cd)) { toast('هذه الورقة لا تطابق اللون أو الرقم'); return; }
      if (cd.c === 'w') { const col = await chooseColor(); applyPlay(cd, col); }
      else applyPlay(cd, null);
    }
    function drawNew() { if (!S || S.over) { toast('انتهت اللعبة'); return; } if (!canAct()) { toast('⏳ ليس دورك'); return; } doDraw(); }
    function doDraw() {
      const hands = S.hands.map(h => h.slice()), seat = S.turn, pile = S.pile.slice();
      hands[seat].push(drawFrom(pile));
      S = Object.assign({}, S, { hands: hands, pile: pile, turn: 1 - seat, msg: seatName(seat) + ' سحب ورقة' });
      paint(); net.push(S, S.turn);
    }
    function callUno() {
      const seat = S.turn, called = S.called.slice(); called[seat] = true;
      S = Object.assign({}, S, { called: called, msg: seatName(seat) + ': UNO!' });
      toast('UNO! بقي ورقة واحدة'); paint(); net.push(S, S.turn);
    }
    // 🤖 الروبوت: يطابق بطاقة إن أمكن وإلا يسحب (ويتولّى مكانك أيضاً عند الغفلة)
    function botMove(immediate) {
      if (local || net.spectate || !S || S.over || !net.isBot || !net.isBot(S.turn)) return;
      clearTimeout(botT);
      botT = setTimeout(() => {
        if (!document.body.contains(body) || !S || S.over || !net.isBot(S.turn)) return;
        const hand = S.hands[S.turn] || [];
        const cand = hand.filter(c => playable(c));
        if (cand.length) {
          const cd = cand[0];
          let color = null;
          if (cd.c === 'w') { const cnt = { r: 0, y: 0, g: 0, b: 0 }; hand.forEach(x => { if (cnt[x.c] != null) cnt[x.c]++; }); color = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0]; }
          applyPlay(cd, color);
        } else doDraw();
      }, immediate ? 300 : 1000);
    }
    GAMES._result = () => { if (!S) return 'لعبة أونو'; const iWin = (S.winner === (local ? 0 : meSeat)); return S.over ? (iWin ? 'فزت في أونو!' : 'خسرت في أونو') : 'لعبة أونو جارية…'; };
    GAMES._over = () => !!(S && S.over);
    GAMES._cleanup = () => { clearTimeout(botT); botT = null; guard.clear(); };
    net.onUpdate = st => { if (st && st.hands) { S = st; paint(); } };
    if (!S && (local || meSeat === 0)) { S = initGame(); net.push(S, S.turn); }   // مهيّئ الحالة لخصمي
    paint();
  }

  // 👑 جاكارو مجنونة — طاولة خشبية دائرية بحفر + حلقة وسطى ملوّنة + كرات زجاجية 3D + أوراق لعب حقيقية
  function mountJackaroo(body, foot, net) {
    const local = net.mode !== 'room';
    const meSeat = num0(net.seat);
    const guard = gameTurnGuard(net);     // ⏱️ 15ث + 🤖 الروبوت البديل عند الغفلة (وضع الغرفة)
    const baseIsBot = net.isBot;
    net.isBot = function (s) { return baseIsBot(s) || (!local && num0(s) === meSeat && guard.auto); };

    const N = 40;          // عدد حفر الحلقة (مسار لفّة كاملة)
    const TR = 40;         // عدد الخطوات لإيصال الكرة إلى البيت
    const PIECES = 4;      // عدد الكرات لكل لاعب
    const HAND = 5;        // عدد الأوراق في اليد
    const SEATS = [0, 1];  // مقعدان (فردي/غرفة)
    const SCOL = ['#e23b3b', '#22c55e'];      // أحمر · أخضر
    const START = [25, 5];                    // حفرة البداية لكل مقعد على الحلقة
    const SAFE = new Set([5, 15, 25, 35]);    // حفر آمنة (لا تُؤكل فيها الكرات)

    // ---- مجموعة الأوراق 52 + جوكران ----
    const SUITS = ['s', 'c', 'h', 'd'], RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    const DECK = [];
    SUITS.forEach(su => RANKS.forEach(r => DECK.push({ s: r, suit: su })));
    DECK.push({ s: 'JK', suit: 'j' }, { s: 'JK', suit: 'j' });
    const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
    const moveVal = c => c.s === 'A' ? 11 : c.s === 'JK' ? 7 : c.s === 'K' ? 13 : c.s === 'Q' ? 12 : c.s === 'J' ? 11 : num0(c.s);
    const suitSVG = (su, sz) => {
      const c = su === 'h' || su === 'd' ? '#d32029' : su === 'j' ? '#c9a227' : '#1b1e24';
      const path = su === 'h' ? 'M12 21s-7.2-4.7-9.4-8.5C.9 9.3 3 5.6 6.6 5.6c2.1 0 3.6 1.1 5.4 3.2 1.8-2.1 3.3-3.2 5.4-3.2 3.6 0 5.7 3.7 4 6.9C19.2 16.3 12 21 12 21z'
        : su === 'd' ? 'M12 2.6l8 9.4-8 9.4-8-9.4z'
          : su === 's' ? 'M12 2.6C8.4 7 3.4 10.2 3.4 13.9c0 2.2 1.7 3.6 3.6 3.6 1 0 1.9-.4 2.6-1.1-.3 2.4-1.4 4-2.9 5.1h10.6c-1.5-1.1-2.6-2.7-2.9-5.1.7.7 1.6 1.1 2.6 1.1 1.9 0 3.6-1.4 3.6-3.6C20.6 10.2 15.6 7 12 2.6z'
            : su === 'c' ? 'M12 3.2a3.5 3.5 0 0 1 2.6 5.9c.4-.2.9-.3 1.4-.3a3.5 3.5 0 1 1-3 5.3c.2 2 .9 3.6 2 4.7H9c1.1-1.1 1.8-2.7 2-4.7a3.5 3.5 0 1 1-3-5.3c.5 0 1 .1 1.4.3A3.5 3.5 0 0 1 12 3.2z'
              : 'M12 2.4l2.7 6.2 6.7.6-5 4.4 1.5 6.6L12 16.8 6.1 20.2l1.5-6.6-5-4.4 6.7-.6z';
      return `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="${c}"><path d="${path}"/></svg>`;
    };

    const fresh = () => {
      const deck = shuffle(DECK.slice()), hands = [[], []];
      for (let i = 0; i < HAND; i++) { hands[0].push(deck.pop()); hands[1].push(deck.pop()); }
      return { p: [[0, 0, 0, 0], [0, 0, 0, 0]], hands: hands, deck: deck, turn: 0, over: false, winner: -1, msg: '' };
    };
    let S = (net.state && net.state.p) ? Object.assign(fresh(), net.state) : ((local || meSeat === 0) ? fresh() : null);
    let sel = null, botT = null, DPR = 1;

    // ---- هندسة اللوحة ----
    const BS = 360, CX = 180, CY = 180, rTrack = 118, rBase = 147, rMar = 10;
    const BASE = SEATS.map((s, i) => { const a = (i === 0 ? 135 : 315) * Math.PI / 180; return { x: CX + rBase * Math.cos(a), y: CY + rBase * Math.sin(a) }; });
    const ringPos = k => { const a = (-90 + k * 360 / N) * Math.PI / 180; return { x: CX + rTrack * Math.cos(a), y: CY + rTrack * Math.sin(a) }; };
    const basePos = (si, i) => ({ x: BASE[si].x + (i % 2 ? 1 : -1) * 13, y: BASE[si].y + (i < 2 ? -1 : 1) * 13 });
    const homePos = (si, i) => { const a = (-90 + si * 180 + i * 26) * Math.PI / 180, r = 20 + (i % 2) * 9; return { x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r }; };
    const holesFor = (seat, step) => step <= 0 ? -1 : (step >= TR ? -2 : (START[seat] + step - 1) % N);

    const canvas = document.createElement('canvas');
    canvas.className = 'jack-cv';
    canvas.style.touchAction = 'none';
    const handEl = document.createElement('div'); handEl.className = 'jack-hand';
    // 🧱 غلاف عمودي يضمن ظهور الطاولة الخشبية كاملة في الوسط والمروحة أسفلها (بلا تصادم أفقي)
    const wrap = document.createElement('div'); wrap.className = 'jack-wrap';
    wrap.appendChild(canvas); wrap.appendChild(handEl);
    body.innerHTML = '';
    body.appendChild(wrap);
    const ctx = canvas.getContext('2d');

    const canAct = () => !!S && !S.over && (local || (S.turn === meSeat && !guard.auto));
    const handSeat = () => local ? (S ? S.turn : 0) : meSeat;
    const seatName = s => local ? (s === 0 ? 'أنت' : 'صديقك') : (s === meSeat ? 'أنت' : 'الخصم');
    function paintTurnTimer() {
      const el = foot.querySelector('.soc-turn-timer'); if (!el) return;
      if (local || !S || S.over) { el.style.display = 'none'; return; }
      el.style.display = '';
      if (guard.auto) el.textContent = '🤖 الروبوت يلعب مكانك…';
      else if (S.turn === meSeat) el.textContent = '⏱️ ' + (guard.left || 15) + ' ث';
      else el.textContent = '⏳ دور الخصم…';
    }
    function armGuard() { if (local || !S || S.over || S.turn !== meSeat) { guard.stop(); return; } if (guard.auto) return; guard.arm(foot, 15, () => { guard.auto = true; paintTurnTimer(); autoNow(); }); }
    function autoNow() { if (!local && S && !S.over && S.turn === meSeat) botAct(); }
    const onBack = () => { if (guard.auto) { guard.userActed(); paintTurnTimer(); armGuard(); } };
    body.addEventListener('pointerdown', onBack); foot.addEventListener('pointerdown', onBack);

    function canExit(seat) { return S.p[seat].some(x => x === 0) && S.p[seat].filter(x => x === 1).length < 2; }
    function playableCard(cd, seat) {
      const P = S.p[seat], ring = P.some(x => x > 0 && x < TR), s = cd.s;
      if ((s === 'A' || s === 'K' || s === 'JK') && canExit(seat)) return true;
      if (s === 'J') {
        const mine = P.some(x => x > 0 && x < TR);
        const oppRing = SEATS.filter(o => o !== seat).some(o => S.p[o].some(x => x > 0 && x < TR));
        if (mine && oppRing) return true;
      }
      if (s === '4') return ring;
      const v = moveVal(cd);
      return P.some(x => x > 0 && x < TR && x + v <= TR);
    }
    function marbleMovable(seat, idx) {
      if (!sel || seat !== S.turn) return false;
      const cur = S.p[seat][idx], s = sel.card.s;
      if (s === 'J') {
        if (sel.swapFrom !== null) return false;
        const oppRing = SEATS.filter(o => o !== seat).some(o => S.p[o].some(x => x > 0 && x < TR));
        return oppRing ? (cur > 0 && cur < TR) : (cur > 0 && cur < TR && cur + 11 <= TR);
      }
      if ((s === 'A' || s === 'K' || s === 'JK') && cur === 0) return canExit(seat);
      if (cur <= 0 || cur >= TR) return false;
      if (s === '4') return true;
      return cur + moveVal(sel.card) <= TR;
    }
    function consume(seat) {
      const hands = S.hands.map(h => h.slice()), deck = S.deck.slice();
      hands[seat].splice(sel.i, 1);
      if (!deck.length) deck.push.apply(deck, shuffle(DECK.slice()));
      hands[seat].push(deck.pop());
      return { hands: hands, deck: deck };
    }
    function doMove(seat, idx, amount, dir, isExit) {
      const p = S.p.map(a => a.slice()), cur = p[seat][idx];
      const nv = isExit ? 1 : Math.max(1, Math.min(TR, cur + dir * amount));
      p[seat][idx] = nv;
      let eat = false, eater = '';
      if (!isExit) {
        const h = holesFor(seat, nv);
        if (h >= 0 && !SAFE.has(h)) SEATS.forEach(o => { if (o !== seat) p[o] = p[o].map(x => { if (x > 0 && x < TR && holesFor(o, x) === h) { eat = true; return 0; } return x; }); });
      }
      const home = nv === TR, over = p[seat].every(x => x >= TR);
      const c = consume(seat);
      const again = eat || sel.card.s === '10';     // أكل كرة أو ورقة 10 تحرق دور التالي
      const msg = eat ? (seatName(seat) + ' أكل كرة الخصم!') : (home ? (seatName(seat) + ' أوصل كرة إلى البيت!') : (sel.card.s === '10' ? 'ورقة 10 — حرق دور التالي' : ''));
      S = { p: p, hands: c.hands, deck: c.deck, turn: over ? seat : (again ? seat : 1 - seat), over: over, winner: over ? seat : -1, msg: msg };
      sel = null;
      paintFoot(); paintHand(); render();
      net.push(S, S.turn);
      if (over && net.onEnd) net.onEnd(seat === (local ? 0 : meSeat));
      botTurn();
    }
    function doSwap(seat, i, tgt) {
      const p = S.p.map(a => a.slice()), t = p[seat][i];
      p[seat][i] = p[tgt.seat][tgt.idx]; p[tgt.seat][tgt.idx] = t;
      const c = consume(seat);
      S = { p: p, hands: c.hands, deck: c.deck, turn: 1 - seat, over: false, winner: -1, msg: seatName(seat) + ' بدّل كرته مع الخصم!' };
      sel = null;
      paintFoot(); paintHand(); render();
      net.push(S, S.turn);
      botTurn();
    }
    function skipSwap() {
      if (!S || S.over) return;
      const seat = S.turn, hands = S.hands.map(h => h.slice()), deck = S.deck.slice();
      hands[seat] = [];
      for (let i = 0; i < HAND; i++) { if (!deck.length) deck.push.apply(deck, shuffle(DECK.slice())); hands[seat].push(deck.pop()); }
      sel = null;
      S = { p: S.p, hands: hands, deck: deck, turn: 1 - seat, over: false, winner: -1, msg: seatName(seat) + ' بدّل أوراقه' };
      paintFoot(); paintHand(); render();
      net.push(S, S.turn);
      botTurn();
    }
    function pickCard(i) {
      if (!canAct()) { toast(local ? 'انتهت اللعبة' : (guard.auto ? '🤖 الروبوت يلعب عنك الآن — المس الشاشة للعودة' : '⏳ ليس دورك')); return; }
      if (!S.hands[handSeat()][i]) return;
      const cd = S.hands[handSeat()][i];
      if (!playableCard(cd, S.turn)) { toast('لا يمكن اللعب بهذه الورقة الآن'); return; }
      sel = { i: i, card: cd, swapFrom: null };
      paintFoot(); paintHand(); render();
    }
    // ---- النقر على اللوحة لتحريك الكرات ----
    function hitMarble(seat, pt, onlyBase) {
      for (let i = 0; i < PIECES; i++) {
        const st = S.p[seat][i];
        let pos = null;
        if (st <= 0) { if (onlyBase === false) continue; pos = basePos(seat, i); }
        else if (st >= TR) { if (onlyBase) continue; pos = homePos(seat, i); }
        else { if (onlyBase) continue; pos = ringPos(holesFor(seat, st)); }
        if (Math.hypot(pt.x - pos.x, pt.y - pos.y) <= rMar + 7) return i;
      }
      return -1;
    }
    function hitOppMarble(seat, pt) {
      for (const o of SEATS) {
        if (o === seat) continue;
        for (let i = 0; i < PIECES; i++) { const st = S.p[o][i]; if (st <= 0 || st >= TR) continue; const pos = ringPos(holesFor(o, st)); if (Math.hypot(pt.x - pos.x, pt.y - pos.y) <= rMar + 8) return { seat: o, idx: i }; }
      }
      return null;
    }
    function onCanvasClick(pt) {
      if (!canAct()) return;
      if (!sel) { toast('اختر ورقة من يدك أولاً'); return; }
      const seat = S.turn, s = sel.card.s;
      if (s === 'J') {
        if (sel.swapFrom === null) {
          const oppRing = SEATS.filter(o => o !== seat).some(o => S.p[o].some(x => x > 0 && x < TR));
          if (oppRing) {
            const i = hitMarble(seat, pt, false);
            if (i < 0 || S.p[seat][i] <= 0 || S.p[seat][i] >= TR) { toast('اختر إحدى كراتك على المسار'); return; }
            sel.swapFrom = i; paintFoot(); render(); toast('الآن اختر كرة الخصم للتبديل'); return;
          }
        } else {
          const tgt = hitOppMarble(seat, pt);
          if (!tgt) { toast('اختر كرة الخصم للتبديل'); return; }
          doSwap(seat, sel.swapFrom, tgt); return;
        }
      }
      const idx = hitMarble(seat, pt, false);
      if (idx < 0) { toast('اختر كرة'); return; }
      const cur = S.p[seat][idx];
      if ((s === 'A' || s === 'K' || s === 'JK') && cur === 0) {
        if (!canExit(seat)) { toast('لا يمكن الإخراج الآن — الحفرة مشغولة'); return; }
        doMove(seat, idx, 1, 1, true); return;
      }
      if (cur <= 0) { toast('اختر كرة على المسار'); return; }
      if (cur >= TR) { toast('هذه الكرة وصلت البيت'); return; }
      if (s === '4') { doMove(seat, idx, 4, (cur - 4 >= 1 ? -1 : 1)); return; }
      const v = moveVal(sel.card);
      if (cur + v > TR) { toast('لا تكفي الخطوات — اختر كرة أقرب'); return; }
      doMove(seat, idx, v, 1);
    }
    canvas.addEventListener('pointerdown', e => {
      if (!S || S.over) return;
      const r = canvas.getBoundingClientRect();
      onCanvasClick({ x: (e.clientX - r.left) * BS / r.width, y: (e.clientY - r.top) * BS / r.height });
    });

    // ---- أدوات الرسم ----
    function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
    const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
    const darken = (hex, f) => { const n = parseInt(hex.slice(1), 16); const r = Math.round(((n >> 16) & 255) * f), g = Math.round(((n >> 8) & 255) * f), b = Math.round((n & 255) * f); return `rgb(${r},${g},${b})`; };
    function hole(p, safe) {
      const g = ctx.createRadialGradient(p.x, p.y - 1.4, 0.8, p.x, p.y, 7);
      g.addColorStop(0, 'rgba(48,28,8,.9)'); g.addColorStop(0.75, 'rgba(96,64,28,.75)'); g.addColorStop(1, 'rgba(150,112,62,.35)');
      ctx.beginPath(); ctx.arc(p.x, p.y, 6.4, 0, 7); ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = 1.1; ctx.strokeStyle = 'rgba(84,56,22,.65)'; ctx.stroke();
      if (safe) { ctx.beginPath(); ctx.arc(p.x, p.y, 9.6, 0, 7); ctx.strokeStyle = 'rgba(245,215,110,.75)'; ctx.lineWidth = 1.6; ctx.stroke(); }
    }
    function marble(x, y, col, hi) {
      ctx.beginPath(); ctx.ellipse(x + 1, y + 2.4, rMar * .95, rMar * .7, 0, 0, 7); ctx.fillStyle = 'rgba(40,22,4,.35)'; ctx.fill();
      const g = ctx.createRadialGradient(x - rMar * .34, y - rMar * .4, rMar * .1, x, y, rMar);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, col); g.addColorStop(1, darken(col, 0.62));
      ctx.beginPath(); ctx.arc(x, y, rMar, 0, 7); ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(x - rMar * .34, y - rMar * .38, rMar * .27, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fill();
      if (hi) { ctx.beginPath(); ctx.arc(x, y, rMar + 3.6, 0, 7); ctx.strokeStyle = 'rgba(245,215,110,.95)'; ctx.lineWidth = 2.6; ctx.stroke(); ctx.beginPath(); ctx.arc(x, y, rMar + 6.6, 0, 7); ctx.strokeStyle = 'rgba(245,215,110,.3)'; ctx.lineWidth = 2; ctx.stroke(); }
    }
    function drawCenterRing() {
      const cols = ['#22c55e', '#2b6cff', '#f5c518', '#e23b3b'], rr = 48, w = 14;
      ctx.save();
      ctx.beginPath(); ctx.arc(CX, CY, rr, 0, 7); ctx.lineWidth = w + 2; ctx.strokeStyle = 'rgba(60,38,16,.35)'; ctx.stroke();
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(CX, CY, rr, (-90 + i * 90) * Math.PI / 180, (-90 + (i + 1) * 90) * Math.PI / 180); ctx.lineWidth = w; ctx.strokeStyle = cols[i]; ctx.stroke(); }
      ctx.restore();
      ctx.beginPath(); ctx.arc(CX, CY, rr - w / 2 - 3, 0, 7); ctx.fillStyle = '#f3e3c4'; ctx.fill();
      ctx.beginPath(); ctx.arc(CX, CY, rr - w / 2 - 3, 0, 7); ctx.strokeStyle = 'rgba(120,84,38,.5)'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = '#7a5a20'; ctx.font = '900 15px Cairo,system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('JACK', CX, CY - 6);
      ctx.fillStyle = '#a5822f'; ctx.font = '900 10px Cairo,system-ui,sans-serif';
      ctx.fillText('مجنونة', CX, CY + 10);
    }
    function render() {
      if (!S) { ctx.clearRect(0, 0, BS, BS); return; }
      ctx.clearRect(0, 0, BS, BS);
      const bg = ctx.createLinearGradient(0, 0, BS, BS);
      bg.addColorStop(0, '#ecd4a8'); bg.addColorStop(0.5, '#dcbc88'); bg.addColorStop(1, '#c39a5e');
      ctx.fillStyle = bg; roundRect(0, 0, BS, BS, 22); ctx.fill();
      ctx.strokeStyle = 'rgba(88,58,22,.8)'; ctx.lineWidth = 4; ctx.stroke();
      ctx.save(); ctx.globalAlpha = 0.32; ctx.strokeStyle = '#6b4a24'; ctx.setLineDash([3, 9]); ctx.lineWidth = 1.4;
      [rTrack + 30, rTrack - 30, 74].forEach(rr => { ctx.beginPath(); ctx.arc(CX, CY, rr, 0, 7); ctx.stroke(); });
      ctx.restore();
      // قواعد اللاعبين في الزوايا
      SEATS.forEach((s, i) => {
        const b = BASE[i], col = SCOL[i];
        ctx.save(); ctx.translate(b.x, b.y);
        ctx.beginPath(); roundRect(-31, -31, 62, 62, 15); ctx.fillStyle = hexA(col, 0.22); ctx.fill();
        ctx.strokeStyle = hexA(col, 0.85); ctx.lineWidth = 2.6; ctx.stroke();
        ctx.restore();
        for (let j = 0; j < PIECES; j++) hole(basePos(i, j), false);
      });
      drawCenterRing();
      for (let k = 0; k < N; k++) hole(ringPos(k), SAFE.has(k));
      // الكرات (مع إزاحة عند التراكم)
      const cnt = {}, seen = {};
      SEATS.forEach(si => S.p[si].forEach(st => { if (st > 0 && st < TR) { const h = holesFor(si, st); cnt[h] = (cnt[h] || 0) + 1; } }));
      SEATS.forEach((s, si) => {
        const col = SCOL[si];
        S.p[si].forEach((st, pi) => {
          let pos;
          if (st <= 0) pos = basePos(si, pi);
          else if (st >= TR) pos = homePos(si, pi);
          else {
            const h = holesFor(si, st), n = cnt[h] || 1, t = seen[h] = (seen[h] || 0);
            seen[h] = t + 1;
            pos = ringPos(h);
            if (n > 1) { const a = Math.atan2(pos.y - CY, pos.x - CX); pos = { x: pos.x + Math.cos(a + Math.PI / 2) * (t - (n - 1) / 2) * 11, y: pos.y + Math.sin(a + Math.PI / 2) * (t - (n - 1) / 2) * 11 }; }
          }
          marble(pos.x, pos.y, col, marbleMovable(si, pi));
        });
      });
    }
    function fit() {
      const avail = Math.min(body.clientWidth || 330, 396);
      const k = Math.min(avail / BS, 1.3);
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(BS * k * DPR); canvas.height = Math.round(BS * k * DPR);
      canvas.style.width = Math.round(BS * k) + 'px'; canvas.style.height = Math.round(BS * k) + 'px';
      ctx.setTransform(k * DPR, 0, 0, k * DPR, 0, 0);
      render();
    }
    // ---- مروحة الأوراق ----
    function cardHTML(cd, isSel, ok) {
      const red = cd.suit === 'h' || cd.suit === 'd', jk = cd.suit === 'j';
      const big = cd.s === 'A' ? '+1/+11' : cd.s === '4' ? '−4' : cd.s === 'JK' ? 'أي حركة' : cd.s === 'J' ? 'تبديل' : ('+' + moveVal(cd));
      const fs = (cd.s === 'A') ? 15 : (cd.s === 'JK' || cd.s === 'J') ? 12 : (big.length > 3 ? 17 : 24);
      return `<button type="button" class="jcard${red ? ' red' : ''}${jk ? ' jk' : ''}${isSel ? ' sel' : ''}${ok ? '' : ' dim'}" data-ci="${cd.i}"><span class="rk">${cd.s === 'JK' ? '★' : esc(cd.s)}</span><span class="suit">${suitSVG(cd.suit, 14)}</span><span class="big" style="font-size:${fs}px">${esc(big)}</span></button>`;
    }
    function paintHand() {
      if (!S) { handEl.innerHTML = ''; return; }
      const hs = handSeat(), hand = S.hands[hs] || [], act = canAct();
      handEl.innerHTML = hand.map((c, i) => cardHTML(Object.assign({ i: i }, c), !!(sel && sel.i === i), act && playableCard(c, hs))).join('');
      handEl.querySelectorAll('[data-ci]').forEach(b => b.onclick = () => pickCard(num0(b.dataset.ci)));
    }
    function paintFoot() {
      if (!S) { foot.innerHTML = '<span>بانتظار بدء اللعبة…</span>'; return; }
      if (S.over) {
        const iWin = S.winner === (local ? 0 : meSeat);
        foot.innerHTML = `<b style="color:#f5d76e;font-size:15px">${gicon(iWin ? 'trophy' : 'dice', 16)} ${iWin ? 'فزت في جاكارو مجنونة!' : 'فاز ' + seatName(S.winner) + ' — حظ أوفر!'}</b>` + (local ? `<button type="button" id="jkAgain" class="ghost">${gicon('switch', 15)} لعبة جديدة</button>` : '') + '<span class="soc-turn-timer" style="display:none"></span>';
      } else {
        const hint = sel ? ('اضغط كرة للّعب بورقة ' + esc(sel.card.s === 'JK' ? 'الجوكر' : sel.card.s)) : 'اختر ورقة من مروحتك';
        foot.innerHTML = `<span>الدور: ${gicon('user', 13)} <b>${seatName(S.turn)}</b>${S.msg ? ' · ' + esc(S.msg) : ''} · <span style="color:#f5d76e">${hint}</span></span><button type="button" id="jkSwap" class="ghost"${canAct() ? '' : ' disabled style="opacity:.45"'}>${gicon('switch', 15)} تبديل الأوراق</button><span class="soc-turn-timer" style="display:none"></span>`;
      }
      const ab = foot.querySelector('#jkAgain'); if (ab) ab.onclick = () => { S = fresh(); sel = null; paintFoot(); paintHand(); render(); net.push(S, S.turn); };
      const sb = foot.querySelector('#jkSwap'); if (sb) sb.onclick = () => { if (!canAct()) { toast('⏳ ليس دورك'); return; } if (guard.auto) guard.userActed(); skipSwap(); };
      paintTurnTimer(); armGuard(); botTurn();
    }
    // ---- الروبوت الذكي ----
    function botAct() {
      if (!S || S.over) { return; }
      const seat = S.turn, hand = S.hands[seat] || [];
      const cands = hand.map((c, i) => ({ c: c, i: i })).filter(x => playableCard(x.c, seat));
      if (!cands.length) { sel = { i: 0, card: hand[0] || { s: '2', suit: 's' } }; skipSwap(); return; }
      const rank = c => c.s === 'JK' ? 100 : c.s === 'A' ? 92 : c.s === 'K' ? 88 : c.s === '10' ? 84 : c.s === 'J' ? 80 : moveVal(c);
      cands.sort((a, b) => rank(b.c) - rank(a.c));
      const pick = cands[0];
      sel = { i: pick.i, card: pick.c, swapFrom: null };
      const s = pick.c.s, p = S.p[seat];
      if (s === 'J') {
        const mine = p.map((x, i) => ({ x: x, i: i })).filter(o => o.x > 0 && o.x < TR);
        const opps = [];
        SEATS.forEach(o => { if (o !== seat) S.p[o].forEach((x, i) => { if (x > 0 && x < TR) opps.push({ seat: o, idx: i, x: x }); }); });
        if (mine.length && opps.length) { mine.sort((a, b) => b.x - a.x); opps.sort((a, b) => b.x - a.x); doSwap(seat, mine[0].i, { seat: opps[0].seat, idx: opps[0].idx }); return; }
      }
      if ((s === 'A' || s === 'K' || s === 'JK') && canExit(seat)) { const bi = p.indexOf(0); if (bi >= 0) { doMove(seat, bi, 1, 1, true); return; } }
      const v = moveVal(pick.c), opts = p.map((x, i) => ({ x: x, i: i })).filter(o => o.x > 0 && o.x < TR);
      if (s === '4') { const t = opts.filter(o => o.x - 4 >= 1)[0] || opts[0]; if (t) doMove(seat, t.i, 4, (t.x - 4 >= 1 ? -1 : 1)); else skipSwap(); return; }
      let best = null;
      for (const o of opts) if (o.x + v <= TR && (!best || o.x > best.x)) best = o;
      if (!best) best = opts[0];
      if (best) doMove(seat, best.i, v, 1); else skipSwap();
    }
    function botTurn(immediate) {
      if (local || net.spectate || !S || S.over) return;
      if (!net.isBot || !net.isBot(S.turn)) return;
      clearTimeout(botT);
      botT = setTimeout(() => { if (!document.body.contains(body) || !S || S.over || !net.isBot(S.turn)) return; botAct(); }, immediate ? 350 : 1050);
    }
    GAMES._result = () => {
      if (!S) return 'لعبة جاكارو مجنونة';
      const home = si => S.p[si].filter(x => x >= TR).length;
      const iWin = S.winner === (local ? 0 : meSeat);
      return S.over ? (iWin ? 'فزت في جاكارو مجنونة! (' + home(meSeat) + '/4)' : 'خسرت في جاكارو مجنونة') : ('جاكارو مجنونة جارية… ' + home(meSeat) + '/4 في البيت');
    };
    GAMES._over = () => !!(S && S.over);
    GAMES._cleanup = () => { clearTimeout(botT); botT = null; guard.clear(); window.removeEventListener('resize', onRe); };
    net.onUpdate = st => { if (st && st.p) { S = st; sel = null; paintFoot(); paintHand(); render(); } };
    if (!local && meSeat === 0 && !net.state && S) net.push(S, S.turn);   // مهيّئ الحالة لخصمي
    const onRe = () => fit();
    window.addEventListener('resize', onRe);
    fit(); paintFoot(); paintHand();
  }

  Object.assign(GAMES.ludo, { mount: mountLudo });
  Object.assign(GAMES.pool, { mount: mountPool });
  Object.assign(GAMES.uno, { mount: mountUno });
  Object.assign(GAMES.jackaroo, { mount: mountJackaroo });

  // ===============================================================
  //  🤝 ميثاق الاحترام + 📸🛡️ التبليغ بلقطة شاشة (دليل)
  // ===============================================================
  const CHARTER_TEXT = '🤝 قانون اللعب في Theniet Go: الاحترام المتبادل واجب بين الجميع. يُمنع السب أو الإزعاج منعاً باتاً، وأي مخالفة تؤدي للحظر النهائي من التطبيق.';
  // يظهر قبل الدخول إلى أي غرفة لعب أو محادثة عامة (مرّة واحدة لكل جلسة)
  SOC.showCharter = function () {
    return new Promise(resolve => {
      try { if (sessionStorage.getItem('th_charter_ok')) { resolve(true); return; } } catch (e) { }
      const s = sheet('🤝 ميثاق الاحترام', `<div class="soc-charter">
        <div class="t">${CHARTER_TEXT}</div>
        <div class="b">احترم الجميع، لا تُزعج أحداً، وامتنع عن السب أو الكلام غير اللائق. المحادثة والغرف تحت مراقبة الإدارة، وأي مخالفة قد تؤدي إلى ⛔ الحظر النهائي من التطبيق.</div>
        <button type="button" class="ok" id="charterOk">✅ أوافق وأدخل</button>
      </div>`);
      s.body.querySelector('#charterOk').onclick = () => { try { sessionStorage.setItem('th_charter_ok', '1'); } catch (e) { } s.close(); resolve(true); };
      s.ov.addEventListener('click', e => { if (e.target === s.ov) { s.close(); resolve(false); } });
    });
  };
  // 📸 التقاط لقطة الشاشة تلقائياً (html2canvas إن توفّرت) وإرجاع Blob
  async function captureScreenEl(el) {
    try {
      if (typeof window.html2canvas === 'function' && el) {
        const cv = await window.html2canvas(el, { backgroundColor: '#05080a', scale: 1, logging: false, useCORS: true });
        return await new Promise(res => cv.toBlob(b => res(b), 'image/jpeg', 0.82));
      }
    } catch (e) { }
    return null;
  }
  // 🛡️ نافذة التبليغ بلقطة شاشة (دليل إثبات) — ترفع اللقطة مع البلاغ إلى المدير العام
  SOC.reportWithShot = function (opts) {
    opts = opts || {};
    const me = SOC.phone();
    const target = opts.target || null;
    const targetName = opts.targetName || 'مستخدم';
    if (!target) { toast('⚠️ تعذّر تحديد المُشتكى منه'); return; }
    const s = sheet('📸🛡️ تبليغ مع لقطة شاشة (دليل)', `
      <div style="font-size:12.5px;color:#cfe6dc;line-height:1.9">🎯 المُشتكى منه: <b style="color:#f5d76e">${esc(targetName)}</b></div>
      <textarea class="soc-field" id="rpReason" maxlength="300" placeholder="اكتب سبب الشكوى…" style="margin-top:8px"></textarea>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${REPORT_REASONS.map(r => `<button type="button" class="soc-mini" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>
      <label class="soc-mini" style="display:inline-block;margin-top:10px">📷 رفع لقطة شاشة من هاتفك<input id="rpShot" type="file" accept="image/*" style="display:none"></label>
      <div id="rpPrev" style="font-size:11.5px;color:#9aa8a0;margin-top:6px">⏳ محاولة التقاط الشاشة تلقائياً…</div>
      <div style="font-size:11px;color:#9aa8a0;margin-top:8px">يُرسل البلاغ فوراً للمدير العام مع الدليل. المخالفة تؤدي للحظر النهائي ⛔.</div>`);
    let shotBlob = null, shotUrl = null;
    const prev = s.body.querySelector('#rpPrev');
    const setPrev = () => { if (shotUrl) prev.innerHTML = `<img class="soc-ev-shot" src="${shotUrl}" alt="دليل">`; };
    (async () => {
      const b = await captureScreenEl(opts.el || document.querySelector('.soc-game-wrap') || document.querySelector('.soc-chat'));
      if (b) { shotBlob = b; shotUrl = URL.createObjectURL(b); setPrev(); }
      else if (!shotUrl) prev.innerHTML = 'لا توجد مكتبة التقاط تلقائي — ارفع لقطة شاشة من هاتفك 📷';
    })();
    s.body.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { const t = s.body.querySelector('#rpReason'); t.value = b.dataset.r; });
    s.body.querySelector('#rpShot').onchange = e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      shotBlob = f; if (shotUrl) URL.revokeObjectURL(shotUrl); shotUrl = URL.createObjectURL(f); setPrev();
    };
    const sendBtn = document.createElement('button');
    sendBtn.type = 'button'; sendBtn.className = 'soc-mini ok'; sendBtn.textContent = '📤 إرسال البلاغ بالدليل';
    sendBtn.style.cssText = 'width:100%;margin-top:12px;padding:12px;font-size:14px';
    s.body.appendChild(sendBtn);
    sendBtn.onclick = async () => {
      const reason = (s.body.querySelector('#rpReason').value || '').trim();
      if (reason.length < 3) { toast('✍️ اكتب سبب الشكوى'); return; }
      sendBtn.disabled = true; sendBtn.textContent = '⏳ جارٍ الإرسال…';
      try {
        const fd = new FormData();
        fd.append('reporter_phone', me || '');
        fd.append('reporter_name', SOC.name() || '');
        fd.append('reported_phone', target);
        fd.append('reported_name', targetName);
        fd.append('reason', reason);
        fd.append('context', opts.context || '');
        if (shotBlob) fd.append('screenshot', shotBlob, 'shot.jpg');
        await api('users/report', { body: fd });
        toast('🛡️ أُرسل البلاغ بالدليل إلى المدير العام');
        s.close();
      } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإرسال')); sendBtn.disabled = false; sendBtn.textContent = '📤 إرسال البلاغ بالدليل'; }
    };
  };

  // ===============================================================
  //  💎 محفظة المجوهرات (توقيع matene) + 🎁 صندوق الهدايا الـ7 + 👑 كبار الداعمين
  // ===============================================================
  // 🧽 هدية سبونج بوب — رسم SVG متجهي ملوّن ومتحرّك (بديل إيموجي الكيبورد 🧽/😍)
  // إسفنجة صفراء مربّعة + ربطة عنق حمراء + عينان على شكل قلبين أحمرين نابضين + حركة قفز مبهجة + توقيع matene hamza و👑 Theniet Go
  const SPONGE_SVG = '<svg class="sponge-svg" viewBox="0 0 120 170" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><path id="spgHeart" d="M12 21s-8-4.9-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6.1-8 11-8 11z"/></defs><g class="spg-hop"><rect x="44" y="126" width="10" height="24" rx="3" fill="#e9c93f" stroke="#b8912a" stroke-width="2"/><rect x="66" y="126" width="10" height="24" rx="3" fill="#e9c93f" stroke="#b8912a" stroke-width="2"/><rect x="36" y="148" width="24" height="14" rx="6" fill="#1f1f1f"/><rect x="60" y="148" width="24" height="14" rx="6" fill="#1f1f1f"/><path d="M16 86 q-16 6 -13 24" fill="none" stroke="#e9c93f" stroke-width="7" stroke-linecap="round"/><path d="M104 86 q16 6 13 24" fill="none" stroke="#e9c93f" stroke-width="7" stroke-linecap="round"/><rect x="16" y="20" width="88" height="108" rx="15" fill="#f7d842" stroke="#c9a227" stroke-width="3"/><circle cx="38" cy="52" r="4" fill="#e6c235"/><circle cx="84" cy="66" r="5" fill="#e6c235"/><circle cx="48" cy="118" r="4.5" fill="#e6c235"/><circle cx="82" cy="120" r="3.5" fill="#e6c235"/><circle cx="30" cy="100" r="3" fill="#e6c235"/><g class="spg-beat"><use href="#spgHeart" transform="translate(28,34) scale(1.3)" fill="#e0245e" stroke="#a30f3c" stroke-width="0.9"/></g><g class="spg-beat"><use href="#spgHeart" transform="translate(62,34) scale(1.3)" fill="#e0245e" stroke="#a30f3c" stroke-width="0.9"/></g><path d="M46 90 q14 16 28 0" fill="none" stroke="#8a6a10" stroke-width="3.5" stroke-linecap="round"/><circle cx="36" cy="90" r="5" fill="#ff9eb5" opacity=".75"/><circle cx="84" cy="96" r="5" fill="#ff9eb5" opacity=".75"/><path d="M60 100 l6 5 l-6 5 l-6 -5 z" fill="#c81e3a"/><path d="M54 110 l12 0 l-3 14 l-3 5 l-3 -5 z" fill="#e0245e" stroke="#a30f3c" stroke-width="1.2"/></g></svg>';
  // 🐎 هدية «الحصان العربي الأصيل» — رسم SVG متجهي ذهبي متحرّك (ركض + رفرفة اللِّبدة والذيل) + توقيع matene hamza
  const HORSE_SVG = '<svg class="horse-svg" viewBox="0 0 200 180" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="hGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbf0b4"/><stop offset=".45" stop-color="#d4af37"/><stop offset="1" stop-color="#8a6a10"/></linearGradient><linearGradient id="hMane" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8a6a10"/><stop offset="1" stop-color="#5c430a"/></linearGradient><radialGradient id="hGlow" cx=".5" cy=".45" r=".55"><stop offset="0" stop-color="#fff6cf" stop-opacity=".85"/><stop offset="1" stop-color="#f5d76e" stop-opacity="0"/></radialGradient></defs><ellipse cx="100" cy="164" rx="58" ry="9" fill="#000" opacity=".2"/><circle cx="100" cy="88" r="74" fill="url(#hGlow)"/><g class="horse-run"><path d="M60 96q-8-28 18-34 22-6 44-3 25 4 34 19 8 13-2 23-8 8-24 9l-52 3q-18 1-18-16z" fill="url(#hGold)" stroke="#8a6a10" stroke-width="2.4" stroke-linejoin="round"/><path d="M138 68q6-24 26-32 12-5 17 5 3 8-5 14-10 7-13 19z" fill="url(#hGold)" stroke="#8a6a10" stroke-width="2.4" stroke-linejoin="round"/><path d="M156 30q4-13 11-13-3 9 1 13z" fill="#d4af37" stroke="#8a6a10" stroke-width="1.6"/><path d="M166 31q6-12 12-11-4 8-1 13z" fill="#d4af37" stroke="#8a6a10" stroke-width="1.6"/><circle cx="171" cy="47" r="2.8" fill="#3a2b06"/><path d="M176 44q8-8 13-2 4 5-4 11" fill="none" stroke="#8a6a10" stroke-width="2.4" stroke-linecap="round"/><path class="mane m1" d="M132 62q-10-14-4-27 5 10 14 16z" fill="url(#hMane)"/><path class="mane m2" d="M118 60q-12-13-8-26 7 10 16 14z" fill="url(#hMane)"/><path class="mane m3" d="M104 62q-12-9-11-22 7 9 15 11z" fill="url(#hMane)" opacity=".9"/><path class="tail t1" d="M58 92q-20-8-34 1" fill="none" stroke="url(#hMane)" stroke-width="9" stroke-linecap="round"/><path class="tail t2" d="M26 96q-12 8-10 24" fill="none" stroke="url(#hMane)" stroke-width="7" stroke-linecap="round"/></g><g class="horse-legs" fill="none" stroke="#8a6a10" stroke-width="7" stroke-linecap="round"><path class="hl hl1" d="M82 118q-10 26-24 34"/><path class="hl hl2" d="M102 121q1 27 11 35"/><path class="hl hl3" d="M128 116q14 21 30 25"/><path class="hl hl4" d="M68 122q-3 27-13 35"/></g></svg>';
  // 🐅 هدية «النمر الذهبي» — رسم SVG متجهي متحرّك (زئير + فكّ متحرّك + عينان متوهجتان) + توقيع matene hamza
  const TIGER_SVG = '<svg class="tiger-svg" viewBox="0 0 200 180" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><radialGradient id="tFur" cx=".5" cy=".4" r=".62"><stop offset="0" stop-color="#ffd76b"/><stop offset=".5" stop-color="#f0a021"/><stop offset="1" stop-color="#b96a0c"/></radialGradient><radialGradient id="tGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff2c2" stop-opacity=".8"/><stop offset="1" stop-color="#f5d76e" stop-opacity="0"/></radialGradient></defs><circle cx="100" cy="88" r="76" fill="url(#tGlow)"/><g class="tiger-head"><path d="M100 22q-44 0-54 36-8 30 11 54 17 22 43 24 26-2 43-24 19-24 11-54-10-36-54-36z" fill="url(#tFur)" stroke="#7a4a06" stroke-width="2.4"/><path d="M56 40q-11-17-4-27 10 6 17 21z" fill="url(#tFur)" stroke="#7a4a06" stroke-width="2"/><path d="M144 40q11-17 4-27-10 6-17 21z" fill="url(#tFur)" stroke="#7a4a06" stroke-width="2"/><path d="M58 42q-6-10-4-16 5 4 9 12z" fill="#f3b39a"/><path d="M142 42q6-10 4-16-5 4-9 12z" fill="#f3b39a"/><path d="M74 34q8 6 4 16-8-4-10-14z" fill="#5c3a06" opacity=".85"/><path d="M126 34q-8 6-4 16 8-4 10-14z" fill="#5c3a06" opacity=".85"/><path d="M100 46q-8 8-2 16 4 6 2 10" fill="none" stroke="#5c3a06" stroke-width="5" stroke-linecap="round"/><g class="tiger-eyes"><ellipse cx="76" cy="74" rx="13" ry="9" fill="#fff8e6"/><ellipse cx="124" cy="74" rx="13" ry="9" fill="#fff8e6"/><circle cx="76" cy="74" r="6" fill="#7db32a"/><circle cx="124" cy="74" r="6" fill="#7db32a"/><ellipse cx="76" cy="74" rx="2.2" ry="5.4" fill="#1c1c1c"/><ellipse cx="124" cy="74" rx="2.2" ry="5.4" fill="#1c1c1c"/></g><path d="M92 96q8-6 16 0 5 4 0 8-8 4-16 0-5-4 0-8z" fill="#8a4a2a"/><path d="M100 104v6" stroke="#7a4a06" stroke-width="3" stroke-linecap="round"/><path d="M60 66l10 4M60 78l10-2M140 66l-10 4M140 78l-10-2" stroke="#5c3a06" stroke-width="3" stroke-linecap="round"/><path d="M72 100l-11 3M128 100l11 3" stroke="#5c3a06" stroke-width="2.6" stroke-linecap="round" opacity=".8"/><path d="M78 52l4 12M100 48v12M122 52l-4 12" stroke="#5c3a06" stroke-width="3.2" stroke-linecap="round"/><g class="tiger-jaw"><path d="M84 116q16 17 32 0-16 6-32 0z" fill="#7a2b12" stroke="#5c2a0c" stroke-width="2"/><path d="M88 118l4 9 4-9zM104 118l4 9 4-9z" fill="#fff"/><path d="M96 125l4 9 4-9z" fill="#fff"/></g></g></svg>';
  // 🇩🇿 هدية «علم الجزائر الخفّاق» — رسم SVG متجهي ملوّن يرفرف بفخر (نغمة وطنية Web Audio) + توقيع matene hamza
  const DZFLAG_SVG = '<svg class="gfxgift dzflag-svg" viewBox="0 0 200 150" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><mask id="dzCres"><rect x="0" y="0" width="200" height="150" fill="#000"/><circle cx="104" cy="66" r="27" fill="#fff"/><circle cx="117" cy="66" r="22" fill="#000"/></mask><clipPath id="dzClip"><rect x="20" y="20" width="160" height="92" rx="7"/></clipPath><linearGradient id="dzPole" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbf0b4"/><stop offset="1" stop-color="#8a6a10"/></linearGradient></defs><rect x="12" y="14" width="6" height="112" rx="3" fill="url(#dzPole)"/><g class="dz-wave" clip-path="url(#dzClip)"><rect x="20" y="20" width="80" height="92" fill="#006233"/><rect x="100" y="20" width="80" height="92" fill="#ffffff"/><rect x="20" y="20" width="160" height="92" fill="#d21034" mask="url(#dzCres)"/><path d="M119 52.5 L121.6 59.9 L129.5 60.1 L123.2 64.9 L125.5 72.4 L119 67.9 L112.5 72.4 L114.8 64.9 L108.5 60.1 L116.4 59.9 Z" fill="#d21034"/></g><rect x="20" y="20" width="160" height="92" rx="7" fill="none" stroke="#c9a227" stroke-width="3"/><text class="gfx-sig" x="100" y="140" text-anchor="middle">matene hamza · Theniet Go</text></svg>';
  // 🏹 هدية «طفل كيوبيد يطلق سهم الورد» — رسم SVG متجهي ملوّن (أجنحة ترفرف + سهم ينتهي بوردة حمراء) + توقيع matene hamza
  const CUPID_SVG = '<svg class="gfxgift cupid-svg" viewBox="0 0 200 184" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="cpWing" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#cfe3ff"/></linearGradient><radialGradient id="cpGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffe3ef" stop-opacity=".9"/><stop offset="1" stop-color="#ff9ec4" stop-opacity="0"/></radialGradient><radialGradient id="cpRose" cx=".5" cy=".4" r=".6"><stop offset="0" stop-color="#ff6b8a"/><stop offset="1" stop-color="#b3123c"/></radialGradient></defs><circle cx="100" cy="84" r="82" fill="url(#cpGlow)"/><g class="cp-fly"><path class="cp-wing cp-w1" d="M78 72 q-40 -36 -62 -8 q24 4 28 30 q-22 2 -24 24 q32 8 60 -16 z" fill="url(#cpWing)" stroke="#a9c8f0" stroke-width="2"/><path class="cp-wing cp-w2" d="M122 72 q40 -36 62 -8 q-24 4 -28 30 q22 2 24 24 q-32 8 -60 -16 z" fill="url(#cpWing)" stroke="#a9c8f0" stroke-width="2"/><path d="M86 84 L60 76" stroke="#e0b083" stroke-width="7" stroke-linecap="round"/><path d="M114 84 L138 76" stroke="#e0b083" stroke-width="7" stroke-linecap="round"/><path d="M86 80 Q100 94 114 80 L110 104 L90 104 Z" fill="#fff7ec" stroke="#e0b083" stroke-width="2"/><circle cx="100" cy="60" r="20" fill="#ffd9b3" stroke="#e0b083" stroke-width="2"/><path d="M100 40 Q112 26 118 38" fill="none" stroke="#f4c542" stroke-width="4" stroke-linecap="round"/><circle cx="92" cy="58" r="2.8" fill="#5a3a1a"/><circle cx="108" cy="58" r="2.8" fill="#5a3a1a"/><circle cx="85" cy="64" r="3.4" fill="#ffb3c6" opacity=".8"/><circle cx="115" cy="64" r="3.4" fill="#ffb3c6" opacity=".8"/><path d="M94 67 Q100 72 106 67" fill="none" stroke="#c96a5a" stroke-width="2.2" stroke-linecap="round"/></g><g class="cp-arrow"><path d="M46 58 Q76 82 46 104" fill="none" stroke="#a9762e" stroke-width="5" stroke-linecap="round"/><line x1="46" y1="81" x2="150" y2="81" stroke="#c9a227" stroke-width="3.4"/><path d="M46 81 L30 73 L30 89 Z" fill="#c9a227"/><g class="cp-rose" transform="translate(150,81)"><circle r="14" fill="url(#cpRose)"/><path d="M0 -14 Q11 -10 0 14 Q-11 -10 0 -14 Z" fill="#ff8fa8" opacity=".65"/><path d="M-12 -5 Q0 6 12 -5" fill="none" stroke="#ffd0dd" stroke-width="1.6"/><circle r="4.2" fill="#ffd7e0"/></g></g><text class="gfx-sig" x="100" y="170" text-anchor="middle">matene hamza · Theniet Go</text></svg>';
  // 💋 هدية «قبلة الحب المتفجّرة بالقلوب» — رسم SVG متجهي لشفاه حمراء نابضة تتفجّر قلوباً + توقيع matene hamza
  const LOVEKISS_SVG = '<svg class="gfxgift lovekiss-svg" viewBox="0 0 200 160" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><radialGradient id="lkLip" cx=".5" cy=".4" r=".65"><stop offset="0" stop-color="#ff4d6d"/><stop offset="1" stop-color="#9e0b2e"/></radialGradient><radialGradient id="lkGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffd0dd" stop-opacity=".85"/><stop offset="1" stop-color="#ff9ec4" stop-opacity="0"/></radialGradient></defs><circle cx="100" cy="76" r="78" fill="url(#lkGlow)"/><g class="lk-lips"><path d="M100 52 Q64 52 44 72 Q70 64 100 76 Q130 64 156 72 Q136 52 100 52 Z" fill="url(#lkLip)" stroke="#7a0a22" stroke-width="2"/><path d="M100 76 Q70 64 44 72 Q66 102 100 104 Q134 102 156 72 Q130 64 100 76 Z" fill="url(#lkLip)" stroke="#7a0a22" stroke-width="2"/><path d="M100 76 Q86 68 70 68" fill="none" stroke="#ffd0dd" stroke-width="2" opacity=".7"/></g><g class="lk-shine"><path d="M70 60 q10 -6 20 -2" fill="none" stroke="#fff" stroke-width="2.4" opacity=".6" stroke-linecap="round"/></g><text class="gfx-sig" x="100" y="148" text-anchor="middle">matene hamza · Theniet Go</text></svg>';
  // 🐱 هدية «رقصة القطط المرحة» — رسم SVG متجهي لقطّين لطيفين يرقصان (نغمة مرح Web Audio) + توقيع matene hamza
  const CATDANCE_SVG = '<svg class="gfxgift catdance-svg" viewBox="0 0 200 172" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><radialGradient id="ctGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff3d6" stop-opacity=".85"/><stop offset="1" stop-color="#ffd88a" stop-opacity="0"/></radialGradient></defs><circle cx="100" cy="80" r="78" fill="url(#ctGlow)"/><g class="ct-dance ct-left"><path class="ct-tail" d="M40 132 q-28 -6 -26 -32" fill="none" stroke="#f6a94a" stroke-width="7" stroke-linecap="round"/><ellipse cx="64" cy="122" rx="24" ry="30" fill="#f6a94a" stroke="#b96a0c" stroke-width="2.4"/><path d="M48 58 l-8 -22 l20 12 z M80 58 l8 -22 l-20 12 z" fill="#f6a94a" stroke="#b96a0c" stroke-width="2.4"/><circle cx="64" cy="72" r="24" fill="#fbc27a" stroke="#b96a0c" stroke-width="2.4"/><circle cx="56" cy="70" r="2.8" fill="#3a2b06"/><circle cx="72" cy="70" r="2.8" fill="#3a2b06"/><path d="M64 78 l-3 4 l6 0 z" fill="#d2694a"/><path d="M64 82 q-6 6 -12 2 M64 82 q6 6 12 2" fill="none" stroke="#8a5a10" stroke-width="1.8" stroke-linecap="round"/></g><g class="ct-dance ct-right"><path class="ct-tail" d="M164 130 q28 -6 26 -32" fill="none" stroke="#8fc7ff" stroke-width="7" stroke-linecap="round"/><ellipse cx="140" cy="120" rx="24" ry="30" fill="#8fc7ff" stroke="#2f6fae" stroke-width="2.4"/><path d="M124 56 l-8 -22 l20 12 z M156 56 l8 -22 l-20 12 z" fill="#8fc7ff" stroke="#2f6fae" stroke-width="2.4"/><circle cx="140" cy="70" r="24" fill="#b7dbff" stroke="#2f6fae" stroke-width="2.4"/><circle cx="132" cy="68" r="2.8" fill="#1c3350"/><circle cx="148" cy="68" r="2.8" fill="#1c3350"/><path d="M140 76 l-3 4 l6 0 z" fill="#e07a8a"/><path d="M140 80 q-6 6 -12 2 M140 80 q6 6 12 2" fill="none" stroke="#2f6fae" stroke-width="1.8" stroke-linecap="round"/></g><text class="gfx-sig" x="100" y="158" text-anchor="middle">matene hamza · Theniet Go</text></svg>';
  // ✨ هدية «السلام عليكم» — لوحة SVG مزخرفة بخط عربي فني متلألئ (سعر رمزي للترحيب) + توقيع matene hamza
  const SALAM_SVG = '<svg class="gfxgift salam-svg" viewBox="0 0 220 140" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="slGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbf0b4"/><stop offset=".5" stop-color="#d4af37"/><stop offset="1" stop-color="#8a6a10"/></linearGradient><radialGradient id="slBg" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="#13322a"/><stop offset="1" stop-color="#07130f"/></radialGradient></defs><rect x="6" y="6" width="208" height="128" rx="18" fill="url(#slBg)" stroke="url(#slGold)" stroke-width="3"/><rect x="16" y="16" width="188" height="108" rx="13" fill="none" stroke="url(#slGold)" stroke-width="1.4" opacity=".7"/><g class="sl-spark" fill="#f5d76e"><path d="M34 34 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z"/><path d="M186 34 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z"/><path d="M34 96 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z"/><path d="M186 96 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z"/></g><text class="sl-ar" x="110" y="76" text-anchor="middle">السلام عليكم</text><text class="gfx-sig" x="110" y="120" text-anchor="middle">matene hamza · Theniet Go</text></svg>';
  // ✨ هدية «مرحباً» — لوحة SVG مزخرفة بخط عربي فني متلألئ (سعر رمزي للترحيب) + توقيع matene hamza
  const MARHABA_SVG = '<svg class="gfxgift marhaba-svg" viewBox="0 0 220 140" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="mrGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbf0b4"/><stop offset=".5" stop-color="#d4af37"/><stop offset="1" stop-color="#8a6a10"/></linearGradient><radialGradient id="mrBg" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="#1a2438"/><stop offset="1" stop-color="#070b13"/></radialGradient></defs><rect x="6" y="6" width="208" height="128" rx="18" fill="url(#mrBg)" stroke="url(#mrGold)" stroke-width="3"/><rect x="16" y="16" width="188" height="108" rx="13" fill="none" stroke="url(#mrGold)" stroke-width="1.4" opacity=".7"/><g class="mr-spark" fill="#f5d76e"><path d="M34 34 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z"/><path d="M186 34 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z"/><path d="M34 96 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z"/><path d="M186 96 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z"/></g><text class="mr-ar" x="110" y="76" text-anchor="middle">مرحباً</text><text class="gfx-sig" x="110" y="120" text-anchor="middle">matene hamza · Theniet Go</text></svg>';
  // 👑 هدية «التاج الملكي النازل» — رسم SVG ذهبي مرصّع بالجواهر ينزل على صورة المُستلِم ثم يختفي + توقيع matene hamza
  const ROYALCROWN_SVG = '<svg class="gfxgift royalcrown-svg" viewBox="0 0 200 160" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="rcGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset=".45" stop-color="#d4af37"/><stop offset="1" stop-color="#8a6a10"/></linearGradient><radialGradient id="rcGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff6cf" stop-opacity=".85"/><stop offset="1" stop-color="#f5d76e" stop-opacity="0"/></radialGradient></defs><circle cx="100" cy="84" r="78" fill="url(#rcGlow)"/><g class="rc-crown"><path d="M34 116 L34 62 L62 88 L100 38 L138 88 L166 62 L166 116 Z" fill="url(#rcGold)" stroke="#8a6a10" stroke-width="3" stroke-linejoin="round"/><rect x="34" y="112" width="132" height="18" rx="6" fill="url(#rcGold)" stroke="#8a6a10" stroke-width="3"/><circle cx="34" cy="58" r="7" fill="#ff5d7a" stroke="#8a6a10" stroke-width="2"/><circle cx="166" cy="58" r="7" fill="#ff5d7a" stroke="#8a6a10" stroke-width="2"/><circle cx="100" cy="34" r="8" fill="#5db9ff" stroke="#8a6a10" stroke-width="2"/><circle cx="66" cy="120" r="6" fill="#4ade80" stroke="#8a6a10" stroke-width="2"/><circle cx="100" cy="120" r="6" fill="#ff5d7a" stroke="#8a6a10" stroke-width="2"/><circle cx="134" cy="120" r="6" fill="#4ade80" stroke="#8a6a10" stroke-width="2"/><path d="M70 64 l6 8 l-6 8 l-6 -8 z" fill="#fff" opacity=".55"/></g><text class="gfx-sig" x="100" y="150" text-anchor="middle">matene hamza · Theniet Go</text></svg>';
  // 💰 هدية «صندوق الكنز الذهبي المتساقط» — رسم SVG لصندوق كنز يُفتح ويتساقط منه الذهب + توقيع matene hamza
  const TREASURE_SVG = '<svg class="gfxgift treasure-svg" viewBox="0 0 200 170" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="trWood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a9762e"/><stop offset="1" stop-color="#6d4715"/></linearGradient><linearGradient id="trGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset=".5" stop-color="#d4af37"/><stop offset="1" stop-color="#8a6a10"/></linearGradient><radialGradient id="trGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff6cf" stop-opacity=".85"/><stop offset="1" stop-color="#f5d76e" stop-opacity="0"/></radialGradient></defs><circle cx="100" cy="88" r="80" fill="url(#trGlow)"/><g class="tr-coins"><circle cx="70" cy="76" r="11" fill="url(#trGold)" stroke="#8a6a10" stroke-width="2"/><circle cx="100" cy="70" r="12" fill="url(#trGold)" stroke="#8a6a10" stroke-width="2"/><circle cx="130" cy="76" r="11" fill="url(#trGold)" stroke="#8a6a10" stroke-width="2"/><circle cx="85" cy="58" r="9" fill="url(#trGold)" stroke="#8a6a10" stroke-width="2"/><circle cx="116" cy="58" r="9" fill="url(#trGold)" stroke="#8a6a10" stroke-width="2"/></g><g class="tr-lid"><path d="M40 84 q0 -34 60 -34 q60 0 60 34 z" fill="url(#trWood)" stroke="#4a2f0c" stroke-width="3"/><rect x="40" y="80" width="120" height="10" rx="4" fill="url(#trGold)" stroke="#8a6a10" stroke-width="2"/></g><rect x="40" y="90" width="120" height="56" rx="8" fill="url(#trWood)" stroke="#4a2f0c" stroke-width="3"/><rect x="40" y="90" width="120" height="12" fill="url(#trGold)" opacity=".85"/><rect x="92" y="102" width="16" height="26" rx="3" fill="url(#trGold)" stroke="#8a6a10" stroke-width="2"/><circle cx="100" cy="114" r="3.5" fill="#4a2f0c"/><text class="gfx-sig" x="100" y="160" text-anchor="middle">matene hamza · Theniet Go</text></svg>';
  const GIFT_FX_ICON = { cartoon: SPONGE_SVG, horse: HORSE_SVG, tiger: TIGER_SVG, dzflag: DZFLAG_SVG, cupid: CUPID_SVG, lovekiss: LOVEKISS_SVG, catdance: CATDANCE_SVG, salam: SALAM_SVG, marhaba: MARHABA_SVG, royalcrown: ROYALCROWN_SVG, treasure: TREASURE_SVG };
  // 🎯 جزيئات ملوّنة مرسومة بالكود (قلوب/نجوم/عملات ذهبية) — بديل إيموجي الكيبورد في المؤثّرات الجديدة
  const MINI_HEART = '<svg class="gfxp" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-8-4.9-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6.1-8 11-8 11z" fill="#ff4d6d" stroke="#a30f3c" stroke-width="1"/></svg>';
  const MINI_STAR = '<svg class="gfxp" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3 7l7 .6l-5.3 4.6L18.3 22L12 18l-6.3 4l1.6-7.8L2 9.6L9 9z" fill="#f5d76e" stroke="#c9a227" stroke-width="1"/></svg>';
  const MINI_COIN = '<svg class="gfxp" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#d4af37" stroke="#8a6a10" stroke-width="1.6"/><circle cx="12" cy="12" r="6.4" fill="#f7e08a"/><path d="M12 7l4 5l-4 5l-4 -5z" fill="#8a6a10"/></svg>';
  const giftIconOf = (key, fallback) => key === 'hamza_santa' ? SANTA.thumb(24) : GIFT_FX_ICON[String(key || '')] || esc(fallback || '🎁');
  const GIFT_META = {
    rose:   { icon: '🌹', name: 'وردة فاخرة',            price: 50,    fx: 'rose' },
    heart:  { icon: '❤️', name: 'قلب متوهج',              price: 100,   fx: 'heart' },
    cedar:  { icon: '🌲', name: 'أرز المداد الثلجي',      price: 250,   fx: 'cedar' },
    coffee: { icon: '☕', name: 'فنجان قهوة ثنية الحد',   price: 500,   fx: 'coffee' },
    car:    { icon: '🏎️', name: 'سيارة رياضية ذهبية',     price: 2000,  fx: 'car' },
    lion:   { icon: '🦁', name: 'الأسد الملكي',           price: 5000,  fx: 'lion' },
    crown:  { icon: '👑', name: 'تاج ثنية الحد الأسطوري', price: 10000, fx: 'crown' },
    kiss:   { icon: '💋', name: 'بوسة متوهجة',            price: 300,   fx: 'kiss' },
    cartoon:{ icon: SPONGE_SVG, name: 'سبونج بوب بعيون قلوب', price: 750,   fx: 'cartoon' },
    ring:   { icon: '💍', name: 'خاتم ألماس متلألئ',       price: 1000,  fx: 'ring' },
    watch:  { icon: '⌚', name: 'ساعة فاخرة ذهبية',        price: 1500,  fx: 'watch' },
    eagle:  { icon: '🦅', name: 'نسر جبال الونشريس',      price: 3000,  fx: 'eagle' },
    horse:  { icon: HORSE_SVG, name: 'الحصان العربي الأصيل', price: 4000, fx: 'horse' },
    tiger:  { icon: TIGER_SVG, name: 'النمر الذهبي',         price: 4500, fx: 'tiger' },
    dzflag:     { icon: DZFLAG_SVG,     name: 'علم الجزائر الخفّاق 🇩🇿',  price: 500,  fx: 'dzflag' },
    cupid:      { icon: CUPID_SVG,      name: 'طفل كيوبيد يطلق سهم الورد', price: 1200, fx: 'cupid' },
    lovekiss:   { icon: LOVEKISS_SVG,   name: 'قبلة الحب المتفجّرة بالقلوب', price: 800, fx: 'lovekiss' },
    catdance:   { icon: CATDANCE_SVG,   name: 'رقصة القطط المرحة',        price: 600,  fx: 'catdance' },
    salam:      { icon: SALAM_SVG,      name: 'السلام عليكم',             price: 50,   fx: 'salam' },
    marhaba:    { icon: MARHABA_SVG,    name: 'مرحباً',                   price: 50,   fx: 'marhaba' },
    royalcrown: { icon: ROYALCROWN_SVG, name: 'التاج الملكي النازل',       price: 3500, fx: 'royalcrown' },
    treasure:   { icon: TREASURE_SVG,   name: 'صندوق الكنز الذهبي',       price: 4500, fx: 'treasure' }
  };
  let GEMS = { enabled: false, jewels: 0 };
  SOC.gemsBalance = async function () {
    const me = SOC.phone(); if (!me) return GEMS;
    try { const d = await api('jewels/balance?phone=' + encodeURIComponent(me)); GEMS = { enabled: !!d.enabled, jewels: num0(d.jewels) }; } catch (e) { }
    return GEMS;
  };
  // 🎁 فتح صندوق الهدايا الـ7 داخل المحادثة أو غرفة اللعب
  SOC.openGiftBox = async function (opts) {
    opts = opts || {};
    const me = SOC.phone(); if (!me) { toast('⚠️ أدخل رقمك أولاً'); return; }
    await SOC.gemsBalance();
    const s = sheet('🎁 صندوق الهدايا', `<div class="soc-gift-bal">💎 رصيدك: <b id="giftBal">${GEMS.jewels}</b> مجوهرة</div>
      <div class="soc-gift-grid">${Object.keys(GIFT_META).map(k => { const g = GIFT_META[k]; return `<button type="button" class="soc-gift-item" data-k="${k}"><b>${g.icon}</b><span>${g.name}</span><small>${g.price} 💎</small></button>`; }).join('')}</div>
      <div class="soc-gift-sign">👑 Theniet Go · matene hamza</div>`);
    s.body.querySelectorAll('[data-k]').forEach(b => b.onclick = async () => {
      const k = b.dataset.k, g = GIFT_META[k];
      if (GEMS.jewels < g.price) { toast('💎 رصيدك لا يكفي — تحتاج ' + g.price + ' مجوهرة'); return; }
      b.disabled = true;
      try {
        const d = await api('gifts/send', { json: { from_phone: me, from_name: SOC.name(), to_phone: opts.to_phone || null, to_name: opts.to_name || null, gift_key: k, context: opts.context || 'chat', game: opts.game || null, room_no: opts.room_no || null } });
        GEMS.jewels = num0(d.jewels); const b2 = s.ov.querySelector('#giftBal'); if (b2) b2.textContent = GEMS.jewels;
        toast('🎁 أُهديت ' + g.name + (k === 'cartoon' ? '' : ' ' + g.icon));
        if (typeof opts.onSent === 'function') { try { opts.onSent(k, g); } catch (e) { } }
        SOC.playGiftFx(k, SOC.name());
        s.close();
      } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإهداء')); b.disabled = false; }
    });
  };
  // 🎁 إهداء سريع لأي مستخدم — زرّ صغير بجانب «➕ إضافة صديق» (قبل الإضافة أو بعدها)
  SOC.giftToUser = async function (toPhone, toName) {
    if (!toPhone) return;
    if (!SOC.phone()) { try { await SOC.askPhone({ title: '🎁 إرسال هدية', note: 'أدخل رقمك لإرسال هدية لهذا المستخدم.' }); } catch (e) { } }
    const me = SOC.phone(); if (!me) return;
    SOC.openGiftBox({ to_phone: toPhone, to_name: toName || '', context: 'friend' });
  };
  // 🎬 تشغيل مؤثّر الهدية على كامل الشاشة (شعار Theniet Go 👑 + توقيع matene hamza)
  SOC.playGiftFx = function (key, giverName) {
    const g = GIFT_META[key]; if (!g || !g.fx) return;
    const who = String(giverName || '').slice(0, 24);
    const sign = `<div class="brand">👑 Theniet Go</div><div class="sig">matene hamza</div>`;
    const layer = document.createElement('div'); layer.className = 'soc-gift-stage';
    const cleanup = ms => setTimeout(() => layer.remove(), ms);
    if (g.fx === 'heart') {
      const fx = document.createElement('div'); fx.className = 'soc-gift-heartfx';
      fx.innerHTML = `<div class="box" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)"><div class="em pulse">❤️</div><div class="cap">${who ? esc(who) + ' أهداك قلباً متوهجاً' : 'قلب متوهج'}</div>${sign}</div>`;
      document.body.appendChild(fx); cleanup(3200);
    }
    if (g.fx === 'rose') {
      layer.innerHTML = `<div class="box"><div class="em">🌹</div><div class="cap">${who ? esc(who) + ' أهداك وردة فاخرة' : 'وردة فاخرة'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(2800);
      for (let i = 0; i < 14; i++) { const r = document.createElement('div'); r.className = 'soc-fall'; r.textContent = '🌹'; r.style.left = (4 + Math.random() * 92) + '%'; r.style.animationDuration = (2.2 + Math.random() * 1.4) + 's'; layer.appendChild(r); }
    }
    if (g.fx === 'cedar') {
      layer.innerHTML = `<div class="box"><div class="em">🌲</div><div class="cap">${who ? esc(who) + ' أهداك شجرة أرز المداد الثلجية' : 'شجرة أرز المداد'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(4600);
      // ❄️ تساقط ثلج أبيض كثيف وناعم على كامل الشاشة حول شجرة الأرز
      for (let i = 0; i < 70; i++) { const r = document.createElement('div'); r.className = 'soc-fall'; r.textContent = Math.random() < 0.25 ? '❄' : '❄️'; r.style.left = (Math.random() * 98) + '%'; r.style.fontSize = (10 + Math.random() * 20) + 'px'; r.style.animationDuration = (3 + Math.random() * 3.2) + 's'; r.style.animationDelay = (Math.random() * 2.4) + 's'; r.style.opacity = String(0.5 + Math.random() * 0.5); layer.appendChild(r); }
    }
    if (g.fx === 'coffee') {
      layer.innerHTML = `<div class="box"><div class="em">☕</div><div class="cap">${who ? esc(who) + ' أهداك فنجان قهوة ثنية الحد' : 'فنجان قهوة ثنية الحد'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(3200);
      for (let i = 0; i < 10; i++) { const r = document.createElement('div'); r.className = 'soc-fall'; r.textContent = '✨'; r.style.left = (40 + Math.random() * 20) + '%'; r.style.animationDuration = (1.6 + Math.random() * 1.2) + 's'; r.style.animationDelay = (Math.random() * 0.8) + 's'; layer.appendChild(r); }
    }
    if (g.fx === 'car') {
      try { const ac = new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), gn = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = 90; gn.gain.value = 0.05; o.connect(gn); gn.connect(ac.destination); o.start(); o.frequency.linearRampToValueAtTime(180, ac.currentTime + 1.4); gn.gain.linearRampToValueAtTime(0.001, ac.currentTime + 1.8); o.stop(ac.currentTime + 1.9); } catch (e) { }
      layer.innerHTML = `<div class="box"><div class="em drive">🏎️</div><div class="cap" style="margin-top:40px">${who ? esc(who) + ' أهداك سيارة رياضية ذهبية' : 'سيارة رياضية ذهبية'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(3400);
    }
    if (g.fx === 'lion') {
      try { const ac = new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), gn = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = 140; gn.gain.value = 0.06; o.connect(gn); gn.connect(ac.destination); o.start(); o.frequency.exponentialRampToValueAtTime(60, ac.currentTime + 1.4); gn.gain.linearRampToValueAtTime(0.001, ac.currentTime + 1.6); o.stop(ac.currentTime + 1.7); } catch (e) { }
      layer.innerHTML = `<div class="box"><div class="em">🦁</div><div class="cap">${who ? esc(who) + ' أهداك الأسد الملكي' : 'الأسد الملكي'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(3400);
    }
    if (g.fx === 'crown') {
      layer.innerHTML = `<div class="box"><div class="em">👑</div><div class="cap">${who ? esc(who) + ' أهداك تاج ثنية الحد الأسطوري' : 'تاج ثنية الحد الأسطوري'}</div>${sign}</div>`;
      document.body.appendChild(layer);
      for (let i = 0; i < 30; i++) { const r = document.createElement('div'); r.className = 'soc-fire'; r.textContent = '🎆'; r.style.left = (4 + Math.random() * 92) + '%'; r.style.top = (6 + Math.random() * 62) + '%'; r.style.animationDelay = (Math.random() * 1.6) + 's'; layer.appendChild(r); }
      cleanup(4200);
    }
    if (g.fx === 'ring') {
      try { const ac = new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), gn = ac.createGain(); o.type = 'sine'; o.frequency.value = 880; gn.gain.value = 0.05; o.connect(gn); gn.connect(ac.destination); o.start(); o.frequency.exponentialRampToValueAtTime(1760, ac.currentTime + 0.5); gn.gain.linearRampToValueAtTime(0.001, ac.currentTime + 1.2); o.stop(ac.currentTime + 1.3); } catch (e) { }
      layer.innerHTML = `<div class="box"><div class="em shine">💍</div><div class="cap">${who ? esc(who) + ' أهداك خاتم ألماس متلألئ' : 'خاتم ألماس متلألئ'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(3800);
      for (let i = 0; i < 24; i++) { const r = document.createElement('div'); r.className = 'soc-fall'; r.textContent = '✨'; r.style.left = (6 + Math.random() * 88) + '%'; r.style.animationDuration = (1.6 + Math.random() * 1.6) + 's'; r.style.animationDelay = (Math.random() * 1.2) + 's'; layer.appendChild(r); }
    }
    if (g.fx === 'watch') {
      layer.innerHTML = `<div class="box"><div class="em glow">⌚</div><div class="cap">${who ? esc(who) + ' أهداك ساعة فاخرة ذهبية' : 'ساعة فاخرة ذهبية'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(4000);
      for (let i = 0; i < 26; i++) { const r = document.createElement('div'); r.className = 'soc-fire'; r.textContent = '✨'; r.style.left = (6 + Math.random() * 88) + '%'; r.style.top = (10 + Math.random() * 60) + '%'; r.style.animationDelay = (Math.random() * 1.4) + 's'; layer.appendChild(r); }
    }
    if (g.fx === 'kiss') {
      layer.innerHTML = `<div class="box"><div class="em pulse">💋</div><div class="cap">${who ? esc(who) + ' أهداك بوسة متوهجة' : 'بوسة متوهجة'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(3600);
      for (let i = 0; i < 22; i++) { const r = document.createElement('div'); r.className = 'soc-fall'; r.textContent = '💋'; r.style.left = (4 + Math.random() * 92) + '%'; r.style.animationDuration = (1.8 + Math.random() * 1.6) + 's'; r.style.animationDelay = (Math.random() * 1) + 's'; layer.appendChild(r); }
    }
    if (g.fx === 'eagle') {
      try { const ac = new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), gn = ac.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(1700, ac.currentTime); o.frequency.exponentialRampToValueAtTime(2600, ac.currentTime + 0.18); o.frequency.exponentialRampToValueAtTime(900, ac.currentTime + 0.7); gn.gain.setValueAtTime(0.0001, ac.currentTime); gn.gain.exponentialRampToValueAtTime(0.12, ac.currentTime + 0.05); gn.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.9); o.connect(gn); gn.connect(ac.destination); o.start(); o.stop(ac.currentTime + 1); } catch (e) { }
      layer.innerHTML = `<div class="box"><div class="em fly">🦅</div><div class="cap" style="margin-top:44px">${who ? esc(who) + ' أهداك نسر جبال الونشريس' : 'نسر جبال الونشريس'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(4200);
      for (let i = 0; i < 14; i++) { const r = document.createElement('div'); r.className = 'soc-fall'; r.textContent = '🪶'; r.style.left = (6 + Math.random() * 88) + '%'; r.style.animationDuration = (2 + Math.random() * 1.8) + 's'; r.style.animationDelay = (Math.random() * 1.2) + 's'; layer.appendChild(r); }
    }
    if (g.fx === 'cartoon') {
      layer.innerHTML = `<div class="box"><div class="em">${SPONGE_SVG}</div><div class="cap">${who ? esc(who) + ' أهداك سبونج بوب بعيون قلوب' : 'سبونج بوب — شخصية كرتونية بعيون قلوب'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(4200);
      for (let i = 0; i < 18; i++) { const r = document.createElement('div'); r.className = 'soc-fall'; r.textContent = Math.random() < 0.5 ? '💖' : '💛'; r.style.left = (6 + Math.random() * 88) + '%'; r.style.animationDuration = (1.8 + Math.random() * 1.6) + 's'; r.style.animationDelay = (Math.random() * 1) + 's'; layer.appendChild(r); }
    }
    if (g.fx === 'horse') {
      // 🐎 دقّات حوافر متسارعة
      try { const ac = new (window.AudioContext || window.webkitAudioContext)(); for (let i = 0; i < 5; i++) { const t0 = ac.currentTime + i * 0.2; const o = ac.createOscillator(), gn = ac.createGain(); o.type = 'square'; o.frequency.setValueAtTime(155, t0); o.frequency.exponentialRampToValueAtTime(78, t0 + 0.14); gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(0.13, t0 + 0.02); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16); o.connect(gn); gn.connect(ac.destination); o.start(t0); o.stop(t0 + 0.2); } setTimeout(() => { try { ac.close(); } catch (e) { } }, 1600); } catch (e) { }
      layer.innerHTML = `<div class="box"><div class="em gallop">${HORSE_SVG}</div><div class="cap" style="margin-top:30px">${who ? esc(who) + ' أهداك الحصان العربي الأصيل 🐎' : 'الحصان العربي الأصيل 🐎'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(4400);
      for (let i = 0; i < 16; i++) { const r = document.createElement('div'); r.className = 'soc-fire'; r.textContent = '✨'; r.style.left = (4 + Math.random() * 92) + '%'; r.style.top = (18 + Math.random() * 52) + '%'; r.style.animationDelay = (Math.random() * 1.4) + 's'; layer.appendChild(r); }
    }
    if (g.fx === 'tiger') {
      // 🐅 زئير عميق مدوٍّ
      try { const ac = new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), gn = ac.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(132, ac.currentTime); o.frequency.exponentialRampToValueAtTime(46, ac.currentTime + 1.6); gn.gain.setValueAtTime(0.0001, ac.currentTime); gn.gain.exponentialRampToValueAtTime(0.28, ac.currentTime + 0.08); gn.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 1.8); o.connect(gn); gn.connect(ac.destination); o.start(); o.stop(ac.currentTime + 1.9); } catch (e) { }
      layer.innerHTML = `<div class="box"><div class="em tigerpulse">${TIGER_SVG}</div><div class="cap" style="margin-top:26px">${who ? esc(who) + ' أهداك النمر الذهبي 🐅' : 'النمر الذهبي 🐅'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(4600);
      for (let i = 0; i < 20; i++) { const r = document.createElement('div'); r.className = 'soc-fire'; r.textContent = Math.random() < 0.5 ? '🔥' : '⚡'; r.style.left = (4 + Math.random() * 92) + '%'; r.style.top = (6 + Math.random() * 62) + '%'; r.style.animationDelay = (Math.random() * 1.5) + 's'; layer.appendChild(r); }
    }
    if (g.fx === 'dzflag') {
      // 🇩🇿 نغمة وطنية هادئة تتصاعد
      try { const ac = new (window.AudioContext || window.webkitAudioContext)(); [392, 523, 659, 784].forEach((f, i) => { const t0 = ac.currentTime + i * 0.3; const o = ac.createOscillator(), gn = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f, t0); gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(0.2, t0 + 0.05); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55); o.connect(gn); gn.connect(ac.destination); o.start(t0); o.stop(t0 + 0.6); }); setTimeout(() => { try { ac.close(); } catch (e) { } }, 2200); } catch (e) { }
      layer.innerHTML = `<div class="box"><div class="em wave">${DZFLAG_SVG}</div><div class="cap">${who ? esc(who) + ' أهداك علم الجزائر الخفّاق 🇩🇿' : 'علم الجزائر الخفّاق 🇩🇿'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(4800);
      for (let i = 0; i < 18; i++) { const r = document.createElement('div'); r.className = 'soc-fall'; r.innerHTML = MINI_STAR; r.style.left = (4 + Math.random() * 92) + '%'; r.style.animationDuration = (2 + Math.random() * 2) + 's'; r.style.animationDelay = (Math.random() * 1.4) + 's'; layer.appendChild(r); }
    }
    if (g.fx === 'cupid') {
      try { const ac = new (window.AudioContext || window.webkitAudioContext)(); [659, 880, 1047].forEach((f, i) => { const t0 = ac.currentTime + i * 0.16; const o = ac.createOscillator(), gn = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f, t0); gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(0.16, t0 + 0.04); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5); o.connect(gn); gn.connect(ac.destination); o.start(t0); o.stop(t0 + 0.55); }); setTimeout(() => { try { ac.close(); } catch (e) { } }, 1600); } catch (e) { }
      layer.innerHTML = `<div class="box"><div class="em">${CUPID_SVG}</div><div class="cap">${who ? esc(who) + ' أهداك طفل كيوبيد وسهم الورد 🏹' : 'طفل كيوبيد يطلق سهم الورد 🏹'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(4600);
      for (let i = 0; i < 24; i++) { const r = document.createElement('div'); r.className = 'soc-fall'; r.innerHTML = MINI_HEART; r.style.left = (4 + Math.random() * 92) + '%'; r.style.animationDuration = (1.8 + Math.random() * 1.8) + 's'; r.style.animationDelay = (Math.random() * 1.2) + 's'; layer.appendChild(r); }
    }
    if (g.fx === 'lovekiss') {
      layer.innerHTML = `<div class="box"><div class="em burst">${LOVEKISS_SVG}</div><div class="cap">${who ? esc(who) + ' أهداك قبلة حب متفجّرة بالقلوب 💋' : 'قبلة الحب المتفجّرة بالقلوب 💋'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(4200);
      for (let i = 0; i < 40; i++) { const r = document.createElement('div'); r.className = 'soc-fall'; r.innerHTML = MINI_HEART; r.style.left = (4 + Math.random() * 92) + '%'; r.style.animationDuration = (1.4 + Math.random() * 1.6) + 's'; r.style.animationDelay = (Math.random() * 1) + 's'; r.style.transform = 'scale(' + (0.6 + Math.random() * 1) + ')'; layer.appendChild(r); }
    }
    if (g.fx === 'catdance') {
      // 🐱 نغمة مرحـة مضحكة
      try { const ac = new (window.AudioContext || window.webkitAudioContext)(); [523, 587, 659, 587, 698, 784].forEach((f, i) => { const t0 = ac.currentTime + i * 0.18; const o = ac.createOscillator(), gn = ac.createGain(); o.type = 'square'; o.frequency.setValueAtTime(f, t0); gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(0.13, t0 + 0.03); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15); o.connect(gn); gn.connect(ac.destination); o.start(t0); o.stop(t0 + 0.17); }); setTimeout(() => { try { ac.close(); } catch (e) { } }, 1800); } catch (e) { }
      layer.innerHTML = `<div class="box"><div class="em">${CATDANCE_SVG}</div><div class="cap">${who ? esc(who) + ' أهداك رقصة القطط المرحة 🐱' : 'رقصة القطط المرحة 🐱'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(4400);
      for (let i = 0; i < 16; i++) { const r = document.createElement('div'); r.className = 'soc-fire'; r.innerHTML = MINI_HEART; r.style.left = (4 + Math.random() * 92) + '%'; r.style.top = (8 + Math.random() * 62) + '%'; r.style.animationDelay = (Math.random() * 1.3) + 's'; layer.appendChild(r); }
    }
    if (g.fx === 'salam' || g.fx === 'marhaba') {
      const isS = g.fx === 'salam';
      try { const ac = new (window.AudioContext || window.webkitAudioContext)(); [isS ? 523 : 587, isS ? 659 : 740, isS ? 784 : 880].forEach((f, i) => { const t0 = ac.currentTime + i * 0.15; const o = ac.createOscillator(), gn = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f, t0); gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(0.15, t0 + 0.04); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45); o.connect(gn); gn.connect(ac.destination); o.start(t0); o.stop(t0 + 0.5); }); setTimeout(() => { try { ac.close(); } catch (e) { } }, 1500); } catch (e) { }
      layer.innerHTML = `<div class="box"><div class="em wave">${isS ? SALAM_SVG : MARHABA_SVG}</div><div class="cap">${who ? esc(who) + ' ' + (isS ? 'يقول لك: السلام عليكم ✨' : 'يرحّب بك: مرحباً ✨') : (isS ? 'السلام عليكم' : 'مرحباً')}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(4200);
      for (let i = 0; i < 20; i++) { const r = document.createElement('div'); r.className = 'soc-fall'; r.innerHTML = MINI_STAR; r.style.left = (4 + Math.random() * 92) + '%'; r.style.animationDuration = (1.8 + Math.random() * 1.8) + 's'; r.style.animationDelay = (Math.random() * 1.2) + 's'; layer.appendChild(r); }
    }
    if (g.fx === 'royalcrown') {
      try { const ac = new (window.AudioContext || window.webkitAudioContext)(); [523, 784, 1047].forEach((f, i) => { const t0 = ac.currentTime + i * 0.2; const o = ac.createOscillator(), gn = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f, t0); gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(0.2, t0 + 0.05); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.7); o.connect(gn); gn.connect(ac.destination); o.start(t0); o.stop(t0 + 0.75); }); setTimeout(() => { try { ac.close(); } catch (e) { } }, 2000); } catch (e) { }
      layer.innerHTML = `<div class="box"><div class="em crown-drop">${ROYALCROWN_SVG}</div><div class="cap">${who ? esc(who) + ' أهداك التاج الملكي النازل 👑' : 'التاج الملكي النازل 👑'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(4600);
      for (let i = 0; i < 26; i++) { const r = document.createElement('div'); r.className = 'soc-fire'; r.innerHTML = MINI_STAR; r.style.left = (4 + Math.random() * 92) + '%'; r.style.top = (4 + Math.random() * 60) + '%'; r.style.animationDelay = (Math.random() * 1.4) + 's'; layer.appendChild(r); }
    }
    if (g.fx === 'treasure') {
      try { const ac = new (window.AudioContext || window.webkitAudioContext)(); for (let i = 0; i < 6; i++) { const t0 = ac.currentTime + i * 0.14; const o = ac.createOscillator(), gn = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(880 + i * 90, t0); gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(0.15, t0 + 0.03); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3); o.connect(gn); gn.connect(ac.destination); o.start(t0); o.stop(t0 + 0.32); } setTimeout(() => { try { ac.close(); } catch (e) { } }, 1800); } catch (e) { }
      layer.innerHTML = `<div class="box"><div class="em">${TREASURE_SVG}</div><div class="cap">${who ? esc(who) + ' أهداك صندوق الكنز الذهبي 💰' : 'صندوق الكنز الذهبي 💰'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(4800);
      for (let i = 0; i < 32; i++) { const r = document.createElement('div'); r.className = 'soc-fall'; r.innerHTML = MINI_COIN; r.style.left = (4 + Math.random() * 92) + '%'; r.style.animationDuration = (1.6 + Math.random() * 2) + 's'; r.style.animationDelay = (Math.random() * 1.4) + 's'; r.style.transform = 'scale(' + (0.7 + Math.random() * 0.9) + ')'; layer.appendChild(r); }
    }
  };
  // 👑 محفظة المجوهرات: الرصيد + السجل + لوحة كبار الداعمين VIP
  SOC.openWallet = async function () {
    const me = SOC.phone(); if (!me) { await SOC.ensurePhone({ title: '💎 محفظة المجوهرات', note: 'أدخل رقمك لعرض رصيدك من المجوهرات وإهداء أصدقائك.' }); }
    const phone = SOC.phone(); if (!phone) return;
    const s = sheet('💎 محفظة المجوهرات', `<div class="soc-empty">⏳ جارٍ التحميل…</div>`);
    let bal = { jewels: 0 }, ledger = [], top = [];
    try {
      const [b1, b2, b3] = await Promise.all([
        api('jewels/balance?phone=' + encodeURIComponent(phone)).catch(() => ({})),
        api('jewels/ledger?phone=' + encodeURIComponent(phone)).catch(() => ({ ledger: [] })),
        api('gifts/top').catch(() => ({ top: [] }))
      ]);
      bal = b1 || {}; ledger = (b2 && b2.ledger) || []; top = (b3 && b3.top) || [];
      GEMS = { enabled: !!b1.enabled, jewels: num0(b1.jewels) };
    } catch (e) { }
    s.body.innerHTML = `
      <div class="soc-gift-bal">💎 رصيدك الحالي: <b>${num0(bal.jewels)}</b> مجوهرة</div>
      <div style="display:flex;gap:8px;margin-bottom:10px"><button type="button" class="soc-mini ok" id="wlGift" style="flex:1">🎁 إهداء هدية</button></div>
      <div style="font-weight:900;color:#f5d76e;margin:10px 0 4px">👑 كبار الداعمين (VIP)</div>
      ${top.length ? top.slice(0, 10).map(t => `<div class="soc-vip-row"><span class="rk">${t.rank}</span><span style="flex:1">${esc(t.name || 'مستخدم')}</span><b style="color:#f5d76e">${t.spent} 💎</b></div>`).join('') : '<div class="soc-empty">لا داعمين بعد — كن أول 👑</div>'}
      <div style="font-weight:900;color:#f5d76e;margin:14px 0 4px">📜 سجل حركاتي</div>
      ${ledger.length ? ledger.slice(0, 30).map(l => `<div class="soc-vip-row"><span style="flex:1;font-size:12.5px">${esc(l.note || l.kind || '')}</span><b style="color:${num0(l.amount) >= 0 ? '#22c55e' : '#f87171'}">${num0(l.amount) >= 0 ? '+' : ''}${num0(l.amount)} 💎</b></div>`).join('') : '<div class="soc-empty">لا حركات بعد</div>'}
      <div class="soc-gift-sign">👑 Theniet Go · matene hamza</div>`;
    s.body.querySelector('#wlGift').onclick = () => { s.close(); SOC.openGiftBox({ context: 'wallet' }); };
  };

  // 💳 رواق الشحن والرصيد — نافذة الزبون الموحّدة (مجوهرات 💎 أو رصيد Go 💵) وإرسال طلب الشحن
  SOC.openTopup = async function (opts) {
    opts = opts || {};
    if (!SOC.phone()) { try { await SOC.ensurePhone({ title: '💳 رواق الشحن والرصيد', note: 'أدخل رقمك لإرسال طلب شحن المجوهرات أو رصيد Go.' }); } catch (e) { } }
    const phone = SOC.phone(); if (!phone) return;
    const nm = (opts.to_name || SOC.name() || '');
    let packs = [], welcome = 0;
    try { const d = await api('topup/packages'); packs = (d && d.packages) || []; welcome = num0(d && d.welcome_gems); } catch (e) { }
    if (!packs.length) packs = [{ n: 1, dzd: 500, gems: 500 }, { n: 2, dzd: 1000, gems: 1100 }, { n: 3, dzd: 1500, gems: 1800 }, { n: 4, dzd: 2000, gems: 2600 }];
    let kind = 'gems', pkgNo = packs[0] ? packs[0].n : 1, amount = 0;
    const s = sheet('💳 رواق الشحن والرصيد', `
      <div style="font-size:12.5px;color:#9aa8a0;margin-bottom:8px">اختر نوع الشحن وسيصل طلبك فوراً إلى <b style="color:#f5d76e">المدير العام ومسؤول الشحن المناوب</b> لتحديد مكان الدفع وتفعيل الرصيد لحسابك.</div>
      ${welcome ? `<div class="soc-gift-bal">🎁 رصيد ترحيبي: <b>${welcome}</b> مجوهرة لكل حساب جديد</div>` : ''}
      <div class="soc-topup-tabs"><button type="button" data-tb="gems" class="on">💎 شحن مجوهرات</button><button type="button" data-tb="go">💵 شحن رصيد Go</button></div>
      <div id="tpBody"></div>
      <input class="soc-field" id="tpNote" maxlength="120" placeholder="✍️ ملاحظة (اختياري)" style="margin-top:8px">
      <button class="soc-prime" type="button" id="tpGo" style="width:100%;margin-top:10px">⚡ أرسل طلب الشحن الآن</button>
      <div class="msg" id="tpMsg" style="min-height:16px;font-size:12.5px;color:#f87171;margin-top:8px"></div>
      <div class="soc-gift-sign">👑 Theniet Go · matene hamza</div>`);
    const paint = () => {
      s.body.querySelectorAll('[data-tb]').forEach(b => b.classList.toggle('on', b.dataset.tb === kind));
      const box = s.body.querySelector('#tpBody');
      if (kind === 'gems') {
        box.innerHTML = `<div class="soc-topup-packs">${packs.map(p => `<button type="button" class="soc-topup-pack${p.n === pkgNo ? ' on' : ''}" data-pk="${p.n}"><b>${p.gems} 💎</b><span>${p.dzd} دج</span></button>`).join('')}</div>`;
        box.querySelectorAll('[data-pk]').forEach(b => b.onclick = () => { pkgNo = num0(b.dataset.pk); paint(); });
      } else {
        box.innerHTML = `<div class="soc-topup-quick">${[500, 1000, 1500, 2000].map(a => `<button type="button" data-qa="${a}">${a} دج</button>`).join('')}</div>
          <input class="soc-field" id="tpAmt" type="number" min="50" inputmode="numeric" placeholder="💵 أو اكتب المبلغ بالدج" value="${amount || ''}" style="direction:ltr">`;
        box.querySelectorAll('[data-qa]').forEach(b => b.onclick = () => { amount = num0(b.dataset.qa); const inp = box.querySelector('#tpAmt'); if (inp) inp.value = amount; });
        const inp = box.querySelector('#tpAmt'); if (inp) inp.oninput = () => { amount = num0(inp.value); };
      }
    };
    s.body.querySelectorAll('[data-tb]').forEach(b => b.onclick = () => { kind = b.dataset.tb; paint(); });
    paint();
    s.body.querySelector('#tpGo').onclick = async () => {
      const msg = s.body.querySelector('#tpMsg'); const note = (s.body.querySelector('#tpNote').value || '').trim();
      const btn = s.body.querySelector('#tpGo');
      const payload = { phone, name: nm, kind, note };
      if (kind === 'gems') payload.pkg_no = pkgNo;
      else { payload.amount_dzd = amount; if (!(amount >= 50)) { msg.textContent = '❌ أدخل مبلغاً صالحاً (50 دج على الأقل)'; return; } }
      btn.disabled = true; btn.textContent = '⏳ جارٍ الإرسال…';
      try {
        await api('topup/request', { json: payload });
        s.close();
        toast('✅ أُرسل طلب الشحن — سيتواصل معك مسؤول الشحن لتحديد مكان الدفع 💳');
      } catch (e) { msg.textContent = '⚠️ ' + (e.message || 'تعذّر إرسال الطلب'); btn.disabled = false; btn.textContent = '⚡ أرسل طلب الشحن الآن'; }
    };
  };

  // ===============================================================
  //  💬 زرّ الرسائل (الصف الثاني) + ❤️ متابَعاتي (الصف الأول) + مركز الرسائل الموحّد
  // ===============================================================
  function paintMsgBadge(n) { const b = $('socMsgBdg'); if (b) { b.textContent = n; b.classList.toggle('hide', !n); } }
  function paintFollowBadge(n) { const b = $('socFwBdg'); if (b) { b.textContent = n; b.classList.toggle('hide', !n); } }

  SOC.mountMsg = function (el) {
    if (!el) return;
    el.innerHTML = `<button type="button" class="soc-txtbtn" id="socMsgBtn" title="الرسائل والمحادثات">${HDR_ICO.msg}<span class="lbl">الرسائل</span><span class="bdg hide" id="socMsgBdg">0</span></button>`;
    $('socMsgBtn').onclick = () => SOC.openFriends();
  };
  // 🌐 زرّ «تواصل» بالكرة الأرضية الذهبية (الصف الثاني بجانب 💬 الرسائل و 🔔 الإشعارات) — التحوّل الكامل للمنصة
  SOC.mountSocial = function (el) {
    if (!el) return;
    el.innerHTML = `<button type="button" class="soc-txtbtn soc-txtbtn-globe" id="socSocialBtn" title="تواصل — منصة التواصل الاجتماعي ثنية الحد">${HDR_ICO.socSocial}<span class="lbl">تواصل</span></button>`;
    $('socSocialBtn').onclick = () => SOC.openSocial();
  };
  // 💳 زرّ الشحن/المحفظة (السطر الأول يساراً بجانب 👤 حسابي) — يفتح نافذة شحن المجوهرات ورصيد Go
  SOC.mountTopup = function (el) {
    if (!el) return;
    el.innerHTML = `<button type="button" class="soc-ubtn" id="socTopupBtn" title="الشحن والمحفظة — رصيد Go والمجوهرات">${HDR_ICO.wallet}</button>`;
    $('socTopupBtn').onclick = () => SOC.openTopup();
  };
  // 🌐 الدخول إلى منصة التواصل الاجتماعي (التحوّل الكامل) — انتقال سلس مع فتح الصفحة
  SOC.openSocial = function () { try { location.href = '/social.html'; } catch (e) { } };

  // ===============================================================
  //  🎙️ الغرف الصوتية المباشرة (Voice Rooms) — Theniet Go
  //   8 مقاعد · مايك WebRTC · شاشة يوتيوب مشتركة · ألعاب تحدّي · Co-Hosts · Soundboard
  //   هدايا 💎 · تبليغ فوري للإدارة والمراقبين · دعوة ذكية داخل/خارج التطبيق
  // ===============================================================
  const VR_SEATS = 8;
  const VR_TAG = '🎙️VRINV|';                 // وسم بطاقة دعوة الغرفة داخل المحادثة
  const VR_APK = '/ThenietGo.apk';           // رابط تحميل التطبيق
  const vIco = (p, c) => '<svg class="vr-ic" viewBox="0 0 24 24" fill="none" stroke="' + (c || 'currentColor') + '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  const VRI = {
    mic: vIco('<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v4M8 22h8"/>'),
    micOff: vIco('<path d="M2 2l20 20"/><path d="M9 9v3a3 3 0 0 0 4.6 2.4"/><path d="M15 6.5V6a3 3 0 0 0-5.7-1.3"/><path d="M5 11a7 7 0 0 0 10.6 6"/><path d="M12 18v4M8 22h8"/>'),
    share: vIco('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>'),
    hand: vIco('<path d="M18 11V6a2 2 0 0 0-4 0"/><path d="M14 10V4a2 2 0 0 0-4 0v2"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2a8 8 0 0 1-8-8"/>'),
    gift: vIco('<path d="M20 12v10H4V12"/><path d="M2 7h20v5H2z"/><path d="M12 22V7"/><path d="M12 7S10.5 2 7.5 2 5 5 5 5h7zM12 7s1.5-5 4.5-5S19 5 19 5h-7z"/>'),
    report: vIco('<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22V4"/>'),
    yt: vIco('<rect x="2" y="4" width="20" height="16" rx="5"/><path d="M10 9l5 3-5 3z"/>'),
    game: vIco('<rect x="2" y="6" width="20" height="12" rx="4"/><path d="M7 12h3M8.5 10.5v3M15 11h.01M17.5 13.5h.01"/>'),
    plus: vIco('<path d="M12 5v14M5 12h14"/>'),
    exit: vIco('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>'),
    crown: vIco('<path d="M3 8l4 4 5-7 5 7 4-4v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>'),
    shield: vIco('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'),
    lock: vIco('<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'),
    users: vIco('<path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M21 21v-2a4 4 0 0 0-3-3.9"/>'),
    sound: vIco('<path d="M11 5L6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>'),
    spark: vIco('<path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8"/>'),
    eye: vIco('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3.1"/>'),
    swords: vIco('<path d="M14.6 14.6 20.6 8.6 21.6 3.6 16.6 4.6 10.6 10.6"/><path d="M9.4 9.4 3.4 15.4 2.4 20.4 7.4 19.4 13.4 13.4"/><path d="m14.6 14.6-4.2-4.2"/>'),
    msg: vIco('<path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.5 8.7 8.7 0 0 1-3.8-.8L3 21l1.9-5.6A8.4 8.4 0 0 1 4 11.5 8.5 8.5 0 0 1 12.5 3 8.4 8.4 0 0 1 21 11.5z"/>'),
    menu: vIco('<path d="M4 6h16M4 12h16M4 18h16"/>'),
    play: vIco('<path d="M7 4l13 8-13 8z" fill="currentColor"/>'),
    pause: vIco('<path d="M8 5v14M16 5v14" stroke-width="4"/>'),
    fwd: vIco('<path d="M4 6l8 6-8 6zM12 6l8 6-8 6z" fill="currentColor"/>'),
    swap: vIco('<path d="M7 7h13l-4-4M17 17H4l4 4"/>'),
    down: vIco('<path d="M6 9l6 6 6-6"/>'),
    up: vIco('<path d="M6 15l6-6 6 6"/>'),
    back: vIco('<path d="M20 6l-8 6 8 6zM12 6l-8 6 8 6z" fill="currentColor"/>')
  };
  const VR_YT_LOGO = w => '<svg viewBox="0 0 28 20" width="' + w + '" height="' + Math.round(w * 20 / 28) + '" aria-hidden="true" style="flex:0 0 auto"><rect x=".5" y=".5" width="27" height="19" rx="5.5" fill="#FF0000" stroke="#fff" stroke-width="1"/><path d="M11 5.5l8 4.5-8 4.5z" fill="#fff"/></svg>';
  const VR_CSS = `
  .vr-i{display:inline-flex;align-items:center;gap:7px}
  .vr-ic{width:19px;height:19px;flex:0 0 auto}
  /* شريط الغرف أعلى الحائط */
  .vr-stripwrap{background:linear-gradient(160deg,rgba(37,99,235,.10),rgba(124,58,237,.07));border:1px solid rgba(37,99,235,.30);border-radius:16px;padding:10px 12px}
  .vr-strip-head{display:flex;align-items:center;gap:8px;font-weight:900;font-size:14px;color:#cfe0ff;margin-bottom:9px}
  .vr-strip-head .vr-ic{color:#06B6D4}
  .vr-strip-head .vr-more{margin-inline-start:auto;border:1px solid rgba(37,99,235,.5);background:rgba(37,99,235,.16);color:#bfdbfe;font-family:inherit;font-weight:800;font-size:12px;padding:4px 12px;border-radius:999px;cursor:pointer}
  .vr-strip{display:flex;gap:10px;overflow-x:auto;padding-bottom:4px;scrollbar-width:thin}
  .vr-card{position:relative;flex:0 0 auto;width:150px;height:104px;border-radius:14px;overflow:hidden;border:1px solid rgba(255,255,255,.14);background:linear-gradient(140deg,#1e293b,#0f172a);color:#fff;font-family:inherit;cursor:pointer;text-align:right;padding:0}
  .vr-card .cov{position:absolute;inset:0;background-size:cover;background-position:center;opacity:.62}
  .vr-card .live{position:absolute;top:7px;inset-inline-start:7px;width:24px;height:24px;border-radius:8px;display:flex;align-items:center;justify-content:center;background:linear-gradient(140deg,#7C3AED,#2563EB);box-shadow:0 4px 12px rgba(37,99,235,.5);color:#fff}
  .vr-card .live .vr-ic{width:14px;height:14px}
  .vr-card .pin{position:absolute;top:7px;inset-inline-end:7px;width:24px;height:24px;border-radius:8px;display:flex;align-items:center;justify-content:center;background:rgba(6,182,212,.85);color:#04222b}
  .vr-card .pin .vr-ic{width:14px;height:14px}
  .vr-card .ov{position:absolute;inset:auto 0 0 0;padding:8px 9px;background:linear-gradient(0deg,rgba(2,6,23,.94),rgba(2,6,23,.35) 70%,transparent);display:block}
  .vr-card .ov b{display:block;font-size:12.5px;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .vr-card .ov small{display:block;font-size:10.5px;color:#c7d2fe;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
  .vr-card .ov .n{display:inline-flex;align-items:center;gap:3px;font-size:10.5px;color:#6ee7b7;font-style:normal;margin-top:3px}
  .vr-card .ov .n .vr-ic{width:12px;height:12px}
  .vr-card .ov .n.vw{color:#7dd3fc;margin-inline-start:8px}
  .vr-card .ov .n.vw svg{width:13px;height:13px}
  .vr-crt{flex:0 0 auto;width:150px;height:104px;border-radius:14px;border:1px dashed rgba(37,99,235,.6);background:rgba(37,99,235,.09);color:#cfe0ff;font-family:inherit;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-weight:800;font-size:12.5px}
  .vr-crt .ic{width:34px;height:34px;border-radius:11px;display:flex;align-items:center;justify-content:center;background:linear-gradient(140deg,#2563EB,#7C3AED);color:#fff}
  .vr-crt small{font-size:10px;color:#93c5fd;font-weight:600}
  .vr-saved{flex:0 0 auto;min-width:168px;max-width:220px;border:1px solid rgba(52,211,153,.45);border-radius:14px;padding:8px;background:rgba(16,185,129,.1)}
  .vr-saved>b{display:block;color:#6ee7b7;font-size:12px;margin-bottom:6px}
  .vr-saved .vr-card{width:100%;height:92px}
  .vr-del{width:100%;margin-top:6px;border:0;border-radius:10px;padding:7px 8px;font-family:inherit;font-weight:800;font-size:11.5px;cursor:pointer;background:#7f1d1d;color:#fecaca}
  .vr-hall-list .vr-saved{max-width:none;width:100%;margin-bottom:10px}
  .vr-sk{display:flex;align-items:center;flex:0 0 auto;color:#93a3b8;font-size:12px;padding:6px 8px}
  /* صالة الغرف */
  .vr-hall{display:flex;flex-direction:column;gap:10px}
  .vr-new{display:flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:14px;padding:13px;font-family:inherit;font-weight:900;font-size:14.5px;color:#fff;cursor:pointer;background:linear-gradient(120deg,#2563EB,#7C3AED)}
  .vr-hall-list{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .vr-hall-list .vr-card,.vr-hall-list .vr-crt{width:100%;height:118px}
  @media(max-width:520px){.vr-hall-list{grid-template-columns:1fr}}
  /* نافذة الغرفة */
  /* ================= نافذة الغرفة الصوتية (تصميم فاخر عصري 10/10) ================= */
  .vr-ov{position:fixed;inset:0;z-index:99997;display:flex;flex-direction:column;font-family:Cairo,system-ui,sans-serif;direction:rtl;color:#fff;background:radial-gradient(1200px 700px at 50% -10%,#2a1430 0%,#0a0710 62%);overflow:hidden}
  .vr-bg{position:absolute;inset:0;z-index:0;background-size:cover;background-position:center;filter:blur(2.5px) brightness(.42);transform:scale(1.08)}
  .vr-ov:after{content:'';position:absolute;inset:0;z-index:0;pointer-events:none;background:linear-gradient(180deg,rgba(10,5,14,.5) 0%,rgba(10,5,14,.18) 42%,rgba(10,5,14,.8) 100%)}
  /* الشريط العلوي للغرفة */
  .vr-hd{position:relative;z-index:3;padding:9px 11px 0}
  .vr-hd-top{display:flex;align-items:center;gap:8px;border-radius:20px;padding:7px 9px;background:linear-gradient(120deg,rgba(44,14,34,.74),rgba(22,10,30,.62));border:1px solid rgba(245,215,110,.28);backdrop-filter:blur(12px);box-shadow:0 8px 24px rgba(0,0,0,.4)}
  .vr-hd-av{flex:0 0 auto;width:44px;height:44px;border-radius:14px;overflow:hidden;background:#331127;border:1.5px solid rgba(245,215,110,.6);display:flex;align-items:center;justify-content:center;font-size:21px}
  .vr-hd-av img{width:100%;height:100%;object-fit:cover}
  .vr-hd-id{min-width:0;flex:1}
  .vr-hd-id b{display:block;font-size:13.5px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .vr-hd-id small{display:block;font-size:10.5px;color:#f0d9a8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
  .vr-lv{flex:0 0 auto;font-size:10.5px;font-weight:900;color:#3a1a05;background:linear-gradient(120deg,#ffe08a,#f0b93b);border-radius:999px;padding:3px 9px;box-shadow:0 3px 10px rgba(240,185,59,.45)}
  .vr-hd-btn{flex:0 0 auto;width:36px;height:36px;border-radius:13px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:#ffdfe6;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
  .vr-hd-btn.red{border-color:rgba(239,68,68,.55);color:#ffd0d0}
  .vr-hd-btn .vr-ic{width:18px;height:18px}
  /* شريط إعلان الهدايا المتحرّك */
  .vr-giftstrip{position:relative;z-index:3;margin:8px 11px 0;display:none;align-items:center;gap:9px;border-radius:15px;padding:8px 13px;background:linear-gradient(100deg,rgba(16,185,129,.95),rgba(6,182,212,.88));border:1px solid rgba(255,255,255,.4);overflow:hidden;box-shadow:0 10px 26px rgba(16,185,129,.4)}
  .vr-giftstrip.on{display:flex;animation:vrGsIn .4s ease}
  .vr-giftstrip .em{font-size:24px;flex:0 0 auto;animation:vrGsPop .7s ease}
  .vr-giftstrip .tx{min-width:0;flex:1;font-size:12.5px;font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .vr-giftstrip .tx b{color:#fffbe0}
  @keyframes vrGsIn{from{transform:translateY(-16px);opacity:0}to{transform:none;opacity:1}}
  @keyframes vrGsPop{0%{transform:scale(.3) rotate(-14deg)}60%{transform:scale(1.3)}100%{transform:scale(1)}}
  .vr-mid{position:relative;z-index:3;flex:1;overflow:auto;padding:11px;width:100%;max-width:820px;margin:0 auto}
  /* شريط المتواجدين والمشاهدين */
  .vr-cap{display:flex;align-items:center;gap:8px;margin:4px 2px 10px}
  .vr-vbar{display:flex;align-items:center;gap:8px;width:100%}
  .vr-vb{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:900;color:#ffe6f0;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.16);border-radius:999px;padding:4px 11px}
  button.vr-vb{cursor:pointer;font-family:inherit}
  button.vr-vb:active{transform:scale(.97)}
  .soc-ov.vr-people{align-items:flex-end;justify-content:center;padding:0;background:rgba(3,6,5,.72)}
  .soc-ov.vr-people .soc-sheet{width:100%;max-width:520px;max-height:78vh;border-radius:20px 20px 0 0;padding:16px 14px 22px}
  .vr-plist{display:flex;flex-direction:column;gap:8px}
  .vr-prow{display:flex;align-items:center;gap:10px;width:100%;padding:8px 10px;border-radius:14px;border:1px solid rgba(212,175,55,.28);background:#161822;color:#fff;font-family:inherit;cursor:pointer;text-align:right}
  .vr-prow .av{width:42px;height:42px;border-radius:50%;overflow:hidden;flex:0 0 auto;display:flex;align-items:center;justify-content:center;background:#2a1430;font-size:18px}
  .vr-prow .av img,.vr-prow .av .soc-u-av,.vr-prow .av .soc-u-av img{width:100%;height:100%;object-fit:cover;border-radius:50%}
  .vr-prow b{display:block;font-size:14px;color:#fff}
  .vr-prow small{display:block;font-size:11.5px;color:#d4af37;margin-top:2px}
  .vr-vb .vr-ic{width:15px;height:15px;color:#7dd3fc}
  .vr-vstack{display:flex;align-items:center}
  .vr-vstack span{width:28px;height:28px;border-radius:50%;overflow:hidden;border:2px solid rgba(255,255,255,.35);margin-inline-start:-9px;background:#2a1430;display:flex;align-items:center;justify-content:center;font-size:14px}
  .vr-vstack span:first-child{margin-inline-start:0}
  .vr-vstack img{width:100%;height:100%;object-fit:cover}
  .vr-vsp{flex:1}
  .vr-vall{font-size:10.5px;font-weight:900;color:#f5d76e;border:1px solid rgba(245,215,110,.5);background:rgba(245,215,110,.12);border-radius:999px;padding:3px 10px}
  .vr-btn{display:inline-flex;align-items:center;gap:6px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.07);color:#f2e9f4;font-family:inherit;font-weight:800;font-size:12px;padding:8px 11px;border-radius:12px;cursor:pointer}
  .vr-btn:hover{border-color:rgba(245,215,110,.6);background:rgba(245,215,110,.14)}
  .vr-btn.blue{background:linear-gradient(120deg,#2563EB,#7C3AED);border:0;color:#fff}
  .vr-btn.cyan{border-color:rgba(6,182,212,.6);color:#a5f3fc}
  .vr-btn.green{border-color:rgba(16,185,129,.6);color:#a7f3d0}
  .vr-btn.red{border-color:rgba(239,68,68,.6);color:#fecaca}
  /* ===== المسرح (شاشة اليوتيوب / ألعاب التحدّي) بإطار أنيق ===== */
  .vr-stage{position:relative;margin:0 auto 14px;max-width:660px;border-radius:20px;overflow:hidden;border:2px solid rgba(245,215,110,.5);background:#07040a;box-shadow:0 18px 46px rgba(0,0,0,.65),0 0 34px rgba(239,68,68,.2)}
  .vr-stage.hide{display:none!important}
  .vr-stage .yta{position:relative;padding-top:56.25%;background:#000}
  .vr-stage .yta iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
  .vr-stage .yta .vr-yt-veil{position:absolute;inset:0;z-index:6;background:transparent;pointer-events:none}
  /* 🔊 شريط التحكّم في مستوى صوت الفيديو (يُطبّق على الجميع) */
  .vr-ytvol{display:inline-flex;align-items:center;gap:6px;color:#a5f3fc;font-size:11.5px;font-weight:800}
  .vr-ytvol input[type=range]{width:110px;accent-color:#06B6D4}
  /* 👤 شريط اختيار المستلِم في صندوق الهدايا */
  .vr-gr{border:1px solid rgba(245,215,110,.35);background:rgba(245,215,110,.07);border-radius:14px;padding:9px;margin-bottom:10px}
  .vr-gr-top{display:flex;align-items:center;gap:9px;margin-bottom:8px}
  .vr-gr-av{width:38px;height:38px;border-radius:50%;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#111a2e;border:2px solid rgba(245,215,110,.5);font-size:18px;flex:0 0 auto}
  .vr-gr-av img{width:100%;height:100%;object-fit:cover}
  .vr-gr-nm{font-size:13px;font-weight:900;color:#f5d76e}
  .vr-gr-sub{font-size:10.5px;color:#93a3b8}
  .vr-gr-chips{display:flex;gap:6px;flex-wrap:wrap;max-height:104px;overflow:auto}
  .vr-gr-chip{display:inline-flex;align-items:center;gap:5px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);color:#e7eefc;font-family:inherit;font-weight:800;font-size:11.5px;padding:5px 9px;border-radius:999px;cursor:pointer}
  .vr-gr-chip.on{border-color:rgba(245,215,110,.7);background:rgba(245,215,110,.16);color:#f5d76e}
  .vr-gr-chip img{width:18px;height:18px;border-radius:50%;object-fit:cover}
  .vr-stage .ygrid{display:grid;grid-template-columns:1fr 1fr;gap:9px;padding:11px}
  .vr-stage .ygrid button{display:flex;align-items:center;gap:8px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#e7eefc;font-family:inherit;font-weight:800;font-size:12.5px;padding:12px;border-radius:12px;cursor:pointer}
  .vr-stage .ygrid button:hover{border-color:rgba(6,182,212,.7)}
  .vr-stage .ygrid button .vr-ic{color:#06B6D4}
  .vr-board{padding:0 11px 11px}
  .vr-board .row{display:flex;align-items:center;gap:8px;font-size:12px;padding:6px 0;border-top:1px dashed rgba(255,255,255,.1);color:#cbd8ee}
  .vr-board .row b{margin-inline-start:auto;color:#f5d76e}
  /* ===== المقاعد الحمراء الفاخرة (Red Velvet VIP Seats) ===== */
  .vr-seats{display:flex;gap:10px;overflow-x:auto;padding:6px 2px 12px;scroll-snap-type:x proximity}
  .vr-seats::-webkit-scrollbar{height:6px}
  .vr-seats::-webkit-scrollbar-thumb{background:rgba(245,215,110,.4);border-radius:99px}
  .vr-seat{scroll-snap-align:center;position:relative;flex:0 0 auto;width:100px;display:flex;flex-direction:column;align-items:center;gap:6px;padding:17px 6px 10px;border-radius:20px 20px 14px 14px;border:1px solid rgba(245,215,110,.4);background:linear-gradient(180deg,rgba(140,26,40,.9),rgba(58,10,20,.94));box-shadow:0 10px 22px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.14);cursor:pointer;transition:.16s}
  .vr-seat:hover{transform:translateY(-3px);border-color:rgba(245,215,110,.85)}
  .vr-seat.empty{border-style:dashed;border-color:rgba(255,255,255,.25);background:linear-gradient(180deg,rgba(60,16,30,.5),rgba(28,8,16,.62));color:#ecc9d4}
  .vr-seat.me{border-color:#06B6D4;box-shadow:0 0 0 2px rgba(6,182,212,.35),0 10px 22px rgba(0,0,0,.5)}
  .vr-seat.speak .vr-av{border-color:#10B981}
  .vr-num{position:absolute;top:5px;inset-inline-start:8px;font-size:9.5px;font-weight:900;color:#3a1a05;background:linear-gradient(120deg,#ffe08a,#f0b93b);border-radius:8px;padding:1px 7px;box-shadow:0 2px 6px rgba(0,0,0,.4)}
  .vr-join{font-size:10.5px;font-weight:900;color:#3a1a05;background:linear-gradient(120deg,#ffe08a,#f0b93b);border-radius:999px;padding:2px 13px}
  @keyframes vrpulse{0%{box-shadow:0 0 0 0 rgba(16,185,129,.6)}70%{box-shadow:0 0 0 14px rgba(16,185,129,0)}100%{box-shadow:0 0 0 0 rgba(16,185,129,0)}}
  .vr-av{position:relative;width:62px;height:62px;border-radius:50%;overflow:hidden;background:#2a0f1a;display:flex;align-items:center;justify-content:center;font-size:25px;border:2.5px solid rgba(245,215,110,.75);box-shadow:0 5px 16px rgba(0,0,0,.5)}
  .vr-seat.empty .vr-av{border-style:dashed;border-color:rgba(255,255,255,.35);color:#e7c2cf}
  .vr-seat.vrspeak .vr-av{border-color:#10B981;box-shadow:0 0 0 0 rgba(16,185,129,.6);animation:vrpulse 1.1s infinite}
  .vr-av img{width:100%;height:100%;object-fit:cover}
  .vr-nm{font-size:11.5px;font-weight:800;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#ffeaf1}
  .vr-tag{position:absolute;top:-5px;inset-inline-end:-5px;width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#2a0f1a;border:1px solid rgba(255,255,255,.22)}
  .vr-tag.crown{background:linear-gradient(140deg,#ffe08a,#f0b93b);color:#3a1a05}
  .vr-tag.coh{background:linear-gradient(140deg,#06B6D4,#10B981);color:#04222b}
  .vr-tag .vr-ic{width:13px;height:13px}
  .vr-micbadge{position:absolute;bottom:-2px;inset-inline-start:-2px;width:23px;height:23px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:linear-gradient(140deg,#22c55e,#10b981);color:#04241a;border:2px solid #150409;box-shadow:0 0 10px rgba(16,185,129,.75)}
  .vr-micbadge.off{background:linear-gradient(140deg,#ef4444,#b91c1c);color:#fff;box-shadow:0 0 10px rgba(239,68,68,.8)}
  .vr-micbadge .vr-ic{width:13px;height:13px}
  .vr-hand{position:absolute;top:-6px;inset-inline-start:-6px;width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#7C3AED;color:#fff;animation:vrpulse 1.4s infinite}
  .vr-hand .vr-ic{width:14px;height:14px}
  .vr-listeners{margin-top:4px;display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-size:11.5px;color:#e6cfd9}
  .vr-lchip{display:inline-flex;align-items:center;gap:5px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);border-radius:999px;padding:3px 9px}
  /* ===== منطقة التعليقات الشفافة فوق خلفية الغرفة ===== */
  .vr-chat{margin-top:12px;border:1px solid rgba(255,255,255,.13);border-radius:18px;padding:10px 11px;background:linear-gradient(180deg,rgba(24,9,18,.4),rgba(14,5,12,.62));backdrop-filter:blur(6px);box-shadow:0 10px 30px rgba(0,0,0,.3)}
  .vr-log{max-height:190px;overflow:auto;display:flex;flex-direction:column;gap:6px;font-size:12.5px;padding:2px}
  .vr-log>div{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:6px 10px;line-height:1.75;color:#f4e9ee}
  .vr-log .sys{color:#a8c7ff;font-size:11.5px;background:rgba(59,130,246,.14);border-color:rgba(59,130,246,.28)}
  .vr-log .giftline{color:#ffe9a8;background:linear-gradient(100deg,rgba(245,215,110,.18),rgba(239,68,68,.16));border-color:rgba(245,215,110,.4)}
  /* ===== الشريط السفلي العصري النحيف ===== */
  .vr-foot{position:relative;z-index:5;display:flex;align-items:center;gap:6px;padding:8px 10px calc(8px + env(safe-area-inset-bottom));border-top:1px solid rgba(245,215,110,.25);background:linear-gradient(180deg,rgba(20,7,16,.94),rgba(8,3,8,.98));backdrop-filter:blur(14px);max-width:820px;margin:0 auto;width:100%}
  .vr-foot input{flex:1;min-width:70px;padding:11px 15px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.4);color:#f6eef2;font-family:inherit;font-size:13.5px}
  .vr-foot input::placeholder{color:#c3a9b6}
  .vr-foot input:focus{outline:none;border-color:rgba(245,215,110,.6)}
  .vr-fb{flex:0 0 auto;position:relative;width:42px;height:42px;border-radius:14px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#ffe6f0;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
  .vr-fb .vr-ic{width:21px;height:21px}
  .vr-fb.gold{background:linear-gradient(140deg,#ffe08a,#f0b93b);color:#3a1a05;border:0}
  .vr-fb.gift{background:linear-gradient(140deg,#f472b6,#db2777);color:#fff;border:0;box-shadow:0 6px 16px rgba(219,39,119,.4)}
  .vr-fb.on{background:linear-gradient(140deg,#7C3AED,#a855f7);color:#fff;border:0}
  .vr-fb .bdg{position:absolute;top:-5px;inset-inline-end:-5px;min-width:18px;height:18px;border-radius:9px;background:#ef4444;color:#fff;font-size:10.5px;font-weight:900;display:flex;align-items:center;justify-content:center;padding:0 4px;border:2px solid #14060e}
  .vr-fb .bdg.hide{display:none}
  .vr-micbig{flex:0 0 auto;width:42px;height:42px;border-radius:14px;border:1px solid rgba(16,185,129,.6);background:rgba(16,185,129,.18);color:#a7f3d0;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
  .vr-micbig .vr-ic{width:21px;height:21px}
  .vr-micbig.on{background:linear-gradient(140deg,#ef4444,#b91c1c);color:#fff;border:0;box-shadow:0 6px 16px rgba(239,68,68,.4)}
  .vr-pin-in{width:100%;padding:12px;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.35);color:#f1f5fb;font-family:inherit;font-size:18px;letter-spacing:4px;text-align:center;margin-top:8px}
  /* قائمة الدعوة */
  .vr-inv a{display:flex;align-items:center;gap:9px;text-decoration:none;color:#e7eefc;font-weight:800;font-size:13.5px;padding:11px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);margin-top:8px}
  .vr-inv a:hover{border-color:rgba(37,99,235,.7);background:rgba(37,99,235,.14)}
  .vr-inv a .b{width:34px;height:34px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:15px;color:#fff}
  .vr-welcome{text-align:center;padding:6px 4px}
  .vr-welcome .em{width:74px;height:74px;margin:4px auto 10px;border-radius:22px;display:flex;align-items:center;justify-content:center;background:linear-gradient(140deg,#2563EB,#7C3AED,#06B6D4);color:#fff}
  .vr-welcome .em .vr-ic{width:38px;height:38px}
  .vr-welcome h4{margin:0 0 6px;font-size:17px;color:#dbeafe}
  .vr-welcome p{margin:0 0 12px;font-size:13px;color:#b9c6dd;line-height:1.9}
  .vr-welcome .who{color:#6ee7b7;font-weight:900}
  /* 🙈 داخل الغرفة الصوتية: إخفاء أزرار «العودة إلى خدمات ثنية الحد» (لا مساحة أعلى الغرفة ولا خروج خاطئ) */
  body.vr-active .soc-back-services,body.vr-active #navServices{display:none!important}
  /* 🔎 نتائج البحث في يوتيوب داخل الغرفة */
  .oy-res:hover{border-color:rgba(6,182,212,.7);background:rgba(6,182,212,.12)}
  /* ===== ترقية الغرفة: شبكة المقاعد · شريط الأدوات · YouTube · تحدي 50/50 · الهدايا الفاخرة ===== */
  .vr-ov *,.vr-ov{box-sizing:border-box}
  .vr-ov{background:radial-gradient(900px 500px at 80% -10%,#4a1d4f 0%,transparent 60%),radial-gradient(700px 500px at 0% 30%,#2a1a55 0%,transparent 60%),#0c0714}
  .va-svg{flex:0 0 auto;overflow:visible;filter:drop-shadow(0 3px 4px rgba(0,0,0,.45))}
  .vr-hd{max-width:820px;width:100%;margin:0 auto}
  .vr-hd-av{color:#f5d76e}.vr-hd-av .vr-ic{width:22px;height:22px}
  .vr-giftstrip{position:absolute;left:11px;right:11px;top:100%;margin:6px 0 0;pointer-events:none;background:linear-gradient(100deg,rgba(120,70,10,.96),rgba(90,20,90,.94));border-color:rgba(255,215,110,.7);box-shadow:0 10px 26px rgba(0,0,0,.5);padding:5px 12px}
  .vr-giftstrip .em{display:flex}
  .vr-mid{padding:10px}
  .vr-seats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;overflow:visible;padding:4px 0 12px}
  .vr-seat{width:auto;min-width:0;padding:16px 3px 8px;gap:5px;border-radius:18px 18px 12px 12px}
  .vr-num{top:3px;inset-inline-start:4px;padding:0 5px;font-size:9px;line-height:13px}
  .vr-micbig.on{background:linear-gradient(140deg,#22c55e,#059669);box-shadow:0 0 16px rgba(16,185,129,.6)}
  .vr-micbig:not(.on){background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.2);color:#fca5a5}
  .vr-fb.gift{background:linear-gradient(140deg,#4a1d4f,#2a1030);border:1px solid rgba(255,211,77,.6);box-shadow:0 4px 14px rgba(255,180,60,.25)}
  .vr-log>div>div.sys,.vr-log>div>div.giftline{background:none;border:0;padding:0}
  .vr-log>div:has(>.sys){background:rgba(59,130,246,.14);border-color:rgba(59,130,246,.28)}
  .vr-log>div:has(>.giftline){background:linear-gradient(100deg,rgba(245,215,110,.18),rgba(239,68,68,.16));border-color:rgba(245,215,110,.4)}
  .vr-av{width:54px;height:54px;overflow:visible;font-size:22px}
  .vr-av>img{border-radius:50%}
  .vr-join{padding:1px 9px;white-space:nowrap}
  .vr-ytbadge{position:absolute;bottom:-3px;inset-inline-end:-5px;display:flex;filter:drop-shadow(0 1px 3px #000)}
  .vr-lchip img{width:20px;height:20px;border-radius:50%;object-fit:cover}
  .vr-lchip .vr-ic{width:13px;height:13px}
  .vr-lchip.mod{border-color:rgba(6,182,212,.7)}
  .vr-live{display:inline-flex;align-items:center;gap:5px;font-size:10.5px;font-weight:800;color:#cbb8d6;white-space:nowrap}
  .vr-live:before{content:'';width:8px;height:8px;border-radius:50%;background:#f59e0b}
  .vr-live.ok{color:#6ee7b7}.vr-live.ok:before{background:#10b981;box-shadow:0 0 8px #10b981}
  .vr-unblock{display:none;width:100%;margin-bottom:10px;border:1px solid #f5d76e;border-radius:14px;padding:10px;background:rgba(245,215,110,.18);color:#ffe9a8;font-family:inherit;font-weight:800;font-size:13px;cursor:pointer}
  .vr-unblock.on{display:block}
  .vr-tools{position:relative;z-index:5;display:flex;gap:8px;padding:8px 10px 2px;max-width:820px;width:100%;margin:0 auto;background:rgba(20,7,16,.94);border-top:1px solid rgba(245,215,110,.25)}
  .vr-foot{border-top:0}
  .vr-tool{flex:1;min-width:0;display:flex;align-items:center;justify-content:center;gap:7px;height:42px;padding:0 8px;border-radius:14px;border:1px solid rgba(255,255,255,.28);color:#fff;font-family:inherit;font-weight:900;font-size:13.5px;cursor:pointer;white-space:nowrap;transition:transform .12s}
  .vr-tool:active{transform:scale(.96)}
  .vr-tool.yt{flex:.85;background:linear-gradient(135deg,#ff2a2a,#c40000);box-shadow:0 5px 16px rgba(255,0,0,.35),inset 0 1px 0 rgba(255,255,255,.35);direction:ltr;font-size:14.5px;letter-spacing:.2px}
  .vr-tool.pk{flex:1.25;background:linear-gradient(100deg,#c8102e 0%,#6a1b9a 50%,#1d4ed8 100%);box-shadow:0 5px 16px rgba(120,60,255,.35),inset 0 1px 0 rgba(255,255,255,.3)}
  .vr-tool.pk small{font-size:10.5px;font-weight:700;opacity:.9}
  .vr-tool.on{border-color:#ffe08a;box-shadow:0 0 0 2px rgba(255,224,138,.45),0 5px 16px rgba(0,0,0,.4)}
  #vrRxCtl{flex:0 0 auto;width:auto;min-width:0;height:42px;padding:6px 10px;font-size:12px;white-space:nowrap;background:#161822;border:1px solid #D4AF37;color:#FFFFFF;box-shadow:none}
  #vrRxCtl .vr-ic{width:15px;height:15px;color:#FFFFFF}
  #vrRxCtl span{color:#FFFFFF}
  @media(max-width:420px){.vr-tool.pk small{display:none}}
  @media(max-width:360px){.vr-tool{font-size:12px;gap:4px}.vr-tool.pk small{font-size:9px}.vr-av{width:46px;height:46px}.vr-fb,.vr-micbig{width:38px}}
  .vr-stage .yta .vr-yt-veil{pointer-events:auto}
  .vr-ytbar{display:none;flex-wrap:wrap;gap:6px;padding:8px;align-items:center;justify-content:center}
  .vr-stage.ctl .vr-ytbar{display:flex}
  .vr-ytbar .vr-btn{padding:7px 9px}
  .vr-ytrow{display:flex;gap:8px;width:100%;justify-content:center;direction:ltr}
  .vr-ytbar .vr-btn.main{background:#e50914;border-color:#ff5a5a;color:#fff}
  .vr-ytseek{display:flex;align-items:center;gap:8px;width:100%;direction:ltr;font-size:11px;color:#e5d5ee;font-variant-numeric:tabular-nums}
  .vr-ytseek input{flex:1;min-width:0;accent-color:#ff2a2a}
  .vr-ytnote{display:flex;align-items:center;gap:6px;padding:7px 11px;font-size:11.5px;color:#cdbfd8}
  .vr-ytnote span{flex:1}
  .vr-ytsound{position:absolute;z-index:7;bottom:10px;left:50%;transform:translateX(-50%);display:none;background:rgba(229,9,20,.92);color:#fff;border:1px solid rgba(255,255,255,.5)}
  .vr-ytsound.on{display:inline-flex}
  .vr-ytduck{position:absolute;z-index:7;top:8px;right:8px;display:none;font-size:10.5px;font-weight:800;background:rgba(0,0,0,.6);color:#a7f3d0;border-radius:99px;padding:2px 9px;pointer-events:none}
  .vr-stage.duck .vr-ytduck{display:block}
  .vr-yterr{position:absolute;inset:0;z-index:6;display:none;align-items:center;justify-content:center;text-align:center;padding:20px;background:#0b0710;color:#fecaca;font-size:13px;font-weight:700}
  .vr-yterr.on{display:flex}
  .oy-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:9px}
  .oy-res em{display:block;font-style:normal;font-weight:600;font-size:10.5px;color:#9aa8c0}
  .oy-res em i{font-style:normal;background:#e50914;color:#fff;border-radius:4px;padding:0 5px}
  .vr-grant{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;margin:4px 0 8px;padding:12px;border-radius:14px;border:1px solid rgba(255,255,255,.3);background:linear-gradient(135deg,#ff2a2a,#b00000);color:#fff;font-family:inherit;font-weight:900;font-size:13.5px;cursor:pointer}
  .vr-grant.rev{background:rgba(255,255,255,.08);border-color:rgba(255,90,90,.7);color:#fecaca}
  /* تحدي 50/50 */
  .vr-pk{display:none;margin-top:7px;padding:7px 10px 9px;border-radius:16px;background:linear-gradient(270deg,rgba(29,78,216,.4),rgba(20,10,30,.9) 50%,rgba(200,16,46,.4));border:1px solid rgba(255,255,255,.2)}
  .vr-pk.on{display:block}
  .vr-pk-top{display:flex;align-items:center;justify-content:space-between;font-size:11.5px;font-weight:900;margin-bottom:5px}
  .vr-pk-top .b{color:#9cc8ff}.vr-pk-top .r{color:#ffadb5}
  .vr-pk-time{display:inline-flex;align-items:center;gap:5px;background:#120a1c;border:1px solid #f5d76e;color:#ffe08a;border-radius:99px;padding:1px 12px;font-size:14px;font-variant-numeric:tabular-nums}
  .vr-pk-time.hot{color:#fff;background:#c8102e;border-color:#ffadb5;animation:vrBeat .8s infinite}
  @keyframes vrBeat{50%{transform:scale(1.1)}}
  .vr-pk-bar{position:relative;display:flex;height:22px;border-radius:99px;overflow:hidden;background:#c8102e;box-shadow:inset 0 0 0 1px rgba(255,255,255,.3)}
  .vr-pk-bar i{display:block;height:100%;transition:width .7s cubic-bezier(.2,.9,.3,1.2)}
  .vr-pk-bar .b{background:linear-gradient(180deg,#7cc0ff,#2563eb 55%,#1e3a8a);border-inline-end:3px solid #fff;box-shadow:0 0 12px #fff}
  .vr-pk-bar .r{flex:1;background:linear-gradient(180deg,#ff9aa3,#e11d48 55%,#881337)}
  .vr-pk-bar b{position:absolute;top:0;line-height:22px;font-size:12px;text-shadow:0 1px 3px #000;font-variant-numeric:tabular-nums}
  .vr-pk-bar b.b{right:10px}.vr-pk-bar b.r{left:10px}
  .vr-seats.split{grid-template-columns:1fr 1fr;gap:8px}
  .vr-team{min-width:0;border-radius:18px;padding:7px 6px 8px;display:flex;flex-direction:column;gap:7px}
  .vr-team.blue{background:linear-gradient(180deg,rgba(37,99,235,.35),rgba(15,30,90,.5));border:1px solid rgba(96,165,250,.7)}
  .vr-team.red{background:linear-gradient(180deg,rgba(225,29,72,.35),rgba(90,10,30,.5));border:1px solid rgba(251,113,133,.7)}
  .vr-team h5{margin:0;text-align:center;font-size:12px;font-weight:900;display:flex;align-items:center;justify-content:center;gap:4px}
  .vr-team-g{display:grid;grid-template-columns:1fr 1fr;gap:6px}
  .vr-team .vr-seat{padding:12px 2px 6px}
  .vr-team.blue .vr-seat{background:linear-gradient(180deg,rgba(40,90,200,.75),rgba(14,28,80,.9));border-color:rgba(147,197,253,.6)}
  .vr-team .vr-av{width:46px;height:46px}
  .vr-cheer{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;border:1px solid rgba(255,255,255,.4);border-radius:12px;padding:7px 4px;color:#fff;font-family:inherit;font-weight:900;font-size:12.5px;cursor:pointer}
  .blue .vr-cheer{background:linear-gradient(135deg,#3b82f6,#1d4ed8)}.red .vr-cheer{background:linear-gradient(135deg,#f43f5e,#be123c)}
  .vr-cheer span{background:rgba(0,0,0,.35);border-radius:99px;padding:0 8px;min-width:24px;font-variant-numeric:tabular-nums}
  .vr-cheer.on{border-color:#ffe08a;box-shadow:0 0 0 2px rgba(255,224,138,.6)}
  .vr-cheer.pop span{animation:vrGsPop .5s}
  .vr-cheer:disabled{opacity:.6;cursor:default}
  .vr-tsup{display:flex;align-items:center;justify-content:center;gap:5px;border:1px solid rgba(255,224,138,.5);background:rgba(0,0,0,.3);color:#ffe08a;border-radius:10px;padding:4px;font-family:inherit;font-weight:800;font-size:11.5px;cursor:pointer}
  .vr-team.win{box-shadow:0 0 24px rgba(255,215,110,.7);border-color:#ffe08a}
  .vr-pkpick{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin:12px 0}
  .vr-pkpick button{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#fff;border-radius:12px;padding:9px 0;font-family:inherit;font-weight:800;cursor:pointer}
  .vr-pkpick button.on{background:linear-gradient(120deg,#ffe08a,#f0b93b);color:#3a1a05}
  .vr-pkhero{text-align:center;font-size:12.5px;line-height:1.9;color:#d8cde6}
  .vr-pkhero .vs{display:flex;align-items:center;justify-content:center;gap:10px;font-weight:900;font-size:14px;margin-bottom:6px}
  /* صندوق الهدايا */
  .vr-gb-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:9px}
  .vr-gb-bal{display:inline-flex;align-items:center;gap:6px;background:rgba(111,216,255,.12);border:1px solid rgba(111,216,255,.4);border-radius:99px;padding:4px 12px;color:#d8f6ff;font-weight:900;font-size:13px}
  .vr-gb-bal button{border:0;background:linear-gradient(120deg,#ffe08a,#f0b93b);color:#3a1a05;border-radius:99px;font-family:inherit;font-weight:900;font-size:11px;padding:2px 9px;cursor:pointer}
  .vr-sign{font-family:'Brush Script MT','Segoe Script',cursive;font-style:italic;font-size:14px;color:#e9c46a;direction:ltr;opacity:.9;letter-spacing:.5px}
  .vr-gb{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px;max-height:42vh;overflow:auto;padding:3px}
  .vr-gi{position:relative;display:flex;flex-direction:column;align-items:center;gap:3px;padding:9px 4px 7px;border-radius:16px;border:1px solid rgba(255,255,255,.12);background:radial-gradient(circle at 50% 30%,color-mix(in srgb,var(--c) 30%,transparent),rgba(255,255,255,.03) 70%);color:#fff;font-family:inherit;cursor:pointer;transition:transform .15s}
  .vr-gi.on{border-color:#ffd34d;box-shadow:0 0 0 1px #ffd34d,0 0 18px rgba(255,211,77,.4);transform:translateY(-2px)}
  .vr-gi.on .va-svg{animation:vrFloat 1.6s ease-in-out infinite}
  .vr-gi span{font-size:11px;font-weight:800;line-height:1.35;min-height:15px}
  .vr-gi small{display:inline-flex;align-items:center;gap:3px;color:#9fe3ff;font-weight:800;font-size:11px}
  .vr-gi u{position:absolute;top:4px;left:5px;text-decoration:none;font-size:8.5px;font-weight:900;background:linear-gradient(120deg,#ffe08a,#f0b93b);color:#3a1a05;border-radius:6px;padding:0 5px}
  @keyframes vrFloat{50%{transform:translateY(-5px)}}
  .vr-gb-send{width:100%;margin-top:10px;border:0;border-radius:14px;padding:12px;font-family:inherit;font-weight:900;font-size:14.5px;color:#3a1a05;background:linear-gradient(120deg,#fff0b0,#f5b921,#e09a12);cursor:pointer;box-shadow:0 6px 18px rgba(245,185,33,.35)}
  .vr-gb-send:disabled{opacity:.45;cursor:default}
  .vr-gr-chip.blue{border-color:#60a5fa;color:#bfdbfe}.vr-gr-chip.red{border-color:#fb7185;color:#fecdd3}
  .vr-gr-chip.blue.on{background:#1d4ed8;color:#fff}.vr-gr-chip.red.on{background:#be123c;color:#fff}
  .vr-log .giftline .va-svg{vertical-align:middle}
  /* احتفال الهدية */
  .vr-fx{position:fixed;inset:0;z-index:99999;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;direction:rtl;font-family:Cairo,system-ui,sans-serif;animation:vrFxLife var(--d) ease forwards}
  .vr-fx.lux{background:radial-gradient(circle at 50% 45%,rgba(20,8,30,.72),rgba(5,2,10,.9))}
  @keyframes vrFxLife{0%{opacity:0}8%{opacity:1}88%{opacity:1}100%{opacity:0}}
  .vr-fx-st{position:relative;width:min(62vw,280px);aspect-ratio:1;display:flex;align-items:center;justify-content:center}
  .vr-fx:not(.lux) .vr-fx-st{width:min(40vw,170px)}
  .vr-fx-rays{position:absolute;inset:-45%;border-radius:50%;background:repeating-conic-gradient(var(--c) 0 7deg,transparent 7deg 20deg);opacity:.35;-webkit-mask:radial-gradient(circle,#000 10%,transparent 68%);mask:radial-gradient(circle,#000 10%,transparent 68%);animation:vrSpin 8s linear infinite}
  .vr-fx-glow{position:absolute;inset:5%;border-radius:50%;background:radial-gradient(circle,var(--c),transparent 68%);opacity:.55;animation:vrBeat 1.4s infinite}
  .vr-fx-ring{position:absolute;inset:10%;border-radius:50%;border:3px solid var(--c);animation:vrRing 1.6s ease-out infinite}
  .vr-fx-ring.two{animation-delay:.8s}
  @keyframes vrSpin{to{transform:rotate(360deg)}}
  @keyframes vrRing{from{transform:scale(.5);opacity:.9}to{transform:scale(1.7);opacity:0}}
  .vr-fx-art{position:relative;width:100%;height:100%;animation:var(--a) 1.3s cubic-bezier(.2,.9,.3,1.15) both}
  .vr-fx-art svg{width:100%;height:100%;animation:vrFloat 2s 1.3s ease-in-out infinite;filter:drop-shadow(0 12px 24px rgba(0,0,0,.6))}
  @keyframes vfx-pop{0%{transform:scale(0)}100%{transform:scale(1)}}
  @keyframes vfx-rise{0%{transform:translateY(60vh) scale(.3);opacity:0}100%{transform:none;opacity:1}}
  @keyframes vfx-drop{0%{transform:translateY(-70vh) scale(1.6)}70%{transform:translateY(10px) scale(1)}100%{transform:none}}
  @keyframes vfx-spin{0%{transform:perspective(600px) rotateY(720deg) scale(.1)}100%{transform:none}}
  @keyframes vfx-drive{0%{transform:translateX(-110vw) skewX(-12deg)}70%{transform:translateX(24px) skewX(6deg)}100%{transform:none}}
  @keyframes vfx-fly{0%{transform:translate(-90vw,50vh) scale(.2) rotate(-20deg)}100%{transform:none}}
  @keyframes vfx-sail{0%{transform:translateX(110vw) rotate(8deg)}60%{transform:translateX(-10px) rotate(-5deg)}100%{transform:none}}
  .vr-fx-p{position:absolute;left:50%;top:50%;width:9px;height:9px;border-radius:2px;background:var(--pc);animation:vrBurst 1.8s var(--dl) ease-out infinite both}
  @keyframes vrBurst{0%{transform:translate(0,0) rotate(0);opacity:1}100%{transform:translate(var(--x),var(--y)) rotate(540deg);opacity:0}}
  .vr-fx-cap{position:relative;margin-top:14px;max-width:90vw;text-align:center;padding:10px 22px;border-radius:20px;background:linear-gradient(120deg,rgba(60,30,5,.95),rgba(50,12,60,.95));border:1.5px solid #ffd34d;box-shadow:0 10px 30px rgba(0,0,0,.6),0 0 24px rgba(255,211,77,.35);color:#fff;animation:vrGsIn .5s .3s both}
  .vr-fx-cap .who{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px;font-size:18px;font-weight:900}
  .vr-fx-cap .who b{color:#ffe08a;overflow-wrap:anywhere}
  .vr-fx-cap .who i{font-style:normal;font-size:13px;color:#e9dcf5}
  .vr-fx-cap .what{font-size:14px;font-weight:800;color:#fff;margin-top:2px}
  .vr-fx-cap .ex{font-size:11.5px;color:#a7f3d0}
  .vr-fx-cap .vr-sign{font-size:12px}
  @media(min-width:700px){.vr-stage{max-width:560px}}
  @media(prefers-reduced-motion:reduce){.vr-fx-rays,.vr-fx-p,.vr-fx-ring{display:none}}
  /* التوقيع الملكي */
  .vr-royal{display:inline-block;direction:ltr;font-family:'Dancing Script','Brush Script MT','Segoe Script',cursive;font-weight:700;font-size:28px;line-height:1.3;padding:0 10px;letter-spacing:.6px;background:linear-gradient(100deg,#f0b429 0%,#ffe9a0 30%,#fffbe6 45%,#ffc93c 60%,#f0b429 100%);background-size:220% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent;filter:drop-shadow(0 0 5px rgba(255,200,60,.75)) drop-shadow(0 1px 1px rgba(80,40,0,.9));animation:vrShine 2.4s linear infinite}
  @keyframes vrShine{from{background-position:120% 0}to{background-position:-100% 0}}
  .vr-sigrow{display:flex;align-items:center;justify-content:center;gap:4px;margin-top:2px}
  .vr-sigrow:before,.vr-sigrow:after{content:'';flex:1;min-width:14px;height:1px;background:linear-gradient(90deg,transparent,#f5c542,transparent)}
  .vr-gb-head .vr-royal{font-size:21px;padding:0 4px}
  .vr-giftstrip .vr-royal{font-size:16px;padding:0 3px;flex:0 0 auto}
  /* شريط المؤثرات والقلوب */
  .vr-rbar{position:relative;z-index:5;display:flex;align-items:center;gap:6px;padding:6px 10px 0;max-width:820px;width:100%;margin:0 auto;background:rgba(20,7,16,.94);border-top:1px solid rgba(245,215,110,.25)}
  .vr-tools{border-top:0}
  .vr-rlist{flex:1;min-width:0;display:flex;gap:4px}
  .vr-rbtn{flex:1 1 0;min-width:0;display:inline-flex;flex-direction:column;align-items:center;justify-content:center;gap:0;height:42px;padding:0 2px;line-height:14px;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.07);color:#f3e8fa;font-family:inherit;font-weight:800;font-size:10.5px;white-space:nowrap;cursor:pointer}
  @media(min-width:600px){.vr-rbtn{flex-direction:row;gap:5px;height:34px;font-size:12px}}
  .vr-rbtn:active,.vr-hbtn:active{transform:scale(.9)}
  .vr-rlist.cool .vr-rbtn{opacity:.5}
  .vr-hgrp{display:none;align-items:center;gap:4px;flex:0 0 auto}
  .vr-ov.pkon .vr-hgrp{display:flex}
  .vr-hbtn{position:relative;width:44px;height:40px;border-radius:12px;border:1px solid rgba(255,255,255,.4);display:flex;align-items:center;justify-content:center;padding:0;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
  .vr-hbtn.blue{background:linear-gradient(135deg,#1e40af,#0f1f5c)}.vr-hbtn.red{background:linear-gradient(135deg,#9f1239,#4c0519)}
  .vr-hsw{width:24px;height:30px;border-radius:9px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;display:flex;align-items:center;justify-content:center;padding:0;cursor:pointer}
  .vr-hsw .vr-ic{width:15px;height:15px}
  .vr-hfly{position:fixed;left:0;top:0;z-index:8;pointer-events:none;will-change:transform,opacity}
  .vr-hype{display:flex;align-items:center;gap:7px;margin-top:5px;font-size:10.5px;font-weight:800;color:#ffd9a8}
  .vr-hype i{flex:1;height:5px;border-radius:9px;background:rgba(255,255,255,.12);overflow:hidden}
  .vr-hype i b{display:block;height:100%;width:0;background:linear-gradient(270deg,#ffd34d,#ff5a2e);transition:width .4s}
  .vr-hype span{display:inline-flex;align-items:center;gap:3px;font-variant-numeric:tabular-nums}
  /* اللحظات الحاسمة */
  .vr-mood{display:none;position:absolute;inset:0;pointer-events:none;border-radius:50%}
  .vr-team.laugh .vr-seat:not(.empty) .vr-mood,.vr-team.cry .vr-seat:not(.empty) .vr-mood{display:block}
  .vr-mood>svg{position:absolute;top:-13px;right:50%;margin-right:-14px;width:28px;height:28px;z-index:3}
  .vr-mood i{position:absolute;display:none}
  .vr-team.laugh .vr-seat:not(.empty) .vr-av{animation:vrLaugh .42s ease-in-out infinite;border-color:#ffe08a;box-shadow:0 0 16px #ffc93c}
  .vr-team.laugh .vr-seat:nth-child(even) .vr-av{animation-delay:-.2s}
  .vr-team.laugh .vr-mood>svg{animation:vrHa .42s ease-in-out infinite}
  .vr-team.laugh .vr-mood i{display:block;left:50%;top:50%;width:6px;height:6px;border-radius:1px;background:var(--pc);animation:vrConf 1.3s var(--dl) ease-out infinite}
  @keyframes vrLaugh{0%,100%{transform:translateY(0) rotate(-7deg) scale(1)}50%{transform:translateY(-5px) rotate(7deg) scale(1.08)}}
  @keyframes vrHa{50%{transform:scale(1.3)}}
  @keyframes vrConf{0%{transform:translate(0,0);opacity:1}100%{transform:translate(var(--x),var(--y)) rotate(400deg);opacity:0}}
  .vr-team.cry .vr-seat:not(.empty) .vr-av{animation:vrSob .9s ease-in-out infinite;border-color:#8fb8e8}
  .vr-team.cry .vr-mood{background:rgba(40,110,220,.28)}
  .vr-team.cry .vr-mood i{display:block;z-index:2;top:40%;left:var(--l);width:9px;height:12px;border-radius:50% 50% 50% 50%/60% 60% 40% 40%;background:linear-gradient(#e6f7ff,#3aa8ff);box-shadow:0 0 5px #5cc0ff;animation:vrTear 1.1s var(--dl) ease-in infinite}
  .vr-team.cry .vr-mood:before,.vr-team.cry .vr-mood:after{content:'';position:absolute;top:42%;width:6px;height:28px;border-radius:3px;background:linear-gradient(#bfe9ff,rgba(58,168,255,.2));opacity:.8}
  .vr-team.cry .vr-mood:before{left:24%}.vr-team.cry .vr-mood:after{left:64%}
  @keyframes vrSob{0%,100%{transform:translateY(2px) rotate(0)}15%{transform:translateY(4px) rotate(-3deg)}30%{transform:translateY(2px) rotate(3deg)}45%{transform:translateY(4px) rotate(-2deg)}}
  @keyframes vrTear{0%{transform:translateY(0) scale(.6);opacity:0}15%{opacity:1}100%{transform:translateY(34px) scale(1.1);opacity:0}}
  /* المؤثرات الجانبية: محصورة داخل مسارها ولا تتجاوزه */
  .vr-side{position:absolute;left:0;z-index:4;width:64px;overflow:hidden;pointer-events:none;contain:strict}
  .vr-ov.lane .vr-side{width:46px}
  .vr-ov.lane .vr-mid{padding-left:50px}
  .vr-ov.lane .vr-seats{gap:5px}.vr-ov.lane .vr-av{width:46px;height:46px}
  .vr-rx{position:absolute;left:0;right:0;bottom:4px;display:flex;flex-direction:column;align-items:center;animation:vrRxUp 2.8s ease-out forwards}
  .vr-rx .va-svg{width:min(44px,86%);height:auto}
  .vr-rx b{max-width:100%;font-size:9.5px;line-height:14px;padding:0 4px;border-radius:7px;background:rgba(10,5,16,.75);color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .vr-rx.r_laugh svg{animation:vrHa .3s infinite}.vr-rx.r_cry svg{animation:vrSob .6s infinite}.vr-rx.r_clap svg{animation:vrClap .22s infinite}.vr-rx.r_cheer svg,.vr-rx.r_whistle svg{animation:vrShake .35s infinite}
  @keyframes vrRxUp{0%{transform:translate(-60px,0) scale(.4);opacity:0}12%{transform:translate(0,-6px) scale(1);opacity:1}80%{opacity:1}100%{transform:translate(0,calc(-1 * var(--up))) scale(.85);opacity:0}}
  @keyframes vrClap{50%{transform:scaleX(.8) scaleY(1.08)}}
  @keyframes vrShake{25%{transform:rotate(-12deg)}75%{transform:rotate(12deg)}}
  /* التعليقات المضغوطة */
  .vr-cline{display:none;position:relative;z-index:5;align-items:center;gap:8px;width:calc(100% - 20px);max-width:800px;margin:4px auto 6px;height:32px;padding:0 12px;border-radius:99px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.07);backdrop-filter:blur(8px);color:#f4e9ee;font-family:inherit;font-size:12.5px;text-align:right;cursor:pointer;flex:0 0 auto}
  .vr-cline .vr-ic{width:16px;height:16px;color:#f5d76e}
  .vr-cline>span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .vr-cline>span *{display:inline!important;background:none!important;border:0!important;padding:0!important;font-size:inherit!important}
  .vr-cline>span svg{display:none!important}
  .vr-cline em{font-style:normal;font-size:10.5px;font-weight:900;background:#e11d48;color:#fff;border-radius:99px;padding:0 7px}
  .vr-cline em:empty{display:none}
  .vr-chead{display:none}
  .vr-ov.compact .vr-cline{display:flex}
  .vr-ov.compact .vr-mid{padding-top:6px;padding-bottom:4px}
  .vr-ov.compact .vr-stage{margin-bottom:8px}
  .vr-ov.pkon .vr-mid{display:flex;flex-direction:column}
  .vr-ov.pkon .vr-mid>*{flex-shrink:0}
  .vr-ov.pkon .vr-stage{order:1;width:100%;margin-top:6px}
  .vr-ov.pkon .vr-cap,.vr-ov.pkon .vr-listeners{order:2}
  .vr-ov.pkon .vr-stage~.vr-seats{padding-bottom:4px}
  .vr-ov.compact .vr-cap{margin:0 2px 4px}
  .vr-ov.compact .vr-chat{display:none}
  .vr-ov.compact.copen .vr-chat{display:flex;flex-direction:column;position:fixed;z-index:9;left:50%;transform:translateX(-50%);bottom:var(--cb,170px);width:min(100% - 12px,800px);height:min(48vh,420px);margin:0;background:rgba(18,8,24,.96);border-color:rgba(245,215,110,.45);animation:vrCUp .2s ease}
  .vr-ov.compact.copen .vr-chead{display:flex;align-items:center;justify-content:space-between;font-weight:900;font-size:13.5px;color:#f5d76e;padding-bottom:8px}
  .vr-chead button{width:32px;height:32px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
  .vr-ov.compact.copen .vr-log{flex:1;max-height:none;min-height:0;overscroll-behavior:contain}
  .vr-ov.copen .vr-side{visibility:hidden}
  @keyframes vrCUp{from{opacity:0;margin-bottom:-20px}}
  @media(prefers-reduced-motion:reduce){.vr-team .vr-av,.vr-royal{animation:none!important}}
  `;
  function vrInjectCSS() { if ($('soc-voice-css')) return; const s = document.createElement('style'); s.id = 'soc-voice-css'; s.textContent = VR_CSS; document.head.appendChild(s); }
  SOC.downloadApk = function () { try { location.href = VR_APK; } catch (e) { } };

  function vrBase() { try { return (location.origin || '').replace(/\/+$/, ''); } catch (e) { return ''; } }
  function vrRoomLink(id, inv, pin) { return vrBase() + '/social.html?invite_room=' + encodeURIComponent(id) + (pin ? '&pin=' + encodeURIComponent(pin) : '') + (inv ? '&inv=' + encodeURIComponent(inv) : ''); }
  function vrGameLink(gid, inv) { return vrBase() + '/games.html?invite_game=' + encodeURIComponent(gid) + (inv ? '&inv=' + encodeURIComponent(inv) : ''); }
  const vrCover = fid => { const s = String(fid || ''); if (!s) return ''; return /^data:/i.test(s) ? s : ('/api/contact/media?fid=' + encodeURIComponent(s)); };
  function vrCardHTML(r) {
    const cov = vrCover(r.cover_fid);
    return `<button type="button" class="vr-card" data-vr="${esc(String(num0(r.id)))}">` +
      (cov ? `<span class="cov" style="background-image:url('${esc(cov)}')"></span>` : '') +
      `<span class="live">${VRI.mic}</span>` +
      (num0(r.is_private) ? `<span class="pin">${VRI.lock}</span>` : '') +
      `<span class="ov"><b>${esc(r.name || 'غرفة صوتية')}</b><small>${esc(r.topic || r.owner_name || 'غرفة مباشرة')}</small><i class="n">${VRI.users} ${num0(r.online)}</i><i class="n vw" title="المشاهدون الحيّون الآن">${VRI.eye}${num0(r.viewers != null ? r.viewers : r.online)}</i></span></button>`;
  }
  function vrSavedHTML(r) {
    if (!r || !r.id) return '';
    return `<div class="vr-saved"><b>غرفتي الصوتية المحفوظة</b>${vrCardHTML(r)}<button type="button" class="vr-del" data-vrdel="${esc(String(num0(r.id)))}">حذف الغرفة نهائياً</button></div>`;
  }
  async function vrDeleteForever(roomId) {
    const me = SOC.phone(); if (!me || !roomId) return;
    if (!confirm('حذف الغرفة نهائياً؟ لن تظهر بعد ذلك في القائمة.')) return;
    await api('voice/room/delete', { json: { room_id: roomId, phone: me } });
    toast('✅ حُذفت غرفتك نهائياً');
    SOC.refreshVoiceStrip();
  }

  // 🔗 منظر شريط الغرف أعلى حائط التواصل الاجتماعي
  SOC.mountVoiceStrip = function (el) {
    if (!el) return;
    vrInjectCSS();
    el.classList.add('vr-stripwrap');
    el.innerHTML = `<div class="vr-strip-head"><span class="vr-i">${VRI.mic} الغرف الصوتية المباشرة</span><button type="button" class="pk-stripbtn" id="vrPk">${VRI.swords} برمجة تحدي (PK Battle)</button><button type="button" class="vr-more" id="vrMore">الكل ›</button></div><div class="vr-strip" id="vrStripList"><div class="vr-sk">⏳…</div></div>`;
    el.querySelector('#vrMore').onclick = () => SOC.openVoiceHall();
    el.querySelector('#vrPk').onclick = () => SOC.pkScheduleFlow();
    SOC.refreshVoiceStrip();
    if (!el._vrT) el._vrT = setInterval(() => { if (!document.body.contains(el)) { clearInterval(el._vrT); return; } SOC.refreshVoiceStrip(); }, 45000);
  };
  SOC.refreshVoiceStrip = async function () {
    const box = $('vrStripList'); if (!box) return;
    let d = { rooms: [] };
    try { d = await api('voice/rooms?phone=' + encodeURIComponent(SOC.phone() || '')); } catch (e) { }
    if (d && d.enabled === false) { box.innerHTML = '<div class="vr-sk">🎙️ تُفتح الغرف الصوتية بعد تطبيق تحديث قاعدة البيانات.</div>'; return; }
    const rooms = d.rooms || [];
    const mine = d.my_room || rooms.find(r => SOC.phone() && String(r.owner_phone || r.host_id || '') === String(SOC.phone()));
    const create = `<button type="button" class="vr-crt" id="vrCreateCard"><span class="ic">${VRI.plus}</span><b>إنشاء غرفة صوتية</b><small>افتح غرفتك وادعُ أصدقاءك</small></button>`;
    box.innerHTML = vrSavedHTML(mine) + create + (rooms.length ? rooms.map(vrCardHTML).join('') : '<div class="vr-sk">لا غرف مفتوحة الآن — كن أول من يفتح غرفة 🎙️</div>');
    box.querySelector('#vrCreateCard').onclick = () => SOC.voiceCreateFlow();
    box.querySelectorAll('[data-vr]').forEach(b => b.onclick = () => { SOC.unlockMedia(); SOC.voiceEnter(Number(b.dataset.vr)); });
    box.querySelectorAll('[data-vrdel]').forEach(b => b.onclick = async (ev) => { ev.preventDefault(); ev.stopPropagation(); try { await vrDeleteForever(Number(b.dataset.vrdel)); } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الحذف')); } });
  };

  // 🏛️ صالة الغرف: قائمة كاملة + إنشاء
  SOC.openVoiceHall = async function () {
    vrInjectCSS();
    const s = sheet(`<span class="vr-i" style="color:#06B6D4">${VRI.mic} الغرف الصوتية المباشرة</span>`,
      `<div class="vr-hall"><button type="button" class="vr-new" id="vhNew">${VRI.plus} إنشاء غرفة صوتية جديدة</button>
       <button type="button" class="pk-stripbtn" id="vhPk" style="width:100%;justify-content:center;margin:0 0 10px">${VRI.swords} برمجة تحدي ضد غرفة / منافس (PK Battle)</button>
       <div id="vhList" class="vr-hall-list"><div class="soc-empty">⏳ جارٍ التحميل…</div></div></div>`);
    const list = s.body.querySelector('#vhList');
    s.body.querySelector('#vhNew').onclick = () => { s.close(); SOC.voiceCreateFlow(); };
    const vhPk = s.body.querySelector('#vhPk'); if (vhPk) vhPk.onclick = () => { s.close(); SOC.pkScheduleFlow(); };
    async function load() {
      let d = { rooms: [] };
      try { d = await api('voice/rooms?phone=' + encodeURIComponent(SOC.phone() || '')); } catch (e) { list.innerHTML = `<div class="soc-empty">⚠️ ${esc(e.message)}</div>`; return; }
      if (d && d.enabled === false) { list.innerHTML = '<div class="soc-empty">🎙️ تُفتح الغرف الصوتية بعد تطبيق تحديث قاعدة البيانات.</div>'; return; }
      const rooms = d.rooms || [];
      const mine = d.my_room || rooms.find(r => SOC.phone() && String(r.owner_phone || r.host_id || '') === String(SOC.phone()));
      if (!rooms.length && !mine) { list.innerHTML = '<div class="soc-empty">لا غرف مفتوحة الآن — افتح غرفتك الأولى وادعُ أصدقاءك 🎙️.</div>'; return; }
      list.innerHTML = vrSavedHTML(mine) + rooms.map(vrCardHTML).join('');
      list.querySelectorAll('[data-vr]').forEach(b => b.onclick = () => { s.close(); SOC.unlockMedia(); SOC.voiceEnter(Number(b.dataset.vr)); });
      list.querySelectorAll('[data-vrdel]').forEach(b => b.onclick = async (ev) => { ev.preventDefault(); ev.stopPropagation(); try { await vrDeleteForever(Number(b.dataset.vrdel)); s.close(); SOC.openVoiceHall(); } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الحذف')); } });
    }
    load();
  };
  SOC.openVoiceTab = SOC.openVoiceHall;   // 🔁 مرادف للتبويب في شريط التنقّل

  // 💌 بطاقات الدعوة الذكية: فتح صفحة الدعوات مباشرةً (أعراس · نجاح BAC/BEM · حجة · عيد ميلاد …)
  SOC.openInvites = function () { location.href = '/invite.html'; };

  // ➕ إنشاء غرفة صوتية: غلاف + اسم + موضوع مثبّت + عامة/خاصة بكود PIN
  SOC.voiceCreateFlow = async function () {
    vrInjectCSS();
    if (!SOC.phone()) { await SOC.ensurePhone({ title: '🎙️ إنشاء غرفة صوتية', note: 'أدخل رقمك لإنشاء غرفتك الصوتية وادعُ أصدقاءك للتحدّث.' }); }
    const me = SOC.phone(); if (!me) return;
    if (!(await SOC.showCharter())) return;
    const s = sheet(`<span class="vr-i" style="color:#7C3AED">${VRI.mic} إنشاء غرفة صوتية</span>`, `
      <label class="soc-mini" style="display:inline-block">🖼️ صورة غلاف للغرفة (اختياري)<input id="vcCover" type="file" accept="image/*" style="display:none"></label>
      <span id="vcCoverName" style="font-size:11.5px;color:#9aa8a0"></span>
      <input class="soc-field" id="vcName" maxlength="60" placeholder="🏷️ اسم الغرفة (مثال: سهرة ثنية الحد)" style="margin-top:8px">
      <input class="soc-field" id="vcTopic" maxlength="160" placeholder="📌 الموضوع المثبّت في الأعلى (اختياري)" style="margin-top:8px">
      <div class="soc-pick2" id="vcVis" style="display:flex;gap:8px;margin-top:8px">
        <button type="button" class="soc-prime on" data-v="0" style="flex:1">🌍 غرفة عامة</button>
        <button type="button" class="soc-mini" data-v="1" style="flex:1">🔒 غرفة خاصة (PIN)</button>
      </div>
      <input class="soc-field hide" id="vcPin" maxlength="6" inputmode="numeric" placeholder="🔑 كود سري (4 إلى 6 أرقام)" style="margin-top:8px">
      <button class="soc-prime" id="vcGo" style="margin-top:12px">🎙️ فتح الغرفة الآن</button>
      <div style="font-size:11.5px;color:#9aa8a0;margin-top:8px">غرفتك تبقى محفوظة ويمكنك الدخول إليها دائماً. تُحذف فقط إذا ضغطت «حذف الغرفة نهائياً». 🎙️</div>`);
    let cover = null, coverData = null;
    const cf = s.body.querySelector('#vcCover');
    const covName = s.body.querySelector('#vcCoverName');
    cf.onchange = function () {
      const f = this.files && this.files[0]; if (!f) { cover = null; coverData = null; covName.textContent = ''; return; }
      covName.textContent = '⏳ جارٍ ضغط الصورة…';
      // 🗜️ ضغط تلقائي (Canvas · 300×300 · جودة 0.72 · <40KB) لصورة غلاف الغرفة قبل الرفع — يضمن قبولها وحفظها دائماً في قاعدة البيانات
      vrCompressImg(f, 300, 0.72).then(function (blob) {
        cover = new File([blob], 'voice-cover.jpg', { type: 'image/jpeg' });
        try { const fr = new FileReader(); fr.onload = function () { coverData = String(fr.result || ''); }; fr.readAsDataURL(blob); } catch (e) { coverData = null; }
        covName.textContent = '📎 صورة الغلاف جاهزة (' + Math.round(blob.size / 1024) + 'KB)';
      }).catch(function () { cover = null; coverData = null; covName.textContent = '⚠️ تعذّر معالجة الصورة'; });
    };
    let priv = 0;
    const vis = s.body.querySelector('#vcVis'), pin = s.body.querySelector('#vcPin');
    vis.querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
      priv = b.dataset.v === '1' ? 1 : 0;
      vis.querySelectorAll('button').forEach(x => { x.classList.toggle('soc-prime', x === b); x.classList.toggle('soc-mini', x !== b); if (x !== b) x.classList.remove('on'); });
      pin.classList.toggle('hide', !priv);
    });
    s.body.querySelector('#vcGo').onclick = async () => {
      const btn = s.body.querySelector('#vcGo');
      const name = (s.body.querySelector('#vcName').value || '').trim();
      const topic = (s.body.querySelector('#vcTopic').value || '').trim();
      const pv = (pin.value || '').replace(/\D/g, '');
      if (!name) { toast('⚠️ اكتب اسم الغرفة'); return; }
      if (priv && pv.length < 4) { toast('🔑 الكود السري 4 أرقام على الأقل'); return; }
      btn.disabled = true; btn.textContent = '⏳ جارٍ الفتح…';
      try {
        const fd = new FormData();
        fd.append('phone', me); fd.append('name', name); fd.append('topic', topic);
        fd.append('is_private', priv ? '1' : '0'); if (priv) fd.append('pin', pv);
        if (cover) fd.append('cover', cover);
        if (coverData) fd.append('cover_data', coverData);
        const d = await api('voice/room/create', { body: fd });
        s.close();
        SOC.refreshVoiceStrip();
        SOC.unlockMedia(); SOC.voiceEnter(d.room_id, { pin: pv, created: true });
      } catch (e) {
        const ex = e.data || {};
        if (ex.existing && ex.room_id) {
          s.close();
          const box = sheet('🎙️ لديك غرفة مفتوحة', `<div style="font-size:13px;color:#cfe6dc;line-height:1.8;margin-bottom:10px">غرفتك «${esc(ex.room_name || 'غرفة صوتية')}» ما زالت مفتوحة. لا يمكن فتح غرفة ثانية قبل إغلاقها.</div>
            <button class="soc-prime" type="button" id="vrGoOpen">الدخول إلى غرفتك المفتوحة</button>
            <button class="soc-mini no" type="button" id="vrCloseOld" style="width:100%;margin-top:8px">إغلاق غرفتك القديمة أولاً</button>`);
          box.body.querySelector('#vrGoOpen').onclick = () => { box.close(); SOC.voiceEnter(ex.room_id); };
          box.body.querySelector('#vrCloseOld').onclick = async () => {
            try { await api('voice/close', { json: { room_id: ex.room_id, phone: me } }); toast('✅ أُغلقت غرفتك القديمة'); box.close(); SOC.voiceCreateFlow(); }
            catch (err) { toast('⚠️ ' + (err.message || 'تعذّر إغلاق الغرفة')); }
          };
          return;
        }
        toast('⚠️ ' + (e.message || 'تعذّر إنشاء الغرفة')); btn.disabled = false; btn.textContent = '🎙️ فتح الغرفة الآن';
      }
    };
  };

  // 💬 إرسال رسالة/حدث داخل غرفة صوتية
  SOC.voiceMsgSend = function (roomId, kind, o) {
    o = o || {};
    return api('voice/msg', { json: { room_id: roomId, phone: SOC.phone(), name: SOC.name(), kind: kind, payload: o.payload || '', gift_key: o.gift_key || null, to_phone: o.to_phone || null, to_name: o.to_name || null, team: o.team || null } });
  };

  // 🛡️ تبليغ عاجل عن غرفة صوتية (يصل فوراً للإدارة والمراقبين)
  SOC.voiceReport = function (roomId, roomName) {
    const s = sheet('🛡️ تبليغ عن غرفة صوتية', `
      <div style="font-size:12.5px;color:#cfe6dc;line-height:1.9">🎙️ الغرفة: <b style="color:#f5d76e">${esc(roomName || ('#' + roomId))}</b></div>
      <textarea class="soc-field" id="vrpReason" maxlength="300" placeholder="اكتب سبب التبليغ بوضوح (إزعاج · سبّ · محتوى مخالف …)" style="margin-top:8px"></textarea>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${['إزعاج وضجيج', 'سبّ وإهانة', 'محتوى غير لائق', 'غرفة مقلّدة/احتيال'].map(r => `<button type="button" class="soc-mini" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>
      <button class="soc-prime" id="vrpGo" style="margin-top:10px">🛡️ إرسال البلاغ للإدارة الآن</button>
      <div style="font-size:11px;color:#9aa8a0;margin-top:8px">يُرسل إنذار عاجل للمدير العام ومراقبي Theniet Go لإغلاق الغرفة أو حظر المخالف نهائياً ⛔.</div>`);
    const ta = s.body.querySelector('#vrpReason');
    s.body.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { ta.value = b.dataset.r; });
    s.body.querySelector('#vrpGo').onclick = async () => {
      const btn = s.body.querySelector('#vrpGo');
      const reason = (ta.value || '').trim();
      if (!reason) { toast('⛔ اكتب سبب التبليغ'); return; }
      btn.disabled = true; btn.textContent = '⏳…';
      try { await api('voice/report', { json: { room_id: roomId, from_phone: SOC.phone(), reason: reason } }); s.close(); toast('🛡️ أُرسل بلاغك فوراً للإدارة والمراقبين'); }
      catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإرسال')); btn.disabled = false; btn.textContent = '🛡️ إرسال البلاغ للإدارة الآن'; }
    };
  };

  // 🔗 قائمة المشاركة الذكية (داخل التطبيق + خارج التطبيق)
  SOC.voiceInviteMenu = function (kind, id, name) {
    const inv = SOC.name() || '';
    const link = kind === 'game' ? vrGameLink(id, inv) : vrRoomLink(id, inv);
    const title = kind === 'game' ? ('لعبة ' + ((GAMES[id] && GAMES[id].name) || id)) : ('الغرفة الصوتية «' + (name || '') + '»');
    const text = kind === 'game'
      ? ('🎮 تعال والعب معي ' + title + ' على Theniet Go!\n' + link)
      : ('🎙️ انضمّ معي إلى ' + title + ' على Theniet Go!\n' + link);
    const s = sheet('🔗 شارك / ادعُ أصدقاءك', `
      <div class="vr-inv">
        <div style="font-size:12.5px;color:#b9c6dd;line-height:1.8;margin-bottom:4px">ادعُ أصدقاءك للانضمام إلى <b style="color:#dbeafe">${esc(title)}</b>.</div>
        <a href="#" id="viInside" style="border-color:rgba(16,185,129,.6)"><span class="b" style="background:linear-gradient(140deg,#10B981,#06B6D4)">${VRI.users}</span> مشاركة مع أصدقائي داخل المنصة</a>
        <a href="#" id="viWhats"><span class="b" style="background:linear-gradient(140deg,#25D366,#128C7E)">wa</span> واتساب</a>
        <a href="#" id="viFb"><span class="b" style="background:linear-gradient(140deg,#1877F2,#0a4da3)">f</span> فيسبوك</a>
        <a href="#" id="viMsg"><span class="b" style="background:linear-gradient(140deg,#0084FF,#005bd4)">m</span> ماسنجر</a>
        <a href="#" id="viShare"><span class="b" style="background:linear-gradient(140deg,#2563EB,#7C3AED)">${VRI.share}</span> مشاركة عبر التطبيقات (navigator.share)</a>
        <a href="#" id="viCopy"><span class="b" style="background:linear-gradient(140deg,#06B6D4,#2563EB)">🔗</span> نسخ الرابط الذكي</a>
        <div style="font-size:11px;color:#93a3b8;margin-top:10px;word-break:break-all">${esc(link)}</div>
        <div style="font-size:11px;color:#93a3b8;margin-top:6px">📥 من لا يملك التطبيق ستظهر له صفحة ترحيب باسمك بزرّ تحميل ThenietGo.apk، وبمجرد أن يفتح حسابه يدخل تلقائياً.</div>
      </div>`);
    const wa = (u, t) => 'https://wa.me/?text=' + encodeURIComponent(t);
    s.body.querySelector('#viWhats').onclick = e => { e.preventDefault(); window.open(wa('', text), '_blank'); };
    s.body.querySelector('#viFb').onclick = e => { e.preventDefault(); window.open('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(link) + '&quote=' + encodeURIComponent(text), '_blank'); };
    s.body.querySelector('#viMsg').onclick = e => { e.preventDefault(); window.open('fb-messenger://share?link=' + encodeURIComponent(link), '_blank'); window.open('https://www.facebook.com/dialog/send?link=' + encodeURIComponent(link) + '&app_id=87741124305&redirect_uri=' + encodeURIComponent(link), '_blank'); };
    s.body.querySelector('#viShare').onclick = async e => {
      e.preventDefault();
      if (navigator.share) { try { await navigator.share({ title: title, text: text, url: link }); } catch (er) { } }
      else { try { await navigator.clipboard.writeText(text); toast('🔗 نُسخ الرابط — شاركه مع أصدقائك'); } catch (er) { toast('⚠️ تعذّر النسخ'); } }
    };
    s.body.querySelector('#viCopy').onclick = async e => { e.preventDefault(); try { await navigator.clipboard.writeText(link); toast('🔗 نُسخ الرابط الذكي'); } catch (er) { toast('⚠️ تعذّر النسخ'); } };
    s.body.querySelector('#viInside').onclick = e => { e.preventDefault(); s.close(); SOC.voiceInviteFriend(kind, id, name); };
  };

  // 👥 اختيار الأصدقاء وإرسال بطاقة دعوة تفاعلية فورية داخل المحادثة
  SOC.voiceInviteFriend = async function (kind, id, name) {
    const me = SOC.phone();
    if (!me) { await SOC.ensurePhone({ title: '👥 دعوة أصدقاء', note: 'أدخل رقمك لاختيار الأصدقاء وإرسال بطاقة الدعوة.' }); }
    if (!SOC.phone()) return;
    let friends = [];
    try { const d = await api('friends?phone=' + encodeURIComponent(SOC.phone())); friends = d.friends || []; } catch (e) { }
    const payload = kind === 'game'
      ? (GAME_TAG + 'invite|' + id + '|' + vrGameLink(id, SOC.name()))
      : (VR_TAG + id + '|' + (name || '') + '|' + vrRoomLink(id, SOC.name()));
    const s = sheet('👥 اختر أصدقاءك للدعوة', friends.length
      ? `<div style="font-size:12px;color:#b9c6dd;margin-bottom:8px">سيصلهم إشعار وبطاقة دخول مباشرة بضغطة زرّ 🎟️.</div>` +
      friends.map(f => `<label class="sf-card" style="width:100%;cursor:pointer"><input type="checkbox" class="vi-pick" value="${esc(f.phone)}" style="transform:scale(1.2)"><span class="sf-av">${userAvatarHTML(f.avatar_fid, '👤')}</span><span class="sf-nm">${esc(f.name || 'صديق')}</span></label>`).join('') +
      `<button class="soc-prime" id="viSend" style="margin-top:12px">📨 إرسال الدعوة للأصدقاء المختارين</button>`
      : '<div class="soc-empty">لا أصدقاء بعد — أضِف أصدقاء من «👥 زبائن ثنية الحد» ثم أرسل لهم الدعوة، أو استعمل «🔗 مشاركة خارج التطبيق».</div>');
    const btn = s.body.querySelector('#viSend'); if (!btn) return;
    btn.onclick = async () => {
      const picks = Array.from(s.body.querySelectorAll('.vi-pick:checked')).map(x => x.value);
      if (!picks.length) { toast('⚠️ اختر صديقاً واحداً على الأقل'); return; }
      btn.disabled = true; btn.textContent = '⏳…';
      let ok = 0;
      for (const p of picks) {
        try { await api('friends/chat/send', { json: { from_phone: SOC.phone(), to_phone: p, from_name: SOC.name(), text: payload } }); ok++; } catch (e) { }
      }
      s.close(); toast('🎟️ أُرسلت الدعوة إلى ' + ok + ' صديق');
    };
  };

  // 🎟️ بناء بطاقة دعوة الغرفة داخل المحادثة
  function parseVoiceInvite(body) {
    const s = String(body || '');
    if (s.slice(0, VR_TAG.length) !== VR_TAG) return null;
    const p = s.slice(VR_TAG.length).split('|');
    const id = Math.floor(Number(p[0] || 0));
    if (!id) return null;
    const name = String(p[1] || '').slice(0, 60);
    const link = p.slice(2).join('|');
    return { id, name, link };
  }
  SOC.parseVoiceInvite = parseVoiceInvite;

  // 🎟️ بطاقة الدعوة الرسومية
  SOC.voiceInviteCardHTML = function (vi, mine, who, timeHtml) {
    return `<div class="soc-gcard ${mine ? 'me' : 'you'}"><div class="t">🎙️ دعوة لغرفة صوتية${vi.name ? ' «' + esc(vi.name) + '»' : ''}</div><button class="play" type="button" data-vjoin="${vi.id}">▶️ دخول الغرفة الآن</button><div class="s">${who}${timeHtml ? ' · ' + timeHtml : ''}</div></div>`;
  };

  // 📥 استقبال روابط الدعوة الذكية (?invite_room=ID أو ?invite_game=ID)
  SOC.consumeVoiceInvite = function () {
    vrInjectCSS();
    let q; try { q = new URLSearchParams(location.search); } catch (e) { return false; }
    const rid = Math.floor(Number(q.get('invite_room') || 0));
    const gid = q.get('invite_game') || '';
    const pin = q.get('pin') || '';
    const inv = q.get('inv') || '';
    if (!rid && !gid) return false;
    const has = !!SOC.phone();
    if (has) { setTimeout(() => { SOC.unlockMedia(); if (rid) SOC.voiceEnter(rid, { pin: pin }); else SOC.enterPublicRoom(gid); }, 600); }
    else setTimeout(() => SOC.voiceInviteWelcome({ kind: rid ? 'room' : 'game', id: rid || gid, inv: inv, pin: pin }), 700);
    // تنظيف الرابط من شريط العنوان بعد المعالجة
    try { const u = new URL(location.href); u.searchParams.delete('invite_room'); u.searchParams.delete('invite_game'); u.searchParams.delete('pin'); u.searchParams.delete('inv'); history.replaceState(null, '', u.pathname + (u.search || '')); } catch (e) { }
    return true;
  };

  // 👋 صفحة ترحيب لمن لا يملك التطبيق/الحساب + زرّ التحميل
  SOC.voiceInviteWelcome = function (o) {
    o = o || {}; vrInjectCSS();
    if (document.querySelector('.vr-wel-ov')) return;
    const isGame = o.kind === 'game';
    const gname = isGame ? ((GAMES[o.id] && GAMES[o.id].name) || o.id) : '';
    const ov = document.createElement('div'); ov.className = 'soc-ov vr-wel-ov';
    ov.innerHTML = `<div class="soc-sheet"><div class="vr-welcome">
      <div class="em">${isGame ? VRI.game : VRI.mic}</div>
      <h4>${isGame ? ('🎮 دعوة للعب ' + esc(gname)) : '🎙️ دعوة إلى غرفة صوتية مباشرة'}</h4>
      <p>${o.inv ? ('دعاك <span class="who">' + esc(o.inv) + '</span> ') : ''}${isGame ? 'للعب معه على Theniet Go!' : (o.name ? ('إلى غرفة «' + esc(o.name) + '» على Theniet Go!') : 'للانضمام إلى غرفته الصوتية على Theniet Go!')}</p>
      <p><b>حمّل تطبيق Theniet Go الآن وافتح حسابك في ثوانٍ لتدخل مباشرة مع أصدقائك إلى ${isGame ? 'اللعبة' : 'الغرفة'}!</b></p>
      <button class="soc-prime" id="vwApk" style="margin-top:4px">📥 تحميل تطبيق ThenietGo.apk</button>
      <button class="soc-mini" id="vwAcc" style="margin-top:10px;width:100%">👤 لديّ التطبيق — إنشاء حسابي والدخول الآن</button>
      <button class="soc-mini no" id="vwSkip" style="margin-top:8px;width:100%">لاحقاً</button>
    </div></div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    ov.querySelector('#vwSkip').onclick = close;
    ov.querySelector('#vwApk').onclick = () => { try { location.href = VR_APK; } catch (e) { } };
    ov.querySelector('#vwAcc').onclick = async () => {
      close();
      await SOC.ensurePhone({ title: '👤 إنشاء حسابي', note: 'أدخل رقمك واسمك لفتح حسابك — وسيدخلك النظام تلقائياً إلى الدعوة.' });
      if (SOC.phone()) { SOC.unlockMedia(); if (o.kind === 'game') SOC.enterPublicRoom(o.id); else SOC.voiceEnter(o.id, { pin: o.pin || '' }); }
    };
  };

  // =====================================================================
  //  💎 رسوم 3D SVG مخصّصة للغرفة الصوتية — بتوقيع matene hamza
  // =====================================================================
  const VRART = (() => {
    const lin = (id, stops, x2, y2) => `<linearGradient id="va-${id}" x1="0" y1="0" x2="${x2 == null ? .6 : x2}" y2="${y2 == null ? 1 : y2}">${stops.map((c, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
    const rad = (id, a, b, c) => `<radialGradient id="va-${id}" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`;
    const defs = '<svg width="0" height="0" style="position:absolute;overflow:hidden" aria-hidden="true" focusable="false"><defs>' +
      lin('gold', ['#fff7c7', '#ffd34d', '#e09a12', '#ffe48a', '#a8640a']) + lin('goldv', ['#fff3b0', '#f5b921', '#9c5a05'], 0, 1) + lin('goldh', ['#8a4f04', '#f5b921', '#fff3b0', '#e5a017', '#7a4303'], 1, 0) +
      lin('car', ['#ff9a8a', '#f0202c', '#a30a1c', '#5c0410'], 0, 1) + lin('glass', ['#d9f6ff', '#4a90c8', '#12284a']) + lin('ivory', ['#ffffff', '#f3e3c3', '#c9a877'], 1, 0) +
      lin('dome', ['#c9b8ff', '#7b4dff', '#3a1a9a']) + lin('sea', ['#7fe6ff', '#1b8fe0', '#0b3a8a'], 0, 1) + lin('sail', ['#ffffff', '#fff0c2', '#e2b04a']) +
      lin('wing', ['#ffe2a8', '#c98a3c', '#6b3a12'], .3, 1) + lin('wing2', ['#c98a3c', '#7a4416', '#3a1c06'], 0, 1) + lin('wrap', ['#f0c8ff', '#9b4dff', '#4a1590'], 1, .4) +
      lin('dia', ['#ffffff', '#a8ecff', '#3aa8f0', '#d8fbff']) + lin('wood', ['#c47a3a', '#7a3c12', '#3e1a06'], 0, 1) + lin('jet', ['#ffffff', '#dfe7f5', '#8d9bb8'], 0, 1) +
      lin('blue', ['#bfe3ff', '#3b8bff', '#1238b8']) + lin('red', ['#ffc2b8', '#ff3b4a', '#a30a24']) + lin('pink', ['#ffc4e6', '#ff4fa3', '#a3125e']) +
      rad('ruby', '#ffc2cc', '#f01e48', '#6e041c') + rad('rose', '#ff9aae', '#e0183f', '#6a0218') + rad('sapph', '#cfe6ff', '#2f7bff', '#0a1f70') + rad('emer', '#c8ffdc', '#16b85a', '#064a26') +
      rad('coin', '#fffbd6', '#f5b921', '#8f5204') + rad('leaf', '#b8f5a0', '#2fa84a', '#0c4a22') + rad('pearl', '#ffffff', '#f1e8f5', '#a99bb8') +
      '</defs></svg>';
    const F = id => `url(#va-${id})`;
    const star = (x, y, r, o) => `<path transform="translate(${x} ${y}) scale(${r / 10})" d="M0-10C1-3 3-1 10 0 3 1 1 3 0 10-1 3-3 1-10 0-3-1-1-3 0-10z" fill="#fff" opacity="${o || .95}"/>`;
    const shadow = (y, rx) => `<ellipse cx="60" cy="${y || 108}" rx="${rx || 42}" ry="5" fill="#000" opacity=".28"/>`;
    const rose = (x, y, r) => `<g transform="translate(${x} ${y}) scale(${r / 16})"><circle r="16" fill="${F('rose')}" stroke="#5a0014" stroke-width="1"/><path d="M-11 2C-12-10 8-14 11-3 13 7 2 12-5 8-10 4-6-6 1-5 7-4 6 4 1 4-3 4-3-1 1-1" fill="none" stroke="#6e041c" stroke-width="2" stroke-linecap="round"/><path d="M-12-4C-10-12-2-14 4-12" fill="none" stroke="#ffd0d8" stroke-width="2" stroke-linecap="round" opacity=".8"/></g>`;
    const coin = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${F('coin')}" stroke="#8a4f04" stroke-width="1.2"/><circle cx="${x}" cy="${y}" r="${r * .6}" fill="none" stroke="#fff3b0" stroke-width="1" opacity=".7"/>`;
    const wheel = (x, y) => `<circle cx="${x}" cy="${y}" r="12" fill="#15151c" stroke="#000" stroke-width="1.5"/><circle cx="${x}" cy="${y}" r="8" fill="${F('gold')}"/><path d="M${x} ${y - 8}v16M${x - 8} ${y}h16M${x - 5.6} ${y - 5.6}l11.2 11.2M${x + 5.6} ${y - 5.6}l-11.2 11.2" stroke="#3a2a10" stroke-width="1.6"/><circle cx="${x}" cy="${y}" r="2.4" fill="#222"/>`;
    const wingL = `<path d="M54 52C44 34 26 20 4 16c2 10 8 16 14 19-6 1-9 4-10 8 7 3 12 4 16 4-5 3-7 7-7 11 7 1 12 0 16-2-3 5-3 9-1 12 8-1 16-4 22-8z" fill="${F('wing')}" stroke="#3a1c06" stroke-width="1.6" stroke-linejoin="round"/><path d="M50 52C40 40 28 31 14 25M50 55C40 49 30 45 20 42M50 58c-7-2-14-3-22-4" fill="none" stroke="#4a2408" stroke-width="1.6" opacity=".6"/><path d="M52 50C42 35 27 24 10 20" fill="none" stroke="#fff3c8" stroke-width="2.4" stroke-linecap="round" opacity=".75"/>`;
    const tower = (x, w, top, domeH) => { const c = x + w / 2; return `<rect x="${x}" y="${top}" width="${w}" height="${100 - top}" fill="${F('ivory')}" stroke="#9c7440" stroke-width="1"/><path d="M${x - 2} ${top}c0-${domeH * .6} ${w / 2} -${domeH * .6} ${w / 2 + 2}-${domeH} 2 ${domeH * .4} ${w / 2 + 2} ${domeH * .4} ${w / 2 + 2} ${domeH}z" fill="${F('dome')}" stroke="#f5c542" stroke-width="1.6"/><path d="M${c} ${top - domeH}v-6" stroke="#f5c542" stroke-width="2"/><circle cx="${c}" cy="${top - domeH - 6}" r="2" fill="${F('coin')}"/><path d="M${c - 3} ${top + 16}v-6a3 3 0 016 0v6z" fill="#ffcf4a" stroke="#9c5a05" stroke-width=".8"/>`; };
    const face = `<circle cx="60" cy="60" r="52" fill="${F('coin')}" stroke="#a8640a" stroke-width="3"/><ellipse cx="42" cy="28" rx="18" ry="9" transform="rotate(-20 42 28)" fill="#fff" opacity=".55"/>`;
    const ART = {
      lux_heart: shadow(110, 28) + `<path d="M60 104C40 88 10 68 10 42a25 25 0 0150-8 25 25 0 0150 8c0 26-30 46-50 62z" fill="${F('ruby')}" stroke="#f5c542" stroke-width="3"/><path d="M60 34L44 56l16 46 16-46zM12 44l32 12M108 44L76 56M44 56h32" fill="none" stroke="#ffd0d8" stroke-width="1.4" opacity=".45"/><path d="M22 40c0-10 8-16 16-15" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".75"/>` + star(92, 26, 9) + star(30, 70, 5, .7),
      lux_bouquet: shadow(112, 26) + `<g fill="${F('leaf')}" stroke="#0c4a22"><path d="M30 52C14 50 8 38 10 28c12 2 20 10 22 22z"/><path d="M90 52c16-2 22-14 20-24-12 2-20 10-22 22z"/><path d="M44 30C38 16 42 8 48 4c6 8 6 18 2 26z"/><path d="M76 30c6-14 2-22-4-26-6 8-6 18-2 26z"/></g>` +
        rose(60, 24, 15) + rose(38, 36, 15) + rose(82, 36, 15) + rose(60, 48, 16) +
        `<path d="M24 50l36 14 36-14-28 60H52z" fill="${F('wrap')}" stroke="#f5c542" stroke-width="2.4" stroke-linejoin="round"/><path d="M60 64l-6 44M60 64l6 44M36 56l16 30" stroke="#fff" opacity=".3" stroke-width="2"/><path d="M60 84c-10-10-20-8-18 0s12 6 18 0zm0 0c10-10 20-8 18 0s-12 6-18 0zM58 86l-8 14 6-2 4 4zM62 86l8 14-6-2-4 4z" fill="${F('gold')}" stroke="#8a4f04"/><circle cx="60" cy="84" r="4" fill="${F('coin')}"/>` + star(100, 16, 7),
      lux_ring: shadow(112, 30) + `<circle cx="60" cy="78" r="28" fill="none" stroke="#7a4303" stroke-width="13"/><circle cx="60" cy="77" r="28" fill="none" stroke="${F('gold')}" stroke-width="10"/><path d="M38 66a26 26 0 0110-12" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".8"/><path d="M48 50l12 10 12-10z" fill="${F('goldv')}" stroke="#7a4303"/><path d="M40 14h40l14 16-34 28-34-28z" fill="${F('dia')}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M26 30h68M40 14l8 16 12 28 12-28 8-16M48 30l12-16 12 16" fill="none" stroke="#fff" stroke-width="1.4" opacity=".8"/><path d="M48 30h24L60 58z" fill="#1c7ad0" opacity=".35"/>` + star(96, 16, 10) + star(22, 44, 6),
      lux_treasure: shadow(108, 46) + `<path d="M18 52V38C18 10 102 10 102 38v14z" fill="${F('wood')}" stroke="${F('gold')}" stroke-width="5"/><path d="M24 52V40c0-18 72-18 72 0v12z" fill="#2a1004"/>` + coin(34, 54, 9) + coin(50, 48, 10) + coin(68, 47, 10) + coin(86, 54, 9) + coin(58, 56, 9) +
        `<circle cx="42" cy="56" r="5" fill="${F('ruby')}"/><circle cx="78" cy="55" r="5" fill="${F('emer')}"/><rect x="16" y="60" width="88" height="44" rx="6" fill="${F('wood')}" stroke="${F('gold')}" stroke-width="5"/><path d="M34 60v44M86 60v44" stroke="${F('goldh')}" stroke-width="8"/><path d="M50 56h20v18l-10 8-10-8z" fill="${F('gold')}" stroke="#7a4303" stroke-width="1.5"/><circle cx="60" cy="67" r="3.5" fill="#3e1a06"/><path d="M22 66h8" stroke="#fff" opacity=".4" stroke-width="3"/>` + star(100, 22, 8) + star(18, 26, 5),
      lux_falcon: `<circle cx="60" cy="56" r="40" fill="${F('coin')}" opacity=".22"/>` + wingL + `<g transform="translate(120 0) scale(-1 1)">${wingL}</g>` +
        `<path d="M52 78l-10 30 10-4 8 8 8-8 10 4-10-30z" fill="${F('wing2')}" stroke="#3a1c06" stroke-width="1.5" stroke-linejoin="round"/><path d="M60 84v22M55 84l-5 18M65 84l5 18" stroke="#f5c542" stroke-width="1.4" opacity=".7"/><ellipse cx="60" cy="64" rx="13" ry="24" fill="${F('sail')}" stroke="#6b3a12" stroke-width="1.6"/><path d="M53 58l3 3 3-3M61 58l3 3 3-3M57 66l3 3 3-3M53 73l3 3 3-3M61 73l3 3 3-3" fill="none" stroke="#7a4416" stroke-width="1.8"/><circle cx="60" cy="38" r="13" fill="${F('wing')}" stroke="#3a1c06" stroke-width="1.6"/><path d="M49 36l9 4-6 4zM71 36l-9 4 6 4z" fill="#fff6d8"/><circle cx="55" cy="40" r="2.2" fill="#111"/><circle cx="65" cy="40" r="2.2" fill="#111"/><path d="M55 43h10l-5 11z" fill="${F('goldv')}" stroke="#7a4303"/><path d="M50 28l-2-12 7 5 5-9 5 9 7-5-2 12z" fill="${F('gold')}" stroke="#7a4303" stroke-width="1.2" stroke-linejoin="round"/>`,
      lux_crown: shadow(106, 40) + `<path d="M22 80c0-40 76-40 76 0z" fill="${F('ruby')}"/><path d="M22 84L12 36l24 20 24-38 24 38 24-20-10 48z" fill="${F('gold')}" stroke="#7a4303" stroke-width="2.2" stroke-linejoin="round"/><path d="M60 22l-8 58h16z" fill="#fff" opacity=".28"/><path d="M36 58l4 22M84 58l-4 22" stroke="#a8640a" stroke-width="2"/><rect x="20" y="82" width="80" height="18" rx="6" fill="${F('goldv')}" stroke="#7a4303" stroke-width="2.2"/><path d="M26 86h68" stroke="#fff8d0" stroke-width="2" opacity=".8"/><path d="M60 56l9 11-9 11-9-11z" fill="${F('ruby')}" stroke="#fff3b0" stroke-width="1.6"/><circle cx="38" cy="72" r="5" fill="${F('sapph')}" stroke="#fff3b0"/><circle cx="82" cy="72" r="5" fill="${F('emer')}" stroke="#fff3b0"/>` +
        [12, 60, 108].map((x, i) => `<circle cx="${x}" cy="${i === 1 ? 16 : 34}" r="6" fill="${F('pearl')}" stroke="#a8640a"/>`).join('') + [32, 46, 60, 74, 88].map((x, i) => `<circle cx="${x}" cy="92" r="3.4" fill="${F(i % 2 ? 'sapph' : 'ruby')}"/>`).join('') + star(92, 22, 8) + star(26, 26, 5),
      lux_car: shadow(92, 54) + `<path d="M2 50h14M0 60h10M4 70h8" stroke="#ffd34d" stroke-width="3" stroke-linecap="round" opacity=".8"/><path d="M10 52h22v4H10zM20 55h4v8h-4z" fill="#1c1c26" stroke="#f5c542"/><path d="M10 80V68c0-5 6-8 16-9l14-2c8-9 16-13 28-13 10 0 18 6 26 13 12 2 22 6 24 14v9c0 2-2 3-4 3H13c-2 0-3-1-3-3z" fill="${F('car')}" stroke="#4a030c" stroke-width="1.8"/><path d="M46 58c6-7 12-10 21-10 8 0 14 4 20 10z" fill="${F('glass')}" stroke="#4a030c" stroke-width="1.4"/><path d="M64 48v10" stroke="#4a030c" stroke-width="2.4"/><path d="M16 66c30-5 70-5 96 0" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".6"/><path d="M12 76h104" stroke="#ffd34d" stroke-width="2.4"/><path d="M106 64l10 4-1 3-11-3z" fill="#fff6c0"/><path d="M48 66h10l-4 8h-10z" fill="#3a0208"/>` + wheel(34, 82) + wheel(94, 82) + star(100, 40, 8),
      lux_jet: `<g transform="rotate(-18 60 60)"><path d="M4 70h18M0 60h12" stroke="#9fe3ff" stroke-width="3" stroke-linecap="round" opacity=".8"/><path d="M56 58l-14-26h10l32 26z" fill="#aab6d0" stroke="#5a6684" stroke-width="1.4"/><path d="M18 60L10 34h12l18 24z" fill="${F('gold')}" stroke="#7a4303" stroke-width="1.4"/><path d="M14 60c0-5 10-8 26-8h52c14 0 24 6 26 12-2 6-12 10-26 10H40c-16 0-26-6-26-14z" fill="${F('jet')}" stroke="#5a6684" stroke-width="1.6"/><path d="M20 67h94" stroke="#f0b020" stroke-width="3.4"/><path d="M98 56c6 1 10 3 13 6h-13z" fill="${F('glass')}"/>` + [50, 60, 70, 80, 90].map(x => `<circle cx="${x}" cy="60" r="2.8" fill="#2a5a9a"/>`).join('') + `<rect x="26" y="52" width="18" height="10" rx="5" fill="${F('goldv')}" stroke="#7a4303"/><path d="M58 70l-16 28h12l36-28z" fill="${F('jet')}" stroke="#5a6684" stroke-width="1.6" stroke-linejoin="round"/></g>` + star(98, 22, 8) + star(22, 92, 5),
      lux_ship: `<path d="M60 10v66M34 30v46M86 28v48" stroke="#7a4303" stroke-width="3.4"/><path d="M61 8l16 5-16 5z" fill="${F('red')}"/><path d="M46 22h28c6 10 6 20 0 28H46c6-8 6-18 0-28zM42 53h36c6 8 6 14 0 20H42c6-6 6-12 0-20z" fill="${F('sail')}" stroke="#a8640a" stroke-width="1.6" stroke-linejoin="round"/><path d="M24 36h20c4 8 4 16 0 24H24c4-8 4-16 0-24zM76 34h20c4 9 4 18 0 26H76c4-8 4-17 0-26z" fill="${F('gold')}" stroke="#8a4f04" stroke-width="1.4" stroke-linejoin="round"/><path d="M62 30l5 6-5 6-5-6z" fill="${F('ruby')}"/><path d="M8 66h22l4 8h62l18-6c-4 16-14 28-28 28H32C20 96 12 84 8 66z" fill="${F('gold')}" stroke="#7a4303" stroke-width="2" stroke-linejoin="round"/><path d="M16 80h92" stroke="#7a4303" stroke-width="2" opacity=".6"/>` + [38, 52, 66, 80, 94].map(x => `<circle cx="${x}" cy="87" r="3.2" fill="#5a3000" stroke="#fff3b0"/>`).join('') + `<path d="M2 98c8-7 14-7 20 0s12 7 19 0 13-7 19 0 13 7 19 0 13-7 19 0 13 7 20 0v10c0 4-4 6-8 6H10c-4 0-8-2-8-6z" fill="${F('sea')}"/><path d="M10 102c5-3 8-3 12 0M50 102c5-3 8-3 12 0M88 102c5-3 8-3 12 0" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" opacity=".8"/>` + star(104, 22, 7),
      lux_palace: shadow(110, 54) + tower(8, 18, 62, 18) + tower(94, 18, 62, 18) + `<rect x="24" y="64" width="72" height="38" fill="${F('ivory')}" stroke="#9c7440"/>` + tower(40, 40, 52, 34) +
        `<path d="M48 46c2-8 6-12 10-18" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".6"/><rect x="36" y="50" width="48" height="6" rx="2" fill="${F('goldv')}" stroke="#7a4303"/><rect x="24" y="62" width="72" height="5" fill="${F('goldv')}"/><path d="M50 102V84a10 12 0 0120 0v18z" fill="${F('gold')}" stroke="#7a4303" stroke-width="1.8"/><path d="M60 73v29" stroke="#7a4303" stroke-width="1.4"/>` + [33, 87].map(x => `<path d="M${x - 4} 90V80a4 5 0 018 0v10z" fill="#ffcf4a" stroke="#9c5a05"/>`).join('') + `<rect x="4" y="100" width="112" height="8" rx="3" fill="${F('goldv')}" stroke="#7a4303" stroke-width="1.4"/>` + star(96, 26, 8) + star(24, 28, 6),
      pk: `<path d="M60 14L14 28v32c0 26 20 42 46 52z" fill="${F('blue')}" stroke="#0a1f70" stroke-width="3" stroke-linejoin="round"/><path d="M60 14l46 14v32c0 26-20 42-46 52z" fill="${F('red')}" stroke="#5c0410" stroke-width="3" stroke-linejoin="round"/><path d="M22 34l30-9v20L22 58z" fill="#fff" opacity=".3"/><path d="M68 25l30 9v10L68 40z" fill="#fff" opacity=".25"/><path d="M70 6L40 66h18l-8 50 32-64H64z" fill="${F('gold')}" stroke="#6e3f00" stroke-width="3.5" stroke-linejoin="round"/>`,
      box: `<rect x="16" y="54" width="88" height="54" rx="8" fill="${F('pink')}" stroke="#5e0638" stroke-width="3"/><rect x="10" y="36" width="100" height="22" rx="7" fill="${F('pink')}" stroke="#5e0638" stroke-width="3"/><path d="M52 36h16v72H52z" fill="${F('goldh')}"/><path d="M60 36C46 10 22 16 30 30c4 6 18 6 30 6zm0 0c14-26 38-20 30-6-4 6-18 6-30 6z" fill="none" stroke="#ffc93c" stroke-width="8" stroke-linejoin="round"/><path d="M18 43h28" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".6"/>`,
      hblue: `<path d="M60 108C38 90 8 70 8 42a26 26 0 0152-10 26 26 0 0152 10c0 28-30 48-52 66z" fill="${F('sapph')}" stroke="#bfe3ff" stroke-width="3"/><ellipse cx="34" cy="38" rx="12" ry="8" transform="rotate(-35 34 38)" fill="#fff" opacity=".7"/>`,
      hred: `<path d="M60 108C38 90 8 70 8 42a26 26 0 0152-10 26 26 0 0152 10c0 28-30 48-52 66z" fill="${F('ruby')}" stroke="#ffc2cc" stroke-width="3"/><ellipse cx="34" cy="38" rx="12" ry="8" transform="rotate(-35 34 38)" fill="#fff" opacity=".7"/>`,
      r_laugh: face + `<path d="M30 52q10-14 20 0M70 52q10-14 20 0" fill="none" stroke="#5a2c00" stroke-width="7" stroke-linecap="round"/><path d="M28 64h64c0 22-14 34-32 34S28 86 28 64z" fill="#6a1010"/><path d="M31 65h58l-3 8H34z" fill="#fff"/><ellipse cx="60" cy="90" rx="15" ry="7" fill="#ff6b7a"/><path d="M22 56c-10 10-10 20-2 20s10-10 2-20zM98 56c10 10 10 20 2 20s-10-10-2-20z" fill="${F('sea')}"/>`,
      r_cry: face + `<path d="M28 40l20 8M92 40l-20 8" stroke="#5a2c00" stroke-width="6" stroke-linecap="round"/><path d="M32 56h16M72 56h16" stroke="#5a2c00" stroke-width="7" stroke-linecap="round"/><path d="M34 60h12v44l-12-6zM74 60h12v38l-12 6z" fill="${F('sea')}" opacity=".9"/><ellipse cx="60" cy="84" rx="11" ry="13" fill="#6a1010"/>`,
      r_clap: `<path d="M60 6v14M30 12l8 12M90 12l-8 12M12 34l13 6M108 34l-13 6" stroke="#ffe08a" stroke-width="6" stroke-linecap="round"/><g transform="rotate(-18 50 80)"><rect x="30" y="40" width="36" height="66" rx="18" fill="${F('goldv')}" stroke="#8a4f04" stroke-width="3"/><path d="M40 44v26M49 42v28M58 45v25" stroke="#a8640a" stroke-width="3" stroke-linecap="round"/></g><g transform="rotate(16 70 80)"><rect x="52" y="38" width="38" height="68" rx="19" fill="${F('coin')}" stroke="#8a4f04" stroke-width="3"/><path d="M63 43v26M72 41v28M81 45v24" stroke="#a8640a" stroke-width="3" stroke-linecap="round"/><rect x="44" y="66" width="16" height="30" rx="8" transform="rotate(-25 52 80)" fill="${F('coin')}" stroke="#8a4f04" stroke-width="3"/></g>`,
      r_cheer: `<path d="M22 48L86 18v84L22 72z" fill="${F('red')}" stroke="#5c0410" stroke-width="3" stroke-linejoin="round"/><ellipse cx="86" cy="60" rx="12" ry="42" fill="${F('gold')}" stroke="#7a4303" stroke-width="3"/><rect x="10" y="46" width="18" height="28" rx="6" fill="${F('goldv')}" stroke="#7a4303" stroke-width="3"/><path d="M36 78l8 26h14l-6-22z" fill="#3a2a50" stroke="#1a1028" stroke-width="3"/><path d="M30 52l48-22" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".6"/><path d="M104 40l12-8M106 60h12M104 80l12 8" stroke="#ffe08a" stroke-width="5" stroke-linecap="round"/>`,
      r_whistle: `<path d="M40 70C20 90 10 100 14 112" fill="none" stroke="#ff4f6a" stroke-width="6" stroke-linecap="round"/><path d="M46 40h64v26H84a34 34 0 11-38-26z" fill="${F('jet')}" stroke="#4a5674" stroke-width="3.5" stroke-linejoin="round"/><circle cx="50" cy="74" r="20" fill="${F('gold')}" stroke="#7a4303" stroke-width="3"/><circle cx="50" cy="74" r="8" fill="#7a4303"/><rect x="66" y="40" width="16" height="10" fill="#2a3248"/><path d="M70 30l-6-16M84 28l6-16M98 32l12-12" stroke="#7fe3ff" stroke-width="6" stroke-linecap="round"/>`,
      gem: `<path d="M32 18h56l24 28-52 60L8 46z" fill="${F('dia')}" stroke="#0a5a9a" stroke-width="4" stroke-linejoin="round"/><path d="M8 46h104M44 46l16 60 16-60" fill="none" stroke="#fff" stroke-width="3" opacity=".7"/>`,
      cup: `<path d="M34 26H16v10c0 14 10 22 22 22M86 26h18v10c0 14-10 22-22 22" fill="none" stroke="#f5b921" stroke-width="7"/><path d="M32 14h56v30a28 28 0 01-56 0z" fill="${F('goldh')}" stroke="#7a4303" stroke-width="2.5"/><path d="M54 70h12v18H54zM38 88h44v16H38z" fill="${F('goldv')}" stroke="#7a4303" stroke-width="2.5"/>`
    };
    const GIFTS = {
      hamza_santa: { name: 'بابا نويل والأرز — matene hamza', price: 100, fx: 'pop', snd: 'chime', c: '#ffd34d' },
      lux_heart: { name: 'قلب الياقوت', price: 50, fx: 'pop', snd: 'chime', c: '#ff4f7a' },
      lux_bouquet: { name: 'باقة ورد ملكية', price: 200, fx: 'rise', snd: 'harp', c: '#e05cff' },
      lux_ring: { name: 'خاتم الألماس', price: 500, fx: 'spin', snd: 'sparkle', c: '#6fd8ff' },
      lux_treasure: { name: 'كنز الذهب', price: 1000, fx: 'rise', snd: 'coins', c: '#ffc93c' },
      lux_falcon: { name: 'الصقر الملكي', price: 1500, fx: 'fly', snd: 'falcon', c: '#ffae42' },
      lux_crown: { name: 'التاج الذهبي', price: 2000, fx: 'drop', snd: 'fanfare', c: '#ffd34d' },
      lux_car: { name: 'سيارة رياضية فاخرة', price: 3000, fx: 'drive', snd: 'engine', c: '#ff3b4a' },
      lux_jet: { name: 'الطائرة الخاصة', price: 4000, fx: 'fly', snd: 'jet', c: '#7fc8ff' },
      lux_ship: { name: 'السفينة الذهبية', price: 6000, fx: 'sail', snd: 'horn', c: '#ffc93c' },
      lux_palace: { name: 'القصر الملكي', price: 10000, fx: 'rise', snd: 'royal', c: '#b48cff' }
    };
    const LEGACY = { rose: 'lux_bouquet', heart: 'lux_heart', ring: 'lux_ring', car: 'lux_car', eagle: 'lux_falcon', crown: 'lux_crown', royalcrown: 'lux_crown', treasure: 'lux_treasure' };
    return {
      GIFTS, mount() { if (!document.getElementById('va-defs')) { const d = document.createElement('div'); d.id = 'va-defs'; d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'; d.innerHTML = defs; document.body.appendChild(d);
        const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Dancing+Script:wght@700&display=swap&text=matenh%20z'; document.head.appendChild(l); } },
      svg: (k, s) => k === SANTA.key ? SANTA.thumb(s || 48) : `<svg class="va-svg" viewBox="0 0 120 120" width="${s || 48}" height="${s || 48}" aria-hidden="true">${ART[k] || ART[LEGACY[k]] || ART.box}</svg>`,
      meta: k => GIFTS[k] || GIFTS[LEGACY[k]] || { fx: 'pop', snd: 'chime', c: '#ffc93c' }
    };
  })();

  // 🎵 مؤثرات صوتية فخمة مولَّدة عبر Web Audio
  const VRSFX = (() => {
    let out = null, noiseBuf = null, owner = null;
    function ctx() {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      if (!_vrAc || _vrAc.state === 'closed') _vrAc = new AC();
      if (_vrAc.state !== 'running') _vrAc.resume().catch(() => { });
      if (owner !== _vrAc) {
        owner = _vrAc; const c = _vrAc;
        const comp = c.createDynamicsCompressor(); comp.connect(c.destination);
        out = c.createGain(); out.gain.value = .55; out.connect(comp);
        const len = c.sampleRate * 2, ir = c.createBuffer(2, len, c.sampleRate);
        for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
        const rev = c.createConvolver(); rev.buffer = ir; const wet = c.createGain(); wet.gain.value = .28; out.connect(rev); rev.connect(wet); wet.connect(comp);
        noiseBuf = c.createBuffer(1, len, c.sampleRate); const n = noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) n[i] = Math.random() * 2 - 1;
      }
      return _vrAc;
    }
    function env(c, t, a, d, v) { const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + d); g.connect(out); return g; }
    function tone(c, f, at, d, o) {
      o = o || {}; const t = c.currentTime + .02 + at, os = c.createOscillator(); os.type = o.type || 'sine';
      os.frequency.setValueAtTime(f, t); if (o.to) os.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide || d));
      const g = env(c, t, o.a || .01, d, o.v || .2);
      if (o.lp) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = o.lp; os.connect(fl); fl.connect(g); } else os.connect(g);
      os.start(t); os.stop(t + d + .05);
    }
    function noise(c, at, d, f1, f2, v, type) {
      const t = c.currentTime + .02 + at, s = c.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const fl = c.createBiquadFilter(); fl.type = type || 'bandpass'; fl.frequency.setValueAtTime(f1, t); fl.frequency.exponentialRampToValueAtTime(f2, t + d); fl.Q.value = 1.2;
      s.connect(fl); fl.connect(env(c, t, d * .35, d, v)); s.start(t); s.stop(t + d + .05);
    }
    const bell = (c, f, at, v, d) => { tone(c, f, at, d || 1.2, { v: v || .16 }); tone(c, f * 2.01, at, (d || 1.2) * .6, { v: (v || .16) * .4 }); tone(c, f * 3.98, at, .3, { v: (v || .16) * .15 }); };
    const brass = (c, f, at, d, v) => { tone(c, f, at, d, { type: 'sawtooth', lp: 1800, a: .04, v: v || .11 }); tone(c, f * 1.005, at, d, { type: 'sawtooth', lp: 1400, a: .05, v: (v || .11) * .7 }); };
    const boom = (c, at, v) => { tone(c, 130, at, .9, { to: 38, v: v || .5 }); noise(c, at, .5, 900, 120, .15, 'lowpass'); };
    const sparkle = (c, at, n) => { for (let i = 0; i < n; i++) bell(c, [1568, 1760, 2093, 2349, 2637, 3136][i % 6], at + i * .07, .05, .6); };
    const fanfare = (c, at) => { [[392, 0, .16], [392, .16, .16], [392, .32, .16], [523, .48, .5], [659, .9, .25], [784, 1.12, 1.3]].forEach(n => brass(c, n[0], at + n[1], n[2] + .1)); [262, 330, 523].forEach(f => brass(c, f, at + 1.12, 1.5, .07)); boom(c, at + 1.12, .4); };
    const S = {
      chime: c => [784, 988, 1175, 1568].forEach((f, i) => bell(c, f, i * .09)),
      harp: c => { [523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) => tone(c, f, i * .07, 1.3, { type: 'triangle', v: .14 })); bell(c, 1047, .55); },
      sparkle: c => { noise(c, 0, .6, 2000, 8000, .08); sparkle(c, .05, 10); bell(c, 1319, .8, .18, 1.6); },
      coins: c => { boom(c, 0, .3); for (let i = 0; i < 14; i++) { const at = .1 + i * .07 + Math.random() * .03, f = 2400 + Math.random() * 1400; tone(c, f, at, .25, { type: 'square', lp: 6000, v: .04 }); tone(c, f * 1.5, at + .04, .3, { v: .07 }); } fanfareShort(c, 1.1); },
      falcon: c => { noise(c, 0, 1.1, 300, 3000, .25); tone(c, 2300, .35, .7, { to: 1500, type: 'sawtooth', lp: 3500, a: .06, v: .07 }); tone(c, 2500, .35, .6, { to: 1700, a: .06, v: .1 }); tone(c, 2200, 1.05, .5, { to: 1600, a: .04, v: .1 }); boom(c, 1.2, .4); brass(c, 294, 1.2, 1.2); brass(c, 440, 1.2, 1.2, .08); },
      fanfare: c => { noise(c, 0, .5, 500, 4000, .12); fanfare(c, .1); sparkle(c, 1.4, 8); },
      engine: c => {
        noise(c, 0, .9, 300, 2500, .2);
        [[0, 55, 150, .7], [.65, 90, 200, .7], [1.3, 120, 260, 1.1]].forEach(r => { tone(c, r[1], r[0], r[3], { to: r[2], type: 'sawtooth', lp: 900, a: .08, v: .28 }); tone(c, r[1] * 1.5, r[0], r[3], { to: r[2] * 1.5, type: 'square', lp: 600, a: .08, v: .1 }); });
        tone(c, 1800, 1.5, .5, { to: 2300, v: .04, a: .1 }); boom(c, 2.3, .4); sparkle(c, 2.3, 6);
      },
      jet: c => { noise(c, 0, 2.6, 250, 3500, .4); noise(c, .2, 2.4, 400, 100, .3, 'lowpass'); tone(c, 500, .1, 2.2, { to: 1600, a: .8, v: .05 }); boom(c, 1.6, .45); sparkle(c, 1.8, 8); },
      horn: c => { noise(c, 0, 3, 400, 900, .18, 'lowpass'); [[0, 1.1], [1.3, 1.5]].forEach(h => [110, 138.6, 165].forEach(f => tone(c, f, h[0], h[1], { type: 'sawtooth', lp: 700, a: .15, v: .16 }))); bell(c, 880, 2.2, .14, 1.6); bell(c, 880, 2.6, .12, 1.6); sparkle(c, 2.8, 8); },
      royal: c => { boom(c, 0, .5); noise(c, 0, 1, 200, 5000, .2); [196, 262, 330, 392].forEach(f => tone(c, f, .1, 4.2, { type: 'triangle', a: .8, v: .1 })); fanfare(c, .6); [523, 659, 784, 1047].forEach((f, i) => bell(c, f, 2.9 + i * .12, .12, 1.8)); boom(c, 3.4, .5); sparkle(c, 3.4, 12); },
      battle: c => { boom(c, 0); boom(c, .25, .4); boom(c, .5); brass(c, 196, .5, 1.2, .14); brass(c, 294, .5, 1.2, .1); noise(c, .4, .8, 3000, 7000, .08); },
      heart: c => { tone(c, 700 + Math.random() * 300, 0, .12, { to: 1300, v: .06 }); },
      r_laugh: c => { for (let i = 0; i < 9; i++) { const at = i * .17, f = 330 - i * 16; voice(c, f, f * .82, at, .14, [800, 1250], .5); noise(c, at - .02 < 0 ? 0 : at - .02, .06, 1500, 2000, .12); } },
      r_cry: c => { [[0, 420, 300, .7], [.75, 400, 280, .6], [1.4, 380, 240, 1]].forEach(n => voice(c, n[1], n[2], n[0], n[3], [600, 1000], .45, 9)); [2.45, 2.65].forEach(at => noise(c, at, .14, 2500, 4000, .15)); },
      r_clap: c => { for (let i = 0; i < 70; i++) { const at = Math.random() * 2.1, k = at > 1.5 ? .5 : 1; burst(c, at, 900 + Math.random() * 1800, (.25 + Math.random() * .25) * k); } },
      r_cheer: c => { noise(c, 0, 2.2, 700, 1400, .5); noise(c, .1, 2, 1800, 2600, .2); for (let i = 0; i < 8; i++) voice(c, 220 + i * 35, 300 + i * 40, .05 + i * .03, 1.7, [750, 1200], .1, 5); [[0, 523], [.15, 659], [.3, 784]].forEach(n => brass(c, n[1], n[0], n[0] > .2 ? .8 : .18, .08)); },
      r_whistle: c => { whistle(c, 0, .25); whistle(c, .35, .25); whistle(c, .7, 1); },
      cheer: c => { tone(c, 520, 0, .18, { to: 880, type: 'triangle', v: .14 }); }
    };
    // صوت شبه بشري عبر مرشّحات الرنين (Formants)
    function voice(c, f1, f2, at, d, fm, v, vib) {
      const t = c.currentTime + .03 + at, o = c.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + d);
      if (vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = vib; lg.gain.value = f1 * .07; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + d + .05); }
      const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + Math.min(.08, d * .3)); g.gain.setValueAtTime(v * .8, t + d * .65); g.gain.exponentialRampToValueAtTime(.0001, t + d); g.connect(out);
      fm.forEach((f, i) => { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = i ? 6 : 4; o.connect(b); b.connect(g); });
      o.start(t); o.stop(t + d + .05);
    }
    function burst(c, at, f, v) {
      const t = c.currentTime + .03 + at, s = c.createBufferSource(); s.buffer = noiseBuf;
      const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 1.5;
      s.connect(b); b.connect(env(c, t, .003, .07, v)); s.start(t, Math.random()); s.stop(t + .1);
    }
    function whistle(c, at, d) {
      const t = c.currentTime + .03 + at, o = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(), g = c.createGain();
      o.frequency.value = 2900; l.frequency.value = 32; lg.gain.value = 160; l.connect(lg); lg.connect(o.frequency);
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.12, t + .02); g.gain.setValueAtTime(.12, t + d - .04); g.gain.exponentialRampToValueAtTime(.0001, t + d);
      o.connect(g); g.connect(out); o.start(t); l.start(t); o.stop(t + d + .05); l.stop(t + d + .05);
    }
    function fanfareShort(c, at) { [523, 659, 784, 1047].forEach((f, i) => brass(c, f, at + i * .08, .9, .06)); }
    let rxVol = 1, rxLock = false;
    try { const saved = Number(localStorage.getItem('th_vr_rx')); if (saved === 0 || saved === 0.35 || saved === 1) rxVol = saved; } catch (e) { }
    return {
      ctx() { try { return ctx(); } catch (e) { return null; } },
      play(k) {
        try {
          const react = String(k || '').indexOf('r_') === 0;
          const vol = rxLock ? 1 : rxVol;
          if (react && vol <= 0) return;
          const c = ctx(); if (!c || c.state !== 'running') return;
          const prev = out ? out.gain.value : .55;
          if (react && out) out.gain.value = .55 * vol;
          (S[k] || S.chime)(c);
          if (react && out) setTimeout(() => { try { out.gain.value = prev; } catch (e) { } }, 2800);
        } catch (e) { }
      },
      setRx(v) { rxVol = v; try { localStorage.setItem('th_vr_rx', String(v)); } catch (e) { } },
      rx() { return rxVol; },
      lockRx(on) { rxLock = !!on; }
    };
  })();

  // =====================================================================
  //  🎅 الهدية الحصرية «بابا نويل والأرز — matene hamza» (مشتركة بين الغرف الصوتية وصالة الألعاب)
  // =====================================================================
  const SANTA = SOC.santaGift = (() => {
    const KEY = 'hamza_santa', SRC = '/hamza-santa-gift.png', NAME = 'بابا نويل والأرز — matene hamza', MS = 4000;
    // رسم احتياطي يظهر فقط إذا تعذّر تحميل الصورة
    const fb = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 200 200"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1d4a"/><stop offset="1" stop-color="#3a6fb0"/></linearGradient></defs><rect width="200" height="200" fill="url(#s)"/><rect x="92" y="150" width="16" height="30" fill="#6b3a12"/>' +
      [[40, 30, 70], [58, 60, 105], [76, 92, 140], [90, 122, 165]].map(t => `<path d="M100 ${t[1]}L${100 - t[0] * .8} ${t[2]}H${100 + t[0] * .8}z" fill="#146b3a"/><path d="M100 ${t[1]}L${100 - t[0] * .4} ${(t[1] + t[2]) / 2}q${t[0] * .2} 8 ${t[0] * .4} 0t${t[0] * .4} 0z" fill="#fff"/>`).join('') +
      '<path d="M100 14l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1z" fill="#ffd34d"/><g fill="#ff3b4a"><circle cx="80" cy="100" r="5"/><circle cx="122" cy="98" r="5"/><circle cx="66" cy="135" r="5"/><circle cx="136" cy="134" r="5"/><circle cx="100" cy="122" r="5"/></g><path d="M0 172q50-14 100 0t100 0v28H0z" fill="#f4faff"/></svg>';
    const FALLBACK = 'data:image/svg+xml,' + encodeURIComponent(fb);
    const flake = '<svg viewBox="-10 -10 20 20" width="100%" height="100%"><g stroke="#fff" stroke-width="1.6" stroke-linecap="round" fill="none">' + [0, 60, 120].map(a => `<path transform="rotate(${a})" d="M0-9V9M-3-7L0-4 3-7M-3 7L0 4 3 7"/>`).join('') + '</g></svg>';
    const css = `
    .hsg-th{display:inline-block;flex:0 0 auto;vertical-align:middle;object-fit:cover;border-radius:22%;border:2px solid #ffd34d;box-shadow:0 0 8px rgba(255,211,77,.55);background:#0b1d4a;box-sizing:border-box}
    .hsg-fx{position:absolute;inset:0;z-index:99999;pointer-events:none;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;direction:rtl;font-family:Cairo,system-ui,sans-serif;color:#fff;background:radial-gradient(circle at 50% 45%,rgba(20,50,110,.5),rgba(4,10,30,.72));animation:hsgLife 4s ease forwards}
    .hsg-fx *{box-sizing:border-box}
    @keyframes hsgLife{0%{opacity:0}8%{opacity:1}90%{opacity:1}100%{opacity:0}}
    .hsg-snow{position:absolute;inset:0;overflow:hidden}
    .hsg-snow i{position:absolute;top:0;left:var(--x);width:var(--s);height:var(--s);opacity:var(--o);animation:hsgFall var(--t) linear var(--dl) infinite}
    .hsg-snow i.dot{border-radius:50%;background:radial-gradient(circle,#fff 35%,rgba(255,255,255,0) 72%)}
    @keyframes hsgFall{0%{transform:translate(0,-30px) rotate(0)}25%{transform:translate(var(--w),25vh) rotate(60deg)}50%{transform:translate(0,50vh) rotate(120deg)}75%{transform:translate(calc(var(--w) * -1),75vh) rotate(180deg)}100%{transform:translate(0,102vh) rotate(240deg)}}
    .hsg-fr{position:relative;padding:7px;border-radius:26px;overflow:visible;background:linear-gradient(135deg,#8a5200,#ffe9a0,#d99a12,#fff6cf,#b8740a,#ffd34d,#8a5200);background-size:300% 300%;box-shadow:0 0 0 1px #fff3b0,0 0 28px rgba(255,205,70,.85),0 0 70px rgba(255,190,50,.45),0 18px 40px rgba(0,0,0,.6);animation:hsgIn .8s cubic-bezier(.2,.9,.3,1.25) both,hsgGold 2.4s ease-in-out infinite alternate}
    .hsg-fr img{display:block;width:min(70vw,46vh,340px);height:min(70vw,46vh,340px);max-width:none;max-height:none;object-fit:contain;border-radius:20px;background:#0b1d4a}
    .hsg-fr:after{content:'';position:absolute;inset:0;border-radius:26px;background:linear-gradient(115deg,transparent 42%,rgba(255,250,220,.32) 50%,transparent 58%);background-size:260% 100%;animation:hsgSweep 2s .5s ease-in-out infinite}
    @keyframes hsgIn{from{transform:scale(.2) rotate(-8deg);opacity:0}}
    @keyframes hsgGold{to{background-position:100% 100%}}
    @keyframes hsgSweep{0%{background-position:130% 0}70%,100%{background-position:-30% 0}}
    .hsg-fr b{position:absolute;width:26px;height:26px;z-index:2;background:#fffbe0;clip-path:polygon(50% 0,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0 50%,40% 40%);animation:hsgTw 1.1s ease-in-out var(--dl) infinite}
    @keyframes hsgTw{0%,100%{transform:scale(.2) rotate(0);opacity:.2}50%{transform:scale(1.2) rotate(45deg);opacity:1}}
    .hsg-bar{position:relative;width:min(94vw,520px);padding:10px 18px 8px;text-align:center;border-radius:22px;background:linear-gradient(100deg,rgba(120,10,28,.96),rgba(70,8,30,.96) 50%,rgba(10,70,48,.96));border:2px solid #ffd34d;box-shadow:0 10px 30px rgba(0,0,0,.6),0 0 22px rgba(255,211,77,.45);animation:hsgSlide .6s .25s cubic-bezier(.2,.9,.3,1.1) both}
    @keyframes hsgSlide{from{transform:translateX(110%);opacity:0}}
    .hsg-who{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:4px 8px;font-size:18px;font-weight:900;line-height:1.4}
    .hsg-who strong{color:#ffe08a;overflow-wrap:anywhere}.hsg-who span{font-size:13px;font-weight:700;color:#f3e6ea}
    .hsg-what{font-size:13.5px;font-weight:800}.hsg-ex{font-size:11.5px;color:#a7f3d0}
    .hsg-sig{display:inline-block;direction:ltr;font-family:'Dancing Script','Brush Script MT','Segoe Script',cursive;font-weight:700;font-size:28px;line-height:1.3;padding:0 10px;background:linear-gradient(100deg,#f0b429,#ffe9a0 30%,#fffbe6 45%,#ffc93c 60%,#f0b429);background-size:220% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent;filter:drop-shadow(0 0 5px rgba(255,200,60,.75));animation:hsgSig 2.4s linear infinite}
    @keyframes hsgSig{from{background-position:120% 0}to{background-position:-100% 0}}
    @media(max-height:560px){.hsg-fx{flex-direction:row}.hsg-bar{width:min(44vw,360px)}}
    .hsg-card{grid-column:1/-1;position:relative;display:flex!important;flex-direction:row!important;align-items:center;gap:14px!important;padding:10px 12px!important;border-radius:18px;border:2px solid rgba(255,211,77,.6)!important;background:linear-gradient(110deg,rgba(150,16,40,.85),rgba(60,14,50,.9) 55%,rgba(10,90,60,.85))!important;color:#fff;font-family:inherit;cursor:pointer;text-align:right;overflow:hidden}
    .hsg-card.on{border-color:#fff3b0!important;box-shadow:0 0 0 2px #ffd34d,0 0 22px rgba(255,211,77,.6)}
    .hsg-card .hsg-ci{display:flex;flex-direction:column;align-items:flex-start;gap:5px;min-width:0;flex:1}
    .hsg-card .hsg-ci u{position:static;text-decoration:none;font-size:11px;font-weight:900;line-height:1.6;background:linear-gradient(120deg,#ffe08a,#f0b93b);color:#3a1a05;border-radius:7px;padding:0 8px}
    .hsg-card .hsg-ci span{font-size:15px;font-weight:900;line-height:1.45}
    .hsg-card .hsg-ci small,.hsg-card .hsg-ci em{font-size:14px;font-weight:900;font-style:normal;color:#9fe3ff;display:inline-flex;align-items:center;gap:4px}
    @media(prefers-reduced-motion:reduce){.hsg-snow{display:none}}`;
    let ready = false, missing = false;
    function init() {
      if (ready) return; ready = true;
      const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
      if (!document.getElementById('va-defs')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Dancing+Script:wght@700&display=swap&text=matenh%20z'; document.head.appendChild(l); }
      const im = new Image(); im.onerror = () => { missing = true; }; im.src = SRC;
    }
    const img = (attr) => `<img ${attr} src="${missing ? FALLBACK : SRC}" alt="${NAME}" onerror="this.onerror=null;this.src=SOC.santaGift.fallback">`;
    function melody(c) {
      if (!c) return;
      const t0 = c.currentTime + .05, out = c.createGain(), comp = c.createDynamicsCompressor();
      out.gain.value = .9; out.connect(comp); comp.connect(c.destination);
      const tone = (f, at, d, v, type) => { const o = c.createOscillator(), g = c.createGain(), t = t0 + at; o.type = type || 'sine'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g); g.connect(out); o.start(t); o.stop(t + d + .03); };
      const bell = (f, at, d) => { tone(f, at, d, .26); tone(f * 2, at, d * .7, .1); tone(f * 3.01, at, d * .35, .05); tone(f * 4.2, at, .18, .03); };
      const E = 659.25, G = 783.99, C = 523.25, D = 587.33, q = .2;
      // لحن Jingle Bells (ملكية عامة)
      let at = .1;
      [[E, 1], [E, 1], [E, 2], [E, 1], [E, 1], [E, 2], [E, 1], [G, 1], [C, 1.5], [D, .5], [E, 4]].forEach(n => { bell(n[0], at, Math.max(.6, n[1] * q + .4)); at += n[1] * q; });
      [0, 4, 8, 12].forEach(n => { tone(261.63, .1 + n * q, .8, .12, 'triangle'); tone(392, .1 + n * q, .6, .05, 'triangle'); });
      [C, E, G, 1046.5].forEach((f, i) => { tone(f * 2, 2.6 + i * .08, 1, .08); tone(f * 4, 2.6 + i * .08, .5, .03); });
      setTimeout(() => { try { comp.disconnect(); } catch (e) { } }, 5000);
      const len = Math.floor(c.sampleRate * .12), buf = c.createBuffer(1, len, c.sampleRate), dd = buf.getChannelData(0);
      for (let i = 0; i < len; i++) dd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      for (let i = 0; i < 32; i++) {   // أجراس الزلاجة
        const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; f.type = 'highpass'; f.frequency.value = 6500; g.gain.value = i % 2 ? .07 : .13;
        s.connect(f); f.connect(g); g.connect(out); s.start(t0 + .1 + i * q / 2);
      }
    }
    function sound(c) {
      if (!c || c.state === 'closed') return;
      if (c.state === 'running') { melody(c); return; }
      const t = Date.now();
      c.resume().then(() => { if (c.state === 'running' && Date.now() - t < 1500) melody(c); }).catch(() => { });
    }
    const TITLE = NAME.replace('matene hamza', '<bdi style="white-space:nowrap">matene hamza</bdi>');
    const thumb = s => { init(); return img(`class="hsg-th" width="${s}" height="${s}" style="width:${s}px;height:${s}px${s < 30 ? ';border-width:1px' : ''}"`); };
    return {
      key: KEY, name: NAME, ms: MS, fallback: FALLBACK, init, thumb,
      card(cls, priceHtml) { return `<button type="button" class="${cls} hsg-card" data-k="${KEY}">${thumb(76)}<div class="hsg-ci"><u>هدية حصرية مميزة</u><span>${TITLE}</span>${priceHtml}</div></button>`; },
      show(host, from, to, extra, ac) {
        init();
        const el = document.createElement('div'); el.className = 'hsg-fx';
        if (!host || host === document.body) el.style.position = 'fixed';
        let snow = '';
        for (let i = 0; i < 60; i++) {
          const big = i % 5 === 0, s = big ? 12 + Math.random() * 10 : 4 + Math.random() * 7, t = 4 + Math.random() * 4;
          snow += `<i class="${big ? '' : 'dot'}" style="--x:${(Math.random() * 100).toFixed(1)}%;--s:${s.toFixed(1)}px;--o:${(.5 + Math.random() * .5).toFixed(2)};--t:${t.toFixed(1)}s;--dl:-${(Math.random() * t).toFixed(1)}s;--w:${Math.round(10 + Math.random() * 25)}px">${big ? flake : ''}</i>`;
        }
        const tw = ['top:-10px;left:-10px', 'top:-8px;right:18%', 'top:40%;right:-12px', 'bottom:-10px;right:-8px', 'bottom:-10px;left:22%', 'top:55%;left:-12px'].map((p, i) => `<b style="${p};--dl:-${i * .19}s"></b>`).join('');
        el.innerHTML = `<div class="hsg-snow">${snow}</div><div class="hsg-fr">${img('')}${tw}</div>` +
          `<div class="hsg-bar"><div class="hsg-who"><strong>${esc(from || 'عضو')}</strong><span>أهدى إلى</span><strong>${esc(to || 'الجميع')}</strong></div><div class="hsg-what">${TITLE}</div>${extra ? `<div class="hsg-ex">${esc(extra)}</div>` : ''}<div class="hsg-sig">matene hamza</div></div>`;
        (host || document.body).appendChild(el);
        const im = el.querySelector('.hsg-fr img');
        const fit = () => {   // تكبير واضح مع الحفاظ على أبعاد الصورة الأصلية
          if (!im.naturalWidth || !im.naturalHeight) return;
          const W = innerWidth, H = innerHeight, wide = H <= 560;
          const k = Math.min(Math.min(W * (wide ? .46 : .78), 420) / im.naturalWidth, Math.min(H * (wide ? .72 : .5), 420) / im.naturalHeight);
          im.style.width = Math.round(im.naturalWidth * k) + 'px'; im.style.height = Math.round(im.naturalHeight * k) + 'px';
        };
        im.addEventListener('load', fit); if (im.complete) fit();
        try { sound(ac); } catch (e) { }
        return el;
      }
    };
  })();
  const VR_REACTS = [['laugh', 'ضحكة'], ['clap', 'تصفيق'], ['cry', 'بكاء'], ['cheer', 'تشجيع'], ['whistle', 'صافرة']];
  let vrEntering = false;
  // 🎙️ الدخول إلى الغرفة الصوتية (النافذة الكاملة)
  SOC.voiceEnter = async function (roomId, opts) {
    opts = opts || {}; vrInjectCSS();
    if (document.querySelector('.vr-ov') || vrEntering) return;
    try { SOC.zego.preload(); } catch (e) { }
    vrUnlockMedia();   // 🔓 فتح قفل الصوت/الفيديو فوراً داخل حدث الضغطة (AudioContext + Blessing + مشغّل يوتيوب)
    vrPrewarmYt();   // 🔓 فتْح قفل التشغيل التلقائي (يُجهّز مشغّل يوتيوب مخفيّاً في الخلفية لحظة الضغط)
    if (!SOC.phone()) { await SOC.ensurePhone({ title: '🎙️ الغرف الصوتية', note: 'أدخل رقمك للدخول إلى الغرفة الصوتية والتحدث مع الحاضرين.' }); }
    const me = SOC.phone(); if (!me) return;
    if (!(await SOC.showCharter())) return;
    if (!roomId) { SOC.openVoiceHall(); return; }
    // دخول الغرفة (مع طلب الكود السري عند الحاجة)
    let joined = false, tries = 0, pin = opts.pin || '', joinRes = {};
    vrEntering = true;
    while (!joined && tries < 3) {
      try { joinRes = (await api('voice/join', { json: { room_id: roomId, phone: me, name: SOC.name(), pin: pin } })) || {}; joined = true; }
      catch (e) {
        const msg = String(e.message || '');
        if (msg.indexOf('كود') >= 0 || msg.indexOf('PIN') >= 0 || msg.indexOf('الغرفة السري') >= 0) {
          const p = await new Promise(res => { const sx = sheet('🔑 غرفة خاصة', '<div style="font-size:12.5px;color:#b9c6dd">أدخل الكود السري للدخول. (تجاوزه الإدارة والمراقبون تلقائياً)</div><input class="vr-pin-in" id="vpv" maxlength="6" inputmode="numeric" placeholder="0000"><button class="soc-prime" id="vpvGo" style="margin-top:10px">دخول</button>'); sx.body.querySelector('#vpvGo').onclick = () => { const v = (sx.body.querySelector('#vpv').value || '').replace(/\D/g, ''); sx.close(); res(v); }; sx.ov.addEventListener('click', e => { if (e.target === sx.ov) { sx.close(); res(null); } }); sx.ov.querySelector('.x').addEventListener('click', () => res(null));
            const ask = document.createElement('button'); ask.type = 'button'; ask.className = 'soc-prime'; ask.id = 'vpvAsk'; ask.style.cssText = 'margin-top:8px;background:transparent;border:1px solid #d4af37;color:#f5d76e'; ask.textContent = 'طلب الانضمام من صاحب الغرفة'; sx.body.appendChild(ask);
            ask.onclick = async () => { ask.disabled = true; try { const q = await api('notifications/hub/join', { json: { phone: me, name: SOC.name(), kind: 'voice', target: roomId } }); sx.close(); if (q.status === 'accepted') { res(''); return; } res(null); setTimeout(() => toast('أُرسل طلب الانضمام، سيصلك إشعار عند القبول'), 50); } catch (er) { ask.disabled = false; toast('⚠️ ' + er.message); } }; });
          if (p == null) { tries = 3; break; }
          pin = p; tries++;
        } else { vrEntering = false; toast('⚠️ ' + (msg || 'تعذّر الدخول')); return; }
      }
    }
    vrEntering = false;
    if (!joined) { toast('⚠️ تعذّر الدخول للغرفة'); return; }

    const st = { roomId: roomId, me: me, meId: joinRes.me || null, room: null, seats: [], rev: 0, cur: 0, mySeat: num0(joinRes.seat), canCtl: 0, canPlayer: 0, isStaff: 0, isOwner: num0(joinRes.is_host), handOn: false, el: null, poll: null, msgPoll: null, ended: false, ac: null, sigCur: 0, sigPoll: null, stageSig: null, anaMap: {}, anaCtx: null, anaRAF: null, ytPlayer: null, ytPoll: null, ytVideoId: null, ytCanPlay: 0, ytReady: false, ytVolume: 100, ytDuck: false, ytVolApplied: -1, shownGiftIds: new Set(), lastSeenGiftId: num0(joinRes.rev), giftMarked: joinRes.rev != null, gsT: null, lvDone: false, friendPoll: null, relCur: 0, relRec: null, relTimer: null, relPoll: null, p2pHeard: {}, p2pBytes: {}, mode: 'connecting', pk: null, fxQ: [], loudAt: 0 };
    try { vrEngineReset(); } catch (e) { }
    window.myUserId = st.meId;
    st.zgOk = false; st.zgUids = {}; st.zid = String(st.meId || st.me);
    try { document.body.classList.add('vr-active'); } catch (e) { }
    VRART.mount(); SANTA.init();
    const ov = document.createElement('div'); ov.className = 'vr-ov';
    ov.innerHTML = `
      <div class="vr-bg" id="vrBg"></div>
      <div class="vr-hd">
        <div class="vr-hd-top">
          <div class="vr-hd-av" id="vrRoomAv">${VRI.mic}</div>
          <div class="vr-hd-id"><b id="vrName">غرفة صوتية</b><small id="vrTopic">⏳…</small></div>
          <span class="vr-lv" id="vrRoomLv">Lv.1</span>
          <button class="vr-hd-btn" id="vrShare" type="button" title="مشاركة / دعوة">${VRI.share}</button>
          <button class="vr-hd-btn red" id="vrReport" type="button" title="تبليغ">${VRI.report}</button>
          <button class="vr-hd-btn red" id="vrExit" type="button" title="خروج من الغرفة">${VRI.exit}</button>
        </div>
        <div class="vr-pk" id="vrPkBox"><div class="vr-pk-top"><span class="b">الأزرق</span><span class="vr-pk-time" id="vrPkTime">00:00</span><span class="r">الأحمر</span></div><div class="vr-pk-bar"><i class="b" id="vrPkB" style="width:50%"></i><i class="r"></i><b class="b" id="vrPkBs">0</b><b class="r" id="vrPkRs">0</b></div><div class="vr-hype"><span>${VRART.svg('hblue', 13)}<b id="vrHb">0</b></span>حماس الغرفة<i><b id="vrHype"></b></i><span><b id="vrHr">0</b>${VRART.svg('hred', 13)}</span></div></div>
      </div>
      <div class="vr-mid">
        <button type="button" class="vr-unblock" id="vrUnblock">المتصفح أوقف الصوت — المس هنا للاستماع</button>
        <div class="vr-stage hide" id="vrStage"></div>
        <div class="vr-seats" id="vrSeats"></div>
        <div class="vr-cap">
          <div class="vr-vbar">
            <button type="button" class="vr-vb" id="vrCount" title="المتواجدون في الغرفة الآن">${VRI.users} ⏳…</button>
            <span class="vr-vstack" id="vrViewStack"></span>
            <span class="vr-vsp"></span><span class="vr-live" id="vrLive">جارٍ الاتصال…</span>
          </div>
        </div>
        <div class="vr-listeners" id="vrListeners"></div>
        <div class="vr-chat" id="vrChat"><div class="vr-chead"><span>تعليقات الغرفة</span><button type="button" id="vrCClose" aria-label="إغلاق التعليقات">${VRI.down}</button></div><div class="vr-log" id="vrLog"></div></div>
      </div>
      <div class="vr-side" id="vrSide" aria-hidden="true"></div>
      <button type="button" class="vr-cline" id="vrCLine" aria-label="فتح التعليقات">${VRI.msg}<span id="vrCLast">اكتب أول تعليق…</span><em id="vrCNew"></em>${VRI.up}</button>
      <div class="vr-rbar" id="vrRBar" role="toolbar" aria-label="المؤثرات التفاعلية">
        <div class="vr-hgrp"><button type="button" class="vr-hbtn red" id="vrHeart"></button><button type="button" class="vr-hsw" id="vrHSwap" title="تبديل الفريق" aria-label="تبديل فريق القلوب">${VRI.swap}</button></div>
        <div class="vr-rlist" id="vrRList">${VR_REACTS.map(r => `<button type="button" class="vr-rbtn" data-rx="${r[0]}" title="${r[1]}">${VRART.svg('r_' + r[0], 22)}${r[1]}</button>`).join('')}</div>
      </div>
      <div class="vr-tools" role="toolbar" aria-label="أدوات الغرفة">
        <button type="button" class="vr-tool yt" id="vrYtBtn">${VR_YT_LOGO(30)}<span>YouTube</span></button>
        <button type="button" class="vr-tool pk" id="vrPkBtn">${VRART.svg('pk', 30)}<span>تحدي 50/50 <small dir="ltr">(PK Battle)</small></span></button>
        <button type="button" class="vr-tool" id="vrRxCtl" style="display:none">${VRI.sound}<span>المؤثرات</span></button>
      </div>
      <div class="vr-foot">
        <button class="vr-micbig" id="vrMic" type="button" style="display:none" title="الصوت العام — فتح/كتم المايك">${VRI.mic}</button>
        <button class="vr-fb" id="vrHand" type="button" style="display:none" title="طلب مايك (رفع اليد)">${VRI.hand}</button>
        <input id="vrIn" maxlength="400" placeholder="قل شيئاً...">
        <button class="vr-fb" id="vrMenu" type="button" title="الأدوات">${VRI.menu}</button>
        <button class="vr-fb gift" id="vrGift" type="button" title="صندوق الهدايا">${VRART.svg('box', 28)}</button>
        <button class="vr-fb" id="vrMsg" type="button" title="الرسائل الخاصة">${VRI.msg}<span class="bdg hide" id="vrMsgBdg">0</span></button>
        <button class="vr-fb gold" id="vrSend" type="button" title="إرسال">➤</button>
        <button class="vr-btn" id="vrSound" type="button" style="display:none">${VRI.sound}</button>
        <button class="vr-btn" id="vrTopup" type="button" style="display:none">💳</button>
      </div>`;
    document.body.appendChild(ov);
    st.el = ov;
    const q = id => ov.querySelector('#' + id);
    const logEl = q('vrLog');
    const logAdd = html => { const d = document.createElement('div'); d.innerHTML = html; logEl.appendChild(d); logEl.scrollTop = logEl.scrollHeight; while (logEl.childElementCount > 80) logEl.removeChild(logEl.firstChild); vrLastLine(html); };
    const isMe = p => st.meId && String(p) === String(st.meId);


    // 🎙️ WebRTC (Perfect Negotiation mesh) — كل متحدث يبثّ لمن في الغرفة عبر خادم إشارات الصوت المخصّص
    function vrSignal(to, obj) { try { obj.from = st.meId; obj.to = to; } catch (e) { } return api('voice/signal', { json: { scope: 'room', ref_id: String(st.roomId), from_phone: st.me, to_phone: to, kind: 'rtc', payload: JSON.stringify(obj) } }).catch(() => { }); }
    // 🎚️ قياس مستوى الصوت الحقيقي: حلقة حول المتحدث + خفض صوت الفيديو تلقائياً
    function vrAnaCtx() {
      try { st.anaCtx = st.anaCtx || new (window.AudioContext || window.webkitAudioContext)(); if (st.anaCtx.state === 'suspended') st.anaCtx.resume().catch(() => { }); } catch (e) { }
      return st.anaCtx;
    }
    function vrAnaBind(key, stream) {
      try {
        vrAnaUnbind(key);
        const ctx = vrAnaCtx(); if (!ctx || !stream || !stream.getAudioTracks) return;
        const src = ctx.createMediaStreamSource(stream);
        const an = ctx.createAnalyser(); an.fftSize = 1024;
        src.connect(an);   // لا يُوصَل بالمخرج أبداً — لا صدى ولا تكرار
        st.anaMap[key] = { src: src, an: an, buf: new Float32Array(an.fftSize), at: 0 };
        if (!st.anaRAF) st.anaRAF = setInterval(vrAnaTick, 120);
      } catch (e) { }
    }
    function vrAnaUnbind(key) {
      const r = st.anaMap[key]; if (!r) return;
      try { r.src.disconnect(); } catch (e) { }
      delete st.anaMap[key];
      vrWave(key === 'me' ? st.meId : key, false);
    }
    function vrAnaTick() {
      if (st.ended) return;
      const t = Date.now();
      Object.keys(st.anaMap).forEach(key => {
        const rec = st.anaMap[key];
        rec.an.getFloatTimeDomainData(rec.buf);
        let sum = 0; for (let i = 0; i < rec.buf.length; i += 2) sum += rec.buf[i] * rec.buf[i];
        const rms = Math.sqrt(sum / (rec.buf.length / 2));
        if (rms > 0.02 && !(key !== 'me' && vrSeatMuted(key))) { rec.at = t; st.loudAt = t; }
        vrWave(key === 'me' ? st.meId : key, t - rec.at < 350);
      });
      st.ytDuck = t - st.loudAt < 900;   // مهلة قصيرة حتى لا يتذبذب الصوت بين الكلمات
      ytApplyVolume();
    }
    // كتم فوري على جهة المستمعين لكل من كتمه صاحب الغرفة/المشرفون أو غادر مقعده
    function vrSeatMuted(uid) {
      if (!st.room) return false;
      const s = (st.seats || []).find(x => String(x.phone) === String(uid));
      return !!s && (num0(s.mic_locked) === 1 || num0(s.seat) > VR_SEATS);
    }
    function vrNewPc(peer) {
      const polite = String(st.meId) < String(peer);
      const rec = { pc: null, polite: polite, makingOffer: false, ignoreOffer: false, audio: null, iceTries: 0 };
      const pc = new RTCPeerConnection(CALL_ICE);
      rec.pc = pc;
      pc.onnegotiationneeded = async () => {
        try { rec.makingOffer = true; await pc.setLocalDescription(); vrSignal(peer, { t: 'sdp', sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } }); }
        catch (e) { } finally { rec.makingOffer = false; }
      };
      pc.onicecandidate = ev => { if (ev.candidate) vrSignal(peer, { t: 'ice', c: ev.candidate }); };
      // 🔊 عنصر <audio autoplay playsinline> مستقل لكل متحدث في الغرفة — يتحدث الجميع معاً في نفس اللحظة كمكالمة حقيقية
      pc.ontrack = ev => {
        try {
          if (!rec.audio) { rec.audio = new Audio(); rec.audio.autoplay = true; try { rec.audio.playsInline = true; rec.audio.setAttribute('playsinline', ''); } catch (e) { } _vrRemoteAudio.push(rec.audio); }
          rec.audio.srcObject = ev.streams[0]; rec.audio.play().catch(() => { }); vrAnaBind(peer, ev.streams[0]);
        } catch (e) { }
      };
      // 🔄 إعادة ربط تلقائية (ICE Restart) عند ضعف شبكة 4G — يُعيد الاتصال بلا قطع الصوت (حتى 6 محاولات)
      pc.oniceconnectionstatechange = () => {
        try {
          const s = pc.iceConnectionState;
          if (s === 'failed' || s === 'disconnected') {
            if (rec.iceTries >= 6) return;
            rec.iceTries++;
            if (typeof pc.restartIce === 'function') pc.restartIce();   // 🔁 يُطلق onnegotiationneeded فيُرسل عرضاً جديداً تلقائياً
            else {
              rec.makingOffer = true;
              pc.createOffer({ iceRestart: true }).then(o => pc.setLocalDescription(o))
                .then(() => vrSignal(peer, { t: 'sdp', sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } }))
                .catch(() => { }).then(() => { rec.makingOffer = false; });
            }
          } else if (s === 'connected' || s === 'completed') rec.iceTries = 0;
        } catch (e) { }
      };
      window.rtcPeers[peer] = rec;
      return rec;
    }
    function vrClosePeer(peer) { const r = window.rtcPeers[peer]; if (!r) return; try { r.pc.close(); } catch (e) { } try { if (r.audio) { r.audio.srcObject = null; const i = _vrRemoteAudio.indexOf(r.audio); if (i >= 0) _vrRemoteAudio.splice(i, 1); } } catch (e) { } vrAnaUnbind(peer); delete window.rtcPeers[peer]; }
    function vrApplyMic() {
      Object.keys(window.rtcPeers).forEach(k => {
        const pc = window.rtcPeers[k].pc;
        const senders = pc.getSenders().filter(s => s.track && s.track.kind === 'audio');
        if (window.myMicStream) { const t = window.myMicStream.getAudioTracks()[0]; if (t && !senders.length) { try { pc.addTrack(t, window.myMicStream); } catch (e) { } } }
        else senders.forEach(s => { try { pc.removeTrack(s); } catch (e) { } });
      });
    }
    function vrSync() {
      if (st.mode !== 'fallback') return;
      const occ = {};
      // ☁️ المتحدثون الذين يصل صوتهم فوراً عبر ZegoCloud لا نبني لهم WebRTC (منع الصوت المزدوج)
      (st.seats || []).forEach(s => { if (s.phone && !isMe(s.phone) && !(st.zgUids && st.zgUids[s.phone])) occ[s.phone] = !!num0(s.mic_on); });
      Object.keys(occ).forEach(p => {
        if (window.myMicEnabled || occ[p]) { if (!window.rtcPeers[p]) vrNewPc(p); }
        else if (window.rtcPeers[p]) vrClosePeer(p);
      });
      Object.keys(window.rtcPeers).forEach(p => { if (!(p in occ)) vrClosePeer(p); });
      vrApplyMic();
    }
    async function vrHandleRtc(payload, fromPhone) {
      let m; try { m = JSON.parse(payload); } catch (e) { return; }
      if (!m || !m.t || !fromPhone || isMe(fromPhone) || st.mode !== 'fallback') return;
      let rec = window.rtcPeers[fromPhone];
      if (!rec) rec = vrNewPc(fromPhone);
      const pc = rec.pc;
      if (m.t === 'sdp' && m.sdp) {
        const desc = m.sdp;
        const collision = desc.type === 'offer' && (rec.makingOffer || pc.signalingState !== 'stable');
        rec.ignoreOffer = !rec.polite && collision;
        if (rec.ignoreOffer) return;
        try {
          await pc.setRemoteDescription(desc);
          if (desc.type === 'offer') { await pc.setLocalDescription(); vrSignal(fromPhone, { t: 'sdp', sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } }); }
        } catch (e) { }
      } else if (m.t === 'ice') {
        if (rec.ignoreOffer) return;
        try { await pc.addIceCandidate(m.c); } catch (e) { }
      }
    }
    // 🎧 البثّ الاحتياطي فائق السرعة (Live Audio Chunk Relay) — يعمل فوق HTTP/D1 ويُستخدم فقط عند تعذّر WebRTC المباشر
    //     · يلتقط شرائح صوتية فائقة القصر كل ~600ms من المايك ويرفعها عبر /api/voice/chunk
    function vrRelayMime() {
      try {
        const cands = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
        for (const m of cands) { if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) return m; }
      } catch (e) { }
      return '';
    }
    function vrRelayStop() {
      try { if (st.relTimer) { clearTimeout(st.relTimer); st.relTimer = null; } } catch (e) { }
      try { if (st.relRec && st.relRec.state !== 'inactive') st.relRec.stop(); } catch (e) { }
      st.relRec = null; window.myAudioLoop = null;
    }
    function vrRelayCycle() {
      if (!window.myMicEnabled || !window.myMicStream || st.ended || st.mode !== 'fallback' || !window.MediaRecorder) return;
      const mime = vrRelayMime(); let rec;
      try { rec = new MediaRecorder(window.myMicStream, mime ? { mimeType: mime } : undefined); } catch (e) { return; }
      st.relRec = rec; window.myAudioLoop = rec; const parts = [];
      rec.ondataavailable = ev => { if (ev.data && ev.data.size) parts.push(ev.data); };
      rec.onstop = () => {
        try {
          if (parts.length && !st.ended) {
            const blob = new Blob(parts, { type: mime || 'audio/webm' });
            const fr = new FileReader();
            fr.onload = () => { const b64 = String(fr.result || '').split(',')[1]; if (b64) api('voice/chunk', { json: { room_id: String(st.roomId), user_id: st.me, user_name: (SOC.name() || ''), audio_data: b64 } }).catch(() => { }); };
            fr.readAsDataURL(blob);
          }
        } catch (e) { }
        if (window.myMicEnabled && window.myMicStream && !st.ended) { try { vrRelayCycle(); } catch (e) { } }
      };
      try { rec.start(); } catch (e) { return; }
      st.relTimer = setTimeout(() => { try { if (rec.state !== 'inactive') rec.stop(); } catch (e) { } }, 600);
    }
    function vrRelayStart() { try { vrRelayStop(); } catch (e) { } vrRelayCycle(); }
    // 🔎 كشف الأقران الذين يصل صوتهم مباشرة عبر WebRTC (P2P) عبر إحصاءات الاتصال — لتفضيل الفوري وإسكات العبور
    function vrP2pHot(userId) { return !!(st.p2pHeard[userId] && (Date.now() - st.p2pHeard[userId] < 2000)); }
    async function vrP2pScan() {
      try {
        const peers = Object.keys(window.rtcPeers);
        for (const k of peers) {
          const pc = window.rtcPeers[k] && window.rtcPeers[k].pc; if (!pc || !pc.getStats) continue;
          try {
            const stats = await pc.getStats();
            stats.forEach(r => { if (r.type === 'inbound-rtp' && r.kind === 'audio' && r.bytesReceived) { const prev = st.p2pBytes[k] || 0; if (r.bytesReceived > prev) { st.p2pBytes[k] = r.bytesReceived; st.p2pHeard[k] = Date.now(); } } });
          } catch (e) { }
        }
      } catch (e) { }
    }
    // 🔈 طابور تشغيل مقاطع بقية المتحدثين فور وصولها (Audio Queue) + موجة صوتية حول صورة المتحدث
    const vrAudioQ = []; let vrPlaying = false, vrBlobUrl = null;
    function vrWave(userId, on) {
      try { const grid = q('vrSeats'); if (!grid || !userId) return; const cell = grid.querySelector('[data-ph="' + userId + '"]'); if (cell) cell.classList.toggle('vrspeak', !!on); } catch (e) { }
    }
    // 🔇 حارس صارم (Mute Self Playback): هل هذا المرسل هو أنا؟ يمنع المتحدث من سماع صوته هو إطلاقاً
    //    يقارن بالرقم (st.me) وبالمعرّف (st.meId) وبمعرّف الجلسة العالمي (window.myUserId) لضمان المطابقة الكاملة
    //    حتى لو اختلف الرقم عن المعرّف (Dual ID & Phone).
    function vrIsSelf(id) {
      if (id == null || id === '') return false;
      const s = String(id);
      return s === String(st.me) || (!!st.meId && s === String(st.meId)) || (!!window.myUserId && s === String(window.myUserId));
    }
    function vrPlayNext() {
      if (vrPlaying || !vrAudioQ.length) return;
      let item = vrAudioQ.shift();
      // ⚡ تفضيل WebRTC الفوري: نتجاهل مقاطع العبور للطرف الذي يصل صوته مباشرة عبر P2P (منع التأخير والصوت المزدوج)
      // 🔇 ونتجاهل دائماً أي مقطع مصدره أنا (Ignore Own Audio) حتى لا يسمع المتحدث صدى صوته أبداً
      while (item && (vrP2pHot(item.user_id) || vrIsSelf(item.user_id))) item = vrAudioQ.shift();
      if (!item) return;
      vrPlaying = true;
      try {
        const bin = atob(item.audio_data || ''); const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        if (vrBlobUrl) { try { URL.revokeObjectURL(vrBlobUrl); } catch (e) { } }
        vrBlobUrl = URL.createObjectURL(new Blob([arr], { type: 'audio/webm' }));
        const au = new Audio(); au.autoplay = true; au.src = vrBlobUrl;
        vrWave(item.user_id, true);
        const done = () => { vrPlaying = false; vrWave(item.user_id, false); vrPlayNext(); };
        au.onended = done; au.onerror = done;
        au.play().catch(done);
      } catch (e) { vrPlaying = false; vrPlayNext(); }
    }
    async function vrChunkPollOnce() {
      if (st.ended || st.mode !== 'fallback' || st.chBusy) return;
      let d; st.chBusy = true;
      try { d = await api('voice/chunks?room_id=' + encodeURIComponent(String(st.roomId)) + '&after_id=' + st.relCur + '&user_id=' + encodeURIComponent(st.me)); } catch (e) { return; } finally { st.chBusy = false; }
      if (!d || st.ended || st.mode !== 'fallback') return;
      st.relCur = num0(d.cursor) || st.relCur;
      const list = d.chunks || [];
      // 🔇 منع تكرار صوت المتحدث لنفسه: نتجاهل أي مقطع معرّف مرسله يطابق حسابي (برقمي أو بمعرّفي)
      const mine = list.filter(c => c && !vrIsSelf(c.user_id) && !vrSeatMuted(c.user_id));
      if (mine.length) { mine.forEach(c => vrAudioQ.push(c)); vrPlayNext(); }
    }
    // ☁️ الاتصال بغرفة ZegoCloud فور الدخول — كل حاضر يستمع تلقائياً دون أي لمسة
    function vrPaintLive() {
      const el = q('vrLive'); if (!el) return;
      el.classList.toggle('ok', st.mode === 'zego');
      el.textContent = st.mode === 'zego' ? 'صوت مباشر' : st.mode === 'fallback' ? 'وضع احتياطي' : 'جارٍ الاتصال…';
    }
    function vrBlocked(on) { const b = q('vrUnblock'); if (b) b.classList.toggle('on', !!on); }
    function vrZegoConnect() {
      if (st.ended) return Promise.resolve(false);
      if (st.zgP) return st.zgP;
      if (SOC.isCalling && SOC.isCalling()) return Promise.resolve(false);   // لا نقطع مكالمة خاصة جارية
      st.zgP = SOC.zego.join(String(st.roomId), String(st.zid), SOC.name() || String(st.zid), {
        voice: true,
        onStream: (sid, ms, uid) => { if (st.ended) return; st.zgUids[uid] = 1; vrClosePeer(uid); vrAnaBind(uid, ms); SOC.zego.voiceMuteRemote(uid, vrSeatMuted(uid)); },
        offStream: (sid, uid) => { delete st.zgUids[uid]; vrAnaUnbind(uid); },
        onBlocked: vrBlocked,
        onLost: () => { if (st.ended || st.mode !== 'zego') return; st.zgOk = false; st.mode = 'connecting'; vrPaintLive(); setTimeout(() => vrZegoStart(true), 1500); }
      }).catch(() => false).then(ok => {
        st.zgP = null;
        if (st.ended) { if (ok && SOC.zego.voiceIn(st.roomId) && !document.querySelector('.vr-ov')) SOC.zego.leave(); return false; }
        st.zgOk = !!ok; return st.zgOk;
      });
      return st.zgP;
    }
    async function vrZegoStart(resumeMic) {
      let ok = await vrZegoConnect();
      if (!ok && !st.ended) { await new Promise(r => setTimeout(r, 1200)); ok = await vrZegoConnect(); }
      if (st.ended) return;
      if (ok) { st.mode = 'zego'; vrFallbackStop(); }
      else vrFallbackStart();
      vrPaintLive();
      if (resumeMic && window.myMicEnabled) { vrMicRelease(); vrMicEnable(true); }
    }
    // البديل الاحتياطي يعمل فقط إذا تعذّر Zego كلياً
    function vrFallbackStart() {
      if (st.mode === 'fallback' || st.ended) return;
      st.mode = 'fallback'; vrPaintLive();
      st.relPoll = setInterval(vrChunkPollOnce, 700);
      vrSigPollSet(false); vrSync();
    }
    function vrFallbackStop() {
      if (st.relPoll) { clearInterval(st.relPoll); st.relPoll = null; }
      if (st.sigPoll) { clearInterval(st.sigPoll); st.sigPoll = null; }
      vrRelayStop(); vrAudioQ.length = 0;
      Object.keys(window.rtcPeers).forEach(p => vrClosePeer(p));
    }
    const vrMicApi = on => api('voice/seat', { json: { room_id: st.roomId, phone: st.me, action: 'mic', mic_on: on ? 1 : 0 } });
    async function vrMicEnable(silent) {
      if (window.myMicEnabled || st.micBusy || st.ended) return;
      if (st.myMicLocked) { toast('مايكك مكتوم من صاحب الغرفة أو المشرفين'); return; }
      if (!(st.mySeat >= 1 && st.mySeat <= VR_SEATS)) { toast('اختر مقعداً فارغاً أولاً لفتح المايك'); return; }
      st.micBusy = true; const gen = st.micGen = (st.micGen || 0) + 1;
      window.myMicEnabled = true; paintMic();
      const alive = () => !st.ended && gen === st.micGen && window.myMicEnabled;
      try {
        const perm = vrMicApi(true).then(() => null, e => e);
        if (st.mode === 'connecting') await Promise.race([vrZegoConnect(), new Promise(r => setTimeout(r, 15000))]);
        let stream = null;
        if (alive() && st.zgOk && SOC.zego.voiceIn(st.roomId)) {
          stream = await SOC.zego.voicePublish('room_' + st.roomId + '_' + String(st.zid));
          if (!stream && alive()) throw new Error('تعذّر بدء البث الصوتي، حاول مجدداً');
          if (stream && alive()) { st.mode = 'zego'; vrFallbackStop(); vrPaintLive(); }
        } else if (alive()) {
          if (st.mode !== 'fallback') vrFallbackStart();
          stream = await micGetUserMedia();
          if (!alive()) { stream.getTracks().forEach(t => t.stop()); stream = null; }
        }
        const err = await perm;
        if (!alive()) { if (!window.myMicEnabled && !st.ended) vrMicApi(false).catch(() => { }); return; }
        if (err) { if (stream && stream.getTracks) stream.getTracks().forEach(t => t.stop()); throw err; }
        window.myMicStream = stream && stream.getTracks ? stream : null;
        if (window.myMicStream) vrAnaBind('me', window.myMicStream);
        if (st.mode === 'fallback') { vrSync(); vrRelayStart(); }
        st.micAt = Date.now();
        if (!silent) SOC.voiceMsgSend(st.roomId, 'sys', { payload: (SOC.name() || 'مستخدم') + ' فتح المايك' }).catch(() => { });
        vrPollOnce();
      } catch (e) {
        if (alive()) {
          vrMicRelease(); vrMicApi(false).catch(() => { });
          const m = String((e && (e.message || e.msg)) || '');
          console.error('رفض المتصفح إذن الميكروفون أو تعذّر فتح المايك', e);
          toast(/[\u0600-\u06FF]/.test(m) ? m : 'تعذّر الوصول للميكروفون — اسمح بالإذن من إعدادات المتصفح');
        }
      } finally { st.micBusy = false; paintMic(); }
    }
    function vrMicRelease() {
      st.micGen = (st.micGen || 0) + 1;
      window.myMicEnabled = false; paintMic();
      try { SOC.zego.voiceUnpublish(); } catch (e) { }
      try { vrRelayStop(); } catch (e) { }
      try { if (window.myMicStream) window.myMicStream.getTracks().forEach(t => t.stop()); } catch (e) { }
      window.myMicStream = null; vrAnaUnbind('me'); vrSync();
    }
    function vrMicDisable() {
      if (!window.myMicEnabled) return;
      vrMicRelease();
      vrMicApi(false).then(() => vrPollOnce()).catch(() => { });
    }
    function vrLeaveBeacon() {
      try { fetch(((window.API_BASE || '').replace(/\/+$/, '')) + '/api/voice/leave', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ room_id: st.roomId, phone: st.me }) }).catch(() => { }); } catch (e) { }
    }
    function vrCleanup() {
      if (st.ended) return;
      st.ended = true;
      ['poll', 'msgPoll', 'sigPoll', 'friendPoll', 'relPoll', 'anaRAF', 'pkTick'].forEach(k => { if (st[k]) { clearInterval(st[k]); st[k] = null; } });
      try { vrRelayStop(); } catch (e) { }
      try { if (vrBlobUrl) { URL.revokeObjectURL(vrBlobUrl); vrBlobUrl = null; } } catch (e) { }
      vrAudioQ.length = 0; st.fxQ.length = 0;
      if (st.gsT) clearTimeout(st.gsT);
      if (st.fxT) clearTimeout(st.fxT);
      if (st.fxEl) st.fxEl.remove();
      try { vrDestroyYt(); } catch (e) { }
      try { vrDestroyPrewarm(); } catch (e) { }
      try { if (st.anaCtx) st.anaCtx.close(); } catch (e) { }
      try { if (st.ac) st.ac.close(); } catch (e) { }
      window.myMicEnabled = false;
      Object.keys(window.rtcPeers).forEach(p => vrClosePeer(p));
      try { SOC.zego.voiceUnpublish(); if (SOC.zego.voiceIn(st.roomId)) SOC.zego.leave(); } catch (e) { }
      try { vrEngineReset(); } catch (e) { }
      ['pointerup', 'touchend', 'click', 'keydown'].forEach(ev => document.removeEventListener(ev, vrGesture, true));
      document.removeEventListener('visibilitychange', vrVisible);
      window.removeEventListener('pagehide', vrLeaveBeacon);
      window.removeEventListener('resize', vrLayout); if (st.hT) clearTimeout(st.hT);
      vrLeaveBeacon();
      try { document.body.classList.remove('vr-active'); } catch (e) { }
      ov.remove();
      SOC.refreshVoiceStrip();
    }

    function paintMic() {
      const b = q('vrMic'), seated = st.mySeat >= 1 && st.mySeat <= VR_SEATS;
      const sig = [seated, window.myMicEnabled, st.myMicLocked, st.handOn].join();
      if (sig === st.micSig) return; st.micSig = sig;
      if (seated) { b.style.display = ''; b.classList.toggle('on', !!window.myMicEnabled); b.innerHTML = st.myMicLocked ? VRI.lock : (window.myMicEnabled ? VRI.mic : VRI.micOff); b.title = st.myMicLocked ? 'مايكك مقفول من صاحب الغرفة أو المشرفين' : (window.myMicEnabled ? 'المايك مفتوح — اضغط للكتم' : 'المايك مغلق — اضغط للتحدث'); b.setAttribute('aria-label', b.title); }
      else b.style.display = 'none';
      const h = q('vrHand');
      if (!seated) { h.style.display = ''; h.classList.toggle('on', !!st.handOn); h.title = st.handOn ? 'إنزال اليد' : 'طلب مايك (رفع اليد)'; }
      else h.style.display = 'none';
    }
    const vrAv = s => userAvatarHTML(s.avatar_fid, esc(String(s.name || '؟').trim().charAt(0) || '؟'));
    function seatHTML(i) {
      const s = (st.seats || []).find(x => num0(x.seat) === i);
      if (!s) return `<div class="vr-seat empty" data-seat="${i}" role="button" aria-label="المقعد ${i}"><span class="vr-num">${i}</span><div class="vr-av">${VRI.plus}</div><span class="vr-join">اجلس</span></div>`;
      const mine = isMe(s.phone), on = mine ? !!window.myMicEnabled : !!num0(s.mic_on);
      const cls = 'vr-seat' + (mine ? ' me' : '') + (on ? ' speak' : '');
      return `<div class="${cls}" data-seat="${i}" data-ph="${esc(s.phone)}" role="button">` +
        `<span class="vr-num">${i}</span>` +
        `<div class="vr-av">${vrAv(s)}` + (st.pk ? '<span class="vr-mood"></span>' : '') +
        (num0(s.is_host) ? `<span class="vr-tag crown">${VRI.crown}</span>` : ((num0(s.is_coh) || num0(s.is_mod)) ? `<span class="vr-tag coh">${VRI.shield}</span>` : '')) +
        (num0(s.hand) ? `<span class="vr-hand">${VRI.hand}</span>` : '') +
        (num0(s.yt_ctrl) ? `<span class="vr-ytbadge" title="يملك إذن التحكم في YouTube">${VR_YT_LOGO(20)}</span>` : '') +
        `<span class="vr-micbadge${on ? '' : ' off'}">${num0(s.mic_locked) ? VRI.lock : (on ? VRI.mic : VRI.micOff)}</span>` +
        `</div><div class="vr-nm">${esc(mine ? 'أنا' : (s.name || 'مستخدم'))}</div></div>`;
    }
    const TEAM_AR = { blue: 'الفريق الأزرق', red: 'الفريق الأحمر' };
    const teamOf = n => n >= 1 && n <= 4 ? 'blue' : (n >= 5 && n <= 8 ? 'red' : null);
    const pkLive = () => !!(st.pk && num0(st.pk.live));
    function paintSeats() {
      const grid = q('vrSeats');
      const sig = JSON.stringify([st.seats, st.pk && st.pk.id, st.pk && st.pk.winner, !!window.myMicEnabled, (st.room || {}).viewers]);
      if (sig !== st.seatSig) {
        st.seatSig = sig;
        grid.classList.toggle('split', !!st.pk);
        if (st.pk) {
          grid.innerHTML = ['blue', 'red'].map(tm => `<div class="vr-team ${tm}${st.pk.winner === tm ? ' win' : ''}"><h5>${st.pk.winner === tm ? VRART.svg('cup', 18) : ''}${TEAM_AR[tm]}</h5>` +
            `<div class="vr-team-g">${[1, 2, 3, 4].map(i => seatHTML(tm === 'blue' ? i : i + 4)).join('')}</div>` +
            `<button type="button" class="vr-cheer" data-cheer="${tm}" ${pkLive() ? '' : 'disabled'}>أنا معكم <span>0</span></button>` +
            (pkLive() ? `<button type="button" class="vr-tsup" data-sup="${tm}">${VRART.svg('box', 18)} ادعم الفريق</button>` : '') + `</div>`).join('');
          grid.querySelectorAll('[data-cheer]').forEach(b => b.onclick = () => pkCheer(b.dataset.cheer, b));
          grid.querySelectorAll('[data-sup]').forEach(b => b.onclick = () => openGifts({ team: b.dataset.sup }));
        } else { let html = ''; for (let i = 1; i <= VR_SEATS; i++) html += seatHTML(i); grid.innerHTML = html; }
        grid.querySelectorAll('[data-seat]').forEach(c => c.onclick = () => onSeatClick(Number(c.dataset.seat), c.dataset.ph || ''));
        const listeners = (st.seats || []).filter(s => num0(s.seat) > VR_SEATS);
        const online = num0((st.room || {}).online), viewers = num0((st.room || {}).viewers);
        q('vrCount').innerHTML = `${VRI.users} ${online} حاضر · ${VRI.eye}${viewers}`;
        const present = (st.seats || []).filter(s => s.phone);
        q('vrViewStack').innerHTML = present.slice(0, 4).map(s => `<span title="${esc(isMe(s.phone) ? 'أنا' : (s.name || 'مستخدم'))}" data-ph="${esc(s.phone)}" style="cursor:pointer">${vrAv(s)}</span>`).join('');
        q('vrListeners').innerHTML = listeners.length
          ? 'المستمعون: ' + listeners.map(s => { const mod = num0(s.is_coh) || num0(s.is_mod); return `<span class="vr-lchip${mod ? ' mod' : ''}" data-ph="${esc(s.phone)}" style="cursor:pointer">${vrAv(s)} ${esc(isMe(s.phone) ? 'أنا' : (s.name || 'مستخدم'))}${mod ? VRI.shield : ''}${num0(s.yt_ctrl) ? VR_YT_LOGO(16) : ''}${num0(s.hand) ? VRI.hand : ''}</span>`; }).join('')
          : '';
        q('vrViewStack').querySelectorAll('[data-ph]').forEach(c => c.onclick = () => vrOpenMember(c.dataset.ph));
        q('vrListeners').querySelectorAll('[data-ph]').forEach(c => c.onclick = () => vrOpenMember(c.dataset.ph));
      }
      paintMic(); paintPk(); vrLayout();
    }
    // ===== تحدي 50/50 داخل الغرفة =====
    function pkSet(pk) {
      const prev = st.pk;
      st.pk = pk || null;
      if (st.pk) {
        if (prev && prev.id === st.pk.id && st.pkSeen) ['blue', 'red'].forEach(tm => {
          const diff = num0(st.pk[tm + '_hearts']) - num0(st.hSeen[tm]);
          if (diff > 0) { hype(diff); for (let i = 0; i < Math.min(diff, 8); i++) setTimeout(() => flyHeart(tm), i * 110); }
        });
        ['blue', 'red'].forEach(tm => { st.hSeen[tm] = num0(st.pk[tm + '_hearts']); const pend = (st.hPend[tm] || 0) + (st.hFly[tm] || 0); st.pk[tm + '_hearts'] = st.hSeen[tm] + pend; st.pk[tm] = num0(st.pk[tm]) + pend; });
      }
      if (st.pk) st.pkEnd = Date.now() + num0(st.pk.left_ms);
      if (st.pkSeen) {
        if (pkLive() && (!prev || prev.id !== st.pk.id)) VRSFX.play('battle');
        else if (st.pk && !pkLive() && prev && prev.id === st.pk.id && num0(prev.live)) { VRSFX.play('fanfare'); if (st.pk.winner !== 'draw') setTimeout(() => { if (!st.ended) VRSFX.play('r_laugh'); }, 1800); }
      }
      st.pkSeen = true;
      if (pkLive() && !st.pkTick) st.pkTick = setInterval(paintPkTime, 500);
      if (!pkLive() && st.pkTick) { clearInterval(st.pkTick); st.pkTick = null; }
    }
    // 😂😢 اللحظات الحاسمة: ضحك للمتصدّر/الفائز وبكاء للمتأخر/الخاسر
    function paintMood() {
      const p = st.pk; let lead = null;
      if (p && !pkLive()) lead = p.winner === 'draw' ? null : p.winner;
      else if (p && st.pkEnd - Date.now() <= 10000 && num0(p.blue) !== num0(p.red)) lead = num0(p.blue) > num0(p.red) ? 'blue' : 'red';
      q('vrSeats').querySelectorAll('.vr-team').forEach(t => {
        const tm = t.classList.contains('blue') ? 'blue' : 'red', mood = !lead ? '' : (tm === lead ? 'laugh' : 'cry');
        if ((t.dataset.mood || '') === mood) return;
        t.dataset.mood = mood; t.classList.toggle('laugh', mood === 'laugh'); t.classList.toggle('cry', mood === 'cry');
        let h = '';
        if (mood) {
          h = VRART.svg(mood === 'laugh' ? 'r_laugh' : 'r_cry', 24);
          for (let i = 0; i < (mood === 'laugh' ? 8 : 4); i++) {
            const a = i / 8 * 6.283;
            h += mood === 'laugh' ? `<i style="--x:${Math.round(Math.cos(a) * 36)}px;--y:${Math.round(Math.sin(a) * 36)}px;--dl:${-(i * .17).toFixed(2)}s;--pc:${['#ffd34d', '#ff6fb5', '#7fe3ff', '#7dffb0'][i % 4]}"></i>` : `<i style="--l:${i % 2 ? 61 : 21}%;--dl:${-(i * .28).toFixed(2)}s"></i>`;
          }
        }
        t.querySelectorAll('.vr-mood').forEach(m => m.innerHTML = h);
      });
    }
    // ❤️💙 قلوب الدعم السريعة
    st.hSeen = {}; st.hPend = { blue: 0, red: 0 }; st.hFly = { blue: 0, red: 0 }; st.hypeV = 0;
    function hype(n) { st.hypeV = Math.min(100, st.hypeV + n * 4); const b = q('vrHype'); if (b) b.style.width = st.hypeV + '%'; }
    function flyHeart(tm) {
      if (st.ended || ov.querySelectorAll('.vr-hfly').length > 30) return;
      const src = q('vrHeart').getBoundingClientRect(), box = q('vrSeats').querySelector('.vr-team.' + tm); if (!box || !src.width) return;
      const r = box.getBoundingClientRect(), mid = ov.querySelector('.vr-mid').getBoundingClientRect();
      const x0 = src.left + src.width / 2 - 14, y0 = src.top - 10;
      const x1 = r.left + r.width * (.2 + Math.random() * .6) - 14, y1 = Math.min(mid.bottom - 40, Math.max(mid.top + 10, r.top + r.height * (.25 + Math.random() * .5)));
      const el = document.createElement('div'); el.className = 'vr-hfly'; el.innerHTML = VRART.svg('h' + tm, 28); ov.appendChild(el);
      if (!el.animate) { el.remove(); return; }
      const sw = (Math.random() - .5) * 120, rot = (Math.random() - .5) * 50;
      el.animate([
        { transform: `translate(${x0}px,${y0}px) scale(.4)`, opacity: 0 },
        { transform: `translate(${x0 + (x1 - x0) * .3 + sw}px,${y0 + (y1 - y0) * .35}px) scale(1.15) rotate(${rot}deg)`, opacity: 1, offset: .3 },
        { transform: `translate(${x0 + (x1 - x0) * .75 - sw * .4}px,${y0 + (y1 - y0) * .75}px) scale(1) rotate(${-rot}deg)`, opacity: 1, offset: .7 },
        { transform: `translate(${x1}px,${y1}px) scale(1.5)`, opacity: 0 }
      ], { duration: 1300 + Math.random() * 500, easing: 'ease-out' }).onfinish = () => el.remove();
    }
    function heartTeam(tm) {
      st.hTeam = tm; const b = q('vrHeart'); b.className = 'vr-hbtn ' + tm; b.innerHTML = VRART.svg('h' + tm, 26);
      b.title = 'إرسال قلوب الدعم إلى ' + TEAM_AR[tm]; b.setAttribute('aria-label', b.title);
    }
    function tapHeart() {
      if (!pkLive()) return;
      const tm = st.hTeam; flyHeart(tm); hype(1); VRSFX.play('heart');
      if (st.hCap === st.pk.id) return;
      st.hPend[tm] = Math.min(20, st.hPend[tm] + 1); st.pk[tm]++; st.pk[tm + '_hearts'] = num0(st.pk[tm + '_hearts']) + 1;
      st.pkVer = (st.pkVer || 0) + 1; paintPk();
      if (!st.hT) st.hT = setTimeout(flushHearts, 900);
    }
    async function flushHearts() {
      st.hT = null; if (st.ended || !pkLive()) { st.hPend = { blue: 0, red: 0 }; return; }
      for (const tm of ['blue', 'red']) {
        const n = st.hPend[tm]; if (!n) continue;
        st.hPend[tm] = 0; st.hFly[tm] = n; st.pkVer++;
        try {
          const d = await pkApi({ action: 'hearts', team: tm, n });
          st.hFly[tm] = 0; st.pkVer++;
          if (d.team_pk) st.hSeen[tm] = num0(st.hSeen[tm]) + num0(d.added);
          if (d.capped && d.team_pk && st.hCap !== d.team_pk.id) { st.hCap = d.team_pk.id; toast('بلغت الحد الأقصى لنقاط القلوب في هذا التحدي'); }
          if (!st.cheering) pkSet(d.team_pk);
        } catch (e) { st.hFly[tm] = 0; st.pkVer++; }
        paintPk();
      }
    }
    function paintPkTime() {
      const el = q('vrPkTime'); if (!el || !st.pk) return;
      paintMood();
      if (st.hypeV > 0 && Date.now() - (st.hypeAt || 0) > 450) { st.hypeAt = Date.now(); st.hypeV = Math.max(0, st.hypeV - 1.5); q('vrHype').style.width = st.hypeV + '%'; }
      if (!pkLive()) { el.classList.remove('hot'); el.textContent = st.pk.winner === 'draw' ? 'تعادل' : 'فاز ' + TEAM_AR[st.pk.winner]; return; }
      const s = Math.max(0, Math.ceil((st.pkEnd - Date.now()) / 1000));
      el.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
      el.classList.toggle('hot', s <= 10);
      if (!s && !st.pkEnding) { st.pkEnding = true; setTimeout(() => { st.pkEnding = false; vrPollOnce(); }, 400); }
    }
    function paintPk() {
      const box = q('vrPkBox'), p = st.pk;
      box.classList.toggle('on', !!p); q('vrPkBtn').classList.toggle('on', pkLive()); ov.classList.toggle('pkon', pkLive());
      try { VRSFX.lockRx(pkLive()); } catch (e) { }
      const rxb = q('vrRxCtl');
      if (rxb) {
        rxb.style.display = st.canCtl ? '' : 'none';
        rxb.disabled = pkLive();
        rxb.title = pkLive() ? 'صوت المؤثرات مقفل أثناء تحدي 50/50' : 'التحكم في صوت المؤثرات التفاعلية';
        const lab = rxb.querySelector('span');
        if (lab) lab.textContent = pkLive() ? 'مقفلة' : (VRSFX.rx() <= 0 ? 'كتم الصوت' : 'المؤثرات');
      }
      if (!p) return;
      if (st.hFor !== p.id) { st.hFor = p.id; heartTeam(p.my_team || teamOf(st.mySeat) || 'red'); }
      q('vrHb').textContent = num0(p.blue_hearts); q('vrHr').textContent = num0(p.red_hearts);
      const b = num0(p.blue), r = num0(p.red), pct = (b + r) ? Math.min(90, Math.max(10, b / (b + r) * 100)) : 50;
      q('vrPkB').style.width = pct + '%';
      q('vrPkBs').textContent = b.toLocaleString('en'); q('vrPkRs').textContent = r.toLocaleString('en');
      q('vrSeats').querySelectorAll('[data-cheer]').forEach(c => { const tm = c.dataset.cheer; c.querySelector('span').textContent = num0(p[tm + '_fans']); c.classList.toggle('on', p.my_team === tm); });
      paintPkTime();
    }
    const pkApi = o => api('voice/team-pk', { json: Object.assign({ room_id: st.roomId, phone: st.me }, o) });
    async function pkCheer(tm, btn) {
      if (!pkLive() || st.cheering || st.pk.my_team === tm) return;
      const old = Object.assign({}, st.pk), pts = num0(st.pk.cheer_pts);
      st.cheering = true; st.pkVer = (st.pkVer || 0) + 1;
      heartTeam(tm);
      if (old.my_team) { st.pk[old.my_team + '_fans']--; st.pk[old.my_team] -= pts; }
      st.pk[tm + '_fans']++; st.pk[tm] += pts; st.pk.my_team = tm;
      paintPk(); btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); VRSFX.play('cheer');
      try { const d = await pkApi({ action: 'cheer', team: tm }); pkSet(d.team_pk); }
      catch (e) { st.pk = old; toast(e.message || 'تعذّر التشجيع'); }
      st.cheering = false; st.pkVer++; paintSeats();
    }
    function openPk() {
      const can = st.canCtl || st.isCoh;
      const hero = `<div class="vr-pkhero"><div class="vs"><span style="color:#7cb8ff">الفريق الأزرق</span>${VRART.svg('pk', 64)}<span style="color:#ff8a95">الفريق الأحمر</span></div>المقاعد 1–4 للفريق الأزرق والمقاعد 5–8 للفريق الأحمر.<br>كل هدية تُرسل لأحد الفريقين ترفع قوته وتُقسَّم مجوهراتها بالتساوي على أعضائه، وكل مشجّع يضغط «أنا معكم» يضيف 10 نقاط، وكل قلب دعم يضيف نقطة.</div>`;
      let body = hero;
      if (pkLive()) body += `<div style="display:flex;gap:8px;margin-top:12px"><button class="vr-btn" style="flex:1;justify-content:center" data-s="blue">ادعم الأزرق</button><button class="vr-btn" style="flex:1;justify-content:center" data-s="red">ادعم الأحمر</button></div>` + (can ? `<button class="soc-mini no" id="pkStop" style="width:100%;margin-top:10px">إنهاء التحدي الآن</button>` : '');
      else if (can) body += `<div class="vr-pkpick">${[1, 3, 5, 10, 15].map(m => `<button type="button" data-m="${m}" class="${m === 5 ? 'on' : ''}">${m} د</button>`).join('')}</div><button class="vr-tool pk" id="pkGo" style="width:100%;height:48px">${VRART.svg('pk', 28)} ابدأ التحدي</button>`;
      else body += `<div class="vr-pkhero" style="margin-top:12px;color:#f5d76e">يبدأ صاحب الغرفة أو أحد المشرفين التحدي، وعندها يمكنك الانضمام أو التشجيع.</div>`;
      const sx = sheet('تحدي 50/50 (PK Battle)', body);
      let mins = 5;
      sx.body.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { mins = Number(b.dataset.m); sx.body.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', x === b)); });
      sx.body.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { sx.close(); openGifts({ team: b.dataset.s }); });
      const run = async (btn, o) => { btn.disabled = true; try { st.pkVer = (st.pkVer || 0) + 1; const d = await pkApi(o); st.pkVer++; pkSet(d.team_pk); paintSeats(); sx.close(); msgPollOnce(); } catch (e) { btn.disabled = false; toast(e.message); } };
      const go = sx.body.querySelector('#pkGo'); if (go) go.onclick = () => run(go, { action: 'start', minutes: mins });
      const sp = sx.body.querySelector('#pkStop'); if (sp) sp.onclick = () => run(sp, { action: 'stop' });
    }
    // 👤 فتح بطاقة عضو من قائمة الحاضرين/المستمعين
    function vrOpenMember(phone) {
      if (!phone || isMe(phone)) return;
      const t = (st.seats || []).find(x => String(x.phone) === String(phone)) || { name: '', avatar_fid: null, mic_locked: 0 };
      vrSeatCard(num0(t.seat), phone, t);
    }
    function vrRoleOf(s) {
      if (num0(s && s.is_host)) return 'صاحب الغرفة';
      if (num0(s && s.seat) >= 1 && num0(s.seat) <= VR_SEATS) return 'في مقعد';
      return 'مستمع';
    }
    function vrPeopleSheet() {
      const rows = (st.seats || []).filter(s => s && s.phone).slice().sort((a, b) => {
        const rank = s => num0(s.is_host) ? 0 : (num0(s.seat) >= 1 && num0(s.seat) <= VR_SEATS ? 1 : 2);
        return rank(a) - rank(b) || num0(a.seat) - num0(b.seat);
      });
      const body = rows.length
        ? `<div class="vr-plist">${rows.map(s => `<button type="button" class="vr-prow" data-ph="${esc(s.phone)}"><span class="av">${vrAv(s)}</span><span><b>${esc(isMe(s.phone) ? 'أنا' : (s.name || 'مستخدم'))}</b><small>${vrRoleOf(s)}</small></span></button>`).join('')}</div>`
        : '<div class="soc-empty">لا أحد في الغرفة الآن</div>';
      const sx = sheet('المتواجدون في الغرفة الآن', body);
      sx.ov.classList.add('vr-people');
      sx.body.querySelectorAll('[data-ph]').forEach(b => {
        b.onclick = () => {
          const ph = b.dataset.ph;
          sx.close();
          if (isMe(ph)) { try { SOC.openProfile(); } catch (e) { } return; }
          vrOpenMember(ph);
        };
      });
    }
    // 🗂️ بطاقة الحساب المصغّرة عند الضغط على أي شخص في المقعد (صورة + اسم + شارة + إضافة صديق/هدية + أدوات الإدارة للمضيف/المشرفين)
    function vrSeatCard(seat, phone, t) {
      if (!phone || isMe(phone)) return;
      t = t || {};
      const nm = t.name || 'مستخدم';
      const badge = num0(t.is_host) ? '👑 صاحب الغرفة' : num0(t.is_coh) ? '🛡️ مشرف مساعد' : num0(t.is_mod) ? '🛡️ مشرف' : '';
      const seatedT = seat >= 1 && seat <= VR_SEATS, granted = num0(t.yt_ctrl);
      const grant = (st.isOwner && (granted || seatedT || num0(t.is_coh) || num0(t.is_mod))) ? `<button type="button" class="vr-grant${granted ? ' rev' : ''}" id="vscYt">${VR_YT_LOGO(28)}${granted ? 'سحب إذن التحكم في YouTube' : 'منح إذن التحكم في YouTube'}</button>` : '';
      const mgmt = ((st.canCtl || (st.isCoh && !num0(t.is_coh))) && !num0(t.is_host) && seat) ? `
        <div style="font-weight:800;color:#f5d76e;font-size:13px;margin:10px 0 6px">🛠️ إدارة العضو</div>
        <button class="soc-prime" type="button" id="vscMute">${num0(t.mic_locked) ? '🔊 إلغاء كتم المايك' : '🎙️ كتم مايك العضو'}</button>
        ${seatedT ? '<button class="soc-mini no" type="button" id="vscUnseat" style="margin-top:8px;width:100%">⬇️ إنزال من المقعد</button>' : ''}
        <button class="soc-mini no" type="button" id="vscKick" style="margin-top:8px;width:100%">🚫 حظر من الغرفة</button>
        ${st.canCtl ? `<button class="soc-mini" type="button" id="vscCoh" style="margin-top:8px;width:100%">${num0(t.is_coh) ? '❌ إزالة مشرف مساعد' : '🛡️ تعيين مشرف مساعد'}</button>` : ''}` : '';
      const s = sheet('👤 بطاقة العضو', `
        <div style="text-align:center;margin-bottom:10px">
          <div class="soc-u-av" style="width:80px;height:80px;font-size:38px;margin:0 auto">${userAvatarHTML(t.avatar_fid, '👤')}</div>
          <div style="font-weight:900;font-size:16px;color:#f5d76e;margin-top:8px">${esc(nm)}</div>
          ${badge ? `<div style="font-size:12px;color:#9aa8a0;margin-top:2px">${badge}</div>` : ''}
        </div>
        <div class="soc-u-act" style="justify-content:center;margin-bottom:8px">
          <button class="soc-mini" type="button" id="vscAdd">➕ إضافة صديق</button>
          <button class="soc-mini gift" type="button" id="vscGift">🎁 إرسال هدية</button>
          <button class="soc-mini ok" type="button" id="vscFile">👤 الملف الشخصي</button>
        </div>
        ${grant}${mgmt}`);
      const yb = s.body.querySelector('#vscYt');
      if (yb) yb.onclick = async () => { yb.disabled = true; try { await api('voice/seat', { json: { room_id: st.roomId, phone: st.me, action: 'yt', target_phone: phone, grant: granted ? 0 : 1 } }); toast(granted ? 'سُحب إذن التحكم في YouTube' : 'مُنح ' + nm + ' إذن التحكم في YouTube'); s.close(); vrPollOnce(); } catch (e) { yb.disabled = false; toast(e.message); } };
      const ab = s.body.querySelector('#vscAdd');
      if (ab) ab.onclick = async () => {
        try {
          const d = await api('friends/request', { json: { from_phone: st.me, to_phone: phone } });
          toast(d && d.status === 'friends' ? '✅ أصبحتما صديقين' : '📨 أُرسل طلب الإضافة'); ab.textContent = '⏳ تم الإرسال'; ab.disabled = true;
        } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإرسال')); }
      };
      const gb = s.body.querySelector('#vscGift'); if (gb) gb.onclick = () => { s.close(); openGifts({ phone: phone, name: nm, av: t.avatar_fid }); };
      const fb = s.body.querySelector('#vscFile'); if (fb) fb.onclick = () => { s.close(); try { SOC.openUserFile(phone); } catch (e) { } };
      const mb = s.body.querySelector('#vscMute');
      if (mb) mb.onclick = async () => { try { await api('voice/seat', { json: { room_id: st.roomId, phone: st.me, action: 'mute', seat: seat, target_phone: phone, mic_locked: num0(t.mic_locked) ? 0 : 1 } }); toast(num0(t.mic_locked) ? '🔊 أُلغي كتم المايك' : '🎙️ كُتم مايك العضو'); s.close(); vrPollOnce(); } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الكتم')); } };
      const ub = s.body.querySelector('#vscUnseat');
      if (ub) ub.onclick = async () => { try { await api('voice/seat', { json: { room_id: st.roomId, phone: st.me, action: 'unseat', seat: seat, target_phone: phone } }); toast('⬇️ أُنزل العضو من المقعد'); s.close(); vrPollOnce(); } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإنزال')); } };
      const kb = s.body.querySelector('#vscKick');
      if (kb) kb.onclick = async () => {
        try { await api('voice/ban', { json: { room_id: st.roomId, phone: st.me, seat: seat } }); toast('🚫 حُظر من الغرفة'); s.close(); vrPollOnce(); }
        catch (e) {
          try { await api('voice/seat', { json: { room_id: st.roomId, phone: st.me, action: 'kick', seat: seat, target_phone: phone } }); toast('🚫 طُرد من الغرفة'); s.close(); vrPollOnce(); }
          catch (e2) { toast('⚠️ ' + (e2.message || 'تعذّر الحظر')); }
        }
      };
      const cb = s.body.querySelector('#vscCoh');
      if (cb) cb.onclick = async () => { try { await api('voice/seat', { json: { room_id: st.roomId, phone: st.me, action: 'coh', seat: seat, target_phone: phone, is_coh: num0(t.is_coh) ? 0 : 1 } }); s.close(); vrPollOnce(); } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر')); } };
    }
    async function onSeatClick(seat, phone) {
      if (phone && !isMe(phone)) {   // 👤 الضغط على عضو جالس → بطاقة حسابه المصغّرة (إضافة صديق/هدية/أدوات الإدارة)
        const t = (st.seats || []).find(x => num0(x.seat) === seat) || { name: '', avatar_fid: null, mic_locked: 0 };
        vrSeatCard(seat, phone, t);
        return;
      }
      if (!phone) {   // مقعد فارغ → اجلس فيه
        try { await api('voice/seat', { json: { room_id: st.roomId, phone: st.me, action: 'move', seat: seat } }); vrPollOnce(); }
        catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الجلوس')); }
      } else if (isMe(phone) && seat === st.mySeat) {
        const sx = sheet('مقعدي رقم ' + seat, `<div class="vr-hall"><button class="vr-new" id="myMic">${window.myMicEnabled ? VRI.micOff + ' كتم المايك' : VRI.mic + ' فتح المايك'}</button><button class="soc-mini" id="myDown" style="width:100%">النزول إلى المستمعين</button></div>`);
        sx.body.querySelector('#myMic').onclick = () => { sx.close(); window.myMicEnabled ? vrMicDisable() : vrMicEnable(); };
        sx.body.querySelector('#myDown').onclick = async () => { sx.close(); vrMicRelease(); try { await api('voice/seat', { json: { room_id: st.roomId, phone: st.me, action: 'unseat', target_phone: st.me } }); vrPollOnce(); } catch (e) { toast(e.message); } };
      }
    }
    // ===== 🎬 YouTube Watch Party: الخادم هو المرجع الوحيد للتوقيت، وكل الأجهزة تتبعه =====
    const yt = { playing: 0, base: 0, at: 0, rev: 0, busy: 0, local: 0, unmuted: false, needTap: false, tryAt: 0, seekAt: 0, dragging: false, pulling: false, gen: 0 };
    const ytNow = () => yt.base + (yt.playing ? (Date.now() - yt.at) / 1000 : 0);
    const ytFmt = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? h + ':' + String(m).padStart(2, '0') + ':' + x : m + ':' + x; };
    const ytCall = (fn, ...a) => { try { const p = st.ytPlayer; return p && st.ytReady && p[fn] ? p[fn](...a) : undefined; } catch (e) { } };
    const ytDur = () => { const d = ytCall('getDuration') || 0, v = ytCall('getVideoData') || {}; return v.isLive ? 0 : d; };
    function ytTake(playing, time, rev, vol) {
      if (yt.busy || (rev && rev < yt.rev)) return;
      yt.playing = playing ? 1 : 0; yt.base = Number(time) || 0; yt.at = Date.now(); yt.rev = rev || yt.rev;
      if (vol != null && !yt.volDrag) { st.ytVolume = Number(vol); const v = q('vrYtVol'); if (v) { v.value = st.ytVolume; q('vrYtVolN').textContent = Math.round(st.ytVolume) + '%'; } }
      ytApplyVolume(); ytMatch();
    }
    function vrDestroyYt() {
      yt.gen++;
      try { if (st.ytPlayer && st.ytPlayer.destroy) st.ytPlayer.destroy(); } catch (e) { }
      st.ytPlayer = null; st.ytVideoId = null; st.ytReady = false; st.ytVolApplied = -1;
      yt.unmuted = false; yt.needTap = false; yt.tryAt = 0; yt.seekAt = 0; yt.err = false;
      if (st.ytPoll) { clearInterval(st.ytPoll); st.ytPoll = null; }
    }
    async function vrMountYt(vid) {
      vrDestroyYt(); vrDestroyPrewarm();
      st.ytVideoId = vid; const gen = yt.gen;
      const YT = await loadYTApi();
      if (st.ended || gen !== yt.gen || !q('ytRoomPlayer')) return;
      st.ytPlayer = new YT.Player('ytRoomPlayer', {
        videoId: vid, width: '100%', height: '100%',
        playerVars: { rel: 0, playsinline: 1, modestbranding: 1, autoplay: 1, mute: 1, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, start: Math.floor(ytNow()), origin: location.origin },
        events: {
          onReady: () => { if (gen !== yt.gen) return; st.ytReady = true; ytCall('mute'); ytApplyVolume(true); ytCall('playVideo'); },
          onStateChange: ev => {
            if (gen !== yt.gen || !st.ytReady) return;
            if (ev.data === 1) {
              if (!yt.playing) { ytMatch(); return; }
              if (!yt.unmuted && !yt.needTap) ytUnmute(false);
              ytMatch();
            } else if (ev.data === 2 && yt.playing && yt.tryAt && Date.now() - yt.tryAt < 4000) {
              // المتصفح أوقف الفيديو عند فكّ الكتم → نكمل مكتوماً وننتظر أول لمسة
              yt.unmuted = false; yt.needTap = true; yt.tryAt = 0;
              ytCall('mute'); ytCall('playVideo'); ytSoundBtn(true);
            }
          },
          onAutoplayBlocked: () => { if (gen === yt.gen) { yt.needTap = true; ytSoundBtn(true); } },
          onError: () => { if (gen !== yt.gen) return; yt.err = true; const e = q('vrYtErr'); if (e) { e.textContent = st.ytCanPlay ? 'هذا الفيديو لا يسمح صاحبه بتشغيله خارج يوتيوب. اختر فيديو آخر.' : 'تعذّر تشغيل هذا الفيديو. بانتظار اختيار فيديو آخر.'; e.classList.add('on'); } }
        }
      });
      st.ytPoll = setInterval(ytPullOnce, 1500);
    }
    function ytSoundBtn(on) { const b = q('vrYtSound'); if (b) b.classList.toggle('on', !!on); }
    function ytUnmute(byUser) {
      if (!st.ytReady || yt.err) return;
      const act = navigator.userActivation;
      if (!byUser && act && !act.hasBeenActive) { yt.needTap = true; ytSoundBtn(true); return; }
      yt.unmuted = true; yt.needTap = false; yt.tryAt = Date.now();
      ytCall('unMute'); ytApplyVolume(true); ytSoundBtn(false);
      if (byUser && yt.playing && ytCall('getPlayerState') !== 1) ytCall('playVideo');
    }
    // 🔉 خفض صوت الفيديو تلقائياً أثناء كلام أي متحدث
    function ytApplyVolume(force) {
      if (!st.ytReady) return;
      const base = Math.max(0, Math.min(100, Math.round(Number(st.ytVolume))));
      const target = st.ytDuck ? Math.round(base * 0.2) : base;
      q('vrStage').classList.toggle('duck', !!st.ytDuck);
      if (!force && target === st.ytVolApplied) return;
      st.ytVolApplied = target; ytCall('setVolume', target);
    }
    function ytMatch(force) {
      if (!st.ytReady || yt.err) return;
      const s = ytCall('getPlayerState'), cur = ytCall('getCurrentTime') || 0, dur = ytDur();
      let t = ytNow();
      const ended = dur > 0 && t >= dur - 0.5;
      if (ended) t = dur;
      const drift = Math.abs(cur - t);
      if (dur > 0 && !ended && (force ? drift > 0.4 : (drift > (yt.playing ? 1.5 : 0.6) && s !== 3 && Date.now() - yt.seekAt > 2500))) { yt.seekAt = Date.now(); ytCall('seekTo', t, true); }
      if (yt.playing && !ended) { if ((s !== 1 && s !== 3 && s !== 0) || (s === 0 && (force || (dur && t < dur - 5)))) ytCall('playVideo'); }
      else if (s === 1 || (force && s === 3)) ytCall('pauseVideo');
      ytPaintBar();
    }
    function ytPaintBar() {
      const tg = q('vrYtToggle'); if (!tg) return;
      const dur = ytDur(), t = dur ? Math.min(dur, ytNow()) : ytNow();
      const lbl = yt.playing && !(dur && t >= dur - 0.5) ? 'إيقاف' : 'تشغيل';
      if (tg.dataset.l !== lbl) { tg.dataset.l = lbl; tg.innerHTML = (lbl === 'إيقاف' ? VRI.pause : VRI.play) + lbl; }
      if (!yt.dragging) { const r = q('vrYtSeek'); r.max = Math.max(1, Math.floor(dur)); r.value = Math.floor(t); r.disabled = !dur; q('vrYtCur').textContent = dur ? ytFmt(t) : 'LIVE'; }
      q('vrYtDur').textContent = dur ? ytFmt(dur) : '';
    }
    async function ytPush(playing, time) {
      if (!st.ytCanPlay) return;
      const dur = ytDur(); time = Math.max(0, dur ? Math.min(time, Math.max(0, dur - 1)) : time);
      yt.playing = playing ? 1 : 0; yt.base = time; yt.at = Date.now();
      ytMatch(true);
      const my = ++yt.local; yt.busy = 1;
      try {
        const d = await api('voice/youtube-sync', { json: { room_id: st.roomId, phone: st.me, is_playing: yt.playing, current_time: time, volume: Math.round(st.ytVolume) } });
        if (my === yt.local) { yt.busy = 0; yt.rev = num0(d.updated_at); }
      } catch (e) { if (my === yt.local) yt.busy = 0; toast(e.message || 'تعذّر التحكم'); vrPollOnce(); }
    }
    async function ytPullOnce() {
      if (st.ended || yt.pulling) return;
      yt.pulling = true; const my = yt.local;
      try {
        const d = await api('voice/player?room_id=' + st.roomId);
        if (st.ended || !d || d.gone || my !== yt.local) return;
        if (d.youtube_id !== st.ytVideoId || (d.stage && d.stage !== 'youtube')) { vrPollOnce(); return; }
        ytTake(num0(d.is_playing), d.current_time, num0(d.updated_at), d.yt_volume);
      } catch (e) { } finally { yt.pulling = false; }
    }
    function paintStage() {
      const room = st.room || {}, can = !!st.ytCanPlay, box = q('vrStage');
      const vid = room.yt_video_id || room.youtube_id;
      const stage = (room.stage === 'youtube' && vid) ? 'youtube' : (room.stage === 'games' ? 'games' : 'none');
      const sig = stage === 'youtube' ? 'yt:' + vid : stage + (stage === 'games' ? can : '');
      q('vrYtBtn').classList.toggle('on', stage === 'youtube');
      if (st.stageSig !== sig) {
        st.stageSig = sig; vrDestroyYt();
        box.classList.toggle('hide', stage === 'none');
        if (stage === 'youtube') {
          box.innerHTML = `<div class="yta"><div id="ytRoomPlayer"></div><div class="vr-yt-veil"></div><div class="vr-yterr" id="vrYtErr"></div><span class="vr-ytduck">خفض تلقائي للصوت</span><button type="button" class="vr-btn vr-ytsound" id="vrYtSound">${VRI.sound} تشغيل صوت الفيديو</button></div>` +
            `<div class="vr-ytbar" id="vrYtBar"><div class="vr-ytseek"><span id="vrYtCur">0:00</span><input type="range" id="vrYtSeek" min="0" max="1" value="0" aria-label="موضع الفيديو"><span id="vrYtDur"></span></div>` +
            `<div class="vr-ytrow"><button type="button" class="vr-btn" id="vrYtBack" aria-label="ترجيع 10 ثوانٍ">${VRI.back} 10</button><button type="button" class="vr-btn main" id="vrYtToggle" dir="rtl"></button><button type="button" class="vr-btn" id="vrYtFwd" aria-label="تقديم 10 ثوانٍ">10 ${VRI.fwd}</button></div>` +
            `<button type="button" class="vr-btn" id="vrYtChange">${VR_YT_LOGO(20)} تغيير الفيديو</button><button type="button" class="vr-btn red" id="vrYtClose">إغلاق</button>` +
            `<label class="vr-ytvol">${VRI.sound}<input type="range" id="vrYtVol" min="0" max="100" value="${Math.round(st.ytVolume)}" aria-label="مستوى الصوت"><span id="vrYtVolN">${Math.round(st.ytVolume)}%</span></label></div>` +
            `<div class="vr-ytnote">${VR_YT_LOGO(18)}<span id="vrYtNote"></span></div>`;
          q('vrYtToggle').onclick = () => { const dur = ytDur(), t = ytNow(); if (dur && t >= dur - 0.5) ytPush(1, 0); else ytPush(!yt.playing, t); };
          q('vrYtBack').onclick = () => ytPush(yt.playing, ytNow() - 10);
          q('vrYtFwd').onclick = () => ytPush(yt.playing, ytNow() + 10);
          q('vrYtChange').onclick = ownerYtDialog;
          q('vrYtClose').onclick = () => api('voice/stage', { json: { room_id: st.roomId, phone: st.me, stage: 'none' } }).then(vrPollOnce).catch(e => toast(e.message));
          q('vrYtSound').onclick = () => ytUnmute(true);
          const sk = q('vrYtSeek');
          sk.oninput = () => { yt.dragging = true; q('vrYtCur').textContent = ytFmt(sk.value); };
          sk.onchange = () => { yt.dragging = false; ytPush(yt.playing, Number(sk.value)); };
          const v = q('vrYtVol');
          v.oninput = () => { yt.volDrag = true; st.ytVolume = num0(v.value); q('vrYtVolN').textContent = st.ytVolume + '%'; ytApplyVolume(); };
          v.onchange = () => { yt.volDrag = false; ytPush(yt.playing, ytNow()); };
          yt.volDrag = yt.dragging = false;
          ytPaintBar(); vrMountYt(vid);
        } else if (stage === 'games') {
          box.innerHTML = `<div class="ygrid">${Object.keys(GAMES).map(k => `<button type="button" data-lg="${k}">${VRI.game} <b>${esc(GAMES[k].name)}</b></button>`).join('')}</div>` +
            `<div class="vr-board" id="vrBoard"><div class="vr-cap" style="margin:0">🏆 لوحة نقاط الفائزين</div></div>` +
            (can ? `<div style="display:flex;gap:8px;padding:0 11px 11px"><button class="vr-btn" id="vrYtSwitch">${VRI.yt} عرض شاشة يوتيوب</button></div>` : '');
          box.querySelectorAll('[data-lg]').forEach(b => b.onclick = () => { SOC.enterPublicRoom(b.dataset.lg); });
          if (q('vrYtSwitch')) q('vrYtSwitch').onclick = ownerYtDialog;
          loadBoard();
        } else box.innerHTML = '';
      }
      box.classList.toggle('ctl', can);
      const n = q('vrYtNote');
      if (n) n.textContent = st.isOwner ? 'مشاهدة متزامنة — لمنح التحكم لعضو اضغط على صورته' : can ? 'لديك إذن التحكم في YouTube لكل الحاضرين' : 'مشاهدة متزامنة مع الجميع';
    }
    async function ownerYtDialog() {
      const room = st.room || {};
      if (!st.ytCanPlay) {
        if (room.stage === 'youtube' && (room.yt_video_id || room.youtube_id)) { q('vrStage').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
        sheet(`<span class="vr-i">${VR_YT_LOGO(28)} YouTube</span>`, `<div class="vr-pkhero">صاحب الغرفة ${room.owner_name ? '<b style="color:#f5d76e">' + esc(room.owner_name) + '</b> ' : ''}هو من يشغّل YouTube.<br>عندما يبدأ فيديو سيظهر عندك تلقائياً، ويمكنه منحك إذن التحكم بالضغط على صورتك.</div>`);
        return;
      }
      const sx = sheet(`<span class="vr-i">${VR_YT_LOGO(28)} YouTube</span>`, `
        <div style="display:flex;gap:8px"><input class="soc-field" id="oyQ" maxlength="120" type="search" enterkeyhint="search" placeholder="فيديو، فيلم، مباراة أو رابط…" style="flex:1;min-width:0;margin:0">
        <button class="soc-prime" id="oySearch" style="margin:0;width:auto;padding:0 16px;background:#e50914;color:#fff">بحث</button></div>
        <div class="oy-chips">${['مباريات مباشرة', 'ملخصات كرة القدم', 'أفلام عربية', 'وثائقي', 'موسيقى هادئة'].map(c => `<button type="button" class="vr-gr-chip" data-c="${c}">${c}</button>`).join('')}</div>
        <div id="oyResults" style="margin-top:10px;max-height:52vh;overflow:auto"></div>`);
      const inp = sx.body.querySelector('#oyQ'), box = sx.body.querySelector('#oyResults');
      let seq = 0, tm = null, sending = false;
      const note = t => { box.innerHTML = `<div style="font-size:12.5px;color:#aab6cc;padding:10px 2px">${esc(t)}</div>`; };
      const play = async id => {
        if (sending) return; sending = true;
        try { await api('voice/stage', { json: { room_id: st.roomId, phone: st.me, stage: 'youtube', youtube_id: id, restart: 1 } }); sx.close(); yt.rev = 0; await vrPollOnce(); }
        catch (e) { sending = false; toast(e.message); }
      };
      const run = async () => {
        clearTimeout(tm);
        const term = (inp.value || '').trim(); if (!term) return;
        const my = ++seq;
        if (/(youtu\.be|youtube\.com)\//i.test(term)) { play(term); return; }
        note('جارٍ البحث في يوتيوب…');
        let rows = [];
        try { rows = ((await api('youtube/search?q=' + encodeURIComponent(term))) || {}).results || []; }
        catch (e) { if (my === seq) note(e.message || 'تعذّر البحث'); return; }
        if (my !== seq) return;
        if (!rows.length) { note('لا نتائج — جرّب كلمات أخرى أو الصق رابط الفيديو.'); return; }
        box.innerHTML = rows.map(r => `<button type="button" class="oy-res" data-id="${esc(r.videoId)}" style="display:flex;gap:10px;align-items:center;width:100%;text-align:right;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);border-radius:12px;padding:6px;margin-bottom:7px;cursor:pointer;font-family:inherit;color:#e7eefc">
          <img src="${esc(r.thumbnail)}" alt="" style="width:112px;height:63px;object-fit:cover;border-radius:8px;flex:0 0 auto" onerror="this.style.visibility='hidden'">
          <span style="flex:1;min-width:0;font-size:12.5px;font-weight:700;line-height:1.5"><span style="overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">${esc(r.title || 'فيديو يوتيوب')}</span><em>${r.live ? '<i>مباشر</i> ' : ''}${esc([r.channel, r.duration].filter(Boolean).join(' · '))}</em></span></button>`).join('');
        box.querySelectorAll('[data-id]').forEach(b => b.onclick = () => play(b.dataset.id));
      };
      sx.body.querySelector('#oySearch').onclick = run;
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); run(); inp.blur(); } });
      inp.addEventListener('input', () => { clearTimeout(tm); const v = inp.value.trim(); if (v.length >= 3 && !/youtu/i.test(v)) tm = setTimeout(run, 800); });
      sx.body.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { inp.value = b.dataset.c; run(); });
      inp.value = 'ملخصات كرة القدم'; run(); inp.value = '';
    }
    async function loadBoard() {
      const b = document.getElementById('vrBoard'); if (!b) return;
      try {
        const d = await api('voice/msgs?tail=100&room_id=' + st.roomId + '&since=0&phone=' + encodeURIComponent(st.me));
        const rows = (d.messages || []).filter(m => m.kind === 'board').slice(-12).reverse();
        if (!rows.length) { b.innerHTML = '<div class="vr-cap" style="margin:0">🏆 لوحة نقاط الفائزين</div><div style="font-size:11.5px;color:#93a3b8">لا نتائج بعد — العبوا جولة ثم تُنشر النتائج هنا.</div>'; return; }
        b.innerHTML = '<div class="vr-cap" style="margin:0">🏆 لوحة نقاط الفائزين</div>' + rows.map(m => { let p = {}; try { p = JSON.parse(m.payload || '{}'); } catch (e) { } return `<div class="row">${esc(p.name || m.name || 'لاعب')} · ${esc((GAMES[p.game] && GAMES[p.game].name) || 'لعبة')}<b>${esc(p.score != null ? p.score : '🎉')}</b></div>`; }).join('');
      } catch (e) { }
    }

    // ===== 💎 الهدايا الفاخرة =====
    const giftTo = p => p.to_name || 'كل الجالسين';
    function giftFx(from, p) {
      if (st.fxQ.length > 6) st.fxQ.shift();
      st.fxQ.push({ from, p });
      if (!st.fxEl) giftFxNext();
    }
    function giftFxNext() {
      const it = st.fxQ.shift();
      if (!it || st.ended) { st.fxEl = null; return; }
      const p = it.p, m = VRART.meta(p.key), price = num0(p.price), lux = price >= 1000;
      if (p.key === SANTA.key) {
        if (p.team) hype(8);
        const sx = p.team ? `\u2066+${price.toLocaleString('en')}\u2069 نقطة قوة` + (num0(p.share) ? ` · ${num0(p.share)} مجوهرة لكل عضو` : '') : '';
        const se = st.fxEl = SANTA.show(document.body, it.from, giftTo(p), sx, VRSFX.ctx());
        st.fxT = setTimeout(() => { se.remove(); giftFxNext(); }, SANTA.ms);
        return;
      }
      let d = price >= 6000 ? 5600 : lux ? 4200 : 3000;
      if (st.fxQ.length > 2) d = Math.min(d, 2200);
      const el = document.createElement('div'); el.className = 'vr-fx' + (lux ? ' lux' : '');
      el.style.cssText = `--d:${d}ms;--c:${m.c};--a:vfx-${m.fx}`;
      const cols = ['#ffd34d', '#fff3b0', m.c, '#ff6fb5', '#7fe3ff'];
      let parts = '';
      for (let i = 0, n = lux ? 34 : 12; i < n; i++) { const a = Math.random() * 6.283, r = 110 + Math.random() * (lux ? 170 : 70); parts += `<i class="vr-fx-p" style="--x:${Math.round(Math.cos(a) * r)}px;--y:${Math.round(Math.sin(a) * r)}px;--dl:${(0.3 + Math.random() * 1.2).toFixed(2)}s;--pc:${cols[i % 5]}"></i>`; }
      if (p.team) hype(8);
      const ex = p.team ? `\u2066+${price.toLocaleString('en')}\u2069 نقطة قوة` + (num0(p.share) ? ` · ${num0(p.share)} مجوهرة لكل عضو` : '') : '';
      el.innerHTML = `<div class="vr-fx-st">${lux ? '<div class="vr-fx-rays"></div><div class="vr-fx-ring"></div><div class="vr-fx-ring two"></div>' : ''}<div class="vr-fx-glow"></div>${parts}<div class="vr-fx-art">${VRART.svg(p.key, 280)}</div></div>` +
        `<div class="vr-fx-cap"><div class="who"><b>${esc(it.from || 'عضو')}</b><i>أهدى إلى</i><b>${esc(giftTo(p))}</b></div><div class="what">${esc(p.name || 'هدية')}</div>${ex ? `<div class="ex">${ex}</div>` : ''}<div class="vr-sigrow"><span class="vr-royal">matene hamza</span></div></div>`;
      document.body.appendChild(el); st.fxEl = el;
      VRSFX.play(m.snd);
      st.fxT = setTimeout(() => { el.remove(); giftFxNext(); }, d);
    }
    function openGifts(pre) {
      pre = pre || {};
      const live = pkLive();
      const seated = (st.seats || []).filter(s => num0(s.seat) >= 1 && num0(s.seat) <= VR_SEATS);
      const opts = [];
      if (live) ['blue', 'red'].forEach(tm => { if (seated.some(s => teamOf(num0(s.seat)) === tm)) opts.push({ team: tm, name: TEAM_AR[tm] }); });
      else opts.push({ name: 'كل الجالسين' });
      seated.forEach(s => { if (!isMe(s.phone)) opts.push({ phone: s.phone, name: s.name || 'مستخدم', av: s.avatar_fid, side: live ? teamOf(num0(s.seat)) : null }); });
      if (pre.phone && !opts.some(o => o.phone === pre.phone)) opts.push({ phone: pre.phone, name: pre.name || 'مستخدم', av: pre.av });
      if (!opts.length) { toast('لا يوجد مستلِم متاح الآن'); return; }
      let pick = Math.max(0, opts.findIndex(o => (pre.team && o.team === pre.team) || (pre.phone && o.phone === pre.phone)));
      if (!pre.team && !pre.phone && live && st.pk.my_team) pick = Math.max(0, opts.findIndex(o => o.team === st.pk.my_team));
      let key = null, sending = false, bal = null;
      const sx = sheet(`<span class="vr-i">${VRART.svg('box', 28)} صندوق الهدايا الفاخرة</span>`, `
        <div class="vr-gb-head"><span class="vr-gb-bal">${VRART.svg('gem', 18)}<span id="gbBal">…</span><button type="button" id="gbTop">شحن</button></span><span class="vr-royal">matene hamza</span></div>
        <div class="vr-gr"><div class="vr-gr-top"><span class="vr-gr-av" id="vrGrAv"></span><div><div class="vr-gr-nm" id="vrGrNm"></div><small class="vr-gr-sub" id="vrGrSub"></small></div></div>
        <div class="vr-gr-chips">${opts.map((o, i) => `<button type="button" class="vr-gr-chip ${o.team || o.side || ''}" data-i="${i}">${o.phone ? vrAv({ avatar_fid: o.av, name: o.name }) : ''} ${esc(o.name)}</button>`).join('')}</div></div>
        <div class="vr-gb">${Object.keys(VRART.GIFTS).map(k => { const g = VRART.GIFTS[k]; if (k === SANTA.key) return SANTA.card('vr-gi', `<small>${VRART.svg('gem', 15)}${g.price}</small>`); return `<button type="button" class="vr-gi" data-k="${k}" style="--c:${g.c}">${g.price >= 3000 ? '<u>VIP</u>' : ''}${VRART.svg(k, 62)}<span>${g.name}</span><small>${VRART.svg('gem', 13)}${g.price.toLocaleString('en')}</small></button>`; }).join('')}</div>
        <button type="button" class="vr-gb-send" id="gbSend" disabled>اختر هدية</button>`);
      const g = id => sx.body.querySelector('#' + id);
      const paint = () => {
        const o = opts[pick], side = o.team || o.side;
        sx.body.querySelectorAll('[data-i]').forEach(c => c.classList.toggle('on', Number(c.dataset.i) === pick));
        g('vrGrAv').innerHTML = o.phone ? vrAv({ avatar_fid: o.av, name: o.name }) : VRART.svg(o.team ? 'pk' : 'box', 26);
        g('vrGrNm').textContent = o.name;
        g('vrGrSub').textContent = side ? `ترفع قوة ${TEAM_AR[side]} وتُقسَّم مجوهراتها بالتساوي على أعضائه` : o.phone ? 'هدية خاصة لهذا العضو' : 'تُقسَّم مجوهراتها على جميع الجالسين';
        const gf = key && VRART.GIFTS[key], short = gf && bal != null && bal < gf.price;
        g('gbSend').disabled = !gf || sending;
        g('gbSend').textContent = sending ? 'جارٍ الإرسال…' : !gf ? 'اختر هدية' : short ? 'الرصيد غير كافٍ — اشحن الآن' : `إرسال ${gf.name} · ${gf.price.toLocaleString('en')}`;
      };
      const top = () => { sx.close(); SOC.openTopup(); };
      g('gbTop').onclick = top;
      sx.body.querySelectorAll('[data-i]').forEach(c => c.onclick = () => { pick = Number(c.dataset.i); paint(); });
      sx.body.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { key = b.dataset.k; sx.body.querySelectorAll('[data-k]').forEach(x => x.classList.toggle('on', x === b)); paint(); });
      g('gbSend').onclick = async () => {
        if (!key || sending) return;
        if (bal != null && bal < VRART.GIFTS[key].price) { top(); return; }
        const o = opts[pick]; sending = true; paint();
        try {
          const d = await SOC.voiceMsgSend(st.roomId, 'gift', { gift_key: key, to_phone: o.phone, to_name: o.name, team: o.team });
          sx.close();
          if (d && d.id && d.payload) handleMsg({ id: d.id, kind: 'gift', name: ((st.seats.find(s => isMe(s.phone)) || {}).name) || SOC.name(), payload: d.payload });
          vrPollOnce();
        } catch (e) { sending = false; paint(); toast(e.message || 'تعذّر الإهداء'); }
      };
      paint();
      api('jewels/balance?phone=' + encodeURIComponent(st.me)).then(d => { bal = d.unlimited ? Infinity : num0(d.jewels); g('gbBal').textContent = d.unlimited ? '∞' : bal.toLocaleString('en'); paint(); }).catch(() => { g('gbBal').textContent = '—'; });
    }
    // 💬 عدّاد إشعارات الرسائل الخاصة في الشريط السفلي
    function paintRoomMsgBadge() {
      try {
        const b = q('vrMsgBdg'); if (!b) return;
        const n = ((FRIENDS.incoming || []).length) + num0(FRIENDS.unread) + ((FRIENDS.friends || []).reduce((s, f) => s + num0(f.unread), 0));
        b.textContent = n; b.classList.toggle('hide', !n);
      } catch (e) { }
    }

    // ===== التعليقات المضغوطة + مسار المؤثرات الجانبي =====
    function vrLastLine(html) {
      q('vrCLast').innerHTML = html;
      if (ov.classList.contains('compact') && !ov.classList.contains('copen') && st.msgInit) { st.cNew = (st.cNew || 0) + 1; q('vrCNew').textContent = st.cNew > 99 ? '99+' : st.cNew; }
    }
    function chatOpen(on) {
      ov.classList.toggle('copen', !!on);
      st.cNew = 0; q('vrCNew').textContent = '';
      vrLayout();
      logEl.scrollTop = logEl.scrollHeight;
    }
    // يحدد المنطقة الآمنة للمؤثرات بحيث لا تتقاطع أبداً مع شاشة يوتيوب أو ساحة التحدي
    function vrLayout() {
      if (st.ended) return;
      const mid = ov.querySelector('.vr-mid'), side = q('vrSide');
      const compact = String(st.stageSig || '').indexOf('yt:') === 0 || !!st.pk;
      if (compact !== ov.classList.contains('compact')) { ov.classList.toggle('compact', compact); if (!compact) ov.classList.remove('copen'); }
      const mr = mid.getBoundingClientRect(), orr = ov.getBoundingClientRect();
      ov.style.setProperty('--cb', Math.round(orr.bottom - q('vrCLine').getBoundingClientRect().top + 6) + 'px');
      const prot = [q('vrStage'), q('vrSeats')].filter(e => e.offsetParent !== null);
      const cs = getComputedStyle(mid);
      const leftGap = mr.left - orr.left + parseFloat(cs.paddingLeft) - (ov.classList.contains('lane') ? 40 : 0);
      let low = 0; prot.forEach(e => { low = Math.max(low, e.offsetTop + e.offsetHeight); });   // موضع ثابت داخل المحتوى
      const free = mr.height - low;
      const lane = leftGap < 56 && free < 120;
      if (lane !== ov.classList.contains('lane')) { ov.classList.toggle('lane', lane); low = 0; prot.forEach(e => { low = Math.max(low, e.offsetTop + e.offsetHeight); }); }
      let top = mr.top, h = mr.height;
      if (leftGap < 56 && !lane) { top = mr.top + low + 4; h = mr.bottom - top; }
      h = Math.max(0, Math.min(h, 260)); top = mr.bottom - h;
      side.style.top = Math.round(top - orr.top) + 'px'; side.style.height = Math.round(h) + 'px';
      st.sideH = h;
    }
    function sideReact(kind, who) {
      const k = ({ tada: 'cheer', wow: 'cheer', drum: 'clap', boom: 'whistle' })[kind] || kind;
      if (!VR_REACTS.some(r => r[0] === k) || document.hidden) return;
      const t = Date.now(); st.rxAt = st.rxAt || {};
      if (t - (st.rxAt[k] || 0) > 1200) { st.rxAt[k] = t; VRSFX.play('r_' + k); }
      hype(2); vrLayout();
      const side = q('vrSide'); if (st.sideH < 60) return;
      while (side.childElementCount > 3) side.removeChild(side.firstChild);
      const el = document.createElement('div'); el.className = 'vr-rx r_' + k;
      el.style.setProperty('--up', Math.max(0, st.sideH - 70) + 'px');
      el.innerHTML = VRART.svg('r_' + k, 44) + `<b>${esc(who || '')}</b>`;
      side.appendChild(el); setTimeout(() => el.remove(), 2900);
    }
    async function sendReact(k) {
      if (Date.now() - (st.rxSent || 0) < 2500) return;
      st.rxSent = Date.now();
      const l = q('vrRList'); l.classList.add('cool'); setTimeout(() => l.classList.remove('cool'), 2500);
      sideReact(k, SOC.name() || 'أنا');
      st.rxMine = st.rxMine || {}; st.rxMine[k] = Date.now() + 8000;
      try { const d = await SOC.voiceMsgSend(st.roomId, 'sound', { payload: k }); if (d && d.id) { if (!st.shownGiftIds.has(num0(d.id))) st.rxMine[k] = 0; st.shownGiftIds.add(num0(d.id)); } }
      catch (e) { toast(e.message || 'تعذّر إرسال المؤثر'); }
    }
    function vrWireSide() {
      q('vrRList').querySelectorAll('[data-rx]').forEach(b => b.onclick = () => sendReact(b.dataset.rx));
      heartTeam('red');
      q('vrHeart').onclick = tapHeart;
      q('vrHSwap').onclick = () => heartTeam(st.hTeam === 'red' ? 'blue' : 'red');
      q('vrCLine').onclick = () => chatOpen(!ov.classList.contains('copen'));
      q('vrCClose').onclick = () => chatOpen(false);
      ov.addEventListener('click', e => { if (ov.classList.contains('copen') && e.target.isConnected && !e.target.closest('#vrChat,#vrCLine,.vr-foot,#vrRBar')) chatOpen(false); });
      window.addEventListener('resize', vrLayout);
    }
    function handleMsg(m) {
      const old = !st.giftMarked || num0(m.id) <= st.lastSeenGiftId;   // كل ما سبق لحظة الدخول لا يُعاد تشغيله
      if (m.kind === 'sys') { logAdd('<div class="sys">' + esc(m.payload || '') + '</div>'); return; }
      if (m.kind === 'chat') { logAdd(`<div><b style="color:#93c5fd">${esc(m.name || 'مستخدم')}</b>: ${esc(m.payload || '')}</div>`); return; }
      if (m.kind === 'gift') {
        const gid = num0(m.id);
        if (old || st.shownGiftIds.has(gid)) return;
        st.shownGiftIds.add(gid);
        let p = {}; try { p = JSON.parse(m.payload || '{}') || {}; } catch (e) { }
        if (!document.hidden) giftFx(m.name, p);
        logAdd(`<div class="giftline">${VRART.svg(p.key, 24)} ${esc(m.name || 'مستخدم')} أهدى ${esc(p.name || 'هدية')} إلى ${esc(giftTo(p))}</div>`);
        if (p.team) vrPollOnce();
        return;
      }
      if (m.kind === 'sound') { if (old || st.shownGiftIds.has(num0(m.id))) return; st.shownGiftIds.add(num0(m.id)); if (isMe(m.phone) && st.rxMine && st.rxMine[m.payload] > Date.now()) { st.rxMine[m.payload] = 0; return; } sideReact(String(m.payload || ''), m.name); return; }
      if (m.kind === 'react') { if (old) return; logAdd(`<div class="sys">${esc(m.payload || '❤️')} ${esc(m.name || '')}</div>`); return; }
      if (m.kind === 'board') { let p = {}; try { p = JSON.parse(m.payload || '{}'); } catch (e) { } logAdd(`<div class="giftline">🏆 فاز ${esc(p.name || '')} في ${esc((GAMES[p.game] && GAMES[p.game].name) || 'لعبة')}</div>`); if (!old) loadBoard(); }
    }

    async function vrPollOnce() {
      if (st.ended) return;
      const seq = st.seq = (st.seq || 0) + 1, yv = yt.local, pv = st.pkVer;
      let d;
      try { d = await api('voice/state?room_id=' + st.roomId + '&phone=' + encodeURIComponent(st.me)); } catch (e) { return; }
      if (st.ended || seq < (st.applied || 0)) return;
      st.applied = seq;
      if (!d || d.gone || d.enabled === false) { if (d && d.gone) { toast('🔚 أُغلقت الغرفة'); vrCleanup(); } return; }
      const first = !st.room, hadYt = st.canPlayer;
      st.room = d.room || {}; st.seats = (d.room && d.room.seats) || []; st.rev = num0(d.rev);
      if (!st.giftMarked) { st.lastSeenGiftId = num0(d.rev); st.giftMarked = true; }
      st.meId = d.me || st.meId; window.myUserId = st.meId;
      st.canCtl = num0(d.can_control); st.isStaff = num0(d.is_staff); st.isOwner = num0(d.is_owner);
      st.canPlayer = st.ytCanPlay = num0(d.can_player);
      if (!first && !st.isOwner && hadYt !== st.canPlayer) toast(st.canPlayer ? 'منحك صاحب الغرفة إذن التحكم في YouTube' : 'سُحب منك إذن التحكم في YouTube');
      const mine = st.seats.find(s => isMe(s.phone));
      if (mine) {
        st.missCount = 0;
        st.mySeat = num0(mine.seat); st.isCoh = num0(mine.is_coh); st.handOn = !!num0(mine.hand);
        const wasLocked = st.myMicLocked;
        st.myMicLocked = (st.isOwner || st.isStaff) ? 0 : num0(mine.mic_locked);
        if (st.myMicLocked && !wasLocked && !first) toast('تم كتم مايكك من صاحب الغرفة أو المشرفين');
        if (window.myMicEnabled && (st.mySeat > VR_SEATS || st.myMicLocked)) vrMicRelease();
      } else {
        st.missCount = num0(st.missCount) + 1;
        if (st.missCount >= 3) { toast('لم تعد موجوداً في هذه الغرفة'); vrCleanup(); return; }
      }
      Object.keys(st.zgUids).forEach(u => SOC.zego.voiceMuteRemote(u, vrSeatMuted(u)));
      if (!st.cheering && pv === st.pkVer) pkSet(d.team_pk);
      q('vrName').textContent = st.room.name || 'غرفة صوتية';
      q('vrTopic').textContent = 'ID ' + num0(st.room.id) + ' · ' + (st.room.topic ? st.room.topic : (st.room.is_private ? 'غرفة خاصة' : 'غرفة عامة'));
      const cov = vrCover(st.room.cover_fid);
      if (cov && cov !== st.cov) { st.cov = cov; q('vrBg').style.backgroundImage = `url('${cov}')`; q('vrRoomAv').innerHTML = `<img src="${esc(cov)}" alt="">`; }
      if (!st.lvDone && st.room.owner_phone) {
        st.lvDone = true;
        api('games/profile?phone=' + encodeURIComponent(st.room.owner_phone)).then(gp => { if (gp && gp.enabled !== false) q('vrRoomLv').textContent = 'Lv.' + (num0(gp.level) || 1); }).catch(() => { });
      }
      if (st.mode === 'zego' && !st.zgP && !SOC.zego.voiceIn(st.roomId) && !(SOC.isCalling && SOC.isCalling())) { st.zgOk = false; st.mode = 'connecting'; vrPaintLive(); vrZegoStart(true); }   // عودة بعد مكالمة خاصة
      paintSeats();
      if (yv === yt.local) {
        if (d.yt_video_id !== st.ytVideoId) yt.rev = 0;
        ytTake(num0(d.yt_is_playing), d.yt_target, num0(st.room.yt_updated_at), d.yt_volume);
        paintStage();
      } else if (st.stageSig) paintStage();
      vrLayout();
      vrSync();
    }
    async function msgPollOnce() {
      if (st.ended || st.msgBusy) return;
      st.msgBusy = true;
      try {
        const d = await api('voice/msgs?room_id=' + st.roomId + '&since=' + st.cur + (st.msgInit ? '' : '&tail=40') + '&phone=' + encodeURIComponent(st.me));
        if (st.ended || !d || d.enabled === false) return;
        st.msgInit = true;
        const from = st.cur;
        st.cur = Math.max(st.cur, num0(d.cursor));
        (d.messages || []).forEach(m => { if (num0(m.id) > from) handleMsg(m); });
      } catch (e) { } finally { st.msgBusy = false; }
    }
    // 🔊 اقتراع إشارات الصوت المخصّصة (WebRTC Signaling) الغرفة — يجلب SDP/ICE الموجّهة إليّ فقط
    //     · يُسرَّع تلقائياً إلى 400ms أثناء إنشاء الاتصال (وجود أقران) ليكتمل الربط في أقل من ثانية
    let vrSigFast = false;
    function vrSigPollSet(fast) {
      if (st.ended || st.mode !== 'fallback') return;
      if (st.sigPoll && vrSigFast === fast) return;
      vrSigFast = fast;
      if (st.sigPoll) { clearInterval(st.sigPoll); st.sigPoll = null; }
      st.sigPoll = setInterval(() => { if (!document.body.contains(ov)) { clearInterval(st.sigPoll); st.sigPoll = null; return; } vrSigPollOnce(); }, fast ? 400 : 1200);
    }
    async function vrSigPollOnce() {
      if (st.ended || st.mode !== 'fallback') return;
      try {
        const d = await api('voice/signal?scope=room&ref_id=' + encodeURIComponent(String(st.roomId)) + '&since=' + st.sigCur + '&phone=' + encodeURIComponent(st.me));
        if (d) { st.sigCur = num0(d.cursor) || st.sigCur; (d.signals || []).forEach(s => { try { vrHandleRtc(s.payload, s.phone); } catch (e) { } }); }
      } catch (e) { }
      try { vrP2pScan(); } catch (e) { }
      try { vrSigPollSet(Object.keys(window.rtcPeers).length > 0); } catch (e) { }
    }

    // أزرار
    q('vrExit').onclick = () => vrCleanup();
    q('vrShare').onclick = () => SOC.voiceInviteMenu('room', st.roomId, (st.room && st.room.name) || '');
    q('vrReport').onclick = () => SOC.voiceReport(st.roomId, (st.room && st.room.name) || '');
    // 🧰 نافذة أدوات الغرفة (المسرح · الألعاب · المؤثرات · الشحن · التبليغ) — تعويضاً عن الأزرار القديمة المخفية
    q('vrMenu').onclick = () => {
      const owner = !!st.canCtl;
      const sx = sheet('🧰 أدوات الغرفة', `<div class="vr-hall">
        ${owner ? `<button class="vr-new" id="mnStage">${VRI.yt} المسرح</button>
        <button class="vr-new" id="mnGames" style="background:linear-gradient(120deg,#06B6D4,#10B981)">${VRI.game} ألعاب التحدّي</button>
        <button class="vr-new" id="mnPass" style="background:linear-gradient(120deg,#7C3AED,#4c1d95)">${st.room && st.room.is_private ? '🔓 فتح الغرفة للجميع' : '🔒 قفل بكلمة سرّ'}</button>` : ''}
        <button class="vr-new" id="mnSound">${VRI.sound} مؤثرات صوتية تفاعلية</button>
        ${owner ? `<button class="vr-new" id="mnRxMute">${pkLive() ? '🔒 صوت المؤثرات مقفل أثناء التحدي' : '🔇 صمت المؤثرات Mute Reactions'}</button>
        <button class="vr-new" id="mnRxLow">${pkLive() ? '🔒 لا يمكن خفض الصوت أثناء التحدي' : '🔉 خفض مستوى صوت المؤثرات'}</button>
        <button class="vr-new" id="mnRxOn">${pkLive() ? '🔊 المؤثرات مسموعة للجميع أثناء التحدي' : '🔊 تشغيل صوت المؤثرات'}</button>` : ''}
        <button class="vr-new" id="mnTopup" style="background:linear-gradient(120deg,#ffe08a,#f0b93b);color:#3a1a05">💳 شحن المجوهرات</button>
        <button class="vr-new" id="mnReport" style="background:linear-gradient(120deg,#ef4444,#b91c1c)">${VRI.report} تبليغ عن الغرفة</button>
      </div>`);
      const gs = id => sx.body.querySelector('#' + id);
      if (gs('mnStage')) gs('mnStage').onclick = () => { sx.close(); chooseStage((st.room && st.room.stage) || 'none'); };
      if (gs('mnGames')) gs('mnGames').onclick = async () => { try { await api('voice/stage', { json: { room_id: st.roomId, phone: st.me, stage: 'games' } }); } catch (e) { toast('⚠️ ' + e.message); } sx.close(); };
      if (gs('mnPass')) gs('mnPass').onclick = () => {
        sx.close();
        const locked = !!(st.room && st.room.is_private);
        const ps = sheet('🔒 كلمة سرّ الغرفة', `<div style="font-size:12.5px;color:#b9c6dd;line-height:1.7">يمكنك وضع كلمة سرّ أو تغييرها أو إزالتها في أي وقت أثناء عمل الغرفة.</div>
          <input class="soc-field" id="vrPinNew" maxlength="6" inputmode="numeric" placeholder="كلمة السرّ الجديدة (4 إلى 6 أرقام)" style="margin-top:8px">
          <button class="soc-prime" type="button" id="vrPinSave" style="margin-top:10px">${locked ? 'تغيير كلمة السرّ' : 'قفل بكلمة سرّ'}</button>
          ${locked ? '<button class="soc-mini" type="button" id="vrPinOff" style="width:100%;margin-top:8px">فتح الغرفة للجميع</button>' : ''}`);
        ps.body.querySelector('#vrPinSave').onclick = async () => {
          const pin = (ps.body.querySelector('#vrPinNew').value || '').replace(/\D/g, '');
          if (pin.length < 4) { toast('🔑 كلمة السرّ 4 أرقام على الأقل'); return; }
          try { await api('voice/room/password', { json: { room_id: st.roomId, phone: st.me, pin } }); if (st.room) st.room.is_private = 1; toast('🔒 تم قفل الغرفة بكلمة سرّ'); ps.close(); }
          catch (e) { toast('⚠️ ' + e.message); }
        };
        const off = ps.body.querySelector('#vrPinOff');
        if (off) off.onclick = async () => {
          try { await api('voice/room/password', { json: { room_id: st.roomId, phone: st.me, remove: 1 } }); if (st.room) st.room.is_private = 0; toast('🔓 فُتحت الغرفة للجميع'); ps.close(); }
          catch (e) { toast('⚠️ ' + e.message); }
        };
      };
      if (gs('mnSound')) gs('mnSound').onclick = () => { sx.close(); q('vrSound').click(); };
      const setRx = v => {
        if (pkLive()) { toast('🔒 لا يمكن كتم أو خفض صوت المؤثرات أثناء تحدي 50/50'); return; }
        VRSFX.setRx(v); paintPk(); toast(v <= 0 ? '🔇 صمت المؤثرات' : (v < 1 ? '🔉 خُفض صوت المؤثرات' : '🔊 صوت المؤثرات يعمل'));
      };
      if (gs('mnRxMute')) gs('mnRxMute').onclick = () => { sx.close(); setRx(0); };
      if (gs('mnRxLow')) gs('mnRxLow').onclick = () => { sx.close(); setRx(0.35); };
      if (gs('mnRxOn')) gs('mnRxOn').onclick = () => { sx.close(); setRx(1); };
      if (gs('mnTopup')) gs('mnTopup').onclick = () => { sx.close(); SOC.openTopup(); };
      if (gs('mnReport')) gs('mnReport').onclick = () => { sx.close(); SOC.voiceReport(st.roomId, (st.room && st.room.name) || ''); };
    };
    // 💬 الرسائل الخاصة + عدّاد الإشعارات
    q('vrMsg').onclick = () => { try { SOC.openFriends(); } catch (e) { } try { paintRoomMsgBadge(); } catch (e) { } };
    function chooseStage(cur) {
      const sx = sheet('🎬 مسرح الغرفة', `<div class="vr-hall">
        ${st.ytCanPlay ? `<button class="vr-new" id="csYt">${VRI.yt} شاشة يوتيوب مشتركة</button>` : ''}
        <button class="vr-new" id="csGames" style="background:linear-gradient(120deg,#06B6D4,#10B981)">${VRI.game} ألعاب التحدّي الجماعية</button>
        <button class="soc-mini" id="csNone" style="width:100%">🚫 إخفاء المسرح</button></div>
        <div style="font-size:11.5px;color:#93a3b8;margin-top:9px">يظهر المسرح لكل الحاضرين فوراً. يمكن لصاحب الغرفة والإدارة فقط تبديله.</div>`);
      if (sx.body.querySelector('#csYt')) sx.body.querySelector('#csYt').onclick = () => { sx.close(); ownerYtDialog(); };
      sx.body.querySelector('#csGames').onclick = async () => { try { await api('voice/stage', { json: { room_id: st.roomId, phone: st.me, stage: 'games' } }); } catch (e) { toast('⚠️ ' + e.message); } sx.close(); };
      sx.body.querySelector('#csNone').onclick = async () => { try { await api('voice/stage', { json: { room_id: st.roomId, phone: st.me, stage: 'none' } }); } catch (e) { toast(e.message); } sx.close(); };
    }
    q('vrMic').onclick = () => { window.myMicEnabled ? vrMicDisable() : vrMicEnable(); };
    // أي لمسة داخل الغرفة تفكّ ما قد يكون المتصفح قد منعه (لا حاجة لها في الحالة العادية)
    function vrGesture() {
      if (st.ended) return;
      try { const AC = window.AudioContext || window.webkitAudioContext; if (AC && !_vrAc) _vrAc = new AC(); [_vrAc, st.anaCtx, st.ac].forEach(c => { if (c && c.state !== 'running' && c.state !== 'closed') c.resume().catch(() => { }); }); } catch (e) { }
      _vrRemoteAudio.forEach(a => { try { if (a.paused) { const p = a.play(); if (p && p.catch) p.catch(() => { }); } } catch (e) { } });
      if (st.ytReady && !yt.unmuted && (yt.needTap || ytCall('getPlayerState') === 1)) ytUnmute(true);
    }
    ['pointerup', 'touchend', 'click', 'keydown'].forEach(ev => document.addEventListener(ev, vrGesture, true));
    function vrVisible() { if (!document.hidden && !st.ended) { SOC.zego.voiceResume(); vrPollOnce(); msgPollOnce(); } }
    document.addEventListener('visibilitychange', vrVisible);
    q('vrHand').onclick = async () => {
      st.handOn = !st.handOn;
      try { await api('voice/seat', { json: { room_id: st.roomId, phone: st.me, action: 'hand', hand: st.handOn ? 1 : 0 } }); vrPollOnce(); } catch (e) { }
    };
    q('vrGift').onclick = () => openGifts();
    q('vrYtBtn').onclick = ownerYtDialog;
    q('vrPkBtn').onclick = openPk;
    if (q('vrCount')) q('vrCount').onclick = () => vrPeopleSheet();
    if (q('vrRxCtl')) q('vrRxCtl').onclick = () => {
      if (!st.canCtl) return;
      if (pkLive()) { toast('🔒 صوت المؤثرات مقفل طوال تحدي 50/50'); return; }
      const cur = VRSFX.rx();
      VRSFX.setRx(cur >= 1 ? 0.35 : (cur > 0 ? 0 : 1));
      paintPk();
      toast(VRSFX.rx() <= 0 ? '🔇 صمت المؤثرات' : (VRSFX.rx() < 1 ? '🔉 خُفض صوت المؤثرات' : '🔊 صوت المؤثرات يعمل'));
    };
    vrWireSide();
    q('vrTopup').onclick = () => SOC.openTopup();
    q('vrSound').onclick = () => {
      const sx = sheet('مؤثرات تفاعلية', `<div class="vr-hall" style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        ${[['laugh', 'ضحكة عالية'], ['clap', 'تصفيق حار'], ['cry', 'بكاء درامي'], ['cheer', 'تشجيع'], ['whistle', 'صافرة']].map(x => `<button class="vr-btn" data-s="${x[0]}">${VRART.svg('r_' + x[0], 30)} ${x[1]}</button>`).join('')}</div>`);
      sx.body.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { sendReact(b.dataset.s); sx.close(); });
    };
    q('vrSend').onclick = async () => {
      const inp = q('vrIn'); const t = (inp.value || '').trim(); if (!t) return;
      inp.value = '';
      try { await SOC.voiceMsgSend(st.roomId, 'chat', { payload: t }); msgPollOnce(); } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإرسال')); }
    };
    q('vrIn').addEventListener('keydown', e => { if (e.key === 'Enter') q('vrSend').click(); });
    window.addEventListener('pagehide', vrLeaveBeacon);

    logAdd('<div class="sys">' + CHARTER_TEXT + '</div>');
    vrZegoStart(false);   // الاستماع يبدأ فوراً وبالتوازي مع تحميل بيانات الغرفة
    paintMic(); paintRoomMsgBadge();
    st.poll = setInterval(vrPollOnce, 2000);
    st.msgPoll = setInterval(msgPollOnce, 1200);
    st.friendPoll = setInterval(paintRoomMsgBadge, 5000);
    await Promise.all([vrPollOnce(), msgPollOnce()]);
  };
  SOC.openVoice = SOC.voiceEnter;

  // =====================================================================
  //  ⚔️ منظومة تحدّي الغرف المباشر (Room vs Room PK Battle)
  //   · 👁️ عدّاد المشاهدين الحيّ (بطاقات الغرف + أعلى الغرفة)
  //   · 🗓️ برمجة تحدٍّ مسبقاً (موعد + فريق أزرق + دعوة قائد أحمر) → موافقة وملء المقاعد
  //   · 📣 بطاقة إعلان الجمهور أعلى فضاء التواصل + 📲 مشاركة «روم تحدي وتشجيع»
  //   · 🔥 ساحة التحدي المباشرة: «أنا معكم» + شريط قوة مزدوج + مؤقّت + هدايا تُقسَّم تلقائياً
  // =====================================================================
  const PK_ICO = {
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3.1"/></svg>',
    swords: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.6 14.6 20.6 8.6 21.6 3.6 16.6 4.6 10.6 10.6"/><path d="M9.4 9.4 3.4 15.4 2.4 20.4 7.4 19.4 13.4 13.4"/><path d="m14.6 14.6-4.2-4.2M17 7l-2.4 2.4M7 17l2.4-2.4"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/></svg>',
    flame: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5s4.6 4 4.6 8.3c0 1.7-.9 2.8-2.1 2.8-1 0-1.7-.8-1.7-1.9 0-1.9-1.4-3.4-1.4-3.4S7.8 10.6 7.8 14.3c0 3.1 2.5 5.4 5.5 5.4 3.1 0 5.2-2.2 5.2-5.5C18.5 9 12 6.5 12 2.5z"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.6 6.6-4.2M8.7 13.4l6.6 4.2"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    crown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="m3 8 4 3 5-7 5 7 4-3-2 11H5L3 8z"/></svg>'
  };
  const PK_CSS = `
  .pk-stripbtn{margin-inline-start:auto;display:inline-flex;align-items:center;gap:7px;border:1px solid rgba(240,89,73,.6);background:linear-gradient(120deg,rgba(240,89,73,.22),rgba(124,58,237,.18));color:#ffe3de;font-family:inherit;font-weight:900;font-size:12px;padding:7px 12px;border-radius:999px;cursor:pointer}
  .pk-stripbtn svg{width:16px;height:16px;color:#ff7a5c}
  .pk-card{position:relative;border:1px solid rgba(240,89,73,.4);background:linear-gradient(150deg,rgba(37,99,235,.16),rgba(124,58,237,.12) 45%,rgba(240,89,73,.16));border-radius:18px;padding:13px;margin-bottom:6px;overflow:hidden}
  .pk-card:before{content:"";position:absolute;inset:0;background:radial-gradient(600px 200px at 50% -30%,rgba(245,215,110,.18),transparent 70%);pointer-events:none}
  .pk-card-top{display:flex;align-items:center;gap:8px;margin-bottom:10px}
  .pk-badge{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:900;color:#ffe3de;background:rgba(0,0,0,.32);border:1px solid rgba(240,89,73,.5);border-radius:999px;padding:3px 10px}
  .pk-badge svg{width:15px;height:15px;color:#ff7a5c}
  .pk-live{margin-inline-start:auto;font-size:11px;font-weight:900;color:#fca5a5;background:rgba(239,68,68,.14);border:1px solid rgba(239,68,68,.5);border-radius:999px;padding:3px 10px}
  .pk-live.on{color:#fff;background:linear-gradient(120deg,#ef4444,#f97316);animation:pkPulse 1.4s infinite}
  @keyframes pkPulse{0%{box-shadow:0 0 0 0 rgba(239,68,68,.55)}70%{box-shadow:0 0 0 9px rgba(239,68,68,0)}100%{box-shadow:0 0 0 0 rgba(239,68,68,0)}}
  .pk-vs{display:grid;grid-template-columns:1fr auto 1fr;gap:8px;align-items:center}
  .pk-side{border-radius:14px;padding:9px;border:1px solid rgba(255,255,255,.14);background:rgba(0,0,0,.28);text-align:center}
  .pk-side.blue{border-color:rgba(59,130,246,.5);background:linear-gradient(160deg,rgba(37,99,235,.22),rgba(0,0,0,.3))}
  .pk-side.red{border-color:rgba(239,68,68,.5);background:linear-gradient(160deg,rgba(239,68,68,.22),rgba(0,0,0,.3))}
  .pk-cap{font-size:11.5px;font-weight:900;color:#e5eefa;display:flex;align-items:center;justify-content:center;gap:5px}
  .pk-cap svg{width:14px;height:14px;color:#f5d76e}
  .pk-avs{display:flex;justify-content:center;gap:-6px;margin:7px 0}
  .pk-av{width:32px;height:32px;border-radius:50%;overflow:hidden;background:#0f1714;border:2px solid rgba(255,255,255,.5);display:inline-flex;align-items:center;justify-content:center;font-size:15px;margin-inline-start:-8px}
  .pk-av:first-child{margin-inline-start:0}
  .pk-av img{width:100%;height:100%;object-fit:cover}
  .pk-nm{font-size:12.5px;font-weight:900;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .pk-sup{font-size:11px;color:#cfe6dc;margin-top:3px;display:inline-flex;align-items:center;gap:4px}
  .pk-sup svg{width:13px;height:13px;color:#6ee7b7}
  .pk-mid{font-size:15px;font-weight:900;color:#f5d76e;text-shadow:0 0 12px rgba(245,215,110,.7)}
  .pk-when{margin-top:10px;font-size:12px;color:#ffe9b0;background:rgba(0,0,0,.3);border:1px dashed rgba(245,215,110,.5);border-radius:12px;padding:8px 10px;display:flex;align-items:center;gap:7px;justify-content:center;text-align:center}
  .pk-when svg{width:15px;height:15px;color:#f5d76e;flex:0 0 auto}
  .pk-actions{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
  .pk-enter{flex:1;min-width:150px;display:inline-flex;align-items:center;justify-content:center;gap:7px;border:none;border-radius:13px;background:linear-gradient(120deg,#ef4444,#f97316);color:#fff;font-family:inherit;font-weight:900;font-size:13px;padding:11px;cursor:pointer}
  .pk-enter svg{width:17px;height:17px}
  .pk-share{flex:1;min-width:150px;display:inline-flex;align-items:center;justify-content:center;gap:7px;border:1px solid rgba(37,211,102,.6);border-radius:13px;background:rgba(37,211,102,.14);color:#bff5cf;font-family:inherit;font-weight:900;font-size:13px;padding:11px;cursor:pointer}
  .pk-share svg{width:16px;height:16px}
  .pk-ov{position:fixed;inset:0;z-index:9998;background:radial-gradient(900px 500px at 50% -10%,rgba(124,58,237,.35),transparent 60%),rgba(4,7,10,.96);display:flex;align-items:flex-start;justify-content:center;padding:14px;overflow:auto}
  .pk-stage{width:100%;max-width:680px;border:1px solid rgba(240,89,73,.45);border-radius:20px;background:linear-gradient(160deg,rgba(15,23,20,.96),rgba(10,15,13,.98));padding:14px;margin:auto}
  .pk-head{display:flex;align-items:center;gap:8px;margin-bottom:10px}
  .pk-title{font-weight:900;font-size:15px;color:#ffd9cf}
  .pk-x{margin-inline-start:auto;width:34px;height:34px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.4);color:#fff;font-size:16px;cursor:pointer}
  .pk-timer{text-align:center;font-weight:900;font-size:20px;color:#fff;letter-spacing:1px;margin:4px 0}
  .pk-timer small{display:block;font-size:11px;color:#9aa8a0;font-weight:700;letter-spacing:0}
  .pk-bar{height:16px;border-radius:999px;overflow:hidden;display:flex;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.4);margin:6px 0}
  .pk-bar-blue{background:linear-gradient(90deg,#2563EB,#06B6D4);transition:width .5s}
  .pk-bar-red{background:linear-gradient(90deg,#f97316,#ef4444);transition:width .5s}
  .pk-powerlbl{display:flex;justify-content:space-between;font-size:11.5px;color:#cfe6dc;margin-bottom:10px;font-weight:800}
  .pk-fields{display:grid;grid-template-columns:1fr auto 1fr;gap:8px;align-items:start;margin-top:6px}
  .pk-col{border-radius:14px;padding:9px;border:1px solid rgba(255,255,255,.14);background:rgba(0,0,0,.28)}
  .pk-col.blue{border-color:rgba(59,130,246,.5)}
  .pk-col.red{border-color:rgba(239,68,68,.5)}
  .pk-colhead{font-size:12px;font-weight:900;color:#e5eefa;display:flex;align-items:center;justify-content:center;gap:5px;margin-bottom:7px}
  .pk-colhead svg{width:14px;height:14px;color:#f5d76e}
  .pk-seats{display:flex;flex-direction:column;gap:5px;margin-bottom:8px}
  .pk-seat{display:flex;align-items:center;gap:6px;font-size:12px;color:#e7eefb;background:rgba(255,255,255,.05);border-radius:9px;padding:4px 7px}
  .pk-seat img{width:22px;height:22px;border-radius:50%;object-fit:cover}
  .pk-seat i{font-style:normal;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .pk-seat.empty{color:#9aa8a0;justify-content:center}
  .pk-join{width:100%;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:none;border-radius:11px;font-family:inherit;font-weight:900;font-size:12.5px;padding:9px;cursor:pointer;color:#fff;margin-bottom:6px}
  .pk-col.blue .pk-join{background:linear-gradient(120deg,#2563EB,#06B6D4)}
  .pk-col.red .pk-join{background:linear-gradient(120deg,#f97316,#ef4444)}
  .pk-join svg{width:15px;height:15px}
  .pk-join b{background:rgba(0,0,0,.32);border-radius:999px;padding:0 8px;margin-inline-start:2px}
  .pk-giftbtn{width:100%;border:1px solid rgba(212,175,55,.55);border-radius:11px;background:rgba(212,175,55,.14);color:#f5d76e;font-family:inherit;font-weight:900;font-size:12px;padding:8px;cursor:pointer}
  .pk-vs2{font-weight:900;color:#f5d76e;align-self:center;padding-top:26px}
  .pk-top{margin-top:12px;border-top:1px dashed rgba(255,255,255,.16);padding-top:10px}
  .pk-top h4{margin:0 0 7px;font-size:12.5px;color:#f5d76e}
  .pk-topit{display:flex;align-items:center;gap:7px;font-size:12px;color:#e7eefb;padding:4px 2px}
  .pk-topit b{margin-inline-start:auto;color:#6ee7b7}
  .pk-cd{font-weight:900;color:#ffe9b0}
  `;
  function pkInjectCSS() { if ($('soc-pk-css')) return; const st = document.createElement('style'); st.id = 'soc-pk-css'; st.textContent = PK_CSS; document.head.appendChild(st); }
  function pkMMSS(s) { s = Math.max(0, Math.floor(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
  function pkDurText(s) { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); if (h > 0) return h + ' س ' + m + ' د'; if (m > 0) return m + ' د ' + (s % 60) + ' ث'; return s + ' ث'; }
  function pkAvsHTML(list) {
    const arr = (list || []).slice(0, 5);
    if (!arr.length) return '<span class="pk-av">👤</span>';
    return arr.map(s => `<span class="pk-av">${userAvatarHTML(s.avatar_fid, '👤')}</span>`).join('');
  }
  let PK_ACTIVE = [];
  function pkCountdownText(ch) {
    const t = Math.floor(Date.now() / 1000);
    if (ch.status === 'live') { const left = Math.max(0, (num0(ch.started_at) || t) + (num0(ch.duration) || 600) - t); return '⏱ مباشر — المتبقي ' + pkMMSS(left); }
    if (ch.status === 'ended') return '🏁 انتهى التحدي';
    const left = Math.max(0, (num0(ch.scheduled_at) || t) - t);
    if (left <= 0) return '⏳ سيبدأ خلال لحظات…';
    return 'ينطلق بعد ' + pkDurText(left);
  }
  SOC.pkArenaCardHTML = function (ch) {
    const live = ch.status === 'live';
    return `<div class="pk-card" data-pk="${esc(ch.code)}">
      <div class="pk-card-top">
        <span class="pk-badge">${PK_ICO.swords} روم تحدي وتشجيع</span>
        <span class="pk-live ${live ? 'on' : ''}">${live ? '● مباشر الآن' : '⏳ قريباً'}</span>
      </div>
      <div class="pk-vs">
        <div class="pk-side blue">
          <div class="pk-cap">${PK_ICO.crown} الفريق الأزرق</div>
          <div class="pk-avs">${pkAvsHTML(ch.blue_seats)}</div>
          <div class="pk-nm">${esc(ch.host_name || '—')}</div>
          <div class="pk-sup">${PK_ICO.eye} ${num0(ch.blue_supporters)} داعم</div>
        </div>
        <div class="pk-mid">VS</div>
        <div class="pk-side red">
          <div class="pk-cap">${PK_ICO.crown} الفريق الأحمر</div>
          <div class="pk-avs">${pkAvsHTML(ch.red_seats)}</div>
          <div class="pk-nm">${esc(ch.opp_name || '—')}</div>
          <div class="pk-sup">${PK_ICO.eye} ${num0(ch.red_supporters)} داعم</div>
        </div>
      </div>
      <div class="pk-when">${PK_ICO.clock} <span class="pk-cd" data-pk-cd="${esc(ch.code)}">${pkCountdownText(ch)}</span> — كونو في الموعد، ادعموا فريقكم المفضّل!</div>
      <div class="pk-actions">
        <button type="button" class="pk-enter" data-pk-open="${esc(ch.code)}">${PK_ICO.flame} ادخل ساحة التحدي</button>
        <button type="button" class="pk-share" data-pk-share="${esc(ch.code)}">${PK_ICO.share} مشاركة التحدي لدعوة الجمهور</button>
      </div>
    </div>`;
  };
  // 📣 حاوية بطاقة الإعلان أعلى فضاء التواصل الاجتماعي
  SOC.pkMountArena = function (el) {
    if (!el) return;
    pkInjectCSS();
    SOC.pkRefreshActive();
    if (!el._pkT) el._pkT = setInterval(() => { if (!document.body.contains(el)) { clearInterval(el._pkT); return; } SOC.pkRefreshActive(); }, 25000);
    if (!el._pkTick) el._pkTick = setInterval(() => {
      if (!document.body.contains(el)) { clearInterval(el._pkTick); return; }
      el.querySelectorAll('[data-pk-cd]').forEach(sp => { const ch = PK_ACTIVE.find(x => x.code === sp.dataset.pkCd); if (ch) sp.textContent = pkCountdownText(ch); });
    }, 1000);
  };
  SOC.pkRefreshActive = async function () {
    const box = $('socPkArena');
    if (!box) return;
    let d = { challenges: [] };
    try { d = await api('pk/active'); } catch (e) { }
    const list = (d && d.challenges) || [];
    PK_ACTIVE = list;
    if (!list.length) { box.innerHTML = ''; return; }
    box.innerHTML = list.map(SOC.pkArenaCardHTML).join('');
    box.querySelectorAll('[data-pk-open]').forEach(b => b.onclick = () => SOC.pkOpenArena(b.dataset.pkOpen));
    box.querySelectorAll('[data-pk-share]').forEach(b => b.onclick = () => SOC.pkShareMenu(list.find(x => x.code === b.dataset.pkShare)));
  };
  // 🔥 ساحة التحدي المباشرة
  SOC.pkOpenArena = async function (code) {
    code = String(code || '').trim().toUpperCase();
    if (!code) return;
    pkInjectCSS();
    let me = SOC.phone();
    if (!me) { try { await SOC.ensurePhone({ title: '⚔️ ساحة التحدي', note: 'أدخل رقمك للانضمام لتشجيع فريقك وإرسال الهدايا.' }); } catch (e) { } me = SOC.phone(); }
    const ov = document.createElement('div'); ov.className = 'pk-ov';
    ov.innerHTML = `<div class="pk-stage">
      <div class="pk-head"><span class="pk-title">${PK_ICO.swords} روم تحدي وتشجيع مباشر</span><button type="button" class="pk-x">✕</button></div>
      <div class="pk-timer" id="pkTimer">⏳ جارٍ التحميل…</div>
      <div class="pk-bar"><div class="pk-bar-blue" id="pkBarB" style="width:50%"></div><div class="pk-bar-red" id="pkBarR" style="width:50%"></div></div>
      <div class="pk-powerlbl"><span id="pkPB">0</span> 🔵 قوة الأزرق <b>VS</b> 🔴 قوة الأحمر <span id="pkPR">0</span></div>
      <div class="pk-fields" id="pkFields"></div>
      <div class="pk-top" id="pkTop"></div>
    </div>`;
    document.body.appendChild(ov);
    const close = () => { try { clearInterval(tm); } catch (e) { } ov.remove(); };
    ov.querySelector('.pk-x').onclick = close;
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    let cur = null;
    function paint(ch) {
      cur = ch;
      const b = num0(ch.blue_power), r = num0(ch.red_power), tot = b + r;
      const bp = tot > 0 ? Math.round((b / tot) * 100) : 50;
      const barB = ov.querySelector('#pkBarB'), barR = ov.querySelector('#pkBarR');
      if (barB) barB.style.width = bp + '%';
      if (barR) barR.style.width = (100 - bp) + '%';
      const elB = ov.querySelector('#pkPB'), elR = ov.querySelector('#pkPR');
      if (elB) elB.textContent = b; if (elR) elR.textContent = r;
      const tm2 = ov.querySelector('#pkTimer');
      if (tm2) {
        if (ch.status === 'live') { const left = Math.max(0, (num0(ch.started_at) || 0) + (num0(ch.duration) || 600) - Math.floor(Date.now() / 1000)); tm2.innerHTML = pkMMSS(left) + '<small>⏱ المؤقّت التنازلي للتحدّي</small>'; }
        else if (ch.status === 'ended') tm2.innerHTML = '🏁<small>انتهى التحدي</small>';
        else if (ch.status === 'accepted') tm2.innerHTML = '⏳<small>ينطلق ' + pkCountdownText(ch).replace('ينطلق بعد ', 'بعد ') + '</small>';
        else tm2.innerHTML = '⏳<small>بانتظار موافقة قائد الفريق الأحمر</small>';
      }
      const col = (team, list, label, cls) => `<div class="pk-col ${cls}">
        <div class="pk-colhead">${PK_ICO.crown} ${label}</div>
        <div class="pk-seats">${(list || []).map(s => `<span class="pk-seat">${userAvatarHTML(s.avatar_fid, '👤')}<i>${esc(s.name || '')}</i></span>`).join('') || '<span class="pk-seat empty">مقعد فارغ</span>'}</div>
        <button type="button" class="pk-join" data-pk-team="${team}">${PK_ICO.plus} أنا معكم <b data-pk-cnt="${team}">${team === 'blue' ? num0(ch.blue_supporters) : num0(ch.red_supporters)}</b></button>
        <button type="button" class="pk-giftbtn" data-pk-gift="${team}">🎁 أرسل هدية للفريق ${team === 'blue' ? 'الأزرق' : 'الأحمر'}</button>
      </div>`;
      const f = ov.querySelector('#pkFields');
      if (f) {
        f.innerHTML = col('blue', ch.blue_seats, 'الفريق الأزرق', 'blue') + '<div class="pk-vs2">VS</div>' + col('red', ch.red_seats, 'الفريق الأحمر', 'red');
        f.querySelectorAll('[data-pk-team]').forEach(btn => btn.onclick = async () => {
          const team = btn.dataset.pkTeam;
          if (!SOC.phone()) { try { await SOC.ensurePhone({ title: '⚔️ أنا معكم', note: 'أدخل رقمك للانضمام لصفّ المشجعين.' }); } catch (e) { } }
          if (!SOC.phone()) return;
          try {
            const d = await api('pk/support', { json: { code: code, phone: SOC.phone(), team: team } });
            const cB = f.querySelector('[data-pk-cnt="blue"]'), cR = f.querySelector('[data-pk-cnt="red"]');
            if (cB) cB.textContent = num0(d.blue_supporters);
            if (cR) cR.textContent = num0(d.red_supporters);
            toast('👏 انضممت لمشجعي الفريق ' + (team === 'blue' ? 'الأزرق' : 'الأحمر') + ' — أنت داعم الآن!');
          } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الانضمام')); }
        });
        f.querySelectorAll('[data-pk-gift]').forEach(btn => btn.onclick = () => SOC.pkGiftSheet(code, btn.dataset.pkGift));
      }
      const topBox = ov.querySelector('#pkTop');
      if (topBox) {
        const top = (ch.top || []);
        topBox.innerHTML = '<h4>👑 كبار الداعمين</h4>' + (top.length ? top.map(x => `<div class="pk-topit">${x.team === 'blue' ? '🔵' : '🔴'} ${esc(x.name || 'داعم')} <b>${num0(x.gems)} 💎</b></div>`).join('') : '<div class="pk-topit" style="color:#9aa8a0">لا داعمون بعد — كن أول من يدعم فريقك 💎</div>');
      }
    }
    async function poll() {
      try {
        const d = await api('pk/state?code=' + encodeURIComponent(code) + '&phone=' + encodeURIComponent(SOC.phone() || ''));
        if (!d || d.enabled === false) { ov.querySelector('#pkTimer').innerHTML = '⚠️<small>منظومة التحدّي غير مفعّلة بعد</small>'; return; }
        if (d.gone) { ov.querySelector('#pkTimer').innerHTML = '⚠️<small>التحدّي غير موجود</small>'; return; }
        const ch = Object.assign({}, d.challenge, { top: d.top || [] });
        paint(ch);
      } catch (e) { }
    }
    await poll();
    const tm = setInterval(() => { if (!document.body.contains(ov)) { clearInterval(tm); return; } poll(); }, 2200);
  };
  // 🎁 هدية داخل الساحة (تُقسَّم تلقائياً على مقاعد الفريق)
  SOC.pkGiftSheet = async function (code, team) {
    const me = SOC.phone(); if (!me) { toast('⚠️ أدخل رقمك أولاً'); return; }
    await SOC.gemsBalance();
    const teamName = team === 'blue' ? 'الفريق الأزرق' : 'الفريق الأحمر';
    const s = sheet('🎁 دعم ' + teamName, `<div class="soc-gift-bal">💎 رصيدك: <b id="pkGBal">${GEMS.jewels}</b> مجوهرة — ستُقسَّم هديتك بالتساوي على جميع لاعبي ${esc(teamName)}</div>
      <div class="soc-gift-grid">${Object.keys(GIFT_META).map(k => { const g = GIFT_META[k]; return `<button type="button" class="soc-gift-item" data-k="${k}"><b>${g.icon}</b><span>${g.name}</span><small>${g.price} 💎</small></button>`; }).join('')}</div>`);
    s.body.querySelectorAll('[data-k]').forEach(b => b.onclick = async () => {
      const k = b.dataset.k, g = GIFT_META[k];
      if (GEMS.jewels < g.price) { toast('💎 رصيدك لا يكفي — تحتاج ' + g.price + ' مجوهرة'); return; }
      b.disabled = true;
      try {
        const d = await api('pk/gift', { json: { code: code, phone: me, team: team, gift_key: k } });
        GEMS.jewels = Math.max(0, GEMS.jewels - g.price);
        const bb = s.ov.querySelector('#pkGBal'); if (bb) bb.textContent = GEMS.jewels;
        toast('🎁 ' + g.name + ' — نصيب كل لاعب ' + num0(d.share) + ' 💎');
        SOC.playGiftFx(k, SOC.name());
        s.close();
      } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإرسال')); b.disabled = false; }
    });
  };
  // 📲 مشاركة «روم تحدي وتشجيع» لدعوة الجمهور (ماسنجر/واتساب/سناب شات)
  SOC.pkShareMenu = function (ch) {
    if (!ch) return;
    const link = vrBase() + '/social.html?pk_challenge=' + encodeURIComponent(ch.code);
    const title = 'روم تحدّي ناري: فريق ' + (ch.host_name || 'الفريق الأزرق') + ' 🆚 فريق ' + (ch.opp_name || 'الفريق الأحمر') + ' — ادخل وشجّع فريقك!';
    const text = '⚔️ ' + title + '\nكونو في الموعد! اضغط هنا للدخول إلى روم التحدّي، اختر فريقك (أنا معكم) وأرسل الهدايا لدعم أبطال ثنية الحد!\n' + link;
    const s = sheet('📲 مشاركة التحدي لدعوة الجمهور', `
      <div class="vr-inv">
        <div style="font-size:12.5px;color:#b9c6dd;line-height:1.8;margin-bottom:4px">تظهر مشاركتك كـ <b style="color:#ffd9cf">روم تحدي وتشجيع مباشر</b> لا كرابط موقع تقني.</div>
        <a href="#" id="pkWhats"><span class="b" style="background:linear-gradient(140deg,#25D366,#128C7E)">wa</span> واتساب</a>
        <a href="#" id="pkMsg"><span class="b" style="background:linear-gradient(140deg,#0084FF,#005bd4)">m</span> ماسنجر</a>
        <a href="#" id="pkSnap"><span class="b" style="background:linear-gradient(140deg,#FFFC00,#e6c700);color:#111">sc</span> سناب شات</a>
        <a href="#" id="pkShare"><span class="b" style="background:linear-gradient(140deg,#2563EB,#7C3AED)">${PK_ICO.share}</span> مشاركة عبر التطبيقات (navigator.share)</a>
        <a href="#" id="pkCopy"><span class="b" style="background:linear-gradient(140deg,#06B6D4,#2563EB)">🔗</span> نسخ الرابط الذكي</a>
        <div style="font-size:11px;color:#93a3b8;margin-top:10px;word-break:break-all">${esc(link)}</div>
      </div>`);
    const open = u => window.open(u, '_blank');
    s.body.querySelector('#pkWhats').onclick = e => { e.preventDefault(); open('https://wa.me/?text=' + encodeURIComponent(text)); };
    s.body.querySelector('#pkMsg').onclick = e => { e.preventDefault(); open('fb-messenger://share?link=' + encodeURIComponent(link)); open('https://www.facebook.com/dialog/send?link=' + encodeURIComponent(link) + '&app_id=87741124305&redirect_uri=' + encodeURIComponent(link)); };
    s.body.querySelector('#pkSnap').onclick = e => { e.preventDefault(); open('https://www.snapchat.com/scan?attachmentUrl=' + encodeURIComponent(link)); };
    s.body.querySelector('#pkShare').onclick = async e => { e.preventDefault(); if (navigator.share) { try { await navigator.share({ title: title, text: text, url: link }); } catch (er) { } } else { try { await navigator.clipboard.writeText(text); toast('🔗 نُسخ الرابط — شاركه'); } catch (er) { toast('⚠️ تعذّر النسخ'); } } };
    s.body.querySelector('#pkCopy').onclick = async e => { e.preventDefault(); try { await navigator.clipboard.writeText(link); toast('🔗 نُسخ رابط التحدّي'); } catch (er) { toast('⚠️ تعذّر النسخ'); } };
  };
  // 🗓️ برمجة تحدٍّ مسبقاً (موعد + فريق أزرق + دعوة قائد أحمر)
  SOC.pkScheduleFlow = async function (roomId, roomName) {
    pkInjectCSS();
    if (!SOC.phone()) { try { await SOC.ensurePhone({ title: '⚔️ برمجة تحدي', note: 'أدخل رقمك لبرمجة تحدٍّ ضد غرفة/منافس.' }); } catch (e) { } }
    const me = SOC.phone(); if (!me) return;
    if (!(await SOC.showCharter())) return;
    let friends = [];
    try { const d = await api('friends?phone=' + encodeURIComponent(me)); friends = d.friends || []; } catch (e) { }
    const dt = new Date(Date.now() + 3600 * 1000);
    const pad = n => String(n).padStart(2, '0');
    const defDate = dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate());
    const defTime = pad(dt.getHours()) + ':' + pad(dt.getMinutes());
    const frRows = friends.map(f => `<label class="sf-card" style="width:100%;cursor:pointer;margin-bottom:6px"><input type="checkbox" class="pk-blue" value="${esc(f.phone)}" style="transform:scale(1.15)"><span class="sf-av">${userAvatarHTML(f.avatar_fid, '👤')}</span><span class="sf-nm">${esc(f.name || 'صديق')}</span></label>`).join('');
    const oppRows = friends.map(f => `<label class="sf-card" style="width:100%;cursor:pointer;margin-bottom:6px"><input type="radio" name="pkOpp" class="pk-opp" value="${esc(f.phone)}" style="transform:scale(1.15)"><span class="sf-av">${userAvatarHTML(f.avatar_fid, '👤')}</span><span class="sf-nm">${esc(f.name || 'صديق')}</span></label>`).join('');
    const s = sheet('⚔️ برمجة تحدي ضد غرفة / منافس (PK Battle)', `
      ${roomName ? `<div style="font-size:12.5px;color:#b9c6dd;margin-bottom:8px">🎙️ غرفتك: <b style="color:#f5d76e">${esc(roomName)}</b></div>` : ''}
      <label style="font-size:12px;color:#9aa8a0">🗓️ تاريخ بدء التحدّي</label>
      <input type="date" class="soc-field" id="pkDate" value="${esc(defDate)}">
      <label style="font-size:12px;color:#9aa8a0">⏰ ساعة البدء</label>
      <input type="time" class="soc-field" id="pkTime" value="${esc(defTime)}">
      <label style="font-size:12px;color:#9aa8a0">🏷️ عنوان التحدّي (اختياري)</label>
      <input class="soc-field" id="pkTitle" maxlength="120" placeholder="مثال: تحدي أساطير ثنية الحد">
      <div style="font-size:12.5px;color:#dbeafe;font-weight:900;margin:10px 0 6px">🔵 فريقي الأزرق — اختر أصدقاءك (المقاعد تُملأ تلقائياً)</div>
      ${friends.length ? frRows : '<div class="soc-empty">لا أصدقاء بعد — أضِف أصدقاء من «👥 زبائن ثنية الحد» ثم عُد لبرمجة التحدّي.</div>'}
      <div style="font-size:12.5px;color:#fecaca;font-weight:900;margin:12px 0 6px">🔴 قائد الفريق الأحمر — اختر منافسك وأرسل له الدعوة</div>
      ${friends.length ? oppRows : '<div class="soc-empty">تحتاج صديقاً واحداً على الأقل كقائد أحمر.</div>'}
      <button class="soc-prime" id="pkGo" style="margin-top:10px;background:linear-gradient(120deg,#ef4444,#f97316);border:none">⚔️ أرسل دعوة التحدّي لقائد الفريق الأحمر</button>`);
    s.body.querySelector('#pkGo').onclick = async () => {
      const btn = s.body.querySelector('#pkGo');
      const date = (s.body.querySelector('#pkDate').value || '').trim();
      const time = (s.body.querySelector('#pkTime').value || '').trim();
      const title = (s.body.querySelector('#pkTitle').value || '').trim();
      const blue = Array.from(s.body.querySelectorAll('.pk-blue:checked')).map(x => x.value);
      const oppEl = s.body.querySelector('.pk-opp:checked');
      const opp = oppEl ? oppEl.value : '';
      if (!date || !time) { toast('🗓️ حدّد تاريخ وساعة البدء'); return; }
      if (!blue.length) { toast('🔵 اختر أصدقاءك للفريق الأزرق'); return; }
      if (!opp) { toast('🔴 اختر قائد الفريق الأحمر'); return; }
      if (blue.includes(opp)) { toast('⚠️ لا يمكن أن يكون قائد الخصم في فريقك'); return; }
      btn.disabled = true; btn.textContent = '⏳ جارٍ إرسال الدعوة…';
      try {
        const d = await api('pk/create', { json: { phone: me, opp_phone: opp, scheduled_date: date, scheduled_time: time, title: title, blue_seats: blue, room_id: roomId || 0 } });
        s.close();
        toast('⚔️ أُرسلت دعوة التحدّي لقائد الفريق الأحمر ✅');
        SOC.pkRefreshActive();
        SOC.pkOpenArena(d.code);
      } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر إرسال الدعوة')); btn.disabled = false; btn.textContent = '⚔️ أرسل دعوة التحدّي لقائد الفريق الأحمر'; }
    };
  };
  // ✅ موافقة قائد الفريق الأحمر: ملء المقاعد + «موافق على التحدّي»
  SOC.pkAcceptFlow = async function (code, ch) {
    pkInjectCSS();
    let me = SOC.phone();
    if (!me) { try { await SOC.ensurePhone({ title: '⚔️ موافقة التحدّي', note: 'أدخل رقمك لقبول التحدّي وتجهيز فريقك الأحمر.' }); } catch (e) { } me = SOC.phone(); }
    if (!me) return;
    let friends = [];
    try { const d = await api('friends?phone=' + encodeURIComponent(me)); friends = d.friends || []; } catch (e) { }
    const frRows = friends.map(f => `<label class="sf-card" style="width:100%;cursor:pointer;margin-bottom:6px"><input type="checkbox" class="pk-red" value="${esc(f.phone)}" style="transform:scale(1.15)"><span class="sf-av">${userAvatarHTML(f.avatar_fid, '👤')}</span><span class="sf-nm">${esc(f.name || 'صديق')}</span></label>`).join('');
    const s = sheet('⚔️ دعوة تحدٍّ من ' + esc((ch && ch.host_name) || 'الفريق الأزرق'), `
      <div style="font-size:13px;color:#dbeafe;line-height:1.9;margin-bottom:8px">🔵 <b>${esc((ch && ch.host_name) || 'الفريق الأزرق')}</b> يتحدّاك في روم تحدٍّ مباشر${ch && ch.scheduled_at ? ' — الموعد: <b style="color:#f5d76e">' + esc(pkCountdownText(ch)) + '</b>' : ''}.</div>
      <div style="font-size:12.5px;color:#fecaca;font-weight:900;margin:8px 0 6px">🔴 جهّز فريقك الأحمر — اختر أصدقاءك في المقاعد</div>
      ${friends.length ? frRows : '<div class="soc-empty">لا أصدقاء بعد — يمكنك الموافقة وحدك وسينضم أصدقاؤك لاحقاً.</div>'}
      <button class="soc-prime" id="pkAccept" style="margin-top:10px;background:linear-gradient(120deg,#10B981,#06B6D4);border:none">✅ موافق على التحدي</button>
      <button class="soc-mini no" id="pkDecline" style="width:100%;margin-top:8px">🚫 اعتذار</button>`);
    s.body.querySelector('#pkAccept').onclick = async () => {
      const btn = s.body.querySelector('#pkAccept');
      const red = Array.from(s.body.querySelectorAll('.pk-red:checked')).map(x => x.value);
      btn.disabled = true; btn.textContent = '⏳…';
      try {
        await api('pk/accept', { json: { phone: me, code: code, red_seats: red } });
        s.close(); toast('✅ وافقت على التحدّي — سيظهر إعلان التحدّي للجمهور');
        SOC.pkRefreshActive();
        SOC.pkOpenArena(code);
      } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر القبول')); btn.disabled = false; btn.textContent = '✅ موافق على التحدي'; }
    };
    s.body.querySelector('#pkDecline').onclick = async () => {
      try { await api('pk/decline', { json: { phone: me, code: code } }); } catch (e) { }
      s.close(); toast('🚫 اعتذرت عن التحدّي');
    };
  };
  // 🔗 معالجة رابط التحدّي (?pk_challenge=CODE) — قبول للخصم أو فتح الساحة للجمهور
  SOC.pkHandleCode = async function (code) {
    code = String(code || '').trim().toUpperCase();
    if (!code) return;
    let d;
    try { d = await api('pk/view?code=' + encodeURIComponent(code) + '&phone=' + encodeURIComponent(SOC.phone() || '')); } catch (e) { toast('⚠️ ' + (e.message || 'التحدّي غير موجود')); return; }
    const ch = d && d.challenge;
    if (!ch) { toast('⚠️ التحدّي غير موجود'); return; }
    if (ch.role === 'opp' && ch.status === 'pending') return SOC.pkAcceptFlow(code, ch);
    return SOC.pkOpenArena(code);
  };
  SOC.pkConsumeLink = function () {
    try {
      const u = new URL(location.href);
      const code = u.searchParams.get('pk_challenge');
      if (!code) return;
      try { const u2 = new URL(location.href); u2.searchParams.delete('pk_challenge'); history.replaceState({}, '', u2.pathname + (u2.search || '') + (u2.hash || '')); } catch (e) { }
      setTimeout(() => { SOC.pkHandleCode(code); }, 700);
    } catch (e) { }
  };

  // 🛍️ زرّ التبديل العائم الدائم: العودة إلى خدمات ثنية الحد (يُعرض في صفحة التواصل الاجتماعي)
  SOC.mountSwitchButton = function () {
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'socBackServices'; b.className = 'soc-back-services';
    b.innerHTML = '🛍️ العودة إلى خدمات ثنية الحد';
    b.onclick = () => { location.href = '/'; };
    document.body.appendChild(b);
  };
  // عدّاد الأصدقاء المتصلين الآن (🟢) — يُغذّي شارة أيقونة التواصل الاجتماعي الحيّة
  SOC.refreshSocialBadge = async function () {
    const ph = SOC.phone(); const b = $('socSocialBdg');
    if (!ph || !b) { if (b) b.classList.add('hide'); return 0; }
    try { const d = await api('friends?phone=' + encodeURIComponent(ph)); const n = num0(d.online) || (d.friends || []).filter(f => f.online).length; b.textContent = n; b.classList.toggle('hide', !n); return n; }
    catch (e) { return 0; }
  };
  SOC.mountFollow = function (el) {
    if (!el) return;
    el.innerHTML = `<button type="button" class="soc-ubtn" id="socFwBtn" title="متابَعاتي — متاجري وكل من أتابعه">${HDR_ICO.store}<span class="bdg hide" id="socFwBdg" style="background:#D4AF37;color:#1a1408;font-weight:900">0</span></button>`;
    $('socFwBtn').onclick = () => SOC.openFollowing();
  };
  SOC.refreshFollowCount = async function () {
    const ph = SOC.phone(); if (!ph) { paintFollowBadge(0); return 0; }
    try { const d = await api('my/follows', { json: { phone: ph } }); const n = d.count || (d.shops || []).length || 0; paintFollowBadge(n); return n; }
    catch (e) { return 0; }
  };

  // 📰 زرّ المنشورات (بجانب 💬 الرسائل و 🔔 الإشعارات) — المنشورات لا تظهر إلا داخل نافذة مستقلة عند الضغط
  SOC.mountPosts = function (el) {
    if (!el) return;
    el.innerHTML = `<button type="button" class="soc-ubtn" id="socPostsBtn" title="📰 المنشورات">${HDR_ICO.posts}</button>`;
    $('socPostsBtn').onclick = () => SOC.openPosts();
  };
  SOC.openPosts = function () {
    const s = sheet('📰 المنشورات', '<div id="socPostsModal"></div>');
    const mount = s.body.querySelector('#socPostsModal');
    SOC.mountWall(mount);
  };

  // ❤️ متابَعاتي: قائمة سريعة بكل من يتابعه الزبون (محلات · كراء سيارات · أجرة/رحلات · حرفيون) للدخول لحسابه
  SOC.openFollowing = async function () {
    const phone = SOC.phone();
    const s = sheet('🏪 متابَعاتي', `<div id="socFwBody"><div class="soc-empty">⏳ جارٍ التحميل…</div></div>`);
    const body = s.ov.querySelector('#socFwBody'); if (!body) return;
    if (!phone) { body.innerHTML = '<div class="soc-empty">🏪 اضغط ➕ متابعة على أي محل أو مهني ليظهر هنا وتصل إليه فوراً.</div>'; return; }
    let d; try { d = await api('my/follows', { json: { phone } }); } catch (e) { body.innerHTML = `<div class="soc-empty">⚠️ ${esc(e.message)}</div>`; return; }
    const shops = d.shops || []; paintFollowBadge(d.count || shops.length);
    const feedBtn = '<button type="button" class="soc-prime" id="socFwFeed" style="margin-bottom:10px">📰 آخر منشورات المحلات التي أتابعها</button>';
    if (!shops.length) { body.innerHTML = feedBtn + '<div class="soc-empty">لا حسابات تتابعها بعد — تابع المحلات والكراء وسيارات الأجرة والحرفيين لتظهر هنا! 🏪</div>'; }
    else {
      const KIND = { shop: '🏪 محل', taxi: '🚕 كراء/أجرة', artisan: '🛠️ حرفي', clinic: '🩺 عيادة', est: '🏠 عقارات' };
      body.innerHTML = feedBtn + shops.map(sh => {
        const lg = logoUrl(sh.code, sh.logo);
        return `<div class="soc-u">
          <div class="soc-u-av">${lg ? `<img src="${esc(lg)}" alt="" onerror="this.parentNode.textContent='🏪'">` : '🏪'}</div>
          <div class="soc-u-main"><div class="soc-u-nm">${esc(sh.name || 'حساب')}</div>
            <div class="soc-u-sub">${KIND[sh.kind] || '🏬 حساب'}${sh.area ? ' · ' + esc(sh.area) : ''}${sh.specialization ? ' · ' + esc(sh.specialization) : ''}</div></div>
          <div class="soc-u-act"><button class="soc-mini ok" type="button" data-callf="${esc(sh.code)}" data-cname="${esc(sh.name || 'حساب')}" title="📞 مكالمة صوتية مجانية">📞</button><button class="soc-mini" type="button" data-goto="${esc(sh.code)}">👁️ فتح الحساب</button></div></div>`;
      }).join('');
      body.querySelectorAll('[data-goto]').forEach(b => b.onclick = () => { s.close(); location.href = '/shops.html#s-' + encodeURIComponent(b.dataset.goto); });
      // 📞 مكالمة صوتية مع الحساب المتابَع (محل · كراء · أجرة · حرفيّ) — دون كشف أي رقم هاتف
      body.querySelectorAll('[data-callf]').forEach(b => b.onclick = () => { SOC.startCall(null, { to_alias: 'sel:' + b.dataset.callf, context: 'follow', name: b.dataset.cname || 'حساب' }); });
    }
    body.querySelector('#socFwFeed').onclick = () => { s.close(); SOC.openFeed(); };
  };

  // 💬 مركز الرسائل: الحساب الرسمي مثبّت + سجل المحادثات من أول يوم + شريط الأصدقاء الأونلاين + فضاء الزبائن + الطلبات
  SOC.openMessages = async function () {
    const ph0 = SOC.phone();
    if (!ph0) { await SOC.ensurePhone({ title: '💬 الرسائل والمحادثات', note: 'أدخل رقمك لعرض رسائلك والتواصل مع الحساب الرسمي وزبائن ثنية الحد بأمان.' }); }
    const phone = SOC.phone(); if (!phone) return;
    const s = sheet('💬 الرسائل والمحادثات', `<div id="msgBody"><div class="soc-empty">⏳ جارٍ التحميل…</div></div>`);
    const body = s.ov.querySelector('#msgBody'); if (!body) return;
    let DISC = null;

    async function sendReq(to, after) {
      try { const d = await api('friends/request', { json: { from_phone: phone, to_phone: to } }); toast(d.status === 'friends' ? '✅ أصبحتما صديقين' : '📨 أُرسل طلب الإضافة'); DISC = null; if (after) after(); }
      catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإرسال')); }
    }
    async function respond(from, action) {
      try { await api('friends/respond', { json: { phone, from_phone: from, action } }); toast(action === 'accept' ? '✅ تم القبول' : action === 'reject' ? 'تم الرفض' : '🚫 تم الحظر'); DISC = null; render(); }
      catch (e) { toast('⚠️ ' + (e.message || 'تعذّر التنفيذ')); }
    }
    async function loadDiscover() {
      const box = s.ov.querySelector('#msgUsers'); if (!box) return;
      const qEl = s.ov.querySelector('#msgUserQ'); const q = ((qEl && qEl.value) || '').trim();
      if (!DISC) { box.innerHTML = '<div class="soc-empty">⏳…</div>'; try { const d = await api('users/discover?me=' + encodeURIComponent(phone)); DISC = d.users || []; } catch (e) { box.innerHTML = `<div class="soc-empty">⚠️ ${esc(e.message)}</div>`; return; } }
      let list = DISC;
      if (q.length >= 1) list = DISC.filter(u => String(u.name || '').indexOf(q) >= 0);
      if (!list.length) { box.innerHTML = '<div class="soc-empty">لا مستخدمين مطابقين.</div>'; return; }
      box.innerHTML = list.map(u => {
        let act;
        if (u.rel === 'friends') act = `<button class="soc-mini ok" type="button" data-chat="${esc(u.phone)}">💬</button><button class="soc-mini ok" type="button" data-call="${esc(u.phone)}" data-cname="${esc(u.name || '')}">📞</button>`;
        else if (u.rel === 'pending_out') act = '<span style="font-size:11.5px;color:#9aa8a0">⏳ طلب مُرسَل</span>';
        else if (u.rel === 'pending_in') act = `<button class="soc-mini ok" type="button" data-acc="${esc(u.phone)}">✅ قبول</button>`;
        else if (u.rel === 'blocked') act = '<span style="font-size:11.5px;color:#fca5a5">🚫 محظور</span>';
        else act = `<button class="soc-mini" type="button" data-add="${esc(u.phone)}">➕ إضافة</button>`;
        return userRow(u, act + `<button class="soc-mini gift" type="button" data-gift="${esc(u.phone)}" data-gname="${esc(u.name || '')}" title="🎁 أرسل هدية">🎁</button><button class="soc-mini" type="button" data-file="${esc(u.phone)}">👤</button>`);
      }).join('');
      box.querySelectorAll('[data-add]').forEach(b => b.onclick = () => sendReq(b.dataset.add, loadDiscover));
      box.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => respond(b.dataset.acc, 'accept'));
      box.querySelectorAll('[data-chat]').forEach(b => b.onclick = () => { s.close(); SOC.openChat(b.dataset.chat); });
      box.querySelectorAll('[data-call]').forEach(b => b.onclick = () => { s.close(); SOC.startCall(b.dataset.call, { name: b.dataset.cname }); });
      box.querySelectorAll('[data-gift]').forEach(b => b.onclick = () => SOC.giftToUser(b.dataset.gift, b.dataset.gname));
      box.querySelectorAll('[data-file]').forEach(b => b.onclick = () => SOC.openUserFile(b.dataset.file));
    }
    async function render() {
      let th = { threads: [] }, fr = {};
      try { th = await api('messages/threads?phone=' + encodeURIComponent(phone)); } catch (e) { }
      try { fr = await api('friends?phone=' + encodeURIComponent(phone)); } catch (e) { }
      const threads = th.threads || [], friends = fr.friends || [], inc = fr.incoming || [];
      paintMsgBadge(threads.reduce((n, x) => n + (x.unread || 0), 0) + inc.length);
      // 📝 ملاحظتي السريعة (محفوظة محلياً) تظهر كفقاعة فوق صورتي في الشريط العلوي
      let myNote = ''; try { myNote = localStorage.getItem('th_soc_note') || ''; } catch (e) { }
      const meName = SOC.name() || 'أنا';
      const myHTML = `<button class="soc-on" type="button" id="msgMyStory" title="إنشاء قصة / حالة">
          ${myNote ? `<span class="soc-on-note">${esc(myNote)}</span>` : ''}
          <span class="soc-on-av">${userAvatarHTML(PROFILE && PROFILE.avatar_fid, '👤')}<span class="soc-on-add">+</span></span>
          <span class="soc-on-name">${esc(meName)}</span></button>`;
      // 🟢 شريط الأصدقاء المتصلين الآن (وإن لم يكن أحد متصلاً نعرض الأصدقاء)
      const onFr = friends.filter(f => f.online); const barList = onFr.length ? onFr : friends;
      const onHTML = myHTML + barList.map(f => `<button class="soc-on" type="button" data-thphone="${esc(f.phone)}" title="${esc(f.name || 'صديق')}">
          <span class="soc-on-av">${userAvatarHTML(f.avatar_fid, '👤')}<span class="soc-on-dot${f.online ? ' on' : ''}"></span></span>
          <span class="soc-on-name">${esc(f.name || 'صديق')}</span>${f.playing && !f.playing_private ? `<button type="button" class="soc-playlive" data-livegame="${esc(f.playing)}" data-liveroom="${num0(f.room_no)}" data-livearena="${f.playing_arena ? '1' : '0'}">يلعب ${esc((GAMES[f.playing] && GAMES[f.playing].name) || 'لعبة')} الآن</button>` : ''}</button>`).join('');
      // 💬 قائمة المحادثات مرتّبة من الأحدث للأقدم (الوقت على اليسار)
      const rows = threads.map(t => {
        const o = t.other_info || {};
        const av = o.official ? '👑' : userAvatarHTML(o.avatar_fid, '👤');
        const sub = (t.last_mine ? 'أنت: ' : '') + chatPreview(t.last_kind, t.last_body);
        return `<div class="soc-mrow" data-thphone="${esc(t.other)}" data-sname="${esc(o.name || 'مستخدم')}">
          <div class="soc-mrow-av">${av}<span class="soc-mrow-dot${(o.online && !o.official) ? ' on' : ''}"></span></div>
          <div class="soc-mrow-main"><div class="soc-mrow-nm">${esc(o.name || 'مستخدم')}${o.official ? ' <span class="soc-ver">✔️ موثّق</span>' : ''}${t.pinned ? ' <span style="font-size:10px;color:#f5d76e">📌</span>' : ''}</div>
            <div class="soc-mrow-sub${t.last_mine ? '' : ' un'}">${esc(sub)}</div></div>
          <div class="soc-mrow-meta"><div class="soc-mrow-time">${t.last_at ? esc(relTime(t.last_at)) : ''}</div>${t.unread ? `<div class="soc-mrow-bdg">${t.unread}</div>` : ''}</div></div>`;
      }).join('') || '<div class="soc-empty">لا محادثات بعد — راسل الحساب الرسمي 👑 أو ابدأ مع صديق.</div>';
      // 📥 بطاقات طلبات الصداقة: بزرّين كبيرين (تأكيد ذهبي · حذف رمادي)
      const incRows = inc.length ? inc.map(r => `<div class="soc-req">
          <div class="soc-req-av" data-reqfile="${esc(r.phone)}">${userAvatarHTML(r.avatar_fid, '👤')}</div>
          <div class="soc-req-main"><div class="soc-req-nm">${esc(r.name || 'مستخدم')}</div><div class="soc-req-sub">${esc(r.masked || 'طلب صداقة جديد')}</div></div>
          <div class="soc-req-acts"><button class="soc-big ok" type="button" data-acc="${esc(r.phone)}">تأكيد</button><button class="soc-big no" type="button" data-rej="${esc(r.phone)}">حذف</button></div>
        </div>`).join('') : '<div class="soc-empty">لا طلبات إضافة واردة.</div>';
      const newbar = inc.length ? `<div class="soc-newbar" data-go="req"><b>صديق جديد على Theniet Go</b><span class="badge">جديد ${inc.length}</span></div>` : '';
      body.innerHTML = `
        <div class="soc-appbar">
          <div class="ttl">${UI_ICO.chats}<span>رسائل Theniet Go<small>تواصل فوري مع أصدقائك وزبائن ثنية الحد</small></span></div>
          <button class="soc-iconbtn sp" type="button" id="msgCompose" title="محادثة جديدة">${UI_ICO.compose}</button>
        </div>
        <div class="soc-search">${UI_ICO.search}<input id="msgSearch" maxlength="60" placeholder="ابحث عن صديق أو محادثة..."></div>
        <div class="soc-onb">${onHTML}</div>
        ${newbar}
        <div class="soc-caps">
          <button type="button" data-mtab="chats" class="on">${UI_ICO.chats} الدردشات</button>
          <button type="button" data-mtab="users">${UI_ICO.people} أصدقاء متصلون <span class="c">${onFr.length || friends.length}</span></button>
          <button type="button" data-mtab="req">${UI_ICO.plus} طلبات الصداقة${inc.length ? ' <span class="c" style="background:#ef4444;color:#fff">' + inc.length + '</span>' : ''}</button>
        </div>
        <div data-mpane="chats">
          <button type="button" class="soc-hall-btn" id="msgHall">${gicon('hall', 18)} صالة الألعاب — لودو · 8 بول · أونو · جاكارو</button>
          <div class="soc-rows">${rows}</div>
        </div>
        <div data-mpane="users" class="hide"><input class="soc-field" id="msgUserQ" maxlength="60" placeholder="🔍 ابحث في زبائن ثنية الحد بالاسم…"><div id="msgUsers"><div class="soc-empty">⏳…</div></div></div>
        <div data-mpane="req" class="hide">${incRows}</div>
        <div class="soc-mnav">
          <button type="button" data-mnav="chats" class="on">${UI_ICO.chats}<span>الدردشات</span></button>
          <button type="button" data-mnav="users">${UI_ICO.people}<span>الأصدقاء</span></button>
          <button type="button" data-mnav="notifs">${UI_ICO.bell}<span>الإشعارات</span></button>
          <button type="button" data-mnav="menu">${UI_ICO.menu}<span>القائمة</span></button>
        </div>`;
      const goTab = name => {
        body.querySelectorAll('[data-mtab]').forEach(x => x.classList.toggle('on', x.dataset.mtab === name));
        body.querySelectorAll('[data-mpane]').forEach(p => p.classList.toggle('hide', p.dataset.mpane !== name));
        body.querySelectorAll('[data-mnav]').forEach(x => x.classList.toggle('on', x.dataset.mnav === name));
        if (name === 'users') loadDiscover();
      };
      body.querySelectorAll('[data-mtab]').forEach(b => b.onclick = () => goTab(b.dataset.mtab));
      body.querySelectorAll('[data-mnav]').forEach(b => b.onclick = () => {
        const k = b.dataset.mnav;
        if (k === 'notifs') { s.close(); SOC.loadNotifs(true); return; }
        if (k === 'menu') { s.close(); SOC.openFriends(); return; }
        goTab(k);
      });
      body.querySelectorAll('.soc-mrow').forEach(el => el.onclick = () => { s.close(); SOC.openChat(el.dataset.thphone); });
      body.querySelectorAll('.soc-on[data-thphone]').forEach(b => b.onclick = e => { if (e.target.closest('.soc-playlive')) return; s.close(); SOC.openChat(b.dataset.thphone); });
      body.querySelectorAll('.soc-playlive').forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); s.close(); SOC.joinPublicLive({ game: b.dataset.livegame, room_no: num0(b.dataset.liveroom), arena: b.dataset.livearena === '1' }); });
      const cmp = body.querySelector('#msgCompose'); if (cmp) cmp.onclick = () => goTab('users');
      const myS = body.querySelector('#msgMyStory'); if (myS) myS.onclick = () => openNote();
      const hallBtn = s.ov.querySelector('#msgHall'); if (hallBtn) hallBtn.onclick = () => { SOC._gameCtx = null; SOC.openHall(); };
      body.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => respond(b.dataset.acc, 'accept'));
      body.querySelectorAll('[data-rej]').forEach(b => b.onclick = () => respond(b.dataset.rej, 'reject'));
      body.querySelectorAll('[data-reqfile]').forEach(b => b.onclick = () => SOC.openUserFile(b.dataset.reqfile));
      body.querySelectorAll('[data-go]').forEach(b => b.onclick = () => goTab(b.dataset.go));
      const sea = body.querySelector('#msgSearch'); if (sea) sea.oninput = () => {
        const q2 = (sea.value || '').trim().toLowerCase();
        body.querySelectorAll('.soc-mrow').forEach(el => { el.style.display = (!q2 || String(el.dataset.sname || '').toLowerCase().indexOf(q2) >= 0) ? '' : 'none'; });
        body.querySelectorAll('.soc-on[data-thphone]').forEach(el => { el.style.display = (!q2 || String(el.textContent || '').toLowerCase().indexOf(q2) >= 0) ? '' : 'none'; });
      };
      const q = s.ov.querySelector('#msgUserQ'); if (q) { let tmr = null; q.oninput = () => { clearTimeout(tmr); tmr = setTimeout(loadDiscover, 250); }; }
    }
    // 📝 محرّر الملاحظة السريعة (تُعرض كفقاعة فوق صورتي) — محفوظة محلياً
    function openNote() {
      let cur = ''; try { cur = localStorage.getItem('th_soc_note') || ''; } catch (e) { }
      const ns = sheet('📝 ملاحظة سريعة / حالة', `
        <div style="font-size:12.5px;color:#9aa8a0;margin-bottom:8px">اكتب حالة قصيرة تظهر فوق صورتك لأصدقائك في ثمينة الرسائل.</div>
        <input class="soc-field" id="ntIn" maxlength="60" placeholder="ما الذي يدور في بالك؟" value="${esc(cur)}">
        <div class="soc-caps" style="padding:2px 0 8px">${['كيف الحال؟', 'متوفر الآن', 'أنا مشغول', '☕ قهوة', '🎧 أسمع'].map(x => `<button type="button" data-nt="${esc(x)}">${esc(x)}</button>`).join('')}</div>
        <div class="soc-u-act" style="margin-top:6px">
          <button class="soc-big ok" type="button" id="ntSave">حفظ</button>
          <button class="soc-big no" type="button" id="ntDel">حذف</button>
        </div>`);
      const inp = ns.ov.querySelector('#ntIn');
      ns.ov.querySelectorAll('[data-nt]').forEach(b => b.onclick = () => { inp.value = b.dataset.nt; });
      ns.ov.querySelector('#ntSave').onclick = () => { try { localStorage.setItem('th_soc_note', (inp.value || '').trim()); } catch (e) { } toast('✅ حُفظت ملاحظتك'); ns.close(); render(); };
      ns.ov.querySelector('#ntDel').onclick = () => { try { localStorage.removeItem('th_soc_note'); } catch (e) { } ns.close(); render(); };
    }
    render();
  };

  // =====================================================================
  // ☁️ ZegoCloud — محرك الصوت/الفيديو الفوري فائق السرعة (Ultra-Low Latency)
  //    · يُجرَّب أولاً في الغرف الصوتية وغرف الألعاب والمكالمات 1-على-1.
  //    · عند أي تعذّر (انتهاء الدقائق التجريبية · ضعف الشبكة · حجب) يتحوّل
  //      تلقائياً في الخلفية (Smart Auto-Fallback) إلى محرك WebRTC/Relay
  //      المحلي الموجود — فلا تتوقّف أي غرفة أو مكالمة في التطبيق أبداً.
  //    · لا يُكرّر صوت المتحدث لنفسه: SDK لا يُعيد بثّك إليك، ونحن نستبعده صراحةً.
  // =====================================================================
  const ZG_APP_ID = 728298478;                                   // 🆔 معرّف تطبيق ZegoCloud الرسمي
  const ZG_SDK_CDNS = [
    'https://cdn.jsdelivr.net/npm/zego-express-engine-webrtc@3.13.0/ZegoExpressWebRTC.js',
    'https://cdn.jsdelivr.net/npm/zego-express-engine-webrtc/ZegoExpressWebRTC.js'
  ];
  let _zgNS = null, _zgSdkP = null, _zgEng = null, _zgRoom = null, _zgSeq = 0;
  const ZG = SOC.zego = { ok: false, ready: false, engine: null, localStream: null };

  // 📥 تحميل مكتبة ZegoExpressEngine الرسمية عبر CDN (تُحمَّل مرّة واحدة فقط عند الحاجة)
  function zgGlobalNs() {
    try {
      const w = window;
      if (w.ZegoExpressEngine) return w.ZegoExpressEngine;
      if (w.ZG && w.ZG.ZegoExpressEngine) return w.ZG.ZegoExpressEngine;
      if (w.ZG && typeof w.ZG === 'function') return w.ZG;
    } catch (e) { }
    return null;
  }
  function zgLoadSdk() {
    if (_zgNS) return Promise.resolve(_zgNS);
    if (_zgSdkP) return _zgSdkP;
    _zgSdkP = new Promise(function (resolve, reject) {
      const found = zgGlobalNs(); if (found) { _zgNS = found; return resolve(found); }
      let i = 0;
      const tryNext = function () {
        if (i >= ZG_SDK_CDNS.length) return reject(new Error('zego sdk unavailable'));
        const url = ZG_SDK_CDNS[i++];
        let settled = false;
        const s = document.createElement('script');
        s.src = url; s.async = true; s.setAttribute('data-zego', '1');
        const to = setTimeout(function () { if (settled) return; settled = true; tryNext(); }, 8000);
        s.onload = function () { if (settled) return; settled = true; clearTimeout(to); const ns = zgGlobalNs(); if (ns) { _zgNS = ns; resolve(ns); } else tryNext(); };
        s.onerror = function () { if (settled) return; settled = true; clearTimeout(to); tryNext(); };
        (document.head || document.documentElement).appendChild(s);
      };
      tryNext();
    });
    _zgSdkP = _zgSdkP.catch(function (e) { _zgSdkP = null; throw e; });
    return _zgSdkP;
  }
  // 🎫 جلب رمز الدخول الآمن من الخادم (Token04 يُولَّد في worker.js عبر Web Crypto)
  async function zgFetchToken(uid, rid) {
    const d = await api('zego/token?user_id=' + encodeURIComponent(String(uid)) + '&room_id=' + encodeURIComponent(String(rid)));
    if (!d || !d.token) throw new Error('no zego token');
    return d.token;
  }
  // ⚙️ إنشاء نسخة المحرك مرّة واحدة (Singleton) + ربط أحداث الغرفة
  async function zgGetEngine() {
    if (_zgEng) return _zgEng;
    const NS = await zgLoadSdk();
    let eng = null;
    try { eng = new NS(ZG_APP_ID, 'wss://webliveroom' + ZG_APP_ID + '-api.zego.im/ws'); } catch (e) { eng = null; }
    if (!eng) { try { eng = new NS(ZG_APP_ID, ''); } catch (e) { eng = null; } }
    if (!eng && typeof NS.createEngine === 'function') { try { eng = NS.createEngine(ZG_APP_ID, ''); } catch (e) { } }
    if (!eng) throw new Error('zego engine create failed');
    try { eng.on('roomStreamUpdate', async (roomID, updateType, streamList) => { try { await zgOnStreams(roomID, updateType, streamList); } catch (e) { console.error('roomStreamUpdate', e); } }); } catch (e) { }
    try { eng.on('roomStateChanged', function (rid, reason) { const R = _zgRoom; if (R && R.opts.voice && R.id === String(rid) && ZG.ok && /^(RECONNECT_FAILED|KICKOUT)$/.test(String(reason))) { ZG.leave(); if (R.opts.onLost && reason === 'RECONNECT_FAILED') R.opts.onLost(); } }); } catch (e) { }
    try { eng.on('tokenWillExpire', function (rid) { try { zgRenew(rid); } catch (e) { } }); } catch (e) { }
    _zgEng = eng; ZG.engine = eng;
    return eng;
  }
  function zgRenew(rid) {
    try {
      const R = _zgRoom; if (!R || String(R.id) !== String(rid)) return;
      zgFetchToken(R.self, R.id).then(function (tk) { try { _zgEng.renewToken(tk); } catch (e) { } }).catch(function () { });
    } catch (e) { }
  }
  function zgSafe(s, max) {
    const x = String(s == null ? '' : s).replace(/[^0-9A-Za-z_-]/g, '');
    return (x || 'u').slice(0, max || 64);
  }
  function zgAsMedia(stream) {
    try {
      if (!stream) return null;
      if (typeof MediaStream !== 'undefined' && stream instanceof MediaStream) return stream;
      if (typeof stream.getMediaStream === 'function') { const m = stream.getMediaStream(); if (m) return m; }
      if (stream.mediaStream) return stream.mediaStream;
      if (typeof stream.getTracks === 'function') return new MediaStream(stream.getTracks());
    } catch (e) { }
    return null;
  }
  function zgAttachRemote(R, sid, raw) {
    const ms = zgAsMedia(raw) || raw;
    let el = null;
    try {
      if (!R.opts.video && _zgEng && typeof _zgEng.createRemoteStreamView === 'function' && raw) {
        const view = _zgEng.createRemoteStreamView(raw);
        el = document.createElement('audio');
        el.autoplay = true; el.playsInline = true; el.muted = false; el.volume = 1;
        el.setAttribute('playsinline', '');
        el.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:0;bottom:0';
        document.body.appendChild(el);
        view.play(el, { enableAutoplayDialog: false });
        R.views[sid] = view;
      }
    } catch (e) { el = null; }
    if (!el && !R.opts.video) {
      try {
        el = document.createElement('audio');
        el.autoplay = true; el.playsInline = true; el.muted = false; el.volume = 1;
        el.setAttribute('playsinline', '');
        el.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:0;bottom:0';
        if (ms && typeof MediaStream !== 'undefined' && ms instanceof MediaStream) el.srcObject = ms;
        document.body.appendChild(el);
        const p = el.play(); if (p && p.catch) p.catch(function () { });
      } catch (e) { el = null; }
    }
    if (el) R.els[sid] = el;
    return ms;
  }
  // 🔇 استبعاد بثّ المتحدث لنفسه (حتى لا يسمع أحدٌ صوته هو)
  function zgSelfSkip(R, sid, uid) {
    if (!R) return true;
    if (sid && R.selfStream && String(sid) === String(R.selfStream)) return true;
    if (sid && R.pubSid && String(sid) === String(R.pubSid)) return true;
    if (uid && String(uid) === String(R.self)) return true;
    if (sid && R.self && (String(sid) === String(R.self) || String(sid).slice(-String(R.self).length - 1) === ('_' + R.self))) return true;
    return false;
  }
  function zgStreamKey(stream) {
    return (stream && (stream.streamID || stream.streamId)) || '';
  }
  function zgDropAudio(R, sid) {
    const audio = R && R.els && R.els[sid];
    if (!audio) return;
    try { audio.pause(); audio.srcObject = null; audio.remove(); } catch (e) { }
    try { const i = _vrRemoteAudio.indexOf(audio); if (i >= 0) _vrRemoteAudio.splice(i, 1); } catch (e) { }
    delete R.els[sid];
  }
  async function zgOnStreams(roomID, updateType, streamList) {
    const R = _zgRoom; if (!R || String(R.id) !== String(roomID)) return;
    const mine = R.pubSid || R.selfStream || '';
    const list = streamList || [];
    if (updateType === 'ADD') {
      for (let i = 0; i < list.length; i++) {
        const stream = list[i] || {};
        const sid = zgStreamKey(stream);
        if (!sid || sid === mine || R.streams[sid]) continue;
        try {
          const remoteStream = await _zgEng.startPlayingStream(sid);
          if (_zgRoom !== R) { try { _zgEng.stopPlayingStream(sid); } catch (e) { } return; }
          const ms = zgAsMedia(remoteStream) || remoteStream;
          const audio = document.createElement('audio');
          audio.autoplay = true;
          audio.playsInline = true;
          audio.setAttribute('playsinline', '');
          audio.setAttribute('autoplay', '');
          audio.setAttribute('data-zg-stream', sid);
          audio.srcObject = remoteStream;
          audio.muted = false;
          audio.volume = 1.0;
          document.body.appendChild(audio);
          R.els[sid] = audio;
          R.streams[sid] = remoteStream;
          _vrRemoteAudio.push(audio);
          const uid = (stream.user && (stream.user.userID || stream.user.userId)) || stream.userID || sid;
          R.uidMap[uid] = sid; R.uids[uid] = 1;
          audio.play().catch(err => { console.error('تعذّر تشغيل صوت الطرف الآخر', sid, err); });
          try { if (R.opts.onStream) R.opts.onStream(sid, ms, uid); } catch (e) { }
        } catch (e) { console.error('startPlayingStream', sid, e); }
      }
    } else if (updateType === 'DELETE') {
      for (let i = 0; i < list.length; i++) {
        const sid = zgStreamKey(list[i] || {});
        if (!sid) continue;
        try { _zgEng.stopPlayingStream(sid); } catch (e) { }
        zgDropAudio(R, sid);
        let key = sid;
        try { Object.keys(R.uidMap).forEach(k => { if (R.uidMap[k] === sid) { key = k; delete R.uidMap[k]; } }); } catch (e) { }
        try { delete R.uids[key]; delete R.streams[sid]; } catch (e) { }
        try { if (R.opts.offStream) R.opts.offStream(sid, key); } catch (e) { }
      }
    }
  }

  // 🚪 دخول غرفة Zego (true = نجح، false = تعذّر → Auto-Fallback إلى WebRTC)
  ZG.join = async function (roomId, userId, userName, opts) {
    try {
      opts = opts || {};
      const eng = await zgGetEngine();
      const rid = String(roomId || ''), uid = String(userId || '');
      if (!rid || !uid) throw new Error('zego room or user missing');
      if (_zgRoom && _zgRoom.id === rid && _zgRoom.self === uid) { _zgRoom.opts = opts; ZG.ok = true; ZG.ready = true; return true; }
      if (_zgRoom) { try { await ZG.leave(); } catch (e) { } }
      const token = await zgFetchToken(uid, rid);
      _zgRoom = { id: rid, self: uid, opts: opts, streams: {}, uidMap: {}, uids: {}, selfStream: null, pubSid: null, els: {}, views: {}, pending: {}, want: {}, keyOf: {}, pubGen: 0 };
      const res = await eng.loginRoom(rid, token, { userID: uid, userName: String(userName || uid).slice(0, 64) }, { userUpdate: true });
      const bad = res === false || (res && typeof res === 'object' && Number(res.errorCode) > 0);
      if (bad) { _zgRoom = null; throw new Error('zego login failed'); }
      ZG.ok = true; ZG.ready = true;
      const pullLive = function () {
        try {
          const R = _zgRoom; if (!R || !_zgEng || typeof _zgEng.getRoomStreamList !== 'function') return;
          const cur = _zgEng.getRoomStreamList(R.id);
          const list = (cur && (cur.streamList || cur.streams)) || (Array.isArray(cur) ? cur : []);
          if (list && list.length) zgOnStreams(R.id, 'ADD', list);
        } catch (e) { }
      };
      setTimeout(pullLive, 40);
      try { if (_zgRoom.scan) clearInterval(_zgRoom.scan); } catch (e) { }
      _zgRoom.scan = setInterval(pullLive, 1000);
      return true;
    } catch (e) {
      try { if (_zgEng && _zgRoom) _zgEng.logoutRoom(_zgRoom.id); } catch (e2) { }
      _zgRoom = null; ZG.ok = false; ZG.ready = false; return false;
    }
  };
  // 🚪 مغادرة الغرفة وإيقاف كل بثّ/استقبال (يُستدعى عند الخروج فقط)
  ZG.leave = async function () {
    const R = _zgRoom; _zgRoom = null; ZG.ok = false; ZG.ready = false;
    try { if (R && R.scan) clearInterval(R.scan); } catch (e) { }
    if (R && R.opts.voice) {
      Object.keys(R.els).forEach(sid => { try { _zgEng.stopPlayingStream(sid); } catch (e) { } zgVoiceDrop(R, sid); });
      if (R.pubSid) { try { _zgEng.stopPublishingStream(R.pubSid); } catch (e) { } }
      zgVoiceFree(R.zegoStream); R.pubSid = null; R.zegoStream = null;
    }
    try {
      if (R) Object.keys(R.streams).forEach(function (sid) {
        try { _zgEng.stopPlayingStream(sid); } catch (e) { }
        try { if (R.els && R.els[sid]) { R.els[sid].srcObject = null; R.els[sid].remove(); } } catch (e) { }
      });
    } catch (e) { }
    try { if (_zgEng && R && R.pubSid) _zgEng.stopPublishingStream(R.pubSid); else if (_zgEng) _zgEng.stopPublishingStream(); } catch (e) { }
    try { if (_zgEng) _zgEng.stopPreview(); } catch (e) { }
    try { if (R && _zgEng) await _zgEng.logoutRoom(R.id); } catch (e) { }
  };
  // 🎙️ بدء بثّ صوتي (أو صوتي+مرئي) عالي الجودة — يُنشئ تيار الالتقاط تلقائياً عند الحاجة
  ZG.publish = async function (streamId, mediaStream, video) {
    const sid = String(streamId || '');
    try {
      const eng = _zgEng; if (!eng || !_zgRoom || !sid) return false;
      try { if (_zgRoom.pubSid && _zgRoom.pubSid !== sid) eng.stopPublishingStream(_zgRoom.pubSid); } catch (e) { }
      _zgRoom.selfStream = sid;
      _zgRoom.pubSid = sid;
      let ls = null;
      try {
        ls = await eng.createStream({ camera: { audio: true, video: !!video } });
      } catch (e) {
        console.error('رفض المتصفح إذن الميكروفون أو تعذّر إنشاء البث', e);
        _zgRoom.selfStream = null; _zgRoom.pubSid = null;
        throw e;
      }
      if (!ls) { _zgRoom.selfStream = null; _zgRoom.pubSid = null; return false; }
      _zgRoom.zegoStream = ls;
      let published = false;
      try {
        const r = await eng.startPublishingStream(sid, ls);
        published = r !== false;
      } catch (e) { console.error('startPublishingStream', sid, e); published = false; }
      if (!published) { _zgRoom.selfStream = null; _zgRoom.pubSid = null; return false; }
      try {
        ZG.localStream = (typeof ls.getMediaStream === 'function') ? ls.getMediaStream() : (ls instanceof MediaStream ? ls : (mediaStream || null));
      } catch (e) { ZG.localStream = mediaStream || null; }
      if (ZG.localStream && ZG.localStream.getAudioTracks) ZG.localStream.getAudioTracks().forEach(function (t) { t.enabled = true; });
      return true;
    } catch (e) {
      try { if (_zgRoom && _zgRoom.pubSid === sid) { _zgRoom.selfStream = null; _zgRoom.pubSid = null; } } catch (e2) { }
      if (e && /NotAllowed|Permission|denied/i.test(String(e.name || '') + String(e.message || e.msg || ''))) throw e;
      return false;
    }
  };
  ZG.unpublish = function () {
    try { if (_zgEng && _zgRoom && _zgRoom.pubSid) _zgEng.stopPublishingStream(_zgRoom.pubSid); else if (_zgEng) _zgEng.stopPublishingStream(); } catch (e) { }
    try { if (_zgRoom && _zgRoom.zegoStream && typeof _zgRoom.zegoStream.destroy === 'function') _zgRoom.zegoStream.destroy(); } catch (e) { }
    try { if (_zgRoom) { _zgRoom.selfStream = null; _zgRoom.pubSid = null; _zgRoom.zegoStream = null; } } catch (e) { }
  };
  ZG.muteMic = function (m) { try { if (_zgEng) _zgEng.muteMicrophone(!!m); } catch (e) { } };
  ZG.muteCamera = function (m) { try { if (_zgEng) _zgEng.mutePublishStreamVideo(!!m); } catch (e) { } };
  ZG.useFrontCamera = function (front) { try { if (_zgEng && typeof _zgEng.useFrontCamera === 'function') _zgEng.useFrontCamera(!!front); } catch (e) { } };
  ZG.heard = function (uid) { try { return !!(_zgRoom && _zgRoom.uids && (_zgRoom.uids[uid] || _zgRoom.uids[zgSafe(uid)])); } catch (e) { return false; } };
  ZG.active = function () { return !!(_zgRoom && ZG.ok); };
  // =====================================================================
  //  🎙️ مسار الصوت المخصّص للغرفة الصوتية (يعمل فقط مع opts.voice — لا يغيّر سلوك الألعاب والمكالمات)
  // =====================================================================
  function zgVoiceTryPlay(R, sid) {
    const el = R.els[sid]; if (!el || !el.srcObject) return;
    try {
      const p = el.play();
      if (p && p.then) p.then(() => { if (R.opts.onBlocked && !ZG.voiceBlocked()) R.opts.onBlocked(false); })
        .catch(e => { if (e && e.name === 'NotAllowedError' && R.opts.onBlocked) R.opts.onBlocked(true); });
    } catch (e) { }
  }
  function zgVoiceDrop(R, sid) {
    const el = R.els[sid];
    if (el) {
      try { el.pause(); el.srcObject = null; el.remove(); } catch (e) { }
      const i = _vrRemoteAudio.indexOf(el); if (i >= 0) _vrRemoteAudio.splice(i, 1);
      delete R.els[sid];
    }
    const key = R.keyOf[sid];
    delete R.streams[sid]; delete R.keyOf[sid];
    if (key && R.uidMap[key] === sid) { delete R.uidMap[key]; delete R.uids[key]; try { R.opts.offStream && R.opts.offStream(sid, key); } catch (e) { } }
  }
  async function zgVoicePlay(R, sid, uid, tries) {
    if (!sid || R.streams[sid] || R.pending[sid] || zgSelfSkip(R, sid, uid)) return;
    const tok = R.pending[sid] = {};
    let raw = null;
    try { raw = await _zgEng.startPlayingStream(sid, { audio: true, video: false, roomID: R.id }); } catch (e) { raw = null; }
    if (_zgRoom !== R || R.pending[sid] !== tok) { if (raw && !(_zgRoom === R && (R.pending[sid] || R.streams[sid]))) { try { _zgEng.stopPlayingStream(sid); } catch (e) { } } return; }
    delete R.pending[sid];
    const ms = zgAsMedia(raw);
    if (!ms) { if ((tries || 0) < 4) setTimeout(() => { if (_zgRoom === R && R.want[sid]) zgVoicePlay(R, sid, uid, (tries || 0) + 1); }, 1200); return; }
    const key = uid || sid;
    if (R.uidMap[key] && R.uidMap[key] !== sid) zgVoiceStop(R, R.uidMap[key]);   // تيار واحد لكل متحدث
    const el = document.createElement('audio');
    el.autoplay = true; el.playsInline = true; el.setAttribute('playsinline', ''); el.setAttribute('data-vr-audio', key);
    el.muted = false; el.volume = 1; el.srcObject = ms;
    el.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:0;bottom:0';
    document.body.appendChild(el);
    R.els[sid] = el; R.streams[sid] = raw; R.keyOf[sid] = key; R.uidMap[key] = sid; R.uids[key] = 1;
    _vrRemoteAudio.push(el);
    try { R.opts.onStream && R.opts.onStream(sid, ms, key); } catch (e) { }
    zgVoiceTryPlay(R, sid);
  }
  function zgVoiceStop(R, sid) {
    delete R.pending[sid];
    try { _zgEng.stopPlayingStream(sid); } catch (e) { }
    zgVoiceDrop(R, sid);
  }
  function zgVoiceStreams(R, add, arr) {
    arr.forEach(s0 => {
      const sid = s0 && (s0.streamID || s0.streamId); if (!sid) return;
      const uid = (s0.user && (s0.user.userID || s0.user.userId)) || s0.userID || null;
      if (add) { R.want[sid] = 1; zgVoicePlay(R, sid, uid); }   // استقبال كل المتحدثين بالتوازي
      else { delete R.want[sid]; zgVoiceStop(R, sid); }
    });
  }
  function zgVoiceFree(ls) {
    if (!ls) return;
    try { if (typeof ls.destroy === 'function') ls.destroy(); else _zgEng.destroyStream(ls); } catch (e) { }
    try { const m = zgAsMedia(ls); if (m) m.getTracks().forEach(t => t.stop()); } catch (e) { }
  }
  ZG.voicePublish = async function (streamId) {
    const R = _zgRoom, eng = _zgEng, sid = String(streamId || '');
    if (!R || !R.opts.voice || !eng) return null;
    ZG.voiceUnpublish();
    const gen = R.pubGen;
    const cfg = { camera: { audio: true, video: false, AEC: true, AGC: true, ANS: true } };
    let ls;
    try { ls = await eng.createStream({ camera: { audio: true, video: false } }); }
    catch (e) {
      console.error('رفض المتصفح إذن الميكروفون', e);
      throw e;
    }
    if (_zgRoom !== R || gen !== R.pubGen) { zgVoiceFree(ls); return null; }
    R.selfStream = R.pubSid = sid; R.zegoStream = ls;
    try { eng.muteMicrophone(false); } catch (e) { }
    let ok = false;
    try { ok = (await eng.startPublishingStream(sid, ls)) !== false; } catch (e) { console.error('startPublishingStream', sid, e); ok = false; }
    if (!ok) { ZG.voiceUnpublish(); return null; }
    return zgAsMedia(ls) || true;
  };
  ZG.voiceUnpublish = function () {
    const R = _zgRoom; if (!R || !R.opts.voice) return;
    R.pubGen = (R.pubGen || 0) + 1;
    if (R.pubSid) { try { _zgEng.stopPublishingStream(R.pubSid); } catch (e) { } }
    zgVoiceFree(R.zegoStream);
    R.pubSid = null; R.zegoStream = null;
  };
  ZG.voiceMuteRemote = function (uid, m) { const R = _zgRoom; const el = R && R.uidMap[uid] && R.els[R.uidMap[uid]]; if (el) el.muted = !!m; };
  ZG.voiceBlocked = function () { const R = _zgRoom; return !!R && Object.keys(R.els).some(k => R.els[k].paused); };
  ZG.voiceResume = function () { const R = _zgRoom; if (R && R.opts.voice) Object.keys(R.els).forEach(k => { if (R.els[k].paused) zgVoiceTryPlay(R, k); }); };
  ZG.voiceIn = function (roomId) { return !!(_zgRoom && _zgRoom.opts.voice && ZG.ok && _zgRoom.id === String(roomId)); };
  ZG.preload = function () { zgLoadSdk().catch(() => { }); };

  // 🎥 التقاط الميكروفون + الكاميرا معاً لمكالمات الفيديو (نفس قيود الصوت النقيّة)
  const micGetUserMediaAV = () => navigator.mediaDevices.getUserMedia({
    audio: MIC_AUDIO,
    video: { facingMode: (window.__callFacing || 'user'), width: { ideal: 640 }, height: { ideal: 480 } }
  });

  // 🎬 وصول بثّ الطرف الآخر فوراً عبر ZegoCloud (فيديو يملأ الشاشة أو صوت فقط)
  function callZgStream(sid, ms, uid) {
    if (!CURCALL) return;
    try {
      if (CURCALL.video) {
        const rv = CURCALL.ov && CURCALL.ov.querySelector('#socCallRvid');
        if (rv) { rv.srcObject = ms; try { rv.play && rv.play().catch(() => { }); } catch (e) { } CURCALL.remoteEl = rv; }
        try { const av = CURCALL.ov.querySelector('.soc-call-av'); if (av) av.style.display = 'none'; } catch (e) { }
      } else {
        try { callStatus('🟢 متصل — تكلم الآن', true); } catch (e) { }
      }
    } catch (e) { }
    try { callStatus('🟢 متصل — تكلم الآن', true); } catch (e) { }
  }
  function callZgOff(sid, uid) {
    try { if (CURCALL && CURCALL.video) { const rv = CURCALL.ov.querySelector('#socCallRvid'); if (rv) rv.srcObject = null; } } catch (e) { }
  }
  // 🚀 محاولة تشغيل المكالمة عبر ZegoCloud (1-on-1): الانضمام للغرفة + نشر الصوت/الفيديو
  //    true = نجح (المسار الأساسي) — false = تعذّر → Auto-Fallback إلى WebRTC المحلي
  async function zegoStartCall(callId, me, name, video) {
    try {
      const rid = 'call_' + callId;
      const uid = String(me);
      const ok = await SOC.zego.join(rid, uid, SOC.name() || name || uid, { video: !!video, onStream: callZgStream, offStream: callZgOff });
      if (!ok) return false;
      if (CURCALL) CURCALL.zgOk = true;
      // المتصل والمُجيب: loginRoom ثم createStream ثم startPublishingStream بنفس المعرّف
      const pub = await SOC.zego.publish('call_' + callId + '_' + uid, null, !!video);
      const stream = SOC.zego.localStream || null;
      if (CURCALL) { CURCALL.stream = stream; CURCALL.zgOk = !!pub; }
      if (!pub) { try { SOC.zego.leave(); } catch (e) { } if (CURCALL) CURCALL.zgOk = false; return false; }
      if (video && CURCALL && CURCALL.ov && stream) {
        const lv = CURCALL.ov.querySelector('#socCallLvid');
        if (lv) { lv.srcObject = stream; try { lv.play(); } catch (e) { } }
        try { const av = CURCALL.ov.querySelector('.soc-call-av'); if (av) av.style.display = 'none'; } catch (e) { }
      }
      try { callStatus('🟢 متصل — تكلم الآن', true); } catch (e) { }
      return true;
    } catch (e) { try { SOC.zego.leave(); } catch (er) { } if (CURCALL) CURCALL.zgOk = false; return false; }
  }
  // 🔄 قلب الكاميرا (أمامية/خلفية) أثناء مكالمة الفيديو — يعمل مع Zego و WebRTC
  async function flipCamera() {
    if (!CURCALL || !CURCALL.video) return;
    window.__callFacing = (window.__callFacing === 'environment') ? 'user' : 'environment';
    const front = window.__callFacing === 'user';
    if (CURCALL.zgOk) { try { SOC.zego.useFrontCamera(front); } catch (e) { } }
    if (!CURCALL.zgOk && CURCALL.pc && CURCALL.stream) {
      try {
        const ns = await navigator.mediaDevices.getUserMedia({ video: { facingMode: window.__callFacing }, audio: false });
        const nt = ns.getVideoTracks()[0], old = CURCALL.stream.getVideoTracks()[0];
        const sender = CURCALL.pc.getSenders().find(s => s.track && s.track.kind === 'video');
        if (sender && nt) await sender.replaceTrack(nt);
        if (old) { CURCALL.stream.removeTrack(old); try { old.stop(); } catch (e) { } }
        if (nt) CURCALL.stream.addTrack(nt);
        const lv = CURCALL.ov && CURCALL.ov.querySelector('#socCallLvid'); if (lv) lv.srcObject = CURCALL.stream;
      } catch (e) { toast('⚠️ تعذّر قلب الكاميرا'); }
    }
  }

  // ===============================================================
  //  📞 المكالمات الصوتية المجانية داخل التطبيق (WebRTC عبر إشارات D1) — بلا كشف أرقام الهواتف
  // ===============================================================
  // 🌐 خوادم STUN + TURN المجانية على منفذ 443 (OpenRelay/Metered) — تخترق شبكات 4G المحمولة وتُوصِل الصوت فوراً (<200ms)
  const CALL_ICE = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:80?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
    ],
    iceCandidatePoolSize: 4,
    bundlePolicy: 'max-bundle'
  };
  let CURCALL = null, CALL_CURSOR = 0, CALL_WATCH = null, CALL_POLL_FAST = null, CALL_POLL_RELAY = null;
  const PEND_OFFER = {}, SEEN_RING = {};

  // 🎛️ أزرار شاشة المكالمة: 🎙️ كتم المايك · 🔊 مكبّر الصوت · ❌ إنهاء (أحمر)
  function ensureCallCtrls(ovArg) {
    const ov = ovArg || (CURCALL && CURCALL.ov); if (!ov) return;
    const acts = ov.querySelector('#socCallActs'); if (!acts) return;
    if (!acts.querySelector('#ccMute')) {
      acts.insertAdjacentHTML('afterbegin', `<button class="soc-call-btn mute" id="ccMute" title="كتم / فتح المايك">${UI_ICO.mic}</button>`);
      acts.querySelector('#ccMute').onclick = () => {
        const b = acts.querySelector('#ccMute'); const on = b.dataset.on !== '1';
        b.dataset.on = on ? '1' : '0';
        if (CURCALL && CURCALL.stream) CURCALL.stream.getAudioTracks().forEach(t => t.enabled = !on);
        b.classList.toggle('on', on); b.innerHTML = on ? UI_ICO.micOff : UI_ICO.mic;
      };
    }
    if (!acts.querySelector('#ccSpk')) {
      acts.insertAdjacentHTML('afterbegin', `<button class="soc-call-btn spk" id="ccSpk" title="مكبّر الصوت">${UI_ICO.spk}</button>`);
      acts.querySelector('#ccSpk').onclick = () => {
        const b = acts.querySelector('#ccSpk'); const off = b.dataset.off !== '1';
        b.dataset.off = off ? '1' : '0';
        try { if (CURCALL && CURCALL.audio) { CURCALL.audio.muted = off; CURCALL.audio.volume = off ? 0 : 1; } } catch (e) { }
        try { _vrRemoteAudio.forEach(a => { a.muted = off; }); } catch (e) { }
        b.classList.toggle('on', off); b.innerHTML = off ? UI_ICO.spkOff : UI_ICO.spk;
      };
    }
    if (!acts.querySelector('#ccEnd')) {
      acts.insertAdjacentHTML('beforeend', `<button class="soc-call-btn end" id="ccEnd" title="إنهاء المكالمة">${UI_ICO.hangup}</button>`);
      acts.querySelector('#ccEnd').onclick = () => endCall(true);
    }
    // 🔄 زرّ قلب الكاميرا (مكالمات الفيديو فقط)
    if (CURCALL && CURCALL.video && !acts.querySelector('#ccCam')) {
      acts.insertAdjacentHTML('beforeend', `<button class="soc-call-btn cam" id="ccCam" title="قلب الكاميرا">${UI_ICO.video}</button>`);
      acts.querySelector('#ccCam').onclick = () => { try { flipCamera(); } catch (e) { } };
    }
  }
  // ⏱️ عدّاد وقت المكالمة الحيّ (00:00 تصاعدي) — يُلغى في endCall
  function callTimerStart(ovArg) {
    const ov = ovArg || (CURCALL && CURCALL.ov); if (!ov) return;
    const el = ov.querySelector('#ccTimer'); if (!el) return;
    if (CURCALL && CURCALL.timer) return;
    el.style.display = '';
    const t0 = Date.now();
    const tick = () => {
      if (!CURCALL || CURCALL.ov !== ov) return;
      const s = Math.floor((Date.now() - t0) / 1000);
      el.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    };
    tick();
    try { if (CURCALL) CURCALL.timer = setInterval(tick, 1000); } catch (e) { }
  }
  function callStatus(text, showCtrls) {
    const st = $('socCallSt'); if (st) st.textContent = text;
    if (!showCtrls || !CURCALL || !CURCALL.ov) return;
    ensureCallCtrls();
    callTimerStart();
  }
  function callOverlay(name, avatarFid, statusText, video) {
    const ov = document.createElement('div'); ov.className = 'soc-ov';
    ov.innerHTML = `<div class="soc-call${video ? ' soc-call-video' : ''}">
      ${video ? '<video class="soc-call-rvid" id="socCallRvid" autoplay playsinline></video><video class="soc-call-lvid" id="socCallLvid" autoplay playsinline muted></video>' : ''}
      <div class="soc-call-av">${avatarFid ? `<img src="${esc(userAvatarUrl(avatarFid))}" alt="">` : '👤'}</div>
      <div class="soc-call-nm">${esc(name || 'مستخدم')}</div>
      <div class="soc-call-st" id="socCallSt">${esc(statusText || '')}</div>
      <div class="soc-call-timer" id="ccTimer" style="display:none">00:00</div>
      <div class="soc-call-acts" id="socCallActs"></div></div>`;
    document.body.appendChild(ov); return ov;
  }
  function endCall(signal) {
    if (!CURCALL) return;
    const c = CURCALL; CURCALL = null;
    try { if (signal) { const me = SOC.phone(); api('calls/signal', { json: { call_id: c.id, from_phone: me || c.me, type: 'end' } }).catch(() => { }); } } catch (e) { }
    try { SOC.zego.leave(); } catch (e) { }   // ☁️ مغادرة غرفة Zego وإيقاف كل بثّ/استقبال
    try { const lv = c.ov && c.ov.querySelector('#socCallLvid'); if (lv) lv.srcObject = null; } catch (e) { }
    try { const rv = c.ov && c.ov.querySelector('#socCallRvid'); if (rv) rv.srcObject = null; } catch (e) { }
    try { if (c.audio) c.audio.pause(); } catch (e) { }
    try { if (c.audioEl) { const i = _vrRemoteAudio.indexOf(c.audioEl); if (i >= 0) _vrRemoteAudio.splice(i, 1); } } catch (e) { }
    try { if (c.stream) c.stream.getTracks().forEach(t => t.stop()); } catch (e) { }
    try { if (c.pc) c.pc.close(); } catch (e) { }
    try { if (c.timer) { clearInterval(c.timer); c.timer = null; } } catch (e) { }
    try { if (c.ov && c.ov.parentNode) c.ov.remove(); } catch (e) { }
    try { callRelayStop(); } catch (e) { }
    stopFastPoll();
  }
  function buildPC(me, callId) {
    const pc = new RTCPeerConnection(CALL_ICE);
    pc.onicecandidate = e => { if (e.candidate) api('calls/signal', { json: { call_id: callId, from_phone: me, type: 'ice', payload: JSON.stringify(e.candidate) } }).catch(() => { }); };
    // 🔊 عنصر <audio autoplay playsinline> مستقل لتيار الطرف الآخر + تسجيله لاستئنافه فور فتح قفل الاستماع
    pc.ontrack = e => {
      try {
        const a = new Audio(); a.autoplay = true; try { a.playsInline = true; a.setAttribute('playsinline', ''); } catch (er) { }
        a.srcObject = e.streams[0]; a.play().catch(() => { }); _vrRemoteAudio.push(a);
        if (CURCALL) { CURCALL.audio = a; CURCALL.audioEl = a; }
      } catch (err) { }
    };
    // 🔄 إعادة ربط تلقائية (ICE Restart) عند ضعف الشبكة — يبدأها الطرف المُصدِر فقط (منع التعارض)
    pc.oniceconnectionstatechange = () => {
      try {
        const s = pc.iceConnectionState;
        if (s === 'failed' || s === 'disconnected') {
          if (!CURCALL || CURCALL.pc !== pc) return;
          CURCALL.iceTries = (CURCALL.iceTries || 0) + 1;
          if (CURCALL.iceTries > 6) return;
          if (CURCALL.iceInit === false) return;
          pc.createOffer({ iceRestart: true }).then(o => pc.setLocalDescription(o))
            .then(() => api('calls/signal', { json: { call_id: callId, from_phone: me, type: 'offer', payload: JSON.stringify(pc.localDescription) } }))
            .catch(() => { });
        } else if (s === 'connected' || s === 'completed') { if (CURCALL && CURCALL.pc === pc) CURCALL.iceTries = 0; }
      } catch (e) { }
    };
    return pc;
  }
  function onSignal(sig, me) {
    const cid = sig.call_id, type = sig.type;
    if (!CURCALL || CURCALL.id !== cid) { if (type === 'offer') PEND_OFFER[cid] = sig.payload; return; }
    // ☁️ الصوت/الفيديو يمرّان عبر ZegoCloud — نتجاهل إشارات WebRTC فقط (مع إبقاء إشارات الرفض/الإنهاء)
    if (CURCALL.zgOk && (type === 'offer' || type === 'answer' || type === 'ice')) return;
    if (type === 'answer') {
      try { if (CURCALL.pc && CURCALL.pc.signalingState === 'have-local-offer') { CURCALL.pc.setRemoteDescription(new RTCSessionDescription(JSON.parse(sig.payload))); callStatus('🟢 متصل — تكلم الآن', true); } } catch (e) { }
    } else if (type === 'ice') {
      try { if (CURCALL.pc) CURCALL.pc.addIceCandidate(new RTCIceCandidate(JSON.parse(sig.payload))).catch(() => { }); } catch (e) { }
    } else if (type === 'offer') {
      (async () => { try { await CURCALL.pc.setRemoteDescription(new RTCSessionDescription(JSON.parse(sig.payload))); const ans = await CURCALL.pc.createAnswer(); await CURCALL.pc.setLocalDescription(ans); await api('calls/signal', { json: { call_id: cid, from_phone: me, type: 'answer', payload: JSON.stringify(ans) } }); callStatus('🟢 متصل — تكلم الآن', true); } catch (e) { } })();
    } else if (type === 'reject') { toast('❌ رُفضت المكالمة'); endCall(false); }
    else if (type === 'busy') { toast('📵 الطرف مشغول حالياً'); endCall(false); }
    else if (type === 'end') { toast('📴 انتهت المكالمة'); endCall(false); }
  }
  function showIncoming(inc) {
    SEEN_RING[inc.id] = 1;
    const inVideo = (String(inc.kind || '').toLowerCase() === 'video');
    const ov = callOverlay(inc.caller_name || 'مستخدم', null, inVideo ? '📹 مكالمة فيديو واردة…' : '📞 مكالمة صوتية واردة…', inVideo);
    const acts = ov.querySelector('#socCallActs');
    acts.innerHTML = `<button class="soc-call-btn acc" id="icAcc" title="ردّ">${UI_ICO.check}</button><button class="soc-call-btn end" id="icRej" title="رفض">${UI_ICO.hangup}</button>`;
    ov.querySelector('#icRej').onclick = () => { const me = SOC.phone(); api('calls/signal', { json: { call_id: inc.id, from_phone: me, type: 'reject' } }).catch(() => { }); try { ov.remove(); } catch (e) { } };
    ov.querySelector('#icAcc').onclick = async () => {
      const me = SOC.phone();
      acts.innerHTML = '<div class="soc-call-st">⏳ جارٍ الاتصال…</div>';
      CURCALL = { id: inc.id, me, other: inc.caller_phone, ov, pc: null, stream: null, audio: null, iceInit: false, video: inVideo, zgOk: false };
      // ☁️ المسار الأساسي: ZegoCloud (فوري فائق السرعة)
      const zg = await zegoStartCall(inc.id, me, inc.caller_name, inVideo);
      if (zg) { callStatus('🟢 متصل — تكلم الآن', true); startFastPoll(); return; }
      // 🔁 البديل التلقائي: WebRTC المحلي
      try {
        const stream = await micGetUserMedia();
        const pc = buildPC(me, inc.id);
        stream.getTracks().forEach(t => pc.addTrack(t, stream));
        CURCALL.pc = pc; CURCALL.stream = stream;
        const off = PEND_OFFER[inc.id];
        if (off) {
          await pc.setRemoteDescription(new RTCSessionDescription(JSON.parse(off)));
          const ans = await pc.createAnswer(); await pc.setLocalDescription(ans);
          await api('calls/signal', { json: { call_id: inc.id, from_phone: me, type: 'answer', payload: JSON.stringify(ans) } });
          callStatus('🟢 متصل — تكلم الآن', true);
        } else { callStatus('⏳ جارٍ الاتصال…', true); }
        startFastPoll();
        try { callRelayStart(); } catch (e) { }   // 🎧 بدء بثّ الصوت المتدفق المضمون (يعمل على 4G)
      } catch (e) { toast('⚠️ تعذّر الرد على المكالمة'); endCall(false); }
    };
  }
  SOC.startCall = async function (toPhone, opts) {
    opts = opts || {};
    const isVideo = String(opts.kind || '').toLowerCase() === 'video' || opts.video === true;
    const alias = opts.to_alias ? String(opts.to_alias).trim() : '';
    if (!alias && (!toPhone || isOfficialPhone(toPhone))) return;
    if (!SOC.phone()) { await SOC.ensurePhone({ title: isVideo ? '📹 مكالمة فيديو' : '📞 مكالمة صوتية', note: 'أدخل رقمك لبدء مكالمة داخل التطبيق بأمان — دون كشف أرقام الهواتف.' }); }
    const me = SOC.phone(); if (!me) return;
    if (CURCALL) { toast('⚠️ هناك مكالمة جارية بالفعل'); return; }
    // 📞 مكالمة عبر الأصدقاء (to_phone) أو مكالمة سياقية عبر معرّف رمزي (to_alias) دون كشف أي رقم
    const payload = { from_phone: me, from_name: SOC.name(), context: opts.context || 'friend', ref_id: opts.ref_id || null, kind: isVideo ? 'video' : 'voice' };
    if (alias) payload.to_alias = alias; else payload.to_phone = toPhone;
    let r; try { r = await api('calls/start', { json: payload }); }
    catch (e) { toast('⚠️ ' + (e.message || 'تعذّر بدء المكالمة')); return; }
    const callId = r.call_id;
    const callVideo = (r.kind === 'video' || isVideo);
    const ov = callOverlay(opts.name || 'مستخدم', opts.avatar_fid, callVideo ? '📹 جارٍ الرنين…' : '📞 جارٍ الرنين…', callVideo);
    ov.querySelector('#socCallActs').innerHTML = `<button class="soc-call-btn end" id="ccEnd" title="إنهاء">${UI_ICO.hangup}</button>`;
    CURCALL = { id: callId, me, other: r.to || toPhone || alias, ov, pc: null, stream: null, audio: null, iceInit: true, video: callVideo, zgOk: false };
    ov.querySelector('#ccEnd').onclick = () => endCall(true);
    // ☁️ المسار الأساسي: ZegoCloud (فوري فائق السرعة)
    const zg = await zegoStartCall(callId, me, opts.name, callVideo);
    if (zg) { startFastPoll(); return; }
    // 🔁 البديل التلقائي: WebRTC المحلي (Offer/Answer + Relay)
    try {
      const stream = await micGetUserMedia();
      const pc = buildPC(me, callId);
      stream.getTracks().forEach(t => pc.addTrack(t, stream));
      CURCALL.pc = pc; CURCALL.stream = stream; CURCALL.zgOk = false;
      const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
      await api('calls/signal', { json: { call_id: callId, from_phone: me, type: 'offer', payload: JSON.stringify(offer) } });
      startFastPoll();
      try { callRelayStart(); } catch (e) { }   // 🎧 بدء بثّ الصوت المتدفق المضمون (يعمل على 4G)
    } catch (e) { toast('⚠️ تعذّر تشغيل الميكروفون أو بدء الاتصال'); endCall(true); }
  };
  SOC.isCalling = () => !!CURCALL;
  async function callTick() {
    const phone = SOC.phone(); if (!phone) return;
    let d; try { d = await api('calls/poll?phone=' + encodeURIComponent(phone) + '&since=' + CALL_CURSOR); } catch (e) { return; }
    if (d.cursor && d.cursor > CALL_CURSOR) CALL_CURSOR = d.cursor;
    (d.signals || []).forEach(sig => onSignal(sig, phone));
    if (!CURCALL) { const inc = (d.incoming || []).find(c => !SEEN_RING[c.id]); if (inc) showIncoming(inc); }
  }
  SOC.startCallWatch = function () { if (CALL_WATCH) return; callTick(); CALL_WATCH = setInterval(callTick, 4000); };
  function startFastPoll() { if (CALL_POLL_FAST) return; CALL_POLL_FAST = setInterval(() => { if (!CURCALL) { stopFastPoll(); return; } callTick(); }, 400); }
  function stopFastPoll() { if (CALL_POLL_FAST) { clearInterval(CALL_POLL_FAST); CALL_POLL_FAST = null; } }
  // 🎧 البثّ الصوتي المتدفق المضمون للمكالمات (نفس مسار الغرف فوق HTTP/D1) — يعمل رغم حجب WebRTC على 4G
  const CALL_AUDIOQ = []; let CALL_PLAYING = false, CALL_BLOB = null, CALL_REL_CUR = 0;
  function callRelayMime() {
    try { const cands = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']; for (const m of cands) { if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) return m; } } catch (e) { }
    return '';
  }
  function callRelayStop() {
    try { if (CURCALL && CURCALL.relTimer) { clearTimeout(CURCALL.relTimer); CURCALL.relTimer = null; } } catch (e) { }
    try { if (CURCALL && CURCALL.relRec && CURCALL.relRec.state !== 'inactive') CURCALL.relRec.stop(); } catch (e) { }
    if (CALL_POLL_RELAY) { clearInterval(CALL_POLL_RELAY); CALL_POLL_RELAY = null; }
    try { if (CALL_BLOB) { URL.revokeObjectURL(CALL_BLOB); CALL_BLOB = null; } } catch (e) { }
    try { CALL_AUDIOQ.length = 0; } catch (e) { }
    CALL_PLAYING = false;
  }
  function callRelayCycle() {
    if (!CURCALL || !CURCALL.stream || !window.MediaRecorder) return;
    const mime = callRelayMime(); let rec;
    try { rec = new MediaRecorder(CURCALL.stream, mime ? { mimeType: mime } : undefined); } catch (e) { return; }
    CURCALL.relRec = rec; const parts = [];
    const cid = CURCALL.id, mine = CURCALL.me, nm = SOC.name() || '';
    rec.ondataavailable = ev => { if (ev.data && ev.data.size) parts.push(ev.data); };
    rec.onstop = () => {
      try {
        if (parts.length && CURCALL) {
          const blob = new Blob(parts, { type: mime || 'audio/webm' });
          const fr = new FileReader();
          fr.onload = () => { const b64 = String(fr.result || '').split(',')[1]; if (b64) api('voice/chunk', { json: { room_id: 'c:' + cid, user_id: mine, user_name: nm, audio_data: b64 } }).catch(() => { }); };
          fr.readAsDataURL(blob);
        }
      } catch (e) { }
      if (CURCALL && CURCALL.stream) { try { callRelayCycle(); } catch (e) { } }
    };
    try { rec.start(); } catch (e) { return; }
    CURCALL.relTimer = setTimeout(() => { try { if (rec.state !== 'inactive') rec.stop(); } catch (e) { } }, 600);
  }
  function callPlayNext() {
    if (CALL_PLAYING || !CALL_AUDIOQ.length) return;
    let item = CALL_AUDIOQ.shift();
    // ⚡ تفضيل WebRTC الفوري: نتجاهل مقاطع العبور ما دام صوت الطرف الآخر يصل مباشرة عبر P2P
    while (item && CURCALL && CURCALL.p2pHeard && (Date.now() - CURCALL.p2pHeard < 2000)) item = CALL_AUDIOQ.shift();
    if (!item) return;
    CALL_PLAYING = true;
    try {
      const bin = atob(item.audio_data || ''); const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      if (CALL_BLOB) { try { URL.revokeObjectURL(CALL_BLOB); } catch (e) { } }
      CALL_BLOB = URL.createObjectURL(new Blob([arr], { type: 'audio/webm' }));
      const au = new Audio(); au.autoplay = true; au.src = CALL_BLOB;
      const done = () => { CALL_PLAYING = false; callPlayNext(); };
      au.onended = done; au.onerror = done;
      au.play().catch(done);
    } catch (e) { CALL_PLAYING = false; callPlayNext(); }
  }
  // 🔎 كشف وصول صوت الطرف الآخر مباشرة عبر WebRTC (P2P) عبر إحصاءات الاتصال — لتفضيل الفوري
  async function callP2pScan() {
    try {
      if (!CURCALL || !CURCALL.pc || !CURCALL.pc.getStats) return;
      const stats = await CURCALL.pc.getStats();
      stats.forEach(r => { if (r.type === 'inbound-rtp' && r.kind === 'audio' && r.bytesReceived) { const prev = CURCALL.p2pBytes || 0; if (r.bytesReceived > prev) { CURCALL.p2pBytes = r.bytesReceived; CURCALL.p2pHeard = Date.now(); } } });
    } catch (e) { }
  }
  async function callRelayPoll() {
    if (!CURCALL) return;
    const cid = CURCALL.id, mine = CURCALL.me;
    try { callP2pScan(); } catch (e) { }
    let d; try { d = await api('voice/chunks?room_id=' + encodeURIComponent('c:' + cid) + '&after_id=' + CALL_REL_CUR + '&user_id=' + encodeURIComponent(mine)); } catch (e) { return; }
    if (!d) return;
    CALL_REL_CUR = Number(d.cursor) || CALL_REL_CUR;
    const list = d.chunks || [];
    if (list.length) { list.forEach(c => CALL_AUDIOQ.push(c)); callPlayNext(); }
  }
  function callRelayStart() { CALL_REL_CUR = 0; try { callRelayCycle(); } catch (e) { } if (!CALL_POLL_RELAY) CALL_POLL_RELAY = setInterval(callRelayPoll, 600); }

  // ===============================================================
  //  🧱 جدار المنشورات: نشر (نص+صورة) + التحكم في التعليقات + التفاعلات الأربعة + 🔁 المشاركة
  // ===============================================================
  const REACT_KINDS = [
    { k: 'love', e: '❤️', t: 'قلب' }, { k: 'like', e: '👍', t: 'إعجاب' },
    { k: 'haha', e: '😂', t: 'ضحكة' }, { k: 'sad', e: '😢', t: 'بكاء' }
  ];
  const POLICY_LABEL = { all: '🌍 مفتوح للجميع', friends: '👥 للأصدقاء فقط', none: '🔒 ممنوع التعليق' };
  const postMedia = fid => {
    const s = String(fid || '');
    if (!s) return '';
    if (/^(\/api\/|data:|https?:|blob:)/i.test(s)) return s;
    return '/api/contact/media?fid=' + encodeURIComponent(s);
  };

  // ===============================================================
  //  🎁 صندوق الهدايا الـ7 (تكبير/إعادة + صوت) + 💝 التبرع برصيد Go
  // ===============================================================
  const GIFT_CATALOG_UI = {
    rose: { icon: '🌹', name: 'وردة فاخرة', price: 50 },
    heart: { icon: '❤️', name: 'قلب متوهج', price: 100 },
    cedar: { icon: '🌲', name: 'أرز المداد الثلجي', price: 250 },
    coffee: { icon: '☕', name: 'فنجان قهوة ثنية الحد', price: 500 },
    car: { icon: '🏎️', name: 'سيارة رياضية ذهبية', price: 2000 },
    lion: { icon: '🦁', name: 'الأسد الملكي', price: 5000 },
    crown: { icon: '👑', name: 'تاج ثنية الحد الأسطوري', price: 10000 },
    kiss: { icon: '💋', name: 'بوسة متوهجة', price: 300 },
    cartoon: { icon: SPONGE_SVG, name: 'سبونج بوب بعيون قلوب', price: 750 },
    ring: { icon: '💍', name: 'خاتم ألماس متلألئ', price: 1000 },
    watch: { icon: '⌚', name: 'ساعة فاخرة ذهبية', price: 1500 },
    eagle: { icon: '🦅', name: 'نسر جبال الونشريس', price: 3000 },
    horse: { icon: HORSE_SVG, name: 'الحصان العربي الأصيل', price: 4000 },
    tiger: { icon: TIGER_SVG, name: 'النمر الذهبي', price: 4500 },
    dzflag: { icon: DZFLAG_SVG, name: 'علم الجزائر الخفّاق 🇩🇿', price: 500 },
    cupid: { icon: CUPID_SVG, name: 'طفل كيوبيد يطلق سهم الورد', price: 1200 },
    lovekiss: { icon: LOVEKISS_SVG, name: 'قبلة الحب المتفجّرة بالقلوب', price: 800 },
    catdance: { icon: CATDANCE_SVG, name: 'رقصة القطط المرحة', price: 600 },
    salam: { icon: SALAM_SVG, name: 'السلام عليكم', price: 50 },
    marhaba: { icon: MARHABA_SVG, name: 'مرحباً', price: 50 },
    royalcrown: { icon: ROYALCROWN_SVG, name: 'التاج الملكي النازل', price: 3500 },
    treasure: { icon: TREASURE_SVG, name: 'صندوق الكنز الذهبي', price: 4500 }
  };
  const GIFT_KEYS = ['rose', 'heart', 'cedar', 'coffee', 'car', 'lion', 'crown', 'kiss', 'cartoon', 'ring', 'watch', 'eagle', 'horse', 'tiger', 'dzflag', 'cupid', 'lovekiss', 'catdance', 'salam', 'marhaba', 'royalcrown', 'treasure'];
  const isOfficialPhone = p => ['0774748484', '0771727334', '__theniet_go__'].includes(String(p || SOC.phone() || ''));   // 👑 الحسابان الرسميان: مجوهرات غير محدودة ♾️💎
  // 🔊 صوت الهدية (مُولَّد داخل التطبيق — بلا ملفات خارجية): زئير للأسد · توهج للقلب · رنّة للأخرى
  function playGiftSound(key) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const ctx = new AC(); const now = ctx.currentTime;
      const roars = { lion: [110, 70], car: [220, 160], crown: [523, 784], heart: [330, 262], eagle: [1800, 1100], ring: [988, 1319], watch: [392, 523], kiss: [520, 660], cartoon: [660, 880], horse: [700, 460], tiger: [120, 58],
        dzflag: [392, 523, 659, 784], cupid: [659, 880, 1047], lovekiss: [660, 494, 392], catdance: [523, 587, 659, 587, 698, 784], salam: [523, 659, 784], marhaba: [587, 740, 880], royalcrown: [523, 784, 1047], treasure: [784, 988, 1319] };
      const freqs = roars[key] || [440, 660];
      freqs.forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = (key === 'lion' || key === 'eagle' || key === 'tiger') ? 'sawtooth' : (key === 'heart' ? 'sine' : (key === 'catdance' ? 'square' : 'triangle'));
        o.frequency.setValueAtTime(f, now + i * 0.18);
        o.frequency.linearRampToValueAtTime(f * ((key === 'lion' || key === 'tiger') ? 0.6 : 1.15), now + i * 0.18 + 0.5);
        g.gain.setValueAtTime(0.0001, now + i * 0.18);
        g.gain.exponentialRampToValueAtTime(key === 'lion' ? 0.35 : (key === 'tiger' ? 0.4 : 0.22), now + i * 0.18 + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.18 + 0.7);
        o.connect(g); g.connect(ctx.destination);
        o.start(now + i * 0.18); o.stop(now + i * 0.18 + 0.75);
      });
      setTimeout(() => { try { ctx.close(); } catch (e) { } }, 1800);
    } catch (e) { }
  }
  // 🔍 تكبير الهدية في وسط الشاشة بحركتها الكاملة وصوتها (Zoom / Replay)
  function showGiftZoom(g, who, autoClose) {
    const ov = document.createElement('div'); ov.className = 'soc-gift-zoom';
    const key = g.key || g.gift_key || 'rose'; const meta = GIFT_CATALOG_UI[key] || (key === SANTA.key ? { name: SANTA.name } : {});
    const icon = key === SANTA.key ? SANTA.thumb(180) : GIFT_FX_ICON[key] || (g.icon || meta.icon || '🎁');
    const nm = meta.name || g.name || 'هدية';
    ov.innerHTML = `<div class="soc-gift-stage">
      <div class="big ${key === 'heart' ? 'soc-heart-glow' : ''}">${icon}</div>
      <div class="who">🎁 ${esc(nm)}</div>
      ${who ? `<div class="nm">أرسلها ${esc(who)}</div>` : ''}
      <div class="sig">matene hamza · Theniet Go 👑</div>
      <button class="soc-mini ok" type="button" data-replay>🔁 إعادة</button></div>`;
    document.body.appendChild(ov);
    const play = () => { playGiftSound(key); const b = ov.querySelector('.big'); if (b) { b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; } };
    play();
    ov.querySelector('[data-replay]').onclick = (e) => { e.stopPropagation(); play(); };
    ov.addEventListener('click', () => ov.remove());
    if (autoClose) setTimeout(() => { try { ov.remove(); } catch (e) { } }, 4200);
  }
  // 🎁 نافذة اختيار الهدية وإرسالها على المنشور (يُضاف رصيدها لمحفظة صاحب المنشور)
  function openGiftPicker(p, me, onSent) {
    const off = isOfficialPhone();
    const cards = GIFT_KEYS.map(k => { const g = GIFT_CATALOG_UI[k]; return `<button type="button" class="soc-gift-pick" data-gk="${k}"><span class="gi">${g.icon}</span><span class="gn">${g.name}</span><span class="gp">${off ? '♾️' : g.price + ' 💎'}</span></button>`; }).join('');
    const s = sheet('🎁 إرسال هدية على المنشور', `
      <div style="font-size:12.5px;color:#9aa8a0;margin-bottom:6px">اختر هدية لتُضاف قيمتها إلى محفظة صاحب المنشور 💎${off ? ' — <b style="color:#f5d76e">حسابك الرسمي يملك مجوهرات غير محدودة ♾️</b>' : ''}</div>
      <div class="soc-gift-grid">${cards}</div>
      <div class="msg" id="socGiftMsg" style="min-height:16px;font-size:12.5px;color:#f87171;margin-top:8px"></div>`);
    s.body.querySelectorAll('[data-gk]').forEach(b => b.onclick = async () => {
      const key = b.dataset.gk; const g = GIFT_CATALOG_UI[key];
      if (!SOC.phone()) { s.close(); await SOC.askPhone({ title: '🎁 إرسال هدية', note: 'أدخل رقمك لإرسال هدية على هذا المنشور.' }); }
      const phone = SOC.phone(); if (!phone) return;
      s.body.querySelectorAll('[data-gk]').forEach(x => x.disabled = true);
      try {
        const d = await api('posts/gift', { json: { post_id: p.id, from_phone: phone, gift_key: key } });
        s.close();
        showGiftZoom({ key, icon: g.icon, name: g.name }, 'أنت', true);   // 🎬 عرض حركة الهدية للمُرسِل
        const gtag = (key === 'cartoon') ? '' : (g.icon + ' ');
        toast(d.unlimited ? '♾️ تمّ إرسال ' + gtag + g.name + ' (رصيدك غير محدود)' : '✅ تمّ إرسال ' + gtag + g.name + ' 💎');
        if (onSent) onSent(d);
      } catch (e) { const m = s.body.querySelector('#socGiftMsg'); if (m) m.textContent = '⚠️ ' + (e.message || 'تعذّر إرسال الهدية'); s.body.querySelectorAll('[data-gk]').forEach(x => x.disabled = false); }
    });
  }
  // 💝 نافذة التبرع برصيد Go (مع رسالة التحقّق الإلزامية قبل الإرسال)
  function openDonateModal(p, me, onDone) {
    const s = sheet('💝 التبرع لمبادرة خيرية برصيد Go', `
      <div class="soc-charity-verify" style="margin-bottom:10px;font-size:12.5px">⚠️ <b>تنبيه هام للتحقّق:</b> قبل إرسال الرصيد، تأكّد جيداً أن هذا هو <b>الحساب الشخصي الفعلي</b> لصاحب المبادرة قبل الإرسال!</div>
      <div style="background:rgba(212,175,55,.1);border:1px solid rgba(212,175,55,.4);border-radius:11px;padding:9px 11px;font-size:12.5px;color:#f5e7b0;margin-bottom:10px">
        💝 المساهمة على حساب: <b>${esc(p.author_name || 'صاحب المبادرة')}</b> · الحساب: <b>${esc(p.phone_masked || '')}</b>
        ${p.donation_shown ? `<br>📊 تم جمع حتى الآن: <b>${(p.donation_total || 0)} دج</b> من رصيد Go` : ''}
      </div>
      <input class="soc-field" id="donAmt" type="number" min="1" inputmode="numeric" placeholder="💵 المبلغ بالدج من رصيد Go">
      <input class="soc-field" id="donNote" maxlength="120" placeholder="💬 رسالة تشجيعية (اختياري)" style="margin-top:8px">
      <button class="soc-prime" type="button" id="donGo" style="width:100%;margin-top:10px">✅ تأكيد التبرع</button>
      <div class="msg" id="donMsg" style="min-height:16px;font-size:12.5px;color:#f87171;margin-top:8px"></div>`);
    s.body.querySelector('#donGo').onclick = async () => {
      const amt = Math.floor(Number(s.body.querySelector('#donAmt').value || 0));
      const note = (s.body.querySelector('#donNote').value || '').trim();
      const msg = s.body.querySelector('#donMsg');
      if (!(amt > 0)) { msg.textContent = '❌ أدخل مبلغاً صحيحاً بالدج'; return; }
      if (!SOC.phone()) { s.close(); await SOC.askPhone({ title: '💝 تبرّع', note: 'أدخل رقمك للتبرع من رصيد Go.' }); }
      const phone = SOC.phone(); if (!phone) return;
      const btn = s.body.querySelector('#donGo'); btn.disabled = true; btn.textContent = '⏳…';
      try {
        const d = await api('posts/donate', { json: { post_id: p.id, from_phone: phone, amount: amt, note } });
        s.close();
        toast('✅ تمّ تبرّعك بـ ' + amt + ' دج — باقي رصيدك: ' + (d.balance || 0) + ' دج 💝');
        if (onDone) onDone(d);
      } catch (e) { msg.textContent = '⚠️ ' + (e.message || 'تعذّر التبرع'); btn.disabled = false; btn.textContent = '✅ تأكيد التبرع'; }
    };
  }
  // 📄 نافذة عرض الوثائق والأدلة الرسمية بحجم كامل (عرض مباشر داخل التطبيق — بلا رابط خارجي)
  function openDocsModal(p) {
    const docs = Array.isArray(p.charity_docs) ? p.charity_docs.filter(Boolean) : [];
    const imgs = docs.length
      ? `<div class="soc-docs-grid">${docs.map(fid => `<img src="${esc(postMedia(fid))}" alt="وثيقة" loading="lazy" onerror="this.remove()">`).join('')}</div>`
      : '<div class="soc-empty" style="padding:10px">لا توجد وثائق مرفقة بهذه المبادرة.</div>';
    const s = sheet('📄 الدليل والوثائق الرسمية', `
      <div class="soc-charity-verify" style="margin-bottom:10px;font-size:12.5px">🔎 عاين هذه الوثائق والأدلة الرسمية جيداً قبل التبرع — تأكّد من مطابقتها للحالة المذكورة.</div>
      ${imgs}`);
    s.body.querySelectorAll('.soc-docs-grid img').forEach(im => im.onclick = () => { const ov = document.createElement('div'); ov.className = 'soc-gift-ov'; ov.innerHTML = `<img src="${im.src}" style="max-width:94vw;max-height:88vh;border-radius:14px">`; ov.addEventListener('click', () => ov.remove()); document.body.appendChild(ov); });
  }
  // 🛡️ نافذة التبليغ عن منشور مخالف: يكتب المُبلّغ السبب بوضوح ويُرسل فوراً للإدارة والمرقّبين
  function openReportModal(p) {
    const s = sheet('🛡️ تبليغ عن منشور مخالف', `
      <div style="font-size:12.5px;color:#9aa8a0;margin-bottom:8px">📮 يُرسل بلاغك فوراً إلى <b style="color:#f5d76e">المدير العام ومراقبي Theniet Go</b> مع رابط المنشور لاتخاذ الإجراء اللازم.</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
        ${['وثائق غير صحيحة', 'احتيال', 'انتحال', 'محتوى مخالف'].map(r => `<button type="button" class="soc-charity-btn-mini" data-rp="${esc(r)}">${esc(r)}</button>`).join('')}
      </div>
      <input class="soc-field" id="rpReason" maxlength="200" placeholder="✍️ اكتب سبب التبليغ بوضوح">
      <textarea class="soc-field" id="rpDetails" maxlength="500" rows="2" placeholder="تفاصيل إضافية (اختياري)" style="margin-top:8px;resize:vertical"></textarea>
      <button class="soc-prime" type="button" id="rpGo" style="width:100%;margin-top:10px">🛡️ إرسال البلاغ</button>
      <div class="msg" id="rpMsg" style="min-height:16px;font-size:12.5px;color:#f87171;margin-top:8px"></div>`);
    s.body.querySelectorAll('[data-rp]').forEach(b => b.onclick = () => { const r = s.body.querySelector('#rpReason'); if (r) r.value = b.dataset.rp; });
    s.body.querySelector('#rpGo').onclick = async () => {
      const reason = (s.body.querySelector('#rpReason').value || '').trim();
      const details = (s.body.querySelector('#rpDetails').value || '').trim();
      const msg = s.body.querySelector('#rpMsg');
      if (!reason && !details) { msg.textContent = '❌ اكتب سبب التبليغ بوضوح'; return; }
      if (!SOC.phone()) { s.close(); await SOC.askPhone({ title: '🛡️ تبليغ', note: 'أدخل رقمك لإرسال البلاغ للإدارة.' }); }
      const phone = SOC.phone(); if (!phone) return;
      const btn = s.body.querySelector('#rpGo'); btn.disabled = true; btn.textContent = '⏳…';
      try {
        await api('posts/report', { json: { post_id: p.id, from_phone: phone, reason, details } });
        s.close(); toast('✅ تمّ إرسال بلاغك — ستراجعه الإدارة والمرقّبون 🛡️');
      } catch (e) { msg.textContent = '⚠️ ' + (e.message || 'تعذّر إرسال البلاغ'); btn.disabled = false; btn.textContent = '🛡️ إرسال البلاغ'; }
    };
  }

  // 🗺️ تحميل Leaflet عند الحاجة (بلا تعديل صفحات HTML) — لخريطة تحديد دبوس الرؤية
  let _leafletPromise = null;
  function ensureLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (_leafletPromise) return _leafletPromise;
    _leafletPromise = new Promise((res, rej) => {
      if (!document.querySelector('link[data-soc-leaflet]')) {
        const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; l.setAttribute('data-soc-leaflet', '1'); document.head.appendChild(l);
      }
      const sc = document.createElement('script'); sc.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; sc.async = true;
      sc.onload = () => res(window.L); sc.onerror = () => { _leafletPromise = null; rej(new Error('تعذّر تحميل الخريطة')); };
      document.head.appendChild(sc);
    });
    return _leafletPromise;
  }
  const SOC_CENTER = { lat: 35.8667, lng: 2.0167 };   // 🏙️ مركز ثنية الحد الافتراضي (قبل تحديد موقع المستخدم)
  const SOC_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';

  // 📍 نافذة «رأيته هنا!»: خريطة تفاعلية لوضع دبوس مكان الرؤية + الوقت + ملاحظة + إرسال لصاحب البلاغ
  async function openSightingModal(p, me, onDone) {
    if (!SOC.phone()) { await SOC.askPhone({ title: '📍 رأيته هنا!', note: 'أدخل رقمك لإرسال بلاغ الرؤية لصاحب المنشور.' }); }
    const phone = SOC.phone(); if (!phone) return;
    const s = sheet('📍 رأيته! حدّد المكان على الخريطة والوقت', `
      <div style="font-size:12.5px;color:#9aa8a0;margin-bottom:8px">ضع <b style="color:#f5d76e">الدبوس</b> على المكان الذي شاهدت فيه <b style="color:#f5d76e">${esc(p.missing_name || 'الشخص المفقود')}</b>، واكتب وقت الرؤية.</div>
      <div class="soc-map-pick" id="socSightMap"></div>
      <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;align-items:center">
        <button type="button" class="soc-mini ok" id="socSightGps" style="padding:9px 12px">📡 موقعي الحالي (GPS)</button>
        <span style="font-size:11.5px;color:#9aa8a0" id="socSightCoords">اضغط على الخريطة لتحديد المكان</span>
      </div>
      <input class="soc-field" id="socSightTime" maxlength="80" placeholder="🕒 الوقت الذي رأيته فيه (مثال: اليوم 5:30 مساءً)" style="margin-top:8px">
      <textarea class="soc-field" id="socSightNote" maxlength="400" rows="2" placeholder="✍️ ملاحظة قصيرة (وصف المكان / الاتجاه…)" style="margin-top:8px;resize:vertical"></textarea>
      <button class="soc-prime" type="button" id="socSightGo" style="width:100%;margin-top:10px">📤 إرسال البلاغ لصاحب المنشور</button>
      <div class="msg" id="socSightMsg" style="min-height:16px;font-size:12.5px;color:#f87171;margin-top:8px"></div>`);
    let lat = null, lng = null, map = null, mk = null;
    const coordsEl = s.body.querySelector('#socSightCoords');
    const paint = () => { if (coordsEl) coordsEl.textContent = '📍 ' + lat.toFixed(5) + ', ' + lng.toFixed(5); };
    const setPin = (la, ln, center) => {
      lat = Number(la); lng = Number(ln);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      paint();
      if (!map) return;
      if (mk) mk.setLatLng([lat, lng]);
      else { mk = L.marker([lat, lng], { draggable: true }).addTo(map); mk.on('dragend', () => { const q = mk.getLatLng(); lat = q.lat; lng = q.lng; paint(); }); }
      if (center) map.setView([lat, lng], 16);
    };
    ensureLeaflet().then(L => {
      try {
        map = L.map(s.body.querySelector('#socSightMap')).setView([SOC_CENTER.lat, SOC_CENTER.lng], 14);
        L.tileLayer(SOC_TILES, { attribution: '&copy; Esri', maxZoom: 19 }).addTo(map);
        map.on('click', e => setPin(e.latlng.lat, e.latlng.lng, false));
        setTimeout(() => { try { map.invalidateSize(); } catch (e) { } }, 150);
      } catch (e) { }
    }).catch(() => { if (coordsEl) coordsEl.textContent = '⚠️ تعذّر تحميل الخريطة — يمكنك الإرسال دون تحديد الدبوس'; });
    const gpsBtn = s.body.querySelector('#socSightGps');
    if (gpsBtn) gpsBtn.onclick = () => {
      if (!navigator.geolocation) { toast('⚠️ المتصفح لا يدعم تحديد الموقع'); return; }
      gpsBtn.disabled = true;
      navigator.geolocation.getCurrentPosition(pos => { gpsBtn.disabled = false; setPin(pos.coords.latitude, pos.coords.longitude, true); }, () => { gpsBtn.disabled = false; toast('⚠️ تعذّر تحديد موقعك — ضع الدبوس يدوياً'); }, { enableHighAccuracy: true, timeout: 8000 });
    };
    s.body.querySelector('#socSightGo').onclick = async () => {
      const time = (s.body.querySelector('#socSightTime').value || '').trim();
      const note = (s.body.querySelector('#socSightNote').value || '').trim();
      const msg = s.body.querySelector('#socSightMsg');
      if (lat == null || lng == null) { msg.textContent = '❌ حدّد مكان الرؤية على الخريطة (اضغط على الخريطة)'; return; }
      const btn = s.body.querySelector('#socSightGo'); btn.disabled = true; btn.textContent = '⏳…';
      try {
        await api('posts/sighting', { json: { post_id: p.id, phone, body: note || '📍 رأيته هنا!', sighting_lat: lat, sighting_lng: lng, sighting_time: time } });
        s.close(); toast('✅ أُرسل بلاغ رؤيتك لصاحب المنشور 📍');
        if (onDone) onDone();
      } catch (e) { msg.textContent = '⚠️ ' + (e.message || 'تعذّر إرسال البلاغ'); btn.disabled = false; btn.textContent = '📤 إرسال البلاغ لصاحب المنشور'; }
    };
  }

  // 🎬 استخراج أول رابط من نصّ المشاركة
  function extractFirstUrl(s) {
    const m = String(s == null ? '' : s).match(/https?:\/\/[^\s]+/i);
    return m ? m[0] : '';
  }
  // 🎬 مشغّل فيديو نظيف بهوية Theniet Go (بلا عبارات «مُشارك من فيسبوك/يوتيوب» وبلا شعارات المنصّة)
  //    فيسبوك/ريلز: show_text=false · يوتيوب: modestbranding=1&rel=0 — داخل إطار overflow:hidden;border-radius:14px
  function videoEmbedHTML(url) {
    const u = String(url == null ? '' : url).trim();
    if (!/^https?:\/\//i.test(u)) return '';
    const e = esc(u);
    // ▶️ يوتيوب (watch · shorts · embed · youtu.be)
    let m = u.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i);
    if (m) {
      const src = 'https://www.youtube.com/embed/' + m[1] + '?modestbranding=1&rel=0&showinfo=0&playsinline=1&fs=1&iv_load_policy=3';
      return `<div class="soc-vid"><iframe src="${esc(src)}" title="فيديو" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer;autoplay;clipboard-write;encrypted-media;gyroscope;picture-in-picture;fullscreen" allowfullscreen></iframe></div>`;
    }
    // ▶️ فيميو
    m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
    if (m) {
      const src = 'https://player.vimeo.com/video/' + m[1] + '?byline=0&title=0&portrait=0&dnt=1';
      return `<div class="soc-vid"><iframe src="${esc(src)}" title="فيديو" loading="lazy" allow="autoplay;fullscreen;picture-in-picture" allowfullscreen></iframe></div>`;
    }
    // ▶️ فيسبوك / ريلز / watch / fb.watch — show_text=false لإخفاء العناوين الخارجية
    if (/(?:facebook\.com|fb\.watch|fb\.me)/i.test(u)) {
      const src = 'https://www.facebook.com/plugins/video.php?href=' + encodeURIComponent(u) + '&show_text=false&show_captions=false&autoplay=false&width=560';
      return `<div class="soc-vid"><iframe src="${esc(src)}" title="فيديو" loading="lazy" scrolling="no" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay;clipboard-write;encrypted-media;picture-in-picture;fullscreen" allowfullscreen></iframe></div>`;
    }
    // ▶️ ملف فيديو مباشر (MP4 · WebM · HLS …)
    if (/\.(mp4|webm|ogv|ogg|mov|m4v|m3u8)(\?|#|$)/i.test(u)) {
      return `<div class="soc-vid"><video controls playsinline preload="metadata" src="${e}"></video></div>`;
    }
    // 🔗 أيّ مزوّد آخر: بطاقة رابط نظيفة (بلا ذكر أسماء المنصّات)
    return `<a class="soc-vid-link" href="${e}" target="_blank" rel="noopener nofollow">🎬 مشاهدة الفيديو ↗</a>`;
  }

  function reactBarHTML(p) {
    const bar = REACT_KINDS.map(r => {
      const on = p.my_reaction === r.k ? ' on' : '';
      const n = (p.reactions && p.reactions[r.k]) || 0;
      return `<button type="button" data-react="${r.k}" class="${on}" title="${r.t}">${r.e}<span class="n">${n}</span></button>`;
    }).join('');
    return bar
      + `<button type="button" data-cmtg>💬 تعليقات <span class="n">${p.comments || 0}</span></button>`
      + `<button type="button" data-giftg title="🎁 إرسال هدية لصاحب المنشور">🎁 إرسال هدية</button>`
      + `<button type="button" data-share>🔁 مشاركة في حسابي</button>`
      + `<button type="button" data-reportg title="🛡️ إبلاغ عن مخالفة — يُرسل للإدارة ومراقبي Theniet Go">🛡️ تبليغ</button>`;
  }
  function postHTML(p) {
    const img = p.photo ? `<img class="soc-post-img" src="${esc(postMedia(p.photo))}" alt="" onerror="this.remove()">` : '';
    const vid = p.video ? videoEmbedHTML(p.video) : '';   // 🎬 فيديو بمشغّل نظيف (اسم/صورة الناشر فقط)
    const shared = p.shared_from_name ? `<div class="soc-shared"><div class="lbl">🔁 منشور مُشارَك من ${esc(p.shared_from_name)}</div></div>` : '';
    const del = p.mine ? '<button class="soc-mini no" type="button" data-del>🗑️ حذف</button>' : '';
    // 🎁 شريط الهدايا المستلمة أسفل المنشور (أيقونة + اسم المُرسِل — الضغط يكبّرها بحركتها وصوتها)
    const gifts = Array.isArray(p.gifts) ? p.gifts : [];
    const giftStrip = gifts.length ? `<div class="soc-gift-strip" data-giftstrip>
      ${gifts.slice(0, 30).map((g, i) => `<button type="button" class="soc-gift-chip" data-giftidx="${i}" title="${esc(g.from_name || 'مستخدم')}">${giftIconOf(g.gift_key || g.key, g.icon)}<span class="gwho">${esc(g.from_name || 'مستخدم')}</span></button>`).join('')}
    </div>` : '';
    // 🤝 كتلة المبادرة الخيرية: زرّ التبرع + 📄 عرض الدليل والوثائق + عدّاد الحصيلة + ⏳ حالة المراجعة
    let charity = '';
    if (p.is_charity) {
      const cdocs = Array.isArray(p.charity_docs) ? p.charity_docs.filter(Boolean) : [];
      const status = String(p.charity_status || 'approved');
      const total = p.donation_shown ? `<div class="soc-charity-total" data-chartotal>🤝 تم جمع: ${(p.donation_total || 0)} دج من رصيد Go${p.donation_count ? ` · ${p.donation_count} متبرّع` : ''}</div>` : `<div class="soc-charity-hidden">🔒 حصيلة التبرعات مخفية عن الزوار</div>`;
      const badge = status === 'pending' ? '<div class="soc-charity-badge pending">⏳ قيد المراجعة والانتظار لدى الإدارة — لا يُنشر للعموم بعد</div>'
        : status === 'rejected' ? `<div class="soc-charity-badge rejected">🚫 لم تُعتمد${p.charity_reject_reason ? ' — ' + esc(p.charity_reject_reason) : ''}</div>` : '';
      const contactBtn = status === 'pending' ? '<button type="button" class="soc-charity-btn-mini" data-contactstaff style="width:100%;margin-bottom:8px">💬 تواصل مع إدارة ومراقبي Theniet Go</button>' : '';
      const docsBtn = cdocs.length ? `<button type="button" class="soc-charity-btn-mini" data-docs title="📄 عرض صور الوثائق والأدلة الرسمية">📄 عرض الدليل (${cdocs.length})</button>` : '';
      charity = `<div class="soc-charity" data-charity>
        ${badge}
        <div class="soc-charity-row">
          <button type="button" class="soc-charity-btn" data-donate>💝 هل تريد التبرع؟<span>اضغط للمساهمة على حسابها برصيد Go</span></button>
          ${docsBtn}
        </div>
        ${contactBtn}
        ${total}
        <div class="soc-charity-verify">⚠️ <b>تنبيه هام للتحقّق:</b> قبل إرسال الرصيد، تأكّد جيداً أن هذا هو <b>الحساب الشخصي الفعلي</b> لصاحب المبادرة قبل الإرسال!</div>
      </div>`;
    }
    // 🚨 كتلة بلاغ الشخص المفقود: بشارة طوارئ حمراء بارزة + بيانات المفقود + 📞 اتصال فوري بأهله (ظاهر للجميع)
    let missing = '';
    if (p.is_missing) {
      const mphone = p.missing_phone || '';
      const tel = mphone ? ('tel:' + mphone) : '';
      missing = `<div class="soc-missing" data-missing>
        <div class="sm-alert"><span class="pulse">🚨</span> نداء عاجل: شخص مفقود في ثنية الحد</div>
        <div class="sm-grid">
          ${p.missing_name ? `<div class="sm-k">👤 الاسم:</div><div>${esc(p.missing_name)}${p.missing_age ? ' · ' + esc(p.missing_age) : ''}</div>` : ''}
          ${p.missing_desc ? `<div class="sm-k">👕 الوصف:</div><div>${esc(p.missing_desc)}</div>` : ''}
          ${p.missing_since ? `<div class="sm-k">🕒 تاريخ / ساعة الاختفاء:</div><div>${esc(p.missing_since)}</div>` : ''}
          ${p.missing_place ? `<div class="sm-k">📍 مكان الاختفاء:</div><div>${esc(p.missing_place)}</div>` : ''}
        </div>
        ${mphone ? `<a class="sm-call" href="${esc(tel)}">📞 اتصال فوري بأهل المفقود</a>` : ''}
      </div>`;
    }
    return `<div class="soc-post" data-pid="${p.id}">
      <div class="soc-post-top"><div class="soc-u-av">${userAvatarHTML(p.author_avatar, '👤')}</div>
        <div style="flex:1"><div class="soc-post-nm">${esc(p.author_name || 'مستخدم')}${p.is_charity ? ' <span style="font-size:11px;color:#e0b84a">🤝 مبادرة خيرية</span>' : ''}${p.is_missing ? ' <span style="font-size:11px;color:#ef4444">🚨 بلاغ مفقود</span>' : ''}</div>
          <div class="soc-post-t">${relTime(p.created_at)} · ${POLICY_LABEL[p.comment_policy] || '🌍 مفتوح للجميع'} · ${p.audience === 'friends' ? '👥 للأصدقاء فقط' : '🌍 عام'}</div></div>${del}</div>
      ${p.body ? `<div class="soc-post-body">${esc(p.body)}</div>` : ''}
      ${vid}${img}${shared}
      ${missing}${charity}${giftStrip}
      <div class="soc-react">${reactBarHTML(p)}</div>
      <div class="soc-cmt hide" data-cmtbox><div data-cmtlist><div class="soc-empty" style="padding:6px">⏳…</div></div>
        <div class="soc-cmt-in hide" data-cmtform><input maxlength="600" placeholder="اكتب تعليقاً…"><button type="button">➤</button></div>
        <label class="soc-cmt-lock hide" data-cmtlock><input type="checkbox" data-cmtpriv> 🔒 تعليق خاص (يراه صاحب المنشور وأنت فقط)</label>
        <div class="hide" data-cmtreply></div></div>
    </div>`;
  }
  function wirePosts(root, me, posts, refresh) {
    const byId = {};
    (posts || []).forEach(p => byId[p.id] = p);
    root.querySelectorAll('.soc-post[data-pid]').forEach(card => {
      const p = byId[card.dataset.pid]; if (!p) return;
      // ❤️👍😂😢 التفاعلات
      card.querySelectorAll('[data-react]').forEach(b => b.onclick = async () => {
        if (!SOC.phone()) { await SOC.askPhone({ title: '❤️ تفاعل', note: 'أدخل رقمك لتسجيل تفاعلك مع منشورات مجتمع ثنية الحد.' }); }
        const phone = SOC.phone(); if (!phone) return;
        try {
          const d = await api('posts/react', { json: { post_id: p.id, phone, kind: b.dataset.react } });
          p.reactions = d.reactions; p.my_reaction = d.my_reaction;
          card.querySelectorAll('[data-react]').forEach(x => {
            x.classList.toggle('on', x.dataset.react === d.my_reaction);
            const n = x.querySelector('.n'); if (n) n.textContent = (d.reactions && d.reactions[x.dataset.react]) || 0;
          });
        } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر التفاعل')); }
      });
      // 🔁 مشاركة في حسابي
      const sh = card.querySelector('[data-share]');
      if (sh) sh.onclick = async () => {
        if (!SOC.phone()) { await SOC.askPhone({ title: '🔁 مشاركة في حسابي', note: 'أدخل رقمك لمشاركة المنشور في حسابك الشخصي.' }); }
        const phone = SOC.phone(); if (!phone) return;
        sh.disabled = true;
        try { await api('posts/create', { json: { phone, shared_from_id: p.id, comment_policy: 'all' } }); toast('✅ تمت المشاركة في حسابك 🔁'); if (refresh) refresh(); }
        catch (e) { toast('⚠️ ' + (e.message || 'تعذّرت المشاركة')); sh.disabled = false; }
      };
      // 🗑️ حذف المنشور
      const dl = card.querySelector('[data-del]');
      if (dl) dl.onclick = async () => {
        const phone = SOC.phone(); if (!phone) return;
        dl.disabled = true;
        try { await api('posts/delete', { json: { post_id: p.id, phone } }); toast('🗑️ تم حذف المنشور'); if (refresh) refresh(); }
        catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الحذف')); dl.disabled = false; }
      };
      // 🎁 إرسال هدية على المنشور (تُضاف قيمتها لمحفظة صاحب المنشور)
      const gG = card.querySelector('[data-giftg]');
      if (gG) gG.onclick = () => openGiftPicker(p, me, d => { p.gifts = (p.gifts || []); if (refresh) refresh(); });
      // 🔍 تكبير أي هدية ظاهرة تحت المنشور (Zoom / Replay بحركتها الكاملة وصوتها)
      card.querySelectorAll('[data-giftidx]').forEach(chip => chip.onclick = () => {
        const i = Number(chip.dataset.giftidx) || 0; const g = (p.gifts || [])[i]; if (!g) return;
        showGiftZoom(g, g.from_name, false);
      });
      // 💝 زرّ التبرع داخل منشور المبادرة الخيرية (برصيد Go)
      const dn = card.querySelector('[data-donate]');
      if (dn) dn.onclick = () => openDonateModal(p, me, d => { if (refresh) refresh(); });
      // 📄 عرض الدليل والوثائق الرسمية بحجم كامل (بجانب زرّ التبرع)
      const dc = card.querySelector('[data-docs]');
      if (dc) dc.onclick = () => openDocsModal(p);
      // 💬 تواصل مع إدارة ومراقبي Theniet Go (للمنشور قيد المراجعة)
      const cs = card.querySelector('[data-contactstaff]');
      if (cs) cs.onclick = async () => {
        const phone = SOC.phone(); if (!phone) { await SOC.askPhone({ title: '💬 تواصل مع الإدارة', note: 'أدخل رقمك للتواصل بشأن المبادرة.' }); }
        const ph = SOC.phone(); if (!ph) return;
        try { await api('contact/send', { json: { to_phone: 'official', from_phone: ph, body: '📌 استفسار بخصوص مبادرة خيرية #' + p.id + ' — ' + (p.author_name || '') } }); toast('✅ أُرسل طلبك لإدارة ومراقبي Theniet Go 💬'); }
        catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإرسال')); }
      };
      // 🛡️ تبليغ عن منشور مخالف (سبب التبليغ + إرسال فوري للإدارة والمرقّبين)
      const rG = card.querySelector('[data-reportg]');
      if (rG) rG.onclick = () => openReportModal(p);
      // 💬 التعليقات (+ 📍 «رأيته هنا!» لبلاغات المفقودين)
      const cmtG = card.querySelector('[data-cmtg]'), cmtBox = card.querySelector('[data-cmtbox]');
      const cmtList = card.querySelector('[data-cmtlist]'), cmtForm = card.querySelector('[data-cmtform]');
      function commentRow(c, d, reply) {
        const priv = c.is_private ? '<span class="priv">🔒 خاص</span>' : '';
        const replyBtn = p.can_comment ? `<div class="c-act"><button type="button" data-reply="${c.id}">ردّ (Reply)</button></div>` : '';
        if (c.sighting_lat != null && c.sighting_lng != null) {
          const own = d.is_owner && c.phone;
          return `<div class="row${reply ? ' reply' : ''}"><div class="av">${userAvatarHTML(c.avatar_fid, '👤')}</div>
            <div style="flex:1"><b>${esc(c.name || 'مستخدم')}</b>${priv} <span style="font-size:10.5px;color:#9aa8a0">${relTime(c.created_at)}</span>
              <div style="color:#ffd9d3;font-weight:800">📍 رأيته هنا!${c.sighting_time ? ' — 🕒 ' + esc(c.sighting_time) : ''}</div>
              ${c.body ? `<div>${esc(c.body)}</div>` : ''}
              <div class="soc-sight-row">
                <div class="ss-map" data-sightmap data-lat="${esc(c.sighting_lat)}" data-lng="${esc(c.sighting_lng)}"></div>
                ${own ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:7px">
                  <button type="button" class="soc-mini ok" data-sightchat="${esc(c.phone)}">💬 تواصل مع الشاهد</button>
                  <a class="soc-mini ok" href="tel:${esc(c.phone)}">📞 اتصال بالشاهد</a></div>` : ''}
              </div>${replyBtn}
            </div></div>`;
        }
        return `<div class="row${reply ? ' reply' : ''}"><div class="av">${userAvatarHTML(c.avatar_fid, '👤')}</div>
          <div><b>${esc(c.name || 'مستخدم')}</b>${priv} <span style="font-size:10.5px;color:#9aa8a0">${relTime(c.created_at)}</span><div>${esc(c.body)}</div>${replyBtn}</div></div>`;
      }
      function paintComments(d) {
        const list = d.comments || [];
        const sightBtn = p.is_missing ? '<button type="button" class="soc-sight-btn" data-sightbtn>📍 رأيته! حدّد المكان على الخريطة والوقت</button>' : '';
        const roots = list.filter(c => !c.parent_id);
        const rows = roots.map(c => commentRow(c, d, false) + list.filter(r => Number(r.parent_id) === Number(c.id)).map(r => commentRow(r, d, true)).join('')).join('');
        cmtList.innerHTML = sightBtn + (list.length ? rows : '<div class="soc-empty" style="padding:6px">لا تعليقات بعد — كن أول من يعلّق.</div>');
        cmtForm.classList.toggle('hide', !p.can_comment);
        const lock = card.querySelector('[data-cmtlock]'); if (lock) lock.classList.toggle('hide', !p.can_comment);
        cmtList.querySelectorAll('[data-reply]').forEach(b => b.onclick = () => {
          const box = card.querySelector('[data-cmtreply]');
          box.classList.remove('hide');
          box.dataset.parent = b.dataset.reply;
          box.innerHTML = `<div class="soc-cmt-in"><input maxlength="600" placeholder="اكتب ردّك…"><button type="button">➤</button></div>`;
          const inp = box.querySelector('input'), btn = box.querySelector('button');
          const send = async () => {
            const text = (inp.value || '').trim(); if (!text) return;
            if (!SOC.phone()) { await SOC.askPhone({ title: '💬 ردّ', note: 'أدخل رقمك للردّ على التعليق.' }); }
            const phone = SOC.phone(); if (!phone) return;
            btn.disabled = true;
            try {
              await api('posts/comment', { json: { post_id: p.id, phone, body: text, parent_id: Number(box.dataset.parent) } });
              box.classList.add('hide'); box.innerHTML = '';
              p.comments = (p.comments || 0) + 1;
              const cnt = cmtG.querySelector('.n'); if (cnt) cnt.textContent = p.comments;
              await loadComments();
            } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر إرسال الردّ')); }
            finally { btn.disabled = false; }
          };
          btn.onclick = send;
          inp.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
          inp.focus();
        });
        if (!p.can_comment) cmtList.insertAdjacentHTML('beforeend', '<div style="font-size:12px;color:#9aa8a0;padding:6px">🔒 صاحب المنشور حدّد من يُسمح له بالتعليق على هذا المنشور.</div>');
        // 📍 ربط زرّ «رأيته!» بفتح خريطة تحديد الدبوس
        const sb = cmtList.querySelector('[data-sightbtn]');
        if (sb) sb.onclick = () => openSightingModal(p, me, () => { loadComments(); });
        // 🗺️ رسم الخرائط المصغّرة لتعليقات الرؤية (تلقائياً عند الفتح)
        const maps = cmtList.querySelectorAll('[data-sightmap]');
        if (maps.length) ensureLeaflet().then(L => {
          maps.forEach(m => {
            if (m._socMap) return;
            try {
              const mm = L.map(m, { zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, tap: false }).setView([Number(m.dataset.lat), Number(m.dataset.lng)], 15);
              L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19 }).addTo(mm);
              L.marker([Number(m.dataset.lat), Number(m.dataset.lng)]).addTo(mm);
              m._socMap = mm;
            } catch (e) { }
          });
        }).catch(() => { });
        // 💬📞 تواصل مع الشاهد (لصاحب البلاغ/الإدارة فقط)
        cmtList.querySelectorAll('[data-sightchat]').forEach(b => b.onclick = () => SOC.openChat(b.dataset.sightchat));
      }
      async function loadComments() {
        const d = await api('posts/comments?post_id=' + p.id + (SOC.phone() ? '&me=' + encodeURIComponent(SOC.phone()) : ''));
        paintComments(d);
      }
      if (cmtG) cmtG.onclick = async () => {
        const hidden = cmtBox.classList.toggle('hide');
        if (hidden) return;
        try { await loadComments(); }
        catch (e) { cmtList.innerHTML = `<div class="soc-empty" style="padding:6px">⚠️ ${esc(e.message)}</div>`; }
      };
      if (cmtForm) {
        const inp = cmtForm.querySelector('input'), btn = cmtForm.querySelector('button');
        const submit = async () => {
          const text = (inp.value || '').trim(); if (!text) return;
          if (!SOC.phone()) { await SOC.askPhone({ title: '💬 تعليق', note: 'أدخل رقمك للتعليق على المنشور.' }); }
          const phone = SOC.phone(); if (!phone) return;
          btn.disabled = true;
          try {
            const priv = card.querySelector('[data-cmtpriv]');
            await api('posts/comment', { json: { post_id: p.id, phone, body: text, is_private: priv && priv.checked ? 1 : 0 } });
            if (priv) priv.checked = false;
            inp.value = ''; p.comments = (p.comments || 0) + 1;
            const cnt = cmtG.querySelector('.n'); if (cnt) cnt.textContent = p.comments;
            cmtG.click(); cmtG.click();
          } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر إرسال التعليق')); }
          finally { btn.disabled = false; }
        };
        btn.onclick = submit;
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
      }
    });
    fbDecorate(root, posts || []);
  }
  async function loadPosts(me, who, charity, extra) {
    const q = 'posts?' + (extra || '') + (charity ? 'charity=1&' : '') + (me ? 'me=' + encodeURIComponent(me) + '&' : '') + (who ? 'phone=' + encodeURIComponent(who) : '');
    const d = await api(q);
    return d.posts || [];
  }
  // ===============================================================
  //  📰 واجهة المنشورات العصرية + 🏷️ منشورات التجار والبيع + 🩸 نداءات الدم
  // ===============================================================
  const fbSvg = (d, fill) => `<svg viewBox="0 0 24 24" fill="${fill || 'none'}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const FB_I = {
    like: '<path d="M7 10.5V21H4a1 1 0 0 1-1-1v-8.5a1 1 0 0 1 1-1z"/><path d="M7 10.5 11.2 3a2.3 2.3 0 0 1 3.3 2.6L13.8 9H19a2 2 0 0 1 2 2.4l-1.5 7.8A2.2 2.2 0 0 1 17.3 21H7"/>',
    cmt: '<path d="M21 11.5c0 4.4-4 8-9 8-1.3 0-2.6-.3-3.7-.7L3.5 20.5l1.3-4A7.6 7.6 0 0 1 3 11.5c0-4.4 4-8 9-8s9 3.6 9 8z"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01" stroke-width="2.6"/>',
    gift: '<rect x="3" y="8" width="18" height="4.5" rx="1"/><path d="M5 12.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7.5M12 8v13"/><path d="M12 8C10.5 4 6 3.5 6.5 6.2 6.8 7.8 9.5 8 12 8zM12 8c1.5-4 6-4.5 5.5-1.8C17.2 7.8 14.5 8 12 8z"/>',
    share: '<path d="M14 4.5 21.5 11 14 17.5v-4c-5 0-8.5 1.5-11 5.5 1-5.5 4-10.5 11-11z"/>',
    photo: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.8"/><path d="m21 15.5-5-5L6 20"/>',
    tag: '<path d="M3 4v7.2a2 2 0 0 0 .6 1.4l8 8a2 2 0 0 0 2.8 0l6.2-6.2a2 2 0 0 0 0-2.8l-8-8A2 2 0 0 0 11.2 3H4a1 1 0 0 0-1 1z"/><circle cx="8" cy="8" r="1.5"/>',
    heart: '<path d="M12 20.5S3.5 15.4 3.5 9.3A4.8 4.8 0 0 1 12 6.4a4.8 4.8 0 0 1 8.5 2.9c0 6.1-8.5 11.2-8.5 11.2z"/>',
    drop: '<path d="M12 3s7 7.6 7 12a7 7 0 0 1-14 0c0-4.4 7-12 7-12z"/><path d="M9 15.5a3 3 0 0 0 3 3"/>',
    feed: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18-3-3.5-3-14.5 0-18"/>',
    people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-4 3-6.5 6.5-6.5s6.5 2.5 6.5 6.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14c2.2.8 3.5 3 3.5 6"/>',
    pin: '<path d="M12 21.5s7-6.6 7-12a7 7 0 0 0-14 0c0 5.4 7 12 7 12z"/><circle cx="12" cy="9.5" r="2.5"/>',
    bag: '<path d="M5 8h14l1 12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 20z"/><path d="M8.5 11V7a3.5 3.5 0 0 1 7 0v4"/>',
    video: '<rect x="2.5" y="5.5" width="13.5" height="13" rx="3"/><path d="m16 10.5 5.5-3.5v10L16 13.5"/>',
    grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><path d="M17 14v6M14 17h6"/>',
    phone: '<path d="M5 3.5h3.5l1.8 4.5-2.3 1.5a12 12 0 0 0 6.5 6.5l1.5-2.3 4.5 1.8V19a1.8 1.8 0 0 1-2 1.8A17 17 0 0 1 3.2 5.5 1.8 1.8 0 0 1 5 3.5z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    alert: '<path d="M10.3 4 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4.5M12 17h.01"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>',
    prev: '<path d="m9 5 7 7-7 7"/>', next: '<path d="m15 5-7 7 7 7"/>',
    check: '<path d="m12 2 2.4 2 3.1-.3.9 3 2.7 1.6-.9 3 .9 3-2.7 1.6-.9 3-3.1-.3L12 22l-2.4-2-3.1.3-.9-3-2.7-1.6.9-3-.9-3 2.7-1.6.9-3 3.1.3z"/>'
  };
  const fbI = k => fbSvg(FB_I[k]);
  const fbVerified = '<svg class="fb-ver" viewBox="0 0 24 24" aria-label="موثّق"><g fill="#3b8cf5">' + FB_I.check + '</g><path d="m8 12.3 2.7 2.7L16 9.6" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const fbSrc = u => String(window.API_BASE || '').replace(/\/+$/, '') + u;

  function fbCSS() {
    if ($('fbFeedCSS')) return;
    const st = document.createElement('style'); st.id = 'fbFeedCSS';
    st.textContent = `
    .fb-wall,.fb-card{--fb-card:#151a1f;--fb-soft:#222931;--fb-line:rgba(255,255,255,.09);--fb-mut:#a0a9b4;--fb-blue:#4b9bff;color:#eef1f4;direction:rtl}
    .fb-wall{max-width:680px;margin:0 auto;width:100%}
    .fb-card .soc-vid{width:auto}
    .fb-extra{display:flex;justify-content:center;gap:6px;margin-top:6px}.fb-extra button{border:0;background:none;color:var(--fb-mut);font:700 12px Cairo,system-ui,sans-serif;cursor:pointer;padding:3px 8px}
    .fb-wall>svg,.fb-i{flex:none}
    .fb-tabs{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px;margin-bottom:12px;background:var(--fb-card);border:1px solid var(--fb-line);border-radius:14px}
    .fb-tabs button{display:flex;align-items:center;justify-content:center;gap:7px;min-height:44px;border:0;border-radius:10px;background:none;color:var(--fb-mut);font:800 14px Cairo,system-ui,sans-serif;cursor:pointer;padding:4px 6px}
    .fb-tabs svg{width:19px;height:19px;flex:none}
    .fb-tabs button.on{background:rgba(75,155,255,.16);color:#8cc0ff}
    .fb-tabs button[data-fbtab=sale].on{background:rgba(212,175,55,.18);color:#f5d76e}
    .fb-box{background:var(--fb-card);border:1px solid var(--fb-line);border-radius:16px;padding:14px;margin-bottom:12px}
    .fb-row{display:flex;align-items:center;gap:10px}
    .fb-av,.fb-card .soc-post-top .soc-u-av{width:44px;height:44px;flex:none;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:linear-gradient(145deg,#3a4656,#232b35);color:#fff;font-weight:800;font-size:18px;border:0}
    .fb-av img{width:100%;height:100%;object-fit:cover}
    .fb-card.own .soc-post-top .soc-u-av{box-shadow:0 0 0 2px #d4af37}
    .fb-ask{flex:1;min-width:0;text-align:right;border:0;border-radius:999px;background:var(--fb-soft);color:var(--fb-mut);padding:10px 16px;font:600 15px Cairo,system-ui,sans-serif;cursor:pointer}
    .fb-ask:hover{background:#2b333d}
    .fb-kinds{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-top:12px;padding-top:10px;border-top:1px solid var(--fb-line)}
    .fb-kinds button{display:flex;flex-direction:column;align-items:center;gap:5px;border:0;border-radius:10px;background:none;color:#d5dae0;padding:7px 2px;font:700 12px/1.35 Cairo,system-ui,sans-serif;cursor:pointer}
    .fb-kinds button:hover{background:var(--fb-soft)}
    .fb-kinds svg{width:24px;height:24px;fill:currentColor;fill-opacity:.18}
    .fb-wall #socComposer.fb-comp{background:var(--fb-card);border:1px solid rgba(75,155,255,.4);border-radius:16px;padding:14px}
    .fb-comp-h{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;font-weight:800;font-size:16px}
    .fb-ib{width:36px;height:36px;flex:none;display:grid;place-items:center;border:0;border-radius:50%;background:rgba(255,255,255,.07);color:#c9d0d8;cursor:pointer;padding:0}
    .fb-ib svg{width:19px;height:19px}
    .fb-card.soc-post{background:var(--fb-card);border:1px solid var(--fb-line);border-radius:16px;padding:14px 0 6px;margin-bottom:12px;box-shadow:0 6px 20px rgba(0,0,0,.25)}
    .fb-card>*{margin-inline:14px}
    .fb-card.sale{border-color:rgba(212,175,55,.4)}
    .fb-card .soc-post-top{position:relative;margin-bottom:10px}
    .fb-card .soc-post-nm{display:flex;align-items:center;flex-wrap:wrap;gap:5px;color:#f5f7fa;font-size:15px;line-height:1.4}
    .fb-ver{width:17px;height:17px;flex:none}
    .fb-badge{font-size:10.5px;font-weight:800;line-height:1.7;padding:0 8px;border-radius:999px;background:rgba(255,255,255,.08);color:#b9c2cc}
    .fb-badge.g{background:rgba(212,175,55,.18);color:#f5d76e}.fb-badge.b{background:rgba(75,155,255,.18);color:#8cc0ff}.fb-badge.r{background:rgba(244,63,94,.18);color:#fda4af}.fb-badge.e{background:rgba(16,185,129,.16);color:#6ee7b7}
    .fb-card .soc-post-t{display:flex;align-items:center;gap:5px;font-size:12px;color:var(--fb-mut);margin-top:2px}
    .fb-card .soc-post-t svg{width:13px;height:13px}
    .fb-menu{position:absolute;z-index:30;top:42px;left:0;min-width:170px;padding:6px;background:#232a32;border:1px solid rgba(255,255,255,.12);border-radius:12px;box-shadow:0 12px 30px rgba(0,0,0,.55);display:none}
    .fb-menu.open{display:block}
    .fb-menu button{display:block;width:100%;text-align:right;border:0;background:none;color:#eef1f4;padding:9px 12px;border-radius:8px;font:700 13.5px Cairo,system-ui,sans-serif;cursor:pointer}
    .fb-menu button:hover{background:rgba(255,255,255,.08)}
    .fb-card .soc-post-body{font-size:15.5px;line-height:1.8;color:#eef1f4;margin-bottom:12px}
    .fb-card .soc-post-body.big{font-size:21px;font-weight:700;line-height:1.6}
    .fb-card .soc-post-body.clamp{display:-webkit-box;-webkit-line-clamp:5;-webkit-box-orient:vertical;overflow:hidden;margin-bottom:2px}
    .fb-moretxt{border:0;background:none;color:var(--fb-mut);font:800 14px Cairo,system-ui,sans-serif;padding:0 0 10px;cursor:pointer}
    .fb-card .soc-post-img{display:block;margin:0 0 10px;border:0;border-radius:0;max-height:560px;object-fit:contain;background:#0b0e11;cursor:zoom-in}
    .fb-stats{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:30px;color:var(--fb-mut);font-size:13px}
    .fb-stats button{display:flex;align-items:center;gap:5px;border:0;background:none;color:inherit;font:600 13px Cairo,system-ui,sans-serif;cursor:pointer;padding:2px 0}
    .fb-bar{position:relative;display:grid;grid-template-columns:1fr 1fr 1.25fr 1fr;gap:2px;border-top:1px solid var(--fb-line);padding-top:5px}
    .fb-card .fb-bar{margin-inline:8px}
    .fb-act{display:flex;align-items:center;justify-content:center;gap:6px;min-height:42px;border:0!important;border-radius:9px!important;background:none!important;color:#b8c0c9!important;font:700 13.5px Cairo,system-ui,sans-serif!important;cursor:pointer;padding:4px 2px!important;white-space:nowrap}
    .fb-act:hover{background:rgba(255,255,255,.06)!important}
    .fb-act svg{width:21px;height:21px;flex:none;fill:currentColor;fill-opacity:.12}
    .fb-act.g svg{color:#f472b6}
    .fb-act.on{color:var(--fb-blue)!important}.fb-act.on svg{fill-opacity:.9;animation:fbPop .35s ease}
    @keyframes fbPop{50%{transform:scale(1.3)}}
    @media(max-width:520px){.fb-act{flex-direction:column;gap:2px;font-size:12px!important;min-height:50px}}
    .fb-card .soc-react.fb-pick{position:absolute;z-index:30;bottom:calc(100% + 4px);right:4px;margin:0;padding:6px;gap:2px;flex-wrap:nowrap;background:#262d36;border:1px solid rgba(255,255,255,.12);border-radius:999px;box-shadow:0 10px 28px rgba(0,0,0,.6);display:none}
    .fb-card .soc-react.fb-pick.open{display:flex}
    .fb-pick button{font-size:22px!important;border:0!important;background:none!important;padding:4px 7px!important;transition:transform .15s}
    .fb-pick button:hover{transform:scale(1.25)}.fb-pick button.on{background:rgba(75,155,255,.25)!important}
    .fb-card .soc-cmt .row>div:last-child{background:var(--fb-soft);border-radius:16px;padding:6px 12px}
    .fb-card .soc-cmt .row .av{width:32px;height:32px}
    .fb-card .soc-cmt-in input{border-radius:999px;background:var(--fb-soft);border-color:transparent;min-width:0}
    .fb-gridw{position:relative;margin:0 0 12px!important}
    .fb-grid{display:grid;gap:3px;grid-template-columns:1fr 1fr;background:#0b0e11}
    .fb-grid button{position:relative;padding:0;border:0;overflow:hidden;cursor:zoom-in;aspect-ratio:1;background:#1c2229}
    .fb-grid img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transition:transform .3s}
    .fb-grid button:hover img{transform:scale(1.03)}
    .fb-grid.n1{grid-template-columns:1fr}.fb-grid.n1 button{aspect-ratio:4/3}
    .fb-grid.n2 button{aspect-ratio:3/4}
    .fb-grid.n4 button{aspect-ratio:4/3}
    .fb-grid.n3 button:first-child{grid-column:1/-1;aspect-ratio:2/1}
    .fb-sale{position:absolute;z-index:2;top:10px;right:10px;display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:9px;background:linear-gradient(135deg,#ff4d5e,#c8102e);color:#fff;font-weight:900;font-size:13px;box-shadow:0 4px 14px rgba(200,16,46,.45);pointer-events:none}
    .fb-sale svg{width:15px;height:15px}
    .fb-cnt{position:absolute;z-index:2;bottom:10px;left:10px;display:flex;gap:5px;align-items:center;background:rgba(0,0,0,.65);color:#fff;border-radius:999px;padding:1px 10px;font-size:12px;font-weight:700;pointer-events:none}
    .fb-cnt svg{width:14px;height:14px}
    .fb-price{display:inline-block;padding:3px 14px;border-radius:10px;background:linear-gradient(180deg,#fbe38a,#d4af37);color:#1c1404;font-weight:900;font-size:18px}
    .fb-price.na{background:rgba(212,175,55,.12);border:1px solid rgba(212,175,55,.45);color:#f5d76e;font-size:14px;font-weight:800}
    .fb-info{margin-bottom:12px!important;padding:12px;border-radius:13px;background:var(--fb-soft);display:grid;gap:9px}
    .fb-loc{display:flex;align-items:center;gap:7px;font-weight:700;font-size:14px}
    .fb-loc svg{width:19px;height:19px;color:#f87171;flex:none}
    .fb-loc small{color:var(--fb-mut);font-weight:600}
    .fb-btns{display:flex;gap:8px;flex-wrap:wrap}
    .fb-btn{flex:1 1 auto;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:42px;padding:6px 12px;border:0;border-radius:10px;background:#2f3843;color:#f1f4f7;text-decoration:none;text-align:center;font:800 13.5px Cairo,system-ui,sans-serif;cursor:pointer}
    .fb-btn:disabled{opacity:.55}
    .fb-btn.blue{background:#2374e1;color:#fff}.fb-btn.green{background:#15803d;color:#fff}.fb-btn.wa{background:#128c4a;color:#fff}.fb-btn.ms{background:linear-gradient(135deg,#0a7cff,#a033ff);color:#fff}.fb-btn.red{background:#be123c;color:#fff}.fb-btn.map{background:#e8eef6;color:#16202c}
    .fb-lb{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.96);display:flex;flex-direction:column;font-family:Cairo,system-ui,sans-serif;color:#fff;direction:rtl}
    .fb-lb-t{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;font-weight:800}
    .fb-lb .fb-ib{width:42px;height:42px;background:rgba(255,255,255,.14);color:#fff}
    .fb-lb-s{flex:1;min-height:0;display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none}
    .fb-lb-s::-webkit-scrollbar{display:none}
    .fb-lb-s>div{flex:0 0 100%;scroll-snap-align:center;display:flex;align-items:center;justify-content:center;overflow:hidden}
    .fb-lb-s img{max-width:100%;max-height:100%;object-fit:contain;cursor:zoom-in;transition:transform .2s;margin:auto}
    .fb-lb-s>div.z{overflow:auto;align-items:flex-start;justify-content:flex-start}
    .fb-lb-s>div.z img{max-width:none;max-height:none;width:200%;cursor:zoom-out}
    .fb-lb .nav{position:absolute;top:50%;transform:translateY(-50%)}.fb-lb .nav.p{right:10px}.fb-lb .nav.n{left:10px}
    .fb-lb-d{display:flex;justify-content:center;gap:8px;padding:12px}
    .fb-lb-d button{width:54px;height:54px;padding:0;border:2px solid transparent;border-radius:9px;overflow:hidden;opacity:.55;cursor:pointer;background:none}
    .fb-lb-d button.on{border-color:#f5d76e;opacity:1}.fb-lb-d img{width:100%;height:100%;object-fit:cover}
    .fb-form .soc-sheet{max-width:520px;background:#151a1f}
    .fb-lbl{display:block;font-weight:800;font-size:14px;margin:12px 0 2px;color:#eef1f4}.fb-lbl small{color:#a0a9b4;font-weight:600}
    .fb-hint{font-size:12px;color:#a0a9b4;line-height:1.6;margin:-4px 0 8px}
    .fb-err{min-height:18px;color:#fca5a5;font-size:13px;font-weight:700;margin:8px 0}
    .fb-up{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:8px}
    .fb-up>div,.fb-up>label{position:relative;aspect-ratio:1;border-radius:12px;overflow:hidden;background:#222931}
    .fb-up img{width:100%;height:100%;object-fit:cover;display:block}
    .fb-up>div button{position:absolute;top:4px;left:4px;width:26px;height:26px;padding:0;border:0;border-radius:50%;background:rgba(0,0,0,.75);color:#fff;display:grid;place-items:center;cursor:pointer}
    .fb-up>div svg{width:14px;height:14px}
    .fb-up>label{display:flex;flex-direction:column;align-items:center;justify-content:center;border:1.5px dashed rgba(212,175,55,.6);color:#f5d76e;font-size:12px;font-weight:800;cursor:pointer}
    .fb-up>label svg{width:24px;height:24px}
    .fb-two{display:grid;grid-template-columns:1fr 1fr;gap:8px}
    .fb-form .soc-map-pick{height:210px;isolation:isolate;z-index:0}
    .fb-blood{border-color:rgba(244,63,94,.5)!important;background:linear-gradient(160deg,#2a141b,#151a1f 70%)!important;padding:14px!important}
    .fb-blood h4{margin:0 0 10px;color:#fda4af;font-size:14px}
    .fb-bt{width:64px;height:64px;flex:none;display:grid;place-items:center;border-radius:18px;background:linear-gradient(145deg,#f43f5e,#9f1239);color:#fff;font:900 22px system-ui,sans-serif;direction:ltr}
    .fb-bm{font-size:14px;line-height:1.8;color:#eef1f4}.fb-bm small{color:#a0a9b4}
    .fb-types{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:8px 0 4px;direction:ltr}
    .fb-types button.on{background:#e11d48;color:#fff}
    .fb-sec{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:4px 2px 12px}
    .fb-sec b{font-size:16px}.fb-sec .fb-btn{flex:none}
    .fb-empty{text-align:center;padding:30px 16px;color:var(--fb-mut);background:var(--fb-card);border-radius:16px;border:1px dashed rgba(255,255,255,.15)}
    .fb-empty .fb-btn{margin-top:12px}
    .fb-wall,.fb-card{--fb-card:linear-gradient(160deg,rgba(30,33,43,.92),rgba(20,22,29,.94));--fb-soft:rgba(255,255,255,.065);--fb-line:rgba(255,255,255,.08);--fb-mut:#a3a9b8;--fb-blue:#5aa2ff}
    .fb-wall{display:flex;flex-direction:column;gap:16px}
    .fb-wall>*,.fb-wall .fb-box,.fb-wall .fb-card.soc-post,.fb-wall .fb-tabs,.fb-wall .fb-sec,.fb-wall #socComposer{margin-bottom:0}
    .fb-wall #socWallList{display:flex;flex-direction:column;gap:16px}
    .fb-secw:empty{display:none}
    .fb-tabs{position:relative;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:0;padding:4px;border-radius:22px;background:rgba(22,24,32,.86);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-color:var(--fb-line)}
    .fb-ind{position:absolute;top:4px;bottom:4px;right:4px;width:calc((100% - 8px)/var(--n));transform:translateX(calc(var(--i,0)*-100%));border-radius:18px;background:linear-gradient(160deg,#3d8bff,#1f5fd0);box-shadow:0 6px 16px rgba(37,110,230,.35),inset 0 1px 0 rgba(255,255,255,.25);transition:transform .32s cubic-bezier(.3,.9,.3,1),background .3s}
    .fb-tabs[data-on=sale] .fb-ind{background:linear-gradient(160deg,#fbe38a,#d4a52c);box-shadow:0 6px 16px rgba(212,165,44,.3),inset 0 1px 0 rgba(255,255,255,.5)}
    .fb-tabs[data-on=care] .fb-ind{background:linear-gradient(160deg,#f0456a,#b3123a);box-shadow:0 6px 16px rgba(220,40,80,.35),inset 0 1px 0 rgba(255,255,255,.25)}
    .fb-tabs button,.fb-tabs button[data-fbtab=sale].on{position:relative;z-index:1;min-height:46px;gap:6px;padding:6px 8px;border-radius:18px;background:none;font-size:13.5px;line-height:1.35;text-wrap:balance;transition:color .25s}
    .fb-tabs button.on{color:#fff}.fb-tabs button[data-fbtab=sale].on{color:#1c1404}
    .fb-box,.fb-card.soc-post,.fb-wall #socComposer.fb-comp{padding:16px;border-radius:22px;background:var(--fb-card);border:1px solid var(--fb-line);box-shadow:inset 0 1px 0 rgba(255,255,255,.05),0 10px 28px rgba(0,0,0,.28)}
    .fb-card.soc-post{padding:16px 0 6px}
    .fb-card>*,.fb-card .soc-vid{margin-inline:16px}
    .fb-card.soc-post,.fb-blood,.fb-comp,.fb-secw>*{animation:fbIn .32s ease backwards}
    @keyframes fbIn{from{opacity:0;transform:translateY(10px)}}
    .fb-row{gap:12px}
    .fb-ask{padding:11px 18px;transition:background .2s}.fb-ask:hover{background:rgba(255,255,255,.1)}
    .fb-kinds{grid-template-columns:repeat(3,1fr);margin-top:14px}
    .fb-kinds button{flex-direction:row;justify-content:center;gap:8px;font-size:13.5px;min-height:40px;transition:background .2s}
    .fb-kinds span{display:flex}.fb-kinds svg{width:21px;height:21px}
    .fb-card .soc-post-top{gap:12px;margin-bottom:12px}
    .fb-card .soc-post-body{font-size:15.5px;line-height:1.85;color:#e9ecf2}
    .fb-card .soc-post-body.big{font-size:20px}
    .fb-bar{grid-template-columns:repeat(4,1fr)}
    .fb-act{transition:background .2s,transform .15s}.fb-act:active{transform:scale(.94)}
    @media(max-width:520px){.fb-act{flex-direction:row;gap:5px;min-height:44px;font-size:12.5px!important}.fb-act svg{width:19px;height:19px}.fb-tabs button{flex-direction:column;gap:3px;font-size:12px;padding:7px 4px}.fb-tabs svg{width:18px;height:18px}}
    .fb-btn{border-radius:13px;min-height:44px;background:rgba(255,255,255,.09);transition:transform .15s,filter .2s}
    .fb-btn:hover{filter:brightness(1.1)}.fb-btn:active{transform:scale(.97)}
    .fb-btn svg{width:19px;height:19px;flex:none}
    .fb-btn.blue{background:linear-gradient(180deg,#3b8bff,#1f63d6)}.fb-btn.green{background:linear-gradient(180deg,#1fa463,#137a47)}.fb-btn.red{background:linear-gradient(180deg,#e8365c,#b3123a)}.fb-btn.wa{background:linear-gradient(180deg,#1fae5b,#128c4a)}.fb-btn.ms{background:linear-gradient(135deg,#0a7cff,#a033ff)}.fb-btn.map{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.1);color:#eef1f6}
    .fb-btn.gold{background:linear-gradient(180deg,#fbe38a,#d4af37 65%,#c09a2c);color:#1c1404;box-shadow:inset 0 1px 0 rgba(255,255,255,.55)}
    .fb-card.sale{border-color:rgba(212,175,55,.32);background:radial-gradient(360px 200px at 100% 0,rgba(212,175,55,.1),transparent),var(--fb-card)}
    .fb-card .fb-gridw{margin:0 12px 14px!important;border-radius:16px;overflow:hidden}
    .fb-sale{border-radius:999px;background:linear-gradient(135deg,#ff5470,#c8102e);border:1px solid rgba(255,255,255,.25)}
    .fb-cnt{backdrop-filter:blur(6px)}
    .fb-card.sale .soc-post-body{font-weight:600}
    .fb-price{border-radius:12px;padding:4px 16px;font-size:19px;box-shadow:0 4px 14px rgba(212,175,55,.25)}.fb-price.na{box-shadow:none}
    .fb-info{padding:14px;border-radius:16px;gap:10px;margin-bottom:14px!important}
    .fb-btns{flex-wrap:nowrap}.fb-btns .fb-btn{flex:1 1 0}
    .fb-tools{display:flex;gap:10px;align-items:stretch}.fb-tools>.fb-btn{flex:none}
    .fb-search{flex:1;min-width:0;display:flex;align-items:center;gap:8px;padding:0 14px;border-radius:14px;background:rgba(255,255,255,.06);border:1px solid var(--fb-line);color:var(--fb-mut)}
    .fb-search:focus-within{border-color:rgba(212,175,55,.6)}
    .fb-search svg{width:18px;height:18px;flex:none}
    .fb-search input{flex:1;min-width:0;border:0;outline:0;background:none;color:#fff;font:600 14px Cairo,system-ui,sans-serif}
    .fb-care{display:grid;gap:14px}.fb-care .fb-tools{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.fb-care .fb-tools>.fb-btn{flex-direction:column;gap:4px;padding:10px 4px;font-size:13px}
    .fb-chips{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none}.fb-chips::-webkit-scrollbar{display:none}
    .fb-chips button{flex:none;border:1px solid var(--fb-line);background:none;color:var(--fb-mut);border-radius:999px;padding:5px 14px;font:700 13px Cairo,system-ui,sans-serif;cursor:pointer;transition:.2s}
    .fb-chips button.on{background:#eef1f6;color:#14161d;border-color:#eef1f6}
    .fb-blood{display:grid;gap:14px;border-color:rgba(244,63,94,.35)!important;background:radial-gradient(320px 200px at 100% 0,rgba(244,63,94,.2),transparent),var(--fb-card)!important}
    .fb-cause{display:flex;align-items:center;gap:8px;font-weight:800;font-size:13.5px;color:#6ee7b7}
    .fb-cause.r{color:#fda4af}.fb-cause svg{width:18px;height:18px;fill:currentColor;fill-opacity:.25}
    .fb-cause small{margin-inline-start:auto;color:var(--fb-mut);font-weight:600;font-size:12px}
    .fb-card .fb-cause{margin-bottom:12px;padding:8px 12px;border-radius:12px;background:rgba(16,185,129,.1)}
    .fb-card.charity{border-color:rgba(16,185,129,.3);background:radial-gradient(320px 200px at 100% 0,rgba(16,185,129,.13),transparent),var(--fb-card)}
    .fb-bt{width:76px;height:76px;margin:6px;border-radius:10px 50% 50% 50%;transform:rotate(45deg);box-shadow:0 8px 20px rgba(225,29,72,.35)}
    .fb-bt span{transform:rotate(-45deg);font-size:23px}
    .fb-bm{display:grid;gap:3px;min-width:0;line-height:1.6}.fb-bm>b{font-size:16px}
    .fb-bm span{display:flex;align-items:center;gap:7px;color:#c3c8d4}.fb-bm svg{width:16px;height:16px;flex:none;color:#fb7185}
    .fb-quick{display:grid;grid-template-columns:1fr 1fr;gap:10px}.fb-card .fb-quick{margin:12px 16px}
    .fb-card .soc-charity{padding:12px;border-radius:16px;background:var(--fb-soft);border-color:var(--fb-line)}
    .fb-card .soc-charity-btn{background:linear-gradient(180deg,#1fae78,#0f7d57)}
    .fb-card .soc-charity-verify{background:rgba(245,158,11,.08);border-color:rgba(245,158,11,.25);color:#f3d9a4}
    .fb-card .soc-missing{border-radius:16px;box-shadow:none}
    .fb-opts{display:grid;gap:8px}
    .fb-opts button{display:flex;align-items:center;gap:12px;padding:10px 12px;border:1px solid rgba(255,255,255,.08);border-radius:14px;background:rgba(255,255,255,.05);color:#eef1f6;font:700 14.5px Cairo,system-ui,sans-serif;cursor:pointer;text-align:right}
    .fb-opts button:hover{background:rgba(255,255,255,.1)}
    .fb-opts i{width:40px;height:40px;flex:none;display:grid;place-items:center;border-radius:12px;background:rgba(255,255,255,.07)}.fb-opts i svg{width:22px;height:22px}
    .fb-empty{padding:36px 20px;border-radius:22px;border:1px solid var(--fb-line)}
    .fb-empty i{width:64px;height:64px;margin:0 auto 12px;display:grid;place-items:center;border-radius:20px;background:var(--fb-soft);color:#f5d76e}.fb-empty i svg{width:30px;height:30px}
    .fb-empty b{display:block;color:#eef1f6;font-size:16px}.fb-empty p{margin:4px 0 0;font-size:14px}.fb-empty p:empty{display:none}
    .fb-skel{display:grid;gap:12px;padding:16px;border-radius:22px;background:var(--fb-card);border:1px solid var(--fb-line)}
    .fb-skel i{height:14px;border-radius:8px;background:linear-gradient(100deg,rgba(255,255,255,.05) 30%,rgba(255,255,255,.12) 50%,rgba(255,255,255,.05) 70%) 0 0/200% 100%;animation:fbSk 1.3s linear infinite}
    .fb-skel i:first-child{width:45%;height:36px;border-radius:18px}.fb-skel i:last-child{height:120px;border-radius:14px}
    @keyframes fbSk{to{background-position:-200% 0}}
    @media(prefers-reduced-motion:reduce){.fb-wall *,.fb-wall *::before{animation:none!important;transition:none!important}}
    `;
    document.head.appendChild(st);
  }
  function fbAvatar(fid, name) {
    const u = userAvatarUrl(fid), ch = esc((String(name || '').trim()[0]) || '؟');
    return u ? `<img src="${esc(u)}" alt="" data-ch="${ch}" onerror="this.parentNode.textContent=this.dataset.ch">` : ch;
  }
  function fbCopy(text, done) {
    const fail = () => {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;top:0'; document.body.appendChild(ta); ta.select();
      let done2 = false; try { done2 = document.execCommand('copy'); } catch (e) { }
      ta.remove(); if (done2) done(); else prompt('انسخ النص:', text);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fail); else fail();
  }
  // ماسنجر لا يقبل نصاً جاهزاً في الرابط: على الهاتف نفتح قائمة المشاركة بالنص، وعلى الحاسوب ننسخ النص ونفتح ماسنجر
  SOC.shareMessenger = function (title, text) {
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const fallback = () => {
      fbCopy(text, () => toast('تم نسخ الرسالة، الصقها في محادثة ماسنجر'));
      if (mobile) location.href = 'fb-messenger://share/?link=' + encodeURIComponent(location.origin + '/');
      else window.open('https://www.messenger.com/', '_blank', 'noopener');
    };
    if (mobile && navigator.share) navigator.share({ title, text }).catch(e => { if (!e || e.name !== 'AbortError') fallback(); });
    else fallback();
  };
  SOC.bloodShareText = c => `🩸 نداء إنساني عاجل للتبرع بالدم\n\nمريض بحاجة إلى تبرعكم، وتبرعكم قد ينقذ حياة.\n\n• فصيلة الدم المطلوبة: ${c.blood_type}\n• المكان: ${c.place || 'ثنية الحد'}\n• رقم الهاتف للتواصل: ${c.phone}\n\nإن لم تستطع التبرع فشارك النداء، فالدال على الخير كفاعله. 🤲\nعبر منصة Theniet Go\n${location.origin}/`;

  // 🔍 عارض الصور
  function fbViewer(list, start) {
    fbCSS();
    const ov = document.createElement('div'); ov.className = 'fb-lb'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'عرض الصور');
    const many = list.length > 1;
    ov.innerHTML = `<div class="fb-lb-t"><span data-c></span><button type="button" class="fb-ib" data-x aria-label="إغلاق">${fbI('x')}</button></div>
      <div class="fb-lb-s">${list.map((u, i) => `<div><img src="${esc(u)}" alt="صورة ${i + 1}"></div>`).join('')}</div>
      ${many ? `<button type="button" class="fb-ib nav p" data-p aria-label="السابقة">${fbI('prev')}</button><button type="button" class="fb-ib nav n" data-n aria-label="التالية">${fbI('next')}</button><div class="fb-lb-d">${list.map((u, i) => `<button type="button" data-d="${i}" aria-label="صورة ${i + 1}"><img src="${esc(u)}" alt=""></button>`).join('')}</div>` : '<div style="height:20px"></div>'}`;
    document.body.appendChild(ov);
    const prevOv = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const s = ov.querySelector('.fb-lb-s'), slides = [...s.children];
    let cur = start || 0;
    const paint = () => { ov.querySelector('[data-c]').textContent = (cur + 1) + ' / ' + list.length; ov.querySelectorAll('[data-d]').forEach((b, i) => b.classList.toggle('on', i === cur)); slides.forEach((d, i) => { if (i !== cur) d.classList.remove('z'); }); };
    const go = (i, smooth) => { cur = (i + list.length) % list.length; paint(); s.scrollTo({ left: -cur * s.clientWidth, behavior: smooth ? 'smooth' : 'auto' }); };
    s.addEventListener('scroll', () => { const i = Math.round(Math.abs(s.scrollLeft) / (s.clientWidth || 1)); if (i !== cur && slides[i]) { cur = i; paint(); } }, { passive: true });
    slides.forEach(d => d.onclick = e => {
      if (e.target.tagName !== 'IMG') { close(); return; }
      d.classList.toggle('z');
      if (d.classList.contains('z')) { d.scrollLeft = -(d.scrollWidth - d.clientWidth) / 2; d.scrollTop = (d.scrollHeight - d.clientHeight) / 2; }
    });
    const key = e => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft') go(cur + 1, true); else if (e.key === 'ArrowRight') go(cur - 1, true); };
    function close() { ov.remove(); document.body.style.overflow = prevOv; document.removeEventListener('keydown', key); }
    document.addEventListener('keydown', key);
    ov.querySelector('[data-x]').onclick = close;
    if (many) { ov.querySelector('[data-p]').onclick = () => go(cur - 1, true); ov.querySelector('[data-n]').onclick = () => go(cur + 1, true); ov.querySelectorAll('[data-d]').forEach(b => b.onclick = () => go(+b.dataset.d, true)); }
    go(cur, false);
  }

  const fbPrice = v => { const n = Number(v); return v && n > 0 ? n.toLocaleString('en-US') + ' دج' : ''; };
  const fbMap = p => `https://www.google.com/maps?q=${Number(p.lat)},${Number(p.lng)}`;
  function fbSaleHTML(p) {
    const im = (p.images || []).map(fbSrc);
    return `<div class="fb-gridw"><span class="fb-sale">${fbI('tag')}للبيع (FOR SALE)</span><div class="fb-grid n${im.length}">${im.map((u, i) => `<button type="button" data-img="${i}" aria-label="تكبير الصورة ${i + 1}"><img src="${esc(u)}" alt="" loading="lazy"></button>`).join('')}</div>${im.length > 1 ? `<span class="fb-cnt">${fbI('photo')}${im.length}</span>` : ''}</div>`;
  }
  function fbInfoHTML(p) {
    const pr = fbPrice(p.price);
    return `<div class="fb-pricew" style="margin-bottom:8px"><span class="fb-price${pr ? '' : ' na'}">${pr ? esc(pr) : 'السعر عند التواصل'}</span></div>`;
  }
  function fbContactHTML(p) {
    return `<div class="fb-info"><div class="fb-loc">${fbI('pin')}<span><small>مكان الالتقاء: </small>${esc(p.location_name || 'موقع محدد على الخريطة')}</span></div>
      <a class="fb-btn map" href="${esc(fbMap(p))}" target="_blank" rel="noopener">📍 الموقع على الخريطة (Google Maps)</a>
      ${p.sale_mine ? '' : `<div class="fb-btns"><button type="button" class="fb-btn blue" data-seller>💬 مراسلة البائع</button>${p.contact_phone ? `<a class="fb-btn green" href="tel:${esc(p.contact_phone)}">📞 اتصال</a>` : ''}</div>`}</div>`;
  }
  function fbShare(p, orig) {
    const link = location.origin + '/social.html?post=' + p.id;
    const text = [p.is_sale ? '🏷️ للبيع' : '', String(p.body || '').slice(0, 300), p.is_sale ? (fbPrice(p.price) || 'السعر عند التواصل') + (p.location_name ? ' · ' + p.location_name : '') : '', link].filter(Boolean).join('\n');
    const s = sheet('مشاركة المنشور', `<div style="display:grid;gap:8px"><button type="button" class="fb-btn blue" data-s="me">مشاركة في حسابي</button><a class="fb-btn wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}">مشاركة عبر واتساب</a><button type="button" class="fb-btn ms" data-s="ms">مشاركة عبر ماسنجر</button><button type="button" class="fb-btn" data-s="cp">نسخ الرابط</button></div>`);
    s.ov.classList.add('fb-form');
    s.body.querySelector('[data-s=me]').onclick = () => { s.close(); orig.disabled = false; orig.onclick(); };
    s.body.querySelector('[data-s=ms]').onclick = () => { s.close(); SOC.shareMessenger('منشور على Theniet Go', text); };
    s.body.querySelector('[data-s=cp]').onclick = () => { s.close(); fbCopy(link, () => toast('تم نسخ الرابط')); };
  }
  const fbClosePops = () => document.querySelectorAll('.fb-menu.open,.fb-pick.open').forEach(e => e.classList.remove('open'));
  document.addEventListener('click', e => { if (!e.target.closest || !e.target.closest('.fb-menu,.fb-pick,[data-pop]')) fbClosePops(); });

  function fbDecorate(root, posts) {
    fbCSS();
    const byId = {}; posts.forEach(p => byId[p.id] = p);
    root.querySelectorAll('.soc-post[data-pid]').forEach(card => {
      const p = byId[card.dataset.pid]; if (!p) return;
      const q = s => card.querySelector(s);
      card.classList.add('fb-card');
      if (p.author_owner) card.classList.add('own');
      if (p.is_sale) { card.classList.add('sale'); card.dataset.q = [p.body, p.location_name, p.author_name].join(' ').toLowerCase(); }
      if (p.is_charity) { card.classList.add('charity'); card.dataset.kind = 'charity'; }
      if (p.is_missing) card.dataset.kind = 'missing';
      const top = q('.soc-post-top'), bar = q('.soc-react');
      q('.soc-u-av').innerHTML = fbAvatar(p.author_avatar, p.author_name);
      top.children[1].style.minWidth = '0';
      let badge = p.author_owner ? fbVerified + '<span class="fb-badge g">رسمي</span>' : p.author_mod ? '<span class="fb-badge b">مراقب</span>' : '';
      if (p.is_sale && !p.shared_from_id) badge += '<span class="fb-badge g">بائع</span>';
      if (p.is_missing) badge += '<span class="fb-badge r">بلاغ مفقود</span>';
      q('.soc-post-nm').innerHTML = `<span>${esc(p.author_name || 'مستخدم')}</span>` + (badge || '<span class="fb-badge">عضو</span>');
      const pol = p.comment_policy === 'none' ? ' · التعليقات مغلقة' : p.comment_policy === 'friends' ? ' · التعليق للأصدقاء' : '';
      q('.soc-post-t').innerHTML = `<span title="${esc(new Date(p.created_at * 1000).toLocaleString('ar-DZ'))}">${relTime(p.created_at)}</span>·${fbI(p.audience === 'friends' ? 'people' : 'globe')}<span>${p.audience === 'friends' ? 'الأصدقاء' : 'عام'}${pol}</span>`;
      // قائمة الخيارات
      const mb = document.createElement('button'); mb.type = 'button'; mb.className = 'fb-ib'; mb.dataset.pop = '1'; mb.setAttribute('aria-label', 'خيارات المنشور'); mb.innerHTML = fbI('more');
      const menu = document.createElement('div'); menu.className = 'fb-menu';
      [q('[data-reportg]'), q('[data-del]')].forEach(b => { if (b) { b.className = ''; menu.appendChild(b); } });
      menu.addEventListener('click', fbClosePops);
      mb.onclick = () => { const o = menu.classList.contains('open'); fbClosePops(); menu.classList.toggle('open', !o); };
      top.append(mb, menu);

      let body = q('.soc-post-body');
      if (body && !p.is_sale && !p.photo && !p.video && !p.is_charity && !p.is_missing && p.body.length <= 80) body.classList.add('big');
      if (body && p.is_sale && (p.body.length > 320 || p.body.split('\n').length > 6)) {
        body.classList.add('clamp');
        body.insertAdjacentHTML('afterend', '<button type="button" class="fb-moretxt">عرض المزيد</button>');
        const mt = q('.fb-moretxt'); mt.onclick = () => { body.classList.remove('clamp'); mt.remove(); };
      }
      const img = q('.soc-post-img');
      if (img) img.onclick = () => fbViewer([img.src], 0);
      if (p.is_sale) {
        const anchor = body || top.nextSibling;
        const tmp = document.createElement('div'); tmp.innerHTML = fbSaleHTML(p) + fbInfoHTML(p);
        [...tmp.children].forEach(c => card.insertBefore(c, anchor));
        const after = q('.soc-gift-strip') || bar;
        after.insertAdjacentHTML('beforebegin', fbContactHTML(p));
        card.querySelectorAll('[data-img]').forEach(b => b.onclick = () => fbViewer(p.images.map(fbSrc), +b.dataset.img));
        const sl = q('[data-seller]');
        if (sl) sl.onclick = async () => {
          if (!SOC.phone()) await SOC.askPhone({ title: '💬 مراسلة البائع', note: 'سجّل الدخول لمراسلة البائع.' });
          const phone = SOC.phone(); if (!phone) return;
          sl.disabled = true;
          try {
            const d = await api('posts/sale-contact', { json: { phone, post_id: p.sale_id } });
            await SOC.openChat(d.with);
            const inp = [...document.querySelectorAll('#chIn')].pop();
            if (inp && !inp.value) { inp.value = 'مرحباً، هل ما زال هذا متوفراً؟ (' + String(p.body || '').split('\n')[0].slice(0, 60) + ')'; inp.dispatchEvent(new Event('input', { bubbles: true })); }
          } catch (e) { toast('⚠️ ' + e.message); }
          sl.disabled = false;
        };
      }
      if (p.is_charity) top.insertAdjacentHTML('afterend', `<div class="fb-cause">${fbI('heart')}مبادرة خيرية${FB_CKIND[p.charity_kind] ? ' · ' + FB_CKIND[p.charity_kind] : ''}${p.charity_total_dzd ? '<small>المطلوب ' + fbPrice(p.charity_total_dzd) + '</small>' : ''}</div>`);
      if ((p.is_missing || (p.is_charity && (p.charity_status || 'approved') === 'approved')) && p.audience !== 'friends') {
        const ct = fbCauseText(p);
        (q('.soc-gift-strip') || bar).insertAdjacentHTML('beforebegin', `<div class="fb-quick">${fbQuick(ct)}</div>`);
        q('[data-ms]').onclick = () => SOC.shareMessenger(p.is_missing ? 'نداء عاجل' : 'مبادرة خيرية', ct);
      }
      // شريط التفاعل
      const stats = document.createElement('div'); stats.className = 'fb-stats';
      stats.innerHTML = '<button type="button" data-pop="1" data-st="r"></button><button type="button" data-st="c"></button>';
      const nb = document.createElement('div'); nb.className = 'fb-bar';
      nb.innerHTML = `<button type="button" class="fb-act" data-like>${fbI('like')}<span>إعجاب</span></button>`;
      const like = nb.firstChild, cm = q('[data-cmtg]'), gf = q('[data-giftg]'), sh = q('[data-share]');
      cm.className = 'fb-act'; cm.innerHTML = fbI('cmt') + '<span>تعليق</span>';
      gf.className = 'fb-act g'; gf.innerHTML = fbI('gift') + '<span>هدية</span>';
      const sb = document.createElement('button'); sb.type = 'button'; sb.className = 'fb-act'; sb.dataset.fbshare = '1'; sb.innerHTML = fbI('share') + '<span>مشاركة</span>';
      sb.onclick = () => fbShare(p, sh);
      sh.remove();
      card.insertBefore(stats, bar); card.insertBefore(nb, bar);
      nb.append(cm, gf, sb, bar); bar.classList.add('fb-pick');
      const rS = stats.querySelector('[data-st=r]'), cS = stats.querySelector('[data-st=c]');
      const paint = () => {
        const r = p.reactions || {}, ks = REACT_KINDS.filter(k => r[k.k] > 0).sort((a, b) => r[b.k] - r[a.k]);
        const tot = ks.reduce((a, k) => a + r[k.k], 0), mine = REACT_KINDS.find(k => k.k === p.my_reaction);
        rS.innerHTML = tot ? `<span>${ks.slice(0, 3).map(k => k.e).join('')}</span>${tot}` : '🙂 أضف تفاعلاً';
        cS.textContent = (p.comments || 0) + ' تعليق';
        like.classList.toggle('on', !!mine); like.setAttribute('aria-pressed', !!mine);
        like.innerHTML = (mine && mine.k !== 'like' ? `<b style="font-size:18px;line-height:21px">${mine.e}</b>` : fbI('like')) + `<span>${mine ? mine.t : 'إعجاب'}</span>`;
      };
      paint();
      card.querySelectorAll('[data-react]').forEach(b => { const o = b.onclick; b.onclick = async () => { fbClosePops(); await o(); paint(); }; });
      const openPick = () => { const o = bar.classList.contains('open'); fbClosePops(); bar.classList.toggle('open', !o); };
      rS.onclick = openPick;
      cS.onclick = () => cm.click();
      let hold = null, held = false;
      like.addEventListener('pointerdown', () => { held = false; hold = setTimeout(() => { held = true; fbClosePops(); bar.classList.add('open'); }, 450); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => like.addEventListener(ev, () => clearTimeout(hold)));
      like.addEventListener('contextmenu', e => { e.preventDefault(); fbClosePops(); bar.classList.add('open'); });
      like.onclick = async () => {
        if (held) { held = false; return; }
        const b = bar.querySelector(`[data-react="${p.my_reaction || 'like'}"]`);
        like.disabled = true; await b.onclick(); like.disabled = false;
      };
      const cl = q('[data-cmtlist]');
      new MutationObserver(() => { cS.textContent = (p.comments || 0) + ' تعليق'; }).observe(cl, { childList: true });
    });
  }

  // 🗜️ ضغط الصورة عبر canvas إلى أقل من 55KB
  async function fbCompress(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('تعذّر قراءة إحدى الصور')); i.src = url; });
      const c = document.createElement('canvas'), x = c.getContext('2d');
      let side = Math.min(900, Math.max(img.naturalWidth, img.naturalHeight));
      for (let round = 0; round < 8; round++) {
        const k = side / Math.max(img.naturalWidth, img.naturalHeight);
        c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
        for (const q of [.82, .7, .58, .46]) {
          const d = c.toDataURL('image/jpeg', q);
          if (Math.ceil((d.length - d.indexOf(',') - 1) * 3 / 4) < 55 * 1000) return d;
        }
        side = Math.round(side * .78);
      }
      throw new Error('تعذّر ضغط إحدى الصور');
    } finally { URL.revokeObjectURL(url); }
  }
  const fbDigits = s => String(s || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.');

  SOC.openSaleComposer = async function (onDone) {
    fbCSS();
    if (!SOC.phone()) await SOC.askPhone({ title: '🏷️ منشور بيع', note: 'سجّل الدخول لنشر سلعتك.' });
    const phone = SOC.phone(); if (!phone) return;
    const s = sheet('منشور بيع وتجارة', `<form novalidate>
      <label class="fb-lbl" style="margin-top:0">صور السلعة <small>(من 1 إلى 4 صور)</small></label>
      <div class="fb-up"></div><input type="file" accept="image/*" multiple hidden data-f="files">
      <label class="fb-lbl" for="fbBody">وصف السلعة</label>
      <textarea class="soc-field" id="fbBody" rows="3" maxlength="2000" placeholder="مثال: دراجة هوائية بحالة ممتازة، مقاس 26"></textarea>
      <label class="fb-lbl" for="fbPrice">السعر بالدينار (دج) <small>(اختياري)</small></label>
      <input class="soc-field" id="fbPrice" inputmode="numeric" maxlength="15" placeholder="مثال: 15000">
      <div class="fb-hint">إذا تركته فارغاً سيظهر «السعر عند التواصل».</div>
      <label class="fb-lbl">موقع الالتقاء أو المحل <small>(مطلوب)</small></label>
      <button type="button" class="fb-btn blue" style="width:100%;margin-top:6px" data-f="gps">📍 تحديد موقعي الحالي بالـ GPS</button>
      <div class="fb-hint" data-f="st" style="margin:6px 0" role="status">أو اكتب اسم المكان وحدّد النقطة على الخريطة أو أدخل الإحداثيات.</div>
      <input class="soc-field" id="fbLoc" list="fbHoods" maxlength="120" placeholder="اسم المكان أو الحي" aria-label="اسم المكان أو الحي"><datalist id="fbHoods"></datalist>
      <div class="soc-map-pick" data-f="map"></div>
      <div class="fb-two"><input class="soc-field" id="fbLat" dir="ltr" inputmode="decimal" placeholder="lat" aria-label="خط العرض lat"><input class="soc-field" id="fbLng" dir="ltr" inputmode="decimal" placeholder="lng" aria-label="خط الطول lng"></div>
      <label class="fb-lbl" for="fbTel">رقم الاتصال المباشر <small>(اختياري)</small></label>
      <input class="soc-field" id="fbTel" type="tel" dir="ltr" maxlength="16" value="${esc(phone)}">
      <div class="fb-hint">سيتمكن الزوار من الاتصال بهذا الرقم ورؤية الموقع المحدد. امسح الرقم إن أردت الاكتفاء بالمراسلة.</div>
      <div class="fb-err" role="alert"></div>
      <button class="soc-prime" type="submit">نشر للبيع</button></form>`);
    s.ov.classList.add('fb-form');
    const q = x => s.body.querySelector(x), f = k => q(`[data-f=${k}]`);
    const imgs = [], up = q('.fb-up'), err = q('.fb-err'), go = q('[type=submit]'), st = f('st'), latI = q('#fbLat'), lngI = q('#fbLng'), locI = q('#fbLoc');
    let working = false, map = null, mk = null, hoods = [];
    const paint = () => {
      up.innerHTML = imgs.map((d, i) => `<div><img src="${d}" alt=""><button type="button" data-rm="${i}" aria-label="حذف الصورة">${fbI('x')}</button></div>`).join('') + (imgs.length < 4 ? `<label>${fbI('plus')}${working ? 'جارٍ الضغط' : imgs.length + '/4'}</label>` : '');
      up.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { imgs.splice(+b.dataset.rm, 1); paint(); });
      const add = up.querySelector('label'); if (add) add.onclick = () => { if (!working) f('files').click(); };
    };
    paint();
    f('files').onchange = async () => {
      const files = [...f('files').files]; f('files').value = ''; err.textContent = '';
      if (files.length + imgs.length > 4) err.textContent = 'الحد الأقصى 4 صور، أُضيفت الصور الأولى فقط.';
      working = true; go.disabled = true; paint();
      for (const file of files.slice(0, 4 - imgs.length)) { try { imgs.push(await fbCompress(file)); } catch (e) { err.textContent = e.message; } paint(); }
      working = false; go.disabled = false; paint();
    };
    const coords = () => {
      const a = fbDigits(latI.value).trim(), b = fbDigits(lngI.value).trim(), la = Number(a), ln = Number(b);
      return a && b && Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180 && (la || ln) ? [la, ln] : null;
    };
    const pin = (center) => {
      const c = coords(); if (!c || !map) return;
      if (mk) mk.setLatLng(c); else { mk = window.L.marker(c, { draggable: true }).addTo(map); mk.on('dragend', () => { const g = mk.getLatLng(); set(g.lat, g.lng, false); }); }
      if (center) map.setView(c, 16);
    };
    const set = (la, ln, center) => { latI.value = (+la).toFixed(6); lngI.value = (+ln).toFixed(6); st.textContent = '✅ تم تحديد الموقع'; st.style.color = '#6ee7b7'; pin(center); };
    ensureLeaflet().then(L => {
      if (!document.body.contains(s.ov)) return;
      map = L.map(f('map')).setView([SOC_CENTER.lat, SOC_CENTER.lng], 14);
      L.tileLayer(SOC_TILES, { attribution: '&copy; Esri', maxZoom: 19 }).addTo(map);
      map.on('click', e => set(e.latlng.lat, e.latlng.lng, false));
      pin(true); setTimeout(() => { try { map.invalidateSize(); } catch (e) { } }, 150);
    }).catch(() => { f('map').style.display = 'none'; });
    api('config').then(d => { hoods = (d.neighborhoods || []).filter(h => h.lat != null && h.lng != null); q('#fbHoods').innerHTML = hoods.map(h => `<option value="${esc(h.name)}">`).join(''); }).catch(() => { });
    locI.addEventListener('change', () => { const h = hoods.find(x => x.name === locI.value.trim()); if (h && !coords()) set(h.lat, h.lng, true); });
    latI.addEventListener('input', () => { const m = /^\s*(-?\d+\.\d+)\s*[,،]\s*(-?\d+\.\d+)\s*$/.exec(fbDigits(latI.value)); if (m) set(m[1], m[2], true); });
    [latI, lngI].forEach(i => i.addEventListener('change', () => pin(true)));
    f('gps').onclick = () => {
      if (!navigator.geolocation) { st.textContent = 'جهازك لا يدعم تحديد الموقع، حدّده على الخريطة.'; return; }
      const b = f('gps'); b.disabled = true; st.style.color = ''; st.textContent = 'جارٍ تحديد موقعك…';
      navigator.geolocation.getCurrentPosition(pos => { b.disabled = false; set(pos.coords.latitude, pos.coords.longitude, true); },
        () => { b.disabled = false; st.style.color = '#fca5a5'; st.textContent = 'تعذّر تحديد موقعك. اسمح بالوصول للموقع أو حدّد النقطة على الخريطة.'; }, { enableHighAccuracy: true, timeout: 12000 });
    };
    q('form').onsubmit = async e => {
      e.preventDefault(); if (working) return;
      const body = q('#fbBody').value.trim(), price = fbDigits(q('#fbPrice').value).replace(/[\s,،]/g, ''), c = coords();
      const bad = !imgs.length ? 'أضف صورة واحدة على الأقل للسلعة.' : !body ? 'اكتب وصف السلعة.' : (price && !(/^\d{1,12}(\.\d{1,2})?$/.test(price) && +price > 0)) ? 'أدخل السعر بالأرقام أو اتركه فارغاً.' : !c ? 'حدّد موقع الالتقاء بالـ GPS أو على الخريطة أو بإدخال الإحداثيات.' : '';
      err.textContent = bad; if (bad) return;
      go.disabled = true; go.textContent = 'جارٍ النشر…';
      try {
        await api('posts/create', { json: { phone, body, is_sale: 1, price, images: imgs, location_name: locI.value.trim(), lat: c[0], lng: c[1], contact_phone: fbDigits(q('#fbTel').value).trim(), audience: 'public', comment_policy: 'all' } });
        s.close(); toast('✅ تم نشر إعلانك'); if (onDone) onDone();
      } catch (er) { err.textContent = er.message || 'تعذّر النشر'; go.disabled = false; go.textContent = 'نشر للبيع'; }
    };
  };

  SOC.openBloodComposer = function (onDone) {
    fbCSS();
    const T = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];
    const s = sheet('🩸 نداء تبرع بالدم', `<form novalidate><label class="fb-lbl" style="margin-top:0">فصيلة الدم المطلوبة</label>
      <div class="fb-types">${T.map(t => `<button type="button" class="fb-btn" data-t="${t}">${t}</button>`).join('')}</div>
      <label class="fb-lbl" for="fbBTel">رقم الهاتف للتواصل</label><input class="soc-field" id="fbBTel" type="tel" dir="ltr" maxlength="14" placeholder="05XXXXXXXX" value="${esc(SOC.phone() || '')}">
      <label class="fb-lbl" for="fbBPl">المكان</label><input class="soc-field" id="fbBPl" maxlength="120" placeholder="مثال: مستشفى ثنية الحد">
      <div class="fb-hint">سيظهر الرقم والمكان لجميع زوار المنصة.</div><div class="fb-err" role="alert"></div>
      <button type="submit" class="fb-btn red" style="width:100%">نشر النداء الآن</button></form>`);
    s.ov.classList.add('fb-form');
    let type = ''; const q = x => s.body.querySelector(x), err = q('.fb-err'), go = q('[type=submit]');
    s.body.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { type = b.dataset.t; s.body.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x === b)); });
    q('form').onsubmit = async e => {
      e.preventDefault();
      const phone = fbDigits(q('#fbBTel').value).trim();
      err.textContent = !type ? 'اختر فصيلة الدم.' : !phone ? 'اكتب رقم الهاتف.' : ''; if (err.textContent) return;
      go.disabled = true;
      try { await api('blood/create', { json: { blood_type: type, phone, place: q('#fbBPl').value.trim() } }); s.close(); toast('✅ تم نشر نداء التبرع'); if (onDone) onDone(); }
      catch (er) { err.textContent = er.message; go.disabled = false; }
    };
  };
  const FB_WA = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>';
  const FB_MS = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C6.4 2 2 6.1 2 11.7c0 2.9 1.2 5.5 3.2 7.2.2.2.3.4.3.6l.1 1.8c0 .6.6.9 1.1.7l2-.9h.5c.9.3 1.8.4 2.8.4 5.6 0 10-4.1 10-9.8S17.6 2 12 2zm6 7.5-2.9 4.6c-.5.8-1.5 1-2.2.4l-2.3-1.7a.6.6 0 0 0-.7 0L6.7 15.2c-.4.3-1-.2-.7-.6L9 9.9c.5-.7 1.4-.9 2.1-.4l2.4 1.8c.2.1.5.1.7 0l3.1-2.4c.5-.3 1 .2.7.6z"/></svg>';
  const fbQuick = text => `<a class="fb-btn wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}" aria-label="مشاركة عبر واتساب">${FB_WA}واتساب</a><button type="button" class="fb-btn ms" data-ms aria-label="مشاركة عبر ماسنجر">${FB_MS}ماسنجر</button>`;
  const FB_CKIND = { home_fire: 'حريق منزل', severe_illness: 'مرض شديد', homeless: 'بدون منزل أو مأوى' };
  function fbCauseText(p) {
    const link = location.origin + '/social.html?post=' + p.id;
    if (p.is_missing) return ['🚨 نداء عاجل: شخص مفقود في ثنية الحد', '', p.missing_name && ('• الاسم: ' + p.missing_name + (p.missing_age ? ' (' + p.missing_age + ')' : '')), p.missing_desc && ('• الوصف: ' + p.missing_desc), p.missing_place && ('• مكان الاختفاء: ' + p.missing_place), p.missing_since && ('• الوقت: ' + p.missing_since), p.missing_phone && ('• للتواصل مع الأهل: ' + p.missing_phone), '', 'شارك النداء، فقد تكون سبباً في عودته سالماً. 🤲', link].filter(x => x != null && x !== false).join('\n');
    return ['🤝 مبادرة خيرية في ثنية الحد' + (FB_CKIND[p.charity_kind] ? ': ' + FB_CKIND[p.charity_kind] : ''), '', String(p.body || '').slice(0, 500), p.charity_total_dzd ? '• المبلغ المطلوب: ' + fbPrice(p.charity_total_dzd) : null, '', 'ساهم بما تستطيع أو شارك المبادرة، فالدال على الخير كفاعله. 🤲', link].filter(x => x != null).join('\n');
  }
  function fbBloodHTML(c, i) {
    return `<article class="fb-box fb-blood" data-bl="${i}" data-kind="blood"><div class="fb-cause r">${fbI('drop')}نداء عاجل للتبرع بالدم<small>${relTime(c.created_at)}</small></div>
      <div class="fb-row"><div class="fb-bt"><span>${esc(c.blood_type)}</span></div><div class="fb-bm"><b>مطلوب متبرعون بفصيلة <bdi dir="ltr">${esc(c.blood_type)}</bdi></b><span>${fbI('pin')}${esc(c.place || 'ثنية الحد')}</span><span>${fbI('phone')}<bdi dir="ltr">${esc(c.phone)}</bdi></span></div></div>
      <a class="fb-btn red" href="tel:${esc(c.phone)}">${fbI('phone')}اتصال بالمحتاج</a><div class="fb-quick">${fbQuick(SOC.bloodShareText(c))}</div></article>`;
  }
  const fbEmpty = (ic, t, sub, btn) => `<div class="fb-empty"><i>${fbI(ic)}</i><b>${t}</b><p>${sub}</p>${btn ? `<button type="button" class="fb-btn gold">${fbI('plus')}${btn}</button>` : ''}</div>`;
  const fbSkel = () => '<div class="fb-skel"><i></i><i></i><i></i></div><div class="fb-skel"><i></i><i></i><i></i></div>';

  function fbEnhanceWall(el, ctx) {
    fbCSS();
    el.classList.add('fb-wall');
    const q = s => el.querySelector(s), comp = q('#socComposer'), list = q('#socWallList');
    const st = { tab: 'all', seq: 0, only: 0, cache: {}, query: () => '', keep: p => p };
    if (el.dataset.charity) return st;
    const head = q('.soc-st-head'); if (head) head.style.display = 'none';
    const full = !el.dataset.user, page = full && el.id === 'socWallMount';
    const TABS = [['all', 'feed', 'المنشورات العامة'], ['sale', 'bag', 'منشورات التجار والبيع']];
    if (full) TABS.push(['care', 'heart', 'نداءات الدم والمبادرات']);
    if (page) { const sp = new URLSearchParams(location.search); st.only = parseInt(sp.get('post'), 10) || 0; if (TABS.some(t => t[0] === sp.get('tab'))) st.tab = sp.get('tab'); }
    st.query = () => st.only ? 'id=' + st.only + '&' : st.tab === 'sale' ? 'sale=1&' : st.tab === 'care' ? 'kind=care&' : full ? 'kind=public&' : '';
    st.keep = ps => st.only ? ps : st.tab === 'sale' ? ps.filter(p => p.is_sale) : st.tab === 'care' ? ps.filter(p => p.is_charity || p.is_missing) : full ? ps.filter(p => !p.is_sale && !p.is_charity) : ps;
    comp.insertAdjacentHTML('beforebegin', `<div class="fb-tabs" role="tablist" style="--n:${TABS.length}"><i class="fb-ind"></i>${TABS.map(t => `<button type="button" role="tab" data-fbtab="${t[0]}">${fbI(t[1])}<span>${t[2]}</span></button>`).join('')}</div>`);
    const tabs = q('.fb-tabs');
    const slot = page && $('socStories');
    if (slot) comp.parentNode.insertBefore(slot, comp);
    const sec = document.createElement('div'); sec.className = 'fb-secw'; list.parentNode.insertBefore(sec, list);
    let box = null, opened = false, filter = 'all', term = '';
    const sync = () => {
      comp.style.display = opened || !full ? '' : 'none';
      if (box) box.style.display = opened || st.tab !== 'all' || st.only ? 'none' : '';
      if (slot) slot.hidden = st.tab !== 'all' || !!st.only;
    };
    const applyFilter = () => {
      const cards = [...list.querySelectorAll('[data-kind],.fb-card')];
      let n = 0;
      cards.forEach(c => {
        const vis = st.tab === 'care' ? (filter === 'all' || c.dataset.kind === filter) : st.tab === 'sale' ? (!term || (c.dataset.q || '').includes(term)) : true;
        c.style.display = vis ? '' : 'none'; if (vis) n++;
      });
      let none = list.querySelector('.fb-none');
      if (cards.length && !n) { if (!none) list.insertAdjacentHTML('beforeend', `<div class="fb-empty fb-none"><b>${st.tab === 'sale' ? 'لا توجد نتائج مطابقة' : 'لا يوجد شيء في هذا التصنيف حالياً'}</b></div>`); }
      else if (none) none.remove();
    };
    st.after = applyFilter;
    const paintTabs = () => {
      const idx = TABS.findIndex(t => t[0] === st.tab);
      tabs.style.setProperty('--i', idx); tabs.dataset.on = st.tab; el.dataset.tab = st.tab;
      el.querySelectorAll('[data-fbtab]').forEach(b => { const on = b.dataset.fbtab === st.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
      sync();
      if (st.only) sec.innerHTML = '<div class="fb-sec"><b>المنشور المُشارَك</b><button type="button" class="fb-btn" data-all>عرض كل المنشورات</button></div>';
      else if (st.tab === 'sale' && full) sec.innerHTML = `<div class="fb-tools"><label class="fb-search">${fbI('search')}<input type="search" placeholder="ابحث عن سلعة أو مكان" aria-label="ابحث في منشورات البيع" value="${esc(term)}"></label><button type="button" class="fb-btn gold" data-sell>${fbI('plus')}أضف إعلاناً</button></div>`;
      else if (st.tab === 'care') sec.innerHTML = `<div class="fb-box fb-care"><div class="fb-tools"><button type="button" class="fb-btn red" data-k="blood">${fbI('drop')}نداء دم</button><button type="button" class="fb-btn gold" data-k="charity">${fbI('heart')}مبادرة خيرية</button><button type="button" class="fb-btn" data-k="missing">${fbI('alert')}بلاغ اختفاء</button></div>
        <div class="fb-chips">${[['all', 'الكل'], ['blood', 'تبرع بالدم'], ['charity', 'مبادرات خيرية'], ['missing', 'مفقودون']].map(c => `<button type="button" data-f="${c[0]}" class="${filter === c[0] ? 'on' : ''}">${c[1]}</button>`).join('')}</div></div>`;
      else sec.innerHTML = '';
      const a = sec.querySelector('[data-all]'); if (a) a.onclick = () => setTab('all');
      const sl = sec.querySelector('[data-sell]'); if (sl) sl.onclick = sell;
      const si = sec.querySelector('input'); if (si) si.oninput = () => { term = si.value.trim().toLowerCase(); applyFilter(); };
      sec.querySelectorAll('[data-k]').forEach(b => b.onclick = () => start(b.dataset.k));
      sec.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filter = b.dataset.f; sec.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('on', x === b)); applyFilter(); });
    };
    const setTab = t => {
      st.tab = t; opened = false; filter = 'all'; term = '';
      if (st.only) { st.only = 0; try { history.replaceState({}, '', location.pathname); } catch (e) { } }
      paintTabs(); ctx.refresh(true);
      if (page && window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const sell = () => SOC.openSaleComposer(() => { if (st.tab === 'sale') ctx.refresh(); else setTab('sale'); });
    el.querySelectorAll('[data-fbtab]').forEach(b => b.onclick = () => { if (b.dataset.fbtab !== st.tab || st.only) setTab(b.dataset.fbtab); });
    st.empty = () => {
      if (st.only) { list.innerHTML = fbEmpty('feed', 'هذا المنشور لم يعد متاحاً', 'ربما حذفه صاحبه.'); return true; }
      if (st.tab === 'sale') { list.innerHTML = fbEmpty('bag', 'لا توجد منشورات بيع حالياً', full ? 'اعرض سلعتك على أهل مدينتك في دقيقة.' : '', full ? 'انشر أول إعلان' : ''); const b = list.querySelector('button'); if (b) b.onclick = sell; return true; }
      if (st.tab === 'care') { list.innerHTML = fbEmpty('heart', 'لا توجد نداءات أو مبادرات حالياً', 'ستظهر هنا نداءات التبرع بالدم والمبادرات الخيرية.'); return true; }
      if (full) { list.innerHTML = fbEmpty('feed', 'لا منشورات بعد', 'كن أول من يشارك مجتمع ثنية الحد.', 'اكتب منشوراً'); list.querySelector('button').onclick = () => start('text'); return true; }
      return false;
    };
    paintTabs(); st.setTab = setTab;
    if (!full) return st;
    el._fbTab = setTab;

    // صندوق الإنشاء: يفتح النموذج الأصلي بكل خياراته
    comp.classList.add('fb-comp'); comp.style.borderStyle = '';
    comp.insertAdjacentHTML('afterbegin', `<div class="fb-comp-h"><span>إنشاء منشور</span><button type="button" class="fb-ib" aria-label="إغلاق">${fbI('x')}</button></div>`);
    box = document.createElement('div'); box.className = 'fb-box fb-new';
    const K = [['photo', 'photo', 'صورة', '#4ade80'], ['video', 'video', 'فيديو', '#f472b6'], ['more', 'grid', 'المزيد', '#f5c542']];
    box.innerHTML = `<div class="fb-row"><div class="fb-av"></div><button type="button" class="fb-ask">بماذا تفكر؟</button></div><div class="fb-kinds">${K.map(k => `<button type="button" data-k="${k[0]}"><span style="color:${k[3]}">${fbI(k[1])}</span>${k[2]}</button>`).join('')}</div>`;
    comp.parentNode.insertBefore(box, comp);
    sync();
    const me = () => { let fid = (PROFILE && PROFILE.avatar_fid) || ''; if (!fid && SOC.phone()) { try { fid = localStorage.getItem(LS_AV) || ''; } catch (e) { } } box.querySelector('.fb-av').innerHTML = fbAvatar(fid, (PROFILE && PROFILE.name) || SOC.name()); };
    me(); if (SOC.phone() && !PROFILE) setTimeout(me, 1500);
    const show = (on, title) => { opened = on; comp.querySelector('.fb-comp-h span').textContent = title || 'إنشاء منشور'; sync(); };
    el._fbOpen = () => { if (page && SOC.socialView) SOC.socialView('posts'); show(true); };
    st.posted = kind => { st.cache = {}; show(false); me(); st.only = 0; filter = 'all'; st.tab = kind === 'charity' ? 'care' : kind === 'missing' && st.tab === 'care' ? 'care' : 'all'; paintTabs(); };
    st.painted = me;
    comp.querySelector('.fb-comp-h button').onclick = () => show(false);
    function start(k) {
      if (k === 'sale') return sell();
      if (k === 'blood') return SOC.openBloodComposer(() => setTab('care'));
      if (k === 'more') {
        const M = [['sale', 'bag', 'منشور بيع وتجارة', '#f5c542'], ['charity', 'heart', 'مبادرة خيرية', '#34d399'], ['blood', 'drop', 'نداء دم', '#fb4d6d'], ['missing', 'alert', 'بلاغ اختفاء', '#fb923c']];
        const s = sheet('ماذا تريد أن تنشر؟', `<div class="fb-opts">${M.map(m => `<button type="button" data-m="${m[0]}"><i style="color:${m[3]}">${fbI(m[1])}</i>${m[2]}</button>`).join('')}</div>`);
        s.ov.classList.add('fb-form');
        s.body.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { s.close(); start(b.dataset.m); });
        return;
      }
      ctx.missing(false); ctx.charity(k === 'charity');
      if (k === 'missing') ctx.missing(true);
      show(true, k === 'charity' ? 'مبادرة خيرية جديدة' : k === 'missing' ? 'بلاغ اختفاء' : '');
      if (k === 'photo') q('#socCompImg').click();
      else if (k === 'video') q('#socCompVideo').focus();
      else if (k !== 'missing') q('#socCompBody').focus();
    }
    box.querySelector('.fb-ask').onclick = () => start('text');
    box.querySelectorAll('[data-k]').forEach(b => b.onclick = () => start(b.dataset.k));
    // إضافة نداءات الدم المفتوحة إلى تبويب المبادرات
    st.blood = (posts, calls) => {
      if (!calls.length) return;
      if (!posts.length) list.innerHTML = '';
      const cards = [...list.querySelectorAll('.soc-post[data-pid]')];
      calls.forEach((c, i) => {
        const t = document.createElement('div'); t.innerHTML = fbBloodHTML(c, i); const n = t.firstElementChild;
        n.querySelector('[data-ms]').onclick = () => SOC.shareMessenger('🩸 نداء تبرع بالدم', SOC.bloodShareText(c));
        list.insertBefore(n, cards[0] || null);   // نداءات الدم العاجلة أولاً
      });
    };
    return st;
  }

  // 🧱 تركيب الجدار داخل عنصر (index.html: #socWallMount — ونحوه)، مع إمكانية منشورات مستخدم بعينه (data-user)
  SOC.mountWall = function (el) {
    if (!el) return;
    const who = el.dataset.user || null;
    el.innerHTML = `<div class="soc-st-head">🧱 جدار المنشورات <span>انشر · تفاعل · شارك مع مجتمع ثنية الحد</span></div>
      <div class="soc-post" id="socComposer" data-mode="normal" style="border-style:dashed">
        <!-- 🤝🚨 زرّا نوع المنشور (في بداية النموذج): حالة إنسانية | بلاغ اختفاء -->
        <div class="soc-comp-kinds">
          <button type="button" class="soc-kind-btn on" id="socCompKindNormal">📝 منشور عادي</button>
          <button type="button" class="soc-kind-btn" id="socCompKindCharity">🤝 حالة إنسانية<span style="display:block;font-size:10px;font-weight:700;opacity:.85">تبرع موثّق</span></button>
          <button type="button" class="soc-kind-btn danger" id="socCompKindMissing">🚨 إبلاغ عن اختفاء / مفقود<span style="display:block;font-size:10px;font-weight:700;opacity:.9">شخص مفقود</span></button>
        </div>
        <textarea class="soc-field" id="socCompBody" maxlength="2000" rows="3" placeholder="بمَ تفكّر؟ النص اختياري إذا أرفقت صورة…" style="resize:vertical"></textarea>
        <div class="soc-prev hide" id="socCompPrev"></div>
        <div class="soc-vidprev hide" id="socCompVidPrev"></div>
        <input class="soc-field soc-normal-media" id="socCompVideo" type="url" inputmode="url" autocomplete="off" placeholder="🎬 رابط فيديو (فيسبوك · ريلز · يوتيوب · MP4) — أو شارك فيديو من تطبيق آخر مباشرةً" style="margin-top:8px">
        <div class="soc-comp-tools">
          <label class="soc-mini soc-photo-tool">📷 صورة<input id="socCompImg" type="file" accept="image/*" multiple style="display:none"></label>
          <button type="button" class="soc-mini soc-normal-media" id="socCompVidBtn">🎬 فيديو</button>
          <select class="soc-field" id="socCompAud" aria-label="الخصوصية">
            <option value="public">🌍 عام — يظهر للجميع</option>
            <option value="friends">👥 للأصدقاء فقط</option>
          </select>
          <select class="soc-field" id="socCompPolicy" aria-label="التعليقات">
            <option value="all">🌍 التعليق مفتوح للجميع</option>
            <option value="friends">👥 التعليق للأصدقاء فقط</option>
            <option value="none">🔒 ممنوع التعليق على الجميع</option>
          </select>
        </div>
        <span id="socCompImgName" style="font-size:11.5px;color:#9aa8a0"></span>
        <div id="socCompCharityRow" class="soc-charity-only" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:8px">
          <label class="soc-mini" title="نشر المنشور كمبادرة خيرية أو حالة تبرع">🤝 <input id="socCompCharity" type="checkbox" style="transform:scale(1.15);margin-inline-start:4px"> نشر كمبادرة خيرية</label>
          <input class="soc-field hide" id="socCompCharTotal" type="number" min="1" inputmode="numeric" placeholder="💰 المبلغ الإجمالي المطلوب بالدج" style="width:auto;flex:1;min-width:190px;padding:9px 10px">
          <select class="soc-field hide" id="socCompCharShow" style="width:auto;flex:1;min-width:170px;padding:9px 10px">
            <option value="1">👁️ إظهار مجموع التبرعات للجميع</option>
            <option value="0">🔒 إخفاء مبلغ التبرعات عن الزوار</option>
          </select>
          <label class="soc-mini hide" id="socCompDocsWrap" title="أرفق صور الوثائق والأدلة الرسمية (شهادة احتراق، وصفات طبية، تقارير…) — بدونهما يبقى المنشور قيد المراجعة">📄 وثائق وأدلة<input id="socCompDocs" type="file" accept="image/*" multiple style="display:none"></label>
          <span id="socCompDocsName" style="font-size:11.5px;color:#9aa8a0"></span>
        </div>
        <!-- 🤝 نوع الحالة الإنسانية (يظهر عند اختيار «حالة إنسانية») -->
        <div class="soc-comp-kinds hide soc-charity-only" id="socCompCharKinds" style="margin-top:8px">
          <button type="button" class="soc-kind-btn" data-ckind="home_fire">🔥 حريق منزل</button>
          <button type="button" class="soc-kind-btn" data-ckind="severe_illness">🏥 مرض شديد</button>
          <button type="button" class="soc-kind-btn" data-ckind="homeless">🏚️ بدون منزل / مأوى</button>
        </div>
        <!-- 🚨 حقول بلاغ الشخص المفقود (تظهر فقط عند اختيار «بلاغ اختفاء») — وبلا أي تبرع أو مال -->
        <div class="soc-miss-fields hide soc-miss-only" id="socCompMissFields">
          <div class="soc-hint">🚨 بلاغ اختفاء / شخص مفقود — املأ البيانات التالية بدقة:</div>
          <label class="soc-miss-photo">📷 صورة المفقود<input id="socCompMissImg" type="file" accept="image/*" style="display:none"></label>
          <span id="socCompMissImgName" style="font-size:11.5px;color:#9aa8a0;text-align:center"></span>
          <input class="soc-field" id="socCompMissName" maxlength="120" placeholder="👤 اسم الشخص المفقود">
          <input class="soc-field" id="socCompMissAge" maxlength="40" placeholder="🎂 العمر (مثال: 9 سنوات)">
          <textarea class="soc-field" id="socCompMissDesc" maxlength="1000" rows="2" placeholder="👕 وصف المفقود والملابس التي كان يرتديها" style="resize:vertical"></textarea>
          <input class="soc-field" id="socCompMissSince" maxlength="120" placeholder="🕒 تاريخ وساعة الاختفاء (مثال: اليوم 4:00 مساءً)">
          <input class="soc-field" id="socCompMissPlace" maxlength="200" placeholder="📍 مكان الاختفاء (الحي / الشارع / المعلم القريب)">
          <input class="soc-field" id="socCompMissPhone" inputmode="tel" autocomplete="off" placeholder="📞 رقم هاتف أهل المفقود (يظهر للجميع للاتصال الفوري)">
        </div>
        <button class="soc-prime" type="button" id="socCompGo">📤 نشر</button>
        <div id="socCompMsg" style="font-size:12.5px;color:#f87171;min-height:16px;margin-top:6px"></div>
      </div>
      <div id="socWallList"><div class="soc-empty">⏳ جارٍ تحميل المنشورات…</div></div>`;
    let imgFile = null;
    let imgFiles = [];
    let docFiles = [];   // 📄 صور الوثائق والأدلة الرسمية للمبادرة الخيرية (حتى 12)
    const imgInput = el.querySelector('#socCompImg');
    const prevBox = el.querySelector('#socCompPrev');
    let photoData = '';
    const vidPrev = el.querySelector('#socCompVidPrev');
    const videoEl0 = el.querySelector('#socCompVideo');
    function paintPrev() {
      imgFile = imgFiles[0] || null;
      el.querySelector('#socCompImgName').textContent = imgFiles.length ? ('📎 ' + imgFiles.length + ' صورة') : '';
      if (!prevBox) return;
      prevBox.classList.toggle('hide', !imgFiles.length);
      prevBox.innerHTML = imgFiles.map((f, i) => `<figure><img src="${URL.createObjectURL(f)}" alt="معاينة الصورة"><button type="button" data-delimg="${i}" aria-label="إلغاء الصورة">✕</button></figure>`).join('');
      prevBox.querySelectorAll('[data-delimg]').forEach(b => b.onclick = () => { imgFiles.splice(Number(b.dataset.delimg), 1); if (!imgFiles.length) photoData = ''; paintPrev(); });
    }
    function paintVidPrev() {
      if (!vidPrev || !videoEl0) return;
      const url = (videoEl0.value || '').trim();
      const html = url ? videoEmbedHTML(url) : '';
      vidPrev.classList.toggle('hide', !html);
      vidPrev.innerHTML = html ? (html + '<button type="button" id="socCompVidClear" aria-label="إلغاء الفيديو">✕</button>') : '';
      const clr = vidPrev.querySelector('#socCompVidClear');
      if (clr) clr.onclick = () => { videoEl0.value = ''; paintVidPrev(); };
    }
    imgInput.onchange = async function () {
      const picked = Array.from(this.files || []);
      this.value = '';
      for (const f of picked) {
        if (imgFiles.length >= 4) break;
        try {
          const blob = await vrCompressImg(f, 1100, 0.78);
          imgFiles.push(new File([blob], 'post.jpg', { type: 'image/jpeg' }));
        } catch (e) { imgFiles.push(f); }
      }
      try { photoData = imgFiles[0] ? await vrToDataURL(imgFiles[0]) : ''; } catch (e) { photoData = ''; }
      paintPrev();
    };
    if (videoEl0) videoEl0.addEventListener('input', paintVidPrev);
    const vidBtn = el.querySelector('#socCompVidBtn');
    if (vidBtn) vidBtn.onclick = () => { if (videoEl0) { videoEl0.focus(); videoEl0.scrollIntoView({ block: 'center' }); } };
    const docsInput = el.querySelector('#socCompDocs');
    if (docsInput) docsInput.onchange = function () {
      docFiles = Array.from(this.files || []).slice(0, 12);
      el.querySelector('#socCompDocsName').textContent = docFiles.length ? ('📎 ' + docFiles.length + ' وثيقة') : '';
    };
    // 🚨 صورة المفقود (تغذّي نفس مسار رفع الصورة photo)
    const missImgInput = el.querySelector('#socCompMissImg');
    if (missImgInput) missImgInput.onchange = function () {
      const f = this.files && this.files[0];
      this.value = '';
      (async () => {
        if (!f) { imgFile = null; imgFiles = []; photoData = ''; }
        else {
          try {
            const blob = await vrCompressImg(f, 1100, 0.78);
            imgFiles = [new File([blob], 'missing.jpg', { type: 'image/jpeg' })];
          } catch (e) { imgFiles = [f]; }
          imgFile = imgFiles[0];
          try { photoData = await vrToDataURL(imgFile); } catch (e) { photoData = ''; }
        }
        el.querySelector('#socCompMissImgName').textContent = imgFile ? '📎 صورة المفقود جاهزة' : '';
        paintPrev();
      })();
    };
    // 🤝 إظهار خيارات المبادرة الخيرية (المبلغ + 👁️/🔒 الحصيلة + 📄 الوثائق) عند تفعيلها
    const charityChk = el.querySelector('#socCompCharity'), charityShow = el.querySelector('#socCompCharShow'), charityTotal = el.querySelector('#socCompCharTotal'), docsWrap = el.querySelector('#socCompDocsWrap');
    // 🤝🚨 زرّا نوع المنشور: حالة إنسانية | بلاغ اختفاء (+ نوع الحالة الإنسانية + حقول المفقود)
    const kindNormal = el.querySelector('#socCompKindNormal'), kindCharity = el.querySelector('#socCompKindCharity'), kindMissing = el.querySelector('#socCompKindMissing');
    const charKinds = el.querySelector('#socCompCharKinds'), missFields = el.querySelector('#socCompMissFields'), charityRow = el.querySelector('#socCompCharityRow');
    let charityKindSel = null;
    if (charKinds) charKinds.querySelectorAll('[data-ckind]').forEach(b => b.onclick = () => {
      charityKindSel = b.dataset.ckind;
      charKinds.querySelectorAll('[data-ckind]').forEach(x => x.classList.toggle('on', x === b));
    });
    function setMissingMode(on) {
      const box = el.querySelector('#socComposer'); if (box) box.dataset.mode = on ? 'missing' : ((charityChk && charityChk.checked) ? 'charity' : 'normal');
      if (missFields) missFields.classList.toggle('hide', !on);
      if (kindMissing) kindMissing.classList.toggle('on', on);
      if (charityRow) charityRow.classList.toggle('hide', on);   // 🚫 في بلاغ المفقود يختفي أي شيء يخص التبرع والمال تماماً
      if (on) {
        if (charityChk) charityChk.checked = false;
        if (charityShow) charityShow.classList.add('hide');
        if (charityTotal) { charityTotal.classList.add('hide'); charityTotal.value = ''; }
        if (docsWrap) docsWrap.classList.add('hide');
        if (charKinds) charKinds.classList.add('hide');
        if (kindCharity) kindCharity.classList.remove('on');
        if (kindNormal) kindNormal.classList.remove('on');
        charityKindSel = null;
      } else if (kindNormal && !(charityChk && charityChk.checked)) kindNormal.classList.add('on');
    }
    function setCharityMode(on) {
      const box = el.querySelector('#socComposer'); if (box && !(missFields && !missFields.classList.contains('hide') && !on)) box.dataset.mode = on ? 'charity' : 'normal';
      if (charityChk) charityChk.checked = on;
      if (charityShow) charityShow.classList.toggle('hide', !on);
      if (charityTotal) charityTotal.classList.toggle('hide', !on);
      if (docsWrap) docsWrap.classList.toggle('hide', !on);
      if (charKinds) charKinds.classList.toggle('hide', !on);
      if (kindCharity) kindCharity.classList.toggle('on', on);
      if (kindNormal) kindNormal.classList.toggle('on', !on && !(missFields && !missFields.classList.contains('hide')));
      if (on) setMissingMode(false);
      if (!on) charityKindSel = null;
    }
    if (kindNormal) kindNormal.onclick = () => { setCharityMode(false); setMissingMode(false); if (kindNormal) kindNormal.classList.add('on'); };
    if (charityChk) charityChk.onchange = () => setCharityMode(charityChk.checked);
    if (kindCharity) kindCharity.onclick = () => setCharityMode(!(charityChk && charityChk.checked));
    if (kindMissing) kindMissing.onclick = () => {
      const willOn = !!(missFields && missFields.classList.contains('hide'));
      setMissingMode(willOn);
    };
    const listEl = el.querySelector('#socWallList');
    el._fbOpen = el._fbTab = null;
    const fb = fbEnhanceWall(el, { refresh, charity: setCharityMode, missing: setMissingMode });
    async function refresh(fromCache) {
      const me = SOC.phone(), seq = ++fb.seq, key = fb.query ? fb.query() : '', care = fb.blood && fb.tab === 'care' && !fb.only;
      const draw = (posts, calls) => {
        if (fb.painted) fb.painted();
        if (el.dataset.charity) { posts = posts.filter(p => p.is_charity); if (!posts.length) { listEl.innerHTML = '<div class="soc-empty">لا توجد مبادرات خيرية منشورة حالياً.</div>'; return; } }
        if (!posts.length) { if (!(fb.empty && fb.empty())) listEl.innerHTML = '<div class="soc-empty">لا منشورات بعد — كن أول من ينشر على جدار ثنية الحد! 🧱</div>'; }
        else { listEl.innerHTML = posts.map(postHTML).join(''); wirePosts(listEl, me, posts, refresh); }
        if (care) fb.blood(posts, calls);
        if (fb.after) fb.after();
      };
      const hit = fromCache === true && fb.cache && fb.cache[key];
      if (hit) draw(hit.posts, hit.calls); else listEl.innerHTML = fbSkel();
      let posts = [], calls = [];
      try { [posts, calls] = await Promise.all([loadPosts(me, who, el.dataset.charity, key), care ? api('blood').then(d => d.calls || []).catch(() => []) : []]); }
      catch (e) { if (seq !== fb.seq || hit) return; listEl.innerHTML = `<div class="soc-empty">⚠️ ${esc(e.message)}</div>`; return; }
      if (seq !== fb.seq) return;
      if (fb.keep) posts = fb.keep(posts);
      if (fb.cache) fb.cache[key] = { posts, calls };
      if (hit && (JSON.stringify(hit) === JSON.stringify({ posts, calls }) || listEl.querySelector('[data-cmtbox]:not(.hide)'))) return;
      draw(posts, calls);
    }
    el.querySelector('#socCompGo').onclick = async () => {
      const bodyEl = el.querySelector('#socCompBody'), msg = el.querySelector('#socCompMsg');
      const videoEl = el.querySelector('#socCompVideo');
      const text = (bodyEl.value || '').trim();
      const videoUrl = (videoEl.value || '').trim();
      const missMode = !!(missFields && !missFields.classList.contains('hide'));   // 🚨 وضع بلاغ المفقود
      if (missMode) {
        const mname = (el.querySelector('#socCompMissName').value || '').trim();
        const mphone = (el.querySelector('#socCompMissPhone').value || '').trim();
        if (!mname) { msg.textContent = '❌ أدخل اسم الشخص المفقود'; return; }
        if (!mphone) { msg.textContent = '❌ أدخل رقم هاتف أهل المفقود للتواصل الفوري'; return; }
      } else if (!text && !imgFile && !videoUrl) { msg.textContent = '❌ اكتب نصّاً أو أضف صورة أو رابط فيديو'; return; }
      if (!SOC.phone()) { await SOC.askPhone({ title: '📤 نشر منشور', note: 'أدخل رقمك لإنشاء منشورك على جدار ثنية الحد.' }); }
      const phone = SOC.phone(); if (!phone) return;
      const btn = el.querySelector('#socCompGo'); btn.disabled = true; btn.textContent = '⏳…'; msg.textContent = '';
      try {
        const fd = new FormData();
        fd.append('phone', phone); fd.append('body', text);
        fd.append('comment_policy', el.querySelector('#socCompPolicy').value);
        fd.append('audience', el.querySelector('#socCompAud').value);
        if (missMode) {   // 🚨 بلاغ اختفاء / شخص مفقود (بلا أي تبرع أو مال)
          fd.append('is_missing', '1');
          fd.append('missing_name', (el.querySelector('#socCompMissName').value || '').trim());
          fd.append('missing_age', (el.querySelector('#socCompMissAge').value || '').trim());
          fd.append('missing_desc', (el.querySelector('#socCompMissDesc').value || '').trim());
          fd.append('missing_since', (el.querySelector('#socCompMissSince').value || '').trim());
          fd.append('missing_place', (el.querySelector('#socCompMissPlace').value || '').trim());
          fd.append('missing_phone', (el.querySelector('#socCompMissPhone').value || '').trim());
        } else if (charityChk && charityChk.checked) {   // 🤝 نشر كمبادرة خيرية + 💰 المبلغ الإجمالي + 👁️/🔒 الحصيلة + 📄 الوثائق
          fd.append('is_charity', '1');
          if (charityKindSel) fd.append('charity_kind', charityKindSel);
          fd.append('charity_show_total', charityShow && charityShow.value === '0' ? '0' : '1');
          const totalDzd = Math.floor(Number((charityTotal && charityTotal.value) || 0));
          if (totalDzd > 0) fd.append('charity_total', String(totalDzd));
          for (const df of docFiles) fd.append('docs', df);
        }
        if (videoUrl) fd.append('video_url', videoUrl);   // 🎬 رابط فيديو (فيسبوك · ريلز · يوتيوب · MP4)
        if (imgFile) fd.append('photo', imgFile);
        if (photoData) fd.append('photo_data', photoData);
        if (imgFiles.length > 1) toast('تُنشر الصورة الأولى مع المنشور');
        await api('posts/create', { body: fd });
        bodyEl.value = ''; videoEl.value = ''; imgFile = null; imgFiles = []; photoData = ''; imgInput.value = ''; paintPrev(); paintVidPrev();
        docFiles = []; if (docsInput) docsInput.value = ''; if (el.querySelector('#socCompDocsName')) el.querySelector('#socCompDocsName').textContent = '';
        if (charityChk) { charityChk.checked = false; if (charityShow) charityShow.classList.add('hide'); if (charityTotal) { charityTotal.classList.add('hide'); charityTotal.value = ''; } if (docsWrap) docsWrap.classList.add('hide'); }
        // ♻️ تصفير أزرار نوع المنشور وحقول المفقود
        ['#socCompMissName', '#socCompMissAge', '#socCompMissDesc', '#socCompMissSince', '#socCompMissPlace', '#socCompMissPhone'].forEach(id => { const x = el.querySelector(id); if (x) x.value = ''; });
        if (missImgInput) missImgInput.value = '';
        if (el.querySelector('#socCompMissImgName')) el.querySelector('#socCompMissImgName').textContent = '';
        if (charKinds) { charKinds.classList.add('hide'); charKinds.querySelectorAll('[data-ckind]').forEach(x => x.classList.remove('on')); }
        if (kindNormal) kindNormal.classList.add('on');
        if (kindCharity) kindCharity.classList.remove('on');
        if (kindMissing) kindMissing.classList.remove('on');
        if (missFields) missFields.classList.add('hide');
        if (charityRow) charityRow.classList.remove('hide');
        charityKindSel = null;
        toast('✅ تم نشر منشورك'); if (fb.posted) fb.posted(fd.get('is_charity') ? 'charity' : missMode ? 'missing' : ''); refresh();
      } catch (e) { msg.textContent = '⚠️ ' + (e.message || 'تعذّر النشر'); }
      finally { btn.disabled = false; btn.textContent = '📤 نشر'; }
    };
    refresh();
  };
  SOC.openCharityWall = function () {
    const s = sheet('🤝 المبادرات الخيرية', '<div id="socWallModal" data-charity="1"></div>');
    const mount = s.body.querySelector('#socWallModal');
    SOC.mountWall(mount);
    const h = mount.querySelector('.soc-st-head'); if (h) h.innerHTML = '🤝 المبادرات الخيرية <span>ساهم أو انشر مبادرة جديدة</span>';
    const comp = mount.querySelector('#socComposer'), miss = mount.querySelector('#socCompKindMissing'), kc = mount.querySelector('#socCompKindCharity');
    if (miss) miss.classList.add('hide');
    if (kc) kc.click();
    if (comp) {
      const tg = document.createElement('button'); tg.type = 'button'; tg.className = 'soc-prime'; tg.style.marginBottom = '12px'; tg.textContent = '+ انشر مبادرة خيرية';
      comp.style.display = 'none'; comp.parentNode.insertBefore(tg, comp);
      tg.onclick = () => { comp.style.display = ''; tg.remove(); };
    }
  };
  SOC.openWall = function (who, title) {
    const s = sheet(title || '🧱 جدار المنشورات', '<div id="socWallModal"></div>');
    const mount = s.body.querySelector('#socWallModal');
    if (who) mount.dataset.user = who;
    SOC.mountWall(mount);
  };

  // 📲 المشاركة المباشرة من التطبيقات (Web Share Target): يفتح نافذة المنشورات ويملأ رابط الفيديو تلقائياً
  SOC.openShareComposer = function (share) {
    const sh = share || SOC._shareTarget || {};
    SOC.openPosts();
    setTimeout(() => {
      const v = $('socCompVideo'), b = $('socCompBody'), c = $('socComposer');
      if (c && c.parentNode && c.parentNode._fbOpen) c.parentNode._fbOpen();
      if (v && sh.url) v.value = sh.url;
      if (b && !b.value && sh.text && (!sh.url || sh.text.indexOf(sh.url) < 0)) b.value = sh.text;
      if (c && c.scrollIntoView) { try { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { } }
      if (v) v.focus();
    }, 260);
  };
  // 📲 التقاط رابط الفيديو المُشارَك (من index.html عبر window.__TG_SHARE__ أو مباشرةً من شريط العنوان)
  SOC.consumeShareTarget = function () {
    let sh = window.__TG_SHARE__;
    if (!sh) {
      try {
        const q = new URLSearchParams(location.search);
        if (q.get('share_target') || q.get('url') || q.get('text') || q.get('title')) {
          const url = (q.get('url') || '').trim(), text = (q.get('text') || '').trim(), title = (q.get('title') || '').trim();
          sh = { url: url || extractFirstUrl(text + ' ' + title), text: text || title };
        }
      } catch (e) { }
    }
    if (!sh || (!sh.url && !sh.text)) return false;
    SOC._shareTarget = sh;
    try { delete window.__TG_SHARE__; } catch (e) { window.__TG_SHARE__ = null; }
    setTimeout(() => SOC.openShareComposer(sh), 350);
    return true;
  };

  // ===============================================================
  //  💬 محادثة الزبون↔البائع الموحّدة: 🛡️ مجهول · 📞 مكالمة · 📍 موقع · 🎙️ صوت · 📷 صورة
  // ===============================================================
  SOC.chatBtn = function (code, name, opts) {
    opts = opts || {};
    return `<button type="button" class="soc-mini ok" data-soc-contact="${esc(code)}" data-cname="${esc(name || '')}" data-ctype="${esc(opts.type || 'shop')}" title="💬 محادثة وتواصل">💬 محادثة</button>`;
  };
  SOC.openContact = async function (code, name, opts) {
    opts = opts || {};
    code = String(code || '').trim().toUpperCase();
    if (!code) return;
    if (!SOC.phone()) { await SOC.ensurePhone({ title: '💬 محادثة مع ' + (name || 'البائع'), note: 'أدخل رقمك للتواصل المباشر مع صاحب الإعلان — برسائل ومكالمة صوتية دون كشف رقمك إن رغبت.' }); }
    const me = SOC.phone(); if (!me) return;
    let anon = false; try { anon = localStorage.getItem('soc_anon_' + code) === '1'; } catch (e) { }
    const ov = document.createElement('div'); ov.className = 'soc-ov';
    ov.innerHTML = `<div class="soc-chat">
      <div class="soc-chat-top">
        <div class="soc-u-av" id="ctAv">💬</div>
        <div><div class="soc-chat-nm" id="ctNm">${esc(name || 'البائع')}</div><div class="soc-chat-st" id="ctSt">💬 محادثة مباشرة · بلا كشف أرقام</div></div>
        <div class="soc-chat-acts">
          <button class="soc-mini ok" type="button" id="ctCall" title="📞 مكالمة صوتية مجانية داخل التطبيق">📞</button>
          <button class="soc-mini ${anon ? 'ok' : ''}" type="button" id="ctAnon" title="🛡️ الوضع المجهول">🛡️</button>
          <button class="soc-mini" type="button" id="ctClose" title="إغلاق">✕</button>
        </div>
      </div>
      <div style="padding:8px 12px 0">
        <div class="soc-anon${anon ? ' on' : ''}" id="ctAnonBar">🛡️ <b>الوضع المجهول (Anonymous Mode)</b><span id="ctAnonState">${anon ? 'مُفعَّل — هويتك محمية 🔒' : 'معطّل'}</span></div>
      </div>
      <div class="soc-chat-body" id="ctBody"><div class="soc-empty">⏳ جارٍ التحميل…</div></div>
      <div class="soc-chat-foot">
        <div class="soc-att">
          <button type="button" id="ctGames" title="🎮 صالة الألعاب">🎮</button>
          <button type="button" id="ctImg" title="📷 صورة">📷</button>
          <button type="button" id="ctMic" title="🎙️ تسجيل صوتي">🎙️</button>
          <button type="button" id="ctLoc" title="📍 إرسال موقعي على الخريطة">📍</button>
        </div>
        <input id="ctIn" maxlength="1000" placeholder="اكتب رسالتك…">
        <button type="button" id="ctSend">➤</button>
      </div>
      <input id="ctFile" type="file" accept="image/*" style="display:none">
    </div>`;
    document.body.appendChild(ov);
    let poll = null;
    const close = () => { if (poll) { clearInterval(poll); poll = null; } ov.remove(); };
    ov.querySelector('#ctClose').onclick = close;
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    const body = ov.querySelector('#ctBody'), inp = ov.querySelector('#ctIn');
    function paintAnon() {
      const bar = ov.querySelector('#ctAnonBar'), st = ov.querySelector('#ctAnonState'), btn = ov.querySelector('#ctAnon');
      bar.classList.toggle('on', anon); btn.classList.toggle('ok', anon);
      st.textContent = anon ? 'مُفعَّل — هويتك محمية 🔒' : 'معطّل';
      try { localStorage.setItem('soc_anon_' + code, anon ? '1' : '0'); } catch (e) { }
    }
    const toggleAnon = () => { anon = !anon; paintAnon(); toast(anon ? '🛡️ الوضع المجهول مُفعَّل — اسمك ورقمك مخفيان عن البائع' : '👁️ الوضع المجهول معطّل'); };
    ov.querySelector('#ctAnon').onclick = toggleAnon;
    ov.querySelector('#ctAnonBar').onclick = toggleAnon;
    // 📞 مكالمة صوتية مجانية (WebRTC) دون كشف الأرقام
    ov.querySelector('#ctCall').onclick = () => { SOC.startCall(null, { to_alias: 'sel:' + code, context: 'contact', name: name || 'البائع' }); };
    function msgHTML(m) {
      let inner = '';
      if (m.kind === 'image' && m.media_fid) inner = `<img class="soc-cmsg-img" src="${esc(postMedia(m.media_fid))}" onerror="this.remove()">`;
      else if (m.kind === 'voice' && m.media_fid) inner = `<audio controls src="${esc(postMedia(m.media_fid))}"></audio>`;
      else if (m.kind === 'location' && m.lat != null && m.lng != null) inner = `<a class="soc-cmsg-loc" href="https://www.google.com/maps?q=${m.lat},${m.lng}" target="_blank" rel="noopener">📍 موقعي على الخريطة (افتح GPS)</a>`;
      const txt = m.body ? `<div>${esc(m.body)}</div>` : '';
      return `<div class="soc-msg ${m.mine ? 'me' : 'you'}">${inner}${txt}<small>${m.mine ? 'أنا' : esc(name || 'البائع')} · ${relTime(m.created_at)}</small></div>`;
    }
    let lastLen = -1;
    async function load(initial) {
      try {
        const d = await api('contact/thread?seller_code=' + encodeURIComponent(code) + '&buyer_phone=' + encodeURIComponent(me) + '&side=buyer');
        const list = d.messages || [];
        if (list.length !== lastLen || initial) { lastLen = list.length; body.innerHTML = list.length ? list.map(msgHTML).join('') : '<div class="soc-empty">💬 ابدأ المحادثة — اكتب رسالة أو أرسل صورة/صوت/موقع.</div>'; body.scrollTop = body.scrollHeight; }
      } catch (e) { if (initial) body.innerHTML = `<div class="soc-empty">⚠️ ${esc(e.message)}</div>`; }
    }
    async function post(payload, fd) {
      try { await api('contact/send', fd ? { body: fd } : { json: payload }); await load(true); }
      catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإرسال')); }
    }
    async function sendText() {
      const text = (inp.value || '').trim(); if (!text) return;
      inp.value = ''; inp.disabled = true;
      await post({ seller_code: code, buyer_phone: me, sender: 'buyer', anon, kind: 'text', body: text });
      inp.disabled = false; inp.focus();
    }
    ov.querySelector('#ctSend').onclick = sendText;
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') sendText(); });
    // 🎮 صالة الألعاب من داخل محادثة البائع (مشاركة النتيجة تُرسل كنص في هذه المحادثة)
    ov.querySelector('#ctGames').onclick = () => { SOC._gameCtx = { other: code, raw: true, send: txt => post({ seller_code: code, buyer_phone: me, sender: 'buyer', anon: anon, kind: 'text', body: txt }) }; SOC.openHall(); };
    // 📷 صورة
    const fileEl = ov.querySelector('#ctFile');
    ov.querySelector('#ctImg').onclick = () => fileEl.click();
    fileEl.onchange = async function () {
      const f = this.files && this.files[0]; this.value = ''; if (!f) return;
      const fd = new FormData(); fd.append('seller_code', code); fd.append('buyer_phone', me); fd.append('sender', 'buyer'); fd.append('anon', String(anon ? 1 : 0)); fd.append('kind', 'image'); fd.append('media', f);
      await post(null, fd);
    };
    // 📍 موقع
    ov.querySelector('#ctLoc').onclick = () => {
      if (!navigator.geolocation) { toast('⚠️ الجهاز لا يدعم تحديد الموقع'); return; }
      toast('⏳ جارٍ تحديد موقعك…');
      navigator.geolocation.getCurrentPosition(pos => post({ seller_code: code, buyer_phone: me, sender: 'buyer', anon, kind: 'location', lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => toast('⚠️ تعذّر تحديد الموقع — اسمح بالوصول للموقع'));
    };
    // 🎙️ تسجيل صوتي
    let rec = null, chunks = []; const mic = ov.querySelector('#ctMic');
    mic.onclick = async () => {
      if (rec && rec.state === 'recording') { rec.stop(); return; }
      if (!navigator.mediaDevices || !window.MediaRecorder) { toast('⚠️ التسجيل الصوتي غير مدعوم في هذا المتصفح'); return; }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        chunks = []; rec = new MediaRecorder(stream);
        rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = async () => {
          stream.getTracks().forEach(t => t.stop());
          mic.classList.remove('rec'); mic.textContent = '🎙️';
          if (!chunks.length) return;
          const blob = new Blob(chunks, { type: 'audio/ogg' });
          const fd = new FormData(); fd.append('seller_code', code); fd.append('buyer_phone', me); fd.append('sender', 'buyer'); fd.append('anon', String(anon ? 1 : 0)); fd.append('kind', 'voice'); fd.append('voice', blob, 'voice.ogg');
          await post(null, fd);
        };
        rec.start(); mic.classList.add('rec'); mic.textContent = '⏹️'; toast('🎙️ جارٍ التسجيل… اضغط ⏹️ للإرسال');
      } catch (e) { toast('⚠️ تعذّر الوصول للميكروفون'); }
    };
    paintAnon();
    await load(true);
    if (poll) clearInterval(poll);
    poll = setInterval(() => { if (!document.body.contains(ov)) { clearInterval(poll); poll = null; return; } load(false); }, 6000);
  };

  // ---------------------------------------------------------------
  //  الإقلاع التلقائي: يكشف عناصر التركيب في الصفحة
  // ---------------------------------------------------------------
  SOC.init = function () {
    injectCSS();
    // 🛡️ تركيب آمن: أي فشل في أيقونة واحدة لا يمنع تركيب بقية أيقونات الهيدر (تظهر دائماً)
    const sm = (id, fn) => { const e = $(id); if (e && typeof fn === 'function') { try { fn(e); } catch (err) { try { console.warn('SOC mount ' + id, err); } catch (_) { } } } };
    sm('socStories', SOC.mountStories);
    sm('socBellMount', SOC.mountBell);
    sm('socFeedMount', SOC.mountFeed);
    sm('socUserMount', SOC.mountUser);
    // 💬 الرسائل + 🔔 الإشعارات + 💳 الشحن (السطر الثاني وسط الشاشة) + 🌐 التواصل الاجتماعي + 🏪 متابَعاتي (بجانب السلة)
    sm('socMsgMount', SOC.mountMsg);
    sm('socSocialMount', SOC.mountSocial);
    sm('socTopupMount', SOC.mountTopup);
    sm('socPostsMount', SOC.mountPosts);
    sm('socFollowMount', SOC.mountFollow);
    // 🧱 جدار المنشورات (يُعرض داخل نافذة مستقلة عند الحاجة فقط — لا يُركَّب داخل جسم الصفحة الرئيسية)
    sm('socWallMount', SOC.mountWall);
    SOC.wire(document);
    // 💬 زرّ المحادثة في بطاقات المنتجات/الإعلانات/الخدمات (مفوَّض على مستوى الصفحة)
    document.addEventListener('click', e => {
      const b = e.target && e.target.closest ? e.target.closest('[data-soc-contact]') : null;
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      SOC.openContact(b.dataset.socContact, b.dataset.cname, { type: b.dataset.ctype });
    });
    window.addEventListener('soc-follow-change', () => { if (st) SOC.mountStories(st); if (fw) SOC.refreshFollowCount(); });
    // 👥 منظومة التواصل: حضور 🟢 + مزامنة الأصدقاء دورياً إن كان المستخدم معرّفاً
    SOC.startPing();
    SOC.startCallWatch();
    SOC.refreshFollowCount();
    SOC.refreshSocialBadge();
    // 📲 المشاركة المباشرة من التطبيقات: إن وصل رابط فيديو مُشارَك، افتح نافذة نشر منشور جديد مباشرةً
    SOC.consumeShareTarget();
    setInterval(() => { if (SOC.phone()) SOC.refreshFriends(); }, 60000);
    setInterval(() => { if (SOC.phone()) SOC.refreshFollowCount(); }, 120000);
    setInterval(() => { if (SOC.phone()) SOC.refreshSocialBadge(); }, 90000);
    // 👋 بوابة الحساب والخصوصية: تظهر للزائر عند الدخول أو عند أول تفاعل (مرّة كل جلسة)
    const gate = () => {
      if (SOC.phone()) return false;
      if (document.querySelector('.soc-ov')) return false;   // لا تُقاطع نافذة مفتوحة
      try { if (sessionStorage.getItem('soc_gate_shown')) return false; } catch (e) { }
      try { sessionStorage.setItem('soc_gate_shown', '1'); } catch (e) { }
      SOC.auth({ title: '👋 مرحباً بك في Theniet Go', note: 'أنشئ حسابك أو سجّل الدخول برقم هاتفك وكلمة السر للاستفادة من النشر والتفاعل والمحادثة والمكالمة والمحفظة — ورقمك يبقى محميّاً 🔒' });
      return true;
    };
    setTimeout(gate, 1500);
    document.addEventListener('click', function once() { document.removeEventListener('click', once); gate(); }, { capture: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', SOC.init);
  else SOC.init();
})();
