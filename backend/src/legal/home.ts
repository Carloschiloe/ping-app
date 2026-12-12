// Public home page at vorian.app. Google Play, the social networks and anyone
// who types the address land here: what Vorian is, the real app screens, and
// a waiting list ("Avísame cuando salga") that only asks for an email.
// No sign-in, no scripts, no tracking.

import { LEGAL_CONTACT, LEGAL_OWNER } from './pages';

export const MARK = `<svg viewBox="250 270 524 560" width="88" height="94" aria-hidden="true">
  <defs>
    <linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="0.45" stop-color="#D9E2EE"/><stop offset="1" stop-color="#8FA3BF"/></linearGradient>
    <linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#93C5FD"/><stop offset="0.5" stop-color="#3B82F6"/><stop offset="1" stop-color="#1D4ED8"/></linearGradient>
    <radialGradient id="p" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#FFFFFF"/><stop offset="0.35" stop-color="#BFDBFE"/><stop offset="1" stop-color="#3B82F6" stop-opacity="0"/></radialGradient>
  </defs>
  <path d="M250 270 L370 270 L548 700 L488 812 Z" fill="url(#s)"/>
  <path d="M774 270 L654 270 L476 700 L536 812 Z" fill="url(#b)"/>
  <circle cx="512" cy="780" r="70" fill="url(#p)"/>
</svg>`;

export type HomeState = 'anotado' | 'error' | null;

// Where a visit came from (?origen=tiktok), kept with the email so we know
// which network brings people. Only short plain words are accepted.
export function cleanOrigin(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const v = value.trim().toLowerCase();
    return /^[a-z0-9_-]{1,30}$/.test(v) ? v : null;
}

function signup(origin: string | null, state: HomeState, id: string): string {
    if (state === 'anotado') {
        return `<div class="done" id="${id}" role="status"><strong>¡Listo, estás en la lista!</strong><span>Te avisamos apenas Vorian esté disponible.</span></div>`;
    }
    const error = state === 'error'
        ? '<p class="err" role="alert">Revisa el correo e inténtalo de nuevo.</p>'
        : '';
    return `<form class="join" id="${id}" method="post" action="/lista-espera">
    <input type="email" name="email" required maxlength="254" autocomplete="email" placeholder="tu@correo.com" aria-label="Tu correo">
    <input type="hidden" name="origen" value="${origin ?? ''}">
    <input class="hp" type="text" name="sitio" tabindex="-1" autocomplete="off" aria-hidden="true">
    <button type="submit">Avísame cuando salga</button>
  </form>${error}
  <p class="fine">Llega primero a Android. Solo te escribimos para avisarte del lanzamiento.</p>`;
}

export function homePage(opts: { origin?: string | null; state?: HomeState } = {}): string {
    const origin = opts.origin ?? null;
    const state = opts.state ?? null;
    return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Vorian · Llegó tu asistente personal. Nunca más se te olvida lo importante.</title>
  <meta name="description" content="Vorian es tu asistente personal dentro del chat: escucha, recuerda y se encarga. Anótate y te avisamos cuando salga.">
  <meta property="og:title" content="Llegó Vorian. Nunca más se te olvida lo importante.">
  <meta property="og:description" content="Tu asistente personal dentro del chat: escucha, recuerda y se encarga.">
  <meta property="og:image" content="https://vorian.app/landing/chat-hero.webp">
  <style>
    :root { color-scheme: dark; --ink:#eef3fb; --soft:#c3cfe0; --blue:#3b82f6; --sky:#93c5fd; --glass:rgba(255,255,255,0.07); --line:rgba(205,220,240,0.20); }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, system-ui, "Segoe UI", Roboto, sans-serif; color: var(--ink);
      background: radial-gradient(1200px 700px at 75% -5%, #2a5ba0 0%, transparent 60%), radial-gradient(900px 600px at 0% 40%, #17336a 0%, transparent 60%), linear-gradient(180deg, #0f1d3a, #0b1530 60%, #0a1328); min-height: 100vh; overflow-x: hidden; }
    a { color: var(--sky); }
    .wrap { max-width: 1120px; margin: 0 auto; padding: 0 20px; }
    header { display: flex; align-items: center; gap: 10px; padding: 22px 0; }
    header svg { width: 30px; height: 32px; }
    header b { letter-spacing: 6px; font-size: 15px; color: #d6e1f0; }

    .hero { display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 40px; align-items: center; padding: 30px 0 70px; }
    .tag { display: inline-block; padding: 7px 14px; border-radius: 999px; border: 1px solid rgba(147,197,253,0.45); background: rgba(59,130,246,0.14); color: #cfe3ff; font-size: 14px; font-weight: 600; letter-spacing: .3px; animation: up .6s ease both; }
    h1 { font-size: clamp(48px, 8.4vw, 96px); line-height: .98; margin: 18px 0 14px; letter-spacing: -2px; animation: up .7s .05s ease both; }
    h1 span { display: block; padding-bottom: .12em; background: linear-gradient(100deg, #ffffff 0%, #d9e2ee 30%, #93c5fd 55%, #3b82f6 75%, #ffffff 100%); background-size: 220% 100%;
      -webkit-background-clip: text; background-clip: text; color: transparent; animation: shine 6s linear infinite; }
    .punch { font-size: clamp(24px, 3.4vw, 36px); font-weight: 800; line-height: 1.15; margin: 0 0 14px; animation: up .7s .12s ease both; }
    .lead { font-size: 19px; line-height: 1.55; color: var(--soft); max-width: 560px; margin: 0 0 26px; animation: up .7s .18s ease both; }

    .join { display: flex; gap: 10px; max-width: 540px; padding: 8px; border-radius: 20px; background: var(--glass); border: 1px solid var(--line); border-top-color: rgba(235,243,255,0.38);
      box-shadow: 0 20px 60px rgba(8,20,48,0.55), 0 0 0 1px rgba(59,130,246,0.10); animation: up .7s .24s ease both; }
    .join input[type=email] { flex: 1; min-width: 0; padding: 16px 16px; font-size: 17px; border-radius: 14px; border: 0; background: rgba(8,18,40,0.55); color: var(--ink); }
    .join input[type=email]:focus { outline: 2px solid var(--sky); }
    .join button { padding: 16px 22px; font-size: 17px; font-weight: 800; color: #fff; border: 0; border-radius: 14px; cursor: pointer; white-space: nowrap;
      background: linear-gradient(180deg, #5b9bff, #2563eb); box-shadow: 0 8px 26px rgba(59,130,246,0.55), inset 0 1px 0 rgba(255,255,255,0.35); animation: pulse 2.6s ease-in-out 1.4s infinite; }
    .join button:hover { filter: brightness(1.1); }
    .hp { position: absolute; left: -9999px; width: 1px; height: 1px; opacity: 0; }
    .fine { font-size: 14px; color: #93a6c2; margin: 12px 4px 0; }
    .err { color: #ffb4b4; margin: 10px 4px 0; font-weight: 600; }
    .done { display: flex; flex-direction: column; gap: 4px; max-width: 540px; padding: 20px 22px; border-radius: 20px; background: linear-gradient(180deg, rgba(59,130,246,0.28), rgba(59,130,246,0.12)); border: 1px solid rgba(147,197,253,0.55); }
    .done strong { font-size: 22px; } .done span { color: #d6e4f7; }

    .phone { position: relative; justify-self: center; width: min(360px, 84vw); animation: float 7s ease-in-out infinite; }
    .phone::before { content: ""; position: absolute; inset: -18%; background: radial-gradient(closest-side, rgba(59,130,246,0.55), transparent 70%); filter: blur(10px); z-index: -1; animation: glow 4s ease-in-out infinite; }
    .shot { display: block; width: 100%; border-radius: 34px; border: 6px solid #c9d3e0; box-shadow: 0 30px 80px rgba(4,10,28,0.7), inset 0 0 0 1px rgba(255,255,255,0.4); background: #0d1830; }
    .chip { position: absolute; left: -40px; top: -18px; padding: 10px 14px; border-radius: 14px; font-weight: 800; font-size: 15px; color: #fff;
      background: linear-gradient(180deg, #5b9bff, #2563eb); box-shadow: 0 10px 30px rgba(37,99,235,0.6); transform: rotate(-4deg); animation: pop .6s 1s ease both; }

    .band { margin: 0 0 80px; padding: 34px 28px; border-radius: 28px; text-align: center; background: linear-gradient(90deg, rgba(59,130,246,0.22), rgba(147,197,253,0.10), rgba(59,130,246,0.22)); border: 1px solid var(--line); }
    .band p { margin: 0; font-size: clamp(22px, 3.2vw, 34px); font-weight: 800; line-height: 1.25; }
    .band small { display: block; margin-top: 10px; font-size: 17px; color: var(--soft); font-weight: 500; }

    .row { display: grid; grid-template-columns: 1fr 1fr; gap: 50px; align-items: center; margin: 0 0 90px; }
    .row.flip .media { order: 2; }
    .media { justify-self: center; width: min(270px, 74vw); position: relative; }
    .media::before { content: ""; position: absolute; inset: -12%; background: radial-gradient(closest-side, rgba(59,130,246,0.38), transparent 70%); z-index: -1; }
    .kicker { color: var(--sky); font-weight: 800; letter-spacing: 2px; font-size: 13px; text-transform: uppercase; }
    .row h2 { font-size: clamp(30px, 4.4vw, 48px); line-height: 1.05; margin: 10px 0 14px; letter-spacing: -1px; }
    .row p { font-size: 18px; line-height: 1.6; color: var(--soft); margin: 0; }
    .soon { display: inline-block; margin-left: 8px; padding: 3px 9px; border-radius: 999px; font-size: 12px; vertical-align: middle; background: rgba(147,197,253,0.18); border: 1px solid rgba(147,197,253,0.4); color: #cfe3ff; letter-spacing: 0; }

    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 16px; margin: 0 0 90px; }
    .card { padding: 24px; border-radius: 22px; background: linear-gradient(180deg, rgba(255,255,255,0.09), rgba(255,255,255,0.03)); border: 1px solid var(--line); border-top-color: rgba(235,243,255,0.35); }
    .card .ic { font-size: 28px; } .card h3 { margin: 10px 0 6px; font-size: 20px; } .card p { margin: 0; color: var(--soft); line-height: 1.55; }

    .final { text-align: center; padding: 60px 24px; margin: 0 0 40px; border-radius: 32px; background: radial-gradient(600px 300px at 50% 0%, rgba(59,130,246,0.35), transparent 70%), var(--glass); border: 1px solid var(--line); }
    .final h2 { font-size: clamp(34px, 5.4vw, 60px); line-height: 1.02; margin: 0 0 12px; letter-spacing: -1px; }
    .final > p { color: var(--soft); font-size: 19px; margin: 0 0 26px; }
    .final .join, .final .done, .final .fine, .final .err { margin-left: auto; margin-right: auto; }
    footer { padding: 26px 0 40px; color: #8ea0ba; font-size: 14px; line-height: 1.9; text-align: center; }
    footer a { margin: 0 8px; }

    @keyframes up { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }
    @keyframes shine { to { background-position: -220% 0; } }
    @keyframes float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-12px); } }
    @keyframes glow { 0%,100% { opacity: .75; } 50% { opacity: 1; } }
    @keyframes pulse { 0%,100% { box-shadow: 0 8px 26px rgba(59,130,246,0.55), inset 0 1px 0 rgba(255,255,255,0.35); } 50% { box-shadow: 0 8px 40px rgba(96,165,250,0.95), inset 0 1px 0 rgba(255,255,255,0.35); } }
    @keyframes pop { from { opacity: 0; transform: scale(.6) rotate(-4deg); } to { opacity: 1; transform: rotate(-4deg); } }
    @media (prefers-reduced-motion: reduce) { *, *::before { animation: none !important; } }
    @media (max-width: 820px) {
      .hero, .row { grid-template-columns: 1fr; gap: 34px; } .row.flip .media { order: 0; }
      .hero { padding-top: 10px; } .join { flex-direction: column; } .chip { left: -10px; }
    }
  </style>
</head>
<body>
<div class="wrap">
  <header>${MARK}<b>VORIAN</b></header>

  <section class="hero">
    <div>
      <span class="tag">✨ Tu asistente personal</span>
      <h1><span>Llegó Vorian.</span></h1>
      <p class="punch">Nunca más se te olvida lo importante.</p>
      <p class="lead">Chateas como siempre y Vorian escucha, recuerda y se encarga: reuniones, recordatorios, mensajes y tu día, en un solo lugar.</p>
      ${signup(origin, state, 'avisame')}
    </div>
    <div class="phone">
      <img class="shot" src="/landing/chat-hero.webp" width="540" height="645" alt="Chat real de Vorian: escribes «nos juntamos mañana a las 5» y queda creada la reunión">
      <span class="chip">✨ Crear compromiso</span>
    </div>
  </section>

  <section class="band">
    <p>Reuniones, el colegio, la pega, los regalos… todo al mismo tiempo.</p>
    <small>Vorian se acuerda por ti.</small>
  </section>

  <section class="row">
    <div class="media"><img class="shot" src="/landing/chat.webp" width="540" height="1118" alt="Vorian sugiere crear la reunión desde el chat" loading="lazy"></div>
    <div>
      <span class="kicker">Chateas como siempre</span>
      <h2>Escribes «mañana a las 5». Vorian lo agenda.</h2>
      <p>Cuando en el chat aparece una fecha o una hora, Vorian te sugiere crear el compromiso. Un toque y queda listo; la otra persona solo tiene que aceptar.</p>
    </div>
  </section>

  <section class="row flip">
    <div class="media"><img class="shot" src="/landing/hoy.webp" width="540" height="1118" alt="Pantalla Hoy de Vorian con los compromisos del día" loading="lazy"></div>
    <div>
      <span class="kicker">Tu día, en una pantalla</span>
      <h2>Lo que debes. Lo que te deben. Lo de hoy.</h2>
      <p>Vorian ordena tus compromisos, te avisa antes de cada uno y, al despertar, te cuenta tu día.</p>
    </div>
  </section>

  <section class="row">
    <div class="media"><img class="shot" src="/landing/conducir.webp" width="540" height="1118" alt="Modo conducir de Vorian esperando mensajes" loading="lazy"></div>
    <div>
      <span class="kicker">Manos libres al volante <span class="soon">Próximamente</span></span>
      <h2>Manos en el volante. Vorian en tu oído.</h2>
      <p>Te avisa quién te escribió, te lee el mensaje y respondes con la voz. Nada se envía sin tu «sí».</p>
    </div>
  </section>

  <section class="grid">
    <div class="card"><div class="ic">🎙️</div><h3>«Hola Vorian»</h3><p>Pídele que agende, que te recuerde o que le avise a alguien. Te responde con su voz.</p></div>
    <div class="card"><div class="ic">📞</div><h3>Resume tus llamadas</h3><p>Al cortar una llamada por Vorian, te cuenta qué quedó a tu cargo y te ofrece anotarlo.</p></div>
    <div class="card"><div class="ic">✅</div><h3>Nada sin tu «sí»</h3><p>Vorian propone; tú decides. No agenda ni envía nada sin que lo apruebes.</p></div>
    <div class="card"><div class="ic">🔒</div><h3>Privacidad primero</h3><p>Sin publicidad ni venta de datos. Descarga o borra tu información cuando quieras.</p></div>
  </section>

  <section class="final">
    <h2>Que no se te pase nada más.</h2>
    <p>Anótate y sé de los primeros en usar Vorian.</p>
    ${signup(origin, state, 'avisame-final')}
  </section>

  <footer>
    <div>Vorian es un producto de ${LEGAL_OWNER} · <a href="mailto:${LEGAL_CONTACT}" style="margin:0">${LEGAL_CONTACT}</a></div>
    <div><a href="/privacidad">Privacidad</a><a href="/terminos">Términos</a><a href="/cuenta/eliminar">Eliminar cuenta</a></div>
  </footer>
</div>
</body>
</html>`;
}

export const HOME_PAGE = homePage();
