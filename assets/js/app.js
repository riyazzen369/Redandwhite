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
