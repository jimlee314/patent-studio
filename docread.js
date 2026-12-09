// 문서 읽기 (브라우저 안에서만 처리 — 서버로 보내지 않음): TXT·MD·DOCX·PDF(텍스트 PDF)
const DocRead = (() => {
  const td = new TextDecoder("utf-8");
  const latin1 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; };

  // 압축 풀기: 뒤쪽 군더더기 바이트로 오류가 나도 그때까지 풀린 내용은 살림
  async function inflate(u8, fmt) {
    const ds = new DecompressionStream(fmt), w = ds.writable.getWriter(), r = ds.readable.getReader();
    w.write(u8).catch(() => {}); w.close().catch(() => {});
    const out = []; let n = 0;
    try { for (;;) { const { done, value } = await r.read(); if (done) break; out.push(value); n += value.length; } } catch (e) { if (!n) throw e; }
    const all = new Uint8Array(n); let o = 0; out.forEach(c => { all.set(c, o); o += c.length; }); return all;
  }

  // ---------------------------------------------------------------- ZIP (DOCX)
  async function unzip(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf); let e = u8.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error("ZIP 형식이 아닙니다");
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const files = {};
    for (let i = 0; i < n && dv.getUint32(p, true) === 0x02014b50; i++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
      const name = td.decode(u8.subarray(p + 46, p + 46 + nl));
      const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
      files[name] = { method, data: u8.subarray(start, start + csize) };
      p += 46 + nl + el + cl;
    }
    return { names: Object.keys(files), async get(name) { const f = files[name]; if (!f) return null; return f.method === 8 ? inflate(f.data, "deflate-raw") : f.data; } };
  }

  async function readDocx(buf) {
    const z = await unzip(buf);
    const xml = await z.get("word/document.xml");
    if (!xml) throw new Error("워드 문서 본문을 찾지 못했습니다");
    const doc = new DOMParser().parseFromString(td.decode(xml), "application/xml");
    const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    const paraText = p => [...p.getElementsByTagNameNS(W, "*")].map(n => n.localName === "t" ? n.textContent : n.localName === "tab" ? "\t" : (n.localName === "br" || n.localName === "cr") ? "\n" : "").join("");
    const out = []; let tables = 0;
    const body = doc.getElementsByTagNameNS(W, "body")[0];
    const A = "http://schemas.openxmlformats.org/drawingml/2006/main", R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const paras = [], embeds = []; // 그림이 든 문단 위치 → 앞뒤 글을 그림 설명으로
    const walk = el => { for (const c of el.children) {
      if (c.localName === "p") { const t = paraText(c).trim(); if (t) out.push(t);
        for (const b of c.getElementsByTagNameNS(A, "blip")) { const id = b.getAttributeNS(R, "embed"); if (id) embeds.push({ id, at: paras.length }); }
        paras.push(t); }
      else if (c.localName === "tbl") { tables++; out.push(`[표 ${tables}]`); for (const tr of c.getElementsByTagNameNS(W, "tr")) out.push("| " + [...tr.getElementsByTagNameNS(W, "tc")].map(tc => [...tc.getElementsByTagNameNS(W, "p")].map(paraText).join(" ").trim()).join(" | ") + " |"); }
      else if (c.localName === "sdt" || c.localName === "sdtContent") walk(c);
    } };
    if (body) walk(body);
    const rels = {}; const rx = await z.get("word/_rels/document.xml.rels");
    if (rx) for (const m of td.decode(rx).matchAll(/<Relationship\b[^>]*>/g)) { const id = /Id="([^"]+)"/.exec(m[0]), tg = /Target="([^"]+)"/.exec(m[0]); if (id && tg) rels[id[1]] = "word/" + tg[1].replace(/^\/?word\//, "").replace(/^\.\//, ""); }
    const CAP = /^(\[|【)?\s*(도|그림|사진|fig|figure)\s*\.?\s*\d/i;
    const near = at => { // 그림 문단 자신의 글 → 바로 위/아래의 「도 N」「그림 N」 설명 → 없으면 앞뒤 문단
      const own = paras[at] || "", cap = [at - 1, at + 1].map(k => paras[k] || "").find(t => CAP.test(t));
      return [own, cap || [paras[at - 1], paras[at + 1]].filter(Boolean).join(" / ")].filter(Boolean).join(" / ").slice(0, 200); };
    const images = [], seen = new Set();
    const order = embeds.map(e => ({ nm: rels[e.id], context: near(e.at) })).filter(e => e.nm);
    for (const nm of z.names.filter(n => /^word\/media\//.test(n))) if (!order.some(o => o.nm === nm)) order.push({ nm, context: "" });
    for (const { nm, context } of order) {
      if (seen.has(nm) || !/\.(png|jpe?g|gif|bmp)$/i.test(nm) || images.length >= 16) continue; seen.add(nm);
      const data = await z.get(nm); if (data && data.length > 3000) images.push({ blob: new Blob([data], { type: /png$/i.test(nm) ? "image/png" : /gif$/i.test(nm) ? "image/gif" : "image/jpeg" }), context });
    }
    return { text: out.join("\n"), tables, images };
  }

  // ---------------------------------------------------------------- PDF (텍스트 레이어)
  function balanced(s, i) { // s[i..] 가 "<<" 로 시작할 때 짝이 맞는 ">>" 까지
    let d = 0;
    for (let j = i; j < s.length - 1; j++) {
      if (s[j] === "<" && s[j + 1] === "<") { d++; j++; } else if (s[j] === ">" && s[j + 1] === ">") { d--; j++; if (!d) return s.slice(i, j + 1); }
    }
    return s.slice(i);
  }
  function val(dict, key) { // 키의 값: {ref} | {dict} | {arr} | {name}
    const m = new RegExp("/" + key + "(?![A-Za-z0-9])\\s*").exec(dict); if (!m) return null;
    const i = m.index + m[0].length, rest = dict.slice(i);
    let r;
    if ((r = /^(\d+)\s+\d+\s+R/.exec(rest))) return { ref: +r[1] };
    if (rest.startsWith("<<")) return { dict: balanced(dict, i) };
    if (rest.startsWith("[")) return { arr: rest.slice(1, rest.indexOf("]")) };
    if ((r = /^\/([^\s\/<>\[\]()]+)/.exec(rest))) return { name: r[1] };
    return null;
  }

  async function readPdf(buf) {
    const u8 = new Uint8Array(buf), s = latin1(u8);
    if (!s.startsWith("%PDF")) throw new Error("PDF 형식이 아닙니다");
    if (/\/Encrypt\s/.test(s.slice(-4096)) || /\/Encrypt\s+\d+\s+\d+\s+R/.test(s)) throw new Error("암호가 걸린 PDF는 읽을 수 없습니다");
    const objs = {};
    const a85 = u => { const t = latin1(u).replace(/\s/g, "").replace(/^<~/, ""); const e = t.indexOf("~>"); const s5 = e < 0 ? t : t.slice(0, e); const out = []; let g = [];
      const flush = (grp, n) => { let v = 0; for (let k = 0; k < 5; k++) v = v * 85 + (grp[k] ?? 84); for (let k = 3; k >= 4 - n; k--) out.push((v >>> (8 * k)) & 255); };
      for (const ch of s5) { if (ch === "z" && !g.length) { out.push(0, 0, 0, 0); continue; } g.push(ch.charCodeAt(0) - 33); if (g.length === 5) { flush(g, 4); g = []; } }
      if (g.length) flush(g, g.length - 1); return new Uint8Array(out); };
    const ahex = u => { const h = latin1(u).replace(/[\s>]/g, ""); const b = new Uint8Array(Math.ceil(h.length / 2)); for (let k = 0; k < b.length; k++) b[k] = parseInt(h.substr(2 * k, 2).padEnd(2, "0"), 16); return b; };
    const streamOf = async (dict, bytes) => {
      const f = /\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(dict); if (!f) return bytes;
      let b = bytes;
      for (const name of f[1].match(/\/\w+/g) || []) {
        try {
          if (name === "/ASCII85Decode" || name === "/A85") b = a85(b);
          else if (name === "/ASCIIHexDecode" || name === "/AHx") b = ahex(b);
          else if (name === "/FlateDecode" || name === "/Fl") b = await inflate(b, "deflate");
          else return new Uint8Array(0); // 이미지 압축 등은 건너뜀
        } catch (e) { return new Uint8Array(0); }
      }
      return b;
    };
    const re = /(\d+)\s+(\d+)\s+obj\b/g; let m;
    while ((m = re.exec(s))) {
      const st = m.index + m[0].length, endo = s.indexOf("endobj", st); if (endo < 0) break;
      let body = s.slice(st, endo), o = { dict: body };
      const si = body.search(/\bstream(\r\n|\n|\r)/);
      if (si >= 0) {
        const ds = st + si + (body.slice(si).match(/^stream(\r\n|\n|\r)/)[0].length), es = s.indexOf("endstream", ds);
        o = { dict: body.slice(0, si), raw: u8.subarray(ds, es) };
        re.lastIndex = s.indexOf("endobj", es) + 6;
      } else re.lastIndex = endo + 6;
      objs[+m[1]] = o;
    }
    // 압축 객체 스트림(ObjStm) 펼치기
    for (const [num, o] of Object.entries(objs)) {
      if (!o.raw || !/\/Type\s*\/ObjStm/.test(o.dict)) continue;
      const data = latin1(await streamOf(o.dict, o.raw)), N = +(/\/N\s+(\d+)/.exec(o.dict) || [])[1], first = +(/\/First\s+(\d+)/.exec(o.dict) || [])[1];
      const hdr = data.slice(0, first).trim().split(/\s+/).map(Number);
      for (let k = 0; k < N; k++) { const on = hdr[2 * k], off = first + hdr[2 * k + 1], end = k + 1 < N ? first + hdr[2 * k + 3] : data.length; if (!objs[on]) objs[on] = { dict: data.slice(off, end) }; }
      delete objs[num];
    }
    const get = v => v && v.ref != null ? (objs[v.ref] || {}).dict || "" : v && v.dict || "";
    const cmapCache = {};
    async function fontInfo(ref) {
      if (cmapCache[ref]) return cmapCache[ref];
      const fd = (objs[ref] || {}).dict || ""; const info = { two: /\/Subtype\s*\/Type0/.test(fd), map: null, len: 1 };
      const tu = val(fd, "ToUnicode");
      if (tu && tu.ref != null && objs[tu.ref] && objs[tu.ref].raw) {
        const cm = latin1(await streamOf(objs[tu.ref].dict, objs[tu.ref].raw)); const map = {}; let len = 0;
        const hex = h => { h = h.replace(/\s/g, ""); let r = ""; for (let i = 0; i + 3 < h.length + 1; i += 4) r += String.fromCharCode(parseInt(h.slice(i, i + 4).padEnd(4, "0"), 16)); return r; };
        for (const blk of cm.match(/beginbfchar([\s\S]*?)endbfchar/g) || []) for (const x of blk.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) { map[parseInt(x[1], 16)] = hex(x[2]); len = Math.max(len, x[1].length / 2); }
        for (const blk of cm.match(/beginbfrange([\s\S]*?)endbfrange/g) || []) for (const x of blk.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g)) {
          const lo = parseInt(x[1], 16), hi = parseInt(x[2], 16); len = Math.max(len, x[1].length / 2);
          if (x[3][0] === "[") { const list = [...x[3].matchAll(/<([0-9a-fA-F]*)>/g)].map(y => hex(y[1])); for (let c = lo; c <= hi && c - lo < list.length; c++) map[c] = list[c - lo]; }
          else { const base = hex(x[3].slice(1, -1)); for (let c = lo; c <= hi && c - lo < 65536; c++) map[c] = base.slice(0, -1) + String.fromCharCode(base.charCodeAt(base.length - 1) + (c - lo)); }
        }
        info.map = map; info.len = len || (info.two ? 2 : 1);
      } else info.len = info.two ? 2 : 1;
      return (cmapCache[ref] = info);
    }
    function decode(bytes, f) {
      if (!f) return latin1(bytes);
      let r = "";
      for (let i = 0; i + f.len <= bytes.length; i += f.len) {
        let c = 0; for (let k = 0; k < f.len; k++) c = c * 256 + bytes[i + k];
        if (f.map) r += f.map[c] != null ? f.map[c] : (f.len === 1 && c >= 32 ? String.fromCharCode(c) : "");
        else if (!f.two) r += String.fromCharCode(c);
      }
      return r;
    }
    // 내용 스트림 해석
    function tokens(c) {
      const out = []; let i = 0; const n = c.length;
      while (i < n) {
        const ch = c[i];
        if (/\s/.test(ch)) { i++; continue; }
        if (ch === "%") { while (i < n && c[i] !== "\n" && c[i] !== "\r") i++; continue; }
        if (ch === "(") { let d = 1, j = i + 1; const b = [];
          while (j < n && d) { const x = c[j];
            if (x === "\\") { const y = c[j + 1]; const esc = { n: 10, r: 13, t: 9, b: 8, f: 12, "(": 40, ")": 41, "\\": 92 };
              if (y in esc) { b.push(esc[y]); j += 2; } else if (/[0-7]/.test(y)) { const o = /^[0-7]{1,3}/.exec(c.slice(j + 1, j + 4))[0]; b.push(parseInt(o, 8) & 255); j += 1 + o.length; } else { j += 2; } continue; }
            if (x === "(") d++; else if (x === ")") { d--; if (!d) break; }
            b.push(x.charCodeAt(0) & 255); j++; }
          out.push({ s: new Uint8Array(b) }); i = j + 1; continue; }
        if (ch === "<" && c[i + 1] === "<") { out.push({ op: "<<" }); i += 2; continue; }
        if (ch === ">" && c[i + 1] === ">") { out.push({ op: ">>" }); i += 2; continue; }
        if (ch === "<") { const j = c.indexOf(">", i); const h = c.slice(i + 1, j).replace(/\s/g, ""); const b = new Uint8Array(Math.ceil(h.length / 2)); for (let k = 0; k < b.length; k++) b[k] = parseInt(h.substr(2 * k, 2).padEnd(2, "0"), 16); out.push({ s: b }); i = j + 1; continue; }
        if (ch === "[" || ch === "]") { out.push({ op: ch }); i++; continue; }
        if (ch === "/") { let j = i + 1; while (j < n && !/[\s\/\[\]<>()%{}]/.test(c[j])) j++; out.push({ name: c.slice(i + 1, j) }); i = j; continue; }
        let j = i; while (j < n && !/[\s\/\[\]<>()%{}]/.test(c[j])) j++; if (j === i) { i++; continue; }
        const w = c.slice(i, j); i = j;
        if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) out.push({ num: +w });
        else if (w === "ID") { const e = c.indexOf("EI", i); i = e < 0 ? n : e + 2; out.push({ op: "EI" }); }
        else out.push({ op: w });
      }
      return out;
    }
    const pages = Object.entries(objs).filter(([, o]) => /\/Type\s*\/Page(?![s\w])/.test(o.dict)).map(([k]) => +k).sort((a, b) => a - b);
    // 쪽 순서: Pages 트리의 Kids 순서를 따름
    const order = []; const rootPages = Object.entries(objs).find(([, o]) => /\/Type\s*\/Pages/.test(o.dict) && !/\/Parent\s/.test(o.dict));
    const walkPages = (num, depth) => { if (depth > 30) return; const d = (objs[num] || {}).dict || ""; if (/\/Type\s*\/Page(?![s\w])/.test(d)) { order.push(num); return; } const k = val(d, "Kids"); if (k && k.arr) for (const r of k.arr.matchAll(/(\d+)\s+\d+\s+R/g)) walkPages(+r[1], depth + 1); };
    if (rootPages) walkPages(+rootPages[0], 0);
    const pageList = order.length === pages.length ? order : pages;
    const texts = [], images = [], imgSeen = new Set();
    async function pdfImage(o, W, H) {
      const f = (/\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(o.dict) || [, ""])[1];
      if (/DCTDecode/.test(f) && !/Flate/.test(f)) return new Blob([o.raw], { type: "image/jpeg" });
      if (!/FlateDecode/.test(f) || /DCT|JPX|JBIG2|CCITT/.test(f)) return null;
      if (+(/\/BitsPerComponent\s+(\d+)/.exec(o.dict) || [, 8])[1] !== 8) return null;
      let ncomp = 0; const cs = val(o.dict, "ColorSpace");
      if (cs && cs.name) ncomp = { DeviceRGB: 3, DeviceGray: 1, CalRGB: 3, CalGray: 1 }[cs.name] || 0;
      else if (cs && cs.arr && /ICCBased/.test(cs.arr)) { const r = /(\d+)\s+\d+\s+R/.exec(cs.arr); ncomp = +(/\/N\s+(\d)/.exec((objs[r && +r[1]] || {}).dict || "") || [, 0])[1]; }
      else if (cs && cs.ref != null) { const d = (objs[cs.ref] || {}).dict || ""; if (/ICCBased/.test(d)) { const r = /ICCBased\s+(\d+)/.exec(d); ncomp = +(/\/N\s+(\d)/.exec((objs[r && +r[1]] || {}).dict || "") || [, 0])[1]; } }
      if (ncomp !== 1 && ncomp !== 3) return null;
      let px = await streamOf(o.dict, o.raw);
      const pred = +(/\/Predictor\s+(\d+)/.exec(o.dict) || [, 1])[1], row = W * ncomp;
      if (pred >= 10) { // PNG 예측 필터 되돌리기
        const out = new Uint8Array(row * H); let prev = new Uint8Array(row);
        for (let y = 0; y < H; y++) { const ft = px[y * (row + 1)], src = px.subarray(y * (row + 1) + 1, (y + 1) * (row + 1)), cur = out.subarray(y * row, (y + 1) * row);
          for (let i = 0; i < row; i++) { const a = i >= ncomp ? cur[i - ncomp] : 0, b = prev[i], c = i >= ncomp ? prev[i - ncomp] : 0; let v = src[i] || 0;
            if (ft === 1) v += a; else if (ft === 2) v += b; else if (ft === 3) v += (a + b) >> 1; else if (ft === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
            cur[i] = v & 255; } prev = cur; }
        px = out;
      }
      if (px.length < row * H) return null;
      const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d"), id = g.createImageData(W, H);
      for (let i = 0, j = 0; i < W * H; i++, j += ncomp) { const k = i * 4; if (ncomp === 3) { id.data[k] = px[j]; id.data[k + 1] = px[j + 1]; id.data[k + 2] = px[j + 2]; } else id.data[k] = id.data[k + 1] = id.data[k + 2] = px[j]; id.data[k + 3] = 255; }
      g.putImageData(id, 0, 0);
      return await new Promise(r => cv.toBlob(r, "image/png"));
    }
    for (const pg of pageList) {
      let d = objs[pg].dict, res = val(d, "Resources"), guard = 0;
      while (!res && guard++ < 20) { const par = val(d, "Parent"); if (!par) break; d = get(par); res = val(d, "Resources"); }
      const fonts = {}; const fd = get(val(get(res), "Font") || null);
      for (const x of fd.matchAll(/\/([^\s\/<>\[\]()]+)\s+(\d+)\s+\d+\s+R/g)) fonts[x[1]] = await fontInfo(+x[2]);
      const cv = val(objs[pg].dict, "Contents"); const refs = cv ? (cv.ref != null ? [cv.ref] : [...(cv.arr || "").matchAll(/(\d+)\s+\d+\s+R/g)].map(x => +x[1])) : [];
      let content = ""; for (const r of refs) { const o = objs[r]; if (o && o.raw) content += latin1(await streamOf(o.dict, o.raw)) + "\n"; }
      let line = "", lines = [], font = null, ly = null; const stack = [];
      const nl = () => { if (line.trim()) lines.push(line.trim()); line = ""; };
      for (const t of tokens(content)) {
        if (!t.op) { stack.push(t); continue; }
        const op = t.op, a = stack;
        if (op === "[" ) { a.push({ op: "[" }); continue; }
        if (op === "]") { const arr = []; while (a.length && a[a.length - 1].op !== "[") arr.unshift(a.pop()); a.pop(); a.push({ arr }); continue; }
        if (op === "<<" || op === ">>") continue;
        if (op === "Tf") { const nm = a[a.length - 2]; font = nm && nm.name ? fonts[nm.name] || null : null; }
        else if (op === "Tj" || op === "'" || op === '"') { if (op !== "Tj") nl(); const st = a[a.length - 1]; if (st && st.s) line += decode(st.s, font); }
        else if (op === "TJ") { const ar = a[a.length - 1]; if (ar && ar.arr) for (const x of ar.arr) { if (x.s) line += decode(x.s, font); else if (x.num != null && x.num < -250 && !line.endsWith(" ")) line += " "; } }
        else if (op === "Td" || op === "TD") { const ty = (a[a.length - 1] || {}).num || 0, tx = (a[a.length - 2] || {}).num || 0; if (Math.abs(ty) > 0.5) nl(); else if (tx > 2 && line && !line.endsWith(" ")) line += " "; }
        else if (op === "Tm") { const y = (a[a.length - 1] || {}).num; if (ly != null && y != null && Math.abs(y - ly) > 1) nl(); else if (line && !line.endsWith(" ")) line += " "; ly = y; }
        else if (op === "T*") nl();
        else if (op === "ET") { /* 줄은 좌표 변화로 판단 */ }
        a.length = 0;
      }
      nl();
      texts.push(lines.join("\n"));
      // 쪽 안의 그림(이미지 XObject) 꺼내기
      const xo = get(val(get(res), "XObject") || null);
      for (const x of xo.matchAll(/\/([^\s\/<>\[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
        const ref = +x[2], o = objs[ref]; if (!o || !o.raw || imgSeen.has(ref) || images.length >= 16 || !/\/Subtype\s*\/Image/.test(o.dict)) continue; imgSeen.add(ref);
        const W = +(/\/Width\s+(\d+)/.exec(o.dict) || [])[1], H = +(/\/Height\s+(\d+)/.exec(o.dict) || [])[1];
        if (!(W >= 120 && H >= 120)) continue;
        const cap = lines.filter(l => /^(\[?\s*)?(도|그림|Fig|FIG|Figure)\s*\.?\s*\d/.test(l)).slice(0, 3).join(" / ");
        const context = `${texts.length}쪽` + (cap ? ` · ${cap}` : lines[0] ? ` · ${lines.slice(0, 2).join(" ").slice(0, 120)}` : "");
        try { const blob = await pdfImage(o, W, H); if (blob) images.push({ blob, context, page: texts.length }); } catch (e) { /* 지원하지 않는 그림 형식은 건너뜀 */ }
      }
    }
    const text = texts.join("\n\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    return { text, pages: pageList.length, images };
  }

  async function read(file) {
    const name = file.name, ext = (name.split(".").pop() || "").toLowerCase();
    if (/^(txt|md|csv|json|html?)$/.test(ext) || file.type.startsWith("text/")) {
      let t = await file.text(); if (/^html?$/.test(ext)) t = new DOMParser().parseFromString(t, "text/html").body.innerText; return { text: t.trim() };
    }
    const buf = await file.arrayBuffer();
    if (ext === "docx") return readDocx(buf);
    if (ext === "pdf") return readPdf(buf);
    if (ext === "hwp" || ext === "hwpx" || ext === "doc") throw new Error("한글(HWP)·DOC 형식은 PDF나 DOCX로 저장한 뒤 넣어 주세요");
    throw new Error("지원하지 않는 형식입니다");
  }
  return { read, readPdf, readDocx };
})();
