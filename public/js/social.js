/* =====================================================================
   Theniet Go — المنظومة التفاعلية المشتركة
   ❤️ متابعة المحلات + 🎬 الستوريات (24h) + ❤️ جادور + 🔔 إشعارات فورية
   تُستعمل في: index.html · shops.html (وبوابة التاجر partner.html)
   ===================================================================== */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const api = (p, o) => window.api(p, o);
  const norm = p => (window.normPhone ? window.normPhone(p) : null);
  const LS_P = 'th_cust_phone', LS_N = 'th_cust_name';

  const SOC = window.SOC = {};
  SOC.phone = () => { try { return norm(localStorage.getItem(LS_P)); } catch (e) { return null; } };
  SOC.name = () => { try { return (localStorage.getItem(LS_N) || '').trim(); } catch (e) { return ''; } };
  SOC.set = (ph, nm) => { try { if (ph) localStorage.setItem(LS_P, ph); if (nm != null) localStorage.setItem(LS_N, nm); } catch (e) { } };

  function logoUrl(code, logo) { return logo ? '/api/storefront-photo?fid=' + encodeURIComponent(logo) : ''; }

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
  .soc-drop{position:absolute;top:120%;left:0;z-index:9999;width:min(340px,92vw);max-height:70vh;overflow:auto;background:#141b20;border:1px solid rgba(212,175,55,.35);border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.55);padding:6px}
  .soc-drop.hide{display:none}
  .soc-note{padding:10px 12px;border-radius:10px;cursor:pointer;border-bottom:1px solid rgba(255,255,255,.06)}
  .soc-note:hover{background:rgba(212,175,55,.1)}
  .soc-note b{display:block;font-size:13px;color:#f5d76e}
  .soc-note small{display:block;font-size:11.5px;color:#cfe6dc;margin-top:2px}
  .soc-note.unread{border-right:3px solid #ef4444}
  .soc-empty{padding:16px;text-align:center;color:#9aa8a0;font-size:13px}
  .soc-ov{position:fixed;inset:0;z-index:99998;background:rgba(3,6,5,.93);display:flex;align-items:center;justify-content:center;padding:12px;font-family:Cairo,system-ui,sans-serif;direction:rtl}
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
  `;
  function injectCSS() { if ($('soc-css')) return; const s = document.createElement('style'); s.id = 'soc-css'; s.textContent = CSS; document.head.appendChild(s); }
  function toast(msg) { const t = document.createElement('div'); t.className = 'soc-toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }
  SOC.toast = toast;

  // ---------------------------------------------------------------
  //  نافذة طلب رقم الهاتف (تُفتح عند أول تفاعل)
  // ---------------------------------------------------------------
  SOC.askPhone = function (opts) {
    opts = opts || {};
    return new Promise(resolve => {
      const ov = document.createElement('div'); ov.className = 'soc-ov';
      ov.innerHTML = `<div class="soc-sheet">
        <button class="x" type="button">✕</button>
        <h3>${esc(opts.title || '📱 أدخل رقمك')}</h3>
        <div style="font-size:12.5px;color:#9aa8a0;line-height:1.8;margin-bottom:8px">${esc(opts.note || 'نحتاج رقم هاتفك ليصلك إشعار فوري عند نشر جديد من المحلات التي تتابعها.')}</div>
        <label style="font-size:12px;color:#9aa8a0">الاسم (اختياري)</label>
        <input class="soc-field" id="socPName" maxlength="60" placeholder="اسمك" value="${esc(SOC.name())}">
        <label style="font-size:12px;color:#9aa8a0">رقم الهاتف *</label>
        <input class="soc-field" id="socPPhone" type="tel" inputmode="tel" maxlength="12" placeholder="05XXXXXXXX" style="direction:ltr;text-align:center">
        <div id="socPMsg" style="font-size:12.5px;color:#f87171;min-height:16px;margin-bottom:6px"></div>
        <button class="soc-prime" type="button" id="socPOk">✅ تأكيد</button>
      </div>`;
      document.body.appendChild(ov);
      const close = v => { ov.remove(); resolve(v); };
      ov.querySelector('.x').onclick = () => close(null);
      ov.addEventListener('click', e => { if (e.target === ov) close(null); });
      const go = () => {
        const ph = norm($('socPPhone').value.trim());
        if (!ph) { $('socPMsg').textContent = '❌ رقم غير صحيح — اكتب 05XXXXXXXX'; return; }
        SOC.set(ph, ($('socPName').value || '').trim());
        close(ph);
      };
      $('socPOk').onclick = go;
      $('socPPhone').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
      setTimeout(() => { const i = $('socPPhone'); if (i) i.focus(); }, 80);
    });
  };
  SOC.ensurePhone = function (opts) { const p = SOC.phone(); return p ? Promise.resolve(p) : SOC.askPhone(opts); };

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
    el.innerHTML = `<button type="button" class="soc-feed-btn" id="socFeedBtn">❤️ متابَعاتي <span>جديد المحلات التي أتابعها — منشورات وعروض وستوريات مرتّبة من الأحدث</span></button>`;
    $('socFeedBtn').onclick = () => SOC.openFeed();
  };
  SOC.openFeed = async function () {
    const phone = SOC.phone();
    const ov = document.createElement('div'); ov.className = 'soc-ov';
    ov.innerHTML = `<div class="soc-sheet"><button class="x" type="button">✕</button><h3>❤️ متابَعاتي</h3><div id="socFeedBody"><div class="soc-empty">⏳ جارٍ التحميل…</div></div></div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.querySelector('.x').onclick = close;
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    const body = ov.querySelector('#socFeedBody');
    if (!phone) { body.innerHTML = `<div class="soc-empty">❤️ اضغط ➕ متابعة على أي محل لتصلك منشوراته هنا فوراً.</div>`; return; }
    let d;
    try { d = await api('my/feed', { json: { phone } }); }
    catch (e) { body.innerHTML = `<div class="soc-empty">⚠️ ${esc(e.message)}</div>`; return; }
    const items = d.items || [];
    if (!items.length) { body.innerHTML = `<div class="soc-empty">لا جديد بعد من المحلات التي تتابعها — تابع المزيد من المحلات! ❤️</div>`; return; }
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
    el.insertAdjacentHTML('afterbegin', `<button type="button" class="soc-bell" id="socBellBtn" aria-label="الإشعارات">🔔<span class="bdg hide" id="socBellBdg">0</span></button>
      <div class="soc-drop hide" id="socDrop"><div class="soc-empty">🔔 لا إشعارات بعد</div></div>`);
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
      drop.querySelectorAll('[data-nk]').forEach(b => b.onclick = () => { SOC.markRead(); const u = b.dataset.nurl; if (b.dataset.nk === 'story') { $('socDrop').classList.add('hide'); SOC.openStory(null); } else { location.href = u || '/shops.html'; } });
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

  // ---------------------------------------------------------------
  //  الإقلاع التلقائي: يكشف عناصر التركيب في الصفحة
  // ---------------------------------------------------------------
  SOC.init = function () {
    injectCSS();
    const st = $('socStories'); if (st) SOC.mountStories(st);
    const bell = $('socBellMount'); if (bell) SOC.mountBell(bell);
    const feed = $('socFeedMount'); if (feed) SOC.mountFeed(feed);
    SOC.wire(document);
    window.addEventListener('soc-follow-change', () => { if (st) SOC.mountStories(st); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', SOC.init);
  else SOC.init();
})();
