# Dreypella Ride Payments and Push Notification Setup

This guide covers the external configuration required before the payment and push-notification code can be activated in production.

## Paystack wallet funding and bank verification

The payment callables read `PAYSTACK_SECRET_KEY` from Firebase Secret Manager. The secret is attached to wallet funding, payment verification, bank-directory, bank-account verification, and vendor payout-request functions.

From Termux:

```bash
cd ~/Dreypella-Ride
firebase use dreypella-ride-4
firebase functions:secrets:list --project dreypella-ride-4
```

If `PAYSTACK_SECRET_KEY` is not listed, set it:

```bash
firebase functions:secrets:set PAYSTACK_SECRET_KEY --project dreypella-ride-4
```

Paste the appropriate Paystack secret at the hidden prompt. Never put the secret in source files, GitHub, screenshots, or chat.

Paystack must have the required Nigerian payment channels enabled for the account. Wallet checkout requests card, bank transfer, bank, and USSD channels; the channels actually shown are controlled by Paystack account eligibility.

## Vendor payout requests

1. A vendor opens the Vendor Wallet page.
2. The bank list is loaded from Paystack.
3. The vendor selects a bank, enters an account number, and verifies the account name.
4. The vendor requests payout for an eligible pending earning.
5. Admin reviews the request, completes the bank transfer outside Dreypella, and records the transfer reference using the Admin Vendor Settlements page.

A request does not itself send money. An earning is marked paid only after Admin records the completed transfer reference. Declined requests can be submitted again.

## Firebase Cloud Messaging web push

The web client and service worker use the Firebase project's configured Messaging Sender ID. In Firebase Console:

1. Open Project settings.
2. Open Cloud Messaging.
3. Under Web Push certificates, generate a key pair if the project does not already have a default Web Push certificate.
4. Keep the certificate configured on the same Firebase project used by Dreypella Ride.

After the site and Functions are deployed, users sign in, open Notifications, select **Enable push**, and grant browser notification permission. Push notifications are sent to opted-in devices for new Marketplace orders, vendor fulfilment updates, dispatch and delivery progress, ride payment updates, wallet funding, Ambassador referrals, and vendor payout decisions.

## Activation order

1. Merge the reviewed integration into `main`.
2. Confirm `PAYSTACK_SECRET_KEY` exists in Firebase Secret Manager.
3. Confirm the Firebase Cloud Messaging Web Push certificate is configured.
4. Deploy the Functions and Firestore rules after explicit production approval.
5. Test a Paystack test-mode wallet deposit, a vendor bank-account verification and payout request, and push delivery on a real HTTPS browser.

Do not deploy test credentials to production. Never expose secret values in logs or support messages.
