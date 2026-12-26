const title=document.getElementById('order-title'),lead=document.getElementById('order-lead'),body=document.getElementById('order-body');
function trackGa(eventName, params) {
  try {
    if (typeof window.gtag === 'function') window.gtag('event', eventName, params || {});
    else if (Array.isArray(window.dataLayer)) window.dataLayer.push(Object.assign({ event: eventName }, params || {}));
  } catch (e) {}
}
let purchaseTrackedFor = null;
// One dictionary, one set of formatters. This page used to define its own
// escape helper, its own money format and its own status words, all of which
// already existed in i18n.js — and the status words had drifted, so the same
// order read differently here than in the checkout popup.
const T=(key,vars)=>window.I18N.t(key,undefined,vars);
const esc=v=>window.I18N.esc(v);
const money=(v,c)=>window.I18N.money(v,c);
const statusLabel=o=>window.I18N.status(o.status);
// The address is injected into the page from SUPPORT_EMAIL on the server, so
// changing it there changes the email templates, the terms, and these pages at
// once. The dictionary value is the configured default and the last resort: an
// empty mailto on a page a paying customer is reading helps nobody.
const SUPPORT = () => document.body?.dataset?.support || T('brand.supportEmail');
// Review length limits, as the server configured them.
//
// They used to be a literal 1200 on the textarea and no minimum at all, so the
// box accepted a three-word "good" and the buyer only found out from a rejection
// — and the rejection was a Vietnamese sentence inside an English form. The server
// already owns both numbers (src/reviews.js), so it also renders them into the
// page and the client stops carrying its own copy.
//
// Zero means "the server did not say", and the client then does not second-guess
// it: the request still goes out and the answer is still translated.
const LIMITS = () => ({ min: Number(document.body?.dataset?.reviewMin) || 0, max: Number(document.body?.dataset?.reviewMax) || 0 });
// A refusal the server names rather than phrases, so the reader is told in the
// language they are reading. The key arrives whole — src/reviews.js sends
// `review.err.<what>`, not a suffix for this file to assemble — so there is no
// place for the two halves to disagree about what a code is called. Anything
// unnamed falls back to the generic sentence.
const reviewError = (payload) => T(payload && payload.code, T('review.failed'));
const state = window.OrderClient.read();
function missing(){title.textContent=T('order.noSession.title');lead.textContent=T('order.noSession.hint');body.innerHTML='<a class="button button-primary" href="/lookup">'+esc(T('order.noSession.cta'))+' <span>→</span></a>'}
// A dead device leaves no session, so the order id has to be the one thing the
// buyer can still act on. It is a link, not plain text: recovery should be one
// tap away, not something to retype from a screenshot.
function recoveryBar(id){return `<div class="order-recover"><p>${esc(T('order.recover.hint',{id}))}</p><a class="button button-secondary button-wide" href="/lookup?order=${encodeURIComponent(id)}">${esc(T('order.recover.cta'))} <span>→</span></a></div>`}

// The review form, offered only once the file has actually been handed over.
//
// No stars, on purpose. Google has never used a rating as a ranking signal, and
// self-collected AggregateRating markup earns no rich result on a normal site;
// worse, a paid product with public stars makes the refund-then-review route
// obvious to anyone who reads the terms. What an assistant quotes is a sentence
// from someone who had the same problem, so the box asks for a sentence.
//
// The gate is the same one the server enforces: paid and delivered. Anything else
// and the form is not rendered, because the request would be refused anyway and a
// form that always fails is worse than no form.
// The gate mirrors the server: src/reviews.js wasFulfilled + isVouched.
// Checking status === 'paid' alone hid the form after delivery, because
// markOrderDelivered resets status to pending and clears paidAt while keeping
// paidCount/paidAmount.
const hasPayment=(order)=>order.status==='paid'||Boolean(order.paidAt)||Number(order.paidCount||0)>0||Number(order.paidAmount||0)>0;
function reviewForm(order, item){
  const already=(order.reviews||[]).some(r=>r.productId===item.productId);
  if(order.status==='refunded'||!order.deliveredAt||!hasPayment(order))return '';
  if(already)return `<p class="review-done">✓ ${esc(T('review.already'))}</p>`;
  const {min,max}=LIMITS();
  const length=[max?` maxlength="${max}"`:'',min?` minlength="${min}"`:''].join('');
  return `<div class="review-box"><h3>${esc(T('review.heading'))}</h3><p class="review-hint">${esc(T('review.hint'))}</p><textarea id="review-body" rows="3"${length} placeholder="${esc(T('review.placeholder'))}"></textarea><input id="review-name" type="text" maxlength="60" placeholder="${esc(T('review.namePlaceholder'))}"><button class="button button-secondary button-wide" id="review-send">${esc(T('review.send'))}</button><p class="review-status" id="review-status"></p></div>`;
}
function wireReviewForm(order, item){
  const send=document.getElementById('review-send');
  if(!send)return;
  send.onclick=async()=>{
    const status=document.getElementById('review-status');
    const button=send;
    const text=document.getElementById('review-body').value.trim();
    const {min}=LIMITS();
    // Caught here rather than after the round trip so the buyer finds out while
    // still looking at the box they typed into. The server enforces it either way;
    // this is about where the message appears.
    if(min&&text.length<min){status.textContent=T('review.err.tooShort',undefined,{min});return}
    button.disabled=true;
    status.textContent=T('review.sending');
    try{
      const response=await fetch('/api/reviews',{method:'POST',headers:{'content-type':'application/json','x-order-token':state.token},body:JSON.stringify({orderId:order.id,accessToken:state.token,productId:item.productId,body:text,authorName:document.getElementById('review-name').value})});
      const payload=await response.json();
      if(!response.ok){status.textContent=reviewError(payload);button.disabled=false;return}
      status.textContent=T('review.sent');
      // Repaint so the server's copy, not this optimistic guess, is what shows.
      render();
    }catch(error){status.textContent=T('review.failed');button.disabled=false}
  };
}

// The countdown is measured against the server's clock, not this device's, so a
// phone with a wrong time cannot show a buyer more time than they actually have.
// The clock itself lives in i18n.js: the modal used to carry its own copy of the
// same calculation, and two clocks is two chances to disagree with a buyer about
// how long they have to pay.
let deadline=null,clockOffset=0,activeOrder=null,watchTimer=null,countdownTimer=null;
const clock=()=>window.I18N.clock(deadline,deadline?new Date(Date.now()+clockOffset).toISOString():null);
const remaining=()=>clock().remaining;
// An order is closed once its file has been handed over and no payment is
// expected. The storefront used to carry its own copy of this rule, and a pair of
// predicates that have to agree to be worth anything is not one predicate.
const closed=window.OrderClient.isClosed;
function countdownText(){return clock().text()}

function stopTimers(){if(watchTimer)clearTimeout(watchTimer);if(countdownTimer)clearTimeout(countdownTimer);watchTimer=null;countdownTimer=null}
function tickCountdown(){
  const node=document.getElementById('order-countdown');
  if(!node)return void(countdownTimer=null);
  const left=remaining();
  node.textContent=countdownText();
  node.classList.toggle('is-over',left!==null&&left<=0);
  // Running out locally is not proof the server cancelled anything, so ask it.
  if(left!==null&&left<=0){countdownTimer=null;return void render()}
  countdownTimer=setTimeout(tickCountdown,1000);
}
// A bank transfer can sit unpaid for hours and the browser is the only place
// that can notice the moment it clears, so an open order keeps asking. Pausing
// on a hidden tab and on a lost connection keeps that cheap and quiet.
function scheduleWatch(delay=10000){
  if(watchTimer)clearTimeout(watchTimer);
  watchTimer=null;
  if(!activeOrder||!state||activeOrder.status==='paid'||closed(activeOrder))return;
  watchTimer=setTimeout(()=>{
    watchTimer=null;
    if(document.hidden||navigator.onLine===false)return void scheduleWatch(10000);
    render().finally(()=>scheduleWatch(10000));
  },delay);
}
// What the buyer is told depends on *when* things broke, not just on the status.
// The same "pending" state means completely different things depending on
// whether PayPal has seen an approval, and telling a buyer who just watched
// money leave their account that nothing happened is the one answer that turns a
// glitch into a chargeback.
//
// That logic now lives in one place, I18N.orderHint, because the checkout modal
// had its own copy of it. That copy knew five of the ten states below, so a
// refunded order or an unconfirmed PayPal capture read as a bland "đang chờ
// thanh toán" in the modal and as the truth here: the same order, two different
// stories, depending on which screen the buyer happened to be looking at.
//
// The order of the checks is the page's, because it is the complete one: what the
// buyer needs to know is which world they are in, and that is decided by refund
// first, then payment, then delivery, then the clock.
// The skew-corrected server clock, in one place.
//
// Both the countdown and the status sentence have to be measured against the same
// clock. They were not: the countdown passed a corrected serverTime and this
// passed Date.now(), which puts the skew back to zero — so on a device whose clock
// is fast, the countdown said "20:00 left to pay" while the sentence directly
// under it said the window had already closed. Two screens arguing with each other
// about money is the thing this file was refactored to prevent.
const skewOptions = () => (deadline ? { expiresAt: deadline, serverTime: new Date(Date.now() + clockOffset).toISOString() } : { expiresAt: null, serverTime: null });
const hintFor = (o) => window.I18N.orderHint(o, { ...skewOptions(), support: SUPPORT() });
let captureTries=0;
async function resumePayPalCapture(){
  // One attempt per page load. Re-rendering calls back into here, and a server
  // that somehow keeps answering "still pending" would otherwise turn this into
  // a capture request loop.
  if(captureTries>=1)return false;
  captureTries+=1;
  try{
    const response=await fetch('/api/paypal/capture',{method:'POST',headers:{'content-type':'application/json','x-order-token':state.token},body:JSON.stringify({id:state.id})});
    const data=await response.json();
    if(response.ok&&data.order?.status==='paid'){await render();return true}
  }catch(error){
    // Offline: the scheduled poll picks it up once the connection is back.
  }
  return false;
}
async function render(){
  if(!state||!state.token) return missing();
  stopTimers();
  let response;
  try{
    response=await fetch('/api/orders/'+encodeURIComponent(state.id),{headers:{'x-order-token':state.token}});
  }catch(error){
    // Offline. The order is still on the server, so keep the last known state
    // and say plainly that the page is waiting for the connection to return.
    body.insertAdjacentHTML('afterbegin','<p class="order-offline">'+esc(T('order.errOffline'))+'</p>');
    return scheduleWatch(5000);
  }
  if(!response.ok&&!response.status) return scheduleWatch(5000);
  const data=await response.json();
  if(!response.ok){
    window.OrderClient.clear();
    return missing();
  }
  if(data.serverTime) clockOffset=new Date(data.serverTime).getTime()-Date.now();
  const order=data.order,item=order.items?.[0]||{};
  activeOrder=order;
  deadline=(data.expiresAt||order.expiresAt)&&order.status!=='paid'&&!closed(order)?(data.expiresAt||order.expiresAt):null;
  // A phone that dies after approving but before the capture finishes leaves the
  // money taken and the order unpaid. capture is safe to re-ask for: it only
  // succeeds if PayPal already has an approval, and an already-captured order is
  // reconciled rather than charged twice. A successful capture re-renders, so the
  // caller must stop here or this stale pending view would repaint over it.
  if(order.paymentProvider==='paypal'&&order.status!=='paid'&&order.status!=='refunded'&&!closed(order)&&order.providerOrderId&&await resumePayPalCapture()) return;
  title.textContent=T('order.title',{id:order.id});
  const paid=order.status==='paid',done=closed(order);
  if (paid && order.id && purchaseTrackedFor !== order.id) {
    purchaseTrackedFor = order.id;
    trackGa('purchase', {
      transaction_id: String(order.id),
      currency: String(order.currency || 'VND'),
      value: Number(order.amount) || 0,
      items: item && (item.productId || item.name) ? [{ item_id: String(item.productId || item.id || ''), item_name: String(item.name || ''), price: Number(item.price || order.amount) || 0, quantity: 1 }] : []
    });
  }
  lead.textContent=done?T('order.completed'):statusLabel(order);
  const channel=(c)=>{const label=esc(c.label),qr=c.qrUrl||c.qrImage,alt=esc(T('order.channel.qr',{label:c.label}));return `<div class="order-channel"><b>${label}</b><span>${esc(T('order.channel.account'))}: <b>${esc(c.account)}</b></span><span>${esc(T('order.channel.amount'))}: <b>${money(c.amount,c.currency)}</b></span><span class="order-note">${esc(T('order.channel.note'))}: <code>${esc(c.transferNote)}</code></span>${qr?`<img class="order-qr" src="${esc(qr)}" alt="${alt}" width="220" height="220" referrerpolicy="no-referrer">`:''}</div>`};
  const channels=(data.payment?.channels||[]).map(channel).join('');
  const left=remaining();
  body.innerHTML=`
<div class="order-card">
<div class="order-row"><span>${esc(T('order.row.product'))}</span><b>${esc(item.name||'')} v${esc(item.version||'')}</b></div>
<div class="order-row"><span>${esc(T('order.row.amount'))}</span><b>${money(order.amount,order.currency)}</b></div>
<div class="order-row"><span>${esc(T('order.row.status'))}</span><b class="status-pill status-${esc(order.status)}">${esc(statusLabel(order))}</b></div>
<div class="order-row"><span>${esc(T('order.row.created'))}</span><b>${esc(window.I18N.date(order.createdAt||order.created_at))}</b></div>
</div>
${paid?`<p class="order-hint">${esc(hintFor(order))}</p><button class="button button-primary button-wide" id="order-download">${esc(T('order.download'))} <span>↓</span></button>`:`
<p class="order-hint">${esc(hintFor(order))}</p>
${deadline?`<p class="order-deadline${left!==null&&left<=0?' is-over':''}" id="order-countdown">${esc(countdownText())}</p>`:''}
${order.status==='cancelled'?'':`${channels}`}
<button class="button button-primary button-wide" id="order-download" disabled>${esc(T('order.unlock'))} <span>↓</span></button>
<button class="button button-secondary button-wide" id="order-refresh">${esc(T('order.refresh'))} <span>↻</span></button>`}
<p class="order-help">${esc(T('order.help.need'))} <a href="mailto:${esc(SUPPORT())}">${esc(SUPPORT())}</a> ${esc(T('order.help.or'))} <a href="/refund">${esc(T('order.help.refundPolicy'))}</a>.</p>
${reviewForm(order, item)}
${recoveryBar(order.id)}`;
  document.getElementById('order-download')?.addEventListener('click',async()=>{
    const button=document.getElementById('order-download');
    if(button.disabled)return;
    button.disabled=true;
    // Ask for a fresh URL, follow it, and tell the server the file was handed
    // over. Shared with the storefront and the PayPal return — the reset is what
    // makes a second download possible, and doing it on one page and not another
    // means one order that can be downloaded forever beside one that cannot.
    const result=await window.OrderClient.download(order.id,state.token);
    if(result.ok){render();return}
    lead.textContent=result.offline?T('order.errDownloadOffline'):I18N.apiError(result,'order.errDownload');
    button.disabled=false;
  });
  document.getElementById('order-refresh')?.addEventListener('click',()=>render());
  wireReviewForm(order, item);
  if(deadline) countdownTimer=setTimeout(tickCountdown,1000);
  scheduleWatch();
}
// The buyer can switch language on this page, and the order is repainted from
  // the dictionary rather than translated in place, so nothing is left behind
  // half in one language.
window.I18N.onChange(()=>render());
window.addEventListener('online',()=>{if(state)render()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state)render()});
render();
