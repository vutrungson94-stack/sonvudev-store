// Search-suggestion chunk: the dropdown under the catalogue search box.
// Loaded lazily by app.js on the first typed character. Shares the
// storefront global scope with app.js (products, searchTerm, localized).

// Dropdown gợi ý khi tìm kiếm: giúp giảm zero-result rate và shortening
// time-to-product — mỗi gợi ý sản phẩm là liên kết đến trang sản phẩm
// (discovery → trang sản phẩm), còn nút/xóa tìm kiếm mở lại danh sách đầy đủ.
// Không endpoint: toàn bộ catalogue đã nằm trong trang, gợi ý tính từ mảng
// `products` đã có sẵn. Guide suggestions read the compact index the server
// embeds in the homepage (#guide-index), so an error phrase typed verbatim
// ("SECURITY RISK", "SmartScreen") can surface its guide the same way —
// still no request per keystroke.
let suggestionsEl = null;

// Trả về các gợi ý sản phẩm khớp từ khóa (top 5), dùng cho dropdown tìm kiếm.
const suggestionsFor = (term) => {
  if (!term || !String(term).trim()) return [];
  const q = foldDiacritics(String(term));
  const seen = new Set();
  const out = [];
  for (const p of products) {
    const local = localized(p);
    const haystack = [p.name, p.shortDescription, p.shortDescriptionEn, local.name, local.shortDescription].filter(Boolean).join(' ');
    if (foldDiacritics(haystack).includes(q) && !seen.has(p.id)) {
      seen.add(p.id);
      out.push(p);
      if (out.length >= 5) break;
    }
  }
  return out;
};

let guideIndexCache = null;
function guideIndex() {
  if (guideIndexCache) return guideIndexCache;
  try {
    const el = document.getElementById('guide-index');
    const parsed = el ? JSON.parse(el.textContent || '[]') : [];
    guideIndexCache = Array.isArray(parsed) ? parsed : [];
  } catch {
    guideIndexCache = [];
  }
  return guideIndexCache;
}

// Top 3 guides whose localized title or vi/en description matches the term
// (diacritic-folded, same as product search). The index is embedded by the
// server (renderGuideIndexJson), so this stays request-free.
function guideSuggestionsFor(term) {
  if (!term || !String(term).trim()) return [];
  const q = foldDiacritics(String(term));
  if (!q.trim()) return [];
  const out = [];
  for (const g of guideIndex()) {
    const haystack = [g.title, g.titleEn, g.desc, g.descEn].filter(Boolean).join(' ');
    if (foldDiacritics(haystack).includes(q)) {
      out.push(g);
      if (out.length >= 3) break;
    }
  }
  return out;
}

// Hiển thị dropdown gợi ý sản phẩm khi người dùng đang gõ tìm kiếm. Không dùng
// endpoint: toàn bộ catalogue đã nằm trong trang, gợi ý tính từ mảng `products`
// đã có sẵn. Mỗi gợi ý sản phẩm là nút: bấm sẽ mở form mua của sản phẩm đó
// (/?buy=<id>, theo PURCHASE-LINK-RULES.md) và xóa tìm kiếm; mỗi gợi ý hướng
// dẫn là một liên kết thật tới bài viết, nên nó cũng là một đường khám phá.
function renderSuggestions(term) {
  if (!suggestionsEl) {
    suggestionsEl = document.createElement('div');
    suggestionsEl.className = 'search-suggestions';
    suggestionsEl.setAttribute('aria-hidden', 'true');
    const input = document.getElementById('product-search');
    const host = input && input.parentNode ? input.parentNode : document.body;
    host.appendChild(suggestionsEl);
  }
  const q = String(term || '').trim();
  suggestionsEl.innerHTML = '';
  if (!q) {
    suggestionsEl.setAttribute('aria-hidden', 'true');
    return;
  }
  const list = suggestionsFor(q);
  const guides = guideSuggestionsFor(q);
  if (!list.length && !guides.length) {
    suggestionsEl.setAttribute('aria-hidden', 'true');
    return;
  }
  suggestionsEl.setAttribute('aria-hidden', 'false');
  if (list.length) {
    const title = document.createElement('div');
    title.className = 'suggestion-title';
    title.textContent = T('products.suggestions', 'Gợi ý');
    suggestionsEl.appendChild(title);
  }
  for (const p of list) {
    const item = document.createElement('button');
    item.className = 'suggestion-item';
    item.type = 'button';
    item.dataset.id = p.id;
    item.dataset.slug = p.slug;
    item.innerHTML = `<span class="suggestion-name">${esc(p.name)}</span><span class="suggestion-slug">${esc(p.slug)}</span>`;
    item.addEventListener('click', () => {
      searchTerm = '';
      if (searchInput) { searchInput.value = ''; searchInput.focus(); }
      activeFilter = 'all';
      document.querySelectorAll('.filter').forEach((b) => b.classList.remove('active'));
      const allBtn = document.querySelector('.filter[data-filter="all"]');
      if (allBtn) allBtn.classList.add('active');
      openPurchaseForm(p.id);
      suggestionsEl.setAttribute('aria-hidden', 'true');
    });
    suggestionsEl.appendChild(item);
  }
  if (guides.length) {
    const guideTitle = document.createElement('div');
    guideTitle.className = 'suggestion-title';
    guideTitle.textContent = T('products.guideSuggestions', 'Hướng dẫn');
    suggestionsEl.appendChild(guideTitle);
    const lang = currentLang();
    for (const g of guides) {
      const link = document.createElement('a');
      link.className = 'suggestion-item';
      link.setAttribute('href', `${lang === 'vi' ? '' : `/${lang}`}/blog/${encodeURIComponent(g.slug)}`);
      const titleText = g.title || g.titleEn || g.slug;
      link.innerHTML = `<span class="suggestion-name">${esc(titleText)}</span><span class="suggestion-slug">/blog/${esc(g.slug)}</span>`;
      link.addEventListener('click', () => suggestionsEl.setAttribute('aria-hidden', 'true'));
      suggestionsEl.appendChild(link);
    }
  }
}

window.__svdChunks = window.__svdChunks || {};
window.__svdChunks.search = { renderSuggestions, guideSuggestionsFor };
