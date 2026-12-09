// Service worker do GymApp: abre a app depressa mesmo com rede fraca, sem nunca guardar dados do Supabase.
// Para forçar atualização em todos os telemóveis, muda o número da versão.
const V = 'gym-v25';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
const LIMITE = 8000; // ms a esperar pela rede quando não há cópia guardada

self.addEventListener('install', e => {
  // 'reload' ignora a cache HTTP do browser/GitHub Pages, para guardar sempre a versão mais recente
  e.waitUntil(caches.open(V).then(c => Promise.allSettled(SHELL.map(u => c.add(new Request(u, { cache: 'reload' }))))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const igual = async (a, b) => (await a.clone().text()) === (await b.clone().text());
const avisa = async () => (await self.clients.matchAll({ type: 'window' })).forEach(c => c.postMessage({ tipo: 'nova-versao' }));

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;

  // Página: mostra logo a cópia guardada (abre depressa mesmo sem rede boa) e confere a versão nova em segundo plano.
  // Se a página mudou, guarda-a e avisa a app, que mostra "Nova versão disponível · Atualizar".
  if (r.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(V), hit = await c.match(r), ref = hit ? hit.clone() : null; // ref: cópia para comparar; o 'hit' é consumido ao responder à página
      const rede = fetch(r, { cache: 'no-cache' }).then(async res => {
        if (res.ok) {
          const mudou = ref ? !(await igual(ref, res)) : false;
          await c.put(r, res.clone());
          if (mudou) await avisa();
        }
        return res;
      });
      if (hit) { e.waitUntil(rede.catch(() => {})); return hit; }
      // sem cópia: espera pela rede, mas só até ao limite; depois usa o que houver guardado
      const res = await Promise.race([rede.catch(() => null), new Promise(ok => setTimeout(() => ok(null), LIMITE))]);
      if (res) return res;
      const velha = (await c.match('index.html')) || (await c.match('./'));
      if (velha) { e.waitUntil(rede.catch(() => {})); return velha; }
      return rede.catch(() => Response.error());
    })());
    return;
  }

  // Ficheiros do próprio app e bibliotecas do CDN: guardados e atualizados em segundo plano
  if (u.origin === location.origin || u.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(caches.open(V).then(c => c.match(r).then(hit => {
      const net = fetch(r).then(res => { if (res.ok || res.type === 'opaque') c.put(r, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    })));
  }
  // Tudo o resto (Supabase, etc.) passa direto, sem cache.
});
