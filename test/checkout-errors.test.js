import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Two buyer-reported checkout defects (2026-12-09):
//  1. "Continue to payment" showed the raw-red SyntaxError
//     "Unexpected token '<', \"<!doctype \"... is not valid JSON" — the API
//     answer was the edge's HTML error page while an origin was down or
//     deploying, and res.json() threw it straight into the toast.
//  2. The form closed while the buyer was copying text / pressing keys in a
//     field — a drag-release outside the dialog clicks the backdrop, and
//     Escape inside an input discarded the whole form.
// The server side already answers JSON for API errors (app.js handler), so
// the fix is client-side: never parse blind, never let a stray press throw
// away a half-filled form.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => readFile(path.join(root, name), 'utf8');

test('checkout: phản hồi không phải JSON hiện lỗi thân thiện, không lộ SyntaxError thô', async () => {
  const checkout = await read('public/checkout.js');
  const submit = checkout.slice(checkout.indexOf('async function submitCheckout('), checkout.indexOf('const channelCard'));
  assert.match(submit, /const json = await res\.json\(\)\.catch\(\(\) => null\);/,
    'submitCheckout phải parse JSON có phòng thủ');
  assert.match(submit, /if \(!json\) throw Error\(T\('cart\.errNetwork'\)\);/,
    'body không phải JSON = coi như rớt mạng, báo bằng khóa dịch sẵn có');
  assert.ok(!submit.includes('await res.json();'), 'không còn parse trần trong submitCheckout');

  const check = checkout.slice(checkout.indexOf('async function checkOrder('), checkout.indexOf('async function downloadOrder('));
  assert.match(check, /const data = await res\.json\(\)\.catch\(\(\) => null\);/,
    'checkOrder cũng phải parse có phòng thủ');
  assert.match(check, /if \(!data\) throw Error\(T\('order\.errOffline'\)\);/);
});

test('modal: Escape trong ô nhập không đóng form, và click backdrop cần nhấn bắt đầu ở backdrop', async () => {
  const app = await read('public/app.js');
  const esc = app.slice(app.indexOf("document.addEventListener('keydown'"));
  assert.match(esc, /t\.tagName === 'INPUT'/, 'Escape trong INPUT không được đóng modal');
  assert.match(esc, /t\.tagName === 'TEXTAREA'/, 'Escape trong TEXTAREA không được đóng modal');
  assert.match(app, /modal\.addEventListener\('pointerdown'/, 'backdrop close phải theo dõi nơi bắt đầu nhấn');
  assert.match(app, /backdropPressStarted && e\.target === modal/, 'chỉ đóng khi nhấn và thả đều ở backdrop');
});
