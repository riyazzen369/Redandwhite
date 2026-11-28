/* Cinematic tour: Mayla walks the showroom on film.
   Plays on open (after the glass doors), pauses for the tablet pop-up question, then the tour plays on
   with captions naming each project. Scroll / drag / arrow keys scrub the film forwards and backwards.
   At the end (or any time) the visitor can drop into the interactive 3D hall.
   The film is assets/video/gallery-tour.mp4 (20 s, 720x1280). If it cannot load, the 3D opening runs instead. */
(function () {
  var S = window.SITE; if (!S) return;
  var lobby = document.getElementById('lobby'); if (!lobby) return;
  var base = window.SITE_BASE || '';
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var RW = window.RWCINE = { active: true };
  var PAUSE_AT = 3.7;                                   // she has welcomed you, still facing the camera
  // what she says, and when (film seconds)
  var by = {}; (S.projects || []).forEach(function (p) { by[p.slug] = p; });
  var nm = function (slug) { var p = by[slug]; return p ? '<a class="mname" href="' + base + 'projects/' + slug + '.html">' + p.name.replace(/&/g, '&amp;') + '</a>' : ''; };
  var CAPS = [
    { a: 0.6, b: PAUSE_AT + 0.2, h: 'Welcome to <span class="mname">The Red and White Design Studio</span>.' },
    { a: PAUSE_AT + 0.3, b: 7.4, h: 'Walk with me. I will tell you about <span class="mname">each project</span>.', ch: [] },
    { a: 7.4, b: 11.6, h: 'On the left, our ' + nm('menswear-store-trichy') + '. On the right, the ' + nm('villa-living-tv-unit') + '.', ch: ['menswear-store-trichy', 'villa-living-tv-unit'] },
    { a: 11.6, b: 15.2, h: 'Next, the ' + nm('food-court') + ', and the ' + nm('walk-in-wardrobe') + '.', ch: ['food-court', 'walk-in-wardrobe'] },
    { a: 15.2, b: 18.4, h: 'Then the ' + nm('ice-cream-hub') + ', and the ' + nm('olive-bedroom') + '.', ch: ['ice-cream-hub', 'olive-bedroom'] },
    { a: 18.4, b: 99, h: 'That is our showroom. <span class="mname">Tap any project</span> to step inside.', ch: [] }
  ];

  var root = document.createElement('div'); root.className = 'cine'; root.id = 'cine'; root.setAttribute('aria-label', 'Cinematic tour of the showroom');
  root.innerHTML =
    '<div class="cine-bg" aria-hidden="true"></div>' +
    '<div class="cine-stage"><video id="cine-v" playsinline muted preload="auto" poster="' + base + 'assets/video/gallery-tour-poster.jpg" aria-label="Mayla walks you through the showroom"><source src="' + base + 'assets/video/gallery-tour.mp4" type="video/mp4"></video></div>' +
    '<div class="cine-cap" id="cine-cap" aria-live="polite"></div>' +
    '<div class="cine-chips" id="cine-chips">' + (S.projects || []).map(function (p) { return '<a href="' + base + 'projects/' + p.slug + '.html" data-slug="' + p.slug + '">' + p.name.replace(/&/g, '&amp;') + '</a>'; }).join('') + '</div>' +
    '<div class="cine-bar"><button class="cb" id="cine-play" type="button" aria-label="Pause the tour">❚❚</button><input id="cine-range" type="range" min="0" max="1000" value="0" aria-label="Scrub the tour"><button class="cb" id="cine-snd" type="button" aria-label="Sound on or off" aria-pressed="false">🔇</button><button class="cb cb-3d" id="cine-3d" type="button">Explore the hall in 3D ›</button></div>' +
    '<button class="cine-skip" id="cine-skip" type="button">Skip to the 3D hall</button>';
  var hud = document.getElementById('hud'); lobby.insertBefore(root, hud || lobby.firstChild);
  document.body.classList.add('has-cine');

  var $ = function (id) { return document.getElementById(id); };
  var v = $('cine-v'), cap = $('cine-cap'), chips = $('cine-chips'), range = $('cine-range'), playBtn = $('cine-play'), sndBtn = $('cine-snd');
  var pop = $('pop'), popReview = $('pop-review'), popLook = $('pop-look');
  var mode = 'wait', autoplay = true, t = 0, wantT = null, lastInput = 0, soundOn = false, capIdx = -1, endTimer = 0, dead = false;

  function lob() { return window.RWLobby; }
  function setPhase() { if (mode === 'out') return; var L = lob(); if (L && L.seq && L.seq.phase !== 'cine' && !dead) L.seq.phase = 'cine'; }
  function setMode(m) { mode = m; root.dataset.mode = m; }
  function fail() {                                      // no film: let the 3D opening (doors, Mayla, tablet) run instead
    if (dead) return; dead = true; RW.active = false; root.remove(); document.body.classList.remove('has-cine');
    var L = lob(); if (L && L.playWalk) L.playWalk();
  }
  v.addEventListener('error', fail, true); v.querySelector('source').addEventListener('error', fail);

  function showCap(i) {
    if (i === capIdx) return; capIdx = i;
    if (i < 0) { cap.classList.remove('on'); return; }
    cap.innerHTML = CAPS[i].h; cap.classList.add('on');
    var on = CAPS[i].ch || [];
    [].forEach.call(chips.children, function (a) { a.classList.toggle('lit', on.indexOf(a.dataset.slug) > -1); });
  }
  function capFor(x) { for (var i = 0; i < CAPS.length; i++) if (x >= CAPS[i].a && x < CAPS[i].b) return i; return -1; }

  function openPop(kind) {
    var L = lob(); if (!L) return; L.showPop(kind);
    popLook.textContent = kind === 'end' ? 'Explore the hall in 3D' : 'I will look around myself';
    cap.classList.remove('on'); capIdx = -1;
  }
  function closePop() { pop.classList.remove('on'); setTimeout(function () { if (!pop.classList.contains('on')) pop.hidden = true; }, 350); }

  function play() { if (v.paused && autoplay) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } }
  function startTour(from) {
    closePop(); setMode('tour'); autoplay = true; playBtn.textContent = '❚❚';
    v.currentTime = from; t = from; capIdx = -1; v.muted = !soundOn; play(); root.classList.add('playing');
  }
  function exit3D() {
    if (dead) return; closePop(); v.pause(); setMode('out'); root.classList.add('out');
    var L = lob(); if (L) { L.endIntro(); if (L.sayNow) L.sayNow('This is the hall. Walk any time and I will walk with you.', 3600); }
    setTimeout(function () { root.hidden = true; root.classList.remove('out'); document.body.classList.remove('has-cine'); }, 1000);
  }
  function reopen() {                                    // "Replay welcome walk"
    root.hidden = false; root.classList.remove('out'); document.body.classList.add('has-cine'); closePop(); setMode('intro'); setPhase();
    v.currentTime = 0; t = 0; capIdx = -1; autoplay = true; v.muted = !soundOn; play();
  }

  // the pop-up buttons are Mayla's tablet: intercept them before the 3D version reacts
  pop.addEventListener('click', function (e) {
    if (root.hidden || dead) return;
    var rv = e.target.closest('#pop-review'), lk = e.target.closest('#pop-look');
    if (rv) { e.stopImmediatePropagation(); e.preventDefault(); setSound(true); startTour(PAUSE_AT); }
    else if (lk) { e.stopImmediatePropagation(); e.preventDefault(); exit3D(); }
  }, true);
  var rp = $('replay'); if (rp) rp.addEventListener('click', function (e) { if (dead || !root.hidden) return; e.stopImmediatePropagation(); e.preventDefault(); reopen(); }, true);
  $('cine-skip').addEventListener('click', exit3D); $('cine-3d').addEventListener('click', exit3D);

  function setSound(on) { soundOn = on; sndBtn.dataset.off = on ? '' : '1'; sndBtn.setAttribute('aria-pressed', on); sndBtn.textContent = on ? '🔊' : '🔇'; v.muted = !on; }
  sndBtn.addEventListener('click', function () { setSound(!soundOn); });
  playBtn.addEventListener('click', function () {
    if (mode === 'pop' || mode === 'end') return;
    autoplay = !autoplay; playBtn.textContent = autoplay ? '❚❚' : '▶'; playBtn.setAttribute('aria-label', autoplay ? 'Pause the tour' : 'Play the tour'); if (autoplay) play(); else v.pause();
  });

  // scrubbing: wheel, drag, arrow keys and the slider all move the film
  function scrub(dt) {
    if (dead || root.hidden) return;
    if (mode === 'intro' || mode === 'pop' || mode === 'end') { closePop(); setMode('tour'); root.classList.add('playing'); }
    wantT = Math.max(0, Math.min((v.duration || 20) - 0.05, (wantT == null ? v.currentTime : wantT) + dt));
    lastInput = performance.now(); v.pause();
  }
  root.addEventListener('wheel', function (e) { e.preventDefault(); e.stopPropagation(); scrub(e.deltaY * 0.0042); }, { passive: false });
  var ty = null;
  root.addEventListener('pointerdown', function (e) { if (e.target.closest('button,a,input')) return; ty = e.clientY; }, true);
  root.addEventListener('pointermove', function (e) { if (ty == null) return; scrub((ty - e.clientY) * 0.011); ty = e.clientY; e.stopPropagation(); }, true);
  ['pointerup', 'pointercancel'].forEach(function (n) { root.addEventListener(n, function () { ty = null; }, true); });
  root.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
  window.addEventListener('keydown', function (e) {
    if (dead || root.hidden || e.target.closest && e.target.closest('input,textarea')) return;
    var k = e.key; if (k === 'ArrowDown' || k === 'ArrowRight' || k === 'PageDown') { scrub(0.9); e.stopImmediatePropagation(); e.preventDefault(); }
    else if (k === 'ArrowUp' || k === 'ArrowLeft' || k === 'PageUp') { scrub(-0.9); e.stopImmediatePropagation(); e.preventDefault(); }
    else if (k === ' ' && !e.target.closest('button,a')) { playBtn.click(); e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  range.addEventListener('input', function () { scrub(range.value / 1000 * (v.duration || 20) - (wantT == null ? v.currentTime : wantT)); });

  function loop() {
    if (dead) return; requestAnimationFrame(loop);
    var L = lob(); if (!L || root.hidden) return; setPhase();
    var dur = v.duration || 20;
    if (wantT != null) { if (Math.abs(v.currentTime - wantT) > 0.02) { try { v.currentTime = wantT; } catch (e) {} } t = wantT; if (performance.now() - lastInput > 220) { wantT = null; } }
    else t = v.currentTime;
    if (!wantT && autoplay && v.paused && mode === 'tour' && performance.now() - lastInput > 1400 && t < dur - 0.08) play();
    range.value = Math.round(t / dur * 1000); range.style.setProperty('--fill', (t / dur * 100).toFixed(1) + '%');
    if (mode === 'intro') {
      showCap(capFor(t));
      if (t >= PAUSE_AT) { v.pause(); setMode('pop'); var il = $('intro'); if (il) il.classList.add('off'); openPop('start'); }
    } else if (mode === 'tour') {
      showCap(capFor(t));
      if (t >= dur - 0.08 && !endTimer) { endTimer = setTimeout(function () { endTimer = 0; if (mode === 'tour' && v.currentTime >= dur - 0.2) { v.pause(); setMode('end'); openPop('end'); } }, 900); }
    }
  }

  function begin() {
    if (dead || mode !== 'wait') return; setMode('intro'); setPhase();
    if (reduce) { v.currentTime = PAUSE_AT; v.addEventListener('seeked', function f() { v.removeEventListener('seeked', f); setMode('pop'); openPop('start'); }); return; }
    var p = v.play(); if (p && p.catch) p.catch(function () { /* autoplay blocked: the poster stays; the pop-up button starts it */ setMode('pop'); openPop('start'); });
  }
  // wait for the 3D module, the film and the glass doors (they open ~1 s in)
  var waited = 0, ready = false, doorsAt = performance.now() + 2200;
  (function wait() {
    if (dead) return; var L = lob(); setPhase();
    if (v.readyState >= 3) ready = true;
    if (L && ready && performance.now() > doorsAt) { begin(); requestAnimationFrame(loop); return; }
    waited += 100; if (waited > 12000) { fail(); return; }                // film did not load in time
    setTimeout(wait, 100);
  })();
})();
