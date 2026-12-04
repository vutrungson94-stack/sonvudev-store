// GA4 conversion events. Loaded ONLY when GA4_MEASUREMENT_ID is set and gtag
// is ready (analyticsMeta injects gtag first). No-op otherwise. No PII: ids,
// URLs and trimmed labels only. External file keeps CSP strict (no inline).
(function () {
  "use strict";
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;

  function emit(name, params) {
    try { window.gtag("event", name, params || {}); } catch (e) { /* never break UX */ }
  }
  function idOf(el) { return (el && (el.getAttribute("data-buy-id") || "").trim()) || ""; }

  // view_item on a product page.
  try {
    var body = document.body;
    var buy = document.querySelector("[data-buy-id].buy-btn") || document.querySelector("[data-buy-id]");
    if (body && body.classList && body.classList.contains("product-page") && buy) {
      emit("view_item", { item_id: idOf(buy), item_name: (document.title || "").slice(0, 100) });
    }
  } catch (e) { /* ignore */ }

  // Conversions on click: buy, affiliate, free download.
  document.addEventListener("click", function (ev) {
    try {
      var target = ev.target;
      if (!target || !target.closest) return;
      var el = target.closest("a,button");
      if (!el) return;

      // Sponsored/affiliate outbound link.
      var sponsored = target.closest(".sponsor-ad");
      if (sponsored) {
        var a = target.closest("a");
        emit("affiliate_click", { link_url: a ? a.href : "", link_text: a ? (a.textContent || "").trim().slice(0, 100) : "" });
        return;
      }

      var id = idOf(el);
      // Buy button (free or paid).
      if (el.matches(".buy-btn") || (id && /buy/i.test(el.className || ""))) {
        emit("select_item", { item_id: id, link_url: el.href || "" });
        emit("begin_checkout", { item_id: id });
        // Free products need no payment; paid ones start checkout.
        var price = (el.textContent || "").toLowerCase();
        if (!/miễn phí|free/.test(price)) emit("add_to_cart", { item_id: id });
        return;
      }

      // Free download link.
      if (el.id === "free-download-link" || /download/i.test(el.id || "")) {
        emit("free_download", { link_url: el.href || "" });
      }
    } catch (e) { /* ignore */ }
  });

  // Form submits -> generate_lead. PII not sent.
  document.addEventListener("submit", function (ev) {
    try {
      var form = ev.target;
      if (!form || !form.id) return;
      if (/free-form|contact|lead|newsletter/i.test(form.id)) {
        emit("generate_lead", { form_id: form.id });
      }
    } catch (e) { /* ignore */ }
  });

  // Purchase completion page.
  try {
    if (/paypal-return|order-success|thank-you/i.test(location.pathname)) {
      emit("purchase", {});
    }
  } catch (e) { /* ignore */ }
}());
