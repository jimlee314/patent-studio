// 특허명세서 스튜디오 — 휴대폰 웹앱 (ChatGPT·Claude 로그인 복사·붙여넣기 방식)
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const now = () => new Date().toTimeString().slice(0, 8);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---------------------------------------------------------------- 저장소 (IndexedDB)
const DB = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open("patent-studio", 1); r.onupgradeneeded = () => r.result.createObjectStore("projects", { keyPath: "id" }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction("projects", mode); const st = t.objectStore("projects"); const r = fn(st); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
  return { put: p => tx("readwrite", s => s.put(p)), del: id => tx("readwrite", s => s.delete(id)), all: () => tx("readonly", s => s.getAll()), get: id => tx("readonly", s => s.get(id)) };
})();

const blank = () => ({ id: uid(), title: "", titleEn: "", titleEnFor: "", ideas: "", docs: [], urls: [], refAns: "", photos: [], titleAns: "",
  settings: { claims: 10, figures: 4, priorArt: true, abstract: true, paraNum: true, order: "openai,claude" },
  stages: [], draft: null, log: [], updated: Date.now() });
let P = blank();
let saveT;
const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { P.updated = Date.now(); DB.put(P).catch(e => console.warn(e)); localStorage.setItem("lastProject", P.id); }, 400); };

// ---------------------------------------------------------------- 공통 UI
function toast(msg, ms = 2200) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(t._t); t._t = setTimeout(() => (t.hidden = true), ms); }
function modal(title, html, buttons) {
  return new Promise(res => {
    $("#mTitle").textContent = title; $("#mBody").innerHTML = html; const box = $("#mBtns"); box.innerHTML = "";
    buttons.forEach(([label, val, cls]) => { const b = document.createElement("button"); b.className = "btn " + (cls || ""); b.textContent = label; b.onclick = () => { $("#modal").hidden = true; res(val); }; box.appendChild(b); });
    $("#modal").hidden = false;
  });
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) { /* 아래 대체 방식 */ }
  const ta = document.createElement("textarea"); ta.value = t; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;top:-1000px;opacity:0";
  document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
  let ok = false; try { ok = document.execCommand("copy"); } catch (e) { ok = false; } ta.remove(); return ok;
}
async function pasteInto(el) {
  try { const t = await navigator.clipboard.readText(); if (t) { el.value = t; el.dispatchEvent(new Event("input")); toast("붙여넣었습니다"); return; } } catch (e) { /* 권한 없음 */ }
  el.focus(); toast("입력칸을 길게 눌러 「붙여넣기」를 고르세요", 3000);
}
const openEngine = id => window.open(ENGINES[id].url, "_blank", "noopener");
function log(msg) { P.log.push({ t: now(), msg }); renderLog(); save(); }
function renderLog() { $("#log").innerHTML = P.log.slice().reverse().map(l => `<li><time>${l.t}</time>${esc(l.msg)}</li>`).join("") || "<li>아직 기록이 없습니다.</li>"; }

// ---------------------------------------------------------------- 탭
function showTab(name) {
  $$(".tab").forEach(t => t.classList.toggle("active", t.id === "tab-" + name));
  $$(".tabbar button").forEach(b => b.classList.toggle("on", b.dataset.tab === name));
  if (name === "ai") renderStages(); if (name === "doc") renderDoc(); if (name === "saved") renderSaved();
  window.scrollTo(0, 0);
}
$$(".tabbar button").forEach(b => (b.onclick = () => showTab(b.dataset.tab)));

// ---------------------------------------------------------------- 입력 탭
const S = () => P.settings;
function loadInputs() {
  P.docs = P.docs || []; P.urls = P.urls || []; P.refAns = P.refAns || "";
  $("#refAns").value = P.refAns; renderDocs(); renderUrls();
  $("#title").value = P.title; $("#titleEn").value = P.titleEn; $("#ideas").value = P.ideas; $("#titleAns").value = P.titleAns || "";
  $("#claims").value = S().claims; $("#figures").value = S().figures; $("#priorArt").checked = S().priorArt; $("#abstract").checked = S().abstract; $("#paraNum").checked = S().paraNum; $("#order").value = S().order;
  updateCount(); renderPhotos(); $("#titleList").innerHTML = "";
}
$("#title").oninput = e => { P.title = e.target.value; if (P.titleEnFor && P.titleEnFor !== P.title) { P.titleEn = ""; P.titleEnFor = ""; $("#titleEn").value = ""; } save(); };
$("#titleEn").oninput = e => { P.titleEn = e.target.value; P.titleEnFor = P.title; save(); };
$("#ideas").oninput = e => { P.ideas = e.target.value; updateCount(); save(); };
$("#titleAns").oninput = e => { P.titleAns = e.target.value; save(); };
["claims", "figures"].forEach(k => ($("#" + k).oninput = e => { S()[k] = Math.max(0, Math.min(k === "claims" ? 30 : 20, parseInt(e.target.value || "0", 10))); renderPhotos(); save(); }));
["priorArt", "abstract", "paraNum"].forEach(k => ($("#" + k).onchange = e => { S()[k] = e.target.checked; save(); }));
$("#order").onchange = e => { S().order = e.target.value; save(); };

// ---------------------------------------------------------------- 아이디어 문서 (끌어 넣기 · 불러오기)
const fmtN = n => n.toLocaleString("ko-KR");
function updateCount() {
  const dc = (P.docs || []).filter(d => d.use !== false && d.text).reduce((a, d) => a + d.text.length, 0);
  $("#ideaCount").textContent = fmtN(P.ideas.length) + "자" + (dc ? ` + 문서 ${fmtN(dc)}자` : "");
}
function renderDocs() {
  $("#docList").innerHTML = P.docs.map((d, i) => {
    const ext = (d.name.split(".").pop() || "").toLowerCase();
    return `<div class="docitem ${d.error ? "err" : ""}" data-i="${i}"><div class="doc-h"><span class="ext ${esc(ext)}">${esc(ext.toUpperCase())}</span><span class="nm">${esc(d.name)}</span>
      <button class="x" data-a="rm" title="삭제">×</button></div>
      <div class="mt">${esc(d.error || `${d.pages ? d.pages + "쪽 · " : ""}${fmtN(d.text.length)}자${d.tables ? ` · 표 ${d.tables}개` : ""}${d.nimg ? ` · 그림 ${d.nimg}개 → 도면용 사진에 추가` : ""}`)}</div>
      ${d.error ? "" : `<div class="row sm"><label class="chk"><input type="checkbox" data-a="use" ${d.use !== false ? "checked" : ""}> 아이디어에 사용</label><button class="btn ghost" data-a="pv">미리보기</button><button class="btn ghost" data-a="ins">입력칸으로</button></div>`}</div>`;
  }).join("");
  $$("#docList .docitem").forEach(el => {
    const i = +el.dataset.i, d = P.docs[i];
    el.querySelectorAll("[data-a]").forEach(b => {
      const a = b.dataset.a;
      if (a === "rm") b.onclick = () => { P.docs.splice(i, 1); renderDocs(); save(); };
      if (a === "use") b.onchange = () => { d.use = b.checked; updateCount(); save(); };
      if (a === "pv") b.onclick = () => { const pre = el.querySelector("pre"); if (pre) return pre.remove(); const p = document.createElement("pre"); p.textContent = d.text.slice(0, 6000) + (d.text.length > 6000 ? "\n…" : ""); el.appendChild(p); };
      if (a === "ins") b.onclick = () => { P.ideas = (P.ideas.trim() + `\n\n[${d.name}]\n` + d.text).trim(); $("#ideas").value = P.ideas; P.docs.splice(i, 1); renderDocs(); save(); toast("입력칸으로 옮겼습니다"); };
    });
  });
  updateCount();
}
async function importDocs(files) {
  const list = [...files]; if (!list.length) return;
  const imgs = list.filter(f => f.type.startsWith("image/")), docs = list.filter(f => !f.type.startsWith("image/"));
  if (imgs.length) await addPhotos(imgs);
  for (const f of docs) {
    toast(`${f.name} 읽는 중…`, 6000);
    try {
      const r = await DocRead.read(f);
      const text = (r.text || "").trim();
      const doc = { id: uid(), name: f.name, text, pages: r.pages || 0, tables: r.tables || 0, nimg: 0, use: true };
      if (/\.pdf$/i.test(f.name) && text.replace(/\s/g, "").length < 30) { doc.error = "글자를 읽지 못했습니다 (스캔·이미지 PDF). ChatGPT/Claude 대화창에 이 PDF를 직접 첨부하세요."; doc.use = false; }
      if (r.images && r.images.length) { doc.nimg = r.images.length; await addPhotos(r.images.map((b, k) => Object.assign(b, { name: `${f.name} 그림 ${k + 1}` })), false); }
      P.docs.push(doc); toast(doc.error ? `${f.name}: 글자를 읽지 못했습니다` : `${f.name} 불러옴 (${fmtN(text.length)}자)`, 3000);
    } catch (err) { P.docs.push({ id: uid(), name: f.name, text: "", error: String(err.message || err), use: false }); toast(`${f.name}: ${err.message || err}`, 4000); }
  }
  renderDocs(); save();
}
$("#docFile").onchange = e => { importDocs(e.target.files); e.target.value = ""; };
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes("Files");
const dropText = e => (e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain") || "").trim();
function dropZone(el, onFiles) {
  let depth = 0;
  el.addEventListener("dragenter", e => { e.preventDefault(); depth++; el.classList.add("over"); });
  el.addEventListener("dragover", e => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; });
  el.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; el.classList.remove("over"); } });
  el.addEventListener("drop", e => { e.preventDefault(); depth = 0; el.classList.remove("over"); onFiles(e); });
}
dropZone($("#ideaDrop"), e => {
  if (hasFiles(e) && e.dataTransfer.files.length) return importDocs(e.dataTransfer.files);
  const t = dropText(e); if (!t) return;
  if (/^https?:\/\/\S+$/.test(t)) return addUrls([t]);
  const ta = $("#ideas"), at = ta.selectionStart ?? ta.value.length; ta.value = ta.value.slice(0, at) + t + ta.value.slice(at); ta.dispatchEvent(new Event("input"));
});
// 지정된 곳 밖에 파일을 떨어뜨려도 앱 화면이 그 파일로 바뀌지 않도록
["dragover", "drop"].forEach(ev => window.addEventListener(ev, e => { if (hasFiles(e)) e.preventDefault(); }));

// ---------------------------------------------------------------- 참고 자료 주소 (웹사이트 · 유튜브)
const isYT = u => /(^|\.)youtube\.com|youtu\.be/i.test(u);
function normUrl(u) { u = (u || "").trim(); if (!u) return ""; if (!/^https?:\/\//i.test(u) && /^[\w-]+(\.[\w-]+)+/.test(u)) u = "https://" + u; return u; }
function renderUrls() {
  if (!P.urls.length) P.urls.push({ url: "", note: "", title: "" });
  $("#urlList").innerHTML = P.urls.map((r, i) => `<div class="urlrow ${isYT(r.url) ? "yt" : ""}" data-i="${i}">
    <div class="u"><span class="kind">${isYT(r.url) ? "▶ 유튜브" : "🔗 웹"}</span><input type="url" inputmode="url" value="${esc(r.url)}" placeholder="https://www.youtube.com/watch?v=…  또는  https://…"><button class="x" title="삭제">×</button></div>
    ${r.title ? `<div class="ttl">${esc(r.title)}</div>` : ""}
    <input class="note" value="${esc(r.note)}" placeholder="이 자료에서 참고할 내용 메모 (선택) — 예: 3분 20초 센서 배치 설명">
  </div>`).join("");
  $$("#urlList .urlrow").forEach(row => {
    const i = +row.dataset.i, r = P.urls[i], inp = row.querySelector(".u input");
    inp.oninput = () => { r.url = inp.value.trim(); r.title = ""; const y = isYT(r.url); row.classList.toggle("yt", y); row.querySelector(".kind").textContent = y ? "▶ 유튜브" : "🔗 웹"; save(); };
    inp.onchange = () => { r.url = normUrl(inp.value); inp.value = r.url; fetchTitle(r); save(); };
    row.querySelector(".note").oninput = e => { r.note = e.target.value; save(); };
    row.querySelector(".x").onclick = () => { P.urls.splice(i, 1); renderUrls(); save(); };
  });
}
async function fetchTitle(r) { // 유튜브 영상 제목만 가볍게 확인 (실패해도 무관)
  if (!isYT(r.url) || r.title) return;
  try { const d = await (await fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent(r.url))).json(); if (d && d.title) { r.title = `${d.title} — ${d.author_name || ""}`; renderUrls(); save(); } } catch (e) { /* 차단되면 생략 */ }
}
function addUrls(list) {
  const urls = list.flatMap(t => String(t).match(/(https?:\/\/|\bwww\.)[^\s<>"']+/g) || []).map(normUrl).filter(u => u && !P.urls.some(r => r.url === u));
  if (!urls.length) return toast("주소(https://…)를 찾지 못했습니다");
  P.urls = P.urls.filter(r => r.url || r.note);
  urls.forEach(u => { const r = { url: u, note: "", title: "" }; P.urls.push(r); fetchTitle(r); });
  renderUrls(); save(); toast(`참고 자료 주소 ${urls.length}개를 추가했습니다`);
}
$("#addUrl").onclick = () => { P.urls.push({ url: "", note: "", title: "" }); renderUrls(); save(); const l = $$("#urlList .u input"); l[l.length - 1].focus(); };
$("#pasteUrl").onclick = async () => { try { const t = await navigator.clipboard.readText(); if (t) return addUrls([t]); } catch (e) { /* 권한 없음 */ } const l = $$("#urlList .u input"); const empty = l.find(x => !x.value) || l[l.length - 1]; empty.focus(); toast("주소칸을 길게 눌러 「붙여넣기」를 고르세요", 3000); };
dropZone($("#urlList").closest(".card"), e => { const t = dropText(e); if (t) addUrls([t]); });
$("#refCopy").onclick = async () => {
  if (!P.urls.some(r => r.url)) return toast("먼저 참고 자료 주소를 넣으세요");
  if (await copyText(Prompts.refs(P))) toast("자료 정리 프롬프트를 복사했습니다 — AI 대화창에 붙여넣으세요", 3000);
};
$("#refAns").oninput = e => { P.refAns = e.target.value; save(); };
$("#refAdd").onclick = () => {
  const t = stripFences($("#refAns").value).trim(); if (!t) return toast("AI 답변을 먼저 붙여넣으세요");
  P.docs.push({ id: uid(), name: "참고 자료 정리 (AI).txt", text: t, use: true, pages: 0, tables: 0, nimg: 0 });
  P.refAns = ""; $("#refAns").value = ""; renderDocs(); save(); toast("참고 자료 정리를 아이디어 자료로 추가했습니다");
};
// 다른 앱에서 「공유」로 넘어온 주소·글 (안드로이드 설치 앱)
(() => { const q = new URLSearchParams(location.search); const t = [q.get("url"), q.get("text"), q.get("title")].filter(Boolean).join(" "); if (t) setTimeout(() => { if (/https?:\/\//.test(t)) addUrls([t]); else { P.ideas = (P.ideas + "\n\n" + t).trim(); loadInputs(); save(); } history.replaceState(null, "", location.pathname); }, 600); })();
$$("[data-paste]").forEach(b => (b.onclick = () => pasteInto($("#" + b.dataset.paste))));
$$("[data-open]").forEach(b => (b.onclick = () => openEngine(b.dataset.open)));
$$("[data-copy]").forEach(b => (b.onclick = async () => { if (await copyText(Prompts.titles(P))) toast("제목 추천 프롬프트를 복사했습니다"); }));
$("#titleParse").onclick = () => {
  const r = parseAnswer([$("#titleAns").value]);
  const list = r.data && (r.data.titles || r.data);
  if (!Array.isArray(list) || !list.length) return toast(r.error || "제목 목록을 찾지 못했습니다", 3500);
  $("#titleList").innerHTML = list.map((t, i) => `<button data-i="${i}"><b>${esc(t.title)}</b><small>${esc(t.title_en || "")}</small>${t.why ? `<small>${esc(t.why)}</small>` : ""}</button>`).join("");
  $$("#titleList button").forEach(b => (b.onclick = () => {
    const t = list[+b.dataset.i]; P.title = t.title; P.titleEn = t.title_en || ""; P.titleEnFor = P.title;
    $("#title").value = P.title; $("#titleEn").value = P.titleEn; $$("#titleList button").forEach(x => x.classList.toggle("on", x === b)); save(); toast("제목을 정했습니다");
  }));
};

// 사진
function resizeImage(file, max = 1400) {
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => { const im = new Image(); im.onload = () => { const sc = Math.min(1, max / Math.max(im.width, im.height)); const c = document.createElement("canvas"); c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc); const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", 0.85)); }; im.onerror = rej; im.src = fr.result; }; fr.onerror = rej; fr.readAsDataURL(file); });
}
async function addPhotos(files, notify = true) {
  let n = 0;
  for (const f of files) { try { const data = await resizeImage(f); const sketch = await Figs.photoSketch(data); P.photos.push({ id: uid(), data, sketch, caption: (f.name || "그림").replace(/\.(png|jpe?g|gif|webp|heic|heif|bmp)$/i, "") }); n++; } catch (err) { toast("이미지를 읽지 못했습니다: " + (f.name || "")); } }
  renderPhotos(); save(); if (notify && n) toast(`사진 ${n}장을 추가했습니다`);
}
$("#photoFile").onchange = async e => { await addPhotos([...e.target.files]); e.target.value = ""; };
dropZone($("#photos").closest(".card"), e => { const im = [...(e.dataTransfer.files || [])].filter(f => f.type.startsWith("image/")); if (im.length) addPhotos(im); else if (e.dataTransfer.files.length) importDocs(e.dataTransfer.files); });
function renderPhotos() {
  const n = +S().figures || 0;
  $("#photos").innerHTML = P.photos.map((ph, i) => `<div class="photo"><span class="tag ${i < n ? "" : "off"}">${i < n ? "도 " + (i + 1) : "제외"}</span><button class="x" data-i="${i}">×</button><img src="${ph.sketch || ph.data}" alt=""><input data-i="${i}" value="${esc(ph.caption)}" placeholder="그림 설명"></div>`).join("");
  $$("#photos .x").forEach(b => (b.onclick = () => { P.photos.splice(+b.dataset.i, 1); renderPhotos(); save(); }));
  $$("#photos input").forEach(inp => (inp.oninput = () => { P.photos[+inp.dataset.i].caption = inp.value; save(); }));
}

// ---------------------------------------------------------------- AI 작성 (복사·붙여넣기 중계)
const engineList = () => S().order.split(",");
function sig() { return JSON.stringify([S().order]); }
function ensureStages() {
  if (P.stages.length && P.stagesSig === sig()) return;
  P.stagesSig = sig();
  P.stages = engineList().map((id, i) => ({ engine: id, role: i === 0 ? "초안 작성" : "검토·보완", status: "wait", parts: [], note: "", result: null }));
}
function stagePrompt(i) {
  const st = P.stages[i];
  if (i === 0) return Prompts.draft(P);
  const prev = P.stages[i - 1];
  return Prompts.refine(P, prev.result, P.stages.slice(0, i).map(s => ENGINES[s.engine].name).join(" → "));
}
$("#goAI").onclick = () => {
  if (!P.ideas.trim() && !P.title.trim() && !P.docs.some(d => d.use !== false && d.text)) return toast("제목이나 아이디어를 먼저 입력하세요");
  showTab("ai");
};
function badge(st) { return { wait: ["대기", ""], run: ["진행 중", "run"], done: ["완료 · 적용됨", "done"], fail: ["확인 필요", "fail"], skip: ["건너뜀", ""] }[st.status]; }
function renderStages() {
  ensureStages();
  const box = $("#stages"); box.innerHTML = "";
  P.stages.forEach((st, i) => {
    const E = ENGINES[st.engine], [bl, bc] = badge(st), ready = i === 0 || ["done", "skip"].includes(P.stages[i - 1].status) && P.stages[i - 1].result;
    const el = document.createElement("div"); el.className = `card stage ${bc}`;
    el.innerHTML = `<div class="head"><span class="n">${i + 1}</span><b>${E.name}</b><span>· ${st.role}</span><span class="badge ${bc}">${bl}</span></div>
      <div class="meta">${ready ? `프롬프트 ${stagePrompt(i).length.toLocaleString()}자 · 로그인한 ${E.name} 계정 사용` : "앞 단계가 끝나면 시작할 수 있습니다"}</div>
      <div class="row"><button class="btn" data-a="copy" ${ready ? "" : "disabled"}>① 프롬프트 복사</button><button class="btn ghost" data-a="open" ${ready ? "" : "disabled"}>② ${E.name} 열기</button></div>
      ${st.parts.length ? `<div class="meta">받은 답변 ${st.parts.length}조각 · ${st.parts.join("").length.toLocaleString()}자</div>` : ""}
      <textarea rows="4" placeholder="③ ${E.name} 답변을 여기에 붙여넣기${st.parts.length ? " (이어 받은 나머지)" : ""}" ${ready ? "" : "disabled"}></textarea>
      <div class="row"><button class="btn ghost" data-a="paste" ${ready ? "" : "disabled"}>📋 붙여넣기</button><button class="btn" data-a="check" ${ready ? "" : "disabled"}>${st.parts.length ? "이어 붙이고 확인" : "답변 확인"}</button>
      ${i > 0 && st.status !== "done" ? `<button class="btn ghost" data-a="skip" ${ready ? "" : "disabled"}>건너뛰기</button>` : ""}</div>
      <div class="extra"></div>`;
    const ta = el.querySelector("textarea"), extra = el.querySelector(".extra");
    if (st.resultMsg) extra.innerHTML = `<div class="result ${st.resultCls || ""}">${esc(st.resultMsg)}</div>`;
    if (st.truncated) extra.insertAdjacentHTML("beforeend", `<div class="row"><button class="btn" data-a="cont">「이어서」 프롬프트 복사</button><button class="btn ghost" data-a="reset">처음부터 다시</button></div>`);
    if (st.issues && st.issues.length) extra.insertAdjacentHTML("beforeend", `<div class="row"><button class="btn ghost" data-a="fix">수정 요청 프롬프트 복사 (${st.issues.length})</button></div>`);
    el.onclick = async ev => {
      const a = ev.target.dataset && ev.target.dataset.a; if (!a) return;
      if (a === "copy") { const ok = await copyText(stagePrompt(i)); if (st.status === "wait") st.status = "run"; st.t0 = st.t0 || Date.now(); log(`${E.name}: 프롬프트 복사${ok ? "" : " 실패 — 다시 눌러 주세요"} (${st.role})`); toast(ok ? `복사됨 → ${E.name}에 붙여넣어 보내세요` : "복사 실패: 다시 눌러 주세요"); renderStages(); }
      if (a === "open") { openEngine(st.engine); if (st.status === "wait") st.status = "run"; log(`${E.name} 열기`); save(); }
      if (a === "paste") pasteInto(ta);
      if (a === "cont") { await copyText(Prompts.cont()); log(`${E.name}: 「이어서」 프롬프트 복사 — 같은 대화창에 보내세요`); toast("「이어서」 복사됨 → 같은 대화창에 보내세요"); }
      if (a === "reset") { st.parts = []; st.truncated = false; st.resultMsg = ""; st.status = "run"; renderStages(); save(); }
      if (a === "fix") { await copyText(Prompts.fix(P, st.issues)); log(`${E.name}: 수정 요청 프롬프트 복사 (${st.issues.join(", ")})`); st.parts = []; st.truncated = false; toast("수정 요청 복사됨 → 같은 대화창에 보내고 새 답변을 붙여넣으세요"); renderStages(); save(); }
      if (a === "skip") { st.status = "skip"; st.result = P.stages[i - 1].result; st.resultMsg = "건너뜀 — 앞 단계 초안을 그대로 씁니다"; log(`${E.name}: 건너뜀`); finalize(); renderStages(); }
      if (a === "check") await checkStage(i, ta.value);
    };
    box.appendChild(el);
  });
  $("#goDoc").disabled = !P.draft;
  renderLog();
}
async function checkStage(i, text) {
  const st = P.stages[i], E = ENGINES[st.engine];
  if (!text.trim()) return toast("답변을 먼저 붙여넣으세요");
  st.parts.push(text);
  const r = parseAnswer(st.parts);
  if (r.truncated) { st.truncated = true; st.status = "run"; st.resultCls = "warn"; st.resultMsg = `${r.error} (지금까지 ${r.chars.toLocaleString()}자)`; log(`${E.name}: 답변이 끊김 — 이어 받기 필요`); renderStages(); save(); return; }
  if (r.error) { st.parts.pop(); st.status = "fail"; st.resultCls = "bad"; st.resultMsg = r.error; st.issues = ["출력 형식을 ```json 코드 블록 하나의 올바른 JSON 으로 맞출 것"]; log(`${E.name}: 해석 실패 — ${r.error}`); renderStages(); save(); return; }
  st.truncated = false;
  const d = normalizeDraft(r.data, S());
  if (P.title.trim()) { d.title_ko = P.title.trim(); if (P.titleEn && P.titleEnFor === P.title) d.title_en = P.titleEn; }
  const prev = i > 0 ? P.stages[i - 1].result : null;
  const ck = checkDraft(d, S());
  st.result = d; st.issues = ck.issues; st.status = "done"; st.sec = st.t0 ? Math.round((Date.now() - st.t0) / 1000) : 0;
  const delta = prev ? ` · 보완 반영 ${JSON.stringify(prev).length.toLocaleString()}자 → ${JSON.stringify(d).length.toLocaleString()}자` : "";
  st.resultCls = ck.lines.some(l => l[0] === "bad") ? "warn" : "ok";
  st.resultMsg = `✓ ${E.name} 답변을 명세서에 적용했습니다${delta}${st.sec ? ` · ${st.sec}초` : ""}\n` + ck.lines.map(l => (l[0] === "ok" ? "✓ " : l[0] === "bad" ? "✗ " : "△ ") + l[1]).join("\n");
  log(`${E.name}: 답변 적용 완료 — 청구항 ${d.claims.length}개 · 도면 ${d.drawings.length}개 · ${JSON.stringify(d).length.toLocaleString()}자`);
  finalize(); renderStages(); save();
  const adv = d.figure_advice || {}, rec = parseInt(adv.recommended, 10), nfig = +S().figures || 0;
  if (rec && rec !== nfig && String(adv.reason || "").trim() && !st.adviceAsked && P.adviceDeclined !== nfig) {
    st.adviceAsked = true;
    const go = await modal("도면 수 제안", `<p>${esc(E.name)}가 도면 수 조정을 제안했습니다.</p><div class="cmp"><div><small>설정한 도면 수</small><b>${nfig}개</b></div>→<div><small>AI 제안</small><b>${rec}개</b></div></div><p class="hint">${esc(adv.reason)}</p><p class="hint">제안을 수용하면 도면 수 변경 프롬프트가 복사됩니다. 같은 대화창에 보내고 새 답변을 붙여넣으세요.</p>`,
      [["설정대로 유지", false, "ghost"], [`제안 수용 (${rec}개)`, true]]);
    if (go) { S().figures = rec; $("#figures").value = rec; renderPhotos(); await copyText(Prompts.refig(P, rec, adv.reason)); st.parts = []; st.status = "run"; st.resultCls = "warn"; st.resultMsg = `도면 수를 ${rec}개로 바꾸는 중 — 복사된 프롬프트를 같은 대화창에 보내고 새 답변을 붙여넣으세요.`; log(`도면 수 제안 수용: ${nfig}개 → ${rec}개`); toast("도면 수 변경 프롬프트를 복사했습니다"); renderStages(); save(); }
    else { P.adviceDeclined = nfig; log(`도면 수 제안(${rec}개) 거절 — 설정한 ${nfig}개 유지`); save(); }
  }
}
function finalize() {
  const done = P.stages.filter(s => s.result && ["done", "skip"].includes(s.status));
  P.draft = done.length ? done[done.length - 1].result : null;
  if (P.draft && P.stages.every(s => ["done", "skip"].includes(s.status))) log(`AI 작성 완료: ${P.stages.filter(s => s.status === "done").map(s => ENGINES[s.engine].name).join(" → ")} 적용됨`);
  $("#goDoc").disabled = !P.draft;
}
$("#goDoc").onclick = () => showTab("doc");

// ---------------------------------------------------------------- 명세서 보기
function figures(d) {
  const n = d.drawings.length || 0, out = [];
  for (let f = 1; f <= n; f++) {
    const ph = P.photos[f - 1];
    if (ph && f <= (+S().figures || 0)) out.push({ fig: f, img: ph.sketch || ph.data });
    else { const sp = d.figure_specs.find(s => +s.fig === f); out.push({ fig: f, svg: Figs.fromSpec(sp, (d.drawings[f - 1] || {}).desc) }); }
  }
  return out;
}
function sections(d) { // [{t, text, k, i, rows, fig}]
  const B = [], s = S(); let num = 0;
  const N = () => (s.paraNum ? `【${String(++num).padStart(4, "0")}】` : "");
  const tablesFor = k => d.tables.map((t, ti) => ({ ...t, no: ti + 1 })).filter(t => (t.section || "detailed") === k);
  const sec = (h, k) => {
    B.push({ t: "h", text: h });
    const tbs = tablesFor(k);
    d[k].forEach((p, i) => { B.push({ t: "p", num: N(), text: p, k, i }); tbs.filter(t => +t.after === i).forEach(t => { B.push({ t: "p", num: N(), text: `【표 ${t.no}】 ${t.caption || ""}` }); B.push({ t: "table", rows: t.rows }); }); });
    tbs.filter(t => !(+t.after >= 0 && +t.after < d[k].length)).forEach(t => { B.push({ t: "p", num: N(), text: `【표 ${t.no}】 ${t.caption || ""}` }); B.push({ t: "table", rows: t.rows }); });
  };
  const title = d.title_ko + (d.title_en ? `{${d.title_en}}` : "");
  B.push({ t: "title", text: "【발명의 설명】" }, { t: "h", text: "【발명의 명칭】" }, { t: "p", text: title });
  sec("【기술분야】", "technical_field"); sec("【발명의 배경이 되는 기술】", "background");
  const pats = d.prior_art.filter(a => a.kind !== "npl"), npls = d.prior_art.filter(a => a.kind === "npl");
  if (d.prior_art.length) {
    B.push({ t: "h", text: "【선행기술문헌】" });
    if (pats.length) { B.push({ t: "h", text: "【특허문헌】" }); pats.forEach((a, i) => B.push({ t: "p", text: `(특허문헌 ${String(i + 1).padStart(4, "0")}) ${a.number || ""} ${a.title ? "「" + a.title + "」" : ""}`.trim() })); }
    if (npls.length) { B.push({ t: "h", text: "【비특허문헌】" }); npls.forEach((a, i) => B.push({ t: "p", text: `(비특허문헌 ${String(i + 1).padStart(4, "0")}) ${a.title || ""} ${a.number || ""} ${a.url || ""}`.trim() })); }
  }
  B.push({ t: "h", text: "【발명의 내용】" });
  sec("【해결하고자 하는 과제】", "problem"); sec("【과제의 해결 수단】", "solution"); sec("【발명의 효과】", "effects");
  if (d.drawings.length) { B.push({ t: "h", text: "【도면의 간단한 설명】" }); d.drawings.forEach((x, i) => B.push({ t: "p", num: N(), text: x.desc, k: "drawings", i })); }
  sec("【발명을 실시하기 위한 구체적인 내용】", "detailed");
  if (d.reference_signs.length) { B.push({ t: "h", text: "【부호의 설명】" }); d.reference_signs.forEach(r => B.push({ t: "p", text: `${r.sign}: ${r.name}` })); }
  B.push({ t: "title", text: "【청구범위】", pb: true });
  d.claims.forEach((c, i) => { B.push({ t: "h", text: `【청구항 ${i + 1}】` }); B.push({ t: "p", text: c, k: "claims", i }); });
  if (s.abstract && d.abstract) { B.push({ t: "title", text: "【요약서】", pb: true }, { t: "h", text: "【요약】" }, { t: "p", text: d.abstract, k: "abstract" }); if (d.drawings.length) B.push({ t: "h", text: "【대표도】" }, { t: "p", text: `도 ${+d.representative_figure || 1}` }); }
  const figs = figures(d);
  if (figs.length) { B.push({ t: "title", text: "【도면】", pb: true }); figs.forEach(f => B.push({ t: "h", text: `【도 ${f.fig}】` }, { t: "img", ...f })); }
  return B;
}
function renderDoc() {
  const d = P.draft;
  if (!d) { $("#doc").innerHTML = '<p class="empty">AI 작성 단계를 마치면 여기에 명세서가 표시됩니다.</p>'; $("#checks").innerHTML = ""; return; }
  const ck = checkDraft(d, S()), eng = P.stages.filter(s => s.status === "done").map(s => ENGINES[s.engine].name).join(" → ");
  $("#checks").innerHTML = `<div class="ok"><b>적용된 AI: ${esc(eng || "없음")}</b></div>` + ck.lines.map(l => `<div class="${l[0]}">${l[0] === "ok" ? "✓" : l[0] === "bad" ? "✗" : "△"} ${esc(l[1])}</div>`).join("") + '<div class="hint">본문을 눌러 바로 고칠 수 있습니다.</div>';
  let first = true;
  $("#doc").innerHTML = sections(d).map(b => {
    if (b.t === "title") { const h = `<h3 class="big${first ? " first" : ""}">${esc(b.text)}</h3>`; first = false; return h; }
    if (b.t === "h") return `<h3>${esc(b.text)}</h3>`;
    if (b.t === "p") return `<p>${b.num ? `<span class="num">${b.num}</span>` : ""}<span ${b.k ? `contenteditable="true" data-k="${b.k}" data-i="${b.i ?? ""}"` : ""}>${esc(b.text)}</span></p>`;
    if (b.t === "table") return `<table>${b.rows.map((r, i) => `<tr>${r.map(c => i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`).join("")}</tr>`).join("")}</table>`;
    if (b.t === "img") return `<div class="fig">${b.svg ? b.svg : `<img src="${b.img}" alt="도 ${b.fig}">`}</div>`;
    return "";
  }).join("");
  $$("#doc [contenteditable]").forEach(el => (el.onblur = () => {
    const k = el.dataset.k, i = el.dataset.i === "" ? null : +el.dataset.i, v = el.textContent.trim();
    if (k === "abstract") d.abstract = v; else if (k === "drawings") d.drawings[i].desc = v; else if (Array.isArray(d[k])) d[k][i] = v;
    save();
  }));
}
const fileName = ext => `${(P.draft?.title_ko || P.title || "특허명세서").replace(/[\\/:*?"<>|]/g, "").slice(0, 40)}_명세서.${ext}`;
async function makeDocx() {
  const blocks = [];
  for (const b of sections(P.draft)) {
    if (b.t === "p") blocks.push({ t: "p", text: (b.num || "") + b.text });
    else if (b.t === "title") blocks.push({ t: "title", text: b.text, pageBreak: !!b.pb });
    else if (b.t === "img") { try { blocks.push({ t: "img", png: await Figs.toPng(b.svg || b.img) }); } catch (e) { blocks.push({ t: "p", text: `(도 ${b.fig} 이미지 변환 실패)` }); } }
    else blocks.push(b);
  }
  return Docx.build(blocks);
}
$("#dlDocx").onclick = async () => {
  if (!P.draft) return toast("먼저 AI 작성 단계를 마치세요");
  toast("DOCX 만드는 중…");
  const blob = await makeDocx(), a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = fileName("docx"); document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000); log("DOCX 파일 생성: " + fileName("docx"));
};
$("#shareDocx").onclick = async () => {
  if (!P.draft) return toast("먼저 AI 작성 단계를 마치세요");
  const file = new File([await makeDocx()], fileName("docx"), { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: fileName("docx") }); log("DOCX 공유"); } catch (e) { /* 취소 */ } }
  else toast("이 브라우저는 파일 공유를 지원하지 않습니다. ⬇ DOCX 를 쓰세요", 3000);
};
$("#printPdf").onclick = () => { if (!P.draft) return toast("먼저 AI 작성 단계를 마치세요"); renderDoc(); setTimeout(() => window.print(), 200); };

// ---------------------------------------------------------------- 보관함
async function renderSaved() {
  const all = (await DB.all()).sort((a, b) => b.updated - a.updated);
  $("#savedList").innerHTML = all.map(p => `<div class="item"><div><b>${esc(p.draft?.title_ko || p.title || "(제목 없음)")}${p.id === P.id ? " · 지금 작업 중" : ""}</b><small>${new Date(p.updated).toLocaleString()} · ${p.draft ? "명세서 완성" : "작성 중"}</small></div><button data-o="${p.id}">열기</button><button data-d="${p.id}">삭제</button></div>`).join("") || '<p class="hint">저장된 명세서가 없습니다.</p>';
  $$("#savedList [data-o]").forEach(b => (b.onclick = async () => { P = await DB.get(b.dataset.o); loadInputs(); localStorage.setItem("lastProject", P.id); toast("불러왔습니다"); showTab(P.draft ? "doc" : "input"); }));
  $$("#savedList [data-d]").forEach(b => (b.onclick = async () => {
    if (!(await modal("삭제", "<p>이 명세서를 이 기기에서 삭제할까요? 되돌릴 수 없습니다.</p>", [["취소", false, "ghost"], ["삭제", true]]))) return;
    await DB.del(b.dataset.d); if (b.dataset.d === P.id) { P = blank(); loadInputs(); } renderSaved();
  }));
}
$("#exportJson").onclick = async () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(await DB.all())], { type: "application/json" })); a.download = `특허명세서_백업_${new Date().toISOString().slice(0, 10)}.json`; a.click(); };
$("#importJson").onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const arr = JSON.parse(await f.text()); for (const p of [].concat(arr)) if (p && p.id) await DB.put(p); toast("백업을 불러왔습니다"); renderSaved(); } catch (err) { toast("백업 파일을 읽지 못했습니다"); } e.target.value = ""; };
$("#newBtn").onclick = async () => {
  if ((P.ideas || P.title || (P.docs || []).length) && !(await modal("새 명세서", "<p>지금 작업은 보관함에 저장되어 있습니다. 새 명세서를 시작할까요?</p>", [["취소", false, "ghost"], ["새로 시작", true]]))) return;
  P = blank(); loadInputs(); save(); showTab("input");
};

// ---------------------------------------------------------------- 시작
(async () => {
  try { const id = localStorage.getItem("lastProject"); const p = id && (await DB.get(id)); if (p) P = Object.assign(blank(), p, { settings: Object.assign(blank().settings, p.settings) }); } catch (e) { console.warn(e); }
  loadInputs(); renderLog();
  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("sw.js").then(() => ($("#swState").textContent = "✓ 오프라인 사용 준비됨 (앱 파일이 이 기기에 저장되었습니다)")).catch(e => ($("#swState").textContent = "오프라인 저장 실패: " + e.message));
  } else $("#swState").textContent = "보안 연결(https)이 아니어서 오프라인 설치가 제한됩니다. Tailscale 주소(https://…ts.net)로 여세요.";
})();
