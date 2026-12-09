// Google Customer Reviews opt-in (owner decision 2026-12-09).
//
// Loaded only on the PayPal confirmation page and only when
// GOOGLE_REVIEWS_MERCHANT_ID is configured (the server emits this tag with
// the merchant id in data-gcr-merchant-id; see gcrOptInScript() in
// src/pages.js). Nothing Google is fetched until a PAID order confirms:
// renderGcrSurvey() is called once from paypal-return.js's purchase tracker
// (its purchaseTracked guard is the once-only latch) and only then loads
// platform.js and renders the survey module with the order's id, buyer
// email, delivery country and estimated delivery date (the paid date — a
// download is delivered the moment payment clears, so that IS the delivery
// date). Invalid or incomplete data renders nothing and fetches nothing:
// a survey with a guessed country is worse than no survey.
(function () {
  var queued = null;
  var loading = false;

  function merchantId() {
    var tag = document.querySelector('script[data-gcr-merchant-id]');
    return tag ? String(tag.dataset.gcrMerchantId || '').trim() : '';
  }

  function renderNow(data) {
    if (!window.gapi || !window.gapi.surveyoptin) return;
    var payload = {
      merchant_id: merchantId(),
      order_id: String(data.order_id || ''),
      email: String(data.email || ''),
      delivery_country: String(data.delivery_country || '').toUpperCase(),
      estimated_delivery_date: String(data.estimated_delivery_date || '')
    };
    try {
      if (typeof window.gapi.load === 'function') {
        window.gapi.load('surveyoptin', function () { window.gapi.surveyoptin.render(payload); });
      } else {
        window.gapi.surveyoptin.render(payload);
      }
    } catch (_) { /* a failed survey never blocks the download */ }
  }

  // Entry point platform.js calls via ?onload=renderOptIn (Google's snippet
  // shape, kept so the integration matches the dashboard's checklist).
  window.renderOptIn = function () {
    if (queued) renderNow(queued);
  };

  window.renderGcrSurvey = function (data) {
    if (!/^\d+$/.test(merchantId())) return;
    if (!data || !data.order_id || !data.email) return;
    if (!/^[A-Z]{2}$/.test(String(data.delivery_country || '').toUpperCase())) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data.estimated_delivery_date || ''))) return;
    queued = data;
    if (loading) return;
    loading = true;
    var script = document.createElement('script');
    script.src = 'https://apis.google.com/js/platform.js?onload=renderOptIn';
    script.async = true;
    document.head.appendChild(script);
  };
})();
