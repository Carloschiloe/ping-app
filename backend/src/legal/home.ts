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
    <input type="email" name="email" required maxlength="254" autocomplete="email" placeholder="Tu correo electrónico" aria-label="Tu correo">
    <input type="hidden" name="origen" value="${origin ?? ''}">
    <input class="hp" type="text" name="sitio" tabindex="-1" autocomplete="off" aria-hidden="true">
    <button type="submit">Quiero probar Vorian</button>
  </form>${error}
  <p class="fine">Próximamente en Android. Solo te avisaremos del lanzamiento.</p>`;
}

export function homePage(opts: { origin?: string | null; state?: HomeState } = {}): string {
    const origin = cleanOrigin(opts.origin);
    const state = opts.state ?? null;
    return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vorian · Llegó Vorian. Tu asistente personal con IA.</title>
<meta name="description" content="Conversa, organiza tus compromisos y recuerda lo importante. Conoce Vorian, tu asistente personal con IA, y únete a la lista de espera.">
<meta property="og:title" content="Vorian · Que no se te pase lo importante.">
<meta property="og:description" content="Tu asistente personal con IA. Convierte conversaciones en compromisos y organiza tu día.">
<meta property="og:image" content="https://vorian.app/landing/chat-hero.webp">
<meta property="og:type" content="website">
<meta name="theme-color" content="#080f21">
<style>
:root{color-scheme:dark;--bg:#080f21;--panel:#111d34;--ink:#f2f6ff;--muted:#b4c2d7;--blue:#3478f5;--sky:#8ebeff;--line:rgba(172,194,232,.17);--radius:25px}
*{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:30px}
body{margin:0;color:var(--ink);background:radial-gradient(1000px 550px at 92% 8%,#192e5a,transparent 70%),radial-gradient(850px 660px at 0% 38%,#142747,transparent 74%),var(--bg);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;line-height:1.5;overflow-x:hidden}
a{color:inherit;text-decoration:none}
button,input{font:inherit}
button,a,input{touch-action:manipulation}
a:focus-visible,button:focus-visible,input:focus-visible,video:focus-visible{outline:3px solid #b9d7ff;outline-offset:3px}
img{max-width:100%;height:auto;display:block}
.wrap{width:min(1180px,100% - 52px);margin:0 auto}
.section{padding:76px 0}
.header{display:flex;justify-content:space-between;align-items:center;gap:24px;padding:24px 0 18px}
.brand{display:flex;align-items:center;gap:11px;font-weight:780;letter-spacing:.28em;font-size:17px}
.brand svg{width:31px;height:34px;flex-shrink:0}
.nav{display:flex;gap:30px;align-items:center;color:var(--muted);font-size:14px;font-weight:600}
.nav a:hover,.footer a:hover{color:var(--sky)}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;border-radius:11px;border:1px solid rgba(158,194,255,.35);padding:11px 17px;color:var(--ink);font-size:14px;font-weight:720;white-space:nowrap;background:#173362}
.btn:hover{background:#254b88}
.hero{display:grid;grid-template-columns:1.12fr .88fr;gap:70px;align-items:center;padding:66px 0 74px;min-height:610px}
.status{display:inline-flex;align-items:center;gap:9px;color:var(--sky);font-weight:720;font-size:13px;letter-spacing:.055em;text-transform:uppercase}
.status::before{content:"";width:8px;height:8px;background:#77b5ff;border-radius:50%;box-shadow:0 0 16px rgba(96,165,250,.72);flex:0 0 8px}
h1{margin:18px 0 20px;font-size:clamp(46px,5.4vw,79px);line-height:1.025;letter-spacing:-.06em;font-weight:780;max-width:720px}
h1 span{display:block;color:var(--sky)}
.lead{color:var(--muted);font-size:clamp(17px,1.7vw,22px);line-height:1.65;margin:0 0 26px;max-width:620px}
.join{display:flex;gap:8px;padding:6px;max-width:615px;border-radius:14px;border:1px solid #344970;background:#121f37;box-shadow:0 10px 38px rgba(8,12,25,.4)}
.join input[type=email]{min-width:0;flex:1;border:0;padding:13px 13px;color:var(--ink);background:#0c1629;border-radius:9px;font-size:16px}
.join input[type=email]::placeholder{color:#8b9dbb}
.join button{cursor:pointer;background:#3377f5;border:1px solid #6499ff;border-radius:9px;color:#fff;font-weight:750;padding:13px 18px;white-space:nowrap;font-size:15px}
.join button:hover{background:#4a88ff}
.hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}
.fine{font-size:13px;color:#9eb1cf;margin:12px 0 0;line-height:1.65}
.err{color:#ffb4b4;margin:8px 0 0;font-weight:600}
.done{display:flex;flex-direction:column;max-width:600px;gap:4px;padding:17px 20px;border-radius:14px;border:1px solid #6ba2ec;background:#142e57}
.done strong{font-size:20px}
.done span{color:var(--muted)}
.hero-links{display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin-top:24px}
.watch{display:inline-flex;align-items:center;gap:9px;color:#c8d9f2;font-size:15px;font-weight:650}
.play{display:inline-flex;align-items:center;justify-content:center;width:35px;height:35px;border:1px solid #46618d;background:#1b2e50;border-radius:50%;color:#c6deff;flex-shrink:0;font-size:15px}
.hero-visual{position:relative;justify-self:center;width:min(100%,450px);isolation:isolate}
.hero-visual::before{content:"";position:absolute;inset:12% -10% 0;background:radial-gradient(ellipse,rgba(51,120,245,.30),transparent 70%);z-index:-1;filter:blur(12px)}
.chat-preview{position:relative;background:#162139;border:1px solid #3a5079;border-radius:28px;padding:14px;box-shadow:0 34px 86px rgba(2,8,21,.55)}
.chat-preview img{width:100%;height:auto;border-radius:18px;aspect-ratio:540/646;object-fit:contain;background:#101828}
.mock-top{display:flex;justify-content:space-between;align-items:center;padding:1px 5px 12px;font-size:13px;color:var(--muted);font-weight:650;gap:14px}
.mock-top strong{color:var(--ink);font-weight:750}
.mock-top .live{font-size:11px;color:var(--sky);letter-spacing:.04em}
.app-callout{display:flex;align-items:center;gap:12px;margin:-6px 7px 0 7px;padding:13px 15px;border:1px solid #4572b7;border-radius:12px;background:#172e53;position:relative}
.app-callout .check{width:28px;height:28px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:#2d6bda;color:white;flex:0 0 28px;font-weight:800}
.app-callout strong{font-size:14px;display:block}
.app-callout small{display:block;color:#b4cbec;font-size:12px}
.divider{height:1px;background:linear-gradient(90deg,transparent,#3c5279,transparent)}
.eyebrow{color:var(--sky);font-size:12px;letter-spacing:.13em;font-weight:750;text-transform:uppercase;margin:0 0 12px}
h2{font-size:clamp(33px,4vw,52px);line-height:1.1;letter-spacing:-.042em;margin:0 0 16px;font-weight:730}
h3{font-size:24px;line-height:1.2;letter-spacing:-.025em;margin:0 0 9px}
.sub{color:var(--muted);font-size:18px;line-height:1.65;max-width:660px;margin:0}
.video-panel{display:grid;grid-template-columns:.82fr 1.18fr;gap:65px;align-items:center;border-radius:30px;background:linear-gradient(135deg,#162646,#111c32);border:1px solid var(--line);padding:42px 58px;position:relative}
.video-frame{width:min(100%,285px);justify-self:center;position:relative;border:1px solid #455b83;box-shadow:0 22px 60px #040b17;background:#071124;border-radius:22px;padding:7px}
.video-frame video{display:block;width:100%;height:auto;aspect-ratio:9/16;border-radius:15px;background:#08142a;object-fit:contain}
.demo-copy{max-width:620px}
.steps{margin:24px 0 0;display:grid;gap:17px}
.step{display:flex;align-items:flex-start;gap:13px}
.step i{display:inline-flex;justify-content:center;align-items:center;width:32px;height:32px;border:1px solid #476ba7;background:#1d3963;flex:0 0 32px;border-radius:9px;font-size:14px;color:var(--sky);font-style:normal;font-weight:800}
.step strong{display:block;font-size:16px;margin-bottom:2px}
.step p{margin:0;font-size:14px;color:var(--muted)}
.section-head{margin-bottom:28px;display:flex;justify-content:space-between;gap:22px;align-items:flex-end}
.section-head .sub{max-width:430px}
.features{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;align-items:stretch}
.feature{display:flex;flex-direction:column;gap:16px;min-width:0;padding:24px 23px 0;border:1px solid var(--line);border-radius:24px;background:linear-gradient(165deg,#152745,#101b30 70%);overflow:hidden}
.feature h3{margin:0 0 8px;font-size:24px}
.feature p{margin:0;color:var(--muted);font-size:15px;line-height:1.6}
.feature-media{margin-top:auto;display:flex;align-items:center;justify-content:center;padding:14px 0 22px;background:radial-gradient(ellipse,rgba(51,120,245,.19),transparent 70%)}
.feature-media img{width:min(100%,208px);height:auto;aspect-ratio:540/1118;border-radius:19px;border:2px solid #344e7b;box-shadow:0 20px 42px rgba(0,0,0,.44);object-fit:contain}
.feature .soon{display:inline-block;color:#b0d1ff;background:#1c365c;border:1px solid #426ba6;font-size:11px;line-height:1.3;border-radius:7px;padding:5px 8px;margin:0 0 12px;font-weight:720;letter-spacing:.025em}
.more{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:26px}
.detail{display:flex;gap:15px;align-items:flex-start;border:1px solid var(--line);border-radius:17px;padding:21px;background:#101d33}
.detail-icon{display:flex;align-items:center;justify-content:center;width:40px;height:40px;flex-shrink:0;background:#1a365f;border-radius:11px;color:#cce2ff;font-size:20px}
.detail h3{font-size:18px;margin:1px 0 5px}
.detail p{margin:0;color:var(--muted);font-size:15px;line-height:1.5}
.cta{padding:58px 30px 52px;text-align:center;border:1px solid #365383;border-radius:30px;background:radial-gradient(650px 245px at 50% 0%,#203d6d,transparent 85%),#111e35}
.cta .sub{margin:0 auto 25px}
.cta .join,.cta .done{margin:0 auto}
.cta .fine,.cta .err{margin-left:auto;margin-right:auto}
.footer{display:flex;flex-wrap:wrap;justify-content:space-between;gap:18px;align-items:center;padding:32px 0 38px;color:#9fb1cb;font-size:13px;border-top:1px solid var(--line);margin-top:55px}
.footer-group{display:flex;flex-wrap:wrap;gap:15px;align-items:center}
.footer a{text-decoration:underline;text-underline-offset:3px}
.social a{text-decoration:none}
@media(max-width:900px){
  .wrap{width:min(100% - 36px,720px)}
  .nav{display:none}.header{padding:18px 0 14px}
  .hero{grid-template-columns:1fr;gap:34px;padding:38px 0 50px;min-height:auto}
  .hero h1{font-size:clamp(43px,8vw,68px)}
  .hero-visual{max-width:420px}
  .section{padding:48px 0}
  .section-head{display:block}.section-head .sub{max-width:700px}
  .video-panel{grid-template-columns:1fr;gap:28px;padding:29px 26px}
  .demo-copy{grid-row:1}.video-frame{width:min(100%,280px)}
  .features{grid-template-columns:1fr}
  .feature{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.7fr);align-items:center;gap:15px;padding:22px}
  .feature-media{padding:0;margin:0}
  .feature-media img{width:min(100%,180px);border-radius:15px}
}
@media(max-width:520px){
  .wrap{width:calc(100% - 32px)}
  .brand{font-size:13px;gap:8px;letter-spacing:.24em}.brand svg{width:26px;height:29px}
  .btn{padding:9px 12px;font-size:12px;min-height:40px}
  .hero{padding-top:28px;gap:30px}
  h1{font-size:clamp(40px,11vw,52px)!important;margin:14px 0 16px}
  .lead{font-size:17px;line-height:1.55;margin-bottom:20px}
  .join{flex-direction:column}.join button{padding:13px 10px;width:100%;white-space:normal}
  .join input[type=email]{min-height:48px}
  .hero-links{margin-top:18px}
  .chat-preview{border-radius:21px;padding:10px}.chat-preview img{border-radius:13px}
  .mock-top{font-size:12px}.app-callout{margin:-3px 4px 0}
  .section{padding:40px 0}
  .video-panel{padding:24px 18px;border-radius:22px;gap:24px}
  h2{font-size:34px}.sub{font-size:16px}
  .feature{grid-template-columns:minmax(0,1fr) minmax(0,.67fr);gap:10px;padding:17px 14px;min-height:0}
  .feature h3{font-size:20px}.feature p{font-size:14px}
  .feature-media img{border-radius:12px}
  .more{grid-template-columns:1fr}.detail{padding:17px;gap:12px}
  .feature .soon{font-size:10px;padding:4px 6px}
  .cta{padding:34px 17px;border-radius:24px}.footer{margin-top:34px;padding:23px 0 30px;display:block}.footer-group{margin-top:8px;gap:11px}
}
@media(max-width:350px){.feature{grid-template-columns:1fr}.feature-media img{width:150px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
</style>
</head>
<body>
<div class="wrap">
<header class="header">
  <a href="/" class="brand" aria-label="Vorian, inicio">${MARK}<span>VORIAN</span></a>
  <nav class="nav" aria-label="Principal"><a href="#demo">Cómo funciona</a><a href="#funciones">Funciones</a><a href="#privacidad">Privacidad</a></nav>
  <a class="btn" href="#avisame">Únete a la lista</a>
</header>
<main>
<section class="hero" aria-labelledby="hero-title">
  <div>
    <span class="status">Próximamente en Android</span>
    <h1 id="hero-title">Tu vida conectada.<span>Tu mente más libre.</span></h1>
    <p class="lead">Conoce Vorian, tu asistente personal con IA. Entiende tus conversaciones, convierte tus acuerdos en compromisos y te ayuda a recordar lo importante.</p>
    ${signup(origin, state, 'avisame')}
    <div class="hero-links"><a href="#demo" class="watch"><span class="play" aria-hidden="true">▶</span> Mira a Vorian en acción <span style="color:#9eb1cf;font-weight:500">· 25 s</span></a></div>
  </div>
  <div class="hero-visual">
    <div class="chat-preview">
      <div class="mock-top"><strong>Conversación en Vorian</strong><span class="live">CAPTURA REAL</span></div>
      <img src="/landing/chat-hero.webp" width="540" height="646" alt="Chat real de Vorian con una reunión para mañana a las cinco, creada a partir de un mensaje." fetchpriority="high">
      <div class="app-callout"><span class="check" aria-hidden="true">✓</span><div><strong>Compromiso creado</strong><small>Reunión para mañana · 17:00. Esperando aceptación.</small></div></div>
    </div>
  </div>
</section>
<div class="divider" aria-hidden="true"></div>
<section class="section" id="demo" aria-labelledby="demo-title">
  <div class="video-panel">
    <div class="video-frame">
      <video controls playsinline preload="none" poster="/landing/vorian-intro-poster.webp" width="540" height="960" aria-label="Video de presentación de Vorian">
        <source src="/landing/vorian-intro.mp4" type="video/mp4">
        Tu navegador no puede reproducir el video. <a href="/landing/vorian-intro.mp4">Ver presentación.</a>
      </video>
    </div>
    <div class="demo-copy">
      <p class="eyebrow">Así funciona</p>
      <h2 id="demo-title">De una conversación a un compromiso.</h2>
      <p class="sub">Sigue chateando como siempre. Vorian te ayuda a no perder de vista lo que acuerdas.</p>
      <div class="steps">
        <div class="step"><i aria-hidden="true">1</i><div><strong>Escribe de forma natural.</strong><p>«Nos juntamos mañana a las cinco».</p></div></div>
        <div class="step"><i aria-hidden="true">2</i><div><strong>Vorian detecta el compromiso.</strong><p>Te sugiere agregarlo a tu agenda.</p></div></div>
        <div class="step"><i aria-hidden="true">3</i><div><strong>Tú confirmas.</strong><p>Queda guardado y listo para seguirlo. Si corresponde, la otra persona puede aceptar.</p></div></div>
      </div>
    </div>
  </div>
</section>
<section class="section" id="funciones" aria-labelledby="features-title">
  <div class="section-head">
    <div><p class="eyebrow">Hecho para tu día a día</p><h2 id="features-title">Todo lo importante, en un lugar.</h2></div>
    <p class="sub">Menos compromisos dispersos. Más claridad sobre lo que tienes que hacer.</p>
  </div>
  <div class="features">
    <article class="feature">
      <div><h3>Conversa y agenda.</h3><p>Vorian reconoce fechas y acuerdos en tus conversaciones y te propone guardarlos.</p></div>
      <div class="feature-media"><img src="/landing/chat.webp" width="540" height="1118" alt="Una conversación real de Vorian con un compromiso generado." loading="lazy"></div>
    </article>
    <article class="feature">
      <div><h3>Tu día, organizado.</h3><p>Revisa lo pendiente, lo que debes y lo que te deben. Recibe avisos antes de tus compromisos.</p></div>
      <div class="feature-media"><img src="/landing/hoy.webp" width="540" height="1118" alt="Vista Hoy con tareas, reuniones y compromisos pendientes." loading="lazy"></div>
    </article>
    <article class="feature">
      <div><span class="soon">PRÓXIMAMENTE</span><h3>Manos al volante.</h3><p>Escucha los mensajes que llegan a Vorian y responde con la voz, sin tener que tocar el teléfono.</p></div>
      <div class="feature-media"><img src="/landing/conducir.webp" width="540" height="1118" alt="Modo conducir de Vorian, en espera de mensajes." loading="lazy"></div>
    </article>
  </div>
  <div class="more" id="privacidad">
    <article class="detail"><span class="detail-icon" aria-hidden="true">🎙</span><div><h3>«Hola Vorian»</h3><p>Habla con tu asistente, pídele recordatorios o ayuda para organizar tu día.</p></div></article>
    <article class="detail"><span class="detail-icon" aria-hidden="true">↗</span><div><h3>Resumen de llamadas</h3><p>Al terminar una llamada por Vorian, te ayuda a identificar los acuerdos y lo que quedó pendiente.</p></div></article>
    <article class="detail"><span class="detail-icon" aria-hidden="true">✓</span><div><h3>Tú tienes el control.</h3><p>Vorian propone; tú decides. Nada se agenda ni se envía sin tu aprobación.</p></div></article>
    <article class="detail"><span class="detail-icon" aria-hidden="true">🔒</span><div><h3>Privacidad primero.</h3><p>Sin publicidad ni venta de datos. Descarga o elimina tu información cuando quieras.</p></div></article>
  </div>
</section>
<section class="cta" aria-labelledby="cta-title">
  <p class="eyebrow">Sé de los primeros</p>
  <h2 id="cta-title">Que no se te pase lo importante.</h2>
  <p class="sub">Únete a la lista de espera y recibe el aviso cuando Vorian esté disponible.</p>
  ${signup(origin, state, 'avisame-final')}
</section>
</main>
<footer class="footer">
  <div>Vorian es un producto de ${LEGAL_OWNER} · <a href="mailto:${LEGAL_CONTACT}">${LEGAL_CONTACT}</a></div>
  <div class="footer-group social"><a href="https://www.instagram.com/vorian.app_/" target="_blank" rel="noopener noreferrer">Instagram</a><a href="https://www.tiktok.com/@vorian.app" target="_blank" rel="noopener noreferrer">TikTok</a></div>
  <div class="footer-group"><a href="/privacidad">Privacidad</a><a href="/terminos">Términos</a><a href="/cuenta/eliminar">Eliminar cuenta</a></div>
</footer>
</div>
</body>
</html>`;
}

export const HOME_PAGE = homePage();
