// Jump controls for any page taller than one viewport (owner 23/12).
//
// Icon-only round buttons pinned at the bottom right, so nothing needs
// translating and no text can overflow on a phone:
//   at the top     -> [down]
//   in the middle  -> [up] [down]
//   at the bottom  -> [up] [to top]
//
// A jump moves exactly one viewport MINUS one line of text, so the first line
// of the next view is the last line of the previous one - the reader never
// loses the sentence they were on. The step is computed from window.innerHeight
// and the body's real line-height, so a phone and a desktop both get a step
// that matches what they can see.
//
// Injected on every page by src/lib/inline-styles.mjs (one place, all pages);
// it removes itself on pages that fit in one view. Styles are added here (the
// CSP allows inline styles) so the blog's filtered stylesheet never has to know
// about classes that only exist in JavaScript.
(function () {
  var doc = document;
  if (doc.querySelector('[data-view-nav]')) return;

  var lang = String(doc.documentElement.lang || 'vi').toLowerCase().slice(0, 2);
  var labels = lang === 'vi'
    ? { up: 'Lên một màn hình', down: 'Xuống một màn hình', top: 'Về đầu trang' }
    : { up: 'One screen up', down: 'One screen down', top: 'Back to top' };

  var icons = {
    up: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>',
    down: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    top: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m6 11 6-6 6 6"/></svg>',
  };

  var style = doc.createElement('style');
  style.textContent = [
    '.view-nav{position:fixed;right:14px;bottom:18px;z-index:15;display:flex;flex-direction:column;align-items:center;gap:8px}',
    // display:flex above would otherwise override the hidden attribute.
    '.view-nav[hidden]{display:none}',
    // box-sizing keeps button (content-box by default) and the anchor the
    // same 40px outer size, so the circles line up on one axis.
    '.view-nav button{box-sizing:border-box;width:40px;height:40px;border-radius:50%;border:1px solid #d8e5de;background:rgba(255,255,255,.94);color:#0d6b4d;display:grid;place-items:center;cursor:pointer;padding:0;box-shadow:0 8px 20px rgba(18,54,46,.14)}',
    '.view-nav button[hidden]{display:none}',
    '.view-nav button:hover{background:#12362e;color:#c8f4dc}',
    // Download action (blog posts): icon-only round button standing alone
    // fixed until this script adopts it into the stack; hover/focus shows
    // the hint to its left.
    '.view-download{box-sizing:border-box;position:fixed;right:14px;bottom:18px;z-index:15;width:40px;height:40px;border-radius:50%;border:1px solid #d8e5de;background:#0d6b4d;color:#c8f4dc;display:grid;place-items:center;text-decoration:none;box-shadow:0 8px 20px rgba(18,54,46,.18)}',
    '.view-nav a.view-download{position:relative;right:auto;bottom:auto}',
    '.view-download:hover{background:#12362e}',
    '.view-download::after{content:attr(data-hint);position:absolute;right:calc(100% + 8px);top:50%;transform:translateY(-50%) translateX(4px);background:#12362e;color:#fff;font-size:11px;font-weight:700;padding:5px 9px;border-radius:7px;white-space:nowrap;opacity:0;pointer-events:none;transition:.15s ease}',
    '.view-download:hover::after,.view-download:focus-visible::after{opacity:1;transform:translateY(-50%) translateX(0)}',
    '@media(max-width:520px){.view-nav{right:10px;bottom:12px}.view-nav button{width:36px;height:36px}.view-download{right:10px;bottom:12px;width:36px;height:36px}}',
  ].join('\n');
  doc.head.appendChild(style);

  var nav = doc.createElement('div');
  nav.className = 'view-nav';
  nav.setAttribute('data-view-nav', '');
  nav.setAttribute('role', 'navigation');
  var buttons = {};
  ['up', 'down', 'top'].forEach(function (kind) {
    var b = doc.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', labels[kind]);
    b.setAttribute('title', labels[kind]);
    b.innerHTML = icons[kind];
    b.addEventListener('click', function () {
      if (kind === 'top') return scrollToTop();
      jump(kind === 'down' ? 1 : -1);
    });
    buttons[kind] = b;
    nav.appendChild(b);
  });
  // Adopt the page's download action (a.view-download, rendered by the blog
  // template) as the first item of the stack, above the jump buttons. It
  // stays visible even when the page fits in one view.
  var download = doc.querySelector('a.view-download');
  if (download) nav.insertBefore(download, nav.firstChild);
  doc.body.appendChild(nav);

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var behavior = reduceMotion ? 'auto' : 'smooth';

  // One visible viewport minus one line: the last line of this view is the
  // first line of the next (the overlap the owner asked for). The sticky bar
  // (site header on store pages, blog topbar on posts) covers the top of the
  // viewport, so it is subtracted too - otherwise the overlap line lands
  // underneath it and is never seen.
  function stickyBarHeight() {
    var best = 0;
    ['.site-header', '.blog-topbar'].forEach(function (sel) {
      var el = doc.querySelector(sel);
      if (!el) return;
      var style = window.getComputedStyle(el);
      if (style.position !== 'sticky' && style.position !== 'fixed') return;
      var h = el.getBoundingClientRect().height;
      if (h > best) best = h;
    });
    return best;
  }
  function step() {
    var line = parseFloat(window.getComputedStyle(doc.body).lineHeight);
    if (!isFinite(line) || line <= 0) line = 24;
    var visible = window.innerHeight - stickyBarHeight();
    return Math.max(120, visible - line);
  }
  function maxScroll() {
    return Math.max(0, doc.documentElement.scrollHeight - window.innerHeight);
  }
  function jump(direction) {
    var target = Math.min(maxScroll(), Math.max(0, window.scrollY + direction * step()));
    window.scrollTo({ top: target, behavior: behavior });
  }
  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: behavior });
  }

  // Package previews: the disclosure is icon-only, so its hover hint says
  // what the next click does - "xem file" while collapsed, "thu gọn" while
  // open - and is refreshed on every toggle.
  doc.querySelectorAll('details.release-preview').forEach(function (details) {
    var toggle = details.querySelector('.rp-toggle');
    if (!toggle) return;
    var setHint = function () {
      var label = details.open ? toggle.getAttribute('data-collapse') : toggle.getAttribute('data-expand');
      if (!label) return;
      toggle.setAttribute('title', label);
      toggle.setAttribute('aria-label', label);
    };
    details.addEventListener('toggle', setHint);
    setHint();
  });

  var frame = 0;
  function update() {
    frame = 0;
    var longEnough = doc.documentElement.scrollHeight > window.innerHeight + 8;
    nav.hidden = !longEnough && !download;
    if (!longEnough) return;
    var y = window.scrollY || doc.documentElement.scrollTop || 0;
    var atTop = y <= 2;
    var atBottom = y >= maxScroll() - 2;
    buttons.up.hidden = atTop;
    buttons.down.hidden = atBottom;
    buttons.top.hidden = !atBottom;
  }
  function schedule() {
    if (frame) return;
    frame = window.requestAnimationFrame(update);
  }
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  update();
})();
