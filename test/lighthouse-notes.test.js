// Shared test environment; see env-contract.test.js — imported by every test file.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { foreignNote } from '../scripts/lib/lighthouse-notes.mjs';

// Regression test. The inline version did `foreign.map(i => i.url).split("/")`
// — calling String.split on an Array — so any run with third-party unused-JS or
// legacy-JS items threw `TypeError: foreign.map(...).split is not a function`
// and crashed the gate, turning a note into a hard failure. This is a NOTE
// (third-party findings are reported, never failed on), so it must never throw.
test('foreignNote không bao giờ throw, liệt kê URL bên thứ ba', () => {
  const foreign = [{ url: 'https://cdn.example.com/a.js' }, { url: 'https://x.example.com/b.js' }];
  const message = foreignNote('unused JS', foreign);
  assert.equal(message, 'unused JS: 2 mục của bên thứ ba (https://cdn.example.com/a.js, https://x.example.com/b.js) — không phải của site');
});

test('foreignNote an toàn với danh sách rỗng / mục thiếu url', () => {
  assert.doesNotThrow(() => foreignNote('legacy JS', []));
  assert.doesNotThrow(() => foreignNote('legacy JS', [{}, { url: null }]));
  assert.doesNotThrow(() => foreignNote('legacy JS', null));
  assert.ok(foreignNote('legacy JS', null).includes('0 mục của bên thứ ba'));
  // A missing url is not listed; the count still reflects the input length,
  // and the present url is shown.
  const msg = foreignNote('legacy JS', [{ url: null }, { url: 'https://x.example.com/a.js' }]);
  assert.ok(msg.includes('2 mục của bên thứ ba'));
  assert.ok(msg.includes('https://x.example.com/a.js'));
});
