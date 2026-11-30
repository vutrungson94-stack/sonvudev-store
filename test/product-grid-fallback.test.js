import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDom, runScript } from './helpers/dom.mjs';

// The homepage ships a server-rendered catalogue. A failed fetch must degrade
// the client refresh, not delete the cards a buyer can already see. These are
// negative controls for the "Failed to load data / empty shop" symptom.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, 'public', p), 'utf8');
const SSR_CARD = '<article class="product-card" data-id="p1"><h3><a href="/product/p1">Sản phẩm A từ server</a></h3><strong>99.000 ₫</strong></article>';

async function boot(productFetch) {
  const ids = ['product-grid', 'product-count', 'product-modal', 'modal-content', 'toast', 'lang-toggle', 'announce', 'why', 'faq'];
  const { document, nodes } = createDom(ids);
  nodes.get('product-grid').innerHTML = SSR_CARD;
  nodes.get('product-count').textContent = '08 sản phẩm';
  const fetch = async (url) => {
    if (String(url).includes('/api/products')) return productFetch();
    if (String(url).includes('/api/checkout/options')) return { ok: true, json: async () => ({ country: 'VN', options: [] }) };
    return { ok: true, json: async () => ({}) };
  };
  const store = {};
  const localStorage = { _v: store, getItem(k) { return this._v[k] ?? null; }, setItem(k, v) { this._v[k] = String(v); }, removeItem(k) { delete this._v[k]; } };
  const ctx = { document, window: {}, fetch, localStorage };
  const i18n = await runScript(read('i18n.js'), ctx);
  const run = await runScript(`${read('order-client.js')}\n${read('app.js')}`, {
    ...ctx,
    window: { ...ctx.window, I18N: i18n.window.I18N },
  });
  return { ...run, nodes, document };
}

test('unexpected end of JSON keeps the server-rendered cards and prices', async () => {
  const run = await boot(async () => ({
    ok: true,
    json: async () => { throw new SyntaxError('Unexpected end of JSON input'); },
  }));
  assert.deepEqual(run.errors, [], `app.js nem loi: ${run.errors.join(' | ')}`);
  const grid = run.nodes.get('product-grid');
  assert.ok(grid.innerHTML.includes('Sản phẩm A từ server'), 'phai giu card SSR');
  assert.ok(grid.innerHTML.includes('99.000 ₫'), 'phai giu gia SSR');
  assert.equal(run.nodes.get('product-count').textContent, '08 sản phẩm', 'bo dem khong doi thanh error text');
  assert.equal(run.document.body.dataset.catalogue, 'degraded', 'trang thai degraded phai thay duoc');
  assert.ok(run.nodes.get('toast').className.includes('show'), 'reader duoc bao nhe bang toast');
});

test('a 502 body also keeps the server-rendered cards', async () => {
  const run = await boot(async () => ({ ok: false, json: async () => ({}) }));
  assert.deepEqual(run.errors, [], `app.js nem loi: ${run.errors.join(' | ')}`);
  assert.ok(run.nodes.get('product-grid').innerHTML.includes('Sản phẩm A từ server'));
  assert.equal(run.document.body.dataset.catalogue, 'degraded');
});

test('a healthy API still refreshes the grid normally', async () => {
  const apiProducts = [{
    id: 'p1', slug: 'p1', name: 'Sản phẩm từ API', shortDescription: 'Mô tả',
    category: 'Công cụ', platform: 'Windows', version: '1.0.0',
    price: 99000, currency: 'VND',
  }];
  const run = await boot(async () => ({ ok: true, json: async () => ({ products: apiProducts }) }));
  assert.deepEqual(run.errors, [], `app.js nem loi: ${run.errors.join(' | ')}`);
  const grid = run.nodes.get('product-grid');
  assert.ok(grid.innerHTML.includes('Sản phẩm từ API'), 'API xanh van render du lieu moi');
  assert.ok(!grid.innerHTML.includes('Sản phẩm A từ server'), 'card SSR cu duoc thay the');
  assert.notEqual(run.document.body.dataset.catalogue, 'degraded');
});
