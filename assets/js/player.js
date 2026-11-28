/* Cinematic walkthrough player. Same template for all six projects.
   Swipe up = next, tap edges = step, hold = pause, Esc/close = leave. */
(function () {
  var S = window.SITE, base = window.SITE_BASE || '';
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var tbc = function (v, l) { return v && v !== 'TBC' ? esc(v) : '<span class="tbc">' + (l || 'TBC') + '</span>'; };
  var ph = function (p, label, w, h) { if (p.hero) return '<div class="ph has-img" role="img" aria-label="' + esc(label) + '"><img src="' + base + p.hero + '" alt="' + esc(label) + '" decoding="async">' + (S.config.conceptImages ? '<span class="concept">Concept image</span>' : '') + '</div>'; return '<div class="ph" style="--h:' + p.hue + '" role="img" aria-label="Placeholder image: ' + esc(label) + '"><span>PHOTO NEEDED · ' + w + '×' + h + '</span><em>' + esc(label) + '</em></div>'; };
  var find = function (slug) { return S.projects.filter(function (p) { return p.slug === slug; })[0]; };

  function scenesFor(p) {
    var s = [{ k: 'open', d: 4000 }, { k: 'space', d: 5000 }, { k: 'room', n: 1, d: 4000 }, { k: 'room', n: 2, d: 4000 },
             { k: 'detail', n: 0, d: 4000 }, { k: 'detail', n: 1, d: 4000 }];
    if (p.renovation) s.push({ k: 'ba', d: 10000 });
    s.push({ k: 'facts', d: 7000 }, { k: 'next', d: 0 });
    return s;
  }

  function line(i, html) { return '<p class="line" style="--i:' + i + '">' + html + '</p>'; }
  function scene(p, sc, ctx) {
    var bg = function (label, deg) { return '<div class="bg" style="--dur:' + ((sc.d || 8000) / 1000) + 's">' + ph({ hue: (p.hue + deg) % 360 }, label, 1080, 1920) + '</div><div class="shade"></div>'; };
    switch (sc.k) {
      case 'open':
        return bg('Opening: ' + p.name, 0) + '<div class="txt">' + line(0, '<span class="eyebrow">' + esc(p.typeLabel) + '</span>') + line(1, '<h2>' + esc(p.name) + '</h2>') + line(2, tbc(p.place, 'Location TBC')) + '</div>';
      case 'space':
        return bg('The space: wide view', 8) + '<div class="txt">' + line(0, '<span class="eyebrow">The space</span>') + line(1, esc(p.story)) + '</div>';
      case 'room':
        return bg('Room ' + sc.n, 14 * sc.n) + '<div class="txt">' + line(0, '<span class="eyebrow">Rooms · ' + sc.n + ' of 2</span>') + line(1, '<h2>Room ' + sc.n + ' title TBC</h2>') + '</div>';
      case 'detail':
        return bg('Detail close-up ' + (sc.n + 1), -10 * (sc.n + 1)) + '<div class="txt">' + line(0, '<span class="eyebrow">Details</span>') + line(1, '<h2>' + tbc(p.materials[sc.n], 'Material TBC') + '</h2>') + '</div>';
      case 'ba':
        return bg('Before / after', 0).replace('<div class="shade"></div>', '') + '<div class="pl-ba"><div class="ba" style="--pos:50%"><div class="ba-img after">' + ph(p, 'After', 1080, 1350) + '</div><div class="ba-img before">' + ph({ hue: (p.hue + 180) % 360 }, 'Before', 1080, 1350) + '</div><div class="ba-handle" aria-hidden="true"></div><input type="range" min="0" max="100" value="50" aria-label="Drag to reveal before and after"></div></div>';
      case 'facts':
        return bg('Facts', 0) + '<div class="txt">' + line(0, '<span class="eyebrow">The facts</span>') + line(1, '<dl><div><dt>Area</dt><dd>' + tbc(p.area) + '</dd></div><div><dt>Year</dt><dd>' + tbc(p.year) + '</dd></div><div><dt>Scope</dt><dd>' + tbc(p.scope) + '</dd></div><div><dt>Materials</dt><dd>' + tbc(p.materials.join(', ')) + '</dd></div></dl>') + line(2, esc(p.story)) + '</div>';
      case 'next':
        return bg('Next', 0) + '<div class="txt">' + line(0, '<span class="eyebrow">Next</span>') + line(1, '<h2>Where to now?</h2>') +
          '<div class="next-actions"><button class="btn btn-light" data-act="next" type="button">Next project: ' + esc(ctx.next.name) + '</button>' +
          '<a class="btn btn-ghost" data-act="lobby" href="' + base + 'index.html#stop=' + p.stop + '">Back to the lobby</a>' +
          '<a class="btn btn-ghost" href="' + base + 'contact.html#book">Book a consultation</a></div></div>';
    }
    return '';
  }

  /* What the guide says in each scene. Generic and honest: it only quotes facts that are not TBC. */
  function guideLine(p, sc) {
    var real = function (v) { return v && v !== 'TBC'; };
    switch (sc.k) {
      case 'open': return 'Welcome! Let me walk you through the ' + p.name + '.';
      case 'space': return 'First, take in the whole space: the light, the proportions, the way it flows.';
      case 'room': return sc.n === 1 ? 'Come in. This is the first room, and notice how it opens up.' : 'And here is the next room. Everything is designed to feel connected.';
      case 'detail': return real(p.materials[sc.n]) ? 'Look closely at the ' + p.materials[sc.n] + '. The details make the difference.' : 'Now the details: the finishes, the joinery and the lighting.';
      case 'ba': return 'Drag the slider to see this space before and after.';
      case 'facts':
        var f = []; if (real(p.area)) f.push('about ' + p.area); if (real(p.year)) f.push('completed in ' + p.year); if (real(p.scope)) f.push('scope: ' + p.scope);
        return f.length ? 'A few facts: ' + f.join(', ') + '.' : 'The full project facts will be added by the studio.';
      case 'next': return 'That is the tour! Shall we see another project, or book a consultation?';
    }
    return '';
  }
  var voiceOn = false;
  function speak(t) {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel(); if (!voiceOn || !t) return;
    var u = new SpeechSynthesisUtterance(t); u.rate = .95; u.pitch = 1.05; speechSynthesis.speak(u);
  }

  var current = null;

  function open(slug, opts) {
    opts = opts || {};
    if (current) current.destroy(true);
    var p = find(slug); if (!p) return;
    var i = S.projects.indexOf(p), next = S.projects[(i + 1) % S.projects.length];
    var scenes = scenesFor(p), idx = -1, elapsed = 0, paused = false, last = 0, raf = 0, holdT = 0;
    var opener = document.activeElement;

    var el = document.createElement('div');
    el.className = 'player';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', p.name + ' walkthrough');
    el.innerHTML = '<div class="pl-frame"><div class="pl-bar">' + scenes.map(function () { return '<i><b></b></i>'; }).join('') + '</div>' +
      '<button class="pl-close" type="button" aria-label="Close walkthrough">×</button><div class="pl-stage" aria-live="polite"></div>' +
      '<button class="pl-zone prev" type="button" aria-label="Previous scene"></button><button class="pl-zone next" type="button" aria-label="Next scene"></button>' +
      '<div class="guide"><div class="guide-av" role="img" aria-label="Your sales guide"></div><div class="guide-bub"><b>' + esc(S.studio.guideName || 'Your guide') + '</b><span class="guide-say"></span></div>' +
      ('speechSynthesis' in window ? '<button class="guide-voice" type="button" aria-pressed="false" aria-label="Turn guide voice on" title="Guide voice">🔊</button>' : '') + '</div>' +
      '<a class="btn btn-primary pl-book" href="' + base + 'contact.html#book">Book a consultation</a></div>';
    if (opts.origin && opts.origin.x != null) el.style.transformOrigin = opts.origin.x + 'px ' + opts.origin.y + 'px';
    document.body.appendChild(el); document.body.classList.add('player-open');

    var stage = el.querySelector('.pl-stage'), bars = [].slice.call(el.querySelectorAll('.pl-bar b'));
    var say = el.querySelector('.guide-say'), vbtn = el.querySelector('.guide-voice');
    if (vbtn) {
      vbtn.setAttribute('aria-pressed', voiceOn);
      vbtn.addEventListener('click', function () {
        voiceOn = !voiceOn; vbtn.setAttribute('aria-pressed', voiceOn);
        vbtn.setAttribute('aria-label', voiceOn ? 'Turn guide voice off' : 'Turn guide voice on');
        speak(voiceOn ? guideLine(p, scenes[idx]) : '');
      });
    }

    function show(n) {
      n = Math.max(0, Math.min(scenes.length - 1, n));
      if (n === idx) return;
      var old = stage.firstElementChild;
      if (old) { old.classList.add('gone'); setTimeout(function () { old.remove(); }, 700); }
      idx = n; elapsed = 0;
      var d = document.createElement('div'); d.className = 'scene ' + scenes[n].k + '-scene' + (reduce ? ' nomotion' : '');
      d.innerHTML = scene(p, scenes[n], { next: next });
      stage.appendChild(d);
      if (window.initBA) window.initBA(d);
      bars.forEach(function (b, j) { b.style.transform = 'scaleX(' + (j < n ? 1 : 0) + ')'; });
      var gl = guideLine(p, scenes[n]); say.textContent = gl; speak(gl);
    }
    function go(n) { if (n >= scenes.length) return; show(n); }

    function tick(t) {
      var dt = last ? Math.min(100, t - last) : 0; last = t;
      var sc = scenes[idx];
      if (sc && sc.d && !paused) {
        elapsed += dt; bars[idx].style.transform = 'scaleX(' + Math.min(1, elapsed / sc.d) + ')';
        if (elapsed >= sc.d) go(idx + 1);
      } else if (sc && !sc.d) bars[idx].style.transform = 'scaleX(1)';
      raf = requestAnimationFrame(tick);
    }

    var sx = 0, sy = 0, moved = false;
    var frame = el.querySelector('.pl-frame');
    frame.addEventListener('pointerdown', function (e) {
      if (e.target.closest('input,a,button')) return;
      sx = e.clientX; sy = e.clientY; moved = false; holdT = setTimeout(function () { paused = true; }, 250);
    });
    function release(e) {
      clearTimeout(holdT); paused = false;
      if (e.target && e.target.closest && e.target.closest('input')) return;
      var dy = (e.clientY || 0) - sy; if (sy && Math.abs(dy) > 60) { go(dy < 0 ? idx + 1 : idx - 1); } sy = 0;
    }
    frame.addEventListener('pointerup', release); frame.addEventListener('pointercancel', function () { clearTimeout(holdT); paused = false; });
    el.querySelector('.pl-zone.prev').addEventListener('click', function () { go(idx - 1); });
    el.querySelector('.pl-zone.next').addEventListener('click', function () { go(idx + 1); });

    function onKey(e) {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown') { go(idx + 1); e.preventDefault(); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') { go(idx - 1); e.preventDefault(); }
      else if (e.key === ' ') { paused = !paused; e.preventDefault(); }
      else if (e.key === 'Tab') { // keep focus inside the dialog
        var f = [].slice.call(el.querySelectorAll('button,a,input')); if (!f.length) return;
        var a = f[0], b = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { b.focus(); e.preventDefault(); }
        else if (!e.shiftKey && document.activeElement === b) { a.focus(); e.preventDefault(); }
      }
    }
    document.addEventListener('keydown', onKey);

    el.addEventListener('click', function (e) {
      var act = e.target.closest('[data-act]'); if (!act) return;
      if (act.dataset.act === 'next') { destroy(true); if (opts.onNext) opts.onNext(next); else open(next.slug, opts); }
      if (act.dataset.act === 'lobby' && opts.onClose) { e.preventDefault(); close(); }
    });
    el.querySelector('.pl-close').addEventListener('click', close);

    function destroy(silent) {
      cancelAnimationFrame(raf); document.removeEventListener('keydown', onKey);
      if ('speechSynthesis' in window) speechSynthesis.cancel();
      el.remove(); current = null;
      if (!silent) { document.body.classList.remove('player-open'); if (opener && opener.focus) opener.focus(); }
    }
    function close() {
      el.classList.add('out');
      setTimeout(function () { destroy(false); if (opts.onClose) opts.onClose(p); }, reduce ? 0 : 380);
    }

    current = { destroy: destroy };
    show(0); raf = requestAnimationFrame(tick);
    el.querySelector('.pl-close').focus();
  }

  window.WalkPlayer = { open: open, speak: speak, setVoice: function (v) { voiceOn = !!v; if (!voiceOn && 'speechSynthesis' in window) speechSynthesis.cancel(); }, isVoice: function () { return voiceOn; } };
})();
