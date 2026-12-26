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
  /* نافذة المحادثة */
  .soc-chat{width:100%;max-width:470px;height:min(88vh,640px);background:#0c1210;border:1px solid rgba(212,175,55,.35);border-radius:18px;display:flex;flex-direction:column;overflow:hidden;color:#f4f4f0}
  .soc-chat-top{display:flex;align-items:center;gap:9px;padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.08);background:#101613}
  .soc-chat-top .soc-u-av{width:40px;height:40px;font-size:18px}
  .soc-chat-nm{font-weight:800;font-size:14px;color:#f5d76e}
  .soc-chat-st{font-size:11px;color:#9aa8a0}
  .soc-chat-st.on{color:#22c55e;font-weight:800}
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
      drop.querySelectorAll('[data-nk]').forEach(b => b.onclick = () => {
        SOC.markRead();
        const k = b.dataset.nk, u = b.dataset.nurl || '', ref = b.dataset.nref || '';
        $('socDrop').classList.add('hide');
        if (k === 'story') { SOC.openStory(null); return; }
        // 👥 إشعارات منظومة الأصدقاء: طلب إضافة · قبول · رسالة خاصة
        if (k === 'friend_req' || k === 'friend_accept' || u === '#friends') { SOC.openFriends(); return; }
        if (k === 'friend_msg') { const other = threadOther(ref); if (other) { SOC.openChat(other); return; } SOC.openFriends(); return; }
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
  const userAvatarUrl = fid => fid ? ('/api/user-avatar?fid=' + encodeURIComponent(fid)) : '';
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
    paintUserBtn(); return PROFILE;
  };
  function userAvatarHTML(fid, fallback) { const u = userAvatarUrl(fid); return u ? `<img src="${esc(u)}" alt="" onerror="this.parentNode.textContent='${fallback || '👤'}'">` : (fallback || '👤'); }
  SOC.userAvatarHTML = userAvatarHTML;

  function paintUserBtn() {
    const b = $('socUserBtn'); if (!b) return;
    const fid = PROFILE && PROFILE.avatar_fid;
    b.innerHTML = fid ? userAvatarHTML(fid, '👤') : '👤';
  }
  function paintFriendsBadge(n) { const b = $('socFrBdg'); if (b) { b.textContent = n; b.classList.toggle('hide', !n); } }

  // 🧩 تركيب زرّي 👤 حسابي + 👥 تواصل الأصدقاء في الهيدر
  SOC.mountUser = function (el) {
    if (!el) return;
    el.innerHTML = `<button type="button" class="soc-ubtn" id="socUserBtn" title="👤 حسابي">👤</button>
      <button type="button" class="soc-ubtn" id="socFriendsBtn" title="👥 تواصل الأصدقاء">👥<span class="bdg hide" id="socFrBdg">0</span></button>`;
    $('socUserBtn').onclick = () => SOC.openProfile();
    $('socFriendsBtn').onclick = () => SOC.openFriends();
    SOC.loadProfile();
    SOC.refreshFriends();
  };

  // 👥 تحميل حالة الأصدقاء (قائمة الأصدقاء + الطلبات الواردة/الصادرة + المحظورون)
  SOC.refreshFriends = async function () {
    const ph = SOC.phone(); if (!ph) { FRIENDS = { friends: [], incoming: [], outgoing: [], blocked: [], online: 0, unread: 0 }; paintFriendsBadge(0); return FRIENDS; }
    try {
      const d = await api('friends?phone=' + encodeURIComponent(ph));
      FRIENDS = { friends: d.friends || [], incoming: d.incoming || [], outgoing: d.outgoing || [], blocked: d.blocked || [], online: d.online || 0, unread: d.unread || 0 };
      paintFriendsBadge((FRIENDS.incoming || []).length + (FRIENDS.unread || 0));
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
    const s = sheet('👤 حسابي', `
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:12px">
        <div class="soc-u-av" id="pfAv" style="width:74px;height:74px;font-size:34px">${userAvatarHTML(p.avatar_fid, '👤')}</div>
        <div style="flex:1">
          <label class="soc-mini" style="display:inline-block">📷 اختر صورة شخصية<input id="pfFile" type="file" accept="image/*" style="display:none"></label>
          ${p.avatar_fid ? '<button class="soc-mini no" type="button" id="pfDel" style="margin-right:6px">🗑️ حذف الصورة</button>' : ''}
          <div style="font-size:11.5px;color:#9aa8a0;margin-top:6px">تُعرض صورتك لأصدقائك فقط · رقمك <b style="color:#f5d76e">${esc(phone ? phone.slice(0, 2) + '••••' + phone.slice(-2) : '')}</b> مخفي عن الغرباء 🔒</div>
        </div>
      </div>
      <label style="font-size:12px;color:#9aa8a0">👤 الاسم الظاهر</label>
      <input class="soc-field" id="pfName" maxlength="60" placeholder="اسمك الظاهر للآخرين" value="${esc(p.name || SOC.name() || '')}">
      <label style="font-size:12px;color:#9aa8a0">📝 نبذة قصيرة (اختياري)</label>
      <input class="soc-field" id="pfBio" maxlength="200" placeholder="تعريف مختصر عنك" value="${esc(p.bio || '')}">
      <div id="pfMsg" style="font-size:12.5px;color:#f87171;min-height:16px;margin:4px 0"></div>
      <button class="soc-prime" type="button" id="pfSave">💾 حفظ الحساب</button>`);
    let removeAvatar = false, avatarFile = null;
    s.ov.querySelector('#pfFile').onchange = function () {
      const f = this.files && this.files[0]; if (!f) return; avatarFile = f; removeAvatar = false;
      const av = s.ov.querySelector('#pfAv'); av.innerHTML = '';
      const img = document.createElement('img'); img.src = URL.createObjectURL(f); av.appendChild(img);
    };
    const del = s.ov.querySelector('#pfDel');
    if (del) del.onclick = () => { removeAvatar = true; avatarFile = null; s.ov.querySelector('#pfAv').innerHTML = '👤'; del.remove(); };
    s.ov.querySelector('#pfSave').onclick = async () => {
      const name = (s.ov.querySelector('#pfName').value || '').trim();
      const bio = (s.ov.querySelector('#pfBio').value || '').trim();
      const msg = s.ov.querySelector('#pfMsg');
      if (name.length < 2) { msg.textContent = '❌ اكتب اسمك الظاهر'; return; }
      msg.textContent = '⏳ جارٍ الحفظ…';
      try {
        const fd = new FormData(); fd.append('phone', phone); fd.append('name', name); fd.append('bio', bio);
        if (avatarFile) fd.append('avatar', avatarFile);
        if (removeAvatar) fd.append('remove_avatar', '1');
        const d = await api('users/profile', { body: fd });
        PROFILE = d.profile || PROFILE; SOC.set(phone, name); paintUserBtn();
        toast('✅ تم حفظ حسابك بنجاح'); s.close();
      } catch (e) { msg.textContent = '⚠️ ' + (e.message || 'تعذّر الحفظ'); }
    };
  };

  // 👥 نافذة تواصل الأصدقاء: بحث + طلبات + شريط أونلاين + محظورون
  SOC.openFriends = async function () {
    const ph0 = SOC.phone();
    if (!ph0) { await SOC.ensurePhone({ title: '👥 تواصل الأصدقاء', note: 'أدخل رقمك للبحث عن أصدقائك وتبادل الرسائل داخل التطبيق بأمان.' }); }
    const phone = SOC.phone(); if (!phone) return;
    const s = sheet('👥 تواصل الأصدقاء', `<div id="frBody"><div class="soc-empty">⏳ جارٍ التحميل…</div></div>`);
    async function render() {
      await SOC.refreshFriends();
      const body = s.ov.querySelector('#frBody'); if (!body) return;
      const fr = FRIENDS.friends || [], inc = FRIENDS.incoming || [], out = FRIENDS.outgoing || [], bl = FRIENDS.blocked || [];
      const barHTML = fr.length ? fr.map(f => `<button class="soc-fr" type="button" data-fphone="${esc(f.phone)}" data-fname="${esc(f.name || '')}" data-ffid="${esc(f.avatar_fid || '')}">
          <div class="soc-fr-av">${userAvatarHTML(f.avatar_fid, '👤')}<span class="soc-fr-dot${f.online ? ' on' : ''}"></span>${f.unread ? `<span class="soc-fr-un">${f.unread}</span>` : ''}</div>
          <div class="soc-fr-name">${esc(f.name || 'صديق')}</div>
          <div class="soc-fr-onl">${f.online ? '🟢 أونلاين' : ''}</div>
        </button>`).join('') : '<div class="soc-empty" style="padding:8px">لا أصدقاء بعد — ابحث بالاسم وأرسل ➕ طلب إضافة.</div>';
      const incHTML = inc.length ? inc.map(r => userRow(r, `<button class="soc-mini ok" type="button" data-acc="${esc(r.phone)}">✅ قبول</button><button class="soc-mini no" type="button" data-rej="${esc(r.phone)}">❌ رفض</button><button class="soc-mini block" type="button" data-blk="${esc(r.phone)}">🚫 حظر</button>`)).join('') : '<div class="soc-empty" style="padding:8px">لا طلبات إضافة واردة.</div>';
      const outHTML = out.length ? out.map(r => userRow(r, `<span style="font-size:11.5px;color:#9aa8a0">⏳ بانتظار القبول</span><button class="soc-mini no" type="button" data-blk="${esc(r.phone)}">🚫 حظر</button>`)).join('') : '<div class="soc-empty" style="padding:8px">لا طلبات صادرة.</div>';
      const blHTML = bl.length ? bl.map(r => userRow(r, `<button class="soc-mini" type="button" data-ublk="${esc(r.phone)}">↩️ إلغاء الحظر</button>`)).join('') : '<div class="soc-empty" style="padding:8px">لا مستخدمين محظورين.</div>';
      body.innerHTML = `
        <div style="font-weight:800;color:#f5d76e;font-size:13px;margin-bottom:2px">🟢 الأصدقاء المتصلون الآن</div>
        <div class="soc-fr-bar">${barHTML}</div>
        <div class="soc-tabs">
          <button type="button" data-frtab="add" class="on">🔍 إضافة صديق</button>
          <button type="button" data-frtab="in">📥 الواردة${inc.length ? ' (' + inc.length + ')' : ''}</button>
          <button type="button" data-frtab="out">📤 الصادرة</button>
          <button type="button" data-frtab="blk">🚫 المحظورون</button>
        </div>
        <div data-frpane="add">
          <input class="soc-field" id="frQ" maxlength="60" placeholder="🔍 ابحث عن صديق بالاسم الظاهر…">
          <div id="frResults"></div>
        </div>
        <div data-frpane="in" class="hide">${incHTML}</div>
        <div data-frpane="out" class="hide">${outHTML}</div>
        <div data-frpane="blk" class="hide">${blHTML}</div>`;
      // تبويبات
      body.querySelectorAll('[data-frtab]').forEach(b => b.onclick = () => {
        body.querySelectorAll('[data-frtab]').forEach(x => x.classList.toggle('on', x === b));
        body.querySelectorAll('[data-frpane]').forEach(p => p.classList.toggle('hide', p.dataset.frpane !== b.dataset.frtab));
      });
      // فتح محادثة صديق
      body.querySelectorAll('.soc-fr').forEach(b => b.onclick = () => { s.close(); SOC.openChat(b.dataset.fphone); });
      // إجراءات الطلبات
      body.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => respond(b.dataset.acc, 'accept'));
      body.querySelectorAll('[data-rej]').forEach(b => b.onclick = () => respond(b.dataset.rej, 'reject'));
      body.querySelectorAll('[data-blk]').forEach(b => b.onclick = () => doBlock(b.dataset.blk, render));
      body.querySelectorAll('[data-ublk]').forEach(b => b.onclick = () => doUnblock(b.dataset.ublk, render));
      // بحث
      const q = body.querySelector('#frQ'); let tmr = null;
      q.oninput = () => { clearTimeout(tmr); tmr = setTimeout(doSearch, 350); };
    }
    async function doSearch() {
      const body = s.ov.querySelector('#frBody'); if (!body) return;
      const q = (body.querySelector('#frQ').value || '').trim();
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
          return userRow(u, act + `<button class="soc-mini" type="button" data-file="${esc(u.phone)}">👤 ملف</button>`);
        }).join('');
        res.querySelectorAll('[data-add]').forEach(b => b.onclick = () => sendReq(b.dataset.add, render));
        res.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => respond(b.dataset.acc, 'accept'));
        res.querySelectorAll('[data-chat]').forEach(b => b.onclick = () => { s.close(); SOC.openChat(b.dataset.chat); });
        res.querySelectorAll('[data-file]').forEach(b => b.onclick = () => SOC.openUserFile(b.dataset.file));
      } catch (e) { res.innerHTML = `<div class="soc-empty" style="padding:8px">⚠️ ${esc(e.message)}</div>`; }
    }
    async function sendReq(to, after) {
      try { const d = await api('friends/request', { json: { from_phone: phone, to_phone: to } }); toast(d.status === 'friends' ? '✅ أصبحتما صديقين' : '📨 أُرسل طلب الإضافة'); if (after) after(); }
      catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإرسال')); }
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

  // 👤 ملف مستخدم: صورة + حالة + أزرار الحماية (🚫 حظر · 🛡️ شكوى) + إضافة/محادثة
  SOC.openUserFile = async function (phone) {
    if (!phone) return;
    const me = SOC.phone();
    let u = null, rel = 'none';
    try { const d = await api('users/profile?phone=' + encodeURIComponent(phone)); u = d.profile || null; } catch (e) { }
    if (me) { try { const d = await api('friends/chat/messages?phone=' + encodeURIComponent(me) + '&with=' + encodeURIComponent(phone)); u = d.other || u; rel = d.rel || 'none'; } catch (e) { } }
    const nm = (u && u.name) || 'مستخدم';
    const s = sheet('👤 ملف المستخدم', `
      <div style="text-align:center;margin-bottom:10px">
        <div class="soc-u-av" style="width:80px;height:80px;font-size:38px;margin:0 auto">${userAvatarHTML(u && u.avatar_fid, '👤')}</div>
        <div style="font-weight:900;font-size:16px;color:#f5d76e;margin-top:8px">${esc(nm)} ${(u && u.online) ? '<span style="color:#22c55e;font-size:12px">🟢 أونلاين</span>' : ''}</div>
        <div style="font-size:12px;color:#9aa8a0;margin-top:2px">${esc((u && u.masked) || '')} 🔒</div>
        ${u && u.bio ? `<div style="font-size:12.5px;color:#cfe6dc;margin-top:8px">${esc(u.bio)}</div>` : ''}
      </div>
      <div class="soc-u-act" style="justify-content:center;margin-bottom:12px">
        ${rel === 'friends' ? `<button class="soc-mini ok" type="button" id="ufChat">💬 محادثة</button>` : rel === 'pending_out' ? '<span style="font-size:12px;color:#9aa8a0">⏳ طلب مُرسَل</span>' : rel === 'blocked' ? '<span style="font-size:12px;color:#fca5a5">🚫 محظور</span>' : `<button class="soc-mini" type="button" id="ufAdd">➕ إضافة صديق</button>`}
      </div>
      <div style="font-weight:800;color:#f5d76e;font-size:13px;margin-bottom:6px">🛡️ الحماية الفورية</div>
      <div class="soc-u-act">
        <button class="soc-mini block" type="button" id="ufBlock">🚫 حظر المستخدم</button>
        <button class="soc-mini no" type="button" id="ufReport">🛡️ إرسال شكوى للإدارة</button>
      </div>`);
    const c = s.ov.querySelector('#ufChat'); if (c) c.onclick = () => { s.close(); SOC.openChat(phone); };
    const a = s.ov.querySelector('#ufAdd'); if (a) a.onclick = async () => { try { const d = await api('friends/request', { json: { from_phone: me, to_phone: phone } }); toast(d.status === 'friends' ? '✅ أصبحتما صديقين' : '📨 أُرسل الطلب'); s.close(); } catch (e) { toast('⚠️ ' + e.message); } };
    s.ov.querySelector('#ufBlock').onclick = () => { s.close(); SOC.confirmBlock(phone, nm); };
    s.ov.querySelector('#ufReport').onclick = () => { s.close(); SOC.openReport(phone, nm); };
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
    const ov = document.createElement('div'); ov.className = 'soc-ov';
    ov.innerHTML = `<div class="soc-chat">
      <div class="soc-chat-top">
        <div class="soc-u-av" id="chAv">👤</div>
        <div><div class="soc-chat-nm" id="chNm">صديق</div><div class="soc-chat-st" id="chSt">⏳…</div></div>
        <div class="soc-chat-acts">
          <button class="soc-mini block" type="button" id="chBlock" title="حظر المستخدم">🚫</button>
          <button class="soc-mini no" type="button" id="chReport" title="إرسال شكوى للإدارة">🛡️</button>
          <button class="soc-mini" type="button" id="chClose" title="إغلاق">✕</button>
        </div>
      </div>
      <div class="soc-chat-body" id="chBody"><div class="soc-empty">⏳ جارٍ التحميل…</div></div>
      <div class="soc-chat-foot"><input id="chIn" maxlength="1000" placeholder="اكتب رسالتك…"><button type="button" id="chSend">➤</button></div>
    </div>`;
    document.body.appendChild(ov);
    const close = () => { if (chatPoll) { clearInterval(chatPoll); chatPoll = null; } ov.remove(); SOC.refreshFriends(); };
    ov.querySelector('#chClose').onclick = close;
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    ov.querySelector('#chBlock').onclick = () => { close(); SOC.confirmBlock(other, (head && head.name) || 'المستخدم'); };
    ov.querySelector('#chReport').onclick = () => SOC.openReport(other, (head && head.name) || 'المستخدم');
    let lastId = 0;
    const body = ov.querySelector('#chBody');
    function paintHead() {
      if (!head) return;
      ov.querySelector('#chAv').innerHTML = userAvatarHTML(head.avatar_fid, '👤');
      ov.querySelector('#chNm').textContent = head.name || 'صديق';
      const st = ov.querySelector('#chSt'); st.textContent = head.online ? '🟢 أونلاين' : '⚪ غير متصل'; st.classList.toggle('on', !!head.online);
    }
    function paintMsgs(list) {
      if (!list.length) { body.innerHTML = '<div class="soc-empty">💬 لا رسائل بعد — ابدأ المحادثة!</div>'; return; }
      body.innerHTML = list.map(m => `<div class="soc-msg ${m.mine ? 'me' : 'you'}">${esc(m.body)}<small>${m.mine ? 'أنا' : esc((head && head.name) || 'صديق')} · ${relTime(m.created_at)}</small></div>`).join('');
      body.scrollTop = body.scrollHeight;
    }
    async function load(initial) {
      try {
        const d = await api('friends/chat/messages?phone=' + encodeURIComponent(me) + '&with=' + encodeURIComponent(other));
        head = d.other || head;
        if (d.rel !== 'friends') { body.innerHTML = '<div class="soc-empty">🔒 المحادثة متاحة بين الأصدقاء المقبولين فقط.</div>'; return; }
        paintHead();
        const list = d.messages || [];
        const newest = list.length ? list[list.length - 1].id : 0;
        if (initial || newest !== lastId) { paintMsgs(list); lastId = newest; if (!initial && newest > 0) { /* تنبيه فوري */ toast('💬 رسالة جديدة من ' + ((head && head.name) || 'صديق')); } }
      } catch (e) { if (initial) body.innerHTML = `<div class="soc-empty">⚠️ ${esc(e.message)}</div>`; }
    }
    async function send() {
      const inp = ov.querySelector('#chIn'); const text = (inp.value || '').trim(); if (!text) return;
      inp.value = ''; inp.disabled = true;
      try { await api('friends/chat/send', { json: { from_phone: me, to_phone: other, from_name: SOC.name(), text } }); await load(true); }
      catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإرسال')); inp.value = text; }
      finally { inp.disabled = false; inp.focus(); }
    }
    ov.querySelector('#chSend').onclick = send;
    ov.querySelector('#chIn').addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
    await load(true);
    if (chatPoll) clearInterval(chatPoll);
    chatPoll = setInterval(() => { if (!document.body.contains(ov)) { clearInterval(chatPoll); chatPoll = null; return; } load(false); }, 6000);
  };


  // ---------------------------------------------------------------
  //  الإقلاع التلقائي: يكشف عناصر التركيب في الصفحة
  // ---------------------------------------------------------------
  SOC.init = function () {
    injectCSS();
    const st = $('socStories'); if (st) SOC.mountStories(st);
    const bell = $('socBellMount'); if (bell) SOC.mountBell(bell);
    const feed = $('socFeedMount'); if (feed) SOC.mountFeed(feed);
    const user = $('socUserMount'); if (user) SOC.mountUser(user);
    SOC.wire(document);
    window.addEventListener('soc-follow-change', () => { if (st) SOC.mountStories(st); });
    // 👥 منظومة التواصل: حضور 🟢 + مزامنة الأصدقاء دورياً إن كان المستخدم معرّفاً
    SOC.startPing();
    setInterval(() => { if (SOC.phone()) SOC.refreshFriends(); }, 60000);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', SOC.init);
  else SOC.init();
})();
