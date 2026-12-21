"use strict";

const BLOCKED_PATTERNS = [
    /\\b(firearms?|guns?|pistols?|rifles?|ammunition|ammo|explosives?|grenades?)\\b/i,
    /\\b(illegal drugs?|cocaine|heroin|methamphetamine|fentanyl|marijuana|cannabis|opioids?)\\b/i,
    /\\b(stolen goods?|counterfeit|fake designer|forged documents?)\\b/i,
    /\\b(human organs?|ivory|rhino horn|protected wildlife)\\b/i
];

const REVIEW_PATTERNS = [
    /\\b(alcohol|beer|wine|spirits|liquor|tobacco|cigarettes?|vapes?|nicotine)\\b/i,
    /\\b(prescription|antibiotics?|controlled medication|medical treatment)\\b/i,
    /\\b(weight loss|cure[s]? cancer|guaranteed cure|miracle cure|100% guaranteed)\\b/i,
    /\\b(adult only|sexual enhancement|investment return|guaranteed profit)\\b/i
];

const REVIEW_CATEGORIES = new Set([
    "MEDICINE", "HEALTH", "SUPPLEMENTS", "ALCOHOL", "TOBACCO",
    "ELECTRONICS", "LUXURY", "FINANCIAL", "ADULT"
]);

function text(value) {
    return String(value ?? "").trim();
}

function classifyMarketplaceProduct(product = {}) {
    const name = text(product.name || product.productName);
    const description = text(product.description);
    const category = text(product.category).toUpperCase().replace(/[\\s-]+/g, "_");
    const combined = name + " " + description + " " + category;
    const reasons = [];

    for (const pattern of BLOCKED_PATTERNS) {
        if (pattern.test(combined)) {
            return { decision: "REJECT", risk: "PROHIBITED", reasons: ["Listing appears to contain a prohibited or illegal item."], policyVersion: "2026-12-21.1" };
        }
    }

    for (const pattern of REVIEW_PATTERNS) {
        if (pattern.test(combined)) reasons.push("Potentially regulated item or unsupported claim requires administrator review.");
    }
    if (REVIEW_CATEGORIES.has(category)) reasons.push("This product category requires specialist administrator review.");
    if (name.length < 3 || name.length > 120) reasons.push("Product name is missing or outside the supported length.");
    if (description.length < 20 || description.length > 1500) reasons.push("Product description is missing or requires clarification.");
    if (!category || category.length > 60) reasons.push("Product category is missing or invalid.");

    const price = Number(product.vendorPrice ?? product.price);
    if (!Number.isFinite(price) || price <= 0 || price > 1000000) reasons.push("Price is invalid or unusually high and needs review.");
    const stock = Number(product.stockQuantity ?? product.stock);
    if (!Number.isInteger(stock) || stock < 0 || stock > 100000) reasons.push("Stock quantity is invalid or requires review.");

    const imageUrl = text(product.imageUrl || product.image);
    if (!/^https:\\/\\//i.test(imageUrl)) reasons.push("A valid HTTPS product image is required before automatic approval.");

    if (reasons.length) {
        return { decision: "REVIEW", risk: "NEEDS_REVIEW", reasons: Array.from(new Set(reasons)), policyVersion: "2026-12-21.1" };
    }

    return { decision: "AUTO_APPROVE", risk: "LOW", reasons: ["Listing passed all automatic content, completeness and pricing checks."], policyVersion: "2026-12-21.1" };
}

module.exports = { classifyMarketplaceProduct };
