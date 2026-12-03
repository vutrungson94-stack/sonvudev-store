// The shop's test environment, applied before anything imports src/ — config.js
// reads the environment once at load, so this has to come first.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => readFile(path.join(root, relative), 'utf8');

// The accessibility tree is what a screen reader walks and what an agent walks
// when it reads the page instead of scraping it. Two rules decide whether that
// tree is well formed, and both of them were broken here:
//
//   "region" — every piece of content belongs to a landmark. The announcement
//   bar sits above the header and belongs to none, so it was invisible to
//   anything that navigates by landmark.
//
//   "landmark-complementary-is-top-level" — a complementary landmark (aside)
//   that sits inside another landmark is two regions overlapping. The buy card
//   was an aside inside the banner.
//
// Neither shows in the markup as an error, and neither is caught by a syntax
// check. They are only visible to something that reads the parsed page, which
// is what the checks below do with the source that produces it.
test('mọi nội dung của trang đều nằm trong một landmark', async () => {
  const index = await read(path.join('public', 'index.html'));
  assert.match(index, /<aside class="announcement">/,
    'dải thông báo phải là một landmark (aside) — nội dung ngoài mọi landmark không có ai đọc tới');
  assert.match(index, /<\/aside>/,
    'dải thông báo phải đóng bằng </aside>');
});

test('thẻ mua hàng không phải landmark lồng trong landmark', async () => {
  const pages = await read(path.join('src', 'pages.js'));
  assert.match(pages, /<div class="buy-card" id="mua">/,
    'thẻ mua hàng phải là div — aside lồng trong header là hai vùng chồng lên nhau');
  assert.ok(!/<aside class="buy-card"/.test(pages),
    'thẻ mua hàng không được là aside: nó nằm trong banner, không phải một vùng riêng');
});

// A heading that skips a level is a hole in the outline: the page title is an
// h1, and the cards under it were h3, so the outline went h1 -> h3. axe reports
// it as "heading-order", and an agent that reads the page by its outline never
// hears about the level in between.
//
// The card markup now lives in one helper shared by the index and the homepage
// fallback, so this asserts the rendered outline rather than a source literal.
test('tiêu đề trang danh sách bài viết không bỏ bậc', async () => {
  const { renderBlogIndex, loadBlogPosts } = await import('../src/blog.js');
  const html = renderBlogIndex(loadBlogPosts(), 'vi');
  const cards = [...html.matchAll(/<a class="blog-card"[\s\S]*?<\/a>/g)].map((m) => m[0]);
  assert.ok(cards.length > 0, 'trang danh sách phải render ít nhất một thẻ bài viết');
  for (const card of cards) {
    assert.match(card, /<h2>/, 'tiêu đề thẻ bài viết ở trang danh sách phải là h2 (sau h1 của trang)');
    assert.ok(!/<h3>/.test(card), 'h3 ngay sau h1 của trang là bỏ bậc tiêu đề');
  }
});
