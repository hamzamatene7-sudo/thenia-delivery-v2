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
  const LS_P = 'th_cust_phone', LS_N = 'th_cust_name';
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
  .soc-ver{color:#22c55e;font-size:11px;font-weight:800}
  .soc-uname{font-size:11px;font-weight:800;color:#f5d76e;max-width:78px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1.1;text-align:center}
  .soc-th{cursor:pointer}
  .soc-th:hover{border-color:rgba(212,175,55,.45)}
  .soc-th-off{border-color:rgba(212,175,55,.6);background:linear-gradient(160deg,rgba(212,175,55,.12),rgba(255,255,255,.03));box-shadow:0 0 14px rgba(212,175,55,.22)}
  .soc-call{width:min(340px,92vw);background:linear-gradient(170deg,#16261e,#0a0f0d);border:1px solid rgba(212,175,55,.5);border-radius:24px;padding:26px 20px;text-align:center;color:#f4f4f0;box-shadow:0 24px 60px rgba(0,0,0,.6)}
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
  .soc-hall-btn{width:100%;margin:2px 0 8px;border:1px solid rgba(212,175,55,.5);background:linear-gradient(135deg,rgba(212,175,55,.22),rgba(212,175,55,.08));color:#f5d76e;border-radius:12px;padding:11px;font:inherit;font-weight:900;font-size:14px;cursor:pointer}
  /* ⏱️ مؤقّت الدور 15ث + 🤖 الروبوت البديل · 👑 جاكارو · 👁️ المشاهدة · ⭐ ملف اللاعب */
  .soc-turn-timer{font-weight:900;font-size:12.5px;color:#f5d76e;background:rgba(212,175,55,.12);border:1px solid rgba(212,175,55,.45);border-radius:999px;padding:4px 10px}
  .soc-jack{display:flex;flex-direction:column;gap:12px;width:100%;max-width:400px}
  .soc-jack .lane{border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:8px;background:rgba(255,255,255,.03)}
  .soc-jack .lane b{font-size:12.5px;color:#cfe6dc;display:block;margin-bottom:5px}
  .soc-jack .cells{display:grid;grid-template-columns:repeat(11,1fr);gap:3px}
  .soc-jack .jc{aspect-ratio:1;border:1px solid rgba(255,255,255,.1);border-radius:6px;display:flex;align-items:center;justify-content:center;font-size:11px;background:rgba(255,255,255,.03);min-width:0;overflow:hidden}
  .soc-jack .jc.fin{border-color:#d4af37;background:rgba(212,175,55,.18)}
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
  /* 🤝 ميثاق الاحترام */
  .soc-charter .t{font-size:15px;font-weight:900;color:#f5d76e;line-height:1.9;text-align:center}
  .soc-charter .b{margin-top:12px;font-size:13px;color:#e6efe9;line-height:1.9;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:12px}
  .soc-charter .ok{margin-top:12px;width:100%;border:0;border-radius:12px;padding:12px;background:linear-gradient(135deg,#d4af37,#b8912a);color:#161206;font:inherit;font-weight:900;font-size:15px;cursor:pointer}
  .soc-ev-shot{max-width:100%;border-radius:10px;border:1px solid #dbe3f2;margin-top:6px;cursor:zoom-in}
  .soc-vip-row{display:flex;align-items:center;gap:10px;padding:8px 4px;border-bottom:1px solid rgba(255,255,255,.08)}
  .soc-vip-row .rk{font-weight:900;color:#f5d76e;width:26px;text-align:center}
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
    try { localStorage.removeItem('th_cust_phone'); localStorage.removeItem('th_cust_name'); } catch (e) { }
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
        // 👑 إشعارات الحساب الرسمي والمكالمات ⇒ فتح مركز الرسائل
        if (u === '#messages' || k === 'official_msg' || k === 'official_welcome' || k === 'call') { SOC.openMessages(); return; }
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
    const off = !!(PROFILE && (PROFILE.official || PROFILE.verified));   // 👑 حساب المنصة الرسمي
    b.innerHTML = fid ? userAvatarHTML(fid, '👤') : (off ? '👑' : '👤');
    b.title = (PROFILE && PROFILE.name) ? ('👤 ' + PROFILE.name) : '👤 حسابي';
    const nm = $('socUserName');
    if (nm) {
      const name = (PROFILE && PROFILE.name) || SOC.name() || '';
      nm.textContent = name ? (off ? '👑 ' + name : name) : '';
      nm.classList.toggle('hide', !name);
    }
  }
  function paintFriendsBadge(n) { const b = $('socFrBdg'); if (b) { b.textContent = n; b.classList.toggle('hide', !n); } }

  // 🧩 تركيب زرّي 👤 حسابي + 👥 تواصل الأصدقاء في الهيدر
  SOC.mountUser = function (el) {
    if (!el) return;
    el.innerHTML = `<button type="button" class="soc-ubtn" id="socUserBtn" title="👤 حسابي">👤</button>
      <span class="soc-uname hide" id="socUserName"></span>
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
    let removeAvatar = false, avatarFile = null;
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
        if (removeAvatar) fd.append('remove_avatar', '1');
        const d = await api('users/profile', { body: fd });
        PROFILE = d.profile || PROFILE; SOC.set(phone, name); paintUserBtn();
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
          <div class="soc-fr-onl">${f.online ? '🟢 أونلاين' : ''}${f.playing ? '<span class="soc-live-badge" style="margin-right:2px">🎮 يلعب الآن</span>' : ''}</div>
        </button>`).join('') : '<div class="soc-empty" style="padding:8px">لا أصدقاء بعد — ابحث بالاسم وأرسل ➕ طلب إضافة.</div>';
      // 🎮 أصدقاء يلعبون الآن داخل Theniet Games + زرّ 👁️ مشاهدة اللعب الحيّة
      const playFr = fr.filter(f => f.playing);
      const liveHTML = playFr.length ? `<div style="font-weight:800;color:#f5d76e;font-size:13px;margin:10px 0 2px">🎮 أصدقاؤك يلعبون الآن</div>
        <div class="soc-live-row">` + playFr.map(f => {
        const g = GAMES[f.playing] || { icon: '🎮', name: 'لعبة' };
        return `<div class="soc-live-badge">🎮 <b>${esc(f.name || 'صديق')}</b> · ${g.icon} ${esc(g.name)}<button type="button" data-watch="${esc(f.phone)}" data-wgame="${esc(f.playing)}" data-wroom="${num0(f.room_no)}">👁️ شاهد اللعب</button></div>`;
      }).join('') + `</div>` : '';
      const incHTML = inc.length ? inc.map(r => userRow(r, `<button class="soc-mini ok" type="button" data-acc="${esc(r.phone)}">✅ قبول</button><button class="soc-mini no" type="button" data-rej="${esc(r.phone)}">❌ رفض</button><button class="soc-mini block" type="button" data-blk="${esc(r.phone)}">🚫 حظر</button>`)).join('') : '<div class="soc-empty" style="padding:8px">لا طلبات إضافة واردة.</div>';
      const outHTML = out.length ? out.map(r => userRow(r, `<span style="font-size:11.5px;color:#9aa8a0">⏳ بانتظار القبول</span><button class="soc-mini no" type="button" data-blk="${esc(r.phone)}">🚫 حظر</button>`)).join('') : '<div class="soc-empty" style="padding:8px">لا طلبات صادرة.</div>';
      const blHTML = bl.length ? bl.map(r => userRow(r, `<button class="soc-mini" type="button" data-ublk="${esc(r.phone)}">↩️ إلغاء الحظر</button>`)).join('') : '<div class="soc-empty" style="padding:8px">لا مستخدمين محظورين.</div>';
      body.innerHTML = `
        <div style="font-weight:800;color:#f5d76e;font-size:13px;margin-bottom:2px">🟢 الأصدقاء المتصلون الآن</div>
        <div class="soc-fr-bar">${barHTML}</div>
        ${liveHTML}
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
      // 👁️ مشاهدة صديق يلعب الآن (Spectator) — يدخل الغرفة كمشاهد ثم ينضمّ للجولة القادمة
      body.querySelectorAll('[data-watch]').forEach(b => b.onclick = () => { s.close(); SOC.spectateGame(b.dataset.wgame, num0(b.dataset.wroom)); });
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
    let gpHTML = '';                                     // ⭐🎮 بطاقة ملف اللاعب (نيفو + ربح/خسارة + 👑 أفضل 3 داعمين)
    try { gpHTML = gameProfileHTML(await fetchGameProfile(phone), me === phone); } catch (e) { }
    const s = sheet('👤 ملف المستخدم', `
      <div style="text-align:center;margin-bottom:10px">
        <div class="soc-u-av" style="width:80px;height:80px;font-size:38px;margin:0 auto">${userAvatarHTML(u && u.avatar_fid, '👤')}</div>
        <div style="font-weight:900;font-size:16px;color:#f5d76e;margin-top:8px">${esc(nm)} ${(u && u.online) ? '<span style="color:#22c55e;font-size:12px">🟢 أونلاين</span>' : ''}</div>
        <div style="font-size:12px;color:#9aa8a0;margin-top:2px">${esc((u && u.masked) || '')} 🔒</div>
        ${u && u.bio ? `<div style="font-size:12.5px;color:#cfe6dc;margin-top:8px">${esc(u.bio)}</div>` : ''}
      </div>
      <div class="soc-u-act" style="justify-content:center;margin-bottom:12px">
        ${rel === 'friends' ? `<button class="soc-mini ok" type="button" id="ufChat">💬 محادثة</button><button class="soc-mini ok" type="button" id="ufCall">📞 مكالمة</button>` : rel === 'pending_out' ? '<span style="font-size:12px;color:#9aa8a0">⏳ طلب مُرسَل</span>' : rel === 'blocked' ? '<span style="font-size:12px;color:#fca5a5">🚫 محظور</span>' : `<button class="soc-mini" type="button" id="ufAdd">➕ إضافة صديق</button>`}
      </div>
      <div style="font-weight:800;color:#f5d76e;font-size:13px;margin-bottom:6px">🛡️ الحماية الفورية</div>
      ${gpHTML}
      <div class="soc-u-act">
        <button class="soc-mini block" type="button" id="ufBlock">🚫 حظر المستخدم</button>
        <button class="soc-mini no" type="button" id="ufReport">🛡️ إرسال شكوى للإدارة</button>
      </div>`);
    bindGameProfile(s.ov, phone);
    const c = s.ov.querySelector('#ufChat'); if (c) c.onclick = () => { s.close(); SOC.openChat(phone); };
    const cl = s.ov.querySelector('#ufCall'); if (cl) cl.onclick = () => { s.close(); SOC.startCall(phone, { name: nm, avatar_fid: u && u.avatar_fid }); };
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
          <button class="soc-mini ok" type="button" id="chCall" title="📞 مكالمة صوتية مجانية">📞</button>
          <button class="soc-mini block" type="button" id="chBlock" title="حظر المستخدم">🚫</button>
          <button class="soc-mini no" type="button" id="chReport" title="إرسال شكوى للإدارة">🛡️</button>
          <button class="soc-mini" type="button" id="chClose" title="إغلاق">✕</button>
        </div>
      </div>
      <div class="soc-chat-body" id="chBody"><div class="soc-empty">⏳ جارٍ التحميل…</div></div>
      <div class="soc-chat-foot"><button type="button" id="chGames" title="🎮 العب مع صديقك">🎮</button><input id="chIn" maxlength="1000" placeholder="اكتب رسالتك…"><button type="button" id="chSend">➤</button></div>
    </div>`;
    document.body.appendChild(ov);
    const close = () => { if (chatPoll) { clearInterval(chatPoll); chatPoll = null; } ov.remove(); SOC.refreshFriends(); };
    ov.querySelector('#chClose').onclick = close;
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    ov.querySelector('#chBlock').onclick = () => { close(); SOC.confirmBlock(other, (head && head.name) || 'المستخدم'); };
    ov.querySelector('#chReport').onclick = () => SOC.openReport(other, (head && head.name) || 'المستخدم');
    ov.querySelector('#chCall').onclick = () => SOC.startCall(other, { name: (head && head.name) || 'مستخدم', avatar_fid: head && head.avatar_fid });
    if (isOfficialPhone(other)) ov.querySelector('#chCall').style.display = 'none';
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
      const who = m => m.mine ? 'أنا' : esc((head && head.name) || 'صديق');
      body.innerHTML = list.map(m => {
        const g = parseGame(m.body);
        if (g) {
          const G = GAMES[g.gid] || { icon: '🎮', name: g.gid };
          const title = g.kind === 'result' ? ('🏆 نتيجة ' + G.name) : ('🎮 دعوة للعب ' + G.name + ' معك الآن!');
          const sub = g.text ? `<div class="s">${esc(g.text)}</div>` : '';
          return `<div class="soc-gcard ${m.mine ? 'me' : 'you'}"><div class="t">${title}</div>${sub}<button class="play" type="button" data-gplay="${esc(g.gid)}">▶️ ابدأ اللعب الآن</button><div class="s">${who(m)} · ${relTime(m.created_at)}</div></div>`;
        }
        return `<div class="soc-msg ${m.mine ? 'me' : 'you'}">${esc(m.body)}<small>${who(m)} · ${relTime(m.created_at)}</small></div>`;
      }).join('');
      body.querySelectorAll('[data-gplay]').forEach(b => b.onclick = () => SOC.openGame(b.dataset.gplay));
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
    ov.querySelector('#chSend').onclick = send;
    ov.querySelector('#chGames').onclick = () => SOC.openHall();
    ov.querySelector('#chIn').addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
    await load(true);
    if (chatPoll) clearInterval(chatPoll);
    chatPoll = setInterval(() => { if (!document.body.contains(ov)) { clearInterval(chatPoll); chatPoll = null; return; } load(false); }, 6000);
  };

  // ===============================================================
  //  🎮 العب مع صديقك: قائمة الألعاب + بطاقة الدعوة + نافذة اللعب داخل التطبيق
  // ===============================================================
  const GAME_TAG = '🎮GAME|';
  const GAMES = {
    ludo: { icon: '🎲', name: 'لودو', note: 'سباق الزهر — من يصل أولاً يفوز' },
    pool: { icon: '🎱', name: '8 بول بلياردو', note: 'أسقط أكبر عدد من الكرات' },
    uno:  { icon: '🃏', name: 'أونو', note: 'تخلّص من أوراقك قبل صديقك' },
    jackaroo: { icon: '👑', name: 'جاكارو مجنونة', note: 'سباق التاج — أعِد قطعك الأربع إلى البيت أولاً' }
  };
  function gameTag(kind, gid, text) { return GAME_TAG + kind + '|' + gid + '|' + String(text || '').replace(/\|/g, '/').slice(0, 700); }
  function parseGame(body) {
    const s = String(body || '');
    if (s.slice(0, GAME_TAG.length) !== GAME_TAG) return null;
    const p = s.slice(GAME_TAG.length).split('|');
    const kind = p[0], gid = p[1], text = p.slice(2).join('|');
    if (!GAMES[gid]) return null;
    return { kind, gid, text };
  }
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
          gifts.map(x => { const c = (d.catalog && d.catalog[x.gift_key]) || {}; return `<span>${c.icon || '🎁'} ${esc(x.from_name)}</span>`; }).join('') + `</div>`;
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
    const s = sheet('🎮 صالة الألعاب', `<div class="soc-gpick">` +
      Object.keys(GAMES).map(k => `<button type="button" data-g="${k}"><b>${GAMES[k].icon}</b> ${GAMES[k].name}<small>${GAMES[k].note}</small></button>`).join('') +
      `</div><div style="font-size:11.5px;color:#9aa8a0;margin-top:10px">اختر لعبة: 🌐 ادخل غرفة عامة للعب مع لاعبين أونلاين متاحين الآن، أو 📩 أرسل دعوة لصديقك داخل المحادثة. 🎉</div>`);
    s.body.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { const gid = b.dataset.g; s.close(); SOC.gameModePick(gid); });
  };
  SOC.gamePick = SOC.openHall;   // 🔁 توافق مع أي نداء قديم للصالة
  // خياران واضحان لكل لعبة: 👥 غرفة خاصة (مع صديقك فقط) · 🌐 غرفة عامة (لاعبون أونلاين + 🤖 روبوت تلقائي)
  SOC.gameModePick = function (gid) {
    const G = GAMES[gid]; if (!G) return;
    const s = sheet(G.icon + ' ' + G.name, `<div class="soc-hall-pick">
      <button type="button" data-m="priv"><b>👥</b><span><strong>العب مع صديقك فقط (غرفة خاصة)</strong><small>أرسل دعوة مباشرة لصديقك داخل المحادثة لتلعبا معاً وحدكما 🔒</small></span></button>
      <button type="button" class="inv" data-m="pub"><b>🌐</b><span><strong>دخول غرفة عامة (لعب عام)</strong><small>انضمّ فوراً للاعبين الأونلاين — وإن لم يوجد أحد يلعب معك 🤖 روبوت تلقائياً</small></span></button>
    </div><div style="font-size:11.5px;color:#9aa8a0;margin-top:10px">يمكنك تبديل الغرفة في أي وقت بزرّ 🔄 تبديل الغرفة في الأعلى. 🎉</div>`);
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
        <b>${G.icon} ${G.name}</b><span id="gmRoom"></span>
        <span style="flex:1"></span>
        <button type="button" class="soc-gbtn" id="gmSwitch" title="🔄 الانتقال فوراً إلى غرفة عامة أخرى مختلفة">🔄 تبديل الغرفة</button>
        <button type="button" class="soc-gbtn" id="gmShare" title="🏆 إرسال نتيجة الفوز في المحادثة">🏆 مشاركة النتيجة</button>
        <button type="button" class="soc-gbtn" id="gmGift" title="🎁 صندوق الهدايا">🎁 هدية</button>
        <button type="button" class="soc-gbtn" id="gmReport" title="🛡️ تبليغ مع لقطة شاشة">🛡️ تبليغ</button>
        <button type="button" class="soc-gbtn no" id="gmExit" title="❌ العودة إلى المحادثة">❌ خروج</button>
      </div>
      <div class="soc-game-body" id="gmBody"></div>
      <div class="soc-game-foot" id="gmFoot"></div>
      <div class="soc-game-chat hide" id="gmChat">
        <div class="soc-gchat-log" id="gmLog"></div>
        <div class="soc-emojis" id="gmEmoji"><button type="button" data-e="😂">😂</button><button type="button" data-e="👏">👏</button><button type="button" data-e="🔥">🔥</button><button type="button" data-e="😎">😎</button></div>
        <div class="soc-gchat-row">
          <button type="button" id="gmMic" class="soc-mic-btn" title="🎙️ فتح / كتم المايك للتحدث مع لاعبي الغرفة">🎙️ فتح المايك</button>
          <input id="gmIn" maxlength="200" placeholder="💬 اكتب رسالة للاعبين...">
          <button type="button" id="gmSend">➤</button>
        </div>
      </div>
    </div>`;
    document.body.appendChild(ov);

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
      jb.type = 'button'; jb.className = 'soc-gbtn'; jb.id = 'gmJoinPlay'; jb.title = '🎮 اترك المشاهدة وانضمّ للّعب في الجولة القادمة';
      jb.textContent = '🎮 انضم للعب';
      jb.onclick = () => { close(); SOC.enterPublicRoom(gid, 0); };
      ov.querySelector('#gmSwitch').parentNode.insertBefore(jb, ov.querySelector('#gmSwitch'));
    }

    let poll = null, evPoll = null, autoJoined = false;
    const stopPoll = () => { if (poll) { clearInterval(poll); poll = null; } };
    const stopEvPoll = () => { if (evPoll) { clearInterval(evPoll); evPoll = null; } };
    const roomEl = ov.querySelector('#gmRoom');
    const paintRoom = () => {
      if (mode !== 'room') { roomEl.textContent = ''; return; }
      const opp = (net.players || []).filter(p => !p.me)[0];
      const tag = spectate ? '👁️ مشاهد' : (isPrivate ? '🔒 غرفة خاصة' : '🌐 غرفة');
      roomEl.innerHTML = `<span class="soc-room-st">${tag} #${net.room_no}${opp ? ' · ' + esc(opp.name || 'لاعب') + (opp.bot ? ' 🤖' : (opp.fresh ? ' 🟢' : ' ⚪')) : ' · ⏳ بانتظار خصم…'}</span>`;
    };

    // 💬 شريط الدردشة السفلي + 🎙️ المايك (يظهر في وضع الغرفة فقط)
    const chatEl = ov.querySelector('#gmChat'), logEl = ov.querySelector('#gmLog');
    const logAdd = html => { const d = document.createElement('div'); d.innerHTML = html; logEl.appendChild(d); logEl.scrollTop = logEl.scrollHeight; while (logEl.childElementCount > 60) logEl.removeChild(logEl.firstChild); };
    function floatEmoji(emo, name) {
      let layer = document.querySelector('.soc-float-layer');
      if (!layer) { layer = document.createElement('div'); layer.className = 'soc-float-layer'; document.body.appendChild(layer); }
      const el = document.createElement('div'); el.className = 'soc-float-emoji';
      el.style.left = (10 + Math.random() * 74) + '%';
      el.innerHTML = emo + '<span class="soc-float-name">' + esc(name || '') + '</span>';
      layer.appendChild(el); setTimeout(() => el.remove(), 2500);
    }
    const postEv = (kind, payload) => api('games/event', { json: { game: gid, phone: SOC.phone(), name: SOC.name(), room_no: net.room_no, kind: kind, payload: payload || '' } }).catch(() => { });

    // 🎙️ صوت الغرفة عبر WebRTC (يُطلب إذن الميكروفون عند الضغط فقط)
    let micStream = null, micPC = null, micOn = false, botTimer = null;
    const micBtn = ov.querySelector('#gmMic');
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
      try { micStream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
      catch (e) { toast('⚠️ تعذّر الوصول للميكروفون — اسمح بالإذن من المتصفح'); return; }
      micOn = true; micBtn.classList.add('on'); micBtn.classList.add('live'); micBtn.textContent = '🔇 كتم المايك';
      postEv('mic', 'on'); logAdd('<div class="sys">🎙️ فتحت المايك — تحدّث الآن مع اللاعبين</div>');
      await newMicPC(true);
    }
    function micDisable() {
      micOn = false; micBtn.classList.remove('on'); micBtn.classList.remove('live'); micBtn.textContent = '🎙️ فتح المايك';
      postEv('mic', 'off'); logAdd('<div class="sys">🔇 كتمت المايك</div>');
      try { if (micStream) micStream.getTracks().forEach(t => t.stop()); } catch (e) { }
      try { if (micPC) micPC.close(); } catch (e) { }
      micStream = null; micPC = null;
    }
    async function handleRtc(payload) {
      let m; try { m = JSON.parse(payload); } catch (e) { return; }
      if (!m || !m.t) return;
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
        else if (e.kind === 'rtc') { handleRtc(e.payload); }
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
      try { micDisable(); } catch (e) { }
      try { if (net._cleanup) net._cleanup(); } catch (e) { }
      try { if (GAMES._cleanup) { GAMES._cleanup(); GAMES._cleanup = null; } } catch (e) { }
      ov.remove();
    };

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
            net.players = d.players || []; paintRoom();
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
        }, 1800);
      };
      ov.querySelector('#gmSwitch').onclick = async () => {
        if (spectate) { close(); SOC.enterPublicRoom(gid, 0); return; }   // 👁️ المشاهد يترك المشاهدة ويلعب
        stopPoll(); stopEvPoll();
        try {
          const d = await gameNetSwitch(gid, net.room_no);
          net.room_no = d.room_no; net.seat = d.seat; net.rev = num0(d.rev); net.turn = num0(d.turn);
          net.state = d.state; net.players = d.players || [];
          paintRoom();
          if (net.onUpdate) net.onUpdate(d.state, net.seat, net.players);
          startPoll(); startEvPoll();
          toast('🔄 انتقلت إلى غرفة رقم ' + d.room_no + ' 🌐');
        } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر تبديل الغرفة')); startPoll(); startEvPoll(); }
      };
      paintRoom(); startPoll(); startEvPoll();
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
    ov.querySelector('#gmExit').onclick = () => { if (mode === 'room') { close(); gameNetLeave(gid); toast('❌ خرجت من الغرفة'); } else close(); };

    GAMES._result = null; GAMES._cleanup = null; GAMES._over = null;
    G.mount(ov.querySelector('#gmBody'), ov.querySelector('#gmFoot'), net);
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

  // 🎲 لودو — سباق الزهر (فردي: تمرير الجهاز · غرفة عامة: مزامنة دور اللاعب والنقاط عبر الشبكة)
  function mountLudo(body, foot, net) {
    const LEN = 29;                       // مسار من 30 خانة (0 → 29 النهاية 🏁)
    const local = net.mode !== 'room';
    const meSeat = num0(net.seat);
    const blank = { pos: [0, 0], turn: 0, last: 0, over: false };
    let S = (net.state && net.state.pos) ? Object.assign({}, blank, net.state) : blank;
    let botTimer = null;                  // 🤖 مؤقّت دور الروبوت التلقائي
    const guard = gameTurnGuard(net);     // ⏱️ 15ث + 🤖 الروبوت البديل عند الغفلة (وضع الغرفة)
    const baseIsBot = net.isBot;
    net.isBot = function (s) { return baseIsBot(s) || (!local && num0(s) === meSeat && guard.auto); };
    body.innerHTML = `<div class="soc-track" id="luTrack"></div><div style="text-align:center;margin-top:10px"><span class="soc-die" id="luDie">🎲</span></div>`;
    const track = body.querySelector('#luTrack'), die = body.querySelector('#luDie');
    const canAct = () => !S.over && (local || (S.turn === meSeat && !guard.auto));
    const who = s => local ? (s === 0 ? '🔴 أنت' : '🔵 صديقك') : (s === meSeat ? '🔴 أنت' : '🔵 الخصم');
    function paintTurnTimer() {
      const el = foot.querySelector('.soc-turn-timer'); if (!el) return;
      if (local || S.over) { el.style.display = 'none'; return; }
      el.style.display = '';
      if (guard.auto) el.textContent = '🤖 الروبوت يلعب مكانك…';
      else if (S.turn === meSeat) el.textContent = '⏱️ ' + (guard.left || 15) + ' ث';
      else el.textContent = '⏳ دور الخصم…';
    }
    function armGuard() {
      if (local || S.over || guard.auto || S.turn !== meSeat) return;
      guard.arm(foot, 15, () => { guard.auto = true; paintTurnTimer(); autoNow(); });
    }
    function autoNow() { if (!local && S && !S.over && S.turn === meSeat) doRoll(); }
    const onBack = () => { if (guard.auto) { guard.userActed(); paintTurnTimer(); armGuard(); } };
    body.addEventListener('pointerdown', onBack); foot.addEventListener('pointerdown', onBack);
    function draw() {
      track.innerHTML = Array.from({ length: 30 }, (_, i) => {
        const tok = S.pos[0] === i ? '🔴' : (S.pos[1] === i ? '🔵' : (i === 29 ? '🏁' : i));
        return `<div class="soc-cell${i === 29 ? ' fin' : ''}">${tok}</div>`;
      }).join('');
    }
    function paint() {
      if (S.over) {
        const w = local ? (S.pos[0] >= LEN ? '🔴 فزت أنت! 🎉' : '🔵 فاز صديقك! 🎉') : (S.turn === meSeat ? '🏆 فزت أنت! 🎉' : '😅 فاز الخصم!');
        foot.innerHTML = `<b style="color:#f5d76e;font-size:16px">${w}</b>` + (local ? '<button type="button" id="luAgain">🔁 لعبة جديدة</button>' : '') + '<span class="soc-turn-timer" style="display:none"></span>';
      } else {
        foot.innerHTML = `<span>الدور: <b>${who(S.turn)}</b>${S.last ? ' · الزهر: ' + S.last : ''}</span><button type="button" id="luRoll"${canAct() ? '' : ' disabled style="opacity:.45"'}>🎲 ارمِ الزهر</button><span class="soc-turn-timer"></span>`;
      }
      const rb = foot.querySelector('#luRoll'); if (rb) rb.onclick = roll;
      const ab = foot.querySelector('#luAgain'); if (ab) ab.onclick = () => { S = { pos: [0, 0], turn: 0, last: 0, over: false }; die.textContent = '🎲'; draw(); paint(); net.push(S, S.turn); };
      paintTurnTimer(); armGuard();
      botTurn();
    }
    function doRoll() {
      const d = 1 + Math.floor(Math.random() * 6);
      const pos = S.pos.slice(); pos[S.turn] = Math.min(LEN, pos[S.turn] + d);
      const over = pos[S.turn] >= LEN;
      const seat = S.turn;
      S = { pos: pos, turn: over ? S.turn : 1 - S.turn, last: d, over: over };
      die.textContent = '🎲 ' + d; draw(); paint(); net.push(S, S.turn);
      if (over && net.onEnd) net.onEnd(seat === meSeat);
    }
    function roll() {
      if (!canAct()) { toast(local ? 'انتهت اللعبة' : (guard.auto ? '🤖 الروبوت يلعب عنك الآن — المس الشاشة للعودة' : '⏳ ليس دورك')); return; }
      if (guard.auto) guard.userActed();
      doRoll();
    }
    // 🤖 الروبوت: يلعب دور الخصم الأونلاين، ويتولّى أيضاً مكانك إن غفلت 15 ثانية
    function botTurn() {
      if (local || S.over || net.spectate) return;
      if (!net.isBot || !net.isBot(S.turn)) return;
      clearTimeout(botTimer);
      botTimer = setTimeout(() => {
        if (!document.body.contains(body) || !S || S.over || !net.isBot(S.turn)) return;
        const d = 1 + Math.floor(Math.random() * 6);
        const pos = S.pos.slice(); pos[S.turn] = Math.min(LEN, pos[S.turn] + d);
        const over = pos[S.turn] >= LEN; const seat = S.turn;
        S = { pos: pos, turn: over ? S.turn : 1 - S.turn, last: d, over: over };
        die.textContent = '🎲 ' + d; draw(); paint(); net.push(S, S.turn);
        if (over && net.onEnd) net.onEnd(seat === meSeat);
      }, 1100);
    }
    GAMES._result = () => S.over ? (local ? (S.pos[0] >= LEN ? '🔴 فزت في لودو! 🎉' : '🔵 فاز صديقك في لودو') : (S.turn === meSeat ? '🏆 فزت في لودو! 🎉' : '😅 خسرت في لودو')) : 'لعبة لودو جارية…';
    GAMES._over = () => !!S.over;
    GAMES._cleanup = () => { clearTimeout(botTimer); botTimer = null; guard.clear(); };
    net.onUpdate = st => { if (st && st.pos) { S = Object.assign({}, blank, st); draw(); paint(); } };
    if (!local && meSeat === 0 && !net.state) net.push(S, S.turn);   // مهيّئ الحالة لخصمي
    draw(); paint();
  }

  // 🎱 8 بول بلياردو — فيزياء مبسّطة ودور لكل لاعب (فردي: تمرير الجهاز · غرفة عامة: مزامنة الكرات والدور)
  function mountPool(body, foot, net) {
    const W = 320, H = 470, R = 10, PR = 18, MAXV = 17, FRICTION = 0.986;
    const local = net.mode !== 'room';
    const meSeat = num0(net.seat);
    const guard = gameTurnGuard(net);     // ⏱️ 15ث + 🤖 الروبوت البديل عند الغفلة (وضع الغرفة)
    const baseIsBot = net.isBot;
    net.isBot = function (s) { return baseIsBot(s) || (!local && num0(s) === meSeat && guard.auto); };
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
    canvas.style.width = '100%'; canvas.style.maxWidth = '320px'; canvas.style.borderRadius = '14px'; canvas.style.background = '#0b3d2e'; canvas.style.touchAction = 'none';
    body.innerHTML = ''; body.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    const pockets = [[PR, PR], [W / 2, 6], [W - PR, PR], [PR, H - PR], [W / 2, H - 6], [W - PR, H - PR]];
    const COLS = ['#f5d76e', '#ef4444', '#3b82f6', '#22c55e', '#a855f7', '#f97316'];
    function initial() {
      const cue = { x: W / 2, y: H - 70, vx: 0, vy: 0, cue: true, in: false, c: '#f8f8f8' };
      const balls = [];
      for (let i = 0; i < 6; i++) {
        const ang = -Math.PI / 2 + (i - 2.5) * 0.30, dist = 10 + i * 20;
        balls.push({ x: W / 2 + Math.cos(ang) * dist * 1.35, y: H * 0.34 + Math.sin(ang) * dist * 0.5, vx: 0, vy: 0, cue: false, in: false, c: COLS[i] });
      }
      return { balls: [cue].concat(balls), potted: [0, 0], turn: 0, over: false };
    }
    let S = (net.state && net.state.balls) ? net.state : ((local || meSeat === 0) ? initial() : null);
    let aim = null, raf = null, shotBefore = 0, botT = null;
    const all = () => (S ? S.balls : []);
    const canAct = () => !!S && !S.over && (local || (S.turn === meSeat && !guard.auto));
    const who = s => local ? (s === 0 ? '🔴 أنت' : '🔵 صديقك') : (s === meSeat ? '🔴 أنت' : '🔵 الخصم');
    function paintTurnTimer() {
      const el = foot.querySelector('.soc-turn-timer'); if (!el) return;
      if (local || !S || S.over) { el.style.display = 'none'; return; }
      el.style.display = '';
      if (guard.auto) el.textContent = '🤖 الروبوت يلعب مكانك…';
      else if (S.turn === meSeat) el.textContent = '⏱️ ' + (guard.left || 15) + ' ث';
      else el.textContent = '⏳ دور الخصم…';
    }
    function armGuard() {
      if (local || !S || S.over || guard.auto || S.turn !== meSeat) return;
      guard.arm(foot, 15, () => { guard.auto = true; paintTurnTimer(); autoNow(); });
    }
    function autoNow() { if (!local && S && !S.over && S.turn === meSeat) botShot(true); }
    const onBack = () => { if (guard.auto) { guard.userActed(); paintTurnTimer(); armGuard(); } };
    body.addEventListener('pointerdown', onBack); foot.addEventListener('pointerdown', onBack);
    function step() {
      let moving = false;
      for (const b of all()) {
        if (b.in) continue;
        b.x += b.vx; b.y += b.vy; b.vx *= FRICTION; b.vy *= FRICTION;
        if (Math.abs(b.vx) < 0.04) b.vx = 0; if (Math.abs(b.vy) < 0.04) b.vy = 0;
        if (b.x < R) { b.x = R; b.vx = -b.vx; } if (b.x > W - R) { b.x = W - R; b.vx = -b.vx; }
        if (b.y < R) { b.y = R; b.vy = -b.vy; } if (b.y > H - R) { b.y = H - R; b.vy = -b.vy; }
        for (const p of pockets) { if (Math.hypot(b.x - p[0], b.y - p[1]) < PR) { if (b.cue) { b.x = W / 2; b.y = H - 70; b.vx = b.vy = 0; } else if (!b.in) { b.in = true; b.vx = b.vy = 0; } } }
        if (b.vx || b.vy) moving = true;
      }
      const act = all().filter(b => !b.in);
      for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {
        const a = act[i], b = act[j]; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d > 0 && d < 2 * R) {
          const nx = dx / d, ny = dy / d, ov = 2 * R - d;
          a.x -= nx * ov / 2; a.y -= ny * ov / 2; b.x += nx * ov / 2; b.y += ny * ov / 2;
          const p = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          if (p > 0) { a.vx -= p * nx; a.vy -= p * ny; b.vx += p * nx; b.vy += p * ny; moving = true; }
        }
      }
      return moving;
    }
    function render() {
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#0b3d2e'; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(245,215,110,.35)'; ctx.lineWidth = 2; ctx.strokeRect(4, 4, W - 8, H - 8);
      for (const p of pockets) { ctx.beginPath(); ctx.arc(p[0], p[1], PR, 0, 7); ctx.fillStyle = '#04120d'; ctx.fill(); }
      const cue = all()[0];
      if (aim && cue && !aim.over) {
        ctx.strokeStyle = 'rgba(245,215,110,.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cue.x, cue.y); ctx.lineTo(aim.x, aim.y); ctx.stroke();
        ctx.beginPath(); ctx.arc(aim.x, aim.y, 5, 0, 7); ctx.fillStyle = '#f5d76e'; ctx.fill();
      }
      for (const b of all()) { if (b.in) continue; ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, 7); ctx.fillStyle = b.c; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2; ctx.stroke(); }
    }
    const sunk = () => all().filter(b => !b.cue && b.in).length;
    function again() { S = initial(); aim = null; shotBefore = 0; paintFoot(); render(); net.push(S, S.turn); }
    function paintFoot() {
      if (!S) { foot.innerHTML = '<span>⏳ بانتظار بدء اللعبة…</span>'; return; }
      if (S.over) {
        const w = local ? (S.potted[0] >= S.potted[1] ? '🔴 فزت أنت! 🎉' : '🔵 فاز صديقك! 🎉') : (S.potted[meSeat] >= S.potted[1 - meSeat] ? '🏆 فزت أنت! 🎉' : '😅 فاز الخصم!');
        foot.innerHTML = `<b style="color:#f5d76e;font-size:16px">${w}</b>` + (local ? '<button type="button" id="plAgain" class="ghost">🔁 من جديد</button>' : '') + '<span class="soc-turn-timer" style="display:none"></span>';
      } else {
        const pTxt = local ? ('أسقطت: <b style="color:#f5d76e">' + S.potted[0] + '</b> · الخصم: ' + S.potted[1]) : ('أسقطت: <b style="color:#f5d76e">' + S.potted[meSeat] + '</b> · الخصم: ' + S.potted[1 - meSeat]);
        foot.innerHTML = `<span>الدور: <b>${who(S.turn)}</b> · ${pTxt}</span>` + (local ? '<button type="button" id="plAgain" class="ghost">🔁 من جديد</button>' : '') + '<span class="soc-turn-timer" style="display:none"></span>';
      }
      const ab = foot.querySelector('#plAgain'); if (ab) ab.onclick = again;
      paintTurnTimer(); armGuard();
    }
    function settle() {
      const after = sunk();
      const potted = S.potted.slice(); potted[S.turn] += Math.max(0, after - shotBefore);
      const over = after >= 6; const seat = S.turn;
      all().forEach(b => { b.vx = 0; b.vy = 0; });
      S = { balls: S.balls, potted: potted, turn: over ? S.turn : 1 - S.turn, over: over };
      paintFoot(); net.push(S, S.turn);
      if (over && net.onEnd) net.onEnd(seat === (local ? 0 : meSeat));
      botShot();
    }
    // 🤖 ضربة الروبوت التلقائية: يصوّب نحو إحدى الكرات (وتتولّى مكانك أيضاً عند الغفلة)
    function botShot(immediate) {
      if (local || net.spectate || !S || S.over || !net.isBot || !net.isBot(S.turn)) return;
      clearTimeout(botT);
      botT = setTimeout(() => {
        if (!document.body.contains(body) || !S || S.over || !net.isBot(S.turn) || raf) return;
        const cue = all()[0]; if (!cue) return;
        const targets = all().filter(b => !b.in && !b.cue && !b.bot);
        const pool0 = targets.length ? targets : all().filter(b => !b.in && !b.cue);
        const tgt = pool0[Math.floor(Math.random() * Math.min(pool0.length, 3))];
        let ang = tgt ? Math.atan2(tgt.y - cue.y, tgt.x - cue.x) : -Math.PI / 2;
        ang += (Math.random() - 0.5) * 0.34;
        const pw = MAXV * (0.72 + Math.random() * 0.28);
        shotBefore = sunk();
        cue.vx = Math.cos(ang) * pw; cue.vy = Math.sin(ang) * pw;
        raf = requestAnimationFrame(loop);
      }, immediate ? 350 : 1300);
    }
    function loop() { const m = step(); render(); if (m) raf = requestAnimationFrame(loop); else { raf = null; settle(); } }
    const pos = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
    canvas.addEventListener('pointerdown', e => { if (raf || !canAct()) return; const cue = all()[0]; if (!cue) return; const p = pos(e); aim = { x: p.x, y: p.y, over: false }; render(); });
    canvas.addEventListener('pointermove', e => { if (!aim || aim.over || raf) return; const p = pos(e); aim.x = p.x; aim.y = p.y; render(); });
    canvas.addEventListener('pointerup', e => {
      const cue = all()[0];
      if (!aim || raf || !cue) { aim = null; render(); return; }
      const dx = cue.x - aim.x, dy = cue.y - aim.y, d = Math.hypot(dx, dy);
      if (d > 8) { const pw = Math.min(1, d / 150) * MAXV; cue.vx = dx / d * pw; cue.vy = dy / d * pw; shotBefore = sunk(); raf = requestAnimationFrame(loop); }
      aim = null; render();
    });
    GAMES._result = () => { if (!S) return 'لعبة 8 بول'; const p0 = S.potted[0], p1 = S.potted[1]; return S.over ? (local ? ((p0 >= p1 ? '🔴 فزت' : '🔵 فاز صديقك') + ' في 8 بول: ' + p0 + ' - ' + p1 + ' 🎱') : ((S.potted[meSeat] >= S.potted[1 - meSeat] ? '🏆 فزت' : '😅 خسرت') + ' في 8 بول: ' + S.potted[meSeat] + ' - ' + S.potted[1 - meSeat] + ' 🎱')) : 'لعبة 8 بول جارية…'; };
    GAMES._over = () => !!(S && S.over);
    GAMES._cleanup = () => { if (raf) cancelAnimationFrame(raf); raf = null; clearTimeout(botT); guard.clear(); };
    net.onUpdate = st => { if (st && st.balls) { S = st; aim = null; paintFoot(); render(); } };
    if (!local && meSeat === 0 && !net.state) net.push(S, S.turn);   // مهيّئ الحالة لخصمي
    paintFoot(); render();
  }

  // 🃏 أونو — نسخة مبسّطة (فردي: تمرير الجهاز · غرفة عامة: مزامنة الأوراق والدور عبر الشبكة)
  function mountUno(body, foot, net) {
    const CMAP = { r: '#ef4444', y: '#eab308', g: '#22c55e', b: '#3b82f6', w: '#111827' };
    const NAME = { r: 'أحمر', y: 'أصفر', g: 'أخضر', b: 'أزرق', w: 'ملوّن' };
    const local = net.mode !== 'room';
    const meSeat = num0(net.seat);
    const guard = gameTurnGuard(net);     // ⏱️ 15ث + 🤖 الروبوت البديل عند الغفلة (وضع الغرفة)
    const baseIsBot = net.isBot;
    net.isBot = function (s) { return baseIsBot(s) || (!local && num0(s) === meSeat && guard.auto); };
    function deck() { const d = []; for (const c of ['r', 'y', 'g', 'b']) for (let n = 0; n <= 9; n++) d.push({ c, n }); d.push({ c: 'w', n: null }, { c: 'w', n: null }, { c: 'w', n: null }, { c: 'w', n: null }); return d; }
    function sh(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    function initGame() { const d = sh(deck()); const hands = [[], []]; for (let i = 0; i < 7; i++) { hands[0].push(d.pop()); hands[1].push(d.pop()); } let top = d.pop(); if (top.c === 'w') top = d.pop(); return { hands: hands, top: top, turn: 0, over: false }; }
    let S = (net.state && net.state.hands) ? net.state : null;
    let botT = null;                      // 🤖 مؤقّت دور الروبوت التلقائي
    const handSeat = () => local ? S.turn : meSeat;
    const canAct = () => !!S && !S.over && (local || (S.turn === meSeat && !guard.auto));
    const who = s => local ? (s === 0 ? '🔴 أنت' : '🔵 صديقك') : (s === meSeat ? '🔴 أنت' : '🔵 الخصم');
    const ok = c => c.c === 'w' || c.c === S.top.c || c.n === S.top.n;
    function paintTurnTimer() {
      const el = foot.querySelector('.soc-turn-timer'); if (!el) return;
      if (local || !S || S.over) { el.style.display = 'none'; return; }
      el.style.display = '';
      if (guard.auto) el.textContent = '🤖 الروبوت يلعب مكانك…';
      else if (S.turn === meSeat) el.textContent = '⏱️ ' + (guard.left || 15) + ' ث';
      else el.textContent = '⏳ دور الخصم…';
    }
    function armGuard() {
      if (local || !S || S.over || guard.auto || S.turn !== meSeat) return;
      guard.arm(foot, 15, () => { guard.auto = true; paintTurnTimer(); autoNow(); });
    }
    function autoNow() { if (!local && S && !S.over && S.turn === meSeat) botMove(true); }
    const onBack = () => { if (guard.auto) { guard.userActed(); paintTurnTimer(); armGuard(); } };
    body.addEventListener('pointerdown', onBack); foot.addEventListener('pointerdown', onBack);
    function card(c, dim) { return `<button type="button" class="${dim ? 'dim' : ''}" style="background:${CMAP[c.c]}" data-k="${c.c}|${c.n}">${c.c === 'w' ? '🌈' : c.n}</button>`; }
    function paint() {
      if (!S) { body.innerHTML = '<div class="soc-empty">⏳ بانتظار بدء اللعبة…</div>'; foot.innerHTML = ''; return; }
      const hs = handSeat(), me = S.hands[hs] || [];
      const disc = `<div class="discard" style="background:${CMAP[S.top.c]}">${S.top.c === 'w' ? '🌈' : S.top.n}</div>`;
      const oppInfo = local ? '' : `<div style="text-align:center;font-size:12px;color:#9aa8a0">أوراق الخصم: ${(S.hands[1 - meSeat] || []).length} 🂠</div>`;
      const locked = !canAct();
      body.innerHTML = `<div class="soc-uno">${disc}<div style="text-align:center;font-size:12.5px;color:#9aa8a0">البطاقة المطروحة: ${NAME[S.top.c]}${S.top.n != null ? ' ' + S.top.n : ''}</div>${oppInfo}<div class="hand" id="unoHand">${me.map(c => card(c, locked || !ok(c))).join('')}</div></div>`;
      body.querySelectorAll('#unoHand [data-k]').forEach(b => b.onclick = () => playCard(b));
      let footHTML = `<span>الدور: <b>${who(S.turn)}</b></span>`;
      if (S.over) footHTML = `<b style="color:#f5d76e;font-size:16px">${local ? (S.turn === 0 ? '🔴 فزت أنت! 🎉' : '🔵 فاز صديقك! 🎉') : (S.turn === meSeat ? '🏆 فزت أنت! 🎉' : '😅 فاز الخصم!')}</b>` + (local ? '<button type="button" id="unoAgain" class="ghost">🔁 لعبة جديدة</button>' : '');
      else { if (canAct()) footHTML += '<button type="button" id="unoDraw" class="ghost">🃏 اسحب بطاقة</button>'; if (local && S.turn === 1) footHTML += '<button type="button" id="unoP2">👀 أظهر أوراق 🔵</button>'; }
      foot.innerHTML = footHTML + '<span class="soc-turn-timer" style="display:none"></span>';
      const db = foot.querySelector('#unoDraw'); if (db) db.onclick = drawNew;
      const ab = foot.querySelector('#unoAgain'); if (ab) ab.onclick = () => { S = initGame(); paint(); net.push(S, S.turn); };
      const p2 = foot.querySelector('#unoP2'); if (p2) p2.onclick = () => { toast('🔵 أوراق صديقك: ' + (S.hands[1] || []).map(c => c.c === 'w' ? '🌈' : NAME[c.c] + ' ' + c.n).join(' ، ')); };
      paintTurnTimer(); armGuard();
      botMove();
    }
    function playCard(b) {
      if (!S || S.over) return;
      if (!canAct()) { toast('⏳ ليس دورك'); return; }
      const kv = b.dataset.k.split('|'); const cd = { c: kv[0], n: (kv[1] === '' || kv[1] === 'null') ? null : Number(kv[1]) };
      if (!ok(cd)) { toast('🔒 هذه البطاقة لا تطابق اللون أو الرقم'); return; }
      doPlay(cd);
    }
    function doPlay(cd) {
      if (!S || S.over) return;
      const hands = S.hands.map(h => h.slice());
      const idx = hands[S.turn].findIndex(x => x.c === cd.c && x.n === cd.n); if (idx < 0) return;
      hands[S.turn].splice(idx, 1);
      const over = !hands[S.turn].length; const seat = S.turn;
      S = { hands: hands, top: cd, turn: over ? S.turn : 1 - S.turn, over: over };
      paint(); net.push(S, S.turn);
      if (over && net.onEnd) net.onEnd(seat === (local ? 0 : meSeat));
    }
    function drawNew() {
      if (!S || S.over || !canAct()) { toast(local ? 'انتهت اللعبة' : '⏳ ليس دورك'); return; }
      doDraw();
    }
    function doDraw() {
      const hands = S.hands.map(h => h.slice());
      hands[S.turn].push({ c: ['r', 'y', 'g', 'b'][Math.floor(Math.random() * 4)], n: Math.floor(Math.random() * 10) });
      S = { hands: hands, top: S.top, turn: S.turn, over: false };
      paint(); net.push(S, S.turn);
    }
    // 🤖 الروبوت: يطابق بطاقة إن أمكن وإلا يسحب (ويتولّى مكانك أيضاً عند الغفلة)
    function botMove(immediate) {
      if (local || net.spectate || !S || S.over || !net.isBot || !net.isBot(S.turn)) return;
      clearTimeout(botT);
      botT = setTimeout(() => {
        if (!document.body.contains(body) || !S || S.over || !net.isBot(S.turn)) return;
        const hand = S.hands[S.turn] || [];
        const cd = hand.filter(c => ok(c))[0];
        if (cd) doPlay(cd); else doDraw();
      }, immediate ? 350 : 1100);
    }
    GAMES._result = () => { if (!S) return 'لعبة أونو'; return S.over ? (local ? (S.turn === 0 ? '🔴 فزت في أونو! 🃏' : '🔵 فاز صديقك في أونو!') : (S.turn === meSeat ? '🏆 فزت في أونو! 🃏' : '😅 خسرت في أونو')) : 'لعبة أونو جارية…'; };
    GAMES._over = () => !!(S && S.over);
    GAMES._cleanup = () => { clearTimeout(botT); botT = null; guard.clear(); };
    net.onUpdate = st => { if (st && st.hands) { S = st; paint(); } };
    if (!S && (local || meSeat === 0)) { S = initGame(); net.push(S, S.turn); }   // مهيّئ الحالة لخصمي
    paint();
  }

  // 👑 جاكارو مجنونة — سباق التاج: أعِد قطعك الأربع إلى البيت أولاً (فردي/غرفة + 🤖 + ⏱️15ث)
  function mountJackaroo(body, foot, net) {
    const FIN = 20, PIECES = 4;
    const local = net.mode !== 'room';
    const meSeat = num0(net.seat);
    const fresh = () => ({ p: [new Array(PIECES).fill(0), new Array(PIECES).fill(0)], turn: 0, last: 0, over: false });
    const blank = fresh();
    let S = (net.state && net.state.p) ? Object.assign(fresh(), net.state) : blank;
    let botT = null;
    const guard = gameTurnGuard(net);     // ⏱️ 15ث + 🤖 الروبوت البديل عند الغفلة (وضع الغرفة)
    const baseIsBot = net.isBot;
    net.isBot = function (s) { return baseIsBot(s) || (!local && num0(s) === meSeat && guard.auto); };
    body.innerHTML = `<div class="soc-jack" id="jkWrap"></div><div style="text-align:center;margin-top:8px"><span class="soc-die" id="jkDie">🎲</span></div>`;
    const wrap = body.querySelector('#jkWrap'), die = body.querySelector('#jkDie');
    const canAct = () => !S.over && (local || (S.turn === meSeat && !guard.auto));
    const who = s => local ? (s === 0 ? '🔴 أنت' : '🔵 صديقك') : (s === meSeat ? '🔴 أنت' : '🔵 الخصم');
    const laneName = s => who(s) + ' 👑';
    const done = s => S.p[s].every(x => x >= FIN);
    function paintTurnTimer() {
      const el = foot.querySelector('.soc-turn-timer'); if (!el) return;
      if (local || S.over) { el.style.display = 'none'; return; }
      el.style.display = '';
      if (guard.auto) el.textContent = '🤖 الروبوت يلعب مكانك…';
      else if (S.turn === meSeat) el.textContent = '⏱️ ' + (guard.left || 15) + ' ث';
      else el.textContent = '⏳ دور الخصم…';
    }
    function armGuard() {
      if (local || S.over || guard.auto || S.turn !== meSeat) return;
      guard.arm(foot, 15, () => { guard.auto = true; paintTurnTimer(); autoNow(); });
    }
    function autoNow() { if (!local && S && !S.over && S.turn === meSeat) doRoll(); }
    const onBack = () => { if (guard.auto) { guard.userActed(); paintTurnTimer(); armGuard(); } };
    body.addEventListener('pointerdown', onBack); foot.addEventListener('pointerdown', onBack);
    function draw() {
      wrap.innerHTML = [0, 1].map(s => {
        const cells = Array.from({ length: FIN + 1 }, (_, i) => {
          let n = 0; for (const pp of S.p[s]) if (Math.min(pp, FIN) === i) n++;
          const tok = !n ? '' : ((s === 0 ? '🔴' : '🔵') + (n > 1 ? n : ''));
          return `<div class="jc${i === FIN ? ' fin' : ''}">${tok}</div>`;
        }).join('');
        return `<div class="lane"><b>${laneName(s)}${done(s) ? ' ✅' : ''}</b><div class="cells">${cells}</div></div>`;
      }).join('');
    }
    function paint() {
      if (S.over) {
        const w = local ? (S.turn === 0 ? '🔴 فزت أنت! 🎉' : '🔵 فاز صديقك! 🎉') : (S.turn === meSeat ? '🏆 فزت أنت! 🎉' : '😅 فاز الخصم!');
        foot.innerHTML = `<b style="color:#f5d76e;font-size:16px">${w}</b>` + (local ? '<button type="button" id="jkAgain">🔁 لعبة جديدة</button>' : '') + '<span class="soc-turn-timer" style="display:none"></span>';
      } else {
        foot.innerHTML = `<span>الدور: <b>${who(S.turn)}</b>${S.last ? ' · الزهر: ' + S.last : ''}</span><button type="button" id="jkRoll"${canAct() ? '' : ' disabled style="opacity:.45"'}>🎲 ارمِ الزهر</button><span class="soc-turn-timer"></span>`;
      }
      const rb = foot.querySelector('#jkRoll'); if (rb) rb.onclick = roll;
      const ab = foot.querySelector('#jkAgain'); if (ab) ab.onclick = () => { S = fresh(); die.textContent = '🎲'; draw(); paint(); net.push(S, S.turn); };
      paintTurnTimer(); armGuard(); botTurn();
    }
    function advance(seat, d) {
      const ps = S.p[seat].slice();
      let idx = ps.findIndex(x => x < FIN); if (idx < 0) idx = 0;
      ps[idx] = Math.min(FIN, ps[idx] + d);
      const np = [S.p[0].slice(), S.p[1].slice()]; np[seat] = ps;
      const over = np[seat].every(x => x >= FIN);
      S = { p: np, turn: over ? seat : 1 - seat, last: d, over: over };
      return over;
    }
    function doRoll() {
      const d = 1 + Math.floor(Math.random() * 6); const seat = S.turn;
      const over = advance(seat, d);
      die.textContent = '🎲 ' + d; draw(); paint(); net.push(S, S.turn);
      if (over && net.onEnd) net.onEnd(seat === (local ? 0 : meSeat));
    }
    function roll() {
      if (!canAct()) { toast(local ? 'انتهت اللعبة' : (guard.auto ? '🤖 الروبوت يلعب عنك الآن — المس الشاشة للعودة' : '⏳ ليس دورك')); return; }
      if (guard.auto) guard.userActed();
      doRoll();
    }
    function botTurn() {
      if (local || S.over || net.spectate) return;
      if (!net.isBot || !net.isBot(S.turn)) return;
      clearTimeout(botT);
      botT = setTimeout(() => {
        if (!document.body.contains(body) || !S || S.over || !net.isBot(S.turn)) return;
        const d = 1 + Math.floor(Math.random() * 6); const seat = S.turn;
        const over = advance(seat, d);
        die.textContent = '🎲 ' + d; draw(); paint(); net.push(S, S.turn);
        if (over && net.onEnd) net.onEnd(seat === (local ? 0 : meSeat));
      }, 1100);
    }
    GAMES._result = () => S.over ? (local ? (S.turn === 0 ? '🔴 فزت في جاكارو مجنونة! 👑' : '🔵 فاز صديقك في جاكارو') : (S.turn === meSeat ? '🏆 فزت في جاكارو مجنونة! 👑' : '😅 خسرت في جاكارو')) : 'لعبة جاكارو جارية…';
    GAMES._over = () => !!S.over;
    GAMES._cleanup = () => { clearTimeout(botT); botT = null; guard.clear(); };
    net.onUpdate = st => { if (st && st.p) { S = Object.assign(fresh(), st); draw(); paint(); } };
    if (!local && meSeat === 0 && !net.state) net.push(S, S.turn);   // مهيّئ الحالة لخصمي
    draw(); paint();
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
  const GIFT_META = {
    rose:   { icon: '🌹', name: 'وردة فاخرة',            price: 50,    fx: 'rose' },
    heart:  { icon: '❤️', name: 'قلب متوهج',              price: 100,   fx: 'heart' },
    cedar:  { icon: '🌲', name: 'أرز المداد الثلجي',      price: 250,   fx: 'cedar' },
    coffee: { icon: '☕', name: 'فنجان قهوة ثنية الحد',   price: 500,   fx: 'coffee' },
    car:    { icon: '🏎️', name: 'سيارة رياضية ذهبية',     price: 2000,  fx: 'car' },
    lion:   { icon: '🦁', name: 'الأسد الملكي',           price: 5000,  fx: 'lion' },
    crown:  { icon: '👑', name: 'تاج ثنية الحد الأسطوري', price: 10000, fx: 'crown' }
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
    const s = sheet('🎁 صندوق الهدايا الـ7', `<div class="soc-gift-bal">💎 رصيدك: <b id="giftBal">${GEMS.jewels}</b> مجوهرة</div>
      <div class="soc-gift-grid">${Object.keys(GIFT_META).map(k => { const g = GIFT_META[k]; return `<button type="button" class="soc-gift-item" data-k="${k}"><b>${g.icon}</b><span>${g.name}</span><small>${g.price} 💎</small></button>`; }).join('')}</div>
      <div class="soc-gift-sign">👑 Theniet Go · توقيع matene</div>`);
    s.body.querySelectorAll('[data-k]').forEach(b => b.onclick = async () => {
      const k = b.dataset.k, g = GIFT_META[k];
      if (GEMS.jewels < g.price) { toast('💎 رصيدك لا يكفي — تحتاج ' + g.price + ' مجوهرة'); return; }
      b.disabled = true;
      try {
        const d = await api('gifts/send', { json: { from_phone: me, from_name: SOC.name(), to_phone: opts.to_phone || null, to_name: opts.to_name || null, gift_key: k, context: opts.context || 'chat', game: opts.game || null, room_no: opts.room_no || null } });
        GEMS.jewels = num0(d.jewels); const b2 = s.ov.querySelector('#giftBal'); if (b2) b2.textContent = GEMS.jewels;
        toast('🎁 أُهديت ' + g.name + ' ' + g.icon);
        if (typeof opts.onSent === 'function') { try { opts.onSent(k, g); } catch (e) { } }
        SOC.playGiftFx(k, SOC.name());
        s.close();
      } catch (e) { toast('⚠️ ' + (e.message || 'تعذّر الإهداء')); b.disabled = false; }
    });
  };
  // 🎬 تشغيل مؤثّر الهدية على كامل الشاشة (شعار Theniet Go 👑 + توقيع matene)
  SOC.playGiftFx = function (key, giverName) {
    const g = GIFT_META[key]; if (!g || !g.fx) return;
    const who = String(giverName || '').slice(0, 24);
    const sign = `<div class="brand">👑 Theniet Go</div><div class="sig">توقيع matene</div>`;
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
      layer.innerHTML = `<div class="box"><div class="em">🌲</div><div class="cap">${who ? esc(who) + ' أهداك أرز المداد الثلجي' : 'أرز المداد الثلجي'}</div>${sign}</div>`;
      document.body.appendChild(layer); cleanup(3400);
      for (let i = 0; i < 26; i++) { const r = document.createElement('div'); r.className = 'soc-fall'; r.textContent = '❄️'; r.style.left = (2 + Math.random() * 96) + '%'; r.style.animationDuration = (2.4 + Math.random() * 2) + 's'; r.style.animationDelay = (Math.random() * 0.9) + 's'; layer.appendChild(r); }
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
      <div class="soc-gift-sign">👑 Theniet Go · توقيع matene</div>`;
    s.body.querySelector('#wlGift').onclick = () => { s.close(); SOC.openGiftBox({ context: 'wallet' }); };
  };

  // ===============================================================
  //  💬 زرّ الرسائل (الصف الثاني) + ❤️ متابَعاتي (الصف الأول) + مركز الرسائل الموحّد
  // ===============================================================
  const isOfficialPhone = p => String(p || '') === '__theniet_go__';
  function paintMsgBadge(n) { const b = $('socMsgBdg'); if (b) { b.textContent = n; b.classList.toggle('hide', !n); } }
  function paintFollowBadge(n) { const b = $('socFwBdg'); if (b) { b.textContent = n; b.classList.toggle('hide', !n); } }

  SOC.mountMsg = function (el) {
    if (!el) return;
    el.innerHTML = `<button type="button" class="soc-ubtn" id="socMsgBtn" title="💬 الرسائل والمحادثات">💬<span class="bdg hide" id="socMsgBdg">0</span></button>`;
    $('socMsgBtn').onclick = () => SOC.openMessages();
  };
  SOC.mountFollow = function (el) {
    if (!el) return;
    el.innerHTML = `<button type="button" class="soc-ubtn" id="socFwBtn" title="❤️ متابَعاتي">❤️<span class="bdg hide" id="socFwBdg">0</span></button>`;
    $('socFwBtn').onclick = () => SOC.openFollowing();
  };
  SOC.refreshFollowCount = async function () {
    const ph = SOC.phone(); if (!ph) { paintFollowBadge(0); return 0; }
    try { const d = await api('my/follows', { json: { phone: ph } }); const n = d.count || (d.shops || []).length || 0; paintFollowBadge(n); return n; }
    catch (e) { return 0; }
  };

  // ❤️ متابَعاتي: قائمة سريعة بكل من يتابعه الزبون (محلات · كراء سيارات · أجرة/رحلات · حرفيون) للدخول لحسابه
  SOC.openFollowing = async function () {
    const phone = SOC.phone();
    const s = sheet('❤️ متابَعاتي', `<div id="socFwBody"><div class="soc-empty">⏳ جارٍ التحميل…</div></div>`);
    const body = s.ov.querySelector('#socFwBody'); if (!body) return;
    if (!phone) { body.innerHTML = '<div class="soc-empty">❤️ اضغط ➕ متابعة على أي محل أو مهني ليظهر هنا وتصل إليه فوراً.</div>'; return; }
    let d; try { d = await api('my/follows', { json: { phone } }); } catch (e) { body.innerHTML = `<div class="soc-empty">⚠️ ${esc(e.message)}</div>`; return; }
    const shops = d.shops || []; paintFollowBadge(d.count || shops.length);
    if (!shops.length) { body.innerHTML = '<div class="soc-empty">لا حسابات تتابعها بعد — تابع المحلات والكراء وسيارات الأجرة والحرفيين لتظهر هنا! ❤️</div>'; return; }
    const KIND = { shop: '🏪 محل', taxi: '🚕 كراء/أجرة', artisan: '🛠️ حرفي', clinic: '🩺 عيادة', est: '🏠 عقارات' };
    body.innerHTML = shops.map(sh => {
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
        return userRow(u, act + `<button class="soc-mini" type="button" data-file="${esc(u.phone)}">👤</button>`);
      }).join('');
      box.querySelectorAll('[data-add]').forEach(b => b.onclick = () => sendReq(b.dataset.add, loadDiscover));
      box.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => respond(b.dataset.acc, 'accept'));
      box.querySelectorAll('[data-chat]').forEach(b => b.onclick = () => { s.close(); SOC.openChat(b.dataset.chat); });
      box.querySelectorAll('[data-call]').forEach(b => b.onclick = () => { s.close(); SOC.startCall(b.dataset.call, { name: b.dataset.cname }); });
      box.querySelectorAll('[data-file]').forEach(b => b.onclick = () => SOC.openUserFile(b.dataset.file));
    }
    async function render() {
      let th = { threads: [] }, fr = {};
      try { th = await api('messages/threads?phone=' + encodeURIComponent(phone)); } catch (e) { }
      try { fr = await api('friends?phone=' + encodeURIComponent(phone)); } catch (e) { }
      const threads = th.threads || [], friends = fr.friends || [], inc = fr.incoming || [];
      paintMsgBadge(threads.reduce((n, x) => n + (x.unread || 0), 0) + inc.length);
      const frBar = friends.length ? friends.map(f => `<button class="soc-fr" type="button" data-thphone="${esc(f.phone)}">
          <div class="soc-fr-av">${userAvatarHTML(f.avatar_fid, '👤')}<span class="soc-fr-dot${f.online ? ' on' : ''}"></span>${f.unread ? `<span class="soc-fr-un">${f.unread}</span>` : ''}</div>
          <div class="soc-fr-name">${esc(f.name || 'صديق')}</div><div class="soc-fr-onl">${f.online ? '🟢' : ''}</div></button>`).join('')
        : '<div class="soc-empty" style="padding:8px">لا أصدقاء بعد — أضِفهم من «👥 زبائن ثنية الحد».</div>';
      const thRows = threads.map(t => {
        const o = t.other_info || {};
        const av = o.official ? '👑' : userAvatarHTML(o.avatar_fid, '👤');
        return `<div class="soc-u soc-th${o.official ? ' soc-th-off' : ''}" data-thphone="${esc(t.other)}">
          <div class="soc-u-av">${av}</div>
          <div class="soc-u-main"><div class="soc-u-nm">${esc(o.name || 'مستخدم')} ${o.official ? '<span class="soc-ver">✔️ موثّق</span>' : ''} ${(o.online && !o.official) ? '<span style="color:#22c55e;font-size:11px">🟢</span>' : ''} ${t.pinned ? '<span style="font-size:10px;color:#f5d76e">📌</span>' : ''}</div>
            <div class="soc-u-sub">${esc((t.last_mine ? 'أنت: ' : '') + (t.last_body || ''))}</div></div>
          <div class="soc-u-act">${t.unread ? `<span class="soc-fr-un" style="position:static">${t.unread}</span>` : ''}</div></div>`;
      }).join('');
      const incRows = inc.length ? inc.map(r => userRow(r, `<button class="soc-mini ok" type="button" data-acc="${esc(r.phone)}">✅ قبول</button><button class="soc-mini no" type="button" data-rej="${esc(r.phone)}">❌ رفض</button><button class="soc-mini block" type="button" data-blk="${esc(r.phone)}">🚫 حظر</button>`)).join('') : '<div class="soc-empty">لا طلبات إضافة واردة.</div>';
      body.innerHTML = `
        <div style="font-weight:800;color:#f5d76e;font-size:13px;margin-bottom:2px">🟢 الأصدقاء (المتصلون الآن أولاً)</div>
        <div class="soc-fr-bar">${frBar}</div>
        <button type="button" class="soc-hall-btn" id="msgHall">🎮 صالة الألعاب — لودو · 8 بول · أونو 🌐</button>
        <div class="soc-tabs">
          <button type="button" data-mtab="chats" class="on">💬 المحادثات</button>
          <button type="button" data-mtab="users">👥 زبائن ثنية الحد</button>
          <button type="button" data-mtab="req">📥 الطلبات${inc.length ? ' (' + inc.length + ')' : ''}</button>
        </div>
        <div data-mpane="chats">${thRows || '<div class="soc-empty">لا محادثات بعد — راسل الحساب الرسمي 👑 أو ابدأ مع صديق.</div>'}</div>
        <div data-mpane="users" class="hide"><input class="soc-field" id="msgUserQ" maxlength="60" placeholder="🔍 ابحث في زبائن ثنية الحد بالاسم…"><div id="msgUsers"><div class="soc-empty">⏳…</div></div></div>
        <div data-mpane="req" class="hide">${incRows}</div>`;
      body.querySelectorAll('[data-mtab]').forEach(b => b.onclick = () => {
        body.querySelectorAll('[data-mtab]').forEach(x => x.classList.toggle('on', x === b));
        body.querySelectorAll('[data-mpane]').forEach(p => p.classList.toggle('hide', p.dataset.mpane !== b.dataset.mtab));
        if (b.dataset.mtab === 'users') loadDiscover();
      });
      body.querySelectorAll('.soc-th').forEach(el => el.onclick = () => { s.close(); SOC.openChat(el.dataset.thphone); });
      body.querySelectorAll('.soc-fr').forEach(b => b.onclick = () => { s.close(); SOC.openChat(b.dataset.thphone); });
      const hallBtn = s.ov.querySelector('#msgHall'); if (hallBtn) hallBtn.onclick = () => { SOC._gameCtx = null; SOC.openHall(); };
      body.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => respond(b.dataset.acc, 'accept'));
      body.querySelectorAll('[data-rej]').forEach(b => b.onclick = () => respond(b.dataset.rej, 'reject'));
      body.querySelectorAll('[data-blk]').forEach(b => b.onclick = () => SOC.confirmBlock(b.dataset.blk, ''));
      const q = s.ov.querySelector('#msgUserQ'); if (q) { let tmr = null; q.oninput = () => { clearTimeout(tmr); tmr = setTimeout(loadDiscover, 250); }; }
    }
    render();
  };

  // ===============================================================
  //  📞 المكالمات الصوتية المجانية داخل التطبيق (WebRTC عبر إشارات D1) — بلا كشف أرقام الهواتف
  // ===============================================================
  const CALL_ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] };
  let CURCALL = null, CALL_CURSOR = 0, CALL_WATCH = null, CALL_POLL_FAST = null;
  const PEND_OFFER = {}, SEEN_RING = {};

  function callStatus(text, showCtrls) {
    const st = $('socCallSt'); if (st) st.textContent = text;
    if (!showCtrls || !CURCALL || !CURCALL.ov) return;
    const acts = CURCALL.ov.querySelector('#socCallActs'); if (!acts) return;
    if (!acts.querySelector('#ccMute')) {
      acts.insertAdjacentHTML('afterbegin', '<button class="soc-call-btn mute" id="ccMute" title="كتم المايك">🎤</button>');
      acts.querySelector('#ccMute').onclick = () => {
        const b = acts.querySelector('#ccMute'); const on = b.dataset.on !== '1';
        b.dataset.on = on ? '1' : '0';
        if (CURCALL && CURCALL.stream) CURCALL.stream.getAudioTracks().forEach(t => t.enabled = !on);
        b.classList.toggle('on', on); b.textContent = on ? '🔇' : '🎤';
      };
    }
    if (!acts.querySelector('#ccEnd')) {
      acts.insertAdjacentHTML('beforeend', '<button class="soc-call-btn end" id="ccEnd" title="إنهاء">❌</button>');
      acts.querySelector('#ccEnd').onclick = () => endCall(true);
    }
  }
  function callOverlay(name, avatarFid, statusText) {
    const ov = document.createElement('div'); ov.className = 'soc-ov';
    ov.innerHTML = `<div class="soc-call">
      <div class="soc-call-av">${avatarFid ? `<img src="${esc(userAvatarUrl(avatarFid))}" alt="">` : '👤'}</div>
      <div class="soc-call-nm">${esc(name || 'مستخدم')}</div>
      <div class="soc-call-st" id="socCallSt">${esc(statusText || '')}</div>
      <div class="soc-call-acts" id="socCallActs"></div></div>`;
    document.body.appendChild(ov); return ov;
  }
  function endCall(signal) {
    if (!CURCALL) return;
    const c = CURCALL; CURCALL = null;
    try { if (signal) { const me = SOC.phone(); api('calls/signal', { json: { call_id: c.id, from_phone: me || c.me, type: 'end' } }).catch(() => { }); } } catch (e) { }
    try { if (c.audio) c.audio.pause(); } catch (e) { }
    try { if (c.stream) c.stream.getTracks().forEach(t => t.stop()); } catch (e) { }
    try { if (c.pc) c.pc.close(); } catch (e) { }
    try { if (c.ov && c.ov.parentNode) c.ov.remove(); } catch (e) { }
    stopFastPoll();
  }
  function buildPC(me, callId) {
    const pc = new RTCPeerConnection(CALL_ICE);
    pc.onicecandidate = e => { if (e.candidate) api('calls/signal', { json: { call_id: callId, from_phone: me, type: 'ice', payload: JSON.stringify(e.candidate) } }).catch(() => { }); };
    pc.ontrack = e => { try { const a = new Audio(); a.srcObject = e.streams[0]; a.play().catch(() => { }); if (CURCALL) CURCALL.audio = a; } catch (err) { } };
    return pc;
  }
  function onSignal(sig, me) {
    const cid = sig.call_id, type = sig.type;
    if (!CURCALL || CURCALL.id !== cid) { if (type === 'offer') PEND_OFFER[cid] = sig.payload; return; }
    if (type === 'answer') {
      try { if (CURCALL.pc && !CURCALL.pc.currentRemoteDescription) { CURCALL.pc.setRemoteDescription(new RTCSessionDescription(JSON.parse(sig.payload))); callStatus('🟢 متصل — تكلم الآن', true); } } catch (e) { }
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
    const ov = callOverlay(inc.caller_name || 'مستخدم', null, '📞 مكالمة صوتية واردة…');
    const acts = ov.querySelector('#socCallActs');
    acts.innerHTML = `<button class="soc-call-btn acc" id="icAcc" title="ردّ">✅</button><button class="soc-call-btn end" id="icRej" title="رفض">❌</button>`;
    ov.querySelector('#icRej').onclick = () => { const me = SOC.phone(); api('calls/signal', { json: { call_id: inc.id, from_phone: me, type: 'reject' } }).catch(() => { }); try { ov.remove(); } catch (e) { } };
    ov.querySelector('#icAcc').onclick = async () => {
      const me = SOC.phone();
      acts.innerHTML = '<div class="soc-call-st">⏳ جارٍ الاتصال…</div>';
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const pc = buildPC(me, inc.id);
        stream.getTracks().forEach(t => pc.addTrack(t, stream));
        CURCALL = { id: inc.id, me, other: inc.caller_phone, ov, pc, stream, audio: null };
        const off = PEND_OFFER[inc.id];
        if (off) {
          await pc.setRemoteDescription(new RTCSessionDescription(JSON.parse(off)));
          const ans = await pc.createAnswer(); await pc.setLocalDescription(ans);
          await api('calls/signal', { json: { call_id: inc.id, from_phone: me, type: 'answer', payload: JSON.stringify(ans) } });
          callStatus('🟢 متصل — تكلم الآن', true);
        } else { callStatus('⏳ جارٍ الاتصال…', true); }
        startFastPoll();
      } catch (e) { toast('⚠️ تعذّر الرد على المكالمة'); try { ov.remove(); } catch (err) { } }
    };
  }
  SOC.startCall = async function (toPhone, opts) {
    opts = opts || {};
    const alias = opts.to_alias ? String(opts.to_alias).trim() : '';
    if (!alias && (!toPhone || isOfficialPhone(toPhone))) return;
    if (!SOC.phone()) { await SOC.ensurePhone({ title: '📞 مكالمة صوتية', note: 'أدخل رقمك لبدء مكالمة صوتية داخل التطبيق بأمان — دون كشف أرقام الهواتف.' }); }
    const me = SOC.phone(); if (!me) return;
    if (CURCALL) { toast('⚠️ هناك مكالمة جارية بالفعل'); return; }
    // 📞 مكالمة عبر الأصدقاء (to_phone) أو مكالمة سياقية عبر معرّف رمزي (to_alias) دون كشف أي رقم
    const payload = { from_phone: me, from_name: SOC.name(), context: opts.context || 'friend', ref_id: opts.ref_id || null };
    if (alias) payload.to_alias = alias; else payload.to_phone = toPhone;
    let r; try { r = await api('calls/start', { json: payload }); }
    catch (e) { toast('⚠️ ' + (e.message || 'تعذّر بدء المكالمة')); return; }
    const callId = r.call_id;
    const ov = callOverlay(opts.name || 'مستخدم', opts.avatar_fid, '📞 جارٍ الرنين…');
    ov.querySelector('#socCallActs').innerHTML = '<button class="soc-call-btn end" id="ccEnd" title="إنهاء">❌</button>';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const pc = buildPC(me, callId);
      stream.getTracks().forEach(t => pc.addTrack(t, stream));
      CURCALL = { id: callId, me, other: r.to || toPhone || alias, ov, pc, stream, audio: null };
      ov.querySelector('#ccEnd').onclick = () => endCall(true);
      const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
      await api('calls/signal', { json: { call_id: callId, from_phone: me, type: 'offer', payload: JSON.stringify(offer) } });
      startFastPoll();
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
  function startFastPoll() { if (CALL_POLL_FAST) return; CALL_POLL_FAST = setInterval(() => { if (!CURCALL) { stopFastPoll(); return; } callTick(); }, 1200); }
  function stopFastPoll() { if (CALL_POLL_FAST) { clearInterval(CALL_POLL_FAST); CALL_POLL_FAST = null; } }

  // ===============================================================
  //  🧱 جدار المنشورات: نشر (نص+صورة) + التحكم في التعليقات + التفاعلات الأربعة + 🔁 المشاركة
  // ===============================================================
  const REACT_KINDS = [
    { k: 'love', e: '❤️', t: 'قلب' }, { k: 'like', e: '👍', t: 'إعجاب' },
    { k: 'haha', e: '😂', t: 'ضحكة' }, { k: 'sad', e: '😢', t: 'بكاء' }
  ];
  const POLICY_LABEL = { all: '🌍 مفتوح للجميع', friends: '👥 للأصدقاء فقط', none: '🔒 ممنوع التعليق' };
  const postMedia = fid => fid ? ('/api/contact/media?fid=' + encodeURIComponent(fid)) : '';

  function reactBarHTML(p) {
    const bar = REACT_KINDS.map(r => {
      const on = p.my_reaction === r.k ? ' on' : '';
      const n = (p.reactions && p.reactions[r.k]) || 0;
      return `<button type="button" data-react="${r.k}" class="${on}" title="${r.t}">${r.e}<span class="n">${n}</span></button>`;
    }).join('');
    return bar
      + `<button type="button" data-cmtg>💬 تعليقات <span class="n">${p.comments || 0}</span></button>`
      + `<button type="button" data-share>🔁 مشاركة في حسابي</button>`;
  }
  function postHTML(p) {
    const img = p.photo ? `<img class="soc-post-img" src="${esc(postMedia(p.photo))}" alt="" onerror="this.remove()">` : '';
    const shared = p.shared_from_name ? `<div class="soc-shared"><div class="lbl">🔁 منشور مُشارَك من ${esc(p.shared_from_name)}</div></div>` : '';
    const del = p.mine ? '<button class="soc-mini no" type="button" data-del>🗑️ حذف</button>' : '';
    return `<div class="soc-post" data-pid="${p.id}">
      <div class="soc-post-top"><div class="soc-u-av">${userAvatarHTML(p.author_avatar, '👤')}</div>
        <div style="flex:1"><div class="soc-post-nm">${esc(p.author_name || 'مستخدم')}</div>
          <div class="soc-post-t">${relTime(p.created_at)} · ${POLICY_LABEL[p.comment_policy] || '🌍 مفتوح للجميع'}</div></div>${del}</div>
      ${p.body ? `<div class="soc-post-body">${esc(p.body)}</div>` : ''}
      ${img}${shared}
      <div class="soc-react">${reactBarHTML(p)}</div>
      <div class="soc-cmt hide" data-cmtbox><div data-cmtlist><div class="soc-empty" style="padding:6px">⏳…</div></div>
        <div class="soc-cmt-in hide" data-cmtform><input maxlength="600" placeholder="اكتب تعليقاً…"><button type="button">➤</button></div></div>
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
      // 💬 التعليقات
      const cmtG = card.querySelector('[data-cmtg]'), cmtBox = card.querySelector('[data-cmtbox]');
      const cmtList = card.querySelector('[data-cmtlist]'), cmtForm = card.querySelector('[data-cmtform]');
      if (cmtG) cmtG.onclick = async () => {
        const hidden = cmtBox.classList.toggle('hide');
        if (hidden) return;
        try {
          const d = await api('posts/comments?post_id=' + p.id + (SOC.phone() ? '&me=' + encodeURIComponent(SOC.phone()) : ''));
          const list = d.comments || [];
          cmtList.innerHTML = list.length ? list.map(c => `<div class="row"><div class="av">${userAvatarHTML(c.avatar_fid, '👤')}</div>
            <div><b>${esc(c.name || 'مستخدم')}</b> <span style="font-size:10.5px;color:#9aa8a0">${relTime(c.created_at)}</span><div>${esc(c.body)}</div></div></div>`).join('')
            : '<div class="soc-empty" style="padding:6px">لا تعليقات بعد — كن أول من يعلّق.</div>';
          cmtForm.classList.toggle('hide', !p.can_comment);
          if (!p.can_comment) cmtList.insertAdjacentHTML('beforeend', '<div style="font-size:12px;color:#9aa8a0;padding:6px">🔒 صاحب المنشور حدّد من يُسمح له بالتعليق على هذا المنشور.</div>');
        } catch (e) { cmtList.innerHTML = `<div class="soc-empty" style="padding:6px">⚠️ ${esc(e.message)}</div>`; }
      };
      if (cmtForm) {
        const inp = cmtForm.querySelector('input'), btn = cmtForm.querySelector('button');
        const submit = async () => {
          const text = (inp.value || '').trim(); if (!text) return;
          if (!SOC.phone()) { await SOC.askPhone({ title: '💬 تعليق', note: 'أدخل رقمك للتعليق على المنشور.' }); }
          const phone = SOC.phone(); if (!phone) return;
          btn.disabled = true;
          try {
            await api('posts/comment', { json: { post_id: p.id, phone, body: text } });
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
  }
  async function loadPosts(me, who) {
    const q = 'posts?' + (me ? 'me=' + encodeURIComponent(me) + '&' : '') + (who ? 'phone=' + encodeURIComponent(who) : '');
    const d = await api(q);
    return d.posts || [];
  }
  // 🧱 تركيب الجدار داخل عنصر (index.html: #socWallMount — ونحوه)، مع إمكانية منشورات مستخدم بعينه (data-user)
  SOC.mountWall = function (el) {
    if (!el) return;
    const who = el.dataset.user || null;
    el.innerHTML = `<div class="soc-st-head">🧱 جدار المنشورات <span>انشر · تفاعل · شارك مع مجتمع ثنية الحد</span></div>
      <div class="soc-post" id="socComposer" style="border-style:dashed">
        <textarea class="soc-field" id="socCompBody" maxlength="2000" rows="2" placeholder="بمَ تفكّر؟ اكتب منشوراً يظهر في حسابك وفي فضاء الأصدقاء…" style="resize:vertical"></textarea>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px">
          <label class="soc-mini">📷 صورة<input id="socCompImg" type="file" accept="image/*" style="display:none"></label>
          <span id="socCompImgName" style="font-size:11.5px;color:#9aa8a0"></span>
          <select class="soc-field" id="socCompPolicy" style="width:auto;flex:1;min-width:160px;padding:9px 10px">
            <option value="all">🌍 التعليق مفتوح للجميع</option>
            <option value="friends">👥 التعليق للأصدقاء فقط</option>
            <option value="none">🔒 ممنوع التعليق على الجميع</option>
          </select>
          <button class="soc-prime" type="button" id="socCompGo" style="width:auto;padding:10px 18px">📤 نشر</button>
        </div>
        <div id="socCompMsg" style="font-size:12.5px;color:#f87171;min-height:16px;margin-top:6px"></div>
      </div>
      <div id="socWallList"><div class="soc-empty">⏳ جارٍ تحميل المنشورات…</div></div>`;
    let imgFile = null;
    const imgInput = el.querySelector('#socCompImg');
    imgInput.onchange = function () {
      const f = this.files && this.files[0]; imgFile = f || null;
      el.querySelector('#socCompImgName').textContent = f ? ('📎 ' + f.name.slice(0, 26)) : '';
    };
    const listEl = el.querySelector('#socWallList');
    async function refresh() {
      const me = SOC.phone();
      listEl.innerHTML = '<div class="soc-empty">⏳ جارٍ التحميل…</div>';
      let posts = [];
      try { posts = await loadPosts(me, who); } catch (e) { listEl.innerHTML = `<div class="soc-empty">⚠️ ${esc(e.message)}</div>`; return; }
      if (!posts.length) { listEl.innerHTML = '<div class="soc-empty">لا منشورات بعد — كن أول من ينشر على جدار ثنية الحد! 🧱</div>'; return; }
      listEl.innerHTML = posts.map(postHTML).join('');
      wirePosts(listEl, me, posts, refresh);
    }
    el.querySelector('#socCompGo').onclick = async () => {
      const bodyEl = el.querySelector('#socCompBody'), msg = el.querySelector('#socCompMsg');
      const text = (bodyEl.value || '').trim();
      if (!text && !imgFile) { msg.textContent = '❌ اكتب نصّاً أو أضف صورة'; return; }
      if (!SOC.phone()) { await SOC.askPhone({ title: '📤 نشر منشور', note: 'أدخل رقمك لإنشاء منشورك على جدار ثنية الحد.' }); }
      const phone = SOC.phone(); if (!phone) return;
      const btn = el.querySelector('#socCompGo'); btn.disabled = true; btn.textContent = '⏳…'; msg.textContent = '';
      try {
        const fd = new FormData();
        fd.append('phone', phone); fd.append('body', text);
        fd.append('comment_policy', el.querySelector('#socCompPolicy').value);
        if (imgFile) fd.append('photo', imgFile);
        await api('posts/create', { body: fd });
        bodyEl.value = ''; imgFile = null; imgInput.value = ''; el.querySelector('#socCompImgName').textContent = '';
        toast('✅ تم نشر منشورك'); refresh();
      } catch (e) { msg.textContent = '⚠️ ' + (e.message || 'تعذّر النشر'); }
      finally { btn.disabled = false; btn.textContent = '📤 نشر'; }
    };
    refresh();
  };
  SOC.openWall = function (who, title) {
    const s = sheet(title || '🧱 جدار المنشورات', '<div id="socWallModal"></div>');
    const mount = s.body.querySelector('#socWallModal');
    if (who) mount.dataset.user = who;
    SOC.mountWall(mount);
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
    const st = $('socStories'); if (st) SOC.mountStories(st);
    const bell = $('socBellMount'); if (bell) SOC.mountBell(bell);
    const feed = $('socFeedMount'); if (feed) SOC.mountFeed(feed);
    const user = $('socUserMount'); if (user) SOC.mountUser(user);
    // 💬 الرسائل والمحادثات (السطر الثاني وسط الشاشة) + ❤️ متابَعاتي (بجانب السلة)
    const msg = $('socMsgMount'); if (msg) SOC.mountMsg(msg);
    const fw = $('socFollowMount'); if (fw) SOC.mountFollow(fw);
    // 🧱 جدار المنشورات (فضاء الأصدقاء/الزبائن)
    const wall = $('socWallMount'); if (wall) SOC.mountWall(wall);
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
    setInterval(() => { if (SOC.phone()) SOC.refreshFriends(); }, 60000);
    setInterval(() => { if (SOC.phone()) SOC.refreshFollowCount(); }, 120000);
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
