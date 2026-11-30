// Two regressions from the same review pass:
//  - the product page's AI summary was binary vi/en, so a French reader got an
//    English paragraph under French chrome;
//  - the blog card grid kept three columns on a phone and the titles broke into
//    unreadable narrow stacks.
// Both are crawler/reader-visible and neither was covered by the storefront grid
// tests, so they are pinned here against the rendered page and the CSS source.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderProductPage } from '../src/pages.js';
import { LOCALE_CODES } from '../src/i18n-registry.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => readFileSync(path.join(root, relative), 'utf8');
const products = JSON.parse(read(path.join('data', 'products.json')));
const product = products.find((item) => item.slug === 'excel-trusted-locations-setup');

test('la fiche produit française affiche le résumé IA en français', () => {
  const html = renderProductPage(product, 'fr');
  assert.match(html, /Un utilitaire qui ajoute les dossiers choisis/, 'le résumé doit venir de la locale livrée');
  assert.doesNotMatch(html, /A utility that adds the folders you choose/, 'pas de repli anglais');
  assert.doesNotMatch(html, /Tiện ích thêm thư mục bạn chọn/, 'pas de repli vietnamien');
});

test('chaque produit possède un résumé IA dans toutes les langues livrées', () => {
  const summaries = JSON.parse(read(path.join('src', 'ai-summaries.json')));
  for (const [slug, entry] of Object.entries(summaries)) {
    for (const lang of LOCALE_CODES) {
      assert.equal(typeof entry[lang], 'string', `${slug} doit avoir un résumé ${lang}`);
      assert.ok(entry[lang].trim().length > 40, `${slug}/${lang} : résumé trop court`);
    }
  }
});

test('les cartes d’articles passent à une colonne sur téléphone', () => {
  const css = read(path.join('public', 'styles.css'));
  const mobile = /@media\s*\(max-width:\s*700px\)\s*\{\.blog-cards\{grid-template-columns:1fr\}\}/;
  assert.match(css, mobile, 'la grille de trois colonnes doit devenir une colonne sous 700px');
});
