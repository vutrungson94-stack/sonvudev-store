// Click-to-play facade for guide videos inside blog posts.
//
// The served HTML is a self-hosted thumbnail linking to YouTube, so the page
// loads no third-party frame (and works fully without this script — the link
// just opens YouTube). A click swaps the facade for the youtube-nocookie
// embed, so the reader can watch in the blog; the caption keeps an explicit
// "Watch on YouTube" link for anyone who prefers YouTube itself. CSP allows
// only the two YouTube embed hosts in frame-src (src/app.js).
(function () {
  document.addEventListener('click', (event) => {
    const facade = event.target.closest ? event.target.closest('.blog-video-facade') : null;
    if (!facade) return;
    const figure = facade.closest('.blog-video');
    const id = figure && figure.dataset ? String(figure.dataset.videoId || '') : '';
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(id)) return;
    event.preventDefault();
    const start = parseInt(figure.dataset.videoStart || '0', 10) || 0;
    const iframe = document.createElement('iframe');
    iframe.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id)
      + (start > 0 ? '?start=' + start + '&autoplay=1&rel=0' : '?autoplay=1&rel=0');
    iframe.title = facade.getAttribute('aria-label') || 'YouTube';
    iframe.loading = 'lazy';
    iframe.allow = 'accelerometer; autoplay; encrypted-media; picture-in-picture';
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    facade.replaceWith(iframe);
  });
})();
