const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

const rules = fs.readFileSync(
  path.resolve(__dirname, '../../firestore.rules'),
  'utf8'
);

function sectionBetween(start, end) {
  const startIndex = rules.indexOf(start);
  const endIndex = rules.indexOf(end, startIndex + start.length);
  if (startIndex < 0 || endIndex < 0) {
    throw new Error('Could not locate Firestore rules section: ' + start);
  }
  return rules.slice(startIndex, endIndex);
}

test('users cannot grant themselves administrator privileges', () => {
  const users = sectionBetween('match /users/{userId}', 'match /wallets/{userId}');
  expect(users).toContain('request.resource.data.role in [');
  const allowedRoles = users.slice(users.indexOf('request.resource.data.role in ['), users.indexOf('&& request.resource.data.referralCode'));
  expect(allowedRoles).not.toContain('"ADMIN"');
  expect(allowedRoles).not.toContain('"SUPER_ADMIN"');
  expect(users).toContain('"role"');
  expect(users).toContain('"accountStatus"');
  expect(rules).not.toContain('match /admins/{');
});

test('new wallets can only be created with an allowlisted zero balance', () => {
  const wallets = sectionBetween('match /wallets/{userId}', 'match /referralCodes/{code}');
  expect(wallets).toContain('request.resource.data.keys().hasOnly([');
  for (const field of [
    'availableBalance',
    'pendingBalance',
    'pendingWithdrawal',
    'totalEarnings',
    'totalSpent',
    'withdrawableBalance'
  ]) {
    expect(wallets).toContain('request.resource.data.' + field + ' == 0');
  }
  expect(wallets).toContain('request.resource.data.currency == "NGN"');
  expect(wallets).toContain('allow update, delete: if false;');
});

test('vendors cannot publish their own products in the Marketplace slideshow', () => {
  const products = sectionBetween('match /products/{productId}', 'match /marketplaceOrders/{orderId}');
  const createRule = products.slice(products.indexOf('allow create:'), products.indexOf('allow update:'));
  const updateRule = products.slice(products.indexOf('allow update:'), products.indexOf('allow delete:'));

  expect(createRule).toContain('!request.resource.data.keys().hasAny(["marketplaceSlideEnabled", "marketplaceSlideOrder"])');
  expect(createRule).toContain('get(/databases/$(database)/documents/vendors/$(request.auth.uid)).data.status in ["APPROVED", "ACTIVE"]');
  expect(updateRule).toContain('get(/databases/$(database)/documents/vendors/$(request.auth.uid)).data.status in ["APPROVED", "ACTIVE"]');
  expect(updateRule).not.toContain('"marketplaceSlideEnabled"');
  expect(updateRule).not.toContain('"marketplaceSlideOrder"');
  expect(updateRule).toContain('request.resource.data.status == "PENDING_REVIEW"');
  expect(updateRule).toContain('"description"');
  expect(updateRule).toContain('"imageUrl"');
});
