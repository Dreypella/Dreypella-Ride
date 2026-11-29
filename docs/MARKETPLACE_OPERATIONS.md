# Dreypella Marketplace operations

## Order lifecycle

1. A customer submits a cart. The server reloads every approved product and vendor, calculates the 5% platform fee, validates available stock, snapshots vendor package measurements and delivery address details, and reserves stock in a single Firestore transaction.
2. Each vendor receives a separate fulfilment record under the parent Marketplace order. A vendor can confirm READY or UNAVAILABLE. If any vendor is unavailable, the order is cancelled and reserved stock is restored.
3. Delivery is quoted only after every vendor confirms READY.
4. The customer reviews the product total, 5% platform fee, delivery fee and full order total, then accepts the time-limited quote.
5. The customer pays from the Dreypella wallet. The wallet payment callable checks the server-stored total and accepted quote; client-supplied prices are not authoritative.
6. A delivery job and private six-digit delivery code are created atomically with payment. Direct jobs reserve the selected partner at payment time. Manual jobs wait for an administrator to assign a partner.
7. The partner confirms all vendor pickups, marks the job in transit and completes delivery using the customer's six-digit code.
8. On successful completion, vendor sale proceeds and the delivery partner share are credited with idempotent wallet transaction records. The platform's delivery share is written to the private settlement ledger.

## Direct delivery

Direct delivery uses the assigned partner's latest available GPS position as the route origin. Vendor pickup coordinates come from private vendor pickup profiles. The customer supplies the delivery destination coordinates during checkout.

The route planner uses nearest-neighbour ordering followed by a 2-opt improvement pass, then requests an actual driving route from OSRM. It returns road distance and estimated duration. The pickup sequence is stored on the delivery job and shown to the assigned partner.

Automatic direct pricing requires all of the following:

- Every product line has vendor-entered package weight, length, width and height.
- The destination has valid latitude and longitude.
- Every vendor pickup profile has validated address and coordinates.
- The selected Walker, Rider or Driver is active, online, available and has fresh GPS.
- Delivery pricing and carrying-capacity configuration is complete.
- The road-route provider returns a valid route.

If any prerequisite is missing, the direct quote fails closed. Administrators can issue a documented MANUAL quote instead. The system does not infer a zero fee or invent a route price.

## Administrator delivery pricing

Configure these values in Admin → Delivery Pricing:

- Base delivery fare and price per kilometre.
- Walker, Rider and Vehicle delivery-method percentage adjustments.
- Minimum and maximum delivery fees.
- Medium and large package fees and their volume thresholds in cm³.
- Extra weight fee per kg.
- Maximum carrying weight for Walker, Rider and Driver.
- Partner and platform revenue percentages. They must total exactly 100%.

The default business split is 65% partner / 35% platform. Admin configuration is snapshotted into each delivery quote so a later pricing edit does not retroactively change an existing order's settlement.

The Marketplace product platform fee remains 5% of vendor product price and is separate from delivery-fee revenue.

## Hub fulfilment

Administrators can register approved hubs with address, coordinates, weight capacity and volume capacity in Admin → Marketplace Hubs. A HUB quote requires an approved hub, valid vendor package measurements, and an explicit vendor-to-hub first-mile plan.

For each hub order, the administrator records:
- Who is responsible for moving parcels from vendors to the hub: VENDOR, DREYPELLA or THIRD_PARTY.
- Who pays the confirmed first-mile cost: CUSTOMER, VENDOR or DREYPELLA.
- A positive first-mile cost and operational notes. The system never assumes vendor-to-hub transport is free.
- The confirmed final-mile delivery arrangement and total customer delivery fee.

After customer payment, the job waits in AWAITING_HUB_INTAKE. An administrator must physically confirm that all parcels have arrived and been checked at the approved hub before the final-mile delivery partner can be assigned. The assigned partner receives the hub pickup address, not the vendors' private pickup addresses.

HUB final-mile routing and fee calculation remain manual. The system records first-mile cost allocation separately from the final-mile 65/35 partner/platform split. First-mile payouts/reimbursements require manual settlement; they are recorded in the delivery settlement ledger and are not silently paid as partner earnings.

## Payments

Marketplace customers currently pay using the Dreypella wallet. The existing wallet-funding flow uses Paystack where the Paystack secret key is configured. A wallet payment creates the Marketplace delivery job only after the backend verifies the accepted order total and quote.

Paystack is not currently wired as a direct Marketplace checkout method. No payment provider is considered live until credentials are configured and an end-to-end payment verification test succeeds.

## Inventory expiry

The scheduled `expireStaleMarketplaceOrders` function runs every 30 minutes. It cancels stale unpaid orders, cancels outstanding vendor fulfilments and restores reserved stock. Paid orders are never expired by this task.

## Operational security

- Marketplace order, fulfilment, delivery job, payment attempt, OTP and settlement writes are server-controlled.
- Vendor pickup details are private and are copied to a delivery job only when a partner is assigned.
- The customer can retrieve their own delivery code through an authenticated callable; the secret document is never readable from the client.
- Administrators can refund an eligible paid, not-yet-collected Marketplace order to the customer's Dreypella wallet. Refunds restore reserved stock, cancel the delivery job, release the assigned partner when safe, and create a private audit record.
- Automatic refunds are blocked once a partner has collected parcels, the delivery is in transit, or the order is delivered. Paystack-funded wallet top-ups are not the same as a direct Marketplace Paystack payment; Marketplace order refunds return to the Dreypella wallet.
- Delivery completion has a five-attempt code limit and is idempotent for vendor/partner earnings.
- Vendor suspension/rejection deactivates currently published products.
- Direct route origin and package measurements are validated again before payment/assignment.

## Deployment gates

Before production deployment, run the GitHub Actions Marketplace and Functions Checks workflow, then test against Firebase Emulator Suite:

- Customer checkout with single- and multi-vendor carts.
- Concurrent checkout stock reservation and stock restoration.
- Vendor READY/UNAVAILABLE transitions.
- Direct route quote, partner GPS movement, quote expiry and manual fallback.
- Wallet insufficient balance, duplicate reference and successful payment.
- Manual partner assignment and direct partner reservation.
- Incorrect and correct delivery codes, five-attempt lockout and repeat completion.
- Vendor and partner wallet settlement and platform delivery ledger.
- Firestore rules for customer, vendor, partner and administrator roles.

Firebase Functions, Firestore rules and indexes must be deployed together. Deployment is not performed by this branch.
