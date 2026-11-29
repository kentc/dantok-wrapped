/* 서비스 워커 — (1) 안드로이드 '공유하기'로 받은 대화 파일을 앱에 넘김 (2) 화면 파일 캐시(오프라인에서도 열림)
   대화 파일은 이 기기 캐시에 잠깐 두었다가 앱이 읽자마자 지운다. 어디로도 보내지 않는다. */
const SHELL = "shell-v2";
const FILES = ["./", "index.html", "analyze.js", "ui.js", "mbti_model.js", "manifest.json", "icon-192.png", "icon-512.png"];

self.addEventListener("install", e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("shell-") && k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method === "POST" && url.pathname.endsWith("/share")) {
    e.respondWith((async () => {
      const form = await e.request.formData();
      const f = form.getAll("chat").find(x => x && typeof x === "object");
      if (f) {
        const c = await caches.open("shared-file");
        await c.put("shared-file", new Response(f, { headers: { "x-name": encodeURIComponent(f.name || "shared.txt") } }));
      }
      return Response.redirect("./?shared=1", 303);
    })());
    return;
  }
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // 네트워크 먼저(새 버전 반영), 실패하면 캐시
  e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(SHELL).then(c => c.put(e.request, cp)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
