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


test('Delivery creation and pricing are server-authoritative', () => {
  const deliveries = sectionBetween('match /deliveries/{deliveryId}', 'match /rides/{rideId}');
  expect(deliveries).toContain('allow create: if false;');
});

test('Marketplace categories are public to read and administrator-managed', () => {
  const categories = sectionBetween('match /marketplaceCategories/{categoryId}', 'match /marketplaceOrders/{orderId}');
  expect(categories).toContain('allow read: if true;');
  expect(categories).toContain('allow create, update, delete: if isAdmin();');
});

test('administrators can inspect server-written audit logs without client mutation', () => {
  const audit = sectionBetween('match /adminAuditLogs/{logId}', 'match /walletTransactions/{transactionId}');
  expect(audit).toContain('allow read: if isAdmin();');
  expect(audit).toContain('allow create, update, delete: if false;');
});

test('Marketplace order creation and fulfilment transitions are server-authoritative', () => {
  const orders = sectionBetween('match /marketplaceOrders/{orderId}', 'match /walletFundings/{fundingId}');
  expect(orders).toContain('allow create: if false;');
  expect(orders).toContain('allow update, delete: if isAdmin();');
  expect(orders).not.toMatch(/allow update:\s*if isSignedIn\(\)/);
});

test('self-service profile updates cannot change referral or identity controls', () => {
  const users = sectionBetween('match /users/{userId}', 'match /wallets/{userId}');
  expect(users).toContain('affectedKeys().hasOnly([');
  expect(users).toContain('"name", "fullName", "phone", "phoneNumber"');
  expect(users).toContain('request.resource.data.get(\'role\', null) == resource.data.get(\'role\', null)');
});

test('Admin settlement page relies on the same users.role authorization rule', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.resolve(__dirname, '../../admin-vendor-settlements.js'), 'utf8');
  expect(source).toContain('collection("users")');
  expect(source).not.toContain('collection("admins")');
});


test('wallet administration authorizes both Admin and Super Admin roles', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.resolve(__dirname, '../../functions/wallet-functions.js'), 'utf8');
  expect(source).toContain('["ADMIN", "SUPER_ADMIN"].includes(');
});


test('vendor image Storage rules restrict writes to approved vendors and image files', () => {
  const storageRules = fs.readFileSync(path.resolve(__dirname, '../../storage.rules'), 'utf8');
  expect(storageRules).toContain('request.auth.uid == vendorId');
  expect(storageRules).toContain('data.get("role", "") == "VENDOR"');
  expect(storageRules).toContain('data.get("status", "") in ["APPROVED", "ACTIVE"]');
  expect(storageRules).toContain('request.resource.size <= 5 * 1024 * 1024');
  expect(storageRules).toContain('request.resource.contentType.matches("image/(jpeg|png|webp)")');
  expect(storageRules).toContain('allow read: if true;');
});

test('Firebase Hosting does not publish Storage security rules as static assets', () => {
  const config = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../firebase.json'), 'utf8'));
  expect(config.storage.rules).toBe('storage.rules');
  expect(config.hosting.ignore).toContain('storage.rules');
});


test('production Firebase rules deployment requires a separate manual YES confirmation', () => {
  const workflow = fs.readFileSync(path.resolve(__dirname, '../../.github/workflows/deploy-firebase-rules.yml'), 'utf8');
  expect(workflow).toContain('workflow_dispatch:');
  expect(workflow).toContain('confirm_production_rules_deploy');
  expect(workflow).toContain("if: inputs.confirm_production_rules_deploy == 'YES'");
  expect(workflow).toContain('firebase deploy --only firestore:rules,storage');
  expect(workflow).not.toContain('firebase deploy --only functions');
});
