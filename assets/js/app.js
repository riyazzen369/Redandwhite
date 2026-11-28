/* Shared behaviour: menu sheet, toast, portfolio filter, before/after slider. */
(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  window.toast = function (msg) {
    var t = $('#toast'); if (!t) return;
    t.textContent = msg; t.classList.add('on');
    clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('on'); }, 3200);
  };

  // Bottom-sheet menu
  var sheet = $('#sheet'), btn = $('.menu-btn');
  function setSheet(open) {
    if (!sheet) return;
    sheet.hidden = !open; btn.setAttribute('aria-expanded', open);
    if (open) { var c = $('.sheet-close', sheet); if (c) c.focus(); } else { btn.focus(); }
  }
  if (btn) btn.addEventListener('click', function () { setSheet(true); });
  if (sheet) {
    $$('[data-close]', sheet).forEach(function (e) { e.addEventListener('click', function () { setSheet(false); }); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sheet.hidden) setSheet(false); });
  }

  // Portfolio filter chips
  $$('.chip').forEach(function (chip) {
    chip.addEventListener('click', function () {
      var f = chip.dataset.filter;
      $$('.chip').forEach(function (c) { c.setAttribute('aria-pressed', c === chip); });
      $$('.card[data-type]').forEach(function (c) { c.hidden = !(f === 'all' || c.dataset.type === f); });
    });
  });

  // Before / after slider
  window.initBA = function (root) {
    $$('.ba', root || document).forEach(function (ba) {
      var input = $('input', ba); if (!input || ba._ba) return; ba._ba = 1;
      input.addEventListener('input', function () { ba.style.setProperty('--pos', input.value + '%'); });
    });
  };
  window.initBA();
})();

/* ---------- cinematic motion for the inner pages: reveals, depth tilt, parallax, progress bar ---------- */
(function () {
  if (!document.body.classList.contains('is-page')) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.classList.add('fx');
  var bar = document.createElement('div'); bar.className = 'fx-bar'; document.body.appendChild(bar);
  var els = [].slice.call(document.querySelectorAll('.page-head > *, .card, .facts > *, .gallery > *, .grid3 > *, .contact-grid > *, main h2, main .lede, .footer'));
  els.forEach(function (el, i) { el.classList.add('rv'); el.style.setProperty('--d', ((i % 4) * 70) + 'ms'); });
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { threshold: .12, rootMargin: '0px 0px -6% 0px' });
    els.forEach(function (el) { io.observe(el); });
  } else els.forEach(function (el) { el.classList.add('in'); });
  var imgs = [].slice.call(document.querySelectorAll('.card .ph, .gallery .ph'));
  var ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(function () {
      ticking = false; var h = document.documentElement.scrollHeight - innerHeight;
      bar.style.transform = 'scaleX(' + (h > 0 ? scrollY / h : 0) + ')';
      if (reduce) return;
      imgs.forEach(function (im) { var r = im.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return; var p = (r.top + r.height / 2 - innerHeight / 2) / innerHeight; im.style.setProperty('--py', (p * -14).toFixed(1) + 'px'); });
    });
  }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  if (!reduce && matchMedia('(hover:hover)').matches) {
    [].slice.call(document.querySelectorAll('.card')).forEach(function (c) {
      c.addEventListener('pointermove', function (e) { var r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; c.style.setProperty('--rx', (-y * 5).toFixed(2) + 'deg'); c.style.setProperty('--ry', (x * 6).toFixed(2) + 'deg'); c.style.setProperty('--gx', (x + .5) * 100 + '%'); c.style.setProperty('--gy', (y + .5) * 100 + '%'); });
      c.addEventListener('pointerleave', function () { c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg'); });
    });
  }
})();
