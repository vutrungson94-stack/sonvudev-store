// Dynamic blog module for SonVuDev.
// Stores and renders multilingual blog posts from JSON files under data/blog/.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "./config.js";
import { dataDir } from "./store.js";
import { esc, money, truncateAtWord } from "./format.js";
import { SUPPORTED_LOCALES } from "./i18n-registry.mjs";
import { adsenseMeta, analyticsMeta, freeProductHref, isFreeProduct, loadLocaleJson, monetagIppMeta, monetagMeta, monetagVignetteMeta, renderAdSenseUnit } from "./pages.js";

// Guides whose related product is a free/0đ download. Declared here because
// blog posts are shipped JSON and the catalogue is runtime data (Supabase) —
// the renderer cannot ask the live store without turning a cached page into
// a network call. Keep this list in step with the free rows in products.json.
const FREE_PRODUCT_GUIDE_SLUGS = new Set([
  "cai-dotnet-sdk-khong-admin",   // dotnet-sdk-portable-updater
  "con-lan-chuot-vba",             // mousewheel-vba
  "kiem-tra-dung-luong-usb",       // spark-capacity-tester-pro
  "lam-sach-pc",                   // pc-cleanup-free (also pc-cleanup)
]);
const freeGuideAds = (slug) => FREE_PRODUCT_GUIDE_SLUGS.has(slug)
  ? `${monetagIppMeta()}${monetagVignetteMeta()}`
  : "";
import { assetUrl } from "./lib/assets.mjs";
import { inlineBlogStyles } from "./lib/inline-styles.mjs";

// The directory the module reads by default, resolved from this module's own
// location (src/blog-posts) — never from dataDir (data/blog). data/ is runtime
// state and is deliberately excluded from the deploy artifact, so anything read
// from there is missing in production. Resolving from import.meta.url means the
// same path works in a checkout and in publish-output/node/src/blog-posts.
export const DEFAULT_BLOG_POSTS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "blog-posts");

// The browser's locale list comes from the same registry the server renders
// routes from. blog-lang.js and lang-detect.js read window.SVD_LOCALES; a second
// copy here would drift the moment a locale is added or removed.
const localeRegistryScript = () => `<script defer src="${assetUrl('/locale-registry.js')}"></script>`;

// BLOG_POSTS_DIR is a test-only seam: blog.test.js points it at a temp dir so it
// can seed a controlled fixture. It is ignored outside NODE_ENV=test so a stray
// value in a production .env cannot silently repoint shipped content at an empty
// directory — the "empty shop" failure this change exists to fix.
const BLOG_DIR = process.env.NODE_ENV === "test" && process.env.BLOG_POSTS_DIR
  ? path.resolve(process.env.BLOG_POSTS_DIR)
  : DEFAULT_BLOG_POSTS_DIR;

// Build absolute URLs for SEO (canonical, og, alternate).
const site = () => env.appUrl.replace(/\/$/, "");
const absolute = (p) => `${site()}${p.startsWith("/") ? p : `/${p}`}`;

// Resolve absolute path to a single blog post JSON file.
function blogPath(slug) {
  return path.join(BLOG_DIR, `${slug}.json`);
}

// Resolve a product slug to its stable id so an explicit "buy" CTA in blog
// content can deep-link into checkout (/?buy=<id>). Uses the tracked products
// file synchronously; when the catalogue only lives in Supabase (no local
// file) or the slug is unknown, the CTA falls back to the locale product page
// (discovery) rather than inventing a broken buy link.
const productsJsonPath = path.join(dataDir, "products.json");
let slugToProduct = null;
const productForSlug = (slug) => {
  if (!slug) return null;
  if (!slugToProduct) {
    try {
      const items = JSON.parse(readFileSync(productsJsonPath, "utf8"));
      slugToProduct = new Map((Array.isArray(items) ? items : []).map((p) => [String(p.slug || ""), p]));
    } catch {
      slugToProduct = new Map();
    }
  }
  return slugToProduct.get(slug) || null;
};
const productPageHref = (slug, lang = "vi") => {
  const prefix = lang && lang !== "vi" ? `/${lang}` : "";
  return absolute(`${prefix}/product/${encodeURIComponent(String(slug || ""))}`);
};
const buyHref = (slug, lang = "vi") => {
  const product = productForSlug(slug);
  if (!product) return productPageHref(slug, lang);
  // A free/0đ product is a lead magnet: its CTA goes to the free download page,
  // never to a payment form — and it carries the product slug, because /free
  // without one defaults to the Spark magnet (a MouseWheel reader landed on a
  // USB page). Paid products now land on the product page itself and open the
  // purchase form there (owner decision 26/12). The canonical checkout URL is
  // still /?buy=<id>, but the product page is now its location.
  if (isFreeProduct(product)) return absolute(freeProductHref(slug, lang));
  // Link to the product page with ?buy= so the purchase form opens in place.
  return `${productPageHref(slug, lang)}?buy=${encodeURIComponent(product.id)}`;
};

// Parsed posts, keyed by the directory's mtime+size stamp.
//
// The content is now really shipped, so without this every /blog, /blog.json,
// /sitemap.xml and product page paid 8 reads plus 8 JSON.parse on the event
// loop. The stamp is mtime+size rather than a TTL: an edit in the admin panel or
// a translation run is visible on the next request, and a request that changes
// nothing does not read the disk again.
let blogCache = { stamp: "", posts: null };

// Load all blog posts from disk and sort by date (newest first).
export function loadBlogPosts() {
  let files;
  try {
    files = readdirSync(BLOG_DIR).filter((f) => f.endsWith(".json"));
  } catch {
    return [];
  }
  let stamp = "";
  try {
    stamp = files.map((f) => {
      const s = statSync(path.join(BLOG_DIR, f));
      return `${f}:${s.mtimeMs}:${s.size}`;
    }).join("|");
  } catch {
    // A file vanished between readdir and stat: read it the slow way.
    stamp = "";
  }
  if (stamp && blogCache.stamp === stamp) return blogCache.posts;
  const posts = [];
  for (const file of files) {
    try {
      const raw = readFileSync(path.join(BLOG_DIR, file), "utf8");
      const post = JSON.parse(raw);
      if (post && post.slug) posts.push(post);
    } catch {
      // skip unreadable posts
    }
  }
  const sorted = posts.sort((a, b) => {
    const da = new Date(a.published || a.modified || 0);
    const db = new Date(b.published || b.modified || 0);
    return db - da;
  });
  blogCache = { stamp, posts: sorted };
  return sorted;
}

// Find a single blog post by slug, or null if missing.
export function getBlogPostBySlug(slug) {
  try {
    const raw = readFileSync(blogPath(slug), "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// Build blog route path from slug and language.
// The locale list itself comes from the i18n registry — adding a language
// means adding one entry to src/i18n-registry.mjs, not editing this file.
const languageFlagClass = (code) => `flag-${String(code).toLowerCase().replace(/_/g, "-")}`;
const BLOG_LANGS = SUPPORTED_LOCALES.map(({ code, name }) => ({ code, label: name }));
const BLOG_LOCALES = Object.freeze(BLOG_LANGS.map(({ code }) => code));
export const EXTRA_BLOG_LOCALES = Object.freeze(BLOG_LOCALES.filter((code) => code !== "vi" && code !== "en"));

const blogUrl = (slug, lang = "vi") => {
  if (!slug) return lang === "vi" ? "/blog" : `/${lang}/blog`;
  return lang === "vi" ? `/blog/${slug}` : `/${lang}/blog/${slug}`;
};
const blogLangHref = (code, slug) => absolute(blogUrl(slug, code));
const blogLanguageCombobox = (slug, currentLang, languageLabel = "Language") => {
  const current = BLOG_LANGS.find(({ code }) => code === currentLang) || BLOG_LANGS[0] || { code: currentLang, label: String(currentLang).toUpperCase() };
  const options = BLOG_LANGS.map(({ code, label }) => {
    const selected = code === currentLang ? 'true' : 'false';
    const flagSpan = `<span class="lang-flag ${languageFlagClass(code)}" aria-hidden="true"></span>`;
    return `<li role="option" aria-selected="${selected}"><a class="blog-lang-option" href="${esc(blogLangHref(code, slug))}" data-blog-lang="${code}" ${code === currentLang ? 'aria-current="true"' : ''}>${flagSpan}<span>${esc(label)}</span></a></li>`;
  }).join("");
  return `<div class="lang-combobox-wrap blog-lang-combobox-wrap">
  <span class="blog-language-label sr-only">${esc(languageLabel)}</span>
  <div class="lang-combobox blog-lang-combobox" data-blog-lang-nav role="combobox" aria-label="${esc(languageLabel)}" aria-expanded="false">
    <button type="button" class="lang-trigger" aria-haspopup="listbox" aria-expanded="false">
      <span class="lang-flag ${languageFlagClass(current.code)}" data-blog-lang-flag aria-hidden="true"></span>
      <span class="blog-lang-current">${esc(current.label)}</span>
      <span class="lang-caret" aria-hidden="true">▾</span>
    </button>
    <ul class="lang-dropdown" role="listbox" aria-label="${esc(languageLabel)}" aria-hidden="true">${options}</ul>
  </div>
</div>`;
};
const BLOG_SUFFIX = { vi: 'Vi', en: 'En', de: 'De', es: 'Es', fr: 'Fr', ja: 'Ja', 'zh-CN': 'ZhCN' };const blogSuffix = (lang) => BLOG_SUFFIX[lang] || 'En';
const blogField = (post, lang, base) => {
  const key = base + blogSuffix(lang);
  if (post[key]) return post[key];
  // Fallback chain: En -> Vi
  if (post[base + 'En']) return post[base + 'En'];
  if (post[base + 'Vi']) return post[base + 'Vi'];
  return '';
};

// A locale whose body is just a truncated prefix of contentEn is a thin
// duplicate in another language's clothing (2026-12-29 AdSense "Low value
// content" review: ramcleaner-business/earlybird had 462/548-character English
// stubs under de/es/fr/ja/zh URLs while carrying ads). Titles alone are not
// enough to declare a translation; the body must be real content in that locale.
const isFallbackStubContent = (post, code) => {
  const body = String(post?.[`content${blogSuffix(code)}`] || "").trim();
  if (!body) return true;
  if (code === "en") return false;
  const en = String(post?.contentEn || "").trim();
  if (en.startsWith(body) && body.length < en.length) return true;
  // An English excerpt that diverges slightly from contentEn is still not a
  // translation; compare the opening plain text of both bodies.
  const plain = (s) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  const head = plain(body).slice(0, 120);
  return head.length >= 40 && plain(en).startsWith(head.slice(0, 60));
};

// Locales this post is really translated into (title AND body in that language).
// Hreflang and the sitemap declare exactly this set: a locale that only
// serves the English fallback must never be offered as a translation, and
// a translated locale missing from the cluster is what made Google fold
// /de/blog/tang-toc-han-ram (and its es/fr/ja/zh siblings) into the vi
// canonical — GSC “alternate page with proper canonical”, 5 pages.
export const blogLocaleCodesForPost = (post) =>
  BLOG_LOCALES.filter((code) =>
    String(post?.[`title${blogSuffix(code)}`] || "").trim() && !isFallbackStubContent(post, code));

// UI labels for every supported blog language.
const BLOG_UI = {
  'vi': {
    home: 'Trang chủ',
    language: 'Ngôn ngữ:',
    pageTitle: 'Blog',
    pageSubtitle: (brand) => `Hướng dẫn và mẹo từ ${brand}.`,
    related: 'Bài viết khác',
    allPosts: 'Xem tất cả bài viết',
    empty: 'Chưa có bài viết.',
    dateLocale: 'vi-VN',
    htmlLang: 'vi',
    ogLocale: 'vi_VN',
    ogLocaleAlt: 'en_US',
    translationNotice: '',
  },
  'en': {
    home: 'Home',
    language: 'Language:',
    pageTitle: 'Blog',
    pageSubtitle: (brand) => `Guides and tips from ${brand}.`,
    related: 'More posts',
    allPosts: 'Browse all posts',
    empty: 'No posts yet.',
    dateLocale: 'en-US',
    htmlLang: 'en',
    ogLocale: 'en_US',
    ogLocaleAlt: 'vi_VN',
    translationNotice: '',
  },
  'de': {
    home: 'Startseite',
    language: 'Sprache:',
    pageTitle: 'Blog',
    pageSubtitle: (brand) => `Anleitungen und Tipps von ${brand}.`,
    related: 'Weitere Beiträge',
    allPosts: 'Alle Beiträge ansehen',
    empty: 'Noch keine Beiträge.',
    dateLocale: 'de-DE',
    htmlLang: 'de',
    ogLocale: 'de_DE',
    ogLocaleAlt: 'en_US',
    translationNotice: '<p class="blog-translation-notice">Dieser Beitrag ist derzeit nur auf Vietnamesisch und Englisch verfügbar. Englische Version wird angezeigt.</p>',
  },
  'es': {
    home: 'Página de inicio',
    language: 'Idioma:',
    pageTitle: 'Blog',
    pageSubtitle: (brand) => `Guías y consejos de ${brand}.`,
    related: 'Más artículos',
    allPosts: 'Ver todos los artículos',
    empty: 'Aún no hay publicaciones.',
    dateLocale: 'es-ES',
    htmlLang: 'es',
    ogLocale: 'es_ES',
    ogLocaleAlt: 'en_US',
    translationNotice: '<p class="blog-translation-notice">Esta publicación solo está disponible en vietnamita e inglés por ahora. Se muestra la versión en inglés.</p>',
  },
  'fr': {
    home: 'Accueil',
    language: 'Langue :',
    pageTitle: 'Blog',
    pageSubtitle: (brand) => `Guides et conseils de ${brand}.`,
    related: 'Autres articles',
    allPosts: 'Voir tous les articles',
    empty: 'Aucun article pour le moment.',
    dateLocale: 'fr-FR',
    htmlLang: 'fr',
    ogLocale: 'fr_FR',
    ogLocaleAlt: 'en_US',
    translationNotice: '<p class="blog-translation-notice">Cet article est actuellement disponible uniquement en vietnamien et en anglais. Version anglaise affichée.</p>',
  },
  'ja': {
    home: 'ホーム',
    language: '言語：',
    pageTitle: 'ブログ',
    pageSubtitle: (brand) => `${brand}からのガイドとヒント。`,
    related: '他の記事',
    allPosts: 'すべての記事を見る',
    empty: '記事がまだありません。',
    dateLocale: 'ja-JP',
    htmlLang: 'ja',
    ogLocale: 'ja_JP',
    ogLocaleAlt: 'en_US',
    translationNotice: '<p class="blog-translation-notice">この記事は現在、ベトナム語と英語でのみ利用可能です。英語版を表示しています。</p>',
  },
  'zh-CN': {
    home: '首页',
    language: '语言：',
    pageTitle: '博客',
    pageSubtitle: (brand) => `${brand}的指南和技巧。`,
    related: '更多文章',
    allPosts: '查看所有文章',
    empty: '暂无文章。',
    dateLocale: 'zh-CN',
    htmlLang: 'zh-CN',
    ogLocale: 'zh_CN',
    ogLocaleAlt: 'en_US',
    translationNotice: '<p class="blog-translation-notice">此文章目前仅提供越南语和英语版本。正在显示英语版本。</p>',
  },
};
const blogUi = (lang) => BLOG_UI[lang] || BLOG_UI['en'];

// The one guide that owns the free capacity tool. It is the page the /free
// landing links to, and the homepage features it above the newest posts so the
// internal link does not depend on publication dates.
export const FREE_GUIDE_SLUG = "kiem-tra-dung-luong-usb";

// A promo box for the free capacity tool, in the reader's language.
//
// The words are the /free landing page's own locale strings (free.eyebrow,
// free.h1, free.lead, free.cta): one copy to translate, not two, and the blog
// page shows them without JavaScript because the server renders them here.
// `vi` has no locale file by design, so its source strings are the fallbacks.
// Spark Capacity Tester is free (price 0), so the box never quotes a price and
// its CTA goes to the free download page, never to checkout.
// One owner for the free-tool CTA data: the in-article promo box and the
// always-visible sticky bar (owner 23/12) must quote the same href and label.
const freeToolInfo = (lang = "vi") => {
  const json = loadLocaleJson(lang);
  const pick = (key, vi) => String((json && json[key]) || vi);
  // Carry the guide's own product slug: /free defaults to the Spark magnet
  // without it, which is right here, but explicit beats accidental if the
  // magnet ever changes (see FREE_MAGNET in src/freebies.mjs).
  const guide = (loadBlogPosts() || []).find((item) => item && item.slug === FREE_GUIDE_SLUG);
  const slug = String(guide?.relatedProductSlug || "spark-capacity-tester-pro");
  return {
    eyebrow: pick("free.eyebrow", "Công cụ miễn phí"),
    title: pick("free.h1", "Kiểm tra dung lượng thật của USB"),
    text: pick("free.lead", "USB 128 GB nhưng chỉ lưu được 8 GB? Công cụ này ghi và đọc lại dữ liệu để nói thẳng dung lượng thật. Miễn phí, chạy offline trên Windows, không cần tài khoản."),
    // Owner 23/12: every download CTA reads "Tải ngay". `vi` has no locale
    // file by design, so the fallback is the Vietnamese source string.
    cta: pick("free.cta", "Tải ngay"),
    href: freeProductHref(slug, lang),
  };
};

const freeToolPromo = (lang = "vi") => {
  const { eyebrow, title, text, cta, href } = freeToolInfo(lang);
  return `<aside class="blog-product-cta" aria-label="${esc(eyebrow)}">
<p class="blog-product-cta-eyebrow">${esc(eyebrow)}</p>
<p class="blog-product-cta-title">${esc(title)}</p>
<p class="blog-product-cta-desc">${esc(text)}</p>
<a class="button button-primary blog-product-cta-btn" href="${esc(href)}">${esc(cta)} <span>→</span></a>
</aside>`;
};

// ── Shared blog components (owner architecture 23/12) ──────────────────────
// Auto table of contents from the rendered H2/H3 of the article, with stable
// ASCII anchors (Vietnamese diacritics folded, duplicates suffixed).
const anchorId = (text, used) => {
  const base = String(text).replace(/<[^>]+>/g, " ").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, (c) => (c === "đ" ? "d" : "D"))
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "muc";
  let id = base;
  let n = 2;
  while (used.has(id)) id = `${base}-${n++}`;
  used.add(id);
  return id;
};
const withHeadingAnchors = (html) => {
  const used = new Set();
  const items = [];
  const out = String(html || "").replace(/<h([23])([^>]*)>([\s\S]*?)<\/h\1>/gi, (match, level, attrs, inner) => {
    const text = String(inner).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (!text) return match;
    const existing = (attrs.match(/\bid="([^"]+)"/) || [])[1];
    const id = existing || anchorId(text, used);
    used.add(id);
    items.push({ level: Number(level), id, text });
    return existing ? match : `<h${level}${attrs} id="${id}">${inner}</h${level}>`;
  });
  return { html: out, items };
};
const renderTableOfContents = (items, lang) => {
  if (items.length < 2) return "";
  const isVi = lang === "vi";
  const title = isVi ? "Mục lục" : "Contents";
  return `<nav class="blog-toc" aria-label="${esc(title)}">
<p class="blog-toc-title">${esc(title)}</p>
<ol>${items.map((item) => `<li class="toc-h${item.level}"><a href="#${esc(item.id)}">${esc(item.text)}</a></li>`).join("")}</ol>
</nav>`;
};

// 3-4 posts to keep the reader on the site: shared tags first, then newest.
const relatedPostsFor = (post, limit = 4) => {
  const tags = new Set((post.tags || []).map((tag) => String(tag).toLowerCase()));
  return (loadBlogPosts() || [])
    .filter((item) => item && item.slug !== post.slug)
    .map((item) => ({ post: item, shared: (item.tags || []).filter((tag) => tags.has(String(tag).toLowerCase())).length }))
    .sort((a, b) => b.shared - a.shared || new Date(b.post.published || 0) - new Date(a.post.published || 0))
    .slice(0, limit)
    .map((entry) => entry.post);
};
const renderMorePosts = (posts, lang) => {
  if (!posts.length) return "";
  const title = lang === "vi" ? "Bài viết liên quan" : "Related posts";
  return `<section class="blog-more">
<h2>${esc(title)}</h2>
<ul>${posts.map((post) => `<li><a href="${esc(blogUrl(post.slug, lang))}">${esc(blogField(post, lang, "title"))}</a><span>${esc(String(post.published || post.modified || "").slice(0, 10))}</span></li>`).join("")}</ul>
</section>`;
};

// ProductCalloutBox: the software a guide is about, drawn from the catalogue
// passed by the route (never a network call inside the renderer). Free product
// -> free download page; paid -> the canonical checkout entry.
const productCallout = (post, lang, products) => {
  const slug = String(post.relatedProductSlug || "");
  const list = Array.isArray(products) ? products : [];
  const named = list.find((item) => item.slug === slug || item.id === slug);
  const family = named ? String(named.itemGroupId || named.item_group_id || "") : "";
  const product = named || (family ? list.find((item) => String(item.itemGroupId || item.item_group_id || "") === family) : null);
  if (!product) return "";
  const isVi = lang === "vi";
  const free = isFreeProduct(product);
  const href = free ? freeProductHref(product.slug, lang) : `${productPageHref(product.slug, lang)}?buy=${encodeURIComponent(product.id)}`;
  const name = lang === "en" ? (product.nameEn || product.name) : product.name;
  const blurb = lang === "en" ? (product.shortDescriptionEn || product.shortDescription || "") : (product.shortDescription || "");
  const price = free ? (isVi ? "Miễn phí" : "Free") : money(product.price, product.currency || "VND");
  const cta = isVi ? "Tải ngay" : "Download now";
  return `<aside class="blog-product-cta" aria-label="${esc(isVi ? "Sản phẩm đi kèm" : "Related product")}">
<p class="blog-product-cta-eyebrow">${esc(isVi ? "Sản phẩm đi kèm bài viết" : "Product from this guide")}</p>
<p class="blog-product-cta-title">${esc(name)}</p>
<p class="blog-product-cta-desc">${esc(blurb)} ${esc(price)}</p>
<a class="button button-primary blog-product-cta-btn" href="${esc(href)}"${free ? "" : ' rel="nofollow"'}>${esc(cta)} <span>→</span></a>
</aside>`;
};

// Place the promo after the first section: that is where the reader has just
// met the problem and is deciding how to solve it. A post with a single
// section gets it at the end, still inside the article and before the related
// link at its foot.
const insertPromo = (html, promo) => {
  if (!promo) return html;
  const first = html.search(/<h2\b/i);
  const second = first < 0 ? -1 : html.slice(first + 1).search(/<h2\b/i);
  if (second < 0) return html + promo;
  const at = first + 1 + second;
  return html.slice(0, at) + promo + html.slice(at);
};

// Insert a snippet before the h2 at `index` (0-based; -1 = the last h2).
// Returns the html unchanged when the post has no such section, so a
// contextual slot never lands at the foot of the article by accident.
const insertBeforeH2 = (html, snippet, index) => {
  if (!snippet) return html;
  const offsets = [...html.matchAll(/<h2\b/gi)].map((m) => m.index);
  const at = index < 0 ? offsets[offsets.length - 1] : offsets[index];
  if (at === undefined) return html;
  return html.slice(0, at) + snippet + html.slice(at);
};

// Render a single blog post as a full HTML document.
// Structured data for a guide post.
//
// Every blog page was shipping with none: a search engine had to infer the
// headline, the dates, the language and the author from markup, and a
// breadcrumb from the URL. The product pages already speak schema.org, so the
// guides now say the same things explicitly - the facts printed on the page,
// nothing extra. `<` is escaped because a title is owner-written text and must
// never be able to close the script element early.
const blogStructuredData = (lang, title, description, url, published, modified) => {
  const graph = [
    {
      "@type": "BlogPosting",
      "@id": `${url}#article`,
      headline: title,
      ...(description ? { description } : {}),
      image: absolute("/og.png"),
      datePublished: published,
      dateModified: modified,
      inLanguage: lang,
      mainEntityOfPage: { "@type": "WebPage", "@id": url },
      author: { "@id": `${absolute("/")}#organization` },
      publisher: { "@id": `${absolute("/")}#organization` },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: env.brand.name, item: lang === "vi" ? absolute("/") : absolute(`/${lang}/`) },
        { "@type": "ListItem", position: 2, name: "Blog", item: absolute(blogUrl("", lang)) },
        { "@type": "ListItem", position: 3, name: title, item: url },
      ],
    },
  ];
  return `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}</script>`;
};

export function renderBlogPost(post, lang = "vi", products = []) {
  const ui = blogUi(lang);
  const isVi = lang === "vi";
  const isEn = lang === "en";
  // Blog posts are authored in Vietnamese and English only.
  // Non-Vi/En languages fall back to the English version as the best-available
  // translation until full translations are provided.
  const title = blogField(post, lang, "title");
  // Search results cut a description around 155-160 characters, and the authored
  // descriptions run to 250. Cut at a word boundary and keep the ellipsis inside
  // the limit; the full text still lives on the page and in the feed.
  const description = truncateAtWord(blogField(post, lang, "description"), 155);
  const bodyContent = blogField(post, lang, "content");
  // Rewrite /product/<slug> links in authored blog HTML with explicit intent:
  // - explicit buy CTAs (mua/buy/checkout/purchase/order/cart signals, or
  //   data-buy/data-purchase) open checkout via /?buy=<id>;
  // - discovery/reference links go to the localized product page.
  // This avoids sending readers who click "view details" into checkout.
  const contentHtml = String(bodyContent || "").replace(
    /<a\b([^>]*\bhref="\/product\/([^"?#\s]+)"[^>]*)>([\s\S]*?)<\/a>/gi,
    (m, _attrs, slug, inner) => {
      const text = inner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
      const hay = `${m} ${text}`.toLowerCase();
      const isBuy = /\bdata-buy\b|\bdata-purchase\b|class="[^"]*\b(?:buy|purchase|checkout|btn-buy|btn-purchase|order-now|add-to-cart|cart|download)\b[^"]*"|\b(?:mua ngay|đặt mua|mua hàng|thanh toán ngay|tải ngay|tải xuống ngay|buy now|purchase now|order now|checkout|add to cart|download now)\b/i.test(hay);
      const href = isBuy ? buyHref(slug, lang) : productPageHref(slug, lang);
      const rewritten = m.replace(/href="\/product\/[^"?#\s]+"/i, `href="${href}"`);
      // A buy CTA opens /product/<slug>?buy=<id>, which serves the product page
      // bytes under a query string (duplicate of /product/<slug>). The link must
      // still be nofollow to avoid passing PageRank on a duplicate URL; the
      // canonical tag already consolidates. (The previous flow used /?buy=<id>
      // to serve the homepage, which is no longer the case.) the two.
      if (!isBuy) return rewritten;
      return /\brel="/i.test(rewritten)
        ? rewritten.replace(/\brel="[^"]*"/i, 'rel="nofollow"')
        : rewritten.replace(/<a\b/i, '<a rel="nofollow"');
    }
  );
  // Authored images below the fold must not compete with first paint on a
  // weak network. Current posts already lazy-load their screenshots; this
  // guards any future image that forgets the attribute.
  const lazyContentHtml = contentHtml.replace(/<img(?![^>]*\bloading\s*=)/gi, '<img loading="lazy" decoding="async"');
  // Heading anchors + the table of contents built from them (owner 23/12).
  const { html: anchoredHtml, items: tocItems } = withHeadingAnchors(lazyContentHtml);
  const tocHtml = renderTableOfContents(tocItems, lang);
  // One guide owns the free tool. The CTA is a normal crawlable link (no ?buy):
  // it leads to the free landing page, where the email + consent form lives.
  const freePromo = post.slug === FREE_GUIDE_SLUG ? freeToolPromo(lang) : "";
  // ProductCalloutBox for every other guide (and a closing box for long ones).
  const callout = productCallout(post, lang, products);
  // AdSense placement on guide posts (ADR-0004, replacing the accessory /
  // official / picks affiliate placements): one manual unit right before
  // the FAQ — the last section in every locale — where the official slot
  // used to sit. Non-guide posts get the same single unit after the
  // article instead (see the article footer below).
  // Revenue optimization (owner decision 2026-12-11): long guides (4+
  // sections) carry a second manual unit mid-article, before the second
  // section; short guides keep exactly one unit. Both render only when
  // ADSENSE_CLIENT + ADSENSE_SLOT are configured.
  const guideSlug = String(post.relatedProductSlug || "");
  const hasGuidePlacements = Boolean(guideSlug);
  const h2Count = (anchoredHtml.match(/<h2\b/gi) || []).length;
  let guidedContent = hasGuidePlacements
    ? insertBeforeH2(anchoredHtml, renderAdSenseUnit(), -1)
    : anchoredHtml;
  if (hasGuidePlacements && h2Count >= 4) {
    guidedContent = insertBeforeH2(guidedContent, renderAdSenseUnit(), 1);
  }
  const section = blogField(post, lang, "section");
  // The document title keeps the section and the brand, and caps the headline so
  // the whole string stays inside 70 characters. The brand used to be appended
  // after an already-long title, which produced an 88-character result.
  const titleSuffix = section ? ` — ${section} | ${env.brand.name}` : ` | ${env.brand.name}`;
  const pageTitle = `${truncateAtWord(title, Math.max(1, 70 - titleSuffix.length))}${titleSuffix}`;
  const dateDisplay = new Date(post.published || post.modified || Date.now())
    .toLocaleDateString(ui.dateLocale, {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  const url = absolute(blogUrl(post.slug, lang));
  const viUrl = absolute(blogUrl(post.slug, "vi"));
  const tags = Array.isArray(post.tags) ? post.tags : [];
  const published = new Date(post.published || post.modified || Date.now())
    .toISOString();
  const modified = new Date(post.modified || post.published || Date.now())
    .toISOString();

  // Owner 23/12: the footer card goes to the blog index (every post), not to a
  // product page. Product pages (free/slug) are reached from the in-article
  // "tải ngay" CTAs only.
  const relatedHtml = `<a class="blog-related-link" href="${esc(absolute(blogUrl("", lang)))}">${ui.allPosts} →</a>`;

  const noticeHtml = !isVi && !isEn && ui.translationNotice
    ? ui.translationNotice
    : "";

  return inlineBlogStyles(`<!DOCTYPE html>
<html lang="${ui.htmlLang}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(pageTitle)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${esc(url)}">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="${esc(env.brand.name)}">
  <meta property="og:locale" content="${ui.ogLocale}">
  <meta property="og:locale:alternate" content="${ui.ogLocaleAlt}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(url)}">
  <meta property="og:image" content="${absolute("/og.png")}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${esc(title)}">
  <meta property="article:published_time" content="${esc(published)}">
  <meta property="article:modified_time" content="${esc(modified)}">
  <meta property="article:author" content="${esc(env.brand.name)}">
  <meta property="article:section" content="${esc(section)}">
  ${tags.map((t) => `<meta property="article:tag" content="${esc(t)}">`).join("\n")}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(description)}">
  ${blogLocaleCodesForPost(post).map((code) => `<link rel="alternate" hreflang="${code}" href="${esc(absolute(blogUrl(post.slug, code)))}">`).join("\n  ")}
  <link rel="alternate" hreflang="x-default" href="${esc(viUrl)}">
  ${blogStructuredData(lang, title, description, url, published, modified)}
  <link rel="preload" as="font" type="font/woff2" href="${assetUrl('/fonts/be-vietnam-pro-latin.woff2')}" crossorigin>
<link rel="preload" as="font" type="font/woff2" href="${assetUrl('/fonts/be-vietnam-pro-vietnamese.woff2')}" crossorigin>
<link rel="preload" as="font" type="font/woff2" href="${assetUrl('/fonts/space-grotesk-latin.woff2')}" crossorigin>
<link rel="preload" as="font" type="font/woff2" href="${assetUrl('/fonts/space-grotesk-vietnamese.woff2')}" crossorigin>
<link rel="stylesheet" href="${assetUrl('/styles.min.css')}">
${analyticsMeta()}${adsenseMeta()}${monetagMeta()}${freeGuideAds(post.slug)}
</head>
<body>
  <!-- Sticky language row. The download action does NOT live here any more:
       owner 23/12 moved it into the jump-button stack at the bottom right,
       icon-only, with the hint on hover. -->
  <div class="blog-topbar">
  <nav class="blog-lang">
    <a href="${absolute("/")}" class="blog-home">← ${ui.home}</a>
    ${blogLanguageCombobox(post.slug, lang, ui.language)}
  </nav>
  </div>
  <!-- deferred: neither script is needed to paint the page. blog-lang.js only
       wires the combobox, and lang-detect.js only redirects when the URL has no
       locale prefix — both can run after parsing. Loaded blocking, they were the
       first two requests on the critical path ("Render-blocking requests":
       440 ms on a phone, 343 ms of dependency chain on /en/blog). Both still run
       before DOMContentLoaded, so the redirect keeps its place ahead of the page. -->
  ${localeRegistryScript()}
  <script defer src="${assetUrl('/blog-lang.js')}"></script>
  <article class="blog-post">
    <header class="blog-header">
      <div class="blog-meta">
        <span class="blog-date">${esc(dateDisplay)}</span>
        <span class="blog-section">${esc(section)}</span>
      </div>
      <h1>${esc(title)}</h1>
      <p class="blog-lead">${esc(description)}</p>
    </header>
    ${tocHtml}
    <div class="blog-content">
      ${noticeHtml}${insertPromo(guidedContent, freePromo || callout)}
    </div>
    ${callout && !freePromo && h2Count >= 2 ? callout : ""}
    ${hasGuidePlacements ? "" : renderAdSenseUnit()}
    <footer class="blog-footer">
      <div class="blog-related">
        <h2>${ui.related}</h2>
        <div id="related-products">${relatedHtml || (isVi ? "Không có sản phẩm liên quan." : "No related product.")}</div>
      </div>
      ${renderMorePosts(relatedPostsFor(post), lang)}
    </footer>
  </article>
  <!-- Owner 23/12: the download action lives in the jump-button stack
       (bottom right), icon-only; hover/focus shows the hint. view-nav.js
       adopts this anchor into the stack; without JS it stands alone fixed. -->
  <a class="view-download" href="${esc(freeToolInfo(lang).href)}" title="${esc(freeToolInfo(lang).cta)}" aria-label="${esc(freeToolInfo(lang).cta)}" data-hint="${esc(freeToolInfo(lang).cta)}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5"/><path d="M5 20h14"/></svg></a>
  <script defer src="${assetUrl('/lang-detect.js')}"></script>
  <script defer src="${assetUrl('/quality.js')}"></script>
  <script defer src="${assetUrl('/blog-video.js')}"></script>
</body>
</html>`);
}


/**
 * One card in the blog grid.
 *
 * The index page and the server-rendered homepage fallback use the same markup,
 * so a crawler sees the same link the browser later repaints. The heading level
 * differs because the homepage already has an h2 over the grid.
 */
const blogCard = (post, lang, heading = "h2") => {
  const ui = blogUi(lang);
  const pTitle = blogField(post, lang, "title");
  const pDesc = blogField(post, lang, "description");
  const pUrl = absolute(blogUrl(post.slug, lang));
  const pDate = new Date(post.published || post.modified || Date.now())
    .toLocaleDateString(ui.dateLocale, { year: "numeric", month: "short", day: "numeric" });
  const tag = heading === "h3" ? "h3" : "h2";
  return `<a class="blog-card" href="${esc(pUrl)}">
        <div class="blog-card-meta">
          <span class="blog-date">${esc(pDate)}</span>
          <span class="blog-section">${esc(blogField(post, lang, "section"))}</span>
        </div>
        <${tag}>${esc(pTitle)}</${tag}>
        <p>${esc(truncateAtWord(pDesc, 160))}</p>
      </a>`;
};

/**
 * The USB guide plus the two newest posts, rendered into #blog-cards.
 *
 * The grid used to be empty in the server HTML and filled only by
 * public/app.js, so a crawler and a reader without JavaScript saw a heading
 * with no guide links. The client still replaces the container's innerHTML, so
 * hydration is unchanged; this is the no-JS/crawler fallback, and it is the
 * direct homepage link to the USB capacity guide that the guide was missing.
 */
export function renderHomeBlogCards(posts, lang = "vi") {
  const all = (posts || []).filter((post) => post && post.slug);
  const featured = all.find((post) => post.slug === FREE_GUIDE_SLUG);
  const rest = all
    .filter((post) => post !== featured)
    .sort((a, b) => new Date(b.published || b.modified || 0) - new Date(a.published || a.modified || 0))
    .slice(0, featured ? 2 : 3);
  return [featured, ...rest].filter(Boolean).map((post) => blogCard(post, lang, "h3")).join("");
}

// Render blog index page listing all posts.
export function renderBlogIndex(posts, lang = "vi") {
  const ui = blogUi(lang);
  const isVi = lang === "vi";
  const isEn = lang === "en";
  const title = `${ui.pageTitle} — ${env.brand.name}`;
  const description = ui.pageSubtitle(env.brand.name);
  const url = absolute(blogUrl("", lang));
  const viUrl = absolute("/blog");

  const cards = (posts || [])
    .map((post) => blogCard(post, lang, "h2"))
    .join("");

  const noticeHtml = !isVi && !isEn && ui.translationNotice
    ? `<div class="blog-translation-wrap">${ui.translationNotice}</div>`
    : "";

  return inlineBlogStyles(`<!DOCTYPE html>
<html lang="${ui.htmlLang}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${esc(url)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${esc(env.brand.name)}">
  <meta property="og:locale" content="${ui.ogLocale}">
  <meta property="og:locale:alternate" content="${ui.ogLocaleAlt}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(url)}">
  <meta property="og:image" content="${absolute("/og.png")}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${esc(title)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(description)}">
  ${BLOG_LOCALES.map((code) => `<link rel="alternate" hreflang="${code}" href="${esc(absolute(blogUrl("", code)))}">`).join("\n  ")}
  <link rel="alternate" hreflang="x-default" href="${esc(viUrl)}">
  <link rel="preload" as="font" type="font/woff2" href="${assetUrl('/fonts/be-vietnam-pro-latin.woff2')}" crossorigin>
<link rel="preload" as="font" type="font/woff2" href="${assetUrl('/fonts/be-vietnam-pro-vietnamese.woff2')}" crossorigin>
<link rel="preload" as="font" type="font/woff2" href="${assetUrl('/fonts/space-grotesk-latin.woff2')}" crossorigin>
<link rel="preload" as="font" type="font/woff2" href="${assetUrl('/fonts/space-grotesk-vietnamese.woff2')}" crossorigin>
<link rel="stylesheet" href="${assetUrl('/styles.min.css')}">
${analyticsMeta()}${adsenseMeta()}${monetagMeta()}
</head>
<body>
  <nav class="blog-lang">
    <a href="${absolute("/")}" class="blog-home">← ${ui.home}</a>
    ${blogLanguageCombobox("", lang, ui.language)}
  </nav>
  <!-- deferred: neither script is needed to paint the page. blog-lang.js only
       wires the combobox, and lang-detect.js only redirects when the URL has no
       locale prefix — both can run after parsing. Loaded blocking, they were the
       first two requests on the critical path ("Render-blocking requests":
       440 ms on a phone, 343 ms of dependency chain on /en/blog). Both still run
       before DOMContentLoaded, so the redirect keeps its place ahead of the page. -->
  ${localeRegistryScript()}
  <script defer src="${assetUrl('/blog-lang.js')}"></script>
  <main class="wrap">
    <header class="blog-index-header">
      <h1>${esc(ui.pageTitle)}</h1>
      <p>${esc(ui.pageSubtitle(env.brand.name))}</p>
    </header>
    <div class="blog-index">
      ${noticeHtml}${cards || `<p>${esc(ui.empty)}</p>`}
    </div>
    ${renderAdSenseUnit()}
  </main>
  <script defer src="${assetUrl('/lang-detect.js')}"></script>
  <script defer src="${assetUrl('/quality.js')}"></script>
</body>
</html>`);
}

// Render JSON feed of blog posts for readers / SEO tools.
export function renderBlogFeed(posts) {
  const base = absolute("/");
  const items = (posts || []).map((post, i) => {
    const viUrl = `${base}blog/${encodeURIComponent(post.slug)}`;
    const enUrl = `${base}en/blog/${encodeURIComponent(post.slug)}`;
    const title = post.titleVi || post.titleEn || "Untitled";
    const desc = post.descriptionVi || post.descriptionEn || "";
    const date = new Date(post.published || post.modified || Date.now())
      .toISOString()
      .slice(0, 10);
    // JSON Feed allows `_`-prefixed extension fields. The homepage cards read
    // these for locale-correct title/description/link instead of showing the
    // English fallback to every non-Vietnamese reader. Reuse blogField() so the
    // feed and /<lang>/blog cannot drift apart.
    const localized = {};
    for (const code of BLOG_LOCALES) {
      const suffix = blogSuffix(code);
      localized[`_title${suffix}`] = blogField(post, code, "title");
      localized[`_description${suffix}`] = (blogField(post, code, "description") || "").replace(/\s+/g, " ").trim();
      localized[`_url${suffix}`] = absolute(blogUrl(post.slug, code));
    }
    return {
      position: i + 1,
      slug: post.slug,
      url: viUrl,
      title,
      description: desc,
      date,
      alternate: enUrl,
      ...localized,
    };
  });
  return {
    title: `${env.brand.name} Blog`,
    description: `Guides, tips and tools from ${env.brand.name}.`,
    url: `${base}blog`,
    items,
  };
}
