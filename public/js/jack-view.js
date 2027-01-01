/* عرض طاولة جاكارو: لوح خشبي مربع وحلزونات ذهبية */
window.createJackView = function (V, X) {
  const B = window.JackBoard, S = B.S, C0 = B.C0, E = X.ENG.G.jackaroo, M = X.makeMover();
  const COLS = X.COLS, circ = X.circ, rg = X.rg, lg = X.lg, layer = X.layer, drawCard = X.drawCard, TAU = Math.PI * 2;
  let rot = 0, bg = null, hits = [], board = null, flash = null;
  function slotOf(s, i) { return s.n === 2 ? i * 2 : [0, 1, 3, 2].indexOf(s.c[i]); }
  function pos(s, i, m, p) {
    const slot = slotOf(s, i);
    if (p < 0) return B.base(slot, m, rot);
    if (p <= E.ENT) return B.hole(E.abs(s, i, p), E.TR, rot);
    return B.home(slot, p - E.ENT, rot);
  }
  function rrect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function hole(c, x, y, col, glow) {
    if (glow) { circ(c, x, y, 15); c.strokeStyle = glow; c.lineWidth = 3.4; c.shadowColor = glow; c.shadowBlur = 14; c.stroke(); c.shadowBlur = 0; }
    circ(c, x, y + 1.1, 8.2); c.fillStyle = 'rgba(255,230,190,.22)'; c.fill();
    circ(c, x, y, 7.6); c.fillStyle = rg(c, x, y + 3, 1, x, y, 8.4, '#6a3414', '#1c0c05'); c.fill();
    if (col) { c.strokeStyle = col; c.lineWidth = 2.4; c.stroke(); }
  }
  function swirl(c, x, y) {
    c.save(); c.translate(x, y);
    c.shadowColor = '#ffb020'; c.shadowBlur = 12;
    const g = c.createLinearGradient(-16, -16, 16, 16);
    g.addColorStop(0, '#fff4b8'); g.addColorStop(0.45, '#f0b429'); g.addColorStop(1, '#b86a08');
    c.strokeStyle = g; c.lineWidth = 3.3; c.lineCap = 'round';
    c.beginPath();
    for (let a = 0; a < 17; a += 0.24) { const r = 1.6 + a * 0.92; const px = Math.cos(a) * r, py = Math.sin(a) * r; if (a === 0) c.moveTo(px, py); else c.lineTo(px, py); }
    c.stroke();
    c.shadowBlur = 0; c.strokeStyle = 'rgba(255,248,210,.7)'; c.lineWidth = 1.2; c.stroke();
    c.restore();
  }
  function paint(c) {
    const s = board;
    rrect(c, 28, 28, 584, 584, 42);
    c.fillStyle = lg(c, 40, 40, 600, 600, '#8a4a1c', '#4a220c', '#6a3414'); c.fill();
    c.save(); rrect(c, 42, 42, 556, 556, 32); c.clip();
    c.fillStyle = rg(c, 250, 220, 20, C0, C0, 360, '#f0d2a0', '#d7ae72', '#c48945'); c.fill();
    let seed = 11; const rn = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 64; i++) { const y = 48 + rn() * 544; c.strokeStyle = 'rgba(90,46,12,' + (0.05 + rn() * 0.08) + ')'; c.lineWidth = 1 + rn() * 2; c.beginPath(); c.moveTo(46, y); c.bezierCurveTo(200, y + rn() * 22 - 11, 440, y + rn() * 22 - 11, 594, y); c.stroke(); }
    c.restore();
    rrect(c, 42, 42, 556, 556, 32); c.strokeStyle = '#f0d7a2'; c.lineWidth = 5; c.stroke();
    rrect(c, 248, 248, 144, 144, 18); c.fillStyle = rg(c, C0 - 10, C0 - 12, 4, C0, C0, 90, '#f6e2bc', '#c99555'); c.fill();
    rrect(c, 248, 248, 144, 144, 18); c.strokeStyle = 'rgba(90,40,10,.35)'; c.lineWidth = 3; c.stroke();
    if (!s) return;
    for (let slot = 0; slot < 4; slot++) {
      const inn = B.hole(slot * 16 + 5, E.TR, rot), out = B.hole(slot * 16 + 11, E.TR, rot);
      const mx = (inn[0] + out[0]) / 2, my = (inn[1] + out[1]) / 2;
      const ix = C0 + (mx - C0) * 0.78, iy = C0 + (my - C0) * 0.78;
      c.save(); c.strokeStyle = 'rgba(255,255,255,.92)'; c.lineWidth = 2.8; c.setLineDash([6, 5]);
      c.beginPath(); c.moveTo(inn[0], inn[1]); c.quadraticCurveTo(ix, iy, out[0], out[1]); c.stroke(); c.restore();
      swirl(c, ix, iy);
      const angIn = Math.atan2(iy - inn[1], ix - inn[0]);
      c.save(); c.translate(inn[0] + Math.cos(angIn) * 22, inn[1] + Math.sin(angIn) * 22); c.rotate(angIn);
      c.fillStyle = '#fff6c2'; c.strokeStyle = '#7a3e06'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(16, 0); c.lineTo(-8, -10); c.lineTo(-8, 10); c.closePath(); c.fill(); c.stroke();
      c.restore();
      const ang = Math.atan2(out[1] - iy, out[0] - ix);
      c.save(); c.translate(out[0] + Math.cos(ang) * 20, out[1] + Math.sin(ang) * 20); c.rotate(ang);
      c.fillStyle = '#ffe08a'; c.strokeStyle = '#7a3e06'; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(12, 0); c.lineTo(-6, -8); c.lineTo(-6, 8); c.closePath(); c.fill(); c.stroke();
      c.restore();
    }
    const owner = [];
    for (let i = 0; i < s.n; i++) owner[slotOf(s, i)] = s.c[i];
    for (let a = 0; a < E.TR; a++) {
      const q = B.hole(a, E.TR, rot), start = a % 16 === 0, spin = a % 16 === 5;
      const slot = Math.floor(a / 16);
      const exit = a % 16 === 11;
      const col = start && owner[slot] != null ? COLS[owner[slot]][1] : (spin || exit ? '#f0b429' : null);
      hole(c, q[0], q[1], col, (start && col) || spin || exit ? (col || '#f0b429') : null);
    }
    for (let i = 0; i < s.n; i++) {
      const slot = slotOf(s, i), C = COLS[s.c[i]];
      for (let m = 0; m < 4; m++) { const q = B.base(slot, m, rot); hole(c, q[0], q[1], C[0]); }
      for (let h = 1; h <= 4; h++) { const q = B.home(slot, h, rot); hole(c, q[0], q[1], C[1]); }
    }
  }
  function marble(c, x, y, k, lift) {
    const C = COLS[k], r = 12.2; y -= lift;
    circ(c, x + 2.4, y + 3.6 + lift, r); c.fillStyle = 'rgba(0,0,0,.38)'; c.fill();
    circ(c, x, y, r); c.fillStyle = rg(c, x - 4, y - 5, 1, x, y, r * 1.15, C[0], C[1], C[2]); c.fill();
    c.fillStyle = 'rgba(255,255,255,.95)'; c.beginPath(); c.ellipse(x - 4, y - 5, 4.4, 2.6, -.6, 0, TAU); c.fill();
  }
  return {
    size: () => [S, S],
    reset(s) {
      board = s;
      const start = E.abs(s, Math.max(0, V.seat), 0);
      rot = (start / E.TR) * Math.PI * 2;
      bg = null; M.clear();
    },
    resize() { bg = null; },
    event(s, e) {
      board = s; X.SFX.card(); let d = 0;
      for (const mv of e.mv || []) {
        const i = mv[0], m = mv[1], f = mv[2], t = mv[3], st = mv[4], boost = mv[5];
        const pts = [pos(s, i, m, f)];
        if (!st) pts.push(pos(s, i, m, t));
        else {
          for (let x = 1, r = f; x <= Math.abs(st); x++) { r = st < 0 ? (r - 1 + E.TR) % E.TR : r + 1; pts.push(pos(s, i, m, r > E.END ? E.END : r)); }
          if (boost) {
            const inn = pts[pts.length - 1], out = pos(s, i, m, t);
            const mx = (inn[0] + out[0]) / 2, my = (inn[1] + out[1]) / 2;
            const ix = C0 + (mx - C0) * 0.78, iy = C0 + (my - C0) * 0.78;
            for (let u = 1; u <= 7; u++) {
              const k = u / 7, o = 1 - k;
              pts.push([o * o * inn[0] + 2 * o * k * ix + k * k * out[0], o * o * inn[1] + 2 * o * k * iy + k * k * out[1]]);
            }
          }
        }
        d = Math.max(d, M.go(i + ':' + m, pts, st ? 170 : 280, 0, X.SFX.marble));
      }
      for (const k of e.kills || []) {
        const q = pos(s, k[0], k[1], k[2]);
        flash = { x: q[0], y: q[1], t0: performance.now() + d };
        M.go(k[0] + ':' + k[1], [q, pos(s, k[0], k[1], -1)], 420, d);
      }
      if (e.kills && e.kills.length) setTimeout(X.SFX.cap, d);
    },
    busy: () => M.busy(),
    draw(c, s, now) {
      board = s;
      if (!bg) bg = layer(S, S, V.k, paint);
      c.drawImage(bg, 0, 0, S, S);
      if (flash && now >= flash.t0 && now < flash.t0 + 520) {
        const u = (now - flash.t0) / 520;
        circ(c, flash.x, flash.y, 12 + u * 22); c.strokeStyle = 'rgba(255,80,60,' + (1 - u) + ')'; c.lineWidth = 4; c.stroke();
      }
      const pulse = 0.55 + Math.sin(now / 280) * 0.35;
      for (let i = 0; i < s.n; i++) {
        const q = B.hole(E.abs(s, i, 0), E.TR, rot), col = COLS[s.c[i]][1];
        circ(c, q[0], q[1], 14 + pulse * 3); c.strokeStyle = col; c.globalAlpha = 0.45 + pulse * 0.4; c.lineWidth = 3; c.stroke(); c.globalAlpha = 1;
      }
      for (let slot = 0; slot < 4; slot++) {
        const q = B.hole(slot * 16 + 5, E.TR, rot);
        circ(c, q[0], q[1], 13 + pulse * 3); c.strokeStyle = '#ffe08a'; c.globalAlpha = 0.5 + pulse * 0.4; c.lineWidth = 3; c.stroke(); c.globalAlpha = 1;
      }
      s.pile.forEach((cd, i) => drawCard(c, 'jackaroo', cd, C0, C0, 70, (i - s.pile.length + 1) * .16));
      if (!s.pile.length) drawCard(c, 'jackaroo', null, C0, C0, 70, 0);
      hits = [];
      const list = [];
      for (let i = 0; i < s.n; i++) for (let m = 0; m < 4; m++) { const a = M.at(i + ':' + m, now), q = a || pos(s, i, m, s.p[i][m]); list.push([q[0], q[1], s.c[i], a ? a[2] * 8 : 0]); }
      for (const t of V.targets || []) {
        const q = pos(s, t.i, t.m, t.p != null ? t.p : s.p[t.i][t.m]); hits.push([q[0], q[1], t]);
        circ(c, q[0], q[1], 15); c.strokeStyle = t.dest ? '#2ee6ff' : '#ffe14d'; c.lineWidth = 3; c.stroke();
      }
      for (const l of list) marble(c, ...l);
      for (const h of hits) if (h[2].label) { c.font = '900 15px Arial'; c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText(h[2].label, h[0], h[1] - 22); }
    },
    down(x, y) { let b = null, bd = 30; for (const h of hits) { const d = Math.hypot(h[0] - x, h[1] - y); if (d < bd) { bd = d; b = h[2]; } } if (b) b.fn(); }
  };
};
