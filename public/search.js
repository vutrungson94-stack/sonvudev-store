// Search-suggestion chunk: the dropdown under the catalogue search box.
// Loaded lazily by app.js on the first typed character. Shares the
// storefront global scope with app.js (products, searchTerm, localized).

// Dropdown gợi ý khi tìm kiếm: giúp giảm zero-result rate và shortening
// time-to-product — mỗi gợi ý sản phẩm là liên kết đến trang sản phẩm
// (discovery → trang sản phẩm), còn nút/xóa tìm kiếm mở lại danh sách đầy đủ.
// Không endpoint: toàn bộ catalogue đã nằm trong trang, gợi ý tính từ mảng
// `products` đã có sẵn.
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

// Hiển thị dropdown gợi ý sản phẩm khi người dùng đang gõ tìm kiếm. Không dùng
// endpoint: toàn bộ catalogue đã nằm trong trang, gợi ý tính từ mảng `products`
// đã có sẵn. Mỗi gợi ý là nút: bấm sẽ mở form mua của sản phẩm đó (/ ?buy=<id>,
// theo PURCHASE-LINK-RULES.md) và xóa tìm kiếm.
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
  if (!list.length) {
    suggestionsEl.setAttribute('aria-hidden', 'true');
    return;
  }
  suggestionsEl.setAttribute('aria-hidden', 'false');
  const title = document.createElement('div');
  title.className = 'suggestion-title';
  title.textContent = T('products.suggestions', 'Gợi ý');
  suggestionsEl.appendChild(title);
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
}

window.__svdChunks = window.__svdChunks || {};
window.__svdChunks.search = { renderSuggestions };
