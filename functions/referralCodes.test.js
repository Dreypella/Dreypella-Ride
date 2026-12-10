"use strict";

const assert = require("node:assert/strict");
const { createReferralCode } = require("./referralCodes");

assert.equal(createReferralCode("user-123"), "DRPUSER-123");
assert.equal(createReferralCode("abcXYZ"), "DRPABCXYZ");
assert.equal(createReferralCode("user-123"), createReferralCode("user-123"));

console.log("Referral code generation tests passed.");
