// 프롬프트 만들기 · 붙여넣은 답변 해석
const ENGINES = {
  openai: { name: "ChatGPT", url: "https://chatgpt.com/" },
  claude: { name: "Claude", url: "https://claude.ai/new" },
};

function ideasFull(p) {
  const parts = [(p.ideas || "").trim()];
  (p.docs || []).filter(d => d.use !== false && d.text).forEach(d => parts.push(`[첨부 문서: ${d.name}]\n${d.text}`));
  return parts.filter(Boolean).join("\n\n");
}
function urlBlock(p) {
  const list = (p.urls || []).filter(r => r.url);
  if (!list.length) return [];
  return ["", "[참고 자료 주소 — 웹 검색·브라우징으로 각 주소를 직접 열어 기술 내용(구성, 동작, 수치, 문제점)을 확인하고 발명 설명에 반영한다. 유튜브는 영상 제목·설명·자막(스크립트)을 확인한다. 열 수 없거나 내용을 확인하지 못한 자료는 그 사실을 바탕으로 지어내지 말고 사용자 메모만 근거로 쓴다. 발명과 관련된 선행 자료이면 prior_art 에 kind \"npl\" 로 넣어 배경기술에서 인용한다.]",
    ...list.map((r, i) => `${i + 1}. ${/youtu\.?be/i.test(r.url) ? "[유튜브] " : "[웹] "}${r.url}${r.title ? ` (${r.title})` : ""}${r.note ? `\n   - 사용자 메모: ${r.note}` : ""}`)];
}

function infoBlock(p) {
  const s = p.settings, nfig = +s.figures || 0;
  const L = ["[발명 정보]", p.title
    ? `발명의 명칭(확정): ${p.title} — title_ko 에는 이 명칭을 그대로 쓰고, title_en 에는 이 명칭의 특허 영문 명칭(Title Case 번역)을 쓴다.`
    : "발명의 명칭: 미정 — 아이디어를 분석해 명칭을 짓고 title_en 에 영문 명칭을 쓴다."];
  if (p.title && p.titleEn && p.titleEnFor === p.title) L.push(`영문 명칭(확정): ${p.titleEn}`);
  L.push("아이디어 메모 및 첨부 자료 (빠짐없이 반영):", ideasFull(p) || "(대화창에 첨부한 자료 참고)");
  L.push(...urlBlock(p));
  L.push("", "[작성 조건]",
    `- 청구항 수: 정확히 ${s.claims}개`,
    `- 도면 수: 정확히 ${nfig}개` + (nfig ? "" : " (도면 없음: drawings·reference_signs·figure_specs 는 빈 배열, representative_figure 는 0)"),
    `- 요약서: ${s.abstract ? "작성" : "작성하지 않음(abstract 는 빈 문자열)"}`,
    s.priorArt ? "- 선행기술 조사: 웹 검색으로 국내 특허 2~3건, 해외 특허 2~3건, 비특허문헌 1~2건을 실제로 찾아 prior_art 와 배경기술에 반영한다."
               : "- 선행기술 조사: 하지 않음 (prior_art 는 빈 배열, 배경기술은 일반적 배경만)");
  const photos = (p.photos || []).slice(0, nfig);
  photos.forEach((ph, i) => L.push(`- 도 ${i + 1}: 사용자가 준비한 사진·그림${ph.caption ? ` 「${ph.caption}」` : ""}을 흑백 도면으로 변환해 쓴다(figure_specs 불필요). 그 구성요소에 도면부호를 붙여 도면 설명과 본문에 반영한다.`));
  for (let f = photos.length + 1; f <= nfig; f++) L.push(`- 도 ${f}: figure_specs 로 직접 설계한다 (구성 블록도·순서도·외형/구조 스케치 중 발명을 가장 잘 보여 주는 것).`);
  if ((p.photos || []).length > nfig) L.push(`- 준비한 사진 ${p.photos.length}장 중 앞의 ${nfig}장만 도면으로 쓴다. 더 많은 도면이 꼭 필요하다고 판단되면 figure_advice 에 적는다.`);
  return L.join("\n");
}

const Prompts = {
  draft(p) { return RULES + "\n\n" + infoBlock(p); },
  refine(p, draft, prevName) {
    return REFINE.replace("{prev}", prevName) + "\n출력은 ```json 코드 블록 하나에 담는다. 길어서 끊기면 「이어서」 요청 시 끊긴 다음 글자부터 이어서 출력한다.\n\n"
      + RULES + "\n\n" + infoBlock(p) + "\n\n[앞 단계 초안 JSON]\n" + JSON.stringify(draft);
  },
  cont() { return "이어서 — 앞 답변이 끊긴 바로 다음 글자부터 JSON 의 나머지만 이어서 출력해 주세요. 앞부분을 반복하지 말고 코드 블록 하나에 담아 주세요."; },
  fix(p, issues) {
    return "방금 출력한 명세서 JSON 에서 다음을 바로잡아 '전체' JSON 을 같은 형식(```json 코드 블록 하나)으로 다시 출력해 주세요.\n- "
      + issues.join("\n- ") + "\n나머지 잘 작성된 부분은 그대로 유지합니다.";
  },
  refig(p, n, reason) {
    return `방금 출력한 명세서 JSON 의 도면 수를 정확히 ${n}개로 바꿔 '전체' JSON 을 같은 형식(\`\`\`json 코드 블록 하나)으로 다시 출력해 주세요. `
      + `drawings·figure_specs·도면의 간단한 설명·본문의 도면 참조·reference_signs 를 모두 ${n}개 도면에 맞추고, figure_advice.recommended 는 ${n} 으로 둡니다.`
      + (reason ? ` (변경 이유: ${reason})` : "");
  },
  titles(p) {
    return `다음 발명 아이디어를 분석해 대한민국 특허 출원에 적합한 발명의 명칭 후보 3개를 지어 주세요.
- 발명의 대상·핵심 구성·기능이 드러나는 간결한 명사구(장치/시스템/방법 관점을 섞어서)
- 각 후보에 특허 영문 명칭 형식(Title Case)의 영어 번역을 붙임
- 다른 설명 없이 아래 JSON 하나만 \`\`\`json 코드 블록에 출력
{"titles": [{"title": "국문 명칭", "title_en": "English Title", "why": "한 줄 이유"}]}

[가칭 제목] ${p.title || ""}
[발명 아이디어]
${ideasFull(p).slice(0, 6000)}${urlBlock(p).join("\n")}`;
  },
  refs(p) {
    return `아래 참고 자료 주소를 웹 검색·브라우징으로 하나씩 직접 열어 보고, 특허 명세서 작성에 쓸 수 있도록 기술 내용을 정리해 주세요.
- 자료마다: 제목, 출처(사이트·채널명), 핵심 기술 내용(구성요소, 동작 원리, 수치·조건, 장점, 한계·문제점)을 bullet 로 정리
- 유튜브는 영상 제목·설명·자막(스크립트)을 확인해 정리하고, 자막을 볼 수 없으면 "자막 확인 불가"라고 쓰고 설명란 정보만 정리
- 열 수 없는 주소는 "확인 불가"라고만 쓰고 내용을 추측하거나 지어내지 않음
- 마지막에 「발명 아이디어와의 관계」를 3~5줄로 정리
- 정리 결과는 일반 텍스트(마크다운 가능)로, 코드 블록 없이 출력
${p.title ? `\n[발명 제목] ${p.title}` : ""}
[발명 아이디어 요지]
${(p.ideas || "").slice(0, 2000) || "(아직 없음)"}
${urlBlock(p).slice(2).join("\n")}`;
  },
};

// ---- 답변 해석
function stripFences(t) {
  return String(t || "").replace(/\r/g, "").replace(/^\s*```(?:json|JSON)?\s*$/gm, "").replace(/```/g, "");
}
function balance(t) { // 문자열 밖 괄호 균형 → 0 이면 완결
  let d = 0, inS = false, esc = false;
  for (const c of t) {
    if (inS) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inS = false; continue; }
    if (c === '"') inS = true; else if (c === "{" || c === "[") d++; else if (c === "}" || c === "]") d--;
  }
  return { depth: d, inString: inS };
}
function parseAnswer(parts) {
  const raw = parts.map(stripFences).join("");
  const i = raw.indexOf("{");
  if (i < 0) return { error: "답변에서 JSON 을 찾지 못했습니다. 답변 전체(코드 블록)를 복사했는지 확인하세요." };
  let body = raw.slice(i);
  const b = balance(body);
  if (b.depth > 0 || b.inString) return { truncated: true, error: "답변이 중간에 끊겼습니다. 「이어서」 프롬프트로 나머지를 받아 이어 붙이세요.", chars: body.length };
  body = body.slice(0, body.lastIndexOf("}") + 1);
  const tries = [body, body.replace(/,\s*([}\]])/g, "$1").replace(/[“”]/g, '"')];
  for (const t of tries) { try { return { data: JSON.parse(t), chars: t.length }; } catch (e) { var err = e; } }
  return { error: "JSON 형식 오류: " + err.message + " — 「수정 요청」 프롬프트로 다시 받아 보세요." };
}

const ARR_KEYS = ["technical_field", "background", "problem", "solution", "effects", "detailed"];
function normalizeDraft(d, s) {
  const o = Object.assign({}, d);
  ARR_KEYS.forEach(k => { const v = o[k]; o[k] = Array.isArray(v) ? v.map(String).filter(x => x.trim()) : (v ? String(v).split(/\n{2,}/) : []); });
  o.claims = (Array.isArray(o.claims) ? o.claims : []).map(c => String(typeof c === "object" ? (c.text || c.claim || "") : c).replace(/^\s*【?청구항\s*\d+】?\s*/, "").trim()).filter(Boolean);
  o.drawings = (Array.isArray(o.drawings) ? o.drawings : []).map((x, i) => typeof x === "string" ? { fig: i + 1, desc: x } : { fig: +x.fig || i + 1, desc: String(x.desc || "") });
  o.reference_signs = (Array.isArray(o.reference_signs) ? o.reference_signs : []).map(r => ({ sign: String(r.sign ?? r.number ?? ""), name: String(r.name ?? r.label ?? "") })).filter(r => r.sign);
  o.tables = Array.isArray(o.tables) ? o.tables.filter(t => Array.isArray(t.rows)) : [];
  o.figure_specs = Array.isArray(o.figure_specs) ? o.figure_specs : [];
  o.prior_art = Array.isArray(o.prior_art) ? o.prior_art : [];
  o.abstract = s.abstract ? String(o.abstract || "") : "";
  o.title_ko = String(o.title_ko || "").trim(); o.title_en = String(o.title_en || "").trim();
  return o;
}
function checkDraft(d, s) {
  const out = [], issues = [];
  const nfig = +s.figures || 0, ncl = +s.claims || 0;
  const len = JSON.stringify(d).length;
  out.push(["ok", `명세서 ${len.toLocaleString()}자 · 구체적인 내용 ${d.detailed.length}문단 · 표 ${d.tables.length}개`]);
  if (d.claims.length === ncl) out.push(["ok", `청구항 ${ncl}개 (설정과 일치)`]);
  else { out.push(["bad", `청구항 ${d.claims.length}개 — 설정 ${ncl}개와 다름`]); issues.push(`청구항을 정확히 ${ncl}개로 맞출 것`); }
  if (d.drawings.length === nfig) out.push(["ok", `도면 ${nfig}개 (설정과 일치)`]);
  else { out.push(["bad", `도면 설명 ${d.drawings.length}개 — 설정 ${nfig}개와 다름`]); issues.push(`도면을 정확히 ${nfig}개로 맞출 것(drawings·figure_specs)`); }
  if (!d.title_en) { out.push(["warn", "영문 명칭 없음"]); issues.push("title_en 에 영문 명칭을 쓸 것"); }
  const signed = d.reference_signs.filter(r => (d.detailed.join(" ")).includes(`(${r.sign})`)).length;
  if (d.reference_signs.length) out.push([signed >= d.reference_signs.length * 0.6 ? "ok" : "warn", `부호의 설명 ${d.reference_signs.length}개 중 본문 표기 ${signed}개`]);
  const c1 = d.claims[0] || "";
  if (c1) {
    const bad = c1.match(/\(\d{2,4}\)|바람직하게|대략|등을 포함/);
    out.push([bad ? "warn" : "ok", `청구항 1: ${c1.length}자` + (bad ? ` · 점검 필요 표현 「${bad[0]}」` : " · 도면부호·불명확 표현 없음")]);
    if (bad) issues.push(`청구항 1에서 「${bad[0]}」 표현을 없앨 것(도면부호·불명확 표현 금지)`);
  }
  if (s.priorArt) out.push([d.prior_art.length ? "ok" : "warn", d.prior_art.length ? `선행기술 ${d.prior_art.length}건 (번호·출처는 KIPRIS 등에서 확인 권장)` : "선행기술 없음 — AI 웹 검색이 꺼져 있었을 수 있습니다"]);
  return { lines: out, issues };
}
