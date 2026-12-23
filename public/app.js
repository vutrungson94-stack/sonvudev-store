// Storefront renderer. Every user-facing string goes through I18N so the
// Vietnamese/English switch works without a reload.
function trackGa(eventName, params) {
  try {
    if (typeof window.gtag === 'function') window.gtag('event', eventName, params || {});
    else if (Array.isArray(window.dataLayer)) window.dataLayer.push(Object.assign({ event: eventName }, params || {}));
  } catch (e) {}
}
function gaItem(p) {
  if (!p) return null;
  return { item_id: String(p.id || p.slug || ''), item_name: String(p.name || ''), item_category: String(p.category || ''), price: Number(p.price) || 0, quantity: 1 };
}
function trackGaItem(eventName, p) {
  const item = gaItem(p);
  if (!item || !item.item_id) return;
  trackGa(eventName, { currency: 'VND', value: item.price, items: [item] });
}
const grid = document.getElementById('product-grid');
const count = document.getElementById('product-count');
const modal = document.getElementById('product-modal');
const modalContent = document.getElementById('modal-content');
const toast = document.getElementById('toast');

let products = [];
let activeFilter = 'all';
let payOptions = null;
let lastOrder = null;
let lastToken = null;
let currentOpenProduct = null;
let pendingBuyId = null; // queued by pre-hydration/delegated clicks until catalog loads
// One key per checkout attempt, so a retry after a dropped connection returns
// the order that already exists instead of opening a second one for one
// purchase. Cleared once an order is safely in hand.
let checkoutKey = null;
// The deadline is counted against the server's clock, not the device's.
let deadlineState = { expiresAt: null, offset: 0, serverTime: null };
let countdownTimer = null;
let watchTimer = null;

// I18N.t is (key, fallback, vars). Three slots, always in that order, so a page
// that fills placeholders passes vars and a page that does not simply omits them.
// One signature across all four page scripts: a wrapper that took only (key, vars)
// is what put `{support}` on the PayPal failure screen as a literal brace.
const T = (key, fallback, vars) => window.I18N.t(key, fallback, vars);
// esc and money now live in i18n.js, which every page already loads. They were typed out
// here and again in order.js, and had already drifted: this copy formatted every amount in
// Vietnamese even for a buyer who had switched the site to English, which showed 249.000
// where 249,000 was meant.
const esc = (v) => window.I18N.esc(v);
const money = (v, c) => window.I18N.money(v, c);
// Product copy is authored with blank lines between paragraphs. HTML collapses
// every newline, so a plain esc() turned a wall of text into one solid block.
// Escaping first and then turning the newlines into <p> keeps the structure
// without letting any markup through.
const paragraphs = (text) => String(text || '')
  .split(/\n{2,}/)
  .map((block) => block.trim())
  .filter(Boolean)
  .map((block) => `<p>${esc(block).replace(/\n/g, '<br>')}</p>`)
  .join('');
// initials used to be written out here in full, next to the copy the server
// renders the catalogue cards with. Two copies of a two-line function are not
// wrong today, but the card on the server and the card in the browser are the
// same card, and a product whose initials split differently after a rename is
// a product that looks like two products. The shared implementation is loaded
// before this file (format.js, then i18n.js, then this).
const initials = (n) => window.SVDFormat.initials(n);

function toastMsg(message, isError = false) {
  toast.textContent = message;
  toast.className = `toast show${isError ? ' error' : ''}`;
  clearTimeout(toastMsg.timer);
  toastMsg.timer = setTimeout(() => { toast.className = 'toast'; }, 4200);
}


// Lazy chunks: interaction-only code (purchase/order flow, search
// suggestions, homepage blog cards) loads on first use instead of at page
// load. Chunks are same-origin classic scripts sharing this file's global
// scope; each registers itself on window.__svdChunks, and its top-level
// function declarations replace these stubs once loaded. The version token
// is this script's own ?v=, forwarded by the hydration loader whose hash
// covers the chunk bytes too (scripts/build-web.mjs), so a chunk-only
// deploy busts the cached app.js pair instead of serving a year-old chunk.
const __svdSelfV = (() => { try { const m = String((document.currentScript && document.currentScript.src) || '').match(/[?&]v=([^&]+)/); return m ? m[1] : ''; } catch (_) { return ''; } })();
const __svdChunkPromises = {};
function __svdLoadChunk(name, file) {
  const ready = window.__svdChunks && window.__svdChunks[name];
  if (ready) return Promise.resolve(ready);
  if (!__svdChunkPromises[name]) {
    __svdChunkPromises[name] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/' + file + (__svdSelfV ? '?v=' + encodeURIComponent(__svdSelfV) : '');
      s.async = false;
      s.addEventListener('load', () => resolve(window.__svdChunks && window.__svdChunks[name]));
      s.addEventListener('error', () => { __svdChunkPromises[name] = null; reject(new Error('chunk load failed: ' + file)); });
      (document.head || document.documentElement).appendChild(s);
    });
  }
  return __svdChunkPromises[name];
}
function openPurchaseForm(idOrSlug) {
  const reg = window.__svdChunks && window.__svdChunks.checkout;
  if (reg) { reg.openPurchaseForm(idOrSlug); return; }
  __svdLoadChunk('checkout', 'checkout.js')
    .then((r) => r && r.ready())
    .then(() => { const r2 = window.__svdChunks.checkout; if (r2) r2.openPurchaseForm(idOrSlug); })
    .catch(() => toastMsg(T('products.loadError'), true));
}
function openProduct(id) {
  const reg = window.__svdChunks && window.__svdChunks.checkout;
  if (reg) { reg.openProduct(id); return; }
  __svdLoadChunk('checkout', 'checkout.js').then((r) => { if (r) r.openProduct(id); }).catch(() => toastMsg(T('products.loadError'), true));
}
function closeModal() {
  const reg = window.__svdChunks && window.__svdChunks.checkout;
  if (reg) { reg.closeModal(); return; }
  currentOpenProduct = null;
  if (modal) modal.hidden = true;
  document.body.classList.remove('modal-open');
}
function loadPayOptions() {
  const reg = window.__svdChunks && window.__svdChunks.checkout;
  if (reg) return reg.ready();
  return __svdLoadChunk('checkout', 'checkout.js').then((r) => r && r.ready());
}
function renderSuggestions(term) {
  const reg = window.__svdChunks && window.__svdChunks.search;
  if (reg) { reg.renderSuggestions(term); return; }
  if (!term || !String(term).trim()) return;
  __svdLoadChunk('search', 'search.js').then((r) => { if (r) r.renderSuggestions(term); }).catch(() => {});
}
function loadBlogCards() {
  const reg = window.__svdChunks && window.__svdChunks.blogCards;
  if (reg) { reg(); return; }
  __svdLoadChunk('blogCards', 'blog-cards.js').then((fn) => { if (fn) fn(); }).catch(() => {});
}

// Warm the cache for same-origin pages on hover/focus so the click that
// follows is served from cache instead of the origin. Once per URL; a missed
// prefetch is just the normal navigation.
const __svdPrefetched = new Set();
function __svdPrefetch(href) {
  try {
    const u = new URL(href, location.href);
    if (u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
    const key = u.pathname + u.search;
    if (__svdPrefetched.has(key)) return;
    __svdPrefetched.add(key);
    fetch(u.href, { credentials: 'same-origin' }).catch(() => {});
  } catch (_) {}
}
document.addEventListener('pointerover', (e) => { const a = e.target.closest && e.target.closest('a[href]'); if (a) __svdPrefetch(a.getAttribute('href')); });
document.addEventListener('focusin', (e) => { const a = e.target.closest && e.target.closest('a[href]'); if (a) __svdPrefetch(a.getAttribute('href')); });

// Family marketing copy (title/pitch/points) is ONE shipped JSON read by both
// this client renderer and the server renderer (src/pages.js). A failed fetch
// only costs the nicer copy: the card falls back to the representative product.
let FAMILY_COPY = null;
async function loadFamilyCopy() {
  try {
    const res = await fetch('/family-copy.json');
    if (res.ok) FAMILY_COPY = await res.json();
  } catch (_) { /* keep the fallback */ }
}

async function loadProducts() {
  try {
    const [res] = await Promise.all([fetch('/api/products'), loadFamilyCopy()]);
    const data = await res.json();
    if (!res.ok) throw Error(I18N.apiError(data, 'products.loadError'));
    products = data.products || [];
    render();
    if (pendingBuyId) { const id = pendingBuyId; pendingBuyId = null; openPurchaseForm(id); }
  } catch {
    // The server already rendered the catalogue — names, prices and buy links —
    // into this page. Replacing the grid with an error used to throw away working
    // cards when one fetch failed (Render waking up, an empty body behind a 502,
    // a JSON parse error at the edge). That turned a slow API into an empty shop
    // and made every other improvement pointless. Keep the SSR DOM intact: a
    // real catalogue from the server is better for a buyer than a blank grid.
    // Mark the degraded state for observability and say so quietly; a reload or
    // a later successful load still refreshes the list and opens queued ?buy.
    if (document.body) document.body.dataset.catalogue = 'degraded';
    toastMsg(T('products.loadError'), true);
  }
}

// Two ways to narrow the catalogue, and they compose.
//
// The filter row answers "what kind of thing"; the search box answers "which one".
// Both are here because the catalogue is meant to grow — the stats strip counts it,
// the admin panel publishes into it — and a name like "Excel Trusted Locations
// Setup" does not announce itself from a grid of cards.
//
// Client-side on purpose. The whole catalogue is already in the page and already in
// `products`, so this is a filter over an array: no endpoint, no index, no round
// trip, and nothing new to keep in step with the catalogue. A search endpoint would
// be the wrong shape for a list that fits in one screen, and it would be a second
// place for a product to be visible in or not.
//
// Vietnamese carries no word breaks between the parts of a name, so a prefix match
// is wrong for "bật macro": the words appear in any order and often not adjacent.
// Matching on the whole string, in the reader's own language, is what makes this
// usable — and searching the English copy while the page is in English, so a reader
// typing the name they were given finds it.
const searchInput = document.getElementById('product-search');
let searchTerm = '';


// Diacritics are folded so "trong tin cay" finds "Trong tin cây". A Vietnamese
// keyboard is easier with accents switched on, a Latin one is not, and a customer
// who cannot type the word they are looking for will not report that the search box
// is broken.
//
// Order matters, and it was wrong. The replacement for đ ran before toLowerCase(),
// and the pattern was lowercase-only — so "Đ" (U+0110) was missed by NFD, missed
// by the regex, and only became lowercase *after* the substitution it should have
// taken part in. Vietnamese product names very often start with Đ, so a search for
// "Đồ gỗ" folded to "đo gỗ" while the catalogue folded to "do go" from a name typed
// in lowercase: no match, no error, an empty result for a word that was right there.
// Lowercasing first makes the two sides of the comparison identical regardless of
// the case either was typed in.
const foldDiacritics = (value) => String(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').trim();

function matchesSearch(p) {
  if (!searchTerm) return true;
  const local = localized(p);
  // The localised copy is searched as well, so a Japanese visitor can find a
  // product by the Japanese name or description the card is actually showing,
  // instead of only by the Latin catalogue text.
  const haystack = [p.name, p.shortDescription, p.shortDescriptionEn, p.description, p.descriptionEn, p.category, p.platform,
    ...(p.features || []), ...(p.featuresEn || []),
    local.name, local.shortDescription, local.description, local.category, ...(local.features || [])];
  return foldDiacritics(haystack.filter(Boolean).join(' ')).includes(searchTerm);
}

function visibleProducts() {
  return products.filter((p) => (activeFilter === 'all' || p.category === activeFilter || p.platform === activeFilter) && matchesSearch(p));
}

// Products carry an optional English copy. When the visitor switches to English
// we prefer those fields but always fall back to the Vietnamese text, so a
// product that has not been translated yet never shows an empty description.
const currentLang = () => (window.I18N && window.I18N.lang) || 'vi';

function localized(p) {
  const lang = currentLang();
  // productLabel returns null when the catalogue value has no translation, so the
  // catalogue's own wording is the fallback here rather than an untranslated label
  // that looks translated.
  const category = window.I18N.productLabel('category', p.category) || p.category || '';
  const badge = window.I18N.productLabel('badge', p.badge) || p.badge || '';
  
  if (lang === 'vi' && category === p.category && badge === p.badge) return p;

  const overlay = window.I18N.productCopy(p) || {};
  const hasText = (value) => value !== undefined && value !== null && String(value).trim() !== '';
  const hasList = (value) => Array.isArray(value) && value.length > 0;
  const pickText = (ja, zh, en, vi, field) => {
    const localised = lang === 'ja' ? ja : lang === 'zh-CN' ? zh : null;
    if (hasText(localised)) return localised;
    if (lang === 'en' && hasText(en)) return en;
    if (hasText(overlay[field])) return overlay[field];
    if (hasText(en)) return en;
    return vi;
  };
  const pickList = (ja, zh, en, vi, field) => {
    const localised = lang === 'ja' ? ja : lang === 'zh-CN' ? zh : null;
    if (hasList(localised)) return localised;
    if (lang === 'en' && hasList(en)) return en;
    if (hasList(overlay[field])) return overlay[field];
    if (hasList(en)) return en;
    return vi;
  };

  // Requirements are the one field where the source copy may not be shown at all.
  // The catalogue stores them in Vietnamese only, so an English or Japanese page
  // that printed them would put Vietnamese body text under a translated heading;
  // the honest notice is shown instead until the locale asset carries a translation.
  // Vietnamese is the source language and always sees its own text.
  const reqSource = (p.requirementsEn && String(p.requirementsEn).trim())
    ? p.requirementsEn
    : String(p.requirements || '');
  const requirements = lang === 'vi'
    ? String(p.requirements || '')
    : (hasText(overlay.requirements)
      ? overlay.requirements
      : (/[^\x00-\x7F]/.test(reqSource) ? T('product.requirementsViOnly') : reqSource));

  return {
    ...p,
    category,
    badge,
    name: pickText(p.nameJa, p.nameZh, p.nameEn, p.name, 'name'),
    shortDescription: pickText(p.shortDescriptionJa, p.shortDescriptionZh, p.shortDescriptionEn, p.shortDescription, 'shortDescription'),
    description: pickText(p.descriptionJa, p.descriptionZh, p.descriptionEn, p.description, 'description'),
    requirements,
    features: pickList(p.featuresJa, p.featuresZh, p.featuresEn, p.features, 'features'),
  };
}


const __svdRecordedSearches = new Set();
function recordSiteSearch(detail) {
  try {
    const term = String((detail && detail.term) || '').trim();
    if (term.length < 3) return;
    const lang = (detail && detail.lang) || currentLang();
    const key = `${lang}|${term.toLowerCase()}`;
    if (__svdRecordedSearches.has(key)) return;
    __svdRecordedSearches.add(key);
    const payload = JSON.stringify({ q: term, lang, results: Number(detail && detail.results) || 0 });
    if (window.navigator && window.navigator.sendBeacon) {
      window.navigator.sendBeacon('/api/search-query', new Blob([payload], { type: 'application/json' }));
    } else if (window.fetch) {
      window.fetch('/api/search-query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(() => {});
    }
  } catch (_) { /* demand recording is optional */ }
}

function emitSearchEvent(detail) {
  try {
    var payload = Object.assign({}, detail, {
      // GA4-friendly alias; keep `term` for existing consumers.
      search_term: detail && detail.term != null ? String(detail.term) : '',
      page_path: (window.location && window.location.pathname) || ''
    });
    window.dispatchEvent(new CustomEvent('sonvudev:search', { detail: payload }));
    if (Array.isArray(window.dataLayer)) window.dataLayer.push(Object.assign({ event: 'site_search' }, payload));
    recordSiteSearch(detail);
    if (typeof window.gtag === 'function') window.gtag('event', 'search', { search_term: payload.search_term, results: payload.results, page_path: payload.page_path, site_filter: payload.filter, site_lang: payload.lang });
  } catch (_) { /* analytics is optional */ }
}

function render() {
  const list = visibleProducts();
  const hasQuery = !!(searchTerm && String(searchTerm).trim());
  const hasFilter = activeFilter !== 'all';
  const narrowing = hasQuery || hasFilter;
  // A count that only exists when something is hidden would move the row under the
  // reader's cursor while they type. It appears only once the search is doing
  // something, so the page looks the same at rest.
  count.textContent = `${list.length.toString().padStart(2, '0')} ${T('products.count')}`;
  if (!list.length && narrowing) {
    const q = String(searchTerm || '').trim();
    const first = products[0];
    const suggest = first ? `<br><small>${esc(T('products.didYouMean', 'Bạn có muốn tìm:', { term: q }))} <a class="text-link suggestion-link" data-suggest-first="1">${esc(first.name)}</a></small>` : '';
    grid.innerHTML = `<div class="empty-state" data-search-empty="1"><b>${esc(T('products.searchNoResultsTitle'))}</b><p>${esc(T('products.searchNoResultsText'))}${q ? `<br><small>${esc(q)}</small>${suggest}` : ''}</p><button type="button" class="text-link" data-clear-product-search="1">${esc(T('products.searchClear'))}</button></div>`;
    const clearBtn = grid.querySelector('[data-clear-product-search]');
    if (clearBtn) clearBtn.addEventListener('click', () => {
      searchTerm = '';
      if (searchInput) { searchInput.value = ''; searchInput.focus(); }
      render();
    });
    const suggestLink = grid.querySelector('[data-suggest-first]');
    if (suggestLink) suggestLink.addEventListener('click', () => {
      searchTerm = '';
      if (searchInput) { searchInput.value = ''; searchInput.focus(); }
      activeFilter = 'all';
      document.querySelectorAll('.filter').forEach((b) => b.classList.remove('active'));
      const allBtn = document.querySelector('.filter[data-filter="all"]');
      if (allBtn) allBtn.classList.add('active');
      openPurchaseForm(first.id);
      render();
    });
  } else if (!list.length) {
    grid.innerHTML = `<div class="empty-state"><b>${esc(T('products.emptyTitle'))}</b><p>${esc(T('products.emptyText'))}</p></div>`;
  } else {
    // The server already rendered this grid, and i18n:ready repaints it right
    // after boot. Assigning innerHTML tears down and rebuilds every card (style
    // + layout for the whole grid) even when the bytes are identical, so a
    // no-op has to stay a no-op.
    const html = groupFamilies(list).map((g) => card(localized(g.representative), g)).join('');
    if (grid.innerHTML !== html) grid.innerHTML = html;
  }
  // L5 discoverability measurement hook (no PII beyond search intent term): lets owners
  // connect analytics and observe zero-result queries / filter usage.
  if (narrowing) emitSearchEvent({ term: String(searchTerm || '').slice(0, 120), filter: activeFilter, results: list.length, lang: currentLang() });
  // Search suggestions while typing (reduces zero-result rate, shortens time-to-product).
  renderSuggestions(searchTerm);
  // RULE: clicking a product opens the purchase form (docs/PURCHASE-LINK-RULES.md).
  // Intercept in-card links so crawlable/no-JS hrefs never "jump away" for users.
  grid.querySelectorAll('.product-card').forEach((c) => {
    // A family card navigates to the edition list instead of opening a purchase
    // form for one arbitrary edition.
    if (c.dataset.family) {
      c.onclick = (ev) => {
        if (ev.target.closest('a')) return; // the arrow is a real link
        const link = c.querySelector('a[href*="/product/"]');
        if (link) window.location.href = link.getAttribute('href');
      };
      return;
    }
    c.onclick = () => openPurchaseForm(c.dataset.id);
    c.querySelectorAll('a').forEach((a) => a.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      openPurchaseForm(c.dataset.id);
    }));
  });
}

// The price on screen follows the language the reader chose, and only when the
// server also sent the USD figure it actually charges. priceUsd comes from the
// same conversion checkout uses, so an English page quotes the number PayPal
// takes rather than the shelf price divided by the raw rate — which is a sum
// nobody pays and shows up first as a buyer who was quoted low at the payment
// step. Without priceUsd the shelf price is shown: wrong for the language, but
// never a number the buyer is not charged.
function isFreeProduct(p) {
  if (!p) return false;
  if (p.free === true || p.isFree === true || p.is_free === true) return true;
  const raw = p.price;
  if (raw === 'free' || raw === 'Free' || raw === 'FREE') return true;
  if (raw === null || raw === undefined || raw === '') return false;
  return Number(raw) === 0;
}
function freeLabel() { return (window.I18N && window.I18N.lang === 'vi') ? 'Miễn phí' : 'Free'; }
function priceFor(p) {
  if (isFreeProduct(p)) return freeLabel();
  if (window.I18N && window.I18N.lang !== 'vi' && p.priceUsd !== undefined && p.priceUsd !== null) {
    return money(p.priceUsd, 'USD');
  }
  return money(p.price, p.currency);
}

// Drawn arrow: the "↗" glyph renders lopsided inside the circle (owner report).
const ARROW_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M9 7h8v8"/></svg>';
const pickText = (entry) => {
  if (!entry) return '';
  return entry[currentLang()] || entry.en || entry.vi || '';
};

function card(p, group) {
  const lp = localized(p);
  const art = esc(lp.category.toLowerCase().replace(/\s+/g, '-'));
  // A family card is navigation, not a purchase: one edition cannot be bought
  // on behalf of the others. With a free edition the arrow downloads it (owner
  // 23/12: "muốn tải ngay"); without one it opens the edition list.
  const multi = group && group.members.length > 1;
  const familyCopy = multi && FAMILY_COPY ? (FAMILY_COPY.families || {})[group.family] || null : null;
  const familyCta = multi
    ? (group.hasFree ? pickText(FAMILY_COPY && FAMILY_COPY.freeCta) : `${T('products.from')} ${money(group.minPaid, p.currency || 'VND')}`)
    : '';
  const title = familyCopy ? pickText(familyCopy.title) : lp.name;
  const pitch = familyCopy ? pickText(familyCopy.pitch) : (lp.shortDescription || lp.description || '');
  const points = familyCopy
    ? (familyCopy.points[currentLang()] || familyCopy.points.en || familyCopy.points.vi || []).slice(0, 2)
    : (lp.features || []).slice(0, 2);
  // A family card is a hub, never a purchase: it goes straight to the page that
  // lists every edition (owner 23/12: no purchase form flashing first). That
  // page is where a free edition opens /free and a paid one opens checkout.
  const hubHref = multi ? `/product/${encodeURIComponent(lp.slug)}` : '';
  return `<article class="product-card" data-id="${esc(lp.id)}"${multi ? ` data-family="${esc(group.family)}" data-hub="${esc(hubHref)}"` : ''}>
    <div class="product-art art-${art}">
      <span class="product-badge">${esc(lp.badge || T('products.new'))}</span>
      <div class="product-logo">${initials(lp.name)}</div>
      <div class="art-grid"></div>
      <span class="art-spark">✦</span>
    </div>
    <div class="product-info">
      <div class="product-meta"><span>${esc(lp.platform)} · v${esc(lp.version)}</span><span>${esc(lp.category)}</span></div>
      <h3>${multi ? `<a class="product-page-link" href="${esc(hubHref)}">${esc(title)}</a>` : esc(title)}</h3>
      <p>${esc(pitch)}</p>
      <ul>${points.map((f) => `<li>✓ ${esc(f)}</li>`).join('')}</ul>
      <div class="product-buy">
        <strong>${multi ? esc(familyCta) : priceFor(lp)}</strong>
        ${multi
          ? `<a class="round-arrow" href="${esc(hubHref)}" aria-label="${esc(T('products.viewEditions'))} ${esc(title)}">${ARROW_ICON}</a>`
          : `<button class="round-arrow" aria-label="${esc(T('products.buyAria'))} ${esc(lp.name)}">${ARROW_ICON}</button>`}
      </div>
    </div>
  </article>`;
}

// Same grouping the server does: one card per product family (itemGroupId).
function groupFamilies(list) {
  const groups = new Map();
  for (const p of list) {
    const family = String(p.itemGroupId || p.item_group_id || p.slug || p.id);
    if (!groups.has(family)) groups.set(family, []);
    groups.get(family).push(p);
  }
  return [...groups.entries()].map(([family, members]) => {
    const paid = members.filter((m) => !isFreeProduct(m));
    const cheapest = [...paid].sort((a, b) => Number(a.price || 0) - Number(b.price || 0))[0];
    return { family, members, representative: cheapest || members[0], minPaid: paid.length ? Math.min(...paid.map((m) => Number(m.price || 0))) : 0, hasFree: members.some(isFreeProduct) };
  });
}


document.querySelectorAll('.filter').forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll('.filter').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeFilter = btn.dataset.filter;
    render();
  };
});

// Typing re-filters on every keystroke. The catalogue is already in memory, so
// there is nothing to wait for and nothing to debounce — a request would only add a
// way for the list to arrive out of order with the letters being typed.
//
// Esc clears it, which is the shortcut people already expect from a search field
// and which costs one line. A result that follows the cursor into a hidden state
// is not obvious otherwise: the box still reads what was typed.
if (searchInput) {
  searchInput.addEventListener('input', () => { searchTerm = foldDiacritics(searchInput.value); render(); });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !searchInput.value) return;
    e.preventDefault();
    searchInput.value = '';
    searchTerm = '';
    render();
  });
}
// Backdrop close needs the press to START on the backdrop too: releasing a
// text-selection drag outside the dialog fires click on the common ancestor
// (the backdrop), which used to blow away a half-filled checkout form when a
// buyer selected their email to copy it (owner report 2026-12-09).
let backdropPressStarted = false;
modal.addEventListener('pointerdown', (e) => { backdropPressStarted = e.target === modal; });
modal.addEventListener('click', (e) => {
  const onBackdrop = backdropPressStarted && e.target === modal;
  backdropPressStarted = false;
  if (onBackdrop || e.target.hasAttribute('data-close') || e.target.closest('[data-close]')) closeModal();
});
// Escape closes the dialog — except while the buyer is typing in a field,
// where Esc belongs to the field (clear/blur), not to discarding their name,
// email and payment choice mid-entry.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || modal.hidden) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
  closeModal();
});
// Ensure the built-in close button always works, even if the click target is a
// child node of the button (for example a text node or icon inside it).
document.querySelector('.modal-close')?.addEventListener('click', (e) => {
  e.stopPropagation();
  closeModal();
});

// Delegated: works for server-rendered cards before hydration and after re-renders.
 // Opens purchase form (never navigates to /product/*). See docs/PURCHASE-LINK-RULES.md.
 if (grid) grid.addEventListener('click', (e) => {
   const card = e.target.closest('.product-card[data-id]');
   if (!card) return;
   e.preventDefault();
   // A family card is a hub, not a purchase: go straight to the page that
   // lists every edition (owner 23/12 - the checkout form used to flash first).
   if (card.dataset.hub) { window.location.assign(card.dataset.hub); return; }
   openPurchaseForm(card.dataset.id);
 });

 // Delegated: buy buttons on product page and other server-rendered pages.
 // Prevents navigation and opens purchase form directly.
 document.addEventListener('click', (e) => {
   const btn = e.target.closest('.buy-btn[data-buy-id]');
   if (!btn) return;
   e.preventDefault();
   openPurchaseForm(btn.dataset.buyId);
 });

// Repaint in place when the language flips so an open modal follows along.
window.addEventListener('i18n:ready', () => { render(); });
window.I18N.onChange(() => {
  const reg = window.__svdChunks && window.__svdChunks.checkout;
  if (reg) reg.onLanguageChange();
  else render();
});
// A connection that comes back should immediately re-check whatever order is
// open, instead of leaving the buyer on a stale screen until the next poll.

loadProducts().then(() => {
  // Canonical buy entry: /?buy=<productId> opens the purchase form directly.
  // Used by store links, the server-rendered product page, and blog/external
  // "Mua hàng" buttons. Do NOT change ?buy to open only the detail modal (see
  // docs/PURCHASE-LINK-RULES.md).
  const query = new URLSearchParams(location.search);
  const wanted = query.get('buy');
  // PayPal sends a buyer who backed out to /?paypal=cancelled. Nothing used to
  // read it, so the one moment a worried buyer needs an answer was the one moment
  // the page said nothing at all. It matters twice: they need to know they have
  // not been charged, and an order left pending expires on its own.
  if (query.get('paypal') === 'cancelled') {
    toastMsg(`${T('paypal.cancelled')}. ${T('paypal.cancelledHint')}`);
  }
  if (wanted) {
    // Opens the purchase form directly (localized, modal visible). Handles id or
    // slug and unknown ids. Do not revert to openProduct/detail-only.
    openPurchaseForm(wanted);
  }
  if (query.get('buy') || query.get('paypal')) history.replaceState(null, '', location.pathname + location.hash);
});
// Render recent blog posts on the homepage to connect visitors with guides
// that are related to the products they are browsing.
const blogCards = document.getElementById('blog-cards');
if (blogCards) {
  // The server already rendered these cards into the page, so refreshing them
  // from the feed does not have to happen during the first paint: doing it as
  // soon as the script loads put a second render task (and its style/layout)
  // inside the load window Lighthouse measures. Wait until the section is
  // about to scroll into view instead. Without IntersectionObserver (older
  // engines, the test DOM) the refresh runs immediately, as before.
  if (typeof IntersectionObserver === 'function') {
    const blogObserver = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        blogObserver.disconnect();
        loadBlogCards();
      }
    }, { rootMargin: '400px' });
    blogObserver.observe(blogCards);
  } else {
    loadBlogCards();
  }
}
