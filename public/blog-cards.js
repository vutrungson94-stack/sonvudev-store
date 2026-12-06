// Homepage blog-cards chunk: refreshes the server-rendered cards from
// /blog.json. Loaded lazily by app.js when the section approaches the
// viewport. Shares the storefront global scope with app.js (blogCards,
// esc, T, currentLang).

function loadBlogCards() {
  // A plain /blog.json can still hit a Worker Cache entry created before the
  // locale fields were added. A fresh query key makes every load read the
  // current feed; the feed is small and the origin now answers no-store.
  fetch('/blog.json?v=' + Date.now()).then(r => r.ok ? r.json() : { items: [] }).then(data => {
    // i18n.js adopts the URL prefix on DOMContentLoaded, but a cached feed can
    // resolve before that event and currentLang() would still be the stored
    // default. The URL is the contract, so read it here directly.
    const pathLang = (window.location.pathname.match(/^\/(vi|en|de|es|fr|ja|zh-CN)(\/|$)/) || [])[1];
    const lang = pathLang || currentLang();
    const posts = Array.isArray(data) ? data : (data.items || []);
    const eligible = posts.filter(p => p._titleVi || p._titleEn || p.title);
    // The USB guide owns the free tool and is the homepage's direct link to it.
    // Publication dates tie, so "newest three" dropped it; keep it first and fill
    // the other two slots by date. Older cached feeds have no slug field, in
    // which case the sort is unchanged.
    const featured = eligible.find(p => p.slug === 'kiem-tra-dung-luong-usb');
    const sorted = [
      featured,
      ...eligible.filter(p => p !== featured)
        .sort((a, b) => new Date(b.date || b.published || 0) - new Date(a.date || a.published || 0))
        .slice(0, featured ? 2 : 3),
    ].filter(Boolean);
    // Same no-op rule as the product grid: the feed can resolve after
    // i18n:ready, and a second identical paint would rebuild every card.
    const cardsHtml = sorted.length
      ? sorted.map(post => {
          // The feed carries _title/_description/_url for every shipped locale.
          // Picking only En here made every non-Vietnamese homepage read English
          // blog cards even though /fr/blog and /zh-CN/blog were translated.
          const suffix = ({ vi: 'Vi', en: 'En', de: 'De', es: 'Es', fr: 'Fr', ja: 'Ja', 'zh-CN': 'ZhCN' })[lang] || 'En';
          const title = post[`_title${suffix}`] || post._titleEn || post._titleVi || post.title || '';
          const desc = post[`_description${suffix}`] || post._descriptionEn || post._descriptionVi || post.description || '';
          const date = post.date
            ? new Date(post.date).toLocaleDateString(lang === 'vi' ? 'vi-VN' : lang, { month: 'short', day: 'numeric', year: 'numeric' })
            : '';
          const href = post[`_url${suffix}`] || (lang !== 'vi' && post.alternate ? post.alternate : post.url) || '#';
          const safeTitle = esc(title);
          const safeDesc = desc.length > 120 ? `${esc(desc.slice(0, 120))}…` : esc(desc);
          return `<a class="blog-card" href="${esc(href)}"><div class="blog-card-meta"><span>${esc(date)}</span><span>${esc(T('blog.readMore'))}</span></div><h3>${safeTitle}</h3>${safeDesc ? `<p>${safeDesc}</p>` : ''}</a>`;
        }).join('')
      : `<p style="color:var(--muted);font-size:13px">${esc(T('blog.noPosts'))}</p>`;
    if (blogCards.innerHTML !== cardsHtml) blogCards.innerHTML = cardsHtml;
  }).catch(() => {
    blogCards.innerHTML = `<p style="color:var(--muted);font-size:13px">${esc(T('blog.loadError'))}</p>`;
  });
}

window.__svdChunks = window.__svdChunks || {};
window.__svdChunks.blogCards = loadBlogCards;
