// Generates every HTML page from assets/js/data.js.  Usage:  node build.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/js/data.js'), 'utf8'), ctx);
const S = ctx.window.SITE;
const V = Date.now().toString(36);   // cache-buster so browsers pick up new CSS/JS after a rebuild
const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const tbc = (v, label = 'TBC') => (v && v !== 'TBC' ? esc(v) : `<span class="tbc">${label}</span>`);

const NAV = [['index.html', 'Home'], ['portfolio.html', 'Portfolio'], ['about.html', 'About'], ['services.html', 'Services'], ['contact.html', 'Contact']];
const ph = (p, label, w, h) => p.hero
  ? `<div class="ph has-img" role="img" aria-label="${esc(label)}"><img src="{{P}}${p.hero}" alt="${esc(label)}" width="1024" height="1280" loading="lazy" decoding="async">${S.config.conceptImages ? '<span class="concept">Concept image</span>' : ''}</div>`
  : `<div class="ph" style="--h:${p.hue}" role="img" aria-label="Placeholder image: ${esc(label)}"><span>PHOTO NEEDED · ${w}×${h}</span><em>${esc(label)}</em></div>`;

function layout({ file, title, desc, body, depth = 0, lobby = false, extraScripts = [], jsonld = null }) {
  const p = '../'.repeat(depth);
  const nav = NAV.map(([h, l]) => `<a href="${p}${h}"${h === file ? ' aria-current="page"' : ''}>${l}</a>`).join('');
  const fullTitle = title === S.studio.name ? title : `${title} | ${S.studio.name}`;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="theme-color" content="#FBF6EC">
<meta property="og:title" content="${esc(fullTitle)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500&family=Jost:wght@200;300;400;500&display=swap" media="print" onload="this.media='all'">
${lobby ? `<link rel="modulepreload" href="${p}assets/vendor/three.module.min.js"><link rel="modulepreload" href="${p}assets/vendor/GLTFLoader.js"><link rel="modulepreload" href="${p}assets/vendor/meshopt_decoder.js"><link rel="modulepreload" href="${p}assets/vendor/BufferGeometryUtils.js"><link rel="modulepreload" href="${p}assets/js/hall3d.js?v=3"><link rel="modulepreload" href="${p}assets/js/lobby3d.js?v=${V}"><link rel="preload" as="fetch" href="${p}assets/models/mayla.glb?v=11" crossorigin>` : ''}
<link rel="stylesheet" href="${p}assets/css/style.css?v=${V}">
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld)}</script>` : ''}
</head>
<body class="${lobby ? 'is-lobby' : 'is-page'}">
<a class="skip" href="#main">Skip to content</a>
<header class="topbar">
  <a class="mark" href="${p}index.html" aria-label="${esc(S.studio.name)} – home"><span class="mark-text">${esc(S.studio.mark)}</span><small>${esc(S.studio.sub)}</small></a>
  <span class="draft-tag" title="Placeholder content, not final">DRAFT</span>
  <nav class="nav-desktop" aria-label="Main">${nav}</nav>
  <div class="top-actions">
    <a class="btn btn-primary btn-sm" href="${p}contact.html#book">Book<span class="long">&nbsp;a consultation</span></a>
    <button class="icon-btn menu-btn" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="sheet"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 8h16M4 16h16"/></svg></button>
  </div>
</header>
<div class="sheet" id="sheet" hidden>
  <div class="sheet-backdrop" data-close></div>
  <div class="sheet-panel" role="dialog" aria-modal="true" aria-label="Menu">
    <button class="icon-btn sheet-close" type="button" aria-label="Close menu" data-close>×</button>
    <nav aria-label="Menu">${nav}</nav>
    <a class="btn btn-primary" href="${p}contact.html#book">Book a consultation</a>
  </div>
</div>
<main id="main">
${body}
</main>
${lobby ? '' : `<a class="fab-book btn btn-primary" href="${p}contact.html#book">Book a consultation</a>
<footer class="footer">
  <div class="wrap">
    <p class="mark-text">${esc(S.studio.mark)}</p><p class="muted">${esc(S.studio.sub)} · ${esc(S.studio.city)}</p>
    <p><a href="${S.studio.instagram}" rel="noopener" target="_blank">Instagram ${esc(S.studio.handle)}</a></p>
    <p class="muted small">Phone: ${tbc(S.studio.phone)} · Email: ${tbc(S.studio.email)}</p>
    <p class="muted small placeholder-note">Draft site: all photos, project facts, logo and contact details are placeholders until supplied by the studio.</p>
  </div>
</footer>`}
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script>window.SITE_BASE=${JSON.stringify(p)};</script>
<script src="${p}assets/js/data.js?v=${V}"></script>
<script src="${p}assets/js/app.js?v=${V}"></script>
${extraScripts.map((s) => (s.startsWith('module:') ? `<script type="module" src="${p}assets/js/${s.slice(7)}?v=${V}"></script>` : `<script src="${p}assets/js/${s}?v=${V}"></script>`)).join('\n')}
</body>
</html>
`;
  const out = path.join(root, file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html.split('{{P}}').join(p));
  console.log('wrote', file);
}

const projects = S.projects;
const sortedForLobby = [...projects].sort((a, b) => a.stop - b.stop || (a.side === 'L' ? -1 : 1));
const org = { '@context': 'https://schema.org', '@type': 'HomeAndConstructionBusiness', name: S.studio.name, description: S.studio.category, sameAs: [S.studio.instagram], areaServed: S.studio.city };
if (S.studio.phone) org.telephone = S.studio.phone;
if (S.studio.email) org.email = S.studio.email;

/* ---------- Lobby ---------- */
layout({
  file: 'index.html', title: S.studio.name, lobby: true,
  desc: `${S.studio.introTitle}. ${S.studio.introSub}. Walk the studio's lobby and step into six interiors.`,
  jsonld: org, extraScripts: ['player.js', 'planner.js', 'module:lobby3d.js'],
  body: `<section class="lobby" id="lobby" aria-label="Interactive showroom">
  <div class="photo" id="photo">
    <div class="zoom" id="zoom">
      <img class="far" loading="lazy" fetchpriority="low" decoding="async" src="assets/img/lobby-far.jpg?v=4" width="2400" height="1016" alt="A bright showroom hall with a crimson ceiling, six large crimson velvet project frames and a gold-framed art piece on the end wall">
      <img class="mayla-static" loading="lazy" fetchpriority="low" decoding="async" src="assets/img/mayla-front.webp?v=1" width="491" height="1500" alt="Layla, your guide, in a red dress and wide-brim black hat">
      <div id="hots"></div>
    </div>
  </div>
  <div id="hots3d" class="hots3d"></div>
  <div class="vignette"></div>
  <div class="msay" id="msay" aria-live="polite"></div>
  <div class="pop" id="pop" hidden role="dialog" aria-label="Layla's tablet"><div class="pop-bezel"><div class="pop-screen"><p class="pop-k">Layla&rsquo;s tablet</p><p class="pop-q" id="pop-q"></p><div class="pop-actions"><button class="btn btn-primary" id="pop-review" type="button">▶ Review the designs with me</button><a class="btn btn-ghost" id="pop-book" href="contact.html#book" hidden>Book a free consultation</a><button class="btn btn-ghost" id="pop-build" type="button">Create your own interior design with us</button></div><button class="pop-film" id="pop-film" type="button">&#9654; Watch Layla&rsquo;s welcome film</button><button class="pop-look" id="pop-look" type="button">I will look around myself</button></div></div></div>
  <div class="film" id="film" hidden role="dialog" aria-modal="true" aria-label="Layla's welcome film"><button class="film-x" id="film-x" type="button" aria-label="Close the film">&times;</button><video id="filmv" playsinline controls preload="none" poster="assets/img/layla-film-poster.jpg"></video><p class="film-note">Layla is an AI-generated virtual guide &middot; concept film</p></div>
  <div class="glassdoor" id="glassdoor" aria-hidden="true"><div class="gd gd-l"><span class="gd-logo">THE RED AND WHITE</span><span class="gd-handle"></span></div><div class="gd gd-r"><span class="gd-logo">DESIGN STUDIO</span><span class="gd-handle"></span></div><div class="gd-sensor"></div></div>
  <div class="endcta off" id="endcta" aria-hidden="true"><p>${esc(S.studio.tagline)}</p><a class="btn btn-primary" href="contact.html#book">Book a consultation</a></div>
  <div class="hud" id="hud">
    <div class="guide lobby-guide"><div class="guide-av" role="img" aria-label="Your sales guide"></div><div class="guide-bub"><b>${esc(S.studio.guideName || 'Your guide')}</b><span id="lobby-say"></span></div><button class="guide-voice" id="lobby-voice" type="button" aria-pressed="false" aria-label="Toggle guide voice" title="Guide voice">🔊</button></div>
    <div class="walkbar">
      <button class="wb" id="walkplay" type="button" aria-pressed="false">▶ Auto-walk</button>
      <input id="walkrange" type="range" min="0" max="1000" value="0" aria-label="Walk through the showroom: entrance to the end of the hall">
      <button class="wb" id="gyrobtn" type="button" aria-pressed="false" hidden>Tilt to look</button>
    </div>
    <p class="stoplabel" id="stoplabel" aria-live="polite">Entrance</p>
    <p class="hinttxt" id="hint">Drag or slide <b>up / down</b> to walk &nbsp;·&nbsp; <span class="hx">drag or slide </span><b>sideways</b> to look 360&deg;<span class="hx"> and explore the store</span></p>
    <div class="hudcta" id="hudcta"><a class="hc hc-ghost" href="portfolio.html">Explore the 6 designs</a><a class="hc hc-red" href="contact.html#book">Create my dream design</a></div>
  </div>
  <div class="intro" id="intro"><p class="k">${esc(S.studio.introTitle)}</p><span class="rule"></span><h1>${esc(S.studio.introSub).replace('Interior Design', '<span class="hl">Interior Design</span>').replace('Modern Living', '<span class="hl2">Modern Living</span>')}</h1><span class="rule"></span><p class="lines">${S.studio.introLines.map((l) => `<span>${esc(l)}</span>`).join('')}</p></div>
  <p class="panhint" id="panhint" aria-hidden="true">Drag to look around</p>
  <div class="stoplist" id="stoplist">${sortedForLobby.map((x) => `<a href="projects/${x.slug}.html" data-slug="${x.slug}">${esc(x.name)}</a>`).join('')}</div>
  <button class="replay" id="replay" type="button">Replay welcome walk</button>
  <nav class="sr-only" aria-label="All projects">${sortedForLobby.map((x) => `<a href="projects/${x.slug}.html">${esc(x.name)} – ${esc(x.typeLabel)}</a>`).join('')}<a href="portfolio.html">Portfolio</a></nav>
  <noscript><p class="noscript">The interactive showroom needs JavaScript. <a href="portfolio.html">Browse the portfolio</a> instead.</p></noscript>
  <div class="loader" id="loader" aria-hidden="true"><span class="mark-text">${esc(S.studio.mark)}</span><small>${esc(S.studio.sub)}</small></div>
</section>`,
});

/* ---------- Portfolio ---------- */
layout({
  file: 'portfolio.html', title: 'Portfolio',
  desc: 'Commercial spaces and homes by The Red and White Design Studio: retail, food, hospitality and residential interiors.',
  body: `<section class="wrap page-head"><p class="eyebrow">Portfolio</p><h1>Six spaces, two worlds</h1><p class="lede">Commercial interiors and homes, designed to feel calm, bright and lived in.</p>
  <div class="chips" role="group" aria-label="Filter projects"><button class="chip" data-filter="all" aria-pressed="true">All</button><button class="chip" data-filter="commercial" aria-pressed="false">Commercial</button><button class="chip" data-filter="home" aria-pressed="false">Homes</button></div></section>
  <section class="wrap grid">${projects.map((x) => `<a class="card" data-type="${x.type}" href="projects/${x.slug}.html">${ph(x, x.name, 1080, 1350)}<div class="card-body"><p class="eyebrow">${esc(x.typeLabel)}</p><h2>${esc(x.name)}</h2><p class="muted">${tbc(x.place, 'Location TBC')}</p></div></a>`).join('')}</section>`,
});

/* ---------- Projects ---------- */
projects.forEach((x, i) => {
  const next = projects[(i + 1) % projects.length];
  const idx = projects.indexOf(x);
  const ld = { '@context': 'https://schema.org', '@type': 'CreativeWork', name: x.name, about: x.typeLabel, creator: { '@type': 'Organization', name: S.studio.name }, description: x.story };
  layout({
    file: `projects/${x.slug}.html`, depth: 1, title: x.name,
    desc: `${x.name}, ${x.typeLabel} project by ${S.studio.name}.${x.place && x.place !== 'Location TBC' ? ' ' + x.place + '.' : ''}`,
    jsonld: ld, extraScripts: ['player.js', 'project.js'],
    body: `<article class="wrap project" data-slug="${x.slug}">
  <p class="eyebrow">${esc(x.typeLabel)} · ${tbc(x.place, 'Location TBC')}</p>
  <h1>${esc(x.name)}</h1>
  <button class="poster" id="play" type="button" aria-label="Play the ${esc(x.name)} walkthrough">${ph(x, 'Hero: ' + x.name, 1080, 1920)}<span class="play-badge">▶ Play walkthrough</span></button>
  <dl class="facts"><div><dt>Area</dt><dd>${tbc(x.area)}</dd></div><div><dt>Year</dt><dd>${tbc(x.year)}</dd></div><div><dt>Scope</dt><dd>${tbc(x.scope)}</dd></div><div><dt>Status</dt><dd>${tbc(x.status)}</dd></div></dl>
  <h2>The story</h2><p class="lede">${esc(x.story)}</p>
  ${x.renovation ? `<h2>Before &amp; after</h2><div class="ba" style="--pos:50%"><div class="ba-img after">${ph(x, 'After', 1080, 1350)}</div><div class="ba-img before">${ph({ hue: (x.hue + 180) % 360 }, 'Before', 1080, 1350)}</div><div class="ba-handle" aria-hidden="true"></div><input type="range" min="0" max="100" value="50" aria-label="Drag to reveal before and after"></div>` : ''}
  <h2>Gallery</h2><div class="gallery">${[1, 2, 3, 4, 5, 6].map((n) => ph({ hue: x.hue }, `Photo ${n}`, 1080, 1920)).join('')}</div>
  <h2>Materials</h2><ul class="materials">${x.materials.map((m) => `<li>${tbc(m, 'Material TBC')}</li>`).join('')}</ul>
  <a class="card next-card" href="${next.slug}.html"><div class="card-body"><p class="eyebrow">Next project</p><h2>${esc(next.name)}</h2></div></a>
  <p class="center"><a class="btn btn-primary" href="../contact.html#book">Book a consultation</a></p>
</article>
<script>window.PROJECT_INDEX=${idx};</script>`,
  });
});

/* ---------- About ---------- */
layout({
  file: 'about.html', title: 'About', desc: `About ${S.studio.name}: our story, approach and values.`,
  body: `<section class="wrap page-head"><p class="eyebrow">About</p><h1>Calm, bright, built to last</h1><p class="lede">${esc(S.about.story)}</p></section>
  <section class="wrap"><h2>Our approach</h2><div class="grid3">${S.about.approach.map((a, i) => `<div class="tile"><p class="eyebrow">0${i + 1}</p><h3>${esc(a.t)}</h3><p>${esc(a.d)}</p></div>`).join('')}</div>
  <h2>Team</h2><div class="team">${ph({ hue: 30 }, 'Team photo', 1600, 1000)}</div>
  <h2>Values</h2><ul class="chips-static">${S.about.values.map((v) => `<li>${esc(v)}</li>`).join('')}</ul>
  <p class="center"><a class="btn btn-primary" href="contact.html#book">Book a consultation</a></p></section>`,
});

/* ---------- Services ---------- */
layout({
  file: 'services.html', title: 'Services', desc: `Architecture, interior design and execution from ${S.studio.name}.`,
  body: `<section class="wrap page-head"><p class="eyebrow">Services</p><h1>From first sketch to handover</h1><p class="lede">Three services, one calm process.</p></section>
  <section class="wrap"><div class="grid3">${S.services.map((s) => `<div class="tile"><h3>${esc(s.t)}</h3><p>${esc(s.d)}</p></div>`).join('')}</div>
  <h2>How we work</h2><ol class="process">${S.process.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
  <p class="center"><a class="btn btn-primary" href="contact.html#book">Book a consultation</a></p></section>`,
});

/* ---------- Contact ---------- */
layout({
  file: 'contact.html', title: 'Contact', desc: `Book a consultation with ${S.studio.name} in ${S.studio.city}.`, jsonld: org, extraScripts: ['contact.js'],
  body: `<section class="wrap page-head" id="book"><p class="eyebrow">Contact</p><h1>Book a consultation</h1><p class="lede">Tell us about your space. We reply within a working day.</p></section>
  <section class="wrap contact-grid">
  <form id="enquiry" novalidate>
    <p class="demo-note" role="note">Demo form: not connected yet. Nothing you type here is sent anywhere.</p>
    <label>Name<input name="name" autocomplete="name" required></label>
    <label>Phone<input name="phone" type="tel" autocomplete="tel" required></label>
    <label>Email<input name="email" type="email" autocomplete="email"></label>
    <label>Project type<select name="type" required><option value="">Choose…</option><option>Commercial space</option><option>Home interior</option><option>Renovation</option><option>Architecture</option></select></label>
    <label>Message<textarea name="message" rows="4"></textarea></label>
    <p class="form-error" id="form-error" role="alert"></p>
    <button class="btn btn-primary" type="submit">Send enquiry</button>
    <p class="form-ok" id="form-ok" role="status" hidden>Thank you. This is a demo form, so nothing was sent yet. Please call or message us once contact details are live.</p>
  </form>
  <aside class="contact-side">
    <button class="btn btn-ghost" id="wa" type="button" data-wa="${esc(S.studio.whatsapp)}">Chat on WhatsApp</button>
    <p><strong>Phone</strong><br>${tbc(S.studio.phone)}</p>
    <p><strong>Email</strong><br>${tbc(S.studio.email)}</p>
    <p><strong>Address</strong><br>${S.studio.address ? esc(S.studio.address) : '<span class="tbc">Address TBC</span>'}, ${esc(S.studio.city)}</p>
    <div class="map-ph" role="img" aria-label="Map placeholder"><span>MAP PIN TBC</span></div>
    <p><a href="${S.studio.instagram}" target="_blank" rel="noopener">Instagram ${esc(S.studio.handle)}</a></p>
  </aside></section>`,
});
