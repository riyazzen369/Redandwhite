/* Contact page: front-end demo form + WhatsApp placeholder handling. */
(function () {
  var form = document.getElementById('enquiry'), err = document.getElementById('form-error'), ok = document.getElementById('form-ok');
  form.addEventListener('submit', function (e) {
    e.preventDefault(); ok.hidden = true; err.textContent = '';
    var d = new FormData(form);
    if (!d.get('name').trim() || !d.get('phone').trim() || !d.get('type')) { err.textContent = 'Please add your name, phone and project type.'; return; }
    // Delivery is not connected: SITE.config.formEndpoint is blank, so nothing is sent.
    ok.hidden = false; form.reset();
  });
  var wa = document.getElementById('wa');
  wa.addEventListener('click', function () {
    var n = (wa.dataset.wa || '').replace(/\D/g, '');
    if (!n) { window.toast('WhatsApp number not set yet (placeholder).'); return; }
    window.open('https://wa.me/' + n, '_blank', 'noopener');
  });
})();
