// The free-tool form. It never creates an order and never touches /?buy: the
// server returns a short-lived R2 URL after an explicit email consent.
(function () {
  const form = document.getElementById('free-form');
  if (!form) return;
  const email = document.getElementById('free-email');
  const consent = document.getElementById('free-consent');
  const status = document.getElementById('free-status');
  const download = document.getElementById('free-download');
  const link = document.getElementById('free-download-link');
  const t = (key, fallback) => (window.I18N && window.I18N.t ? window.I18N.t(key, fallback) : fallback);
  // The product is chosen by the link the visitor clicked on this page. No form
  // field to maintain: adding a free product to the catalogue is enough.
  const productSlug = new URLSearchParams(window.location.search).get('product') || '';

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!email || !consent || !status || !download || !link) return;
    status.textContent = t('free.sending', 'Đang chuẩn bị liên kết tải...');
    status.className = 'form-message';
    download.hidden = true;
    try {
      const response = await fetch('/api/free-download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.value,
          consent: consent.checked,
          slug: 'free',
          ...(productSlug ? { productSlug } : {}),
          lang: (window.I18N && window.I18N.lang) || document.documentElement.lang || 'vi',
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok || !data.url) {
        status.textContent = data.message || t('free.error', 'Không tạo được liên kết tải. Vui lòng thử lại.');
        status.className = 'form-message error';
        return;
      }
      link.href = data.url;
      download.hidden = false;
      status.textContent = t('free.success', 'Đã gửi email. Nhấn để tải ngay.');
    } catch {
      status.textContent = t('free.error', 'Không tạo được liên kết tải. Vui lòng thử lại.');
      status.className = 'form-message error';
    }
  });
})();
