// 자동 실행: ChatGPT·Claude 에 직접 보내고 답을 받아 적용합니다.
//  - 데스크톱 앱(Windows·Mac): 앱에 내장된 엔진(window.studio)을 바로 씀
//  - 웹 버전: 같은 PC 에서 켜 둔 데스크톱 앱(127.0.0.1:8765) 또는 Mac 연결 주소로 연결
// 사용자는 창을 열거나 복사·붙여넣기 하지 않습니다. 진행 상황은 진행 창(단계·%)으로 보여 줍니다.
const sleep = ms => new Promise(r => setTimeout(r, ms));

const DESKTOP = !!(window.studio && window.studio.desktop);
const Auto = {
  ok: false, checking: null, logins: {},
  async req(path, body) { // GET(body 없음) · POST 를 내장 엔진 또는 HTTP 로
    if (DESKTOP) return window.studio.relay(path, body || {});
    const r = body === undefined ? await fetch(Auto.base() + path, { cache: "no-store" }) : await fetch(Auto.base() + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return r.json();
  },
  base() {
    const h = location.hostname;
    if (h === "127.0.0.1" || h === "localhost" || h.endsWith(".ts.net")) return location.origin; // Mac 이 직접 띄운 화면
    return (localStorage.getItem("ps_helper") || "http://127.0.0.1:8765").replace(/\/+$/, "");
  },
  async ping() {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 3500);
      const j = DESKTOP ? await window.studio.relay("/api/relay/ping") : await (await fetch(Auto.base() + "/api/relay/ping", { cache: "no-store", signal: ctl.signal })).json(); clearTimeout(t);
      Auto.ok = !!(j.ok && j.ego);
    } catch (e) { Auto.ok = false; }
    document.body.classList.toggle("auto", Auto.ok); renderAcc(); return Auto.ok;
  },
  post(path, body) { return Auto.req(path, body || {}); },
  async ask(engine, prompt, { conv = "", onProg } = {}) {
    const j = await Auto.post("/api/relay/ask", { engine, prompt, conv });
    if (!j.ok) throw new Error(j.error || "요청 실패");
    for (let miss = 0; ;) {
      await sleep(2000);
      if (Run.cancelled) { Auto.req("/api/relay/job/" + j.job + "/cancel", {}).catch(() => {}); throw new Error("취소했습니다"); }
      let s; try { s = await Auto.req("/api/relay/job/" + j.job); miss = 0; }
      catch (e) { if (++miss > 8) throw new Error("자동 실행 엔진과의 연결이 끊겼습니다"); continue; }
      if (onProg) onProg(s);
      if (s.state === "done") return { text: s.text, url: s.url || "" };
      if (s.state === "error") throw new Error(s.error || "AI 응답 실패");
    }
  },
};

// ---------------------------------------------------------------- 진행 창
const Prog = {
  steps: [], t0: 0, timer: 0,
  open(title, steps) {
    Prog.steps = steps.map(s => ({ status: "wait", frac: 0, note: "", ...s })); Prog.t0 = Date.now(); Prog.logs = [];
    $("#pgTitle").textContent = title; $("#pg").hidden = false; $("#pgMini").hidden = true; $("#pgLog").innerHTML = "";
    $("#pgBtns").innerHTML = `<button class="btn ghost" id="pgCancel">중지</button><button class="btn ghost" id="pgHide">간략히 보기</button>`;
    $("#pgCancel").onclick = () => { Run.cancelled = true; Prog.log("사용자가 중지를 눌렀습니다 — 지금 받는 답변까지만 마치고 멈춥니다"); };
    $("#pgHide").onclick = () => { $("#pg").hidden = true; $("#pgMini").hidden = false; };
    clearInterval(Prog.timer); Prog.timer = setInterval(Prog.render, 1000); Prog.render();
  },
  get(id) { return Prog.steps.find(s => s.id === id); },
  set(id, o) { Object.assign(Prog.get(id), o); Prog.render(); },
  pct() { const act = Prog.steps.filter(s => s.status !== "skip"), W = act.reduce((a, s) => a + s.w, 0) || 1; return Math.min(100, Math.round(act.reduce((a, s) => a + s.w * (s.status === "done" || s.status === "fail" ? 1 : s.frac), 0) / W * 100)); },
  log(msg) { const t = new Date().toTimeString().slice(0, 8); Prog.logs.push(`${t}  ${msg}`); $("#pgLog").insertAdjacentHTML("beforeend", `<li>${esc(`${t}  ${msg}`)}</li>`); $("#pgLog").scrollTop = 1e9; log(msg); },
  render() {
    const p = Prog.pct(), sec = Math.round((Date.now() - Prog.t0) / 1000), cur = Prog.steps.find(s => s.status === "run");
    const el = `${Math.floor(sec / 60)}분 ${String(sec % 60).padStart(2, "0")}초`;
    $("#pgBar").style.width = p + "%"; $("#pgPct").textContent = p + "%";
    $("#pgNow").textContent = cur ? `${cur.name}${cur.note ? " — " + cur.note : ""}` : "";
    $("#pgTime").textContent = `경과 ${el}`;
    $("#pgSteps").innerHTML = Prog.steps.map(s => `<li class="${s.status}"><i>${{ wait: "○", run: "◐", done: "✓", fail: "✗", skip: "–" }[s.status]}</i><span><b>${esc(s.name)}</b>${s.engine ? ` <small>${esc(ENGINES[s.engine].name)}</small>` : ""}${s.note ? `<small class="nt">${esc(s.note)}</small>` : ""}</span><em>${s.status === "run" ? Math.round(s.frac * 100) + "%" : s.status === "done" ? "완료" : s.status === "fail" ? "실패" : s.status === "skip" ? "생략" : ""}</em></li>`).join("");
    $("#pgMini").innerHTML = `<b>${p}%</b> ${esc(cur ? cur.name : $("#pgTitle").textContent)} <span>· ${el}</span>`;
  },
  finish(ok, msg, extra = []) {
    clearInterval(Prog.timer); Prog.render();
    $("#pgNow").textContent = msg; $("#pg").classList.toggle("ok", ok); $("#pg").hidden = false; $("#pgMini").hidden = true;
    $("#pgBtns").innerHTML = extra.map(([l, id, c]) => `<button class="btn ${c || ""}" id="${id}">${l}</button>`).join("") + `<button class="btn ghost" id="pgClose">닫기</button>`;
    $("#pgClose").onclick = () => { $("#pg").hidden = true; $("#pg").classList.remove("ok"); };
  },
};
$("#pgMini").onclick = () => { $("#pg").hidden = false; $("#pgMini").hidden = true; };

// ---------------------------------------------------------------- 한 단계: 보내고 · 끊기면 「이어서」 · JSON 해석
const EXPECT = { refs: 3500, figs: 1800, title: 1500, draft: 26000, refine: 28000, fix: 26000 };
function phaseNote(s, chars) {
  if (s.phase === "queue") return "차례를 기다리는 중";
  if (s.phase === "open") return "AI 창을 여는 중 (로그인 확인)";
  if (s.phase === "send") return "프롬프트를 보내는 중";
  return chars ? `답변 받는 중 ${chars.toLocaleString()}자${s.busy ? "" : " · 마무리 확인"}` : "AI가 생각하는 중";
}
async function askStep(id, engine, prompt, expect, { conv = "", json = true } = {}) {
  const parts = []; let url = conv, base = 0, q = prompt, n = 0;
  for (;;) {
    const r = await Auto.ask(engine, q, { conv: url, onProg: s => { const c = base + (s.chars || 0); Prog.set(id, { frac: Math.min(0.95, (s.phase === "answer" ? 0.08 : 0.03) + 0.87 * c / expect), note: phaseNote(s, c) }); } });
    parts.push(r.text); url = r.url || url; base += r.text.length;
    if (!json) return { text: parts.join(""), url };
    const p = parseAnswer(parts);
    if (p.truncated && n++ < 4) { Prog.log(`${ENGINES[engine].name}: 답변이 길어 끊김 → 같은 대화에 「이어서」 요청 (${n}회)`); q = Prompts.cont(); continue; }
    return { ...p, text: parts.join(""), url };
  }
}
function applyStage(i, data, url) {
  const st = P.stages[i], E = ENGINES[st.engine];
  const d = normalizeDraft(data, S());
  if (P.title.trim()) { d.title_ko = P.title.trim(); if (P.titleEn && P.titleEnFor === P.title) d.title_en = P.titleEn; }
  if (!P.title.trim() && d.title_ko) { P.title = d.title_ko; P.titleEn = d.title_en || ""; P.titleEnFor = P.title; $("#title").value = P.title; $("#titleEn").value = P.titleEn; }
  else if (!P.titleEn && d.title_en) { P.titleEn = d.title_en; P.titleEnFor = P.title; $("#titleEn").value = P.titleEn; }
  const ck = checkDraft(d, S());
  Object.assign(st, { result: d, issues: ck.issues, status: "done", conv: url, truncated: false, parts: [], sec: st.t0 ? Math.round((Date.now() - st.t0) / 1000) : 0 });
  st.resultCls = ck.lines.some(l => l[0] === "bad") ? "warn" : "ok";
  st.resultMsg = `✓ ${E.name} 답변을 자동으로 받아 적용했습니다${st.sec ? ` · ${st.sec}초` : ""}\n` + ck.lines.map(l => (l[0] === "ok" ? "✓ " : l[0] === "bad" ? "✗ " : "△ ") + l[1]).join("\n");
  finalize(); save();
  return { d, ck };
}

// ---------------------------------------------------------------- 「명세서 생성」 전체 자동 진행
const Run = { busy: false, cancelled: false };
function hasInput() { return P.ideas.trim() || P.title.trim() || P.docs.some(d => d.use !== false && d.text); }
async function needHelper() {
  await modal("자동 실행 엔진에 연결되지 않았습니다",
    `<p>창을 열거나 복사·붙여넣기 없이 자동으로 작성하려면, 이 PC 에서 <b>「특허명세서 스튜디오」 데스크톱 앱</b>(Windows·Mac)이 켜져 있어야 합니다. 앱이 로그인해 둔 ChatGPT·Claude 로 대신 보내고 답을 받아 옵니다.</p>
     <ul class="hint"><li>가장 쉬운 방법: 이 웹 화면 대신 <b>데스크톱 앱에서 바로</b> 작성하세요. 앱 안에 같은 화면이 들어 있습니다.</li>
     <li>웹 화면에서 쓰려면 앱을 켠 채로 다시 누르세요. 브라우저가 「로컬 네트워크의 기기에 접근」 허용을 물으면 <b>허용</b>을 눌러 주세요.</li>
     <li>휴대폰: 앱이 켜진 PC 에서 Tailscale 연결을 켠 뒤 ⚙ 설정의 「PC 연결 주소」에 https://…ts.net 주소를 넣으세요.</li></ul>`, [["확인", true]]);
}
async function runAll() {
  if (Run.busy) { $("#pg").hidden = false; $("#pgMini").hidden = true; return; }
  if (!hasInput()) return toast("발명 아이디어나 문서를 먼저 넣으세요");
  if (!(await Auto.ping())) return needHelper();
  ensureStages();
  const eng = engineList(), pref = Acc.pref(), urls = P.urls.some(r => r.url);
  const steps = [{ id: "prep", name: "입력 자료 정리", w: 2 }];
  if (urls && !P.docs.some(d => /^참고 자료 정리/.test(d.name))) steps.push({ id: "refs", name: "참고 주소(웹·유튜브) 내용 확인", w: 8, engine: pref });
  if (!P.title.trim()) steps.push({ id: "title", name: "특허명 도출", w: 5, engine: pref });
  if (P.cands.length && !P.photos.length) steps.push({ id: "figs", name: "도면 구성 추천·적용", w: 7, engine: pref });
  eng.forEach((e, i) => steps.push({ id: "st" + i, name: i === 0 ? "명세서 초안 작성" : "검토·보완", w: i === 0 ? 40 : 30, engine: e }));
  steps.push({ id: "check", name: "형식 점검 (청구항·도면·부호)", w: 5 }, { id: "build", name: "명세서·도면 조립", w: 3 });
  Run.busy = true; Run.cancelled = false;
  Prog.open("명세서 생성 진행 상황", steps);
  const stop = () => { if (Run.cancelled) throw new Error("중지했습니다"); };
  try {
    // 1. 준비
    Prog.set("prep", { status: "run", note: "" });
    const docN = P.docs.filter(d => d.use !== false && d.text).length;
    Prog.log(`시작: 아이디어 ${P.ideas.length.toLocaleString()}자 · 문서 ${docN}개 · 참고 주소 ${P.urls.filter(r => r.url).length}개 · 청구항 ${S().claims}개 · 도면 ${S().figures}개 · 순서 ${eng.map(e => ENGINES[e].name).join(" → ")}`);
    Prog.set("prep", { status: "done", note: `문서 ${docN}개` }); stop();
    // 2. 참고 주소
    if (Prog.get("refs")) {
      Prog.set("refs", { status: "run" });
      try { const r = await askStep("refs", pref, Prompts.refs(P), EXPECT.refs, { json: false });
        P.docs.push({ id: uid(), name: "참고 자료 정리 (AI).txt", text: stripFences(r.text).trim(), use: true, pages: 0, tables: 0, nimg: 0 }); renderDocs(); save();
        Prog.set("refs", { status: "done", note: `${r.text.length.toLocaleString()}자 정리 → 아이디어 자료에 추가` }); Prog.log("참고 주소 내용 정리 완료");
      } catch (e) { stop(); Prog.set("refs", { status: "fail", note: e.message }); Prog.log("참고 주소 확인 실패(계속 진행): " + e.message); }
    }
    stop();
    // 3. 특허명
    if (Prog.get("title")) {
      Prog.set("title", { status: "run" });
      try { const r = await askStep("title", pref, Prompts.titles(P), EXPECT.title);
        const list = r.data && (r.data.titles || r.data); if (!Array.isArray(list) || !list.length) throw new Error(r.error || "후보를 찾지 못했습니다");
        P.titleAns = r.text; $("#titleAns").value = r.text; $("#titleParse").click(); const b = $("#titleList button"); if (b) b.click();
        Prog.set("title", { status: "done", note: P.title }); Prog.log(`특허명: ${P.title} (${P.titleEn}) — 후보 ${list.length}개 중 1순위, 입력 탭에서 바꿀 수 있음`);
      } catch (e) { stop(); Prog.set("title", { status: "fail", note: e.message + " — 초안 작성에서 AI가 명칭을 정함" }); }
    }
    stop();
    // 4. 도면 구성
    if (Prog.get("figs")) {
      Prog.set("figs", { status: "run" });
      try { const r = await askStep("figs", pref, Prompts.figs(P), EXPECT.figs);
        if (!r.data || !Array.isArray(r.data.figures)) throw new Error(r.error || "도면 추천을 읽지 못했습니다");
        P.figAns = r.text; $("#figAns").value = r.text; await $("#figApply").onclick();
        Prog.set("figs", { status: "done", note: `도면 ${S().figures}개 구성` }); Prog.log(`도면 구성 적용: ${P.photos.slice(0, S().figures).map((p, i) => `도 ${i + 1} ${p.placeholder ? "새로 그림" : "자료 그림"}`).join(", ")}`);
      } catch (e) { stop(); Prog.set("figs", { status: "fail", note: e.message }); }
    }
    stop();
    // 5. 초안 → 검토·보완
    let last = -1;
    for (let i = 0; i < P.stages.length; i++) {
      const id = "st" + i, st = P.stages[i], E = ENGINES[st.engine];
      const prompt = stagePrompt(i);
      Prog.set(id, { status: "run", note: `프롬프트 ${prompt.length.toLocaleString()}자` }); st.status = "run"; st.t0 = Date.now(); save();
      Prog.log(`${E.name}: ${i === 0 ? "초안 작성" : "검토·보완"} 시작 (프롬프트 ${prompt.length.toLocaleString()}자)`);
      try {
        const r = await askStep(id, st.engine, prompt, i === 0 ? EXPECT.draft : EXPECT.refine);
        if (!r.data) throw new Error(r.error || "답변을 해석하지 못했습니다");
        const { d } = applyStage(i, r.data, r.url); last = i;
        Prog.set(id, { status: "done", note: `청구항 ${d.claims.length}개 · 도면 ${d.drawings.length}개 · ${r.text.length.toLocaleString()}자` });
        Prog.log(`${E.name}: 완료 — 청구항 ${d.claims.length}개, 도면 ${d.drawings.length}개, 선행문헌 ${d.prior_art.length}건`);
        const adv = d.figure_advice || {}; if (+adv.recommended && +adv.recommended !== +S().figures && adv.reason) Prog.log(`참고 — ${E.name} 도면 수 제안: ${adv.recommended}개 (${adv.reason})`);
      } catch (e) {
        stop();
        if (i === 0) throw new Error(`${E.name} 초안 작성 실패: ${e.message}`);
        st.status = "skip"; st.result = P.stages[i - 1].result; st.resultMsg = `자동 검토 실패 — 앞 단계 초안을 그대로 씁니다 (${e.message})`; finalize(); save();
        Prog.set(id, { status: "fail", note: e.message + " — 앞 단계 초안 사용" }); Prog.log(`${E.name}: 검토·보완 실패(앞 단계 초안 사용) — ${e.message}`);
      }
      stop();
    }
    // 6. 형식 점검 → 문제가 있으면 같은 대화에 수정 요청 1회
    Prog.set("check", { status: "run", note: "점검 중" });
    const st = P.stages[last], ck = checkDraft(P.draft, S()), bad = ck.lines.filter(l => l[0] === "bad");
    if (bad.length && st.issues && st.issues.length) {
      Prog.log(`형식 점검: 고칠 점 ${st.issues.length}개 → ${ENGINES[st.engine].name}에 자동 수정 요청`);
      Prog.set("check", { note: `고칠 점 ${st.issues.length}개 수정 요청`, engine: st.engine });
      try { const r = await askStep("check", st.engine, Prompts.fix(P, st.issues), EXPECT.fix, { conv: st.conv || "" });
        if (r.data) { const { ck: c2 } = applyStage(last, r.data, r.url); Prog.set("check", { status: "done", note: `수정 반영 · 남은 문제 ${c2.lines.filter(l => l[0] === "bad").length}개` }); }
        else Prog.set("check", { status: "done", note: "수정 답변을 읽지 못해 이전 결과 유지" });
      } catch (e) { stop(); Prog.set("check", { status: "done", note: "수정 요청 실패 — 이전 결과 유지" }); }
    } else Prog.set("check", { status: "done", note: bad.length ? `확인 필요 ${bad.length}개 (명세서 탭에서 표시)` : "문제 없음" });
    // 7. 조립
    Prog.set("build", { status: "run" });
    renderDoc(); Prog.set("build", { status: "done", note: `도면 ${P.draft.drawings.length}개 그림` });
    Prog.log("명세서 생성 완료");
    Prog.finish(true, `✓ 명세서 생성 완료 — 「명세서」 탭에서 확인하고 DOCX·PDF 로 저장하세요.`, [["명세서 보기", "pgDoc", ""]]);
    $("#pgDoc").onclick = () => { $("#pg").hidden = true; showTab("doc"); };
  } catch (e) {
    const cur = Prog.steps.find(s => s.status === "run"); if (cur) Prog.set(cur.id, { status: "fail", note: e.message });
    Prog.log("중단: " + e.message);
    const login = /로그인/.test(e.message);
    Prog.finish(false, Run.cancelled ? "중지했습니다. 받은 부분까지는 저장되어 있습니다." : `✗ ${e.message}`, login ? [["⚙ 로그인 설정 열기", "pgSet", ""]] : [["다시 시도", "pgRetry", ""]]);
    if ($("#pgSet")) $("#pgSet").onclick = () => { $("#pg").hidden = true; openSettings(); };
    if ($("#pgRetry")) $("#pgRetry").onclick = () => { Run.busy = false; runAll(); };
  } finally { Run.busy = false; renderStages(); }
}

// ---------------------------------------------------------------- 특허명 추천 · 자료 정리 · 도면 추천 — 버튼 하나로 자동
const RELAY = {
  title: { name: "특허명 추천", prompt: () => Prompts.titles(P), expect: EXPECT.title, json: true,
    apply(r) { P.titleAns = r.text; $("#titleAns").value = r.text; $("#titleRelay").open = true; $("#titleParse").click(); return "후보를 골라 주세요 (아래 목록)"; } },
  refs: { name: "참고 주소 내용 정리", prompt: () => Prompts.refs(P), expect: EXPECT.refs, json: false,
    apply(r) { P.docs.push({ id: uid(), name: "참고 자료 정리 (AI).txt", text: stripFences(r.text).trim(), use: true, pages: 0, tables: 0, nimg: 0 }); renderDocs(); return "아이디어 자료에 추가했습니다"; } },
  figs: { name: "도면 구성 추천", prompt: () => Prompts.figs(P), expect: EXPECT.figs, json: true,
    async apply(r) { P.figAns = r.text; $("#figAns").value = r.text; $("#figRelay").open = true; await $("#figApply").onclick(); return "추천 구성을 적용했습니다"; } },
};
async function autoRelay(k, engine) {
  if (Run.busy) return toast("다른 작업이 진행 중입니다");
  const R = RELAY[k]; Run.busy = true; Run.cancelled = false;
  Prog.open(R.name, [{ id: "one", name: R.name, w: 1, engine }]);
  try {
    Prog.set("one", { status: "run" }); Prog.log(`${ENGINES[engine].name}에 ${R.name} 요청`);
    const r = await askStep("one", engine, R.prompt(), R.expect, { json: R.json });
    if (R.json && !r.data) throw new Error(r.error || "답변을 해석하지 못했습니다");
    const msg = await R.apply(r); save();
    Prog.set("one", { status: "done", note: msg }); Prog.log(`${R.name} 완료 — ${msg}`);
    Prog.finish(true, `✓ ${R.name} 완료 — ${msg}`);
    setTimeout(() => { $("#pg").hidden = true; ({ title: $("#titleRelay"), refs: $("#docList"), figs: $("#figRelay") })[k].scrollIntoView({ behavior: "smooth", block: "start" }); }, 1200);
  } catch (e) {
    Prog.set("one", { status: "fail", note: e.message }); Prog.finish(false, `✗ ${e.message}`, /로그인/.test(e.message) ? [["⚙ 로그인 설정 열기", "pgSet", ""]] : []);
    if ($("#pgSet")) $("#pgSet").onclick = () => { $("#pg").hidden = true; openSettings(); };
  } finally { Run.busy = false; }
}

// ---------------------------------------------------------------- 설정 창의 「자동 실행 엔진」 부분
window.autoSettings = {
  html() {
    const st = Auto.ok ? "✓ 연결됨 — 창·복사 없이 자동 작성" : "○ 연결 안 됨 — 복사·붙여넣기 방식";
    const rows = Object.keys(ENGINES).map(id => `<div class="row sm"><b class="en">${ENGINES[id].name}</b><span class="lg" id="lg_${id}">${Auto.logins[id] == null ? "" : Auto.logins[id] ? "✓ 로그인됨" : "✗ 로그인 필요"}</span><button class="btn ghost" data-chk="${id}" ${Auto.ok ? "" : "disabled"}>로그인 확인</button><button class="btn ghost" data-elogin="${id}" ${Auto.ok ? "" : "disabled"}>로그인 창 열기</button></div>`).join("");
    if (DESKTOP) return `<div class="acc-row auto-row"><b>AI 계정 (이 앱에 저장)</b><span class="st" id="asState">${st}</span>
      <p class="hint">「로그인 창 열기」에서 ChatGPT·Claude 에 <b>한 번만</b> 로그인하세요. 로그인은 이 앱 안에 유지되어, 이후에는 창·복사 없이 자동으로 작성합니다. 비밀번호는 각 사이트에 직접 입력하며 앱이 따로 저장하지 않습니다.</p>${rows}
      <p class="hint">진행 모습을 보고 싶으면 메뉴 「AI 계정 → AI 작업 창 보이기」를 켜세요.</p></div>`;
    return `<div class="acc-row auto-row"><b>자동 실행 엔진 (PC 앱)</b><span class="st" id="asState">${st}</span>
      <p class="hint">이 PC(또는 연결한 PC)에서 켜 둔 「특허명세서 스튜디오」 데스크톱 앱이, 앱에 로그인해 둔 ChatGPT·Claude 로 대신 보내고 답을 받아 옵니다.</p>${rows}
      <label class="opt">PC 연결 주소 <small>(휴대폰은 Tailscale https://…ts.net 주소)</small><input id="helperUrl" value="${esc(Auto.base())}" inputmode="url"></label>
      <div class="row sm"><button class="btn ghost" id="helperTest">연결 확인</button></div></div>`;
  },
  bind() {
    const chk = async id => { $("#lg_" + id).textContent = "확인 중… (약 10초)"; try { const r = await Auto.post("/api/relay/check", { engine: id }); Auto.logins[id] = !!r.loggedIn; if ($("#lg_" + id)) $("#lg_" + id).textContent = r.loggedIn ? "✓ 로그인됨" : "✗ 로그인 필요 — 「로그인 창 열기」"; if (r.loggedIn) Acc.set(id, { at: Date.now() }); } catch (e) { if ($("#lg_" + id)) $("#lg_" + id).textContent = "확인 실패"; } };
    if ($("#helperTest")) $("#helperTest").onclick = async () => { localStorage.setItem("ps_helper", $("#helperUrl").value.trim()); $("#asState").textContent = "확인 중…"; const ok = await Auto.ping(); $("#asState").textContent = ok ? "✓ 연결됨 — 창·복사 없이 자동 작성" : "○ 연결 안 됨 — PC 앱이 켜져 있는지, 주소가 맞는지 확인하세요"; $$("#mBody [data-chk],#mBody [data-elogin]").forEach(b => (b.disabled = !ok)); };
    $$("#mBody [data-chk]").forEach(b => (b.onclick = () => chk(b.dataset.chk)));
    $$("#mBody [data-elogin]").forEach(b => (b.onclick = async () => { const id = b.dataset.elogin; await Auto.post("/api/relay/login", { engine: id }); $("#lg_" + id).textContent = DESKTOP ? "열린 창에서 로그인한 뒤 그 창을 닫으세요 — 자동으로 확인합니다" : "PC 앱에 열린 창에서 로그인한 뒤 「로그인 확인」을 누르세요"; }));
    window.__chkLogin = chk;
  },
};
// 데스크톱 앱: 로그인 창을 닫으면 자동으로 로그인 상태를 확인 · 처음 실행이면 로그인 안내
if (DESKTOP) {
  window.studio.onLoginClosed(id => { if (window.__chkLogin && $("#lg_" + id)) window.__chkLogin(id); else Auto.post("/api/relay/check", { engine: id }).then(r => { Auto.logins[id] = !!r.loggedIn; if (r.loggedIn) { Acc.set(id, { at: Date.now() }); toast(`✓ ${ENGINES[id].name} 로그인 완료`); } }); });
  if (!localStorage.getItem("ps_desktop_welcome")) setTimeout(async () => {
    localStorage.setItem("ps_desktop_welcome", "1");
    const go = await modal("특허명세서 스튜디오에 오신 것을 환영합니다", `<p>이 앱은 <b>ChatGPT·Claude 계정</b>으로 특허명세서를 자동으로 작성합니다. API 키는 필요 없습니다.</p>
      <ol class="hint"><li>먼저 ⚙ 설정에서 ChatGPT·Claude 에 <b>한 번씩 로그인</b>하세요. (하나만 있어도 됩니다)</li><li>입력 탭에 발명 아이디어·문서·참고 주소·사진을 넣습니다.</li><li>「✦ 명세서 생성」을 누르면 처음부터 끝까지 자동으로 진행되고, 진행률(%)이 표시됩니다.</li></ol>`, [["나중에", "later", "ghost"], ["로그인하러 가기", "login"]]);
    if (go === "login") openSettings();
  }, 900);
}

// 시작할 때와 앱으로 돌아올 때마다 엔진 연결 확인
Auto.ping();
document.addEventListener("visibilitychange", () => { if (!document.hidden) Auto.ping(); });
