// 도면: figure_specs → 흑백 손그림 SVG, 사진 → 연필 스케치, SVG → PNG
const Figs = (() => {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const j = (a = 1.6) => rnd() * a * 2;
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const F = `font-family="AppleGothic,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif"`;

  function line(x1, y1, x2, y2, w = 2) {
    const mx = (x1 + x2) / 2 + j(2), my = (y1 + y2) / 2 + j(2);
    return `<path d="M${x1 + j()} ${y1 + j()} Q${mx} ${my} ${x2 + j()} ${y2 + j()}" fill="none" stroke="#111" stroke-width="${w}" stroke-linecap="round"/>`;
  }
  function rect(x, y, w, h, sw = 2, fill = "#fff") {
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="none"/>` + line(x, y, x + w, y, sw) + line(x + w, y, x + w, y + h, sw) + line(x + w, y + h, x, y + h, sw) + line(x, y + h, x, y, sw);
  }
  function ellipse(cx, cy, rx, ry, sw = 2, fill = "none") {
    let d = ""; const n = 28;
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2 + 0.05; const x = cx + Math.cos(a) * (rx + j(1)), y = cy + Math.sin(a) * (ry + j(1)); d += (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1); }
    return `<path d="${d}Z" fill="${fill}" stroke="#111" stroke-width="${sw}"/>`;
  }
  function arrow(x1, y1, x2, y2, w = 2) {
    const a = Math.atan2(y2 - y1, x2 - x1), L = 11;
    return line(x1, y1, x2, y2, w) + `<path d="M${x2} ${y2} L${x2 - L * Math.cos(a - .4)} ${y2 - L * Math.sin(a - .4)} M${x2} ${y2} L${x2 - L * Math.cos(a + .4)} ${y2 - L * Math.sin(a + .4)}" stroke="#111" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
  }
  function wrap(t, n = 9) {
    const words = String(t || "").split(/\s+/), out = []; let cur = "";
    for (const w of words) { if ((cur + " " + w).trim().length > n && cur) { out.push(cur); cur = w; } else cur = (cur + " " + w).trim(); }
    if (cur) out.push(cur);
    return out.flatMap(s => s.length > n + 3 ? s.match(new RegExp(`.{1,${n}}`, "g")) : [s]).slice(0, 3);
  }
  function text(x, y, t, size = 15, anchor = "middle", n = 9) {
    const ls = wrap(t, n), h = size * 1.25, y0 = y - ((ls.length - 1) * h) / 2;
    return ls.map((s, i) => `<text x="${x}" y="${y0 + i * h}" ${F} font-size="${size}" text-anchor="${anchor}" dominant-baseline="middle" fill="#111">${esc(s)}</text>`).join("");
  }
  function signLabel(x, y, tx, ty, sign) {
    return line(x, y, tx, ty, 1.2) + `<text x="${tx + (tx >= x ? 4 : -4)}" y="${ty}" ${F} font-size="15" text-anchor="${tx >= x ? "start" : "end"}" dominant-baseline="middle" fill="#111">${esc(sign)}</text>`;
  }
  const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#fff"/>${body}</svg>`;

  function block(sp) {
    const nodes = (sp.nodes || []).slice(0, 12), inner = nodes.filter(n => !n.external), ext = nodes.filter(n => n.external);
    const cols = Math.min(3, Math.max(1, Math.ceil(Math.sqrt(inner.length)))), rows = Math.ceil(inner.length / cols) || 1;
    const bw = 150, bh = 62, gx = 50, gy = 52, ox = 60, oy = 80;
    const cw = cols * bw + (cols - 1) * gx + 80, ch = rows * bh + (rows - 1) * gy + 90;
    const W = ox + cw + (ext.length ? 290 : 110), H = Math.max(oy + ch + 40, 120 + ext.length * 100);
    const pos = {};
    inner.forEach((n, i) => { const c = i % cols, r = Math.floor(i / cols); pos[n.id] = { x: ox + 40 + c * (bw + gx), y: oy + 55 + r * (bh + gy) }; });
    ext.forEach((n, i) => { pos[n.id] = { x: ox + cw + 60, y: oy + 40 + i * 100 }; });
    let b = "";
    const ct = sp.container || {};
    b += rect(ox, oy, cw, ch, 2.4, "none");
    if (ct.label) b += text(ox + 16, oy + 22, ct.label, 15, "start", 30);
    if (ct.sign) b += signLabel(ox + cw - 10, oy, ox + cw + 18, oy - 26, ct.sign);
    (sp.edges || []).forEach(([a, c]) => { const p = pos[a], q = pos[c]; if (p && q) b += line(p.x + bw / 2, p.y + bh / 2, q.x + bw / 2, q.y + bh / 2, 1.6); });
    nodes.forEach(n => {
      const p = pos[n.id]; if (!p) return;
      b += rect(p.x, p.y, bw, bh, n.hub ? 3 : 2);
      b += text(p.x + bw / 2, p.y + bh / 2, n.label, 14);
      if (n.sign) b += signLabel(p.x + bw - 8, p.y + 4, p.x + bw + 16, p.y - 16, n.sign);
    });
    return svg(W, H, b);
  }
  function flow(sp) {
    const steps = (sp.steps || []).slice(0, 12), bw = 400, bh = 58, gap = 34, x = 110;
    const H = 70 + (steps.length + 2) * (bh + gap), W = 700;
    let b = "", y = 30;
    b += ellipse(x + bw / 2, y + 22, 70, 22, 2, "#fff") + text(x + bw / 2, y + 22, "시작", 15); y += 44;
    steps.forEach(s => {
      b += arrow(x + bw / 2, y + 2, x + bw / 2, y + gap - 2); y += gap;
      b += rect(x, y, bw, bh) + text(x + bw / 2, y + bh / 2, s.label, 14, "middle", 26);
      if (s.sign) b += signLabel(x + bw, y + bh / 2, x + bw + 34, y + bh / 2 - 14, s.sign);
      y += bh;
    });
    b += arrow(x + bw / 2, y + 2, x + bw / 2, y + gap - 2); y += gap;
    b += ellipse(x + bw / 2, y + 22, 70, 22, 2, "#fff") + text(x + bw / 2, y + 22, "종료", 15);
    return svg(W, Math.max(H, y + 60), b);
  }
  function sketch(sp) {
    const S = 6, P = 40, W = 100 * S + P * 2, k = v => P + (+v || 0) * S;
    let b = "";
    (sp.shapes || []).forEach(s => {
      const t = s.type;
      if (t === "rect" || t === "rrect") b += rect(k(s.x), k(s.y), (+s.w || 0) * S, (+s.h || 0) * S, 2, "none");
      else if (t === "ellipse") b += ellipse(k(s.cx), k(s.cy), (+s.rx || 0) * S, (+s.ry || 0) * S);
      else if (t === "circle") b += ellipse(k(s.cx), k(s.cy), (+s.r || 0) * S, (+s.r || 0) * S);
      else if (t === "line" || t === "polyline" || t === "polygon") {
        const pts = (s.points || []).map(p => [k(p[0]), k(p[1])]);
        for (let i = 1; i < pts.length; i++) b += line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
        if (t === "polygon" && pts.length > 2) b += line(pts.at(-1)[0], pts.at(-1)[1], pts[0][0], pts[0][1]);
      } else if (t === "arc") {
        const r = (+s.r || 0) * S, a0 = (+s.start || 0) * Math.PI / 180, a1 = (+s.end || 180) * Math.PI / 180, cx = k(s.cx), cy = k(s.cy);
        b += `<path d="M${cx + r * Math.cos(a0)} ${cy + r * Math.sin(a0)} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${cx + r * Math.cos(a1)} ${cy + r * Math.sin(a1)}" fill="none" stroke="#111" stroke-width="2"/>`;
      } else if (t === "arrow" && s.from && s.to) b += arrow(k(s.from[0]), k(s.from[1]), k(s.to[0]), k(s.to[1]));
    });
    (sp.labels || []).forEach(l => { b += signLabel(k(l.x), k(l.y), k(l.tx ?? l.x + 12), k(l.ty ?? l.y - 8), l.sign); });
    return svg(W, W, b);
  }
  function placeholder(desc) {
    return svg(600, 300, rect(20, 20, 560, 260, 2, "#fff") + text(300, 150, desc || "도면", 15, "middle", 30));
  }
  function fromSpec(sp, desc) {
    seed = 7 + (+sp?.fig || 0);
    try {
      if (!sp) return placeholder(desc);
      if (sp.kind === "block") return block(sp);
      if (sp.kind === "flow") return flow(sp);
      if (sp.kind === "sketch") return sketch(sp);
    } catch (e) { console.warn(e); }
    return placeholder(desc);
  }

  // 사진 → 연필 스케치 (흑백 선화)
  function photoSketch(dataUrl, maxW = 1000) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => {
        const sc = Math.min(1, maxW / im.width), w = Math.round(im.width * sc), h = Math.round(im.height * sc);
        const c = document.createElement("canvas"); c.width = w; c.height = h;
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h);
        const src = g.getImageData(0, 0, w, h), d = src.data, gray = new Float32Array(w * h);
        for (let i = 0; i < w * h; i++) gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
        let mean = 0; for (let i = 0; i < w * h; i++) mean += gray[i]; mean /= w * h;
        const shade = mean > 140;                         // 밝은 사진만 짙은 면을 음영으로
        const out = g.createImageData(w, h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = y * w + x;
          let v = 255;
          if (x > 0 && y > 0 && x < w - 1 && y < h - 1) {
            const gx = -gray[i - w - 1] - 2 * gray[i - 1] - gray[i + w - 1] + gray[i - w + 1] + 2 * gray[i + 1] + gray[i + w + 1];
            const gy = -gray[i - w - 1] - 2 * gray[i - w] - gray[i - w + 1] + gray[i + w - 1] + 2 * gray[i + w] + gray[i + w + 1];
            const m = Math.sqrt(gx * gx + gy * gy);
            v = 255 - Math.min(255, m * 0.9);
            if (shade && gray[i] < 60) v = Math.min(v, 170);
            v = v > 200 ? 255 : v < 90 ? 0 : v;           // 선은 진하게, 바탕은 하얗게
          }
          out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = v; out.data[i * 4 + 3] = 255;
        }
        g.putImageData(out, 0, 0);
        res(c.toDataURL("image/png"));
      };
      im.onerror = rej; im.src = dataUrl;
    });
  }

  // SVG/이미지 → PNG 바이트 (DOCX 용)
  function toPng(src, maxW = 1200) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => {
        const w0 = im.naturalWidth || 800, h0 = im.naturalHeight || 600, sc = Math.min(2, maxW / w0);
        const c = document.createElement("canvas"); c.width = Math.round(w0 * sc); c.height = Math.round(h0 * sc);
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        c.toBlob(b => b.arrayBuffer().then(buf => res({ bytes: new Uint8Array(buf), w: c.width, h: c.height })), "image/png");
      };
      im.onerror = rej;
      im.src = src.startsWith("<svg") ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src) : src;
    });
  }
  return { fromSpec, photoSketch, toPng };
})();
