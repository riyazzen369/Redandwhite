/* No-WebGL fallback for the showroom: the bright render is the backdrop with six tap areas on the frames and Layla (front view)
   standing in the hall. The animated 3D version lives in lobby3d.js.
   NOTE: the render still carries MOCK screen photos from the concept. Replace assets/img/lobby-far.jpg with a re-render
   showing the real projects before going public. */
(function () {
  var S = window.SITE;
  var $ = function (id) { return document.getElementById(id); };
  var lobby = $('lobby'), photo = $('photo'), zoom = $('zoom'), hots = $('hots');
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Frame rectangles in % of the 2400x1016 render: [left, top, width, height] + which project opens. */
  var FRAMES = [
    { r: [3.1, 30.9, 19.5, 55.9], slug: 'menswear-store-trichy' },   // big left     (commercial)
    { r: [24.4, 36.8, 8.8, 32.7], slug: 'food-court' },              // middle left  (commercial)
    { r: [33.6, 41.1, 6.7, 21.5], slug: 'ice-cream-hub' },           // far left     (commercial)
    { r: [54.8, 40.9, 6.8, 21.8], slug: 'olive-bedroom' },           // far right    (homes)
    { r: [62.0, 36.6, 9.8, 33.9], slug: 'walk-in-wardrobe' },        // middle right (homes)
    { r: [73.7, 28.3, 22.5, 58.1], slug: 'villa-living-tv-unit' },   // big right    (homes)
  ];
  var bySlug = {}; S.projects.forEach(function (p) { bySlug[p.slug] = p; });

  hots.innerHTML = FRAMES.map(function (f, i) {
    var p = bySlug[f.slug];
    return '<a class="hot" data-i="' + i + '" data-slug="' + p.slug + '" href="projects/' + p.slug + '.html"' +
      ' data-label="' + (p.name + ' · ' + p.typeLabel).replace(/"/g, '') + '"' +
      ' aria-label="' + (p.name + ', ' + p.typeLabel).replace(/"/g, '') + '"' +
      ' style="left:' + f.r[0] + '%;top:' + f.r[1] + '%;width:' + f.r[2] + '%;height:' + f.r[3] + '%"></a>';
  }).join('');

  /* ---- phones: drag to look around (the photo is wider than the screen) ---- */
  var pan = 0, maxPan = 0, dragging = false, sx = 0, spx = 0, moved = 0;
  function limits() {
    var over = Math.max(0, photo.offsetWidth - lobby.clientWidth); maxPan = over / 2;
    pan = Math.max(-maxPan, Math.min(maxPan, pan)); photo.style.setProperty('--pan', pan + 'px');
  }
  window.addEventListener('resize', limits); limits();
  lobby.addEventListener('pointerdown', function (e) {
    if (e.target.closest('a,button') && !e.target.closest('.hot')) return;
    dragging = true; sx = e.clientX; spx = pan; moved = 0; photo.style.transition = 'none';
  });
  window.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    var dx = e.clientX - sx; moved = Math.max(moved, Math.abs(dx));
    pan = Math.max(-maxPan, Math.min(maxPan, spx + dx)); photo.style.setProperty('--pan', pan + 'px');
  });
  window.addEventListener('pointerup', function () { dragging = false; photo.style.transition = ''; });
  window.addEventListener('pointercancel', function () { dragging = false; photo.style.transition = ''; });
  document.addEventListener('keydown', function (e) {
    if (document.body.classList.contains('player-open') || maxPan < 1) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { pan = Math.max(-maxPan, Math.min(maxPan, pan + (e.key === 'ArrowLeft' ? 140 : -140))); photo.style.setProperty('--pan', pan + 'px'); }
  });

  /* ---- open a project walkthrough (screen expands from the tapped frame) ---- */
  function openProject(slug, originEl) {
    var o = {};
    if (originEl) { var b = originEl.getBoundingClientRect(); o = { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; }
    WalkPlayer.open(slug, {
      origin: o,
      onNext: function (n) { openProject(n.slug); },
    });
  }
  lobby.addEventListener('click', function (e) {
    var a = e.target.closest('.hot,.stoplist a'); if (!a) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;   // allow opening the real page in a new tab
    e.preventDefault(); if (moved > 8) { moved = 0; return; }
    openProject(a.dataset.slug, a.classList.contains('hot') ? a : null);
  });

  /* ---- the guide's welcome walk ---- */
  var intro = $('intro');
  function playWalk() {
    photo.classList.remove('walked');
    [zoom, intro].forEach(function (el) { el.style.animation = 'none'; });
    void photo.offsetWidth;
    [zoom, intro].forEach(function (el) { el.style.animation = ''; });
    [].forEach.call(hots.children, function (h) { h.classList.remove('pulse'); });
    setTimeout(function () { [].forEach.call(hots.children, function (h) { h.classList.add('pulse'); }); }, reduce ? 0 : 3500);
    setTimeout(function () { photo.classList.add('walked'); }, 7200);
  }
  $('replay').addEventListener('click', playWalk);

  /* ---- start ---- */
  var loader = $('loader');
  function arrive() { loader.classList.add('done'); setTimeout(function () { loader.remove(); }, 1300); playWalk(); }
  var ready = 0, imgs = [].slice.call(zoom.querySelectorAll('img'));
  var tryGo = function () { if (++ready >= imgs.length) setTimeout(arrive, 250); };
  imgs.forEach(function (im) { if (im.complete) tryGo(); else { im.addEventListener('load', tryGo); im.addEventListener('error', tryGo); } });
  setTimeout(function () { if (loader.parentNode && !loader.classList.contains('done')) arrive(); }, 2500);   // never block on slow images
})();
