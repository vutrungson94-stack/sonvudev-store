const state = window.OrderClient.read();
const title = document.getElementById('title'), message = document.getElementById('message'), actions = document.getElementById('actions'), loader = document.getElementById('loader'), eyebrow = document.getElementById('eyebrow');
function trackGa(eventName, params) {
  try {
    if (typeof window.gtag === 'function') window.gtag('event', eventName, params || {});
    else if (Array.isArray(window.dataLayer)) window.dataLayer.push(Object.assign({ event: eventName }, params || {}));
  } catch (e) {}
}
let purchaseTracked = false;
function trackPurchase(order) {
  if (purchaseTracked || !order || order.status !== 'paid') return;
  purchaseTracked = true;
  const item = order.items?.[0] || {};
  trackGa('purchase', {
    transaction_id: String(order.id || ''),
    currency: String(order.currency || 'VND'),
    value: Number(order.amount) || 0,
    items: (item.productId || item.name) ? [{ item_id: String(item.productId || item.id || ''), item_name: String(item.name || ''), price: Number(item.price || order.amount) || 0, quantity: 1 }] : []
  });
}
const T = (key, fallback, vars) => window.I18N.t(key, fallback, vars);
const SUPPORT = () => document.body?.dataset?.support || window.I18N.t('brand.supportEmail');
function showMissing() { eyebrow.textContent = 'Stripe'; title.textContent = T('order.notFound'); message.textContent = T('paypal.noSession'); loader.hidden = true; actions.innerHTML = `<a class="button button-primary" href="/lookup">${T('nav.lookup')}</a>`; }
function link(token) { const dl = document.createElement('button'); dl.className = 'button button-primary'; dl.id = 'download'; dl.textContent = T('order.download') + ' ↓'; dl.onclick = async () => { const result = await window.OrderClient.download(state.id, token); if (!result.ok) message.textContent = result.offline ? T('order.errOffline') : T('order.errDownload'); }; return dl; }
function showPaid() { eyebrow.textContent = 'Stripe'; title.textContent = T('paypal.success'); message.textContent = T('paypal.successHint'); actions.innerHTML = ''; actions.appendChild(link(state.token)); const back = document.createElement('a'); back.className = 'button button-secondary'; back.href = '/'; back.textContent = T('paypal.back'); actions.appendChild(back); loader.hidden = true; }
function showRetry() {
  eyebrow.textContent = 'Stripe'; title.textContent = T('paypal.pending'); message.textContent = T('paypal.wait'); actions.innerHTML = '';
  const retry = document.createElement('button'); retry.className = 'button button-primary'; retry.textContent = T('order.check') + ' ↻'; retry.onclick = () => { retry.disabled = true; start(); };
  const order = document.createElement('a'); order.className = 'button button-secondary'; order.href = '/order/' + encodeURIComponent(state.id); order.textContent = T('paypal.myOrders');
  actions.appendChild(retry); actions.appendChild(order); loader.hidden = true;
}
const wait = (ms) => new Promise(r => setTimeout(r, ms));
// Stripe has no capture call for the browser to make: the signed webhook is
// the receipt. This page only polls our own order until the webhook lands,
// then offers the download — the same posture as PayPal's alreadyPaid path.
async function pollOnce() {
  try {
    const response = await fetch('/api/orders/' + encodeURIComponent(state.id), { headers: { 'x-order-token': state.token } });
    if (!response.ok) return null;
    const data = await response.json();
    return data.order?.status === 'paid' ? data.order : null;
  } catch (error) { return null; }
}
async function start() {
  if (!state) return showMissing();
  showRetry();
  for (let attempt = 0; attempt < 12; attempt++) {
    const paidOrder = await pollOnce();
    if (paidOrder) { trackPurchase(paidOrder); return showPaid(); }
    if (attempt < 11) await wait(4000);
  }
  eyebrow.textContent = 'Stripe'; title.textContent = T('paypal.err');
  message.textContent = T('paypal.errHint', undefined, { id: state.id, support: SUPPORT() });
  actions.innerHTML = '';
  const retry = document.createElement('button'); retry.className = 'button button-primary'; retry.textContent = T('order.check') + ' ↻'; retry.onclick = () => { retry.disabled = true; start(); };
  const order = document.createElement('a'); order.className = 'button button-secondary'; order.href = '/order/' + encodeURIComponent(state.id); order.textContent = T('paypal.myOrders');
  const home = document.createElement('a'); home.className = 'button button-secondary'; home.href = '/'; home.textContent = T('paypal.back');
  actions.appendChild(retry); actions.appendChild(order); actions.appendChild(home);
  loader.hidden = true;
}
start();
