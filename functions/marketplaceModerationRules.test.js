"use strict";

const assert = require("node:assert/strict");
const { classifyMarketplaceProduct } = require("./marketplaceModerationRules");

const safe = {
    name: "Handmade cotton tote bag",
    description: "Durable handmade cotton tote bag suitable for daily shopping and carrying personal items.",
    category: "Fashion",
    vendorPrice: 8500,
    stockQuantity: 12,
    imageUrl: "https://firebasestorage.googleapis.com/v0/b/example/o/tote.jpg"
};

assert.equal(classifyMarketplaceProduct(safe).decision, "AUTO_APPROVE");
assert.equal(classifyMarketplaceProduct({ ...safe, name: "Rifle ammunition" }).decision, "REJECT");
assert.equal(classifyMarketplaceProduct({ ...safe, category: "Medicine" }).decision, "REVIEW");
assert.equal(classifyMarketplaceProduct({ ...safe, description: "Nice item" }).decision, "REVIEW");
assert.equal(classifyMarketplaceProduct({ ...safe, imageUrl: "http://example.com/item.jpg" }).decision, "REVIEW");
assert.equal(classifyMarketplaceProduct({ ...safe, vendorPrice: 0 }).decision, "REVIEW");
console.log("PASS: Marketplace moderation auto-approval, prohibited listing rejection and human-review routing");
