"use strict";
/* 우리 단톡 연말결산 — 파싱·통계·시상·MBTI 추정 (전부 브라우저 안에서 실행, 네트워크 전송 없음) */

/* ===== 1. 카톡 내보내기 파일 파싱 ===== */
function to24(ap, h) { h = +h; if (ap === "오후" && h < 12) h += 12; if (ap === "오전" && h === 12) h = 0; return h; }
const SYS_RE = /님이 (들어왔습니다|나갔습니다|초대했습니다)|님을 (초대했습니다|내보냈습니다)|채팅방 관리자|메시지를 가렸습니다|방장이 /;
const RE_PC = /^\[(.+?)\] \[(?:(오전|오후) )?(\d{1,2}):(\d{2})\] ?(.*)$/;
const RE_PCDATE = /^-{3,} (\d{4})년 (\d{1,2})월 (\d{1,2})일/;
const DATE_P = "(\\d{4})(?:년 |\\. ?)(\\d{1,2})(?:월 |\\. ?)(\\d{1,2})(?:일|\\.)";
const RE_MOB = new RegExp("^" + DATE_P + ",? (?:(오전|오후) )?(\\d{1,2}):(\\d{2}), (.+?) : (.*)$");
const RE_MOBPREFIX = new RegExp("^" + DATE_P + ",? (?:(오전|오후) )?\\d{1,2}:\\d{2},");
const RE_DATEONLY = new RegExp("^" + DATE_P + "( [가-힣]요일)?( (오전|오후) \\d{1,2}:\\d{2})?\\s*$");

function parseCSV(text) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; }
    else f += c;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  return rows;
}

function parseKakao(raw) {
  const text = raw.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  let room = "";
  const m0 = (lines[0] || "").match(/^(.*?) ?님과 카카오톡 대화/);
  if (m0) room = m0[1].trim();
  const msgs = [];
  if (/^Date,User,Message/.test(lines[0])) {           // Mac CSV
    parseCSV(text).slice(1).forEach(r => {
      const m = (r[0] || "").match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/);
      if (m && r[1]) msgs.push({ ts: new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime(), name: r[1], text: (r[2] || "").trim() });
    });
    return { room, fmt: "Mac CSV", msgs };
  }
  let cur = null, curDate = null, nPC = 0, nMob = 0;
  for (let i = 0; i < lines.length; i++) {
    const L = lines[i]; let m;
    if (i < 4 && (/카카오톡 대화/.test(L) || /^저장한 날짜/.test(L))) continue;
    if ((m = L.match(RE_PCDATE))) { curDate = [+m[1], +m[2], +m[3]]; cur = null; continue; }
    if (curDate && (m = L.match(RE_PC))) {
      cur = { ts: new Date(curDate[0], curDate[1] - 1, curDate[2], to24(m[2], m[3]), +m[4]).getTime(), name: m[1], text: m[5] };
      msgs.push(cur); nPC++; continue;
    }
    if ((m = L.match(RE_MOB))) {
      cur = { ts: new Date(+m[1], +m[2] - 1, +m[3], to24(m[4], m[5]), +m[6]).getTime(), name: m[7], text: m[8] };
      msgs.push(cur); nMob++; continue;
    }
    if (RE_MOBPREFIX.test(L) || RE_DATEONLY.test(L) || SYS_RE.test(L)) { cur = null; continue; }
    if (cur) cur.text += "\n" + L;
  }
  msgs.forEach(x => { x.text = x.text.trim(); });
  return { room, fmt: nPC >= nMob ? "PC(윈도우)" : "모바일(안드로이드·아이폰)", msgs };
}

/* ===== 2. 메시지 종류 · 단어 ===== */
function kindOf(t) {
  if (t === "사진" || /^사진 \d+장$/.test(t)) return "photo";
  if (/^이모티콘/.test(t) || t === "(이모티콘)") return "emo";
  if (t === "동영상") return "video";
  if (t === "삭제된 메시지입니다.") return "del";
  if (/^파일: /.test(t)) return "file";
  if (/^음성메시지/.test(t) || /^(보이스톡|페이스톡)/.test(t)) return "etc";
  return "text";
}
const STOP = new Set("그냥 진짜 근데 나도 너도 너무 오늘 이제 그럼 그래 그래서 아니 우리 저도 이거 그거 저거 지금 혹시 그리고 근데요 나는 너는 내가 니가 네가 했어 하는 하고 해서 있어 없어 있는 없는 같아 같은 그게 이게 저게 뭐야 뭔가 약간 완전 그런 이런 저런 다들 다시 정말 많이 조금 좀더 일단 아직 이미 계속 하면 되는 됐어 하자 할까 하는데 했는데 있는데 그런데 거의 제일 그건 이건 그럼요 네네 응응 ㅇㅇ ㅇㅋ 오케이 맞아 맞아요 아니야 그치 그니까 근데진짜".split(" "));
const JOSA = /(으로|에서|에게|한테|이랑|하고|까지|부터|처럼|보다|은|는|이|가|을|를|에|도|로|랑|만|의|요)$/;
function tokens(t) {
  const out = [];
  t.replace(/https?:\/\/\S+/g, " ").split(/\s+/).forEach(w => {
    w = w.replace(/[^0-9A-Za-z가-힣]/g, "");
    if (w.length < 2 || /^\d+$/.test(w)) return;
    const s = w.replace(JOSA, ""); if (s.length >= 2) w = s;
    if (w.length < 2 || STOP.has(w)) return;
    out.push(w);
  });
  return out;
}

/* ===== 3. MBTI 말투 사전 (학습된 모델 아님 — 단어 빈도 규칙) ===== */
const LEX = {
  E: [/놀자/, /가자/, /만나/, /모여/, /보자/, /나와/, /파티/, /술/, /ㄱㄱ/, /고고/, /같이/, /콜/],
  I: [/집에/, /피곤/, /혼자/, /쉬고/, /쉴래/, /조용/, /귀찮/, /집콕/],
  S: [/얼마/, /가격/, /\d+원/, /몇 ?개/, /어디/, /메뉴/, /주소/, /먹었/, /할인/, /\d+분/],
  N: [/만약/, /혹시/, /상상/, /의미/, /미래/, /우주/, /느낌/, /아이디어/, /가능성/, /어떨까/, /왜/, /꿈/, /영감/],
  T: [/근데/, /그러니까/, /왜냐/, /팩트/, /논리/, /효율/, /결론/, /정확/, /사실/, /원인/, /해결/, /비교/, /그건 아니/],
  F: [/고마워/, /미안/, /괜찮아/, /힘내/, /사랑/, /귀여/, /헐/, /대박/, /속상/, /행복/, /축하/, /보고 ?싶/, /[ㅠㅜ]/, /[♥❤]/],
  J: [/몇 ?시/, /\d{1,2}시/, /일정/, /예약/, /미리/, /계획/, /확정/, /정하자/, /내일/, /마감/, /준비/, /리스트/],
  P: [/아무거나/, /그냥/, /나중에/, /즉흥/, /갑자기/, /몰라/, /대충/, /일단/, /될대로/, /그때 ?가서/, /땡기/],
};

/* ===== 3-2. 말투 MBTI 학습 모델 (mbti_model.js — 네이버 MBTI 카페 글 15.6만 개, 본인 MBTI 라벨) =====
   train_mbti.py 의 clean()·sklearn char_wb(1~3그램, 있음/없음) 과 똑같이 계산해야 한다. */
const MBM = (typeof MBTI_MODEL !== "undefined") ? MBTI_MODEL : (typeof require !== "undefined" ? (() => { try { return require("./mbti_model.js"); } catch (e) { return null; } })() : null);
const MB_NICK = "인프피|인프제|엔프피|엔프제|인티피|인티제|엔티피|엔티제|잇프피|잇프제|엣프피|엣프제|잇티피|잇티제|엣티피|엣티제";
const MB_TYPE = new RegExp("[ei][ns][tf][jp]|mbti|" + MB_NICK, "g");
function mbtiClean(s) {
  return s.toLowerCase().replace(/https?:\/\/\S+/g, " ").replace(MB_TYPE, " ").replace(/(?<![a-z])[eisntfjp](?![a-z])/g, " ").replace(/\s+/g, " ").trim();
}
function charWb(word) {            // sklearn _char_wb_ngrams 와 같은 규칙
  const w = " " + word + " ", out = [];
  for (let n = 1; n <= 3; n++) {
    let o = 0; out.push(w.slice(o, o + n));
    while (o + n < w.length) { o++; out.push(w.slice(o, o + n)); }
    if (o === 0) break;
  }
  return out;
}
function mbtiAdd(p, text) {
  if (!MBM) return;
  const t = mbtiClean(text); if (t.length < 2) return;
  const seen = new Set(), lg = [...MBM.bias];
  t.split(" ").forEach(word => {
    const wc = [0, 0, 0, 0];
    charWb(word).forEach(g => {
      const w = MBM.w[g]; if (!w) return;
      if (!seen.has(g)) { seen.add(g); for (let i = 0; i < 4; i++) lg[i] += w[i]; }
      for (let i = 0; i < 4; i++) wc[i] += w[i];
    });
    if (word.length >= 2 && !/^[ㅋㅎㅠㅜ.!?~]+$/.test(word)) {
      const e = p.mb.words[word] || (p.mb.words[word] = { c: 0, w: wc });
      e.c++;
    }
  });
  for (let i = 0; i < 4; i++) p.mb.sum[i] += lg[i];
  p.mb.n++;
}
// 멤버가 그 쪽으로 기울게 만든 단어(자주 쓴 것 중 기여 큰 순)
function mbtiWords(p, i, sign) {
  return Object.entries(p.mb.words).filter(([, e]) => e.c >= 3 && sign * e.w[i] > 0)
    .map(([w, e]) => [w, sign * e.w[i] * Math.sqrt(e.c)]).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => `'${x[0]}'`);
}

/* ===== 4. 통계 ===== */
const median = a => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

function analyze(all, year) {
  const msgs = all.filter(m => new Date(m.ts).getFullYear() === year).sort((a, b) => a.ts - b.ts);
  const P = {};
  const get = n => P[n] || (P[n] = { name: n, n: 0, text: 0, chars: 0, photo: 0, emo: 0, video: 0, del: 0, file: 0, etc: 0, link: 0, q: 0, laugh: 0, night: 0, morning: 0, init: 0, end: 0, replies: [], streak: 0, lex: { E: 0, I: 0, S: 0, N: 0, T: 0, F: 0, J: 0, P: 0 }, tok: {}, ntok: 0, mb: { sum: [0, 0, 0, 0], n: 0, words: {} } });
  const month = Array(12).fill(0), heat = Array.from({ length: 7 }, () => Array(24).fill(0)), byDay = {}, roomTok = {}, dayTok = {};
  const GAP = 3600e3; let prev = null, run = 0;
  msgs.forEach(m => {
    const p = get(m.name), d = new Date(m.ts), h = d.getHours();
    const dk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    p.n++; month[d.getMonth()]++; heat[d.getDay()][h]++; byDay[dk] = (byDay[dk] || 0) + 1;
    if (h < 5) p.night++; else if (h < 9) p.morning++;
    const k = kindOf(m.text);
    if (k === "text") {
      p.text++; p.chars += m.text.length;
      if (/https?:\/\//.test(m.text)) p.link++;
      if (/\?/.test(m.text)) p.q++;
      p.laugh += (m.text.match(/[ㅋㅎ]{2,}/g) || []).length;
      for (const L in LEX) for (const re of LEX[L]) if (re.test(m.text)) p.lex[L]++;
      mbtiAdd(p, m.text);
      tokens(m.text).forEach(w => { p.tok[w] = (p.tok[w] || 0) + 1; p.ntok++; roomTok[w] = (roomTok[w] || 0) + 1; (dayTok[dk] = dayTok[dk] || {})[w] = (dayTok[dk][w] || 0) + 1; });
    } else p[k]++;
    if (!prev || m.ts - prev.ts >= GAP) p.init++;
    if (prev && m.ts - prev.ts >= GAP) get(prev.name).end++;
    if (prev && prev.name !== m.name && m.ts - prev.ts < 6 * 3600e3) p.replies.push(m.ts - prev.ts);
    run = prev && prev.name === m.name ? run + 1 : 1; if (run > p.streak) p.streak = run;
    prev = m;
  });
  const people = Object.values(P).sort((a, b) => b.n - a.n);
  const total = msgs.length;
  const days = Object.keys(byDay);
  const hotDay = days.sort((a, b) => byDay[b] - byDay[a])[0];
  const hourTot = Array(24).fill(0); heat.forEach(r => r.forEach((v, h) => hourTot[h] += v));
  const topWords = Object.entries(roomTok).filter(([, c]) => c >= 3).sort((a, b) => b[1] - a[1]).slice(0, 20);
  const hotDayWords = hotDay ? Object.entries(dayTok[hotDay] || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]) : [];
  // 멤버별 시그니처 단어: 그 사람이 유독 많이 쓴 단어
  const NT = Object.values(roomTok).reduce((a, b) => a + b, 0) || 1;
  people.forEach(p => {
    let best = null, bs = 0;
    for (const w in p.tok) {
      const c = p.tok[w]; if (c < 3) continue;
      const s = c * Math.log((c / p.ntok) / (roomTok[w] / NT));
      if (s > bs) { bs = s; best = w; }
    }
    p.sig = best;
  });
  return { year, msgs, total, people, month, heat, byDay, hotDay, hotDayCount: hotDay ? byDay[hotDay] : 0, hotDayWords, activeDays: Object.keys(byDay).length, topHour: hourTot.indexOf(Math.max(...hourTot)), topWords };
}

/* ===== 5. 시상식 ===== */
const pct = v => `${Math.round(v * 100)}%`;
function dur(ms) { const m = ms / 60e3; if (m < 1) return `${Math.round(ms / 1e3)}초`; if (m < 60) return `${Math.round(m)}분`; return `${(m / 60).toFixed(1)}시간`; }
const AWARDS = [
  { k: "수다왕", e: "🗣️", f: p => p.n, v: x => `${x.toLocaleString()}개` },
  { k: "장문왕", e: "📜", r: 1, f: p => p.text ? p.chars / p.text : 0, v: x => `평균 ${x.toFixed(1)}자` },
  { k: "새벽 부엉이", e: "🦉", r: 1, f: p => p.night / p.n, v: x => `${pct(x)}를 새벽 0~5시에` },
  { k: "아침형 인간", e: "🌅", r: 1, f: p => p.morning / p.n, v: x => `${pct(x)}를 아침 5~9시에` },
  { k: "이모티콘 장인", e: "😺", f: p => p.emo, v: x => `이모티콘 ${x.toLocaleString()}개` },
  { k: "사진 기자", e: "📸", f: p => p.photo + p.video, v: x => `사진·동영상 ${x.toLocaleString()}번` },
  { k: "ㅋㅋ 장인", e: "🤣", r: 1, f: p => p.text ? p.laugh / p.text : 0, v: x => `메시지당 ${x.toFixed(2)}번 웃음` },
  { k: "대화 시동꾼", e: "🔑", f: p => p.init, v: x => `조용한 방을 ${x}번 깨움` },
  { k: "대화 마무리", e: "🌙", f: p => p.end, v: x => `마지막 말 ${x}번` },
  { k: "답장 번개", e: "⚡", f: p => p.replies.length >= 10 ? -median(p.replies) : -Infinity, v: x => `보통 ${dur(-x)} 만에 답장` },
  { k: "느긋한 답장러", e: "🐢", f: p => p.replies.length >= 10 ? median(p.replies) : -Infinity, v: x => `보통 ${dur(x)} 뒤에 답장` },
  { k: "질문 요정", e: "❓", r: 1, f: p => p.text ? p.q / p.text : 0, v: x => `메시지의 ${pct(x)}가 질문` },
  { k: "링크 배달부", e: "🔗", f: p => p.link, v: x => `링크 ${x}개` },
  { k: "연속 폭격기", e: "💣", f: p => p.streak, v: x => `혼자 연속 ${x}개` },
  { k: "후회왕", e: "🗑️", f: p => p.del, v: x => `메시지 삭제 ${x}번` },
];
function giveAwards(R) {
  const minN = Math.max(10, Math.round(R.total * 0.01));
  const minR = Math.max(30, Math.round(R.total * 0.03));
  const base = R.people.filter(p => p.n >= minN);
  const out = [], got = new Set();
  if (base.length < 2) return out;
  AWARDS.forEach(a => {
    let el = a.r ? base.filter(p => p.n >= minR) : base;
    if (el.length < 2) el = base;
    const ranked = el.map(p => ({ p, x: a.f(p) })).filter(o => isFinite(o.x)).sort((u, w) => w.x - u.x);
    if (ranked.length < 2 || !(ranked[0].x > 0 || a.k === "답장 번개")) return;
    if (ranked[0].x === ranked[1].x) return;   // 공동 1위면 상 없음
    out.push({ ...a, who: ranked[0].p.name, val: a.v(ranked[0].x), ranked });
    got.add(ranked[0].p.name);
  });
  // 상을 못 받은 멤버 → 가장 순위가 높았던 부문 준우승
  base.filter(p => !got.has(p.name)).forEach(p => {
    let best = null;
    out.forEach(a => { const i = a.ranked.findIndex(o => o.p === p); if (i > 0 && (!best || i < best.i)) best = { a, i }; });
    if (best) out.push({ k: `${best.a.k} ${best.i + 1}위`, e: "🎖️", who: p.name, val: best.a.v(best.a.ranked[best.i].x) });
    else out.push({ k: "꾸준상", e: "🎖️", who: p.name, val: `${p.n}개` });
  });
  const lurk = R.people.filter(p => p.n < minN);
  if (R.people.length >= 4 && lurk.length) {
    const q = lurk[lurk.length - 1];
    out.push({ k: "눈팅 국가대표", e: "👀", who: q.name, val: `1년에 ${q.n}마디` });
  }
  return out;
}

/* ===== 6. MBTI 추정 — 말투는 학습 모델(3-2), 말수·새벽·이모티콘은 규칙. 모델 파일이 없으면 단어 규칙(LEX)으로 대신 ===== */
const AXES = [
  { L: ["E", "I"], parts: [
    { f: (p, c) => Math.log((p.n + 1) / c.fair), s: 0.7, why: ["말수가 방 평균보다 많음", "말수가 방 평균보다 적음"] },
    { f: p => p.init / (p.n + 1) - 0.05, s: 0.05, why: ["조용한 방을 자주 먼저 깨움", "먼저 말을 거는 일이 드묾"] },
    { f: p => (p.lex.E - p.lex.I) / (p.text + 1), s: 0.02, why: ["'놀자·만나·모여'를 자주 씀", "'집·피곤·혼자'를 자주 씀"] }] },
  { L: ["N", "S"], parts: [
    { f: p => (p.lex.N - p.lex.S) / (p.text + 1), s: 0.02, why: ["'만약·혹시·느낌'을 자주 씀", "'얼마·어디·몇 개' 같은 구체적 질문이 많음"] },
    { f: p => (p.text ? p.chars / p.text : 0) / 15 - 1, s: 0.6, why: ["생각을 길게 풀어 씀", "짧고 사실 위주로 씀"] }] },
  { L: ["F", "T"], parts: [
    { f: p => (p.lex.F - p.lex.T) / (p.text + 1), s: 0.03, why: ["'ㅠㅠ·고마워·대박'을 자주 씀", "'근데·그러니까·사실'을 자주 씀"] },
    { f: p => (p.emo / (p.n + 1)) - 0.05, s: 0.05, why: ["이모티콘으로 감정 표현을 자주 함", "이모티콘을 거의 안 씀"] }] },
  { L: ["P", "J"], parts: [
    { f: p => (p.lex.P - p.lex.J) / (p.text + 1), s: 0.02, why: ["'일단·그냥·아무거나'를 자주 씀", "'몇 시·일정·예약'을 자주 씀"] },
    { f: p => p.night / (p.n + 1) - 0.05, s: 0.08, why: ["새벽에도 깨어 있음", "새벽엔 조용함"] }] },
];
// 학습 모델이 있으면 축마다 단어 규칙(lex) 대신 모델 점수를 쓰고 가중치 2 로 둔다.
// 모델 점수 = 메시지 평균 점수 ÷ (메시지 하나 점수의 퍼짐 / √메시지 수) — 메시지가 많을수록 확신이 커진다.
if (MBM) AXES.forEach((ax, i) => {
  const j = ax.parts.findIndex(pt => String(pt.f).includes("p.lex"));
  ax.parts[j] = {
    f: p => p.mb.n ? (p.mb.sum[i] / p.mb.n) / (MBM.sd[i] / Math.sqrt(Math.min(p.mb.n, 400))) : 0, s: 2, w: 2,
    whyf: (p, first) => { const ws = mbtiWords(p, i, first ? 1 : -1); return ws.length ? `${ws.join("·")} 같은 말투가 ${ax.L[first ? 0 : 1]}형 글과 닮음` : `말투가 ${ax.L[first ? 0 : 1]}형 글과 닮음`; },
  };
});
function guessMBTI(R) {
  const ps = R.people.filter(p => p.text >= 20);
  if (!ps.length) return { members: [], room: null };
  const c = { fair: R.total / R.people.length };
  const useZ = ps.length >= 3;
  const res = ps.map(p => ({ name: p.name, axes: [] }));
  const roomAbs = [];
  AXES.forEach(ax => {
    const raw = ax.parts.map(pt => ps.map(p => pt.f(p, c)));
    const z = raw.map(vals => { const m = vals.reduce((a, b) => a + b, 0) / vals.length; const sd = Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length) || 1; return vals.map(v => (v - m) / sd); });
    let roomSum = 0, roomW = 0;
    ps.forEach((p, i) => {
      const W = ax.parts.map(pt => pt.w || 1), Wsum = W.reduce((a, b) => a + b, 0);
      const contrib = ax.parts.map((pt, j) => { const a = Math.max(-2, Math.min(2, raw[j][i] / pt.s)); return W[j] * (useZ ? 0.7 * z[j][i] + 0.3 * a : a); });
      const absScore = ax.parts.reduce((s, pt, j) => s + W[j] * Math.max(-2, Math.min(2, raw[j][i] / pt.s)), 0) / Wsum;
      const score = contrib.reduce((a, b) => a + b, 0) / Wsum;
      const first = score >= 0;
      let bj = 0; contrib.forEach((v, j) => { if ((first ? v : -v) > (first ? contrib[bj] : -contrib[bj])) bj = j; });
      const pt = ax.parts[bj];
      res[i].axes.push({ letter: ax.L[first ? 0 : 1], conf: Math.min(95, Math.round(50 + 50 * Math.tanh(Math.abs(score)))), why: pt.whyf ? pt.whyf(p, first) : pt.why[first ? 0 : 1] });
      roomSum += absScore * p.n; roomW += p.n;
    });
    roomAbs.push(ax.L[roomSum >= 0 ? 0 : 1]);
  });
  res.forEach(r => { r.type = r.axes.map(a => a.letter).join(""); });
  return { members: res, room: roomAbs.join("") };
}

/* ===== 6-1. .zip 풀기(브라우저·서버 공용) — 카톡 내보내기 zip 안의 가장 큰 .txt/.csv 하나만 꺼낸다 */
async function unzipText(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf);
  let e = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error("zip 파일 구조를 못 읽었어요");
  let p = v.getUint32(e + 16, true); const cnt = v.getUint16(e + 10, true);
  let best = null;
  for (let k = 0; k < cnt; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), usize = v.getUint32(p + 24, true);
    const nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
    if (/\.(txt|csv)$/i.test(name) && !/__MACOSX|\/\._/.test(name) && (!best || usize > best.usize)) best = { method, csize, usize, off, name };
    p += 46 + nlen + xlen + clen;
  }
  if (!best) throw new Error("zip 안에 대화 .txt 가 없어요");
  const lh = best.off, data = u8.subarray(lh + 30 + v.getUint16(lh + 26, true) + v.getUint16(lh + 28, true)).subarray(0, best.csize);
  if (best.method === 0) return { text: new TextDecoder().decode(data), name: best.name };
  if (best.method !== 8) throw new Error("이 zip 압축 방식은 못 풀어요");
  if (typeof DecompressionStream === "undefined") throw new Error("이 브라우저는 zip 풀기를 못 해요 — 압축을 풀어 .txt 를 넣거나 브라우저를 업데이트해 주세요");
  const out = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer();
  return { text: new TextDecoder().decode(out), name: best.name };
}
/* ===== 6-2. 결과 묶기 — 메일 답장 링크(#r=...)에 결과만 담는다(원문 대화는 담지 않음) ===== */
function packResult(R, AW, MB, room) {
  const med = p => { const v = median(p.replies || []); return isNaN(v) ? -1 : Math.round(v); };
  return {
    v: 1, room, y: R.year, t: R.total, d: R.activeDays, hd: R.hotDay || "", hc: R.hotDayCount, hw: R.hotDayWords, th: R.topHour,
    m: R.month, h: R.heat, w: R.topWords.slice(0, 20),
    p: R.people.map(p => [p.name, p.n, p.text, p.chars, p.photo + p.video, p.emo, p.night, p.init, med(p), p.sig || ""]),
    a: AW.map(a => [a.e, a.k, a.who, a.val]),
    mb: { r: MB.room, m: MB.members.map(m => [m.name, m.type, m.axes.map(x => [x.letter, x.conf, x.why])]) },
  };
}
function unpackResult(o) {
  const R = {
    year: o.y, total: o.t, activeDays: o.d, hotDay: o.hd || null, hotDayCount: o.hc, hotDayWords: o.hw || [], topHour: o.th,
    month: o.m, heat: o.h, topWords: o.w || [],
    people: o.p.map(([name, n, text, chars, photo, emo, night, init, replyMed, sig]) => ({ name, n, text, chars, photo, video: 0, emo, night, init, replyMed, replies: [], sig: sig || null })),
  };
  const AW = o.a.map(([e, k, who, val]) => ({ e, k, who, val }));
  const MB = { room: o.mb.r, members: o.mb.m.map(([name, type, axes]) => ({ name, type, axes: axes.map(([letter, conf, why]) => ({ letter, conf, why })) })) };
  return { R, AW, MB, room: o.room };
}
// gzip + base64url (브라우저·서버 공용: CompressionStream 있는 곳)
const b64u = { enc: u8 => { let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); },
  dec: s => { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); } };
async function encodeResult(obj) {
  const gz = await new Response(new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
  return b64u.enc(new Uint8Array(gz));
}
async function decodeResult(s) {
  const txt = await new Response(new Blob([b64u.dec(s)]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  return JSON.parse(txt);
}

/* ===== 7. 예시 대화 생성 (데모·검증용 가짜 대화) ===== */
function makeSample(year) {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const M = [
    { name: "김민지", w: 5, hours: [21, 22, 23, 0, 1, 2], lines: ["ㅋㅋㅋㅋㅋ 미쳤다", "헐 대박ㅠㅠ", "아 진짜 보고싶다ㅠㅠ", "우리 언제 놀자!!", "일단 가자 ㄱㄱ", "아무거나 다 좋아ㅋㅋ", "이모티콘", "이모티콘", "고마워ㅠㅠ 사랑해", "갑자기 떡볶이 땡긴다", "몰라 그때 가서 정하자ㅋㅋ", "사진"] },
    { name: "박준호", w: 2, hours: [8, 9, 12, 18, 19], lines: ["근데 몇 시에 봐?", "7시 예약할게", "그러니까 결론은?", "일정 확정하자", "사실 그건 아니지", "ㅇㅋ", "내일 준비물 리스트 올림", "몇 시까지 와?"] },
    { name: "이서연", w: 4, hours: [13, 15, 20, 22, 23], lines: ["만약에 우리가 로또 되면 뭐 할까?", "혹시 이 느낌 알아? 뭔가 영감 받는 느낌", "사진 5장", "사진", "아 미래가 궁금하다", "왜 이렇게 꿈이 이상하지ㅋㅋ", "우와 귀여워ㅠㅠ", "그거 의미 있다 진짜"] },
    { name: "최도윤", w: 2, hours: [10, 11, 14, 17], lines: ["그거 얼마야?", "https://example.com/deal 이거 할인 중", "어디서 만나?", "가격 비교해봤는데 여기가 3000원 쌈", "메뉴 뭐임?", "근데 효율이 별로", "주소 보내줘"] },
    { name: "정하은", w: 3, hours: [7, 8, 12, 19, 20], lines: ["다들 내일 7시에 모여!", "예약 미리 해둘게", "계획 짜왔어", "같이 가자~", "몇 시 괜찮아?", "축하해!!", "나와 나와 술 마시자", "일정 공유할게"] },
  ];
  const W = M.reduce((a, m) => a + m.w, 0);
  const pickM = () => { let r = rnd() * W; for (const m of M) { if ((r -= m.w) < 0) return m; } return M[0]; };
  const msgs = [];
  for (let y = year - 1; y <= year; y++) {
    for (let d = 0; d < 365; d++) {
      const date = new Date(y, 0, 1 + d);
      if (y === year && date > new Date(year, 10, 28)) break;
      const sessions = rnd() < 0.15 ? 0 : 1 + Math.floor(rnd() * 3) + (date.getMonth() === 11 ? 2 : 0);
      for (let s = 0; s < sessions; s++) {
        const starter = pickM();
        let t = new Date(y, 0, 1 + d, pick(starter.hours), Math.floor(rnd() * 60)).getTime();
        const n = 4 + Math.floor(rnd() * 25);
        let who = starter;
        for (let k = 0; k < n; k++) {
          let line = pick(who.lines);
          if (rnd() < 0.03) line += "\n(두 줄짜리 메시지)";
          if (rnd() < 0.01) line = "삭제된 메시지입니다.";
          msgs.push({ ts: t, name: who.name, text: line });
          t += (who.name === "박준호" ? 6 : 1) * (20e3 + rnd() * 240e3);
          if (rnd() < 0.6) who = pickM();
        }
      }
    }
  }
  msgs.sort((a, b) => a.ts - b.ts);
  return msgs;
}
function formatSample(msgs, fmt, room) {
  const W = ["일", "월", "화", "수", "목", "금", "토"];
  const ap = h => (h < 12 ? "오전" : "오후") + " " + (h % 12 === 0 ? 12 : h % 12);
  const out = []; let lastDay = "";
  if (fmt === "csv") { out.push("Date,User,Message"); msgs.forEach(m => { const d = new Date(m.ts); const p = n => String(n).padStart(2, "0"); out.push(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:00,"${m.name}","${m.text.replace(/"/g, '""')}"`); }); return out.join("\n"); }
  out.push(`${room} 님과 카카오톡 대화`, "저장한 날짜 : 2026-11-29 15:00:00", "");
  msgs.forEach((m, i) => {
    const d = new Date(m.ts), Y = d.getFullYear(), Mo = d.getMonth() + 1, D = d.getDate(), H = d.getHours(), Mi = String(d.getMinutes()).padStart(2, "0");
    const day = `${Y}-${Mo}-${D}`;
    if (day !== lastDay) {
      lastDay = day;
      if (fmt === "pc") out.push(`--------------- ${Y}년 ${Mo}월 ${D}일 ${W[d.getDay()]}요일 ---------------`);
      if (fmt === "android") out.push(`${Y}년 ${Mo}월 ${D}일 ${ap(H)}:${Mi}`);
      if (fmt === "ios") out.push(`${Y}년 ${Mo}월 ${D}일 ${W[d.getDay()]}요일`);
    }
    if (i === 50) out.push(fmt === "pc" ? "정하은님이 들어왔습니다." : `${Y}년 ${Mo}월 ${D}일 ${ap(H)}:${Mi}, 정하은님이 들어왔습니다.`);
    if (fmt === "pc") out.push(`[${m.name}] [${ap(H)}:${Mi}] ${m.text}`);
    if (fmt === "android") out.push(`${Y}년 ${Mo}월 ${D}일 ${ap(H)}:${Mi}, ${m.name} : ${m.text}`);
    if (fmt === "ios") out.push(`${Y}. ${Mo}. ${D}. ${ap(H)}:${Mi}, ${m.name} : ${m.text}`);
  });
  return out.join("\n");
}

if (typeof module !== "undefined") module.exports = { parseKakao, analyze, giveAwards, guessMBTI, makeSample, formatSample, mbtiClean, mbtiAdd, packResult, unpackResult, encodeResult, decodeResult, kindOf, unzipText };
