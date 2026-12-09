# Change plan — split logo: transparent tab icons, opaque search/PWA icons

rev: 2 — cache-bust: head icons now enter the build's asset manifest
(.png/.ico/.svg at public root) and iconLinkMarkup + the webmanifest
render their hrefs through assetUrl(), so a redrawn icon gets a new ?v=
hash instead of hiding behind the 1-year static cache in returning
browsers' tabs (owner screenshot 2026-12-09: tab still showed the opaque
icon after the transparent set deployed). Verified in the packaged
artifact after build.

task: "Give the browser-tab icons their transparent background back while
keeping the icons Google and the PWA launcher composite opaque."

scope:
  - file: scripts/make-logo-assets.mjs (+ regenerated public/icon-16.png,
    public/icon-32.png, public/favicon.ico, public/favicon.svg)
    region: "16/32 + ICO entries back to the transparent scaled mark; SVG
    back to the plain traced path (no rect); 192/512, logo-1024 and
    apple-touch-icon stay opaque tiles"
  - file: test/logo.test.js
    region: "opaque-corner assertions move to the search/PWA set; tab set
    asserted transparent instead (ICO entry decoded and checked)"

why: |
  Owner screenshot 2026-12-09: in the browser tab strip the neighbouring
  sites' favicons sit transparent on the tab colour while SonVuDev now shows
  a white square tile. The opaque change (same day) was aimed at Google's
  search-result icon and knowledge-panel logo, which composite the mark onto
  the search page's own (dark) background — not at the tab, where every
  browser handles transparency natively. Owner decision: split the sets.

risk:
  wrong_behavior: "Google's favicon picker chooses the now-transparent ICO
    for search results and the dark-disc look returns there"
  detection: "after deploy, fetch Google's favicon service
    (www.google.com/s2/favicons?domain=sonvudev.com&sz=128) and inspect the
    corner pixels, exactly like test/logo.test.js does locally; if it comes
    back transparent, the ICO goes opaque again and only svg/png-16/32 stay
    transparent for tabs"
