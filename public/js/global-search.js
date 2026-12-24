// =====================================================================
//  🔍 محرك البحث الذكي الشامل — مكوّن مشترك لكل الرواقات
//  يبحث في وقت واحد: رواق المنشورات والسوق · رواق المحلات وعروض VIP ·
//  قسم العقارات · قسم كراء وبيع السيارات — مع شارة القسم وزر «كوموندي ونجيبوهالك!».
//  الاستعمال: ضع <div id="gsearch" data-scope="all"></div> في الصفحة + استدعاء هذا الملف.
// =====================================================================
(function () {
  'use strict';
  var API = ((window.API_BASE || '').replace(/\/+$/, '')) + '/api/';
  var SCOPES = [
    { k: 'all', label: '🔎 الكل (جميع الرواقات)' },
    { k: 'cars', label: '🚗 سيارات' },
    { k: 'phones', label: '📱 هواتف وإلكترونيات' },
    { k: 'houses', label: '🏠 سكن وعقارات' },
    { k: 'shops', label: '🏪 رواق المحلات' }
  ];
  var eH = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var IMG = { market: '/api/photo-market?fid=', property: '/api/photo-prop?fid=', promo: '/api/photo-promo?fid=' };
  var imgUrl = function (t, f) { return !f ? '' : (/^https?:/i.test(f) ? f : (IMG[t] || '') + encodeURIComponent(f)); };
  var money = function (n) { return Math.round(n || 0).toLocaleString('en-US') + ' دج'; };

  var CSS = [
    '#gsearch,#gsearch *{box-sizing:border-box}',
    '#gsearch{margin:14px 0 8px;padding:13px;border:1px solid rgba(212,175,55,.35);border-radius:16px;background:linear-gradient(160deg,rgba(212,175,55,.1),rgba(10,15,13,.55))}',
    '#gsearch .gs-head{font-weight:900;color:#f5d76e;font-size:15px;margin-bottom:9px;text-align:center}',
    '#gsearch .gs-scopes{display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin-bottom:9px}',
    '#gsearch .gs-scope{cursor:pointer;font-family:inherit;font-size:12.5px;font-weight:700;color:#9aa8a0;background:rgba(255,255,255,.05);border:1px solid rgba(212,175,55,.22);border-radius:999px;padding:7px 12px;transition:.15s}',
    '#gsearch .gs-scope.on{color:#161206;background:linear-gradient(135deg,#d4af37,#b8912a);border-color:#d4af37}',
    '#gsearch .gs-row{display:flex;gap:8px;flex-wrap:wrap}',
    '#gsearch .gs-q{flex:1 1 240px;min-width:0;width:100%;padding:12px 14px;border-radius:12px;border:1px solid rgba(212,175,55,.28);background:rgba(0,0,0,.4);color:#f4f4f0;font-family:inherit;font-size:15px}',
    '#gsearch .gs-max{flex:0 0 150px;width:150px;padding:12px 12px;border-radius:12px;border:1px solid rgba(212,175,55,.28);background:rgba(0,0,0,.4);color:#f4f4f0;font-family:inherit;font-size:15px;direction:rtl}',
    '#gsearch .gs-q:focus,#gsearch .gs-max:focus{outline:none;border-color:#d4af37}',
    '#gsearch .gs-res{margin-top:10px}',
    '#gsearch .gs-info{font-size:12.5px;color:#9aa8a0;margin:4px 2px}',
    '#gsearch .gs-info.err{color:#f87171}',
    '#gsearch .gs-empty{text-align:center;padding:14px 10px;border:1px dashed rgba(212,175,55,.35);border-radius:14px;background:rgba(0,0,0,.25);font-size:13.5px;color:#e8dcb8;line-height:1.8}',
    '#gsearch .gs-cmd{display:block;margin:11px auto 0;max-width:340px;padding:13px;border-radius:12px;text-decoration:none;font-weight:900;font-size:15px;color:#161206;background:linear-gradient(135deg,#d4af37,#b8912a)}',
    '#gsearch .gs-note{font-size:11.5px;color:#9aa8a0;margin-top:7px}',
    '#gsearch .gs-item{display:flex;gap:10px;align-items:stretch;text-decoration:none;color:#f4f4f0;background:rgba(255,255,255,.04);border:1px solid rgba(212,175,55,.18);border-radius:13px;padding:9px;margin-top:8px;transition:.15s}',
    '#gsearch .gs-item:hover{border-color:#d4af37;background:rgba(212,175,55,.08)}',
    '#gsearch .gs-thumb{flex:0 0 68px;width:68px;height:68px;border-radius:10px;overflow:hidden;background:linear-gradient(160deg,#16221c,#0a0f0d);display:flex;align-items:center;justify-content:center;font-size:30px}',
    '#gsearch .gs-thumb img{width:100%;height:100%;object-fit:cover;display:block}',
    '#gsearch .gs-meta{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}',
    '#gsearch .gs-badges{display:flex;gap:5px;flex-wrap:wrap}',
    '#gsearch .gs-badge{font-size:10.5px;font-weight:800;border-radius:999px;padding:2px 9px;white-space:nowrap}',
    '#gsearch .gs-badge.sec{color:#f5d76e;background:rgba(212,175,55,.16);border:1px solid rgba(212,175,55,.4)}',
    '#gsearch .gs-badge.sold{color:#fff;background:rgba(225,29,72,.85)}',
    '#gsearch .gs-title{font-weight:800;color:#f5d76e;font-size:14.5px;line-height:1.4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '#gsearch .gs-sub{font-size:11.5px;color:#9aa8a0;line-height:1.5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '#gsearch .gs-bot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:auto}',
    '#gsearch .gs-price{font-size:14.5px;font-weight:900;color:#34d399}',
    '#gsearch .gs-price.talk{font-size:12.5px;color:#f5d76e}',
    '#gsearch .gs-ref{font-size:10.5px;color:#9aa8a0;direction:ltr;white-space:nowrap}',
    '#gsearch.gs-home{margin:6px 0 14px}',
    // 🔽 الوضع المضغوط (المستخدم في الهيدر الرئيسي): سطر واحد صغير يتوسّع عند الضغط فقط
    '#gsearch.gs-compact{margin:5px 0 8px;padding:6px;border-radius:14px}',
    '#gsearch.gs-compact .gs-head,#gsearch.gs-compact .gs-scopes{max-height:0;opacity:0;overflow:hidden;margin:0;transition:max-height .28s ease,opacity .2s ease,margin .28s ease;pointer-events:none}',
    '#gsearch.gs-compact.open .gs-head{max-height:48px;opacity:1;margin-bottom:9px;pointer-events:auto}',
    '#gsearch.gs-compact.open .gs-scopes{max-height:130px;opacity:1;margin-bottom:9px;pointer-events:auto}',
    '#gsearch.gs-compact .gs-q{padding:10px 13px;font-size:14px}',
    '#gsearch.gs-compact .gs-max{flex:0 0 0;width:0;min-width:0;padding:0;border-width:0;opacity:0;transition:flex-basis .28s ease,width .28s ease,opacity .2s ease,padding .28s ease}',
    '#gsearch.gs-compact.open .gs-max{flex:0 0 150px;width:150px;padding:12px;border-width:1px;opacity:1}',
    '@media(max-width:430px){#gsearch{padding:11px}#gsearch .gs-max{flex:1 1 100%;width:100%}#gsearch .gs-head{font-size:14px}}',
    '@media(max-width:430px){#gsearch.gs-compact.open .gs-max{flex:1 1 100%;width:100%}}'
  ].join('');

  function styleOnce() {
    if (document.getElementById('gs-style')) return;
    var s = document.createElement('style'); s.id = 'gs-style'; s.textContent = CSS;
    document.head.appendChild(s);
  }

  function mount(box) {
    var scope = box.getAttribute('data-scope') || 'all';
    if (box.getAttribute('data-scope') === null && box.dataset.scope) scope = box.dataset.scope;
    var compact = box.getAttribute('data-compact') === '1';
    if (compact) box.classList.add('gs-compact');
    var timer = null, lastReq = 0;

    box.innerHTML =
      '<div class="gs-head">🔍 البحث الذكي الشامل — كل الرواقات في مكان واحد</div>' +
      '<div class="gs-scopes">' + SCOPES.map(function (s) {
        return '<button type="button" class="gs-scope' + (s.k === scope ? ' on' : '') + '" data-k="' + s.k + '">' + s.label + '</button>';
      }).join('') + '</div>' +
      '<div class="gs-row">' +
      '<input class="gs-q" type="search" placeholder="🔎 ابحث باسم السيارة أو السومة، أو هاتف/سلعة، أو حي/مكان في ثنية الحد…" autocomplete="off">' +
      '<input class="gs-max" type="number" inputmode="numeric" min="0" placeholder="💰 السعر الأقصى (دج)">' +
      '</div>' +
      '<div class="gs-res"></div>';

    var qEl = box.querySelector('.gs-q'), maxEl = box.querySelector('.gs-max'), res = box.querySelector('.gs-res');
    var scopesEl = box.querySelector('.gs-scopes');

    // ✅ الوضع المضغوط: سطر واحد يتوسّع عند الضغط (onfocus/onclick) ويُطوى عند الضغط خارج البحث
    if (compact) {
      qEl.placeholder = '🔍 ابحث في كل رواقات ثنية الحد…';
      var openBox = function () { box.classList.add('open'); };
      qEl.addEventListener('focus', openBox);
      qEl.addEventListener('click', openBox);
      box.addEventListener('focusin', openBox);
      document.addEventListener('click', function (e) { if (!box.contains(e.target)) box.classList.remove('open'); });
    }

    scopesEl.addEventListener('click', function (e) {
      var b = e.target.closest('.gs-scope'); if (!b) return;
      scope = b.dataset.k;
      Array.prototype.forEach.call(scopesEl.querySelectorAll('.gs-scope'), function (x) { x.classList.toggle('on', x === b); });
      run();
    });
    var deb = function () { clearTimeout(timer); timer = setTimeout(run, 320); };
    qEl.addEventListener('input', deb);
    maxEl.addEventListener('input', deb);

    function run() {
      var q = qEl.value.trim(), max = maxEl.value.trim();
      if (q.length < 1 && !(Number(max) > 0)) { res.innerHTML = ''; return; }
      var id = ++lastReq;
      res.innerHTML = '<div class="gs-info">⏳ جارٍ البحث في جميع الرواقات…</div>';
      var url = API + 'search?q=' + encodeURIComponent(q) + '&scope=' + encodeURIComponent(scope) + '&max_price=' + encodeURIComponent(Number(max) || 0);
      fetch(url).then(function (r) { return r.json(); }).then(function (d) {
        if (id !== lastReq) return;
        render(d, q);
      }).catch(function () { if (id === lastReq) res.innerHTML = '<div class="gs-info err">❌ تعذّر الاتصال بالخادم، تحقق من الإنترنت.</div>'; });
    }

    function render(d, q) {
      var list = (d && d.results) || [];
      if (!list.length) {
        res.innerHTML = '<div class="gs-empty">' +
          '<div>😕 لا توجد نتائج مطابقة' + (q ? ' لـ «' + eH(q) + '»' : '') + ' في الرواقات.</div>' +
          '<a class="gs-cmd" href="/shops#find">🔍 كوموندي ونجيبوهالك!</a>' +
          '<div class="gs-note">اطلب حاجتك مباشرة — تصل لمحلات ثنية الحد ويُوجَّه لك محل يليق بطلبك.</div>' +
          '</div>';
        return;
      }
      var head = '<div class="gs-info">✅ ' + list.length + ' نتيجة ' +
        (d.scope && d.scope !== 'all' ? 'في هذا النطاق — ' : 'عبر جميع الرواقات — ') +
        'اضغط على أي نتيجة للانتقال إليها.</div>';
      res.innerHTML = head + list.map(function (r) {
        var img = imgUrl(r.type, r.image);
        var price = (r.price_on_talk || !r.price)
          ? '<span class="gs-price talk">💬 السعر عند التحدث</span>'
          : '<span class="gs-price">' + money(r.price) + '</span>';
        var sold = r.sold ? '<span class="gs-badge sold">🏷️ تم البيع</span>' : '';
        return '<a class="gs-item" href="' + eH(r.url) + '">' +
          '<div class="gs-thumb">' + (img ? '<img src="' + eH(img) + '" loading="lazy" alt="">' : '<span>🛍️</span>') + '</div>' +
          '<div class="gs-meta">' +
          '<div class="gs-badges"><span class="gs-badge sec">' + eH(r.section_ar || '') + '</span>' + sold + '</div>' +
          '<div class="gs-title">' + eH(r.title) + '</div>' +
          (r.sub ? '<div class="gs-sub">' + eH(r.sub) + '</div>' : '') +
          '<div class="gs-bot">' + price + '<span class="gs-ref">' + eH(r.ref || '') + '</span></div>' +
          '</div></a>';
      }).join('');
    }
  }

  function init() {
    styleOnce();
    var boxes = document.querySelectorAll('#gsearch,[data-global-search]');
    Array.prototype.forEach.call(boxes, mount);
  }
  window.GlobalSearch = { mount: mount, init: init };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
