/* =====================================================================
   DESIGN PLANNER — "Create your own interior design now"
   A short guided questionnaire (home or commercial) that ends in a ready-to-send design brief.
   Delivery uses whatever the studio has set in data.js (formEndpoint, WhatsApp, email); until then the visitor can copy the brief or message the studio on Instagram.
   ===================================================================== */
(function () {
  var S = window.SITE || {}, studio = S.studio || {}, cfg = S.config || {};
  var el = null, a = {}, idx = 0, doneInfo = null, onClose = null, lastFocus = null;

  function o(v, t, sub) { return { v: v, t: t, sub: sub || '' }; }
  var LABEL = {};      // value -> readable label, filled while building steps

  var HOME_STYLES = [o('modern', 'Modern', 'Clean lines, light and open'), o('cozy', 'Cozy living', 'Warm, soft and homely'), o('minimal', 'Minimalist', 'Calm, uncluttered, essential'), o('luxury', 'Luxury palace', 'Rich materials, grand details'), o('duplex', 'Modern duplex', 'Double-height, statement staircase'), o('classic', 'Classic / traditional', 'Timeless, carved and warm'), o('unsure', 'Not sure yet', 'Suggest something for me')];
  var BIZ_STYLES = [o('modern', 'Modern', 'Clean and contemporary'), o('luxury', 'Luxury', 'Premium and high-end'), o('minimal', 'Minimalist', 'Simple, product first'), o('brand', 'Brand-themed', 'Bold, built around your brand'), o('industrial', 'Industrial', 'Raw textures, metal and wood'), o('unsure', 'Not sure yet', 'Suggest something for me')];
  var PRODUCT = ['Clothing & fashion', 'Footwear', 'Electronics & mobiles', 'Jewellery', 'Furniture & home décor', 'Supermarket / grocery', 'Café / food & beverage', 'Ice-cream & desserts', 'Pharmacy', 'Other'];
  var SERVICE = ['Office / co-working', 'Salon / spa', 'Clinic / hospital', 'Gym / fitness', 'Restaurant / food court', 'Education / coaching', 'Bank / finance', 'Hotel / hospitality', 'Other'];

  function steps() {
    var s = [{ id: 'kind', q: 'What would you like us to design?', type: 'one', opts: [o('home', 'Home', 'Apartment, villa or duplex'), o('commercial', 'Commercial space', 'Shop, office, café, clinic and more')] }];
    if (a.kind === 'home') {
      s.push({ id: 'home', q: 'What type of home is it?', type: 'one', opts: [o('apartment', 'Apartment', 'A flat in a building'), o('villa', 'Villa / independent house', 'Your own house'), o('duplex', 'Duplex / penthouse', 'Two levels')] });
      if (a.home === 'apartment') s.push({ id: 'bhk', q: 'How big is the apartment?', type: 'one', opts: [o('1 BHK', '1 BHK'), o('2 BHK', '2 BHK'), o('3 BHK', '3 BHK'), o('4 BHK or more', '4 BHK or more')] });
      else if (a.home) s.push({ id: 'beds', q: 'How many bedrooms?', type: 'one', opts: [o('2 bedrooms', '2'), o('3 bedrooms', '3'), o('4 bedrooms', '4'), o('5 or more bedrooms', '5 or more')] });
      s.push({ id: 'rooms', q: 'Which areas should we design?', hint: 'Choose all that apply.', type: 'multi', opts: ['Full home', 'Living & dining', 'Kitchen', 'Bedrooms', 'Wardrobe / dressing', 'Kids room', 'Pooja room', 'Home office', 'Balcony / terrace'].map(function (t) { return o(t, t); }) });
      s.push({ id: 'style', q: 'Which style do you love?', type: 'one', opts: HOME_STYLES });
    } else if (a.kind === 'commercial') {
      s.push({ id: 'biz', q: 'Is your business product-based or service-based?', type: 'one', opts: [o('product', 'Product-based', 'You sell items'), o('service', 'Service-based', 'You offer a service')] });
      if (a.biz) s.push({ id: 'what', q: a.biz === 'product' ? 'What do you sell?' : 'What service do you offer?', type: 'what', opts: (a.biz === 'product' ? PRODUCT : SERVICE).map(function (t) { return o(t, t); }) });
      s.push({ id: 'style', q: 'Which look suits your brand?', type: 'one', opts: BIZ_STYLES });
    }
    if (a.kind) {
      s.push({ id: 'status', q: 'What is the current state of the space?', type: 'one', opts: [o('New construction', 'New construction', 'Being built or planned'), o('Empty shell', 'Empty shell', 'Ready for interiors'), o('Renovation', 'Renovation / makeover', 'Redo an existing space')] });
      s.push({ id: 'size', q: 'How big is the space?', hint: 'Width × length in feet. We will work out the square feet for you.', type: 'size' });
      s.push({ id: 'plan', q: 'Budget and timing', type: 'plan' });
      s.push({ id: 'contact', q: 'Almost done! How can we reach you?', type: 'contact' });
    }
    return s;
  }

  /* ---------- small helpers ---------- */
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function sq() { var w = parseFloat(a.w), l = parseFloat(a.l); if (w > 0 && l > 0) return Math.round(w * l); var t = parseFloat(a.area); return t > 0 ? Math.round(t) : 0; }
  function optLabel(list, v) { for (var i = 0; i < list.length; i++) if (list[i].v === v) return list[i].t; return v; }

  function briefText() {
    var L = ['Design brief for ' + (studio.name || 'The Red and White Design Studio')];
    var proj = a.kind === 'home' ? ['Home', a.home === 'apartment' ? 'Apartment' : a.home === 'villa' ? 'Villa / independent house' : 'Duplex / penthouse', a.bhk || a.beds] : ['Commercial', a.biz === 'product' ? 'Product-based' : 'Service-based', a.what && a.what + (a.whatMore ? ' (' + a.whatMore + ')' : '')];
    L.push('Project: ' + proj.filter(Boolean).join(' · '));
    if (a.rooms && a.rooms.length) L.push('Areas: ' + a.rooms.join(', '));
    var styles = a.kind === 'home' ? HOME_STYLES : BIZ_STYLES; if (a.style) L.push('Style: ' + optLabel(styles, a.style));
    if (a.status) L.push('Space: ' + a.status);
    var area = sq(); if (a.w && a.l) L.push('Size: ' + a.w + ' ft × ' + a.l + ' ft = ' + area + ' sq ft'); else if (area) L.push('Size: about ' + area + ' sq ft'); else L.push('Size: not sure yet');
    if (a.budget) L.push('Budget: ' + a.budget); if (a.timeline) L.push('Start: ' + a.timeline);
    L.push('Name: ' + (a.name || '')); L.push('Phone: ' + (a.phone || '')); if (a.city) L.push('City: ' + a.city); if (a.email) L.push('Email: ' + a.email); if (a.notes) L.push('Notes: ' + a.notes);
    return L.join('\n');
  }

  /* ---------- the dialog ---------- */
  function build() {
    el = document.createElement('div'); el.className = 'planner'; el.id = 'planner'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Plan your interior design'); el.hidden = true;
    el.innerHTML = '<div class="pl-card"><div class="pl-top"><button class="pl-back" type="button" aria-label="Back">&#8592;</button><div class="pl-prog"><span class="pl-step"></span><div class="pl-bar"><i></i></div></div><button class="pl-x" type="button" aria-label="Close">&times;</button></div><div class="pl-body" tabindex="-1"></div><div class="pl-foot"></div></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      var t = e.target.closest('button, [data-act]'); if (!t) return;
      if (t.classList.contains('pl-x')) return close();
      if (t.classList.contains('pl-back')) return back();
      var act = t.dataset.act;
      if (act === 'pick') return pick(t.dataset.id, t.dataset.v);
      if (act === 'sel') return sel(t.dataset.id, t.dataset.v);
      if (act === 'tog') return toggle(t.dataset.id, t.dataset.v, t);
      if (act === 'next') return next();
      if (act === 'nosize') { a.nosize = true; a.w = a.l = a.area = ''; return go(idx + 1); }
      if (act === 'send') return submit();
      if (act === 'copy') return copy();
      if (act === 'again') { a = {}; idx = 0; doneInfo = null; return render(); }
    });
    el.addEventListener('input', function (e) {
      var t = e.target; if (!t.name) return; a[t.name] = t.value;
      if (t.name === 'w' || t.name === 'l' || t.name === 'area') { var n = el.querySelector('.pl-area'); if (n) n.textContent = sq() ? sq() + ' sq ft' : '—'; }
      validate();
    });
    addEventListener('keydown', function (e) { if (!el.hidden && e.key === 'Escape') close(); });
  }

  function current() { var all = steps(); return all[Math.min(idx, all.length - 1)]; }
  function total() { return steps().length; }
  function go(i) { idx = Math.max(0, i); render(); }
  function back() { if (doneInfo) return; if (idx > 0) go(idx - 1); else close(); }
  function next() { go(idx + 1); }

  function pick(id, v) { if (id === 'kind' && a.kind !== v) { var keep = { kind: v, name: a.name, phone: a.phone, city: a.city, email: a.email }; a = keep; } else a[id] = v; setTimeout(function () { go(idx + 1); }, 160); render(true); }
  function sel(id, v) { a[id] = v; render(true); }
  function toggle(id, v, btn) {
    var arr = a[id] || (a[id] = []), i = arr.indexOf(v);
    if (v === 'Full home') { a[id] = i < 0 ? ['Full home'] : []; render(true); return; }
    var fh = arr.indexOf('Full home'); if (fh > -1) arr.splice(fh, 1); i = arr.indexOf(v);
    if (i < 0) arr.push(v); else arr.splice(i, 1); render(true);
  }

  function valid(st) {
    switch (st.type) {
      case 'multi': return (a[st.id] || []).length > 0;
      case 'what': return !!a.what && (a.what !== 'Other' || (a.whatMore || '').trim().length > 1);
      case 'size': return sq() > 0;
      case 'plan': return !!a.budget && !!a.timeline;
      case 'contact': return (a.name || '').trim().length > 1 && (a.phone || '').replace(/\D/g, '').length >= 10;
      default: return !!a[st.id];
    }
  }
  function validate() { var st = current(), b = el.querySelector('[data-act="next"],[data-act="send"]'); if (b) b.disabled = !valid(st); }

  function cards(st) {
    var cur = a[st.id], multi = st.type === 'multi', selected = multi ? (a[st.id] || []) : [cur];
    return '<div class="pl-opts' + (st.opts.some(function (x) { return x.sub; }) ? ' has-sub' : '') + '">' + st.opts.map(function (x) {
      var on = selected.indexOf(x.v) > -1;
      return '<button type="button" class="pl-opt' + (on ? ' on' : '') + '" data-act="' + (multi ? 'tog' : (st.noAdvance ? 'sel' : 'pick')) + '" data-id="' + st.id + '" data-v="' + esc(x.v) + '" aria-pressed="' + on + '"><b>' + esc(x.t) + '</b>' + (x.sub ? '<small>' + esc(x.sub) + '</small>' : '') + '</button>';
    }).join('') + '</div>';
  }
  function group(title, id, vals) {
    return '<p class="pl-gl">' + title + '</p><div class="pl-opts">' + vals.map(function (v) { var on = a[id] === v; return '<button type="button" class="pl-opt' + (on ? ' on' : '') + '" data-act="pick2" data-id="' + id + '" data-v="' + esc(v) + '" aria-pressed="' + on + '"><b>' + esc(v) + '</b></button>'; }).join('') + '</div>';
  }

  function render(keepScroll) {
    if (!el) build();
    var body = el.querySelector('.pl-body'), foot = el.querySelector('.pl-foot'), y = body.scrollTop;
    if (doneInfo) return renderDone();
    var st = current(), n = total();
    el.querySelector('.pl-step').textContent = 'Step ' + (idx + 1) + ' of ' + n;
    el.querySelector('.pl-bar i').style.width = Math.round(((idx + 1) / n) * 100) + '%';
    var h = '<h2 class="pl-q">' + esc(st.q) + '</h2>' + (st.hint ? '<p class="pl-hint">' + esc(st.hint) + '</p>' : '');
    var needsNext = false, nextLabel = 'Continue';
    if (st.type === 'one') h += cards(st);
    else if (st.type === 'multi') { h += cards(st); needsNext = true; }
    else if (st.type === 'what') {
      h += cards({ id: 'what', type: 'one', opts: st.opts, noAdvance: true });
      h += '<label class="pl-f' + (a.what === 'Other' ? ' req' : '') + '">' + (a.what === 'Other' ? 'Tell us what it is' : 'Anything more about your business? (optional)') + '<input name="whatMore" value="' + esc(a.whatMore || '') + '" maxlength="80" autocomplete="off"></label>'; needsNext = true;
    } else if (st.type === 'size') {
      h += '<div class="pl-size"><label class="pl-f">Width (ft)<input name="w" inputmode="decimal" value="' + esc(a.w || '') + '" placeholder="e.g. 30" autocomplete="off"></label><span class="pl-times">×</span><label class="pl-f">Length (ft)<input name="l" inputmode="decimal" value="' + esc(a.l || '') + '" placeholder="e.g. 40" autocomplete="off"></label></div>' +
        '<p class="pl-total">Total area: <strong class="pl-area">' + (sq() ? sq() + ' sq ft' : '—') + '</strong></p>' +
        '<label class="pl-f">Or enter the total area directly (sq ft)<input name="area" inputmode="numeric" value="' + esc(a.area || '') + '" placeholder="e.g. 1200" autocomplete="off"></label>' +
        '<button type="button" class="pl-skip" data-act="nosize">I am not sure of the size yet</button>'; needsNext = true;
    } else if (st.type === 'plan') {
      h += group('Budget range', 'budget', ['Under ₹5 lakh', '₹5 – 15 lakh', '₹15 – 40 lakh', '₹40 lakh and above', 'Not decided yet']) + group('When would you like to start?', 'timeline', ['Right away', 'Within 1 – 3 months', 'In 3 – 6 months', 'Just exploring']); needsNext = true;
    } else if (st.type === 'contact') {
      h += '<label class="pl-f req">Your name<input name="name" value="' + esc(a.name || '') + '" autocomplete="name" maxlength="60"></label>' +
        '<label class="pl-f req">Phone / WhatsApp number<input name="phone" type="tel" inputmode="tel" value="' + esc(a.phone || '') + '" autocomplete="tel" maxlength="20"></label>' +
        '<label class="pl-f">City / area<input name="city" value="' + esc(a.city || studio.city || '') + '" autocomplete="address-level2" maxlength="40"></label>' +
        '<label class="pl-f">Email (optional)<input name="email" type="email" inputmode="email" value="' + esc(a.email || '') + '" autocomplete="email" maxlength="80"></label>' +
        '<label class="pl-f">Anything else we should know? (optional)<textarea name="notes" rows="3" maxlength="400">' + esc(a.notes || '') + '</textarea></label>' +
        '<p class="pl-fine">We use these details only to contact you about your design.</p>';
      needsNext = true; nextLabel = 'Create my design brief';
    }
    body.innerHTML = h;
    foot.innerHTML = needsNext ? '<button type="button" class="btn btn-primary pl-next" data-act="' + (st.type === 'contact' ? 'send' : 'next') + '">' + nextLabel + '</button>' : '';
    el.querySelector('.pl-back').style.visibility = idx === 0 ? 'hidden' : 'visible';
    // the second option groups (budget / timeline) use their own handler
    body.querySelectorAll('[data-act="pick2"]').forEach(function (b) { b.addEventListener('click', function (e) { e.stopPropagation(); a[b.dataset.id] = b.dataset.v; render(true); }); });
    validate();
    if (keepScroll) body.scrollTop = y; else body.scrollTop = 0;
  }

  /* ---------- finish ---------- */
  function submit() {
    var st = current(); if (!valid(st)) return;
    try { localStorage.setItem('rw-brief', JSON.stringify(a)); } catch (e) {}
    var text = briefText(), info = { text: text, sent: false, how: '' };
    if (cfg.formEndpoint) {
      var btn = el.querySelector('.pl-next'); if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
      fetch(cfg.formEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: 'design-planner', answers: a, brief: text }) })
        .then(function (r) { info.sent = r.ok; info.how = 'form'; doneInfo = info; render(); })
        .catch(function () { doneInfo = info; render(); });
      return;
    }
    doneInfo = info; render();
  }

  function renderDone() {
    var info = doneInfo, wa = (studio.whatsapp || '').replace(/\D/g, ''), mail = studio.email || '';
    el.querySelector('.pl-step').textContent = 'Your design brief'; el.querySelector('.pl-bar i').style.width = '100%'; el.querySelector('.pl-back').style.visibility = 'hidden';
    var h = '<h2 class="pl-q">' + (info.sent ? 'Thank you, ' + esc((a.name || '').split(' ')[0]) + '!' : 'Your design brief is ready') + '</h2>' +
      '<p class="pl-hint">' + (info.sent ? 'The studio has your brief and will contact you on ' + esc(a.phone) + '.' : 'Send it to the studio in one tap, so the team can plan your consultation.') + '</p>' +
      '<pre class="pl-sum">' + esc(info.text) + '</pre><div class="pl-send">';
    if (!info.sent) {
      if (wa) h += '<a class="btn btn-primary" target="_blank" rel="noopener" href="https://wa.me/' + wa + '?text=' + encodeURIComponent(info.text) + '">Send on WhatsApp</a>';
      if (mail) h += '<a class="btn btn-primary" href="mailto:' + esc(mail) + '?subject=' + encodeURIComponent('Interior design brief – ' + (a.name || '')) + '&body=' + encodeURIComponent(info.text) + '">Send by email</a>';
      h += '<button type="button" class="btn ' + (wa || mail ? 'btn-ghost' : 'btn-primary') + '" data-act="copy">Copy my brief</button>';
      if (studio.instagram) h += '<a class="btn btn-ghost" target="_blank" rel="noopener" href="' + esc(studio.instagram) + '">Message us on Instagram ' + esc(studio.handle || '') + '</a>';
    }
    h += '<a class="btn btn-ghost" href="contact.html#book">Book a free consultation</a><button type="button" class="pl-skip" data-act="again">Start again</button></div>';
    el.querySelector('.pl-body').innerHTML = h; el.querySelector('.pl-foot').innerHTML = ''; el.querySelector('.pl-body').scrollTop = 0;
  }
  function copy() {
    var t = doneInfo && doneInfo.text; if (!t) return;
    var ok = function () { if (window.toast) window.toast('Brief copied. Paste it in your message to the studio.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, ok); else { var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} ta.remove(); ok(); }
  }

  function open(opts) {
    if (!el) build();
    onClose = opts && opts.onClose || null; lastFocus = document.activeElement; doneInfo = null;
    try { var s = JSON.parse(localStorage.getItem('rw-brief') || 'null'); if (s && !a.kind) { a.name = s.name; a.phone = s.phone; a.city = s.city; a.email = s.email; } } catch (e) {}
    idx = 0; a = { name: a.name, phone: a.phone, city: a.city, email: a.email };
    el.hidden = false; document.documentElement.classList.add('pl-open'); render(); setTimeout(function () { el.querySelector('.pl-body').focus({ preventScroll: true }); }, 30);
  }
  function close() {
    if (!el || el.hidden) return; el.hidden = true; document.documentElement.classList.remove('pl-open');
    var f = onClose; onClose = null; if (f) f(); else if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  window.RWPlanner = { open: open, close: close };
  // the bottom "Create my dream design" button opens the questionnaire too (the link stays as a no-script fallback)
  document.addEventListener('click', function (e) {
    var l = e.target.closest && e.target.closest('.hc-red'); if (!l) return;
    e.preventDefault(); open();
  });
})();
