// The stylesheet, inlined.
//
// Why it is inlined: Lighthouse reports `/styles.min.css` as a render-blocking
// request, and the saving it estimates (70-150 ms on a slow link) is the time
// the browser spends waiting for a file before it can paint anything.
//
// The obvious alternative — a small critical CSS plus the rest loaded in
// parallel — was implemented and measured, and rejected: the layout shift became
// unstable (0.02 in one run, 0.22 in the next) because the full stylesheet
// arrived after the first paint and moved things. The numbers are in
// docs/EXPERIMENT-ROLLOUT-PLAYBOOK.md.
//
// So the whole stylesheet goes in the head instead. There is then no
// render-blocking request at all, and nothing arrives late to shift the page:
// the first paint is the final layout.
//
// What it costs: the CSS is 16.3 KB gzipped, and it is part of the HTML, which
// the browser caches for five minutes (the pages carry prices, so the HTML
// cannot be cached for a year). A visitor who browses for ten minutes downloads
// it twice. What it saves: one round trip on every first paint, and the
// render-blocking finding itself.
//
// The file on disk is still the source of truth and is still built by
// scripts/minify-css.mjs. This module only reads the built file and puts it in
// the page.
//
// The @font-face data URIs inside that file are swapped for the external
// /fonts/*.woff2 files (the same mapping scripts/subset-blog-css.mjs applies
// to the blog subset) and preloaded below. Inlined, the base64 fonts add
// ~65 KB to every HTML page — paid on every navigation, cache or not — while
// as files they download once and sit in the year-long asset cache. The swap
// is why this module reads the fonts directory at all; with no fonts on disk
// it keeps the data URIs and emits no preloads.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "public");

const read = (file) => {
  try {
    return readFileSync(path.join(publicDir, file), "utf8").trim();
  } catch {
    // No built stylesheet (a checkout that has not run the build). The page then
    // keeps its stylesheet link, which is slower but correct.
    return "";
  }
};

const css = read("styles.min.css");

let externalCss = css;
let fontPreloads = "";
try {
  const fontsDir = path.join(publicDir, "fonts");
  let manifest = {};
  try { manifest = JSON.parse(readFileSync(path.join(publicDir, "asset-manifest.json"), "utf8")); } catch { /* unbuilt checkout: unversioned URLs */ }
  const versioned = (file) => {
    const v = manifest[`/fonts/${file}`];
    return `/fonts/${file}${v ? `?v=${v}` : ""}`;
  };
  const used = [];
  for (const file of readdirSync(fontsDir).filter((f) => f.endsWith(".woff2"))) {
    const dataUri = `url('data:font/woff2;base64,${readFileSync(path.join(fontsDir, file)).toString("base64")}')`;
    if (css.includes(dataUri)) {
      externalCss = externalCss.split(dataUri).join(`url('${versioned(file)}')`);
      used.push(file);
    }
  }
  const order = ["be-vietnam-pro-latin.woff2", "be-vietnam-pro-vietnamese.woff2", "space-grotesk-latin.woff2", "space-grotesk-vietnamese.woff2"];
  fontPreloads = order
    .filter((file) => used.includes(file))
    .map((file) => `<link rel="preload" as="font" type="font/woff2" href="${versioned(file)}" crossorigin>`)
    .join("\n");
} catch {
  externalCss = css;
  fontPreloads = "";
}
// Blog pages use a fifth of the storefront stylesheet; scripts/subset-blog-css.mjs
// generates the filtered copy from the same public/styles.css. If the build has
// not produced it, fall back to the full sheet rather than shipping an unstyled
// page.
const blogCss = read("blog.min.css");

// The jump controls (public/view-nav.js) ride on every HTML page: the script
// hides itself when the page fits in one view, so including it everywhere is
// the only rule needed. Injected here because this function is the one place
// every rendered page passes through (home, product, blog, static, 404).
const viewNavTag = () => {
  let version = "";
  try {
    const manifest = JSON.parse(readFileSync(path.join(publicDir, "asset-manifest.json"), "utf8"));
    if (manifest["/view-nav.js"]) version = `?v=${manifest["/view-nav.js"]}`;
  } catch { /* unbuilt checkout: unversioned URL */ }
  return `<script defer src="/view-nav.js${version}"></script>`;
};

const replaceLink = (html, text, preloads = "") => {
  const withStyles = text
    ? html.replace(
      /<link rel="stylesheet" href="\/styles\.min\.css[^"]*">/g,
      `${preloads}<style id="site-styles">${text}</style>`,
    )
    : html;
  return withStyles.includes("</body>")
    ? withStyles.replace("</body>", `${viewNavTag()}</body>`)
    : withStyles;
};

/**
 * Replaces the stylesheet link with the stylesheet itself.
 *
 * @param {string} html the rendered page
 * @returns {string}
 */
export const inlineStyles = (html) => replaceLink(html, externalCss, fontPreloads);

/**
 * The same inline stylesheet, filtered to the rules blog pages use.
 *
 * @param {string} html the rendered page
 * @returns {string}
 */
export const inlineBlogStyles = (html) => replaceLink(html, blogCss || css);
