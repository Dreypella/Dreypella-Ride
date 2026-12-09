# WhatsApp ordering integration (foundation)

## Current status

This is an integration foundation only. It does not send messages, create delivery bookings, or initialize payments. The routing and quote modules are implemented as reusable backend services, but are not yet wired into an end-to-end customer conversation. Nothing changes the existing WhatsApp Business App / Meta Business Agent setup.

The webhook is deliberately not connected to a live WhatsApp phone number. Do not configure a production Meta webhook until Dreypella has verified that the intended Meta account/provider arrangement supports the existing app and Business Agent without migration or disconnection.

## Cloud Function

The exported Firebase HTTPS function is `whatsappWebhook`.

- `GET`: verifies Meta's webhook challenge using `WHATSAPP_VERIFY_TOKEN`.
- `POST`: validates `X-Hub-Signature-256` against the exact raw request body using `WHATSAPP_APP_SECRET`.
- Valid inbound message events are stored in `whatsappInboundMessages`.
- A hashed provider message ID is used as the document ID so webhook retries are idempotent.
- A minimal conversation record is updated in `whatsappConversations`.
- WhatsApp shared-location messages retain their latitude/longitude and optional label/address for later route calculation.
- No customer message is automatically answered and no order/payment state is changed.

## Required secrets and parameters (not committed)

Configure these only after the non-disruptive Meta connection path is confirmed:

- Secret Manager secret: `WHATSAPP_APP_SECRET` (Meta app secret).
- Firebase parameter: `WHATSAPP_VERIFY_TOKEN` (a long random verification token chosen by Dreypella).
- Secret Manager secret: `GOOGLE_MAPS_API_KEY` (Google Routes API key, restricted to the Routes API and appropriate server-side use).

The function does not yet require or store a WhatsApp access token or phone-number ID because outbound messaging is not implemented. The Google Maps key is bound to the webhook runtime for the upcoming quote workflow; do not deploy until the secret is configured and the route integration is tested.

## Firestore

The webhook writes to `whatsappInboundMessages` and `whatsappConversations`. Review and update Firestore rules before deployment. Server-side Admin SDK writes bypass client rules, but client rules should explicitly deny untrusted clients access to these collections.

Suggested rule posture:

```text
match /whatsappInboundMessages/{messageId} {
  allow read, write: if false;
}
match /whatsappConversations/{phoneHash} {
  allow read, write: if false;
}
```

Do not deploy these rules blindly; merge them into the existing ruleset and verify that no trusted admin workflow depends on client-side access.

## Next implementation stages

1. Validate Firestore rules and add automated webhook tests.
2. Add a conversation state machine and explicit human handoff.
3. Add trusted address-to-coordinate routing and server-side reuse of the existing pricing configuration. Never accept customer-supplied distance or price as authoritative.
4. Add WhatsApp-specific delivery request creation with abuse protection and idempotency. Keep existing authenticated website functions unchanged.
5. Add Paystack checkout and server-side payment verification. A customer message or payment screenshot must never mark an order paid.
6. Add outbound WhatsApp templates/replies only after the coexistence and account constraints are confirmed.
7. Test in a non-production Firebase project before seeking approval for production deployment.

## Important operational safeguards

- No WhatsApp credentials, Paystack keys, or verification tokens belong in source control.
- Never log access tokens, app secrets, payment credentials, or full sensitive customer payloads.
- Keep customer consent, opt-out, retention, and human escalation controls in scope before launch.
- Do not imply a booking, dispatch, payment, or delivery is confirmed until the relevant backend state verifies it.
