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

const blank = () => ({ id: uid(), title: "", titleEn: "", titleEnFor: "", ideas: "", docs: [], urls: [], refAns: "", cands: [], figAns: "", photos: [], titleAns: "",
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
// ---------------------------------------------------------------- AI 계정 (한 번 로그인 → 같은 브라우저 로그인을 계속 사용)
const Acc = {
  get() { try { return JSON.parse(localStorage.getItem("ps_accounts")) || {}; } catch (e) { return {}; } },
  set(id, v) { const a = Acc.get(); if (v) a[id] = v; else delete a[id]; localStorage.setItem("ps_accounts", JSON.stringify(a)); renderAcc(); },
  pref() { return localStorage.getItem("ps_pref") || "openai"; },
  prefill() { return localStorage.getItem("ps_prefill") !== "0"; },
};
const LOGIN_URL = { openai: "https://chatgpt.com/auth/login", claude: "https://claude.ai/login" };
const MAX_URL = 40000; // 이보다 긴 주소는 ChatGPT·Claude 서버가 거절함 (실측)
function engineUrl(id, prompt) {
  const base = ENGINES[id].url; if (!prompt || !Acc.prefill()) return base;
  const u = base + (base.includes("?") ? "&" : "?") + "q=" + encodeURIComponent(prompt);
  return u.length <= MAX_URL ? u : base;
}
// ChatGPT·Claude 는 다른 사이트가 연 창을 다시 조종하지 못하게 막으므로(COOP) 대개 새 탭이 열립니다. 로그인은 브라우저가 유지합니다.
const tabs = {};
function openTab(url, id) {
  const old = tabs[id];
  if (old && !old.closed) { try { old.location.href = url; old.focus(); return old; } catch (e) { /* 연결이 끊긴 창 → 새로 열기 */ } }
  const w = window.open(url, "ps_" + id);
  if (!w) toast("팝업이 차단되었습니다 — 브라우저 설정에서 이 사이트의 팝업을 허용하세요", 4500); else { tabs[id] = w; try { w.focus(); } catch (e) { /* 다른 사이트 창 */ } }
  return w;
}
const openEngine = id => openTab(engineUrl(id), id);
async function sendTo(id, prompt, what = "프롬프트") {
  const E = ENGINES[id], url = engineUrl(id, prompt), pre = url !== ENGINES[id].url;
  const cp = copyText(prompt); // 창이 바뀌기 전에 복사부터 시작
  openTab(url, id);
  const ok = await cp;
  if (!Acc.get()[id]) Acc.set(id, { at: Date.now() });
  toast(pre ? `${E.name} 입력칸에 ${what}를 채워 열었습니다 — 전송만 누르세요` : ok ? `${what} 복사됨 → ${E.name} 입력칸에 붙여넣고 보내세요` : `${E.name}을 열었습니다 — 이 앱의 「복사만」을 누른 뒤 붙여넣으세요`, 4500);
  return { pre, ok };
}
function renderAcc() {
  const a = Acc.get(), el = $("#accLine"); if (!el) return;
  const an = $("#autoNote"); if (an) an.innerHTML = typeof Auto !== "undefined" && Auto.ok ? "✓ 자동 실행 준비됨 — 누르면 창·복사 없이 처음부터 끝까지 자동으로 작성하고 진행률(%)을 보여 줍니다." : "○ 자동 실행 엔진 미연결 — PC 에서 「특허명세서 스튜디오」 앱을 켜면 자동 작성됩니다. (지금은 복사·붙여넣기 방식)";
  el.innerHTML = (typeof Auto !== "undefined" && Auto.ok ? `<span class="chip on">⚡ 자동 실행${window.studio ? "" : " (PC 앱)"}</span>` : `<span class="chip">수동 (복사·붙여넣기)</span>`) + Object.keys(ENGINES).map(id => `<span class="chip ${a[id] ? "on" : ""}">${a[id] ? "✓" : "○"} ${ENGINES[id].name}</span>`).join("") + `<button class="btn ghost sm" id="accSet">⚙ AI 계정 설정</button>`;
  $("#accSet").onclick = openSettings;
}
async function openSettings() {
  const a = Acc.get(), d = t => new Date(t).toLocaleDateString("ko-KR");
  const body = (window.autoSettings ? autoSettings.html() : "") + `<div class="webonly"><p class="hint">ChatGPT·Claude는 <b>이 브라우저에서 한 번만 로그인</b>하면 로그인이 유지됩니다(보통 수 주~수개월). 이 앱은 비밀번호를 받거나 저장하지 않고, 보낼 때마다 같은 브라우저의 로그인 상태 그대로 새 탭을 엽니다(다 쓴 탭은 닫아도 됩니다).</p>
    ${Object.keys(ENGINES).map(id => `<div class="acc-row"><b>${ENGINES[id].name}</b><span class="st">${a[id] ? `✓ 연결됨 (${d(a[id].at)})` : "○ 아직 연결 안 됨"}</span>
      <div class="row sm"><button class="btn ghost" data-login="${id}">① 로그인 창 열기</button><button class="btn" data-done="${id}">② 로그인 완료</button>${a[id] ? `<button class="btn ghost" data-off="${id}">연결 해제</button>` : ""}</div></div>`).join("")}
    </div><label class="opt">주로 쓸 AI (특허명·도면 추천)<select id="prefSel"><option value="openai">ChatGPT</option><option value="claude">Claude</option></select></label>
    <div class="webonly"><label class="chk"><input type="checkbox" id="prefillChk" ${Acc.prefill() ? "checked" : ""}> 보낼 때 AI 입력칸에 프롬프트를 자동으로 채우기 (약 4천 자 이하)</label>
    <p class="hint">로그인을 다시 묻는다면 그 창에서 한 번 로그인하면 이후 유지됩니다. 비공개(시크릿) 창이나 방문 기록·쿠키 삭제 후에는 다시 로그인해야 합니다. 휴대폰에 ChatGPT·Claude 앱이 있으면 그 앱으로 열릴 수 있습니다.</p></div>`;
  const pr = modal("⚙ AI 계정 설정", body, [["닫기", true]]);
  if (window.autoSettings) autoSettings.bind();
  $("#prefSel").value = Acc.pref();
  $("#prefSel").onchange = e => localStorage.setItem("ps_pref", e.target.value);
  $("#prefillChk").onchange = e => localStorage.setItem("ps_prefill", e.target.checked ? "1" : "0");
  $$("#mBody [data-login]").forEach(b => (b.onclick = () => { openTab(LOGIN_URL[b.dataset.login], b.dataset.login); toast("열린 창에서 로그인한 뒤 이 앱으로 돌아와 「② 로그인 완료」를 누르세요", 4500); }));
  $$("#mBody [data-done]").forEach(b => (b.onclick = () => { Acc.set(b.dataset.done, { at: Date.now() }); $("#modal").hidden = true; toast(`${ENGINES[b.dataset.done].name} 연결됨 — 다음부터 바로 열립니다`); openSettings(); }));
  $$("#mBody [data-off]").forEach(b => (b.onclick = () => { Acc.set(b.dataset.off, null); $("#modal").hidden = true; openSettings(); }));
  await pr;
}
$("#setBtn").onclick = openSettings;
if (window.studio) document.body.classList.add("desk");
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
  P.docs = P.docs || []; P.urls = P.urls || []; P.refAns = P.refAns || ""; P.cands = P.cands || []; P.figAns = P.figAns || "";
  $("#figAns").value = P.figAns; $("#figResult").innerHTML = ""; renderCands();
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
      <div class="mt">${esc(d.error || `${d.pages ? d.pages + "쪽 · " : ""}${fmtN(d.text.length)}자${d.tables ? ` · 표 ${d.tables}개` : ""}${d.nimg ? ` · 그림 ${d.nimg}개 → 도면 후보` : ""}`)}</div>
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
      if (r.images && r.images.length) doc.nimg = await addCands(r.images, f.name);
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
const relayPrompt = k => k === "title" ? Prompts.titles(P) : k === "refs" ? Prompts.refs(P) : Prompts.figs(P);
const relayName = { title: "특허명 추천 프롬프트", refs: "자료 정리 프롬프트", figs: "도면 추천 프롬프트" };
function relayReady(k) {
  if (k === "refs" && !P.urls.some(r => r.url)) return toast("먼저 참고 자료 주소를 넣으세요"), false;
  if (k !== "refs" && !P.ideas.trim() && !P.title.trim() && !P.docs.some(d => d.use !== false && d.text)) return toast("발명 아이디어나 문서를 먼저 넣으세요"), false;
  return true;
}
$$("[data-copy]").forEach(b => (b.onclick = async () => { if (!relayReady(b.dataset.copy)) return; if (await copyText(relayPrompt(b.dataset.copy))) toast(relayName[b.dataset.copy] + "를 복사했습니다"); }));
$$("[data-send]").forEach(b => (b.onclick = () => { const k = b.dataset.send; if (!relayReady(k)) return; if (typeof Auto !== "undefined" && Auto.ok) return autoRelay(k, b.dataset.eng); sendTo(b.dataset.eng, relayPrompt(k), relayName[k]); }));
$("#titleFromIdeas").onclick = () => { if (!relayReady("title")) return; if (typeof Auto !== "undefined" && Auto.ok) return autoRelay("title", Acc.pref()); $("#titleRelay").open = true; sendTo(Acc.pref(), Prompts.titles(P), "특허명 추천 프롬프트"); setTimeout(() => $("#titleRelay").scrollIntoView({ behavior: "smooth", block: "start" }), 300); };
$("#titleParse").onclick = () => {
  const r = parseAnswer([$("#titleAns").value]);
  const list = r.data && (r.data.titles || r.data);
  if (!Array.isArray(list) || !list.length) return toast(r.error || "제목 목록을 찾지 못했습니다", 3500);
  $("#titleList").innerHTML = list.map((t, i) => `<button data-i="${i}"><b>${esc(t.title)}</b><small>${esc(t.title_en || "")}${t.type ? ` · ${esc(t.type)}` : ""}</small>${t.why ? `<small>${esc(t.why)}</small>` : ""}</button>`).join("");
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
const KIND = { block: "구성 블록도", flow: "순서도", sketch: "외형·구조도", photo: "사진·그림" };
function renderPhotos() {
  const n = +S().figures || 0;
  $("#photos").innerHTML = P.photos.map((ph, i) => `<div class="photo ${ph.placeholder ? "slot" : ""}"><span class="tag ${i < n ? "" : "off"}">${i < n ? "도 " + (i + 1) : "제외"}</span><button class="x" data-i="${i}">×</button>
    ${ph.placeholder ? `<div class="slot-in">✎ AI가 그릴 도면<b>${esc(KIND[ph.kind] || "자동 선택")}</b></div>` : `<img src="${ph.sketch || ph.data}" alt="">`}
    <div class="mv"><button data-mv="-1" data-i="${i}" title="앞으로">◀</button><button data-mv="1" data-i="${i}" title="뒤로">▶</button></div>
    <input data-i="${i}" value="${esc(ph.caption)}" placeholder="${ph.placeholder ? "도면 내용 (예: 전체 구성)" : "그림 설명"}"></div>`).join("");
  $$("#photos .x").forEach(b => (b.onclick = () => { P.photos.splice(+b.dataset.i, 1); renderPhotos(); renderCands(); save(); }));
  $$("#photos input").forEach(inp => (inp.oninput = () => { P.photos[+inp.dataset.i].caption = inp.value; save(); }));
  $$("#photos [data-mv]").forEach(b => (b.onclick = () => { const i = +b.dataset.i, j = i + +b.dataset.mv; if (j < 0 || j >= P.photos.length) return; [P.photos[i], P.photos[j]] = [P.photos[j], P.photos[i]]; renderPhotos(); save(); }));
}
$("#addSlot").onclick = () => { P.photos.push({ id: uid(), placeholder: true, kind: "", caption: "" }); if (P.photos.length > (+S().figures || 0)) { S().figures = P.photos.length; $("#figures").value = S().figures; } renderPhotos(); save(); };

// ---------------------------------------------------------------- 도면 후보 (문서 속 그림 · 링크 그림) + 자동 추천 점수
async function judge(dataUrl) { // 흰 바탕·무채색 비율로 도식(선 그림)인지 사진인지 판단
  const im = new Image(); im.src = dataUrl; await im.decode();
  const c = document.createElement("canvas"); c.width = c.height = 48; const g = c.getContext("2d"); g.drawImage(im, 0, 0, 48, 48);
  const d = g.getImageData(0, 0, 48, 48).data; let white = 0, sat = 0;
  for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); if (mn > 232) white++; sat += (mx - mn) / 255; }
  const n = d.length / 4, gray = []; for (let i = 0; i < d.length; i += 4) gray.push((d[i] + d[i + 1] + d[i + 2]) / 3);
  const hash = []; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { let v = 0; for (let k = 0; k < 36; k++) v += gray[(y * 6 + (k / 6 | 0)) * 48 + x * 6 + k % 6]; hash.push(v / 36); }
  const avg = hash.reduce((a, b) => a + b, 0) / 64;
  return { w: im.naturalWidth, h: im.naturalHeight, white: white / n, sat: sat / n, hash: hash.map(v => (v > avg ? 1 : 0)).join("") };
}
function scoreCand(c) {
  let sc = c.kind === "도식" ? 2 : 1;
  if (/(도\s*\d|fig|그림\s*\d|구성|블록|순서|흐름|단면|사시|평면|정면|측면|분해|구조|회로|block|diagram|flow|view)/i.test(c.context || "")) sc += 1.5;
  if (Math.min(c.w, c.h) >= 400) sc += 0.5;
  if (c.w / c.h > 4 || c.h / c.w > 4 || Math.max(c.w, c.h) < 160) sc -= 2.5; // 띠 배너·아이콘·로고
  return Math.round(sc * 10) / 10;
}
async function addCands(images, from) {
  let n = 0;
  for (const it of images) {
    try {
      const data = await resizeImage(it.blob, 1400), j = await judge(data);
      const c = { id: uid(), data, from, context: it.context || "", w: j.w, h: j.h, kind: j.white > 0.45 && j.sat < 0.12 ? "도식" : "사진" };
      c.score = scoreCand(c); if (c.score < 0) continue;
      c.hash = j.hash; // 같은 그림(워드·PDF에 함께 든 그림 등)은 한 번만
      const dup = P.cands.concat(P.photos).find(o => o.hash && [...o.hash].filter((b, k) => b !== c.hash[k]).length <= 4 && Math.abs(o.w / o.h - c.w / c.h) < 0.06);
      if (dup) { if (!dup.context && c.context) dup.context = c.context; continue; }
      P.cands.push(c); n++;
    } catch (e) { /* 그림을 못 읽으면 건너뜀 */ }
  }
  renderCands(); return n;
}
const usedIds = () => new Set(P.photos.map(p => p.cand).filter(Boolean));
function topCands() { const n = +S().figures || 0, used = usedIds(); return P.cands.filter(c => !used.has(c.id)).sort((a, b) => b.score - a.score).slice(0, Math.max(1, Math.min(n || 3, 4))).filter(c => c.score >= 2.5); }
function renderCands() {
  P.cands = P.cands || [];
  $("#candBox").hidden = !P.cands.length;
  if (!P.cands.length) return;
  const used = usedIds(), top = new Set(topCands().map(c => c.id));
  $("#candInfo").textContent = `${P.cands.length}개 · ★ 추천 ${top.size}개`;
  $("#cands").innerHTML = P.cands.map((c, i) => `<div class="cand ${used.has(c.id) ? "used" : ""}">
    ${top.has(c.id) ? `<span class="star">★ 추천</span>` : ""}<button class="x" data-rm="${i}">×</button>
    <img src="${c.data}" alt=""><div class="ci"><b>C${i + 1} · ${esc(c.kind)}</b><small>${esc(c.from)}${c.context ? " · " + esc(c.context) : ""}</small></div>
    <button class="btn ${used.has(c.id) ? "ghost" : ""} sm" data-use="${i}" ${used.has(c.id) ? "disabled" : ""}>${used.has(c.id) ? "✓ 도면에 넣음" : "도면에 넣기"}</button></div>`).join("");
  $$("#cands [data-use]").forEach(b => (b.onclick = async () => { await useCand(P.cands[+b.dataset.use]); renderPhotos(); renderCands(); save(); toast("도면에 넣었습니다"); }));
  $$("#cands [data-rm]").forEach(b => (b.onclick = () => { P.cands.splice(+b.dataset.rm, 1); renderCands(); save(); }));
}
async function candPhoto(c, caption) { return { id: uid(), cand: c.id, hash: c.hash, w: c.w, h: c.h, data: c.data, sketch: await Figs.photoSketch(c.data), caption: caption || candCaption(c) }; }
function candCaption(c) { const t = (c.context || "").split(" / ")[0].replace(/[【】\[\]]/g, "").replace(/^\d+쪽\s*·\s*/, "").trim().slice(0, 40); return !t ? c.from : /^(도|그림|fig\.?|figure)\s*\d+$/i.test(t) ? `${c.from.replace(/\.[^.]+$/, "")} ${t}` : t; }
async function useCand(c, at) {
  const ph = await candPhoto(c);
  const slot = P.photos.findIndex(p => p.placeholder && !p.caption); // 빈 AI 도면 칸이 있으면 그 자리에
  if (at != null) P.photos.splice(at, 0, ph); else if (slot >= 0) P.photos[slot] = ph; else P.photos.push(ph);
  if (P.photos.filter(p => !p.placeholder).length > (+S().figures || 0)) { S().figures = Math.min(20, P.photos.length); $("#figures").value = S().figures; }
}
$("#candTop").onclick = async () => { const t = topCands(); if (!t.length) return toast("추천할 후보가 없습니다 — 원하는 그림의 「도면에 넣기」를 누르세요"); for (const c of t) await useCand(c); renderPhotos(); renderCands(); save(); toast(`추천 후보 ${t.length}개를 도면에 넣었습니다`); };
$("#candClear").onclick = () => { P.cands = []; renderCands(); save(); };

// ---- AI 도면 구성 추천 적용
$("#figAns").oninput = e => { P.figAns = e.target.value; save(); };
$("#figApply").onclick = async () => {
  const r = parseAnswer([$("#figAns").value]);
  if (r.truncated) return toast("답변이 끊겼습니다 — AI에게 「이어서」를 요청해 나머지도 붙여넣으세요", 4000);
  const d = r.data; if (!d || !Array.isArray(d.figures) || !d.figures.length) return toast(r.error || "도면 추천(JSON)을 찾지 못했습니다", 3500);
  const figs = d.figures.slice().sort((a, b) => (+a.fig || 0) - (+b.fig || 0)).slice(0, 20), byKey = {};
  P.photos.forEach((p, i) => (byKey["P" + (i + 1)] = p)); P.cands.forEach((c, i) => (byKey["C" + (i + 1)] = c));
  const next = [], used = new Set(), lines = [];
  for (const f of figs) {
    const key = String(f.use || "").toUpperCase().trim(), src = byKey[key], title = String(f.title || "").trim().replace(/^도\s*\d+\s*[은는]\s*/, "").replace(/\.$/, "").replace(/이다$/, "").replace(/\s*(을|를)\s*나타낸\s*도면$/, "").trim();
    if (src && !used.has(key)) { used.add(key); next.push(key[0] === "C" ? await candPhoto(src, title || undefined) : Object.assign(src, title && !src.caption ? { caption: title } : {})); lines.push(`도 ${next.length}: ${key} 사용 — ${f.reason || title}`); }
    else { next.push({ id: uid(), placeholder: true, kind: ["block", "flow", "sketch"].includes(f.kind) ? f.kind : "", caption: title }); lines.push(`도 ${next.length}: 새로 그림 (${["block", "flow", "sketch"].includes(f.kind) ? KIND[f.kind] : "형태 자동"})${key && key !== "NEW" && !src ? ` — ${key} 를 찾지 못해 새로 그림` : ""} — ${f.reason || title}`); }
  }
  const rest = P.photos.filter((p, i) => !used.has("P" + (i + 1)) && !p.placeholder);
  P.photos = next.concat(rest); S().figures = next.length; $("#figures").value = next.length;
  const webs = Array.isArray(d.web_images) ? d.web_images.filter(w => /^https?:\/\//.test(w.image_url || w.page_url || "")) : [];
  $("#figResult").innerHTML = `<div class="result ok">도면 ${next.length}개 구성을 적용했습니다.${rest.length ? ` (쓰지 않은 사진 ${rest.length}장은 뒤로 뺌)` : ""}</div><ul class="fig-why">${lines.map(l => `<li>${esc(l)}</li>`).join("")}</ul>`
    + (webs.length ? `<h4>링크된 사이트에서 찾은 참고 그림</h4><div class="webimgs">${webs.map((w, i) => `<div class="webimg" data-w="${i}">${w.image_url ? `<img src="${esc(w.image_url)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}<small>${esc(w.desc || "")}${w.for_fig ? ` (도 ${esc(w.for_fig)}용)` : ""}</small><div class="row sm">${w.image_url ? `<button class="btn sm" data-add="${i}">후보로 가져오기</button>` : ""}<a class="btn ghost sm" href="${esc(w.page_url || w.image_url)}" target="_blank" rel="noopener">페이지 열기</a></div></div>`).join("")}</div>` : "");
  $$("#figResult [data-add]").forEach(b => (b.onclick = async () => {
    const w = webs[+b.dataset.add];
    try { const res = await fetch(w.image_url, { mode: "cors", referrerPolicy: "no-referrer" }); if (!res.ok) throw 0; const blob = await res.blob(); if (!blob.type.startsWith("image/")) throw 0;
      const n = await addCands([{ blob, context: w.desc || "" }], new URL(w.page_url || w.image_url).hostname); toast(n ? "도면 후보에 추가했습니다" : "그림을 쓸 수 없습니다"); save();
    } catch (e) { toast("이 사이트는 그림을 직접 가져오지 못하게 막아 두었습니다 — 「페이지 열기」에서 그림을 저장한 뒤 📷 사진 추가로 넣으세요", 6000); }
  }));
  log(`AI 도면 구성 추천 적용: ${next.length}개`); renderPhotos(); renderCands(); save(); toast("도면 구성 추천을 적용했습니다");
};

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
$("#goAI").onclick = async () => {
  if (!P.ideas.trim() && !P.title.trim() && !P.docs.some(d => d.use !== false && d.text)) return toast("제목이나 아이디어를 먼저 입력하세요");
  if (typeof Auto !== "undefined" && (Auto.ok || (await Auto.ping()))) return runAll();
  const go = await modal("자동 실행 엔진 없음", `<p>지금은 자동 실행 엔진에 연결되어 있지 않아 <b>복사·붙여넣기 방식</b>으로만 작성할 수 있습니다.</p><p class="hint">창·복사 없이 자동으로 만들려면 이 PC 에서 「특허명세서 스튜디오」 데스크톱 앱(Windows·Mac)을 켠 뒤 다시 누르세요. 휴대폰은 ⚙ 설정에서 PC 연결 주소(Tailscale)를 넣으면 됩니다.</p>`, [["다시 연결 확인", "retry", "ghost"], ["복사·붙여넣기로 진행", "manual"]]);
  if (go === "retry") return $("#goAI").onclick();
  showTab("ai");
};
$("#runAll2").onclick = () => runAll();
function badge(st) { return { wait: ["대기", ""], run: ["진행 중", "run"], done: ["완료 · 적용됨", "done"], fail: ["확인 필요", "fail"], skip: ["건너뜀", ""] }[st.status]; }
function renderStages() {
  ensureStages();
  const box = $("#stages"); box.innerHTML = "";
  P.stages.forEach((st, i) => {
    const E = ENGINES[st.engine], [bl, bc] = badge(st), ready = i === 0 || ["done", "skip"].includes(P.stages[i - 1].status) && P.stages[i - 1].result;
    const el = document.createElement("div"); el.className = `card stage ${bc}`;
    el.innerHTML = `<div class="head"><span class="n">${i + 1}</span><b>${E.name}</b><span>· ${st.role}</span><span class="badge ${bc}">${bl}</span></div>
      <div class="meta">${ready ? `프롬프트 ${stagePrompt(i).length.toLocaleString()}자 · 로그인한 ${E.name} 계정 사용` : "앞 단계가 끝나면 시작할 수 있습니다"}</div>
      <div class="row"><button class="btn" data-a="send" ${ready ? "" : "disabled"}>① ${E.name}로 보내기</button><button class="btn ghost" data-a="copy" ${ready ? "" : "disabled"}>복사만</button><button class="btn ghost" data-a="open" ${ready ? "" : "disabled"}>${E.name} 창 열기</button></div>
      ${st.parts.length ? `<div class="meta">받은 답변 ${st.parts.length}조각 · ${st.parts.join("").length.toLocaleString()}자</div>` : ""}
      <textarea rows="4" placeholder="② ${E.name} 답변을 여기에 붙여넣기${st.parts.length ? " (이어 받은 나머지)" : ""}" ${ready ? "" : "disabled"}></textarea>
      <div class="row"><button class="btn ghost" data-a="paste" ${ready ? "" : "disabled"}>📋 붙여넣기</button><button class="btn" data-a="check" ${ready ? "" : "disabled"}>${st.parts.length ? "이어 붙이고 확인" : "답변 확인"}</button>
      ${i > 0 && st.status !== "done" ? `<button class="btn ghost" data-a="skip" ${ready ? "" : "disabled"}>건너뛰기</button>` : ""}</div>
      <div class="extra"></div>`;
    const ta = el.querySelector("textarea"), extra = el.querySelector(".extra");
    if (st.resultMsg) extra.innerHTML = `<div class="result ${st.resultCls || ""}">${esc(st.resultMsg)}</div>`;
    if (st.truncated) extra.insertAdjacentHTML("beforeend", `<div class="row"><button class="btn" data-a="cont">「이어서」 프롬프트 복사</button><button class="btn ghost" data-a="reset">처음부터 다시</button></div>`);
    if (st.issues && st.issues.length) extra.insertAdjacentHTML("beforeend", `<div class="row"><button class="btn ghost" data-a="fix">수정 요청 프롬프트 복사 (${st.issues.length})</button></div>`);
    el.onclick = async ev => {
      const a = ev.target.dataset && ev.target.dataset.a; if (!a) return;
      if (a === "send") { const pr = stagePrompt(i); const r = await sendTo(st.engine, pr, "명세서 작성 프롬프트"); if (st.status === "wait") st.status = "run"; st.t0 = st.t0 || Date.now(); log(`${E.name}: 프롬프트 보냄 (${st.role}${r.pre ? ", 입력칸 자동 채움" : r.ok ? ", 복사됨 — 붙여넣기 필요" : ", 복사 실패"})`); renderStages(); save(); return; }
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
    if (ph && !ph.placeholder && f <= (+S().figures || 0)) out.push({ fig: f, img: ph.sketch || ph.data });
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
  loadInputs(); renderLog(); renderAcc();
  if (window.studio) { const el = $("#swState"); if (el) el.textContent = "✓ 데스크톱 앱 — 화면과 자료가 이 PC 에 저장되어 인터넷 없이도 열립니다 (AI 작성에만 인터넷 필요)"; }
  else if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("sw.js").then(() => ($("#swState").textContent = "✓ 오프라인 사용 준비됨 (앱 파일이 이 기기에 저장되었습니다)")).catch(e => ($("#swState").textContent = "오프라인 저장 실패: " + e.message));
  } else $("#swState").textContent = "보안 연결(https)이 아니어서 오프라인 설치가 제한됩니다. Tailscale 주소(https://…ts.net)로 여세요.";
})();
