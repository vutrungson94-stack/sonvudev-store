// Automatic GTest licenses: deterministic payload, calendar expiry, real
// signature. The private key here is a throwaway generated per test - the
// owner's key never leaves its secret store.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { addMonths, featuresFor, gtestItem, isGTestItem, licenseForOrder, licensePayload, mintLicense, planFor, scopeFor, verifyLicense } from '../src/license.js';

const newKey = () => crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = (key, kind) => kind === 'private' ? key.privateKey.export({ type: 'pkcs8', format: 'pem' }) : key.publicKey.export({ type: 'spki', format: 'pem' });

test('addMonths keeps the calendar and clamps the day', () => {
  assert.equal(addMonths('2026-01-31T10:00:00.000Z', 1), '2026-02-28T10:00:00.000Z');
  assert.equal(addMonths('2024-01-31T10:00:00.000Z', 1), '2024-02-29T10:00:00.000Z'); // leap year
  assert.equal(addMonths('2026-11-15T08:30:00.000Z', 12), '2027-11-15T08:30:00.000Z');
  assert.throws(() => addMonths('khong-phai-ngay', 1), /invalid date/);
});

test('plan comes from the line name: 1/3/6/12 months, bare GTest defaults to yearly', () => {
  assert.equal(planFor({ name: 'GTest tháng' }), '1m');
  assert.equal(planFor({ slug: 'gtest-monthly', name: 'GTest' }), '1m');
  assert.equal(planFor({ name: 'GTest 3 tháng' }), '3m');
  assert.equal(planFor({ name: 'GTest 6 months' }), '6m');
  assert.equal(planFor({ name: 'GTest năm' }), '12m');
  assert.equal(planFor({ name: 'GTest' }), '12m');
  assert.equal(planFor({ name: 'GTest 7 tháng' }), '12m'); // 7m không có trong PLANS -> lấy kế hoạch dài nhất
  assert.equal(planFor(null), '12m');
});

test('only GTest order lines count', () => {
  assert.equal(isGTestItem({ name: 'GTest' }), true);
  assert.equal(isGTestItem({ slug: 'gtest-monthly' }), true);
  assert.equal(isGTestItem({ name: 'RAMCleaner Personal' }), false);
  assert.equal(isGTestItem(null), false);
  assert.equal(gtestItem({ items: [{ name: 'RAMCleaner Personal' }, { name: 'GTest' }] }).name, 'GTest');
  assert.equal(gtestItem({ items: [{ name: 'RAMCleaner Personal' }] }), null);
});

test('scope: company plans are not machine-bound, everything else is single', () => {
  assert.equal(scopeFor({ name: 'GTest Company' }), 'company');
  assert.equal(scopeFor({ name: 'GTest Công ty' }), 'company');
  assert.equal(scopeFor({ slug: 'gtest-enterprise' }), 'company');
  assert.equal(scopeFor({ name: 'GTest tháng' }), 'single');
  assert.equal(scopeFor(null), 'single');
});

test('2D license matrix: scope and features are independent axes', () => {
  const key = newKey();
  const publicKeyPem = pem(key, 'public');
  const privateKeyPem = pem(key, 'private');
  const cells = [
    { slug: 'gtest-personal-1m', scope: 'single', features: 'core' },
    { slug: 'gtest-personal-full-1m', scope: 'single', features: 'full' },
    { slug: 'gtest-business-core-1m', scope: 'company', features: 'core' },
    { slug: 'gtest-company-1m', scope: 'company', features: 'full' },
  ];
  for (const cell of cells) {
    const line = { slug: cell.slug, name: 'GTest 1 tháng' };
    assert.equal(scopeFor(line), cell.scope, `${cell.slug} scope`);
    assert.equal(featuresFor(line), cell.features, `${cell.slug} features`);
    const issued = licenseForOrder({ id: 'ord-matrix', paidAt: '2026-12-23T00:00:00.000Z', items: [line] },
      { privateKeyPem });
    assert.equal(issued.scope, cell.scope);
    assert.equal(issued.features, cell.features);
    assert.equal(verifyLicense(issued.key, publicKeyPem).payload.features, cell.features);
  }
  // Explicit claim on the order line wins over slug inference.
  assert.equal(featuresFor({ slug: 'gtest-company-1m', name: 'GTest', licenseFeatures: 'core' }), 'core');
});

test('payload is deterministic and carries order, buyer and expiry', () => {
  const input = { orderId: 'ord-1', customer: 'Khach A', email: 'a@example.com', plan: '3m', issuedUtc: '2026-12-22T00:00:00.000Z' };
  const first = licensePayload(input);
  assert.equal(first, licensePayload(input)); // retry mints the same bytes
  const parsed = JSON.parse(first);
  assert.equal(parsed.orderId, 'ord-1');
  assert.equal(parsed.plan, '3m');
  assert.equal(parsed.expiresUtc, '2027-03-22T00:00:00.000Z');
  assert.notEqual(first, licensePayload({ ...input, orderId: 'ord-2' }));
  assert.throws(() => licensePayload({ ...input, plan: 'weekly' }), /unknown plan/);
  assert.throws(() => licensePayload({ ...input, orderId: '' }), /orderId is required/);
});

test('mint and verify round-trip; tamper and wrong key fail', () => {
  const key = newKey();
  const payload = licensePayload({ orderId: 'ord-9', plan: '12m', issuedUtc: '2026-12-22T00:00:00.000Z' });
  const line = mintLicense(payload, pem(key, 'private'));
  const result = verifyLicense(line, pem(key, 'public'));
  assert.equal(result.valid, true);
  assert.equal(result.payload.orderId, 'ord-9');

  const parts = line.split(' ');
  const other = Buffer.from(payload.replace('ord-9', 'ord-8')).toString('base64');
  assert.equal(verifyLicense(`${parts[0]} ${other} ${parts[2]}`, pem(key, 'public')).valid, false);
  assert.equal(verifyLicense(line, pem(newKey(), 'public')).valid, false);
  assert.equal(verifyLicense('khong-phai-license', pem(key, 'public')).valid, false);
});

test('minting without a key fails closed instead of producing an unsigned license', () => {
  assert.throws(() => mintLicense('{}', ''), /GTEST_LICENSE_PRIVATE_KEY is not set/);
});

test('licenseForOrder only mints for GTest orders and ties the key to the order', () => {
  const key = newKey();
  const privatePem = pem(key, 'private');
  const base = { id: 'ord-42', customerName: 'Khach B', customerEmail: 'b@example.com', paidAt: '2026-12-22T03:00:00.000Z', items: [{ name: 'GTest tháng' }] };
  const issued = licenseForOrder(base, { privateKeyPem: privatePem });
  assert.equal(issued.licenseId, 'ord-42');
  assert.equal(issued.plan, '1m');
  assert.equal(issued.expiresUtc, '2027-01-22T03:00:00.000Z');
  const verified = verifyLicense(issued.key, pem(key, 'public'));
  assert.equal(verified.valid, true);
  assert.equal(verified.payload.orderId, 'ord-42');
  assert.equal(verified.payload.customer, 'Khach B');

  // Same order again -> same signed payload (re-issue is equivalent).
  const again = licenseForOrder(base, { privateKeyPem: privatePem });
  const payloadOf = (line) => Buffer.from(line.split(' ')[1], 'base64').toString('utf8');
  assert.equal(payloadOf(again.key), payloadOf(issued.key));

  assert.equal(licenseForOrder({ ...base, items: [{ name: 'RAMCleaner Personal' }] }, { privateKeyPem: privatePem }), null);
  assert.equal(licenseForOrder(null, { privateKeyPem: privatePem }), null);
});
