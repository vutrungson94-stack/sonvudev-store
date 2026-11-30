// The product-page FAQ and related cards used to be the two surfaces that kept
// speaking English/Vietnamese under French, German, Japanese and Chinese chrome.
// faqSchema() had a vi/en-only binary, and the related-card renderer printed raw
// catalogue rows. Both are crawler-visible, so a green storefront grid did not
// catch it. These assertions read the rendered page, not the dictionary alone.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderProductPage } from '../src/pages.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const products = JSON.parse(readFileSync(path.join(root, 'data', 'products.json'), 'utf8'));
const product = products.find((item) => item.slug === 'excel-trusted-locations-setup');
const related = products.filter((item) => item.id !== product.id).slice(0, 6);

const frenchPage = () => renderProductPage(product, 'fr', [], related);

test('la FAQ de la fiche produit est en français, pas en anglais ou en vietnamien', () => {
  const html = frenchPage();
  assert.match(html, /Combien de temps ai-je pour payer \?/, 'la question doit être traduite');
  assert.match(html, /Une commande non payée est annulée après 24 heures/, 'la réponse doit être traduite');
  assert.doesNotMatch(html, /How long do I have to pay/, 'pas de repli anglais');
  assert.doesNotMatch(html, /Đơn chưa thanh toán/, 'pas de repli vietnamien');
});

test('la réponse sur les plateformes utilise les prérequis traduits', () => {
  const html = frenchPage();
  assert.match(html, /Sur quelles plateformes fonctionne-t-il \?/);
  assert.match(html, /Windows 10\/11, Microsoft Excel installé/, 'la source Vietnamienne ne doit pas fuir dans la réponse');
});

test('les produits liés portent le nom traduit et le prix affiché de la page', () => {
  const html = frenchPage();
  const cards = (html.match(/<div id="related"[\s\S]*?<\/div>/) || [])[0];
  assert.ok(cards, 'la section produits liés doit être rendue');
  assert.match(cards, /Nettoyage du PC/, 'le nom doit venir de l’asset français');
  assert.doesNotMatch(cards, />PC Cleanup</, 'le nom anglais ne doit pas rester');
  assert.match(cards, /\$3\.81/, 'le prix VND doit être converti comme sur la fiche principale');
  assert.doesNotMatch(cards, /99\.000/, 'le format vietnamien ne doit pas apparaître');
});
