"use strict";
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const WDAY = ["일", "월", "화", "수", "목", "금", "토"];
let DATA = null, R = null, AW = [], MB = null, ALIAS = {};

/* ---------- 파일 읽기 ---------- */
const drop = $("#drop"), fileIn = $("#file");
drop.onclick = () => fileIn.click();
drop.ondragover = e => { e.preventDefault(); drop.classList.add("on"); };
drop.ondragleave = () => drop.classList.remove("on");
drop.ondrop = e => { e.preventDefault(); drop.classList.remove("on"); if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]); };
fileIn.onchange = () => { if (fileIn.files[0]) readFile(fileIn.files[0]); };
$("#sampleBtn").onclick = () => {
  const msgs = makeSample(new Date().getFullYear());
  load({ room: "예시) 우리 다섯 단톡", fmt: "예시 대화(가짜)", msgs });
};
/* .zip 을 브라우저 안에서 풀기 — 카톡 내보내기 zip 안의 가장 큰 .txt/.csv 하나만 꺼낸다 */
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
async function readFile(f) {
  $("#msg").textContent = "읽는 중…";
  try {
    let text, name = f.name || "";
    const buf = await f.arrayBuffer();
    const isZip = buf.byteLength > 4 && new DataView(buf).getUint32(0, true) === 0x04034b50;
    if (isZip) ({ text, name } = await unzipText(buf));
    else text = new TextDecoder().decode(buf);
    const r = parseKakao(text);
    if (!r.msgs.length) { $("#msg").innerHTML = '<span class="err">대화를 하나도 못 읽었어요. 카톡 \'대화 내보내기\'로 받은 파일(.zip / .txt / .csv)인지 확인해 주세요.</span>'; return; }
    if (!r.room) r.room = name.replace(/^.*\//, "").replace(/\.(txt|csv)$/i, "").replace(/^(KakaoTalk|Talk)_[\d_.-]+/i, "").replace(/^[_ -]+/, "") || "우리 단톡";
    load(r);
  } catch (e) { $("#msg").innerHTML = `<span class="err">읽다가 오류: ${esc(e.message)}</span>`; }
}
/* 안드로이드: 카톡 '내보내기 → 공유'로 이 앱(홈 화면에 추가한 경우)을 고르면 서비스 워커가 파일을 넘겨준다 */
(async () => {
  if (!location.search.includes("shared=1") || !("caches" in window)) return;
  try {
    const c = await caches.open("shared-file"), res = await c.match("shared-file");
    if (res) { const b = await res.blob(); await c.delete("shared-file"); readFile(new File([b], decodeURIComponent(res.headers.get("x-name") || "shared.txt"))); }
    history.replaceState(null, "", location.pathname);
  } catch (e) { }
})();
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => { });
function load(r) {
  DATA = r;
  const years = [...new Set(r.msgs.map(m => new Date(m.ts).getFullYear()))].sort((a, b) => b - a);
  $("#year").innerHTML = years.map(y => `<option>${y}</option>`).join("");
  $("#room").value = r.room;
  $("#fmt").textContent = `${r.fmt} 형식 · 전체 ${r.msgs.length.toLocaleString()}개 메시지 읽음`;
  $("#msg").textContent = "";
  $("#out").classList.remove("hidden");
  render();
  $("#out").scrollIntoView({ behavior: "smooth" });
}
$("#year").onchange = render; $("#mask").onchange = render; $("#room").oninput = () => drawCards();

/* ---------- 이름 가리기 ---------- */
const nm = n => ($("#mask").checked ? ALIAS[n] || n : n);
const roomName = () => ($("#mask").checked ? "우리 단톡" : $("#room").value || "우리 단톡");

/* ---------- 화면 ---------- */
function render() {
  R = analyze(DATA.msgs, +$("#year").value);
  ALIAS = {}; R.people.forEach((p, i) => { ALIAS[p.name] = "멤버 " + (i < 26 ? String.fromCharCode(65 + i) : i + 1); });
  AW = giveAwards(R); MB = guessMBTI(R);
  const hd = R.hotDay ? new Date(R.hotDay) : null;
  const st = [
    [R.total.toLocaleString(), "올해 메시지"],
    [`${R.activeDays}일`, "대화가 있었던 날"],
    [R.people.length + "명", "말한 사람"],
    [hd ? `${hd.getMonth() + 1}월 ${hd.getDate()}일` : "-", `가장 뜨거운 날 (${R.hotDayCount}개${R.hotDayWords.length ? " · " + R.hotDayWords.join(", ") : ""})`],
    [`${R.topHour}시`, "가장 시끄러운 시간"],
    [MB.room || "-", "우리 방 MBTI"],
  ];
  $("#stats").innerHTML = st.map(([b, s]) => `<div class="stat"><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join("");
  $("#awards").innerHTML = AW.length ? AW.map(a => `<div class="aw"><div class="e">${a.e}</div><div><div class="t">${esc(a.k)}</div><div class="w">${esc(nm(a.who))}</div><div class="v">${esc(a.val)}</div></div></div>`).join("") : '<p class="note">이 해에는 상을 줄 만큼 대화가 많지 않아요(멤버 2명 이상, 각자 10개 이상 필요).</p>';
  $("#mbti").innerHTML = MB.members.length ? MB.members.map(m => `<div class="mbc"><div>${esc(nm(m.name))}</div><div class="ty">${m.type}</div><ul>${m.axes.map(a => `<li><b>${a.letter}</b> ${a.conf}% — ${esc(a.why)}</li>`).join("")}</ul></div>`).join("") : '<p class="note">글 메시지 20개 이상인 멤버가 없어 추정하지 않았어요.</p>';
  // 달별 막대
  const mx = Math.max(...R.month, 1);
  $("#monthChart").innerHTML = `<svg viewBox="0 0 600 190" width="100%">${R.month.map((v, i) => { const h = v / mx * 140; return `<rect x="${i * 50 + 8}" y="${160 - h}" width="34" height="${h}" rx="4" fill="#8b7bff"><title>${i + 1}월 ${v}개</title></rect><text x="${i * 50 + 25}" y="178" fill="#a3a5c2" font-size="12" text-anchor="middle">${i + 1}월</text>${v ? `<text x="${i * 50 + 25}" y="${154 - h}" fill="#f2f2f7" font-size="11" text-anchor="middle">${v}</text>` : ""}`; }).join("")}</svg>`;
  // 히트맵
  const hm = Math.max(...R.heat.flat(), 1);
  let s = `<svg viewBox="0 0 640 200" width="100%">`;
  R.heat.forEach((row, d) => { s += `<text x="10" y="${d * 24 + 30}" fill="#a3a5c2" font-size="12">${WDAY[d]}</text>`; row.forEach((v, h) => { s += `<rect x="${h * 25 + 30}" y="${d * 24 + 16}" width="22" height="20" rx="3" fill="#ffcf5c" fill-opacity="${v ? 0.12 + 0.88 * v / hm : 0.04}"><title>${WDAY[d]}요일 ${h}시 ${v}개</title></rect>`; }); });
  for (let h = 0; h < 24; h += 3) s += `<text x="${h * 25 + 41}" y="192" fill="#a3a5c2" font-size="11" text-anchor="middle">${h}시</text>`;
  $("#heat").innerHTML = s + "</svg>";
  $("#words").innerHTML = R.topWords.map(([w, c]) => `<span>${esc(w)} <small style="color:#a3a5c2">${c}</small></span>`).join("") || '<span class="note">단어가 충분하지 않아요</span>';
  // 표
  const md = a => { const v = median(a); return isNaN(v) ? "-" : dur(v); };
  $("#tbl").innerHTML = `<tr><th>멤버</th><th>메시지</th><th>비율</th><th>평균 글자</th><th>사진</th><th>이모티콘</th><th>새벽</th><th>먼저 말 건 횟수</th><th>보통 답장</th><th>최애 단어</th></tr>` +
    R.people.map(p => `<tr><td>${esc(nm(p.name))}</td><td>${p.n.toLocaleString()}</td><td>${Math.round(p.n / R.total * 100)}%</td><td>${p.text ? (p.chars / p.text).toFixed(1) : "-"}</td><td>${p.photo + p.video}</td><td>${p.emo}</td><td>${p.night}</td><td>${p.init}</td><td>${md(p.replies)}</td><td>${esc(p.sig || "-")}</td></tr>`).join("");
  drawCards();
}

/* ---------- 공유 카드 (canvas) ---------- */
const FONT = '"Malgun Gothic","Apple SD Gothic Neo",sans-serif';
function bg(ctx, c1, c2) {
  const g = ctx.createLinearGradient(0, 0, 1080, 1350); g.addColorStop(0, c1); g.addColorStop(1, c2);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1350);
  ctx.fillStyle = "rgba(255,255,255,0.06)"; for (let i = 0; i < 40; i++) { ctx.beginPath(); ctx.arc((i * 233) % 1080, (i * 397) % 1350, 3 + (i % 5) * 3, 0, 7); ctx.fill(); }
}
function txt(ctx, s, x, y, size, color = "#fff", weight = "700", align = "left", maxW = 960) {
  ctx.font = `${weight} ${size}px ${FONT}`; ctx.fillStyle = color; ctx.textAlign = align;
  let t = String(s); while (ctx.measureText(t).width > maxW && t.length > 1) t = t.slice(0, -2) + "…";
  ctx.fillText(t, x, y);
}
function footer(ctx) { txt(ctx, APP_URL ? `우리 방도 해 보기 → ${APP_URL.replace(/^https?:\/\//, "")}` : "우리 단톡 연말결산 · 재미로 보는 결과", 540, 1300, 26, "rgba(255,255,255,0.6)", "400", "center"); }
function drawCards() {
  if (!R) return;
  const yr = R.year;
  // 1. 요약
  let c = $("#c1").getContext("2d"); bg(c, "#2b1e6b", "#0f1020");
  txt(c, `${yr} 연말결산`, 80, 150, 44, "#ffcf5c");
  txt(c, roomName(), 80, 235, 72, "#fff", "800");
  const hd = R.hotDay ? new Date(R.hotDay) : null;
  const rows = [
    ["올해 주고받은 메시지", R.total.toLocaleString() + "개"],
    ["대화가 있었던 날", `${R.activeDays}일`],
    ["가장 뜨거웠던 날", hd ? `${hd.getMonth() + 1}월 ${hd.getDate()}일 · ${R.hotDayCount}개` : "-"],
    ["가장 시끄러운 시간", `${R.topHour}시`],
    ["우리 방 MBTI", MB.room || "-"],
  ];
  rows.forEach(([k, v], i) => { const y = 380 + i * 135; txt(c, k, 80, y, 32, "rgba(255,255,255,0.7)", "400"); txt(c, v, 80, y + 62, 58, "#fff", "800"); });
  txt(c, "올해의 단어", 80, 1080, 32, "rgba(255,255,255,0.7)", "400");
  txt(c, R.topWords.slice(0, 5).map(x => "#" + x[0]).join("  "), 80, 1145, 46, "#ff7aa8", "800");
  footer(c);
  // 2. 시상식
  c = $("#c2").getContext("2d"); bg(c, "#5a1d3c", "#140f20");
  txt(c, `${yr} 우리 방 시상식`, 540, 150, 64, "#ffcf5c", "800", "center");
  // 10개만 들어가므로 멤버마다 상 하나는 꼭 싣고 나머지를 순서대로 채움
  const keep = new Set(), seen = new Set();
  AW.forEach((a, i) => { if (!seen.has(a.who)) { seen.add(a.who); keep.add(i); } });
  AW.forEach((a, i) => { if (keep.size < 10) keep.add(i); });
  const list = AW.filter((a, i) => keep.has(i)).slice(0, 10), gap = list.length > 8 ? 105 : 120;
  list.forEach((a, i) => {
    const y = 270 + i * gap;
    txt(c, a.e, 80, y + 10, 56, "#fff", "400");
    txt(c, a.k, 175, y - 12, 34, "#ffcf5c", "800", "left", 420);
    txt(c, a.val, 175, y + 32, 26, "rgba(255,255,255,0.65)", "400", "left", 420);
    txt(c, nm(a.who), 1000, y + 14, 46, "#fff", "800", "right", 380);
  });
  if (!list.length) txt(c, "상을 줄 만큼 대화가 없었어요", 540, 600, 40, "#fff", "400", "center");
  footer(c);
  // 3. MBTI
  c = $("#c3").getContext("2d"); bg(c, "#0f4a5a", "#0f1020");
  txt(c, "말투로 본 우리 MBTI", 540, 150, 62, "#ffcf5c", "800", "center");
  txt(c, "AI 가 카톡 말투로 어림한 재미용 결과", 540, 205, 28, "rgba(255,255,255,0.65)", "400", "center");
  const ms = MB.members.slice(0, 8), g2 = ms.length > 6 ? 120 : 140;
  ms.forEach((m, i) => {
    const y = 310 + i * g2;
    txt(c, nm(m.name), 80, y, 44, "#fff", "800", "left", 360);
    txt(c, m.type, 1000, y + 6, 64, "#ff7aa8", "800", "right");
    const top = [...m.axes].sort((a, b) => b.conf - a.conf)[0];
    txt(c, top ? top.why : "", 80, y + 50, 28, "rgba(255,255,255,0.65)", "400", "left", 700);
  });
  if (!ms.length) txt(c, "글이 적어서 추정을 못 했어요", 540, 600, 40, "#fff", "400", "center");
  txt(c, `우리 방 전체는 ${MB.room || "?"}`, 540, 1225, 40, "#ffcf5c", "800", "center");
  footer(c);
}
function blobOf(cv) { return new Promise(res => cv.toBlob(res, "image/png")); }
/* 저장·공유 — 일반 웹: <a download>·Web Share / Claude 아티팩트: downloads 기능(아이폰 Claude 앱에선 공유 창으로 열림) */
const say = s => { $("#shareMsg").textContent = s; };
const IN_CLAUDE = typeof window.claude?.use === "function";
let DL = null; if (IN_CLAUDE) claude.use("downloads").then(d => { DL = d; }).catch(() => { });
const cardNames = () => ["c1", "c2", "c3"].map((id, i) => [id, `단톡결산_${R.year}_${i + 1}.png`]);
async function saveCards() {
  if (IN_CLAUDE) {
    if (!DL) { say("이 화면에서는 저장이 안 돼요. 카드를 길게 눌러 사진으로 저장해 주세요."); return; }
    for (const [id, name] of cardNames()) {
      try { await DL.save({ filename: name, data: await blobOf($("#" + id)) }); }
      catch (e) { if (e && e.code === "declined") return; say(`저장 못 함(${e && e.code}). 카드를 길게 눌러 저장해 주세요.`); return; }
    }
    say("카드 3장 저장했어요."); return;
  }
  for (const [id, name] of cardNames()) {
    const b = await blobOf($("#" + id)); const a = document.createElement("a");
    a.href = URL.createObjectURL(b); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
}
$("#saveAll").onclick = saveCards;
$("#shareBtn").onclick = async () => {
  const files = await Promise.all(cardNames().map(async ([id, name]) => new File([await blobOf($("#" + id))], name, { type: "image/png" })));
  if (!IN_CLAUDE && navigator.canShare && navigator.canShare({ files })) { try { await navigator.share({ files, title: "우리 단톡 연말결산" }); } catch (e) { } return; }
  if (IN_CLAUDE && DL) { say("저장 창에서 '공유'를 고르면 카톡으로 바로 보낼 수 있어요."); return saveCards(); }
  say("여기서는 바로 공유가 안 돼요. 카드를 길게 눌러 저장한 뒤 올려 주세요.");
};
const APP_URL = window.APP_LINK || (location.protocol.startsWith("http") && !/127\.0\.0\.1|localhost/.test(location.host) ? location.origin + location.pathname.replace(/index\.html$/, "") : "");
$("#linkBtn").onclick = async () => {
  if (!APP_URL) { say("아직 웹에 올리기 전이라 알려줄 주소가 없어요."); return; }
  const text = "우리 단톡방 연말결산 해 봄 ㅋㅋ 너네 방도 해 봐 (대화는 폰 밖으로 안 나감)";
  if (!IN_CLAUDE && navigator.share) { try { await navigator.share({ title: "우리 단톡 연말결산", text, url: APP_URL }); } catch (e) { } return; }
  try { await navigator.clipboard.writeText(`${text} ${APP_URL}`); say("주소를 복사했어요. 단톡방에 붙여 넣어 주세요."); }
  catch (e) { say(`이 주소를 복사해 주세요: ${APP_URL}`); }
};