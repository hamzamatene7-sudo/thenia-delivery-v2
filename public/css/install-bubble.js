/* =====================================================================
   Theniet Go — فقاعة تثبيت التطبيق الذكية  (Smart Floating Install Bubble)
   • التوقيت التسويقي الذكي: يبدأ الزائر بالنزول لأسفل الصفحة (> 400px)
     ثم يصعد للأعلى → تظهر الدائرة الذهبية بشعار Theniet Go الدوّار.
     وتظهر أيضاً فوراً بعد نجاح أي طلب عبر window.thInstallPrompt().
   • تبقى ظاهرة 10 ثوانٍ فقط ثم تختفي بانسيابية.
   • احترام الزائر (صفر إزعاج): بعد مرور 10 ثوانٍ أو الضغط على × تختفي
     وتُحفظ في localStorage لمدة 72 ساعة (3 أيام)، مع أيقونة تثبيت صغيرة
     وصامتة في الشريط العلوي.
   • تُفتح نافذة التثبيت الرسمية (beforeinstallprompt) على أندرويد/كروم،
     وتُعرض خطوات سريعة لمستخدمي آيفون (مشاركة ⬆️ ثم إضافة إلى الشاشة).
   ===================================================================== */
(function () {
  'use strict';
  try {
    /* دالة عامة تستدعيها الصفحات عند نجاح أي طلب لإظهار الفقاعة فوراً */
    window.thInstallPrompt = function () {};

    var LS_KEY = 'th_install_bubble_ts';
    var COOLDOWN = 72 * 60 * 60 * 1000;   /* فترة عدم الإلحاح: 72 ساعة (3 أيام) */
    var VISIBLE_MS = 10000;               /* مدة البقاء الظاهرة: 10 ثوانٍ */
    var DOWN_TRIGGER = 400;               /* يبدأ العدّ بعد النزول > 400px */

    /* إن كان التطبيق مثبّتاً ويعمل كتطبيق مستقل → لا حاجة للفقاعة */
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return;
    if (window.navigator.standalone === true) return;

    /* تسجيل الـ Service Worker (يدعم قانون التثبيت ويمنح عملاً دون اتصال) */
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('/sw.js').catch(function () {});
      });
    }

    /* هل نُغلق مؤخراً؟ نُظهر الأيقونة الصامتة فقط دون الفقاعة */
    var last = 0;
    try { last = Number(localStorage.getItem(LS_KEY) || 0); } catch (e) { }
    var cooldownActive = !!(last && (Date.now() - last) < COOLDOWN);

    /* التقاط حدث التثبيت الرسمي (أندرويد/كروم) */
    var deferred = null;
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; });
    window.addEventListener('appinstalled', function () { reportInstall(); mark(); teardown(); });

    /* 📲 إبلاغ الخادم بكل تثبيت ناجح للتطبيق (عدّاد لوحة الإدارة: app_installs) */
    function reportInstall() {
      try {
        /* نوحّد العدّاد عبر الدالة العامة إن وُجدت (تمنع العدّ المزدوج مع عدّاد الصفحة) */
        if (typeof window.thPingInstall === 'function') { window.thPingInstall(); return; }
      } catch (e) { }
      try {
        var base = String(window.API_BASE || '').replace(/\/+$/, '');
        fetch(base + '/api/analytics/install', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{}'
        }).catch(function () { });
      } catch (e) { }
    }

    var ua = navigator.userAgent || '';
    var isIOS = /iphone|ipad|ipod/i.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    /* ---- الأنماط (تُحقن ذاتياً حتى لا تلمس تصميم بقية الصفحة) ---- */
    var css = document.createElement('style');
    css.textContent = [
      '.th-ib-wrap{position:fixed;z-index:2147483000;right:16px;bottom:16px;display:flex;align-items:center;gap:10px;opacity:0;transform:translateY(18px) scale(.96);transition:opacity .55s ease,transform .55s cubic-bezier(.2,.8,.2,1);pointer-events:none;font-family:Cairo,system-ui,sans-serif;direction:rtl}',
      '.th-ib-wrap.show{opacity:1;transform:translateY(0) scale(1);pointer-events:auto}',
      '.th-ib-bubble{position:relative;width:62px;height:62px;border:0;padding:0;background:transparent;cursor:pointer;flex:0 0 auto}',
      '.th-ib-ring{position:absolute;inset:0;border-radius:50%;background:conic-gradient(from 0deg,transparent 0%,#d4af37 18%,#f5d76e 34%,transparent 56%,#d4af37 78%,transparent 100%);animation:thIbSpin 5s linear infinite;filter:drop-shadow(0 4px 12px rgba(212,175,55,.35))}',
      '.th-ib-core{position:absolute;inset:4px;border-radius:50%;background:linear-gradient(160deg,#16261e,#0a0f0d);border:1px solid rgba(212,175,55,.45);display:flex;align-items:center;justify-content:center;overflow:hidden}',
      '.th-ib-core svg{width:32px;height:32px;display:block}',
      '.th-ib-badge{position:absolute;top:-5px;right:-5px;width:22px;height:22px;border-radius:50%;background:#0a0f0d;border:1px solid rgba(212,175,55,.55);color:#f5d76e;font-size:14px;line-height:19px;text-align:center;font-weight:800;z-index:2}',
      '.th-ib-bar{background:rgba(12,18,15,.78);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border:1px solid rgba(212,175,55,.42);border-radius:16px;padding:10px 14px;color:#f5d76e;font-size:13px;font-weight:800;line-height:1.7;max-width:240px;box-shadow:0 8px 26px rgba(0,0,0,.4)}',
      '.th-ib-toast{position:fixed;z-index:2147483001;right:16px;bottom:92px;max-width:280px;background:rgba(12,18,15,.95);border:1px solid rgba(212,175,55,.45);border-radius:14px;padding:12px 14px;color:#f4f4f0;font-family:Cairo,system-ui,sans-serif;font-size:13px;line-height:1.7;direction:rtl;box-shadow:0 12px 34px rgba(0,0,0,.5);opacity:0;transform:translateY(10px);transition:opacity .4s,transform .4s}',
      '.th-ib-toast.show{opacity:1;transform:translateY(0)}',
      /* 📲 نافذة إرشادية أنيقة بخطوتين (تعمل دائماً عندما لا تتوفّر نافذة التثبيت المباشرة) */
      '.th-ib-guide{position:fixed;inset:0;z-index:2147483002;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(3,6,5,.74);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);opacity:0;transition:opacity .3s ease;direction:rtl;font-family:Cairo,system-ui,sans-serif}',
      '.th-ib-guide.show{opacity:1}',
      '.th-ib-guide-card{position:relative;width:100%;max-width:360px;background:linear-gradient(165deg,#16261e,#0a0f0d);border:1px solid rgba(212,175,55,.5);border-radius:20px;padding:24px 20px 18px;box-shadow:0 24px 60px rgba(0,0,0,.6);transform:translateY(14px) scale(.97);transition:transform .3s cubic-bezier(.2,.8,.2,1)}',
      '.th-ib-guide.show .th-ib-guide-card{transform:translateY(0) scale(1)}',
      '.th-ib-guide-x{position:absolute;top:12px;left:12px;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#f5d76e;border:1px solid rgba(212,175,55,.4);background:rgba(255,255,255,.05);cursor:pointer;font-size:18px;font-weight:800;line-height:1}',
      '.th-ib-guide-ico{font-size:40px;text-align:center;line-height:1}',
      '.th-ib-guide-card h3{margin:10px 0 6px;text-align:center;color:#f5d76e;font-size:17px;font-weight:900}',
      '.th-ib-guide-card p{margin:0 0 15px;text-align:center;color:#9aa8a0;font-size:12.5px;line-height:1.85}',
      '.th-ib-guide-steps{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}',
      '.th-ib-guide-steps li{display:flex;align-items:flex-start;gap:10px;background:rgba(255,255,255,.04);border:1px solid rgba(212,175,55,.22);border-radius:14px;padding:11px 12px;color:#f4f4f0;font-size:13px;line-height:1.7}',
      '.th-ib-guide-steps .n{flex:0 0 auto;width:24px;height:24px;border-radius:50%;background:linear-gradient(135deg,#f5d76e,#b8912a);color:#161206;font-weight:900;display:flex;align-items:center;justify-content:center;font-size:13px}',
      '.th-ib-guide-ok{width:100%;margin-top:16px;border:0;border-radius:14px;padding:13px;font-family:inherit;font-size:15px;font-weight:900;color:#161206;background:linear-gradient(135deg,#f5d76e,#d4af37);cursor:pointer;box-shadow:0 8px 22px rgba(212,175,55,.3)}',
      '.th-ib-guide-ok:active{transform:scale(.99)}',
      '.th-ib-silent{width:auto;height:auto;border:1px solid rgba(212,175,55,.45);background:rgba(12,18,15,.6);color:#f5d76e;border-radius:999px;padding:5px 9px;font-size:15px;line-height:1;cursor:pointer;margin:0;display:inline-flex;align-items:center;gap:5px;font-weight:800;transition:transform .2s,background .2s}',
      '.th-ib-silent:hover{transform:translateY(-1px);background:rgba(12,18,15,.85)}',
      '.th-ib-silent.in-bar{margin:0 6px}',
      '.th-ib-silent.floating{position:fixed;top:8px;left:8px;z-index:2147483000;box-shadow:0 4px 14px rgba(0,0,0,.35)}',
      '.th-ib-silent small{font-size:12px;font-weight:700}',
      '@keyframes thIbSpin{to{transform:rotate(360deg)}}',
      '@media(max-width:380px){.th-ib-bar{font-size:12px;padding:9px 12px;max-width:210px}.th-ib-bubble{width:56px;height:56px}}',
      '@media(prefers-reduced-motion:reduce){.th-ib-ring{animation:none}}'
    ].join('');
    (document.head || document.documentElement).appendChild(css);

    /* ---- بناء العناصر ---- */
    var LOGO = '<svg viewBox="0 0 512 512" aria-hidden="true">' +
      '<circle cx="256" cy="256" r="168" fill="none" stroke="#f5d76e" stroke-width="26"/>' +
      '<path d="M128 330 L206 210 L246 272 L300 178 L384 330" fill="none" stroke="#f5d76e" stroke-width="30" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<path d="M256 300 V356" fill="none" stroke="#f5d76e" stroke-width="24" stroke-linecap="round" stroke-dasharray="26 22"/></svg>';

    var wrap = document.createElement('div');
    wrap.className = 'th-ib-wrap';
    var bubble = document.createElement('button');
    bubble.type = 'button';
    bubble.className = 'th-ib-bubble';
    bubble.setAttribute('aria-label', 'ثبّت تطبيق Theniet Go على هاتفك');
    bubble.innerHTML = '<span class="th-ib-ring"></span><span class="th-ib-core">' + LOGO + '</span><span class="th-ib-badge">×</span>';
    var bar = document.createElement('div');
    bar.className = 'th-ib-bar';
    bar.textContent = '📲 ثبّت Theniet Go في ثانيتين — خليه في شاشتك لوقت الحاجة في ثنية الحد!';
    wrap.appendChild(bubble);
    wrap.appendChild(bar);
    (document.body || document.documentElement).appendChild(wrap);

    var silent = null, hideTimer = null, shown = false, dismissed = false;

    function mark() { try { localStorage.setItem(LS_KEY, String(Date.now())); } catch (e) { } }

    function teardown() {
      if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
      if (silent && silent.parentNode) silent.parentNode.removeChild(silent);
    }

    /* ---- أيقونة صامتة في الشريط العلوي بعد الإغلاق/التهدئة ---- */
    function revealSilentIcon() {
      if (silent) return;
      silent = document.createElement('button');
      silent.type = 'button';
      silent.className = 'th-ib-silent';
      silent.title = 'تثبيت Theniet Go على هاتفك';
      silent.setAttribute('aria-label', 'تثبيت تطبيق Theniet Go');
      silent.innerHTML = '<span>📲</span>';
      silent.addEventListener('click', doInstall);
      var hdr = document.querySelector('header.top') || document.querySelector('header') || document.querySelector('.topbar');
      if (hdr) { silent.classList.add('in-bar'); hdr.appendChild(silent); }
      else { silent.classList.add('floating'); (document.body || document.documentElement).appendChild(silent); }
    }

    function toast(html) {
      var box = document.createElement('div');
      box.className = 'th-ib-toast';
      box.innerHTML = html;
      document.body.appendChild(box);
      requestAnimationFrame(function () { box.classList.add('show'); });
      setTimeout(function () {
        box.classList.remove('show');
        setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, 500);
      }, 9000);
    }

    /* 📲 نافذة إرشادية أنيقة بخطوتين — تُفتح دائماً عندما لا تتوفّر نافذة التثبيت المباشرة
       (آيفون Safari أو المتصفحات المدمجة) حتى لا يتوقّف زرّ التثبيت أبداً */
    function showGuide() {
      if (document.querySelector('.th-ib-guide')) return;
      var ov = document.createElement('div');
      ov.className = 'th-ib-guide';
      var step1 = isIOS
        ? 'اضغط زرّ المشاركة <b>⬆️</b> في شريط المتصفح (أسفل أو أعلى الشاشة).'
        : 'افتح قائمة المتصفح <b>⋮</b> (أو زرّ المشاركة <b>⬆️</b>) في الأعلى.';
      var step2 = isIOS
        ? 'اختر <b>«إضافة إلى الشاشة الرئيسية»</b> ثم اضغط <b>«إضافة»</b>.'
        : 'اختر <b>«تثبيت التطبيق»</b> أو <b>«إضافة إلى الشاشة الرئيسية»</b>.';
      ov.innerHTML = '<div class="th-ib-guide-card">' +
        '<div class="th-ib-guide-x" role="button" tabindex="0" aria-label="إغلاق">×</div>' +
        '<div class="th-ib-guide-ico">📲</div>' +
        '<h3>ثبّت منصة Theniet Go على شاشة هاتفك</h3>' +
        '<p>استعملها كتطبيق حقيقي بضغطة واحدة مباشرة من شاشتك — أسرع وأقرب لخدمات ثنية الحد.</p>' +
        '<ol class="th-ib-guide-steps">' +
        '<li><span class="n">1</span><div>' + step1 + '</div></li>' +
        '<li><span class="n">2</span><div>' + step2 + '</div></li>' +
        '</ol>' +
        '<button class="th-ib-guide-ok" type="button">فهمت 👍</button>' +
        '</div>';
      (document.body || document.documentElement).appendChild(ov);
      requestAnimationFrame(function () { ov.classList.add('show'); });
      function close() {
        ov.classList.remove('show');
        setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 320);
      }
      ov.addEventListener('click', function (e) {
        if (e.target === ov || (e.target.classList && e.target.classList.contains('th-ib-guide-x'))) close();
      });
      var ok = ov.querySelector('.th-ib-guide-ok');
      if (ok) ok.addEventListener('click', close);
    }

    function doInstall() {
      /* 1) أندرويد/كروم: نافذة التثبيت المباشرة فوراً */
      if (deferred && deferred.prompt) {
        try { deferred.prompt(); } catch (e) { }
        if (deferred.userChoice && deferred.userChoice.then) {
          deferred.userChoice.then(function () { deferred = null; dismissed = true; mark(); teardown(); });
        }
        return;
      }
      /* 2) آيفون/المتصفحات المدمجة: نافذة إرشادية أنيقة بخطوتين (تعمل دائماً) */
      showGuide();
    }

    /* إظهار الفقاعة: force=true يتجاهل فترة التهدئة (يُستدعى بعد نجاح طلب) */
    function showBubble(force) {
      if (shown || dismissed) return;
      if (!force && cooldownActive) return;
      shown = true;
      if (silent && silent.parentNode) { silent.parentNode.removeChild(silent); silent = null; }
      wrap.classList.add('show');
      hideTimer = setTimeout(hideBubble, VISIBLE_MS);
    }

    /* إخفاء الفقاعة: تُحفظ 72 ساعة وتظهر الأيقونة الصامتة */
    function hideBubble() {
      if (!shown) return;
      shown = false;
      dismissed = true;
      clearTimeout(hideTimer);
      window.removeEventListener('scroll', onScroll);
      wrap.classList.remove('show');
      setTimeout(function () { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); }, 650);
      mark();
      revealSilentIcon();
    }

    /* ---- التوقيت التسويقي: نزول (> 400px) ثم صعود للأعلى ---- */
    var downPassed = false;
    var lastY = window.scrollY || window.pageYOffset || 0;
    function onScroll() {
      var y = window.scrollY || window.pageYOffset || 0;
      if (y > DOWN_TRIGGER) downPassed = true;
      else if (downPassed && y < lastY - 4) { showBubble(false); window.removeEventListener('scroll', onScroll); }
      lastY = y;
      if (shown || dismissed) window.removeEventListener('scroll', onScroll);
    }

    wrap.addEventListener('click', function (e) {
      if (e.target && e.target.classList && e.target.classList.contains('th-ib-badge')) { hideBubble(); return; }
      doInstall();
    });

    /* إتاحة الإظهار الفوري بعد نجاح أي طلب */
    window.thInstallPrompt = function () { showBubble(true); };

    /* دالة عامة للتثبيت المباشر — يستدعيها زرّ التثبيت الذكي في الصفحة الرئيسية */
    window.thDoInstall = doInstall;
    /* دالة عامة تُظهر النافذة الإرشادية بخطوتين مباشرة (احتياطي مضمون) */
    window.thShowInstallGuide = showGuide;

    if (cooldownActive) revealSilentIcon();
    else window.addEventListener('scroll', onScroll, { passive: true });
  } catch (e) { /* الفقاعة تحسينية — لا تُعطّل الصفحة أبداً */ }
})();
