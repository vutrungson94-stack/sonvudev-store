// Checkout chunk: purchase form, order tracking and payment options.
// Loaded lazily by app.js on first buy intent (or immediately for a ?buy=
// deep link). Shares the storefront global scope with app.js: state declared
// there (products, payOptions, modal elements, T/esc/money, toastMsg) is
// read and written here directly. Registers itself for the core stubs.

// Rendered from GET /api/checkout/options, which orders the rails for the
// visitor's country. Nothing is filtered out client side: if the request fails
// the fallback below lists every configured method in domestic-first order, so
// a blocked or slow lookup can never remove a way to pay.
//
// The server sends keys, not sentences — labelKey and hintKey. It used to send
// Vietnamese text and this page printed it as-is, so a buyer who had switched the
// site to English chose a payment method labelled in a language they had chosen
// not to read, on the one screen where the money is. The key is resolved here,
// against the dictionary the rest of the page already uses.
function paymentList() {
  return payOptions && payOptions.length ? payOptions : [
    { id: 'bank_transfer', labelKey: 'pay.option.bank', hintKey: 'pay.option.bank.vi' },
    { id: 'paypal', labelKey: 'pay.option.paypal', hintKey: 'pay.option.paypal.vi' },
  ];
}

function renderPaymentOptions() {
  return paymentList().map((o, i) => `<label class="payment-option">
    <input type="radio" name="paymentMethod" value="${esc(o.id)}"${i === 0 ? ' checked' : ''}>
    <span><b>${esc(T(o.labelKey))}</b><small>${esc(o.hintKey ? T(o.hintKey) : '')}</small></span>
    <em>${o.id === 'paypal' ? '◉' : '◎'}</em>
  </label>`).join('');
}

function geoNote() {
  const d = payOptions;
  if (!d || !d.country) return '';
  const outside = d.country !== 'VN';
  // Filled through vars rather than by hand. The dictionary's own substitution
  // pass is the only place placeholders are resolved, so a string that gains a
  // second {token} later works here without anyone remembering this line.
  const text = outside
    ? T('geo.outside', undefined, { country: d.country })
    : T('geo.domestic');
  return `<p class="geo-note">${esc(text)}</p>`;
}

// The form has to state the deadline before the buyer commits, not after: the
// whole point of cancelling a stale order is that the buyer was told it would
// happen. The number comes from the same env var the sweep enforces, read off
// /api/checkout/options.
//
// When that call has not answered, the note is omitted rather than filled with a
// guess. A hardcoded "24 hours" here was a fourth copy of a number the server
// owns: it would have kept promising the old window on exactly the screen where
// the request failed, to a buyer who could not reach us to ask.
function expiryNote() {
  const hours = Number(payOptions && payOptions.paymentWindowHours);
  if (!Number.isFinite(hours) || hours <= 0) return '';
  return `<p class="expiry-note">${esc(T('cart.expiry', undefined, { hours: String(hours) }))}</p>`;
}

// Purchase entrypoint used by store clicks and /?buy=<id|slug> (including blog/
// external buy buttons). Opens the checkout/purchase form directly so the flow
// never relies on navigating to a fragile product-page link. SINGLE buy action
// (docs/PURCHASE-LINK-RULES.md). Accepts product id or slug.
function openPurchaseForm(idOrSlug, platform) {
  if (!idOrSlug) return;
  // Catalog may still be loading (server-rendered cards are clickable before
  // hydration). Queue the intent instead of failing or navigating away.
  if (!products || !products.length) {
    pendingBuyId = idOrSlug;
    // i18n key may be absent in older bundles; fall back to a clear message.
    const loadingMsg = (window.I18N && window.I18N.t) ? window.I18N.t('products.loading', currentLang() === 'vi' ? 'Đang tải sản phẩm...' : 'Loading products...') : 'Loading products...';
    if (grid) toastMsg(loadingMsg);
    return;
  }
  const raw = products.find((x) => x.id === idOrSlug || x.slug === idOrSlug);
  if (!raw) {
    toastMsg(T('products.loadError'), true);
    return;
  }
  // A free/0đ product is a lead magnet, not a payment. Sending a `?buy=` deep
  // link (or a stale cached buy button) here must land on the free download
  // page instead of opening a PayPal/MoMo form for a zero-dong order.
  if (isFreeProduct(raw)) {
    pendingBuyId = null;
    // Carry the product: plain /free defaults to the Spark magnet (hero and
    // download), which is the wrong tool for a MouseWheel click.
    const freePrefix = currentLang() === 'vi' ? '' : '/' + currentLang();
    window.location.assign(freePrefix + '/free?product=' + encodeURIComponent(raw.slug));
    return;
  }
  pendingBuyId = null;
  currentOpenProduct = raw.id;
  stopWatch();
  stopCountdown();
  if (!modal || !modalContent) return;
  const p = localized(raw, platform);
  if (platform) p.selectedPlatform = platform;
  openCheckout(p);
  modal.hidden = false;
  document.body.classList.add('modal-open');
}

function openProduct(id) {
  currentOpenProduct = id;
  const raw = products.find((x) => x.id === id);
  if (!raw) return;
  // Leaving the order view behind, so its background polling cannot repaint the
  // modal with an order nobody is looking at any more.
  stopWatch();
  stopCountdown();
  const p = localized(raw);
  trackGaItem('view_item', raw);
  modalContent.innerHTML = `      <div class="detail-art">
      <div class="product-logo large">${initials(p.name)}</div>
      <span>${esc(p.badge || T('products.new'))}</span>
    </div>
    <div class="detail-copy">
      <p class="eyebrow">${esc(p.platform)} · ${esc(T('product.version'))} ${esc(p.version)}</p>
      <h2 id="modal-title">${esc(p.name)}</h2>
    </div>
    <div class="detail-body">
      <div class="detail-description">${paragraphs(p.description || p.shortDescription)}</div>
      <ul class="feature-list">${(p.features || []).map((f) => `<li><span>✓</span>${esc(f)}</li>`).join('')}</ul>
      <div class="detail-requirements">
        <b>${esc(T('product.requirements'))}</b>
        <span>${esc(p.requirements || T('product.seeGuide'))}</span>
      </div>
    </div>
    <div class="detail-footer">
      <div><small>${esc(T('product.priceOnce'))}</small><strong>${priceFor(p)}</strong></div>
      <button class="button button-primary" id="buy-product">${esc(T('product.buyNow'))} <span>→</span></button>
    </div>
    <div id="related-articles"></div>`;
  modal.hidden = false;
  document.body.classList.add('modal-open');
  document.getElementById('buy-product').onclick = () => openCheckout(p);
  // Load related blog posts to connect the product with guides that help
  // customers understand the problem this tool solves.
  fetch('/blog.json').then(r => r.ok ? r.json() : []).then(posts => {
    const related = posts.filter(post => post.relatedProductSlug === p.slug).slice(0, 2);
    const container = document.getElementById('related-articles');
    if (!related.length) { container.remove(); return; }
    container.className = 'related-articles';
    const lang = currentLang();
    container.innerHTML = `<div class="detail-requirements" style="border-top:1px solid var(--line);margin-top:18px;padding-top:15px"><b>${esc(T('product.relatedArticles'))}</b>${related.map(post => {
      const title = lang !== 'vi' ? (post.titleEn || post.titleVi || post.title || '') : (post.titleVi || post.title || post.titleEn || '');
      const href = lang !== 'vi' && post.slug ? `/en/blog/${post.slug}` : post.slug ? `/blog/${post.slug}` : '#';
      return `<span><a class="text-link" href="${esc(href)}">${esc(title)} →</a></span>`;
    }).join('')}</div>`;
  }).catch(() => {
    const container = document.getElementById('related-articles');
    if (container) container.remove();
  });
}

function closeModal() {
  currentOpenProduct = null;
  modal.hidden = true;
  document.body.classList.remove('modal-open');
  stopWatch();
  stopCountdown();
}

function openCheckout(p) {
  stopWatch();
  stopCountdown();
  trackGaItem('begin_checkout', p);
  modalContent.innerHTML = `<div class="checkout-head">
      <button class="back-button" id="back-product">← ${esc(T('cart.back'))}</button>
      <p class="eyebrow">${esc(T('cart.secureTitle'))}</p>
      <h2 id="modal-title">${esc(T('cart.buyTitle'))} ${esc(p.name)}</h2>
      ${p.selectedPlatform ? `<p class="checkout-platform">${esc(T('cart.platform'))} ${esc(p.selectedPlatform)}</p>` : ''}
      <p class="checkout-note">${esc(T('cart.note'))}</p>
      <div class="checkout-price">
        <small>${esc(T('product.priceOnce'))}</small>
        <strong>${priceFor(p)}</strong>
      </div>
      <ul class="checkout-facts">
        <li>${esc(T('cart.conversion'))}</li>
        <li>${esc(T('cart.deliveryDigital'))}</li>
        <li>${esc(T('cart.refundWindow'))}</li>
      </ul>
    </div>
    <form id="checkout-form" class="checkout-form">
      <div class="checkout-contact">
        <label>${esc(T('cart.name'))}<input name="customerName" required maxlength="100" placeholder="${esc(T('cart.namePlaceholder'))}" autocomplete="name"></label>
        <label>${esc(T('cart.email'))}<input name="email" type="email" required placeholder="${esc(T('cart.emailPlaceholder'))}" autocomplete="email"></label>
      </div>
      ${geoNote()}
      <fieldset><legend>${esc(T('cart.methodLabel'))}</legend>${renderPaymentOptions()}</fieldset>
      ${expiryNote()}
      <p class="safety-note">${esc(T('cart.safety'))}</p>
      <button class="button button-primary button-wide" type="submit">${esc(T('cart.continue'))} <span>→</span></button>
      <label class="policy-check"><input type="checkbox" name="acceptPolicy" required><span>${esc(T('cart.agree'))} <a href="/terms" target="_blank" rel="noopener">${esc(T('nav.terms'))}</a> · <a href="/privacy" target="_blank" rel="noopener">${esc(T('nav.privacy'))}</a> · <a href="/refund" target="_blank" rel="noopener">${esc(T('nav.refund'))}</a>.</span></label>
      <p class="legal-copy">${esc(T('cart.lostCode'))} <a href="/lookup">${esc(T('nav.lookup'))}</a></p>
    </form>`;
  document.getElementById('back-product').onclick = () => openProduct(p.id);
  document.getElementById('checkout-form').onsubmit = (e) => submitCheckout(e, p);
}

async function submitCheckout(event, p) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type=submit]');
  const data = Object.fromEntries(new FormData(form));
  trackGa('add_payment_info', { currency: 'VND', value: Number(p.price) || 0, payment_type: String(data.paymentMethod || ''), items: [gaItem(p)].filter(Boolean) });
  checkoutKey = checkoutKey || window.crypto?.randomUUID?.() || `k-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  button.disabled = true;
  button.textContent = T('cart.paying');
  try {
    const res = await fetch('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, productId: p.id, platform: p.selectedPlatform || '', idempotencyKey: checkoutKey, lang: window.I18N.lang }),
    });
    // A network drop after the server already created the order leaves the
    // buyer with an error and an order they have never been told about. The
    // order mail carries both the id and the deadline, so say where to look.
    if (!res.ok && !res.status) throw Error(T('cart.errNetwork'));
    // A non-JSON body here is never the shop's answer: it is the edge's HTML
    // error/maintenance page while an origin is down or deploying. Parsing it
    // as JSON threw the raw SyntaxError ("Unexpected token '<'…") at the
    // buyer (owner report 2026-12-09). Treat it as the network drop it is.
    const json = await res.json().catch(() => null);
    if (!json) throw Error(T('cart.errNetwork'));
    if (!res.ok) throw Error(I18N.apiError(json, 'cart.errCreate'));
    sessionStorage.setItem(window.OrderClient.storageKey, JSON.stringify({ id: json.order.id, token: json.accessToken }));
    checkoutKey = null;
    if (json.approvalUrl) {
      location.href = json.approvalUrl;
      return;
    }
    if (json.checkoutUrl) {
      location.href = json.checkoutUrl;
      return;
    }
    showOrder(json.order, json.accessToken, json.payment, json);
  } catch (error) {
    toastMsg(error.message, true);
    button.disabled = false;
    button.innerHTML = `${esc(T('cart.continue'))} <span>→</span>`;
  }
}

const channelCard = (c, first) => `<section class="pay-channel${first ? ' is-active' : ''}" data-channel="${esc(c.id)}">
  <header class="pay-channel-head"><b>${esc(c.label)}</b><span>${esc(c.hintKey ? T(c.hintKey) : '')}</span></header>
  ${c.qrUrl ? `<img class="payment-qr" src="${esc(c.qrUrl)}" alt="${esc(c.label)}" width="240" height="240" loading="lazy" referrerpolicy="no-referrer">` : ''}
  ${c.qrImage ? `<img class="payment-qr" src="${esc(c.qrImage)}" alt="${esc(c.label)}" loading="lazy" referrerpolicy="no-referrer">` : ''}
  ${c.qrHintKey ? `<small class="pay-warn">${esc(T(c.qrHintKey))}</small>` : ''}
  <span class="pay-account">${esc(T('pay.accountLabel'))}: <b>${esc(c.account)}</b></span>
  <span class="payment-amount">${esc(T('pay.amountLabel'))}: <b>${money(c.amount, c.currency)}</b></span>
  <div class="payment-note"><small>${esc(T('pay.transferNote'))}</small><code>${esc(c.transferNote)}</code></div>
</section>`;

// One countdown implementation, in i18n.js. The formatting, the zero padding and
// the clock-skew correction were each written out twice — once here and once in
// order.js — and two copies of a clock is two chances to tell a buyer two
// different amounts of time to pay on two screens.
const clock = () => window.I18N.clock(deadlineState.expiresAt, deadlineState.serverTime);
const remainingMs = () => clock().remaining;
// The deadline and the server's own clock, in the shape the shared orderHint
// expects. One object rather than three loose arguments, because the hint is
// asked for it as one thing.
const deadlineOptions = () => ({ expiresAt: deadlineState.expiresAt, serverTime: deadlineState.serverTime, support: window.I18N.t('brand.supportEmail') });
// An order is closed once its file has been handed over and no payment is
// expected. Delivering deliberately resets the status to pending so a second
// download is possible, so this cannot be read off `status` alone — the order page
// used to carry its own copy of this and the two were free to drift.
const closedOrder = (order) => window.OrderClient.isClosed(order);

function countdownText() {
  return clock().text();
}

function tickCountdown() {
  const node = document.getElementById('order-countdown');
  if (!node) return stopCountdown();
  const left = remainingMs();
  node.textContent = countdownText();
  node.classList.toggle('is-over', left !== null && left <= 0);
  if (left !== null && left <= 0) {
    // The countdown reaching zero locally is not proof the server cancelled
    // anything, so ask before the buyer is told it did.
    stopCountdown();
    if (lastOrder && lastToken && !closedOrder(lastOrder)) checkOrder(lastOrder.id, lastToken, true);
  }
}

function startCountdown() {
  stopCountdown();
  if (!deadlineState.expiresAt) return;
  countdownTimer = setTimeout(function step() {
    if (document.hidden) return void (countdownTimer = setTimeout(step, 1000));
    tickCountdown();
    if (countdownTimer) countdownTimer = setTimeout(step, 1000);
  }, 1000);
}

const stopCountdown = () => { if (countdownTimer) clearTimeout(countdownTimer); countdownTimer = null; };

// Nothing on this site can push a status change into an open tab, so an unpaid
// order watches itself. A ten second cadence is fine for a bank transfer and
// cheap enough to survive; every network change triggers an immediate recheck
// so a dropped connection costs the buyer a second rather than a support ticket.
function scheduleWatch(delay = 10000) {
  if (watchTimer) clearTimeout(watchTimer);
  watchTimer = null;
  if (!lastOrder || !lastToken || lastOrder.status === 'paid' || closedOrder(lastOrder)) return;
  watchTimer = setTimeout(() => {
    watchTimer = null;
    if (document.hidden || navigator.onLine === false) return void scheduleWatch(10000);
    checkOrder(lastOrder.id, lastToken, true).finally(() => scheduleWatch(10000));
  }, delay);
}

const stopWatch = () => { if (watchTimer) clearTimeout(watchTimer); watchTimer = null; };

function showOrder(order, token, payment, meta) {
  lastOrder = order;
  lastToken = token;
  if (meta && meta.serverTime) deadlineState.offset = new Date(meta.serverTime).getTime() - Date.now();
  deadlineState.serverTime = (meta && meta.serverTime) || null;
  const expiresAt = (meta && meta.expiresAt) || order.expiresAt || null;
  deadlineState.expiresAt = expiresAt && order.status !== 'paid' && !closedOrder(order) ? expiresAt : null;
  const channels = (payment && payment.channels) || [];
  const tabs = channels.length > 1
    ? `<div class="pay-tabs">${channels.map((c, i) => `<button class="pay-tab${i === 0 ? ' is-active' : ''}" data-tab="${esc(c.id)}">${esc(c.label)}</button>`).join('')}</div>`
    : '';
  const box = payment
    ? `<div class="bank-box payment-box">${channels.map((c, i) => channelCard(c, i === 0)).join('')}${payment.paypalEmail ? `<div class="payment-alt"><span>PayPal: <b>${esc(payment.paypalEmail)}</b></span></div>` : ''}</div>`
    : '';
  const paid = order.status === 'paid';
  const closed = closedOrder(order);
  const countdown = deadlineState.expiresAt ? `<p class="order-deadline" id="order-countdown">${esc(countdownText())}</p>` : '';

  modalContent.innerHTML = `<div class="success-state">
    <div class="success-mark">${paid || closed ? '✓' : '⏳'}</div>
    <p class="eyebrow">${esc(T('order.created'))}</p>
    <h2 id="modal-title">${esc(paid ? T('order.paid') : closed ? T('order.completed') : T('order.thanksShort'))}</h2>
    <p>${esc(T('order.recorded'))} <b>${esc(order.id)}</b></p>
    ${order.items && order.items.length > 0 && order.items[0].platform ? `<p class="order-platform">${esc(T('cart.platform'))} ${esc(order.items[0].platform)}</p>` : ''}
    <div class="token-box">
      <small>${esc(T('order.code'))}</small>
      <code>${esc(token)}</code>
      <button id="copy-token" class="text-link">${esc(T('order.copy'))} ↗</button>
      <p class="token-note">${esc(T('order.keepCode'))}</p>
      <a class="token-link" href="/lookup?order=${encodeURIComponent(order.id)}">${esc(T('order.openLookup'))} ↗</a>
    </div>
    ${tabs}${box}
    ${countdown}
    <p class="order-hint">${esc(window.I18N.orderHint(order, deadlineOptions()))}</p>
    <button id="download-order" class="button button-primary button-wide"${paid ? '' : ' disabled'}>${esc(T('order.download'))} <span>↓</span></button>
    <button id="check-order" class="button button-secondary button-wide">${esc(T('order.check'))} <span>↻</span></button>
  </div>`;

  document.querySelectorAll('.pay-tab').forEach((tab) => {
    tab.onclick = () => {
      document.querySelectorAll('.pay-tab').forEach((t) => t.classList.remove('is-active'));
      tab.classList.add('is-active');
      document.querySelectorAll('.pay-channel').forEach((s) => s.classList.toggle('is-active', s.dataset.channel === tab.dataset.tab));
    };
  });
  // navigator.clipboard does not exist outside a secure context, and the optional
  // chain turned that into a silent no-op: the await resolved, the toast said
  // "copied", and nothing had been copied. A buyer who then read the code back
  // from somewhere else, typed it wrong and could not recover their download,
  // would have no way to know the button lied. So the success is only reported when
  // something was actually written, and the failure points at the code itself —
  // which is on screen, in a <code> element, precisely so it can be read by hand.
  document.getElementById('copy-token').onclick = async () => {
    try {
      if (!navigator.clipboard) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(token);
      toastMsg(T('order.copied'));
    } catch {
      toastMsg(T('order.copyFailed'), true);
    }
  };
  document.getElementById('check-order').onclick = () => checkOrder(order.id, token);
  // Always rendered and only ever disabled, so the buyer can see exactly what
  // unlocks the moment the payment lands. The server refuses a download either
  // way; this is the honest part of the interface.
  const dl = document.getElementById('download-order');
  dl.disabled = !paid;
  dl.onclick = () => { if (!dl.disabled) downloadOrder(order.id, token); };
  startCountdown();
  scheduleWatch();
}

// Silent when the caller is the background watcher: a failed poll on a phone in
// a lift must not turn into a stack of toasts, but a person who pressed the
// button deserves to know why nothing happened.
async function checkOrder(id, token, quiet = false) {
  const button = document.getElementById('check-order');
  if (button) button.disabled = true;
  try {
    const res = await fetch(`/api/orders/${encodeURIComponent(id)}`, { headers: { 'x-order-token': token } });
    if (!res.ok && !res.status) throw Error(T('order.errOffline'));
    const data = await res.json().catch(() => null);
    if (!data) throw Error(T('order.errOffline'));
    if (!res.ok) throw Error(I18N.apiError(data, 'order.errStatus'));
    const wasPaid = lastOrder && lastOrder.status === 'paid';
    lastOrder = data.order;
    // Tell the buyer the moment the button unlocks, rather than making them
    // wonder whether the payment went through.
    if (!wasPaid && data.order.status === 'paid' && !quiet) toastMsg(T('order.justPaid'));
    showOrder(data.order, token, null, data);
  } catch (error) {
    if (!quiet) toastMsg(error.message, true);
  } finally {
    const b = document.getElementById('check-order');
    if (b) b.disabled = false;
  }
}

async function downloadOrder(id, token) {
  const button = document.getElementById('download-order');
  if (button) button.disabled = true;
  // The two steps — send the browser to the file, then tell the server the file
  // was handed over — are shared with the order page and the PayPal return, in
  // order-client.js. They are not separable: doing only the first leaves an order
  // that can never be downloaded again, and doing only the second hands nothing
  // over.
  const result = await window.OrderClient.download(id, token);
  if (!result.ok) toastMsg(result.offline ? T('order.errOffline') : I18N.apiError(result, 'order.errDownload'), true);
  const b = document.getElementById('download-order');
  if (b) b.disabled = lastOrder ? lastOrder.status !== 'paid' : false;
}

async function loadPayOptions() {
  try {
    const res = await fetch('/api/checkout/options');
    payOptions = (await res.json()).options || null;
  } catch (_) {
    payOptions = null;
  }
}

// Language flip while an order/modal is open. Registered here, not in
// app.js: this state can only exist after this chunk has loaded.
function onLanguageChange() {
  if (lastOrder && lastToken) showOrder(lastOrder, lastToken, null, { serverTime: new Date(Date.now() + deadlineState.offset).toISOString(), expiresAt: deadlineState.expiresAt });
  else if (!modal.hidden && lastOrder) showOrder(lastOrder, lastToken, null);
  else if (!modal.hidden && currentOpenProduct) {
    // Preserve the purchase-form flow (opened by click/?buy); only reopen detail when not in checkout.
    if (document.getElementById('checkout-form')) openPurchaseForm(currentOpenProduct);
    else openProduct(currentOpenProduct);
  }
  else render();
}

const __payOptionsReady = loadPayOptions();

window.__svdChunks = window.__svdChunks || {};
window.__svdChunks.checkout = { openPurchaseForm, openProduct, closeModal, openCheckout, loadPayOptions: () => __payOptionsReady, ready: () => __payOptionsReady, onLanguageChange };
window.addEventListener('online', () => { if (lastOrder && lastToken) checkOrder(lastOrder.id, lastToken, true); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && lastOrder && lastToken) checkOrder(lastOrder.id, lastToken, true); });
