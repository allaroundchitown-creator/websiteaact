# AACT Square gift certificate delivery

The receiver is deployed with the existing Netlify site. It is disabled until configured. It only processes a completed Square payment after retrieving its current payment and associated order from Square. It requires an exact dedicated gift item match, quantity 1, and matching USD price ($299 or $549). Do not reuse ordinary rental item names or catalog variations. The current website's two Square links remain unchanged.

## Square production setup

1. In Square's Developer Console (https://developer.squareup.com/apps), create or select an application for the authorized AACT Square account. Use Production credentials for live links.
2. In Webhooks > Subscriptions create a subscription at https://allaroundchitown.com/api/square-gift-webhook. Subscribe to payment.created and payment.updated. Save the generated signature key.
3. Copy the production access token into Netlify, not Git or chat. The credentials must allow reading payments and orders for the account receiving these payments.
4. Confirm the two payment links use distinct gift-certificate line items, collect the purchaser's email, charge exactly $299 / $549 USD for one item (no tax, discounts, tips or quantity adjustments unless the business revises the integration to account for them lawfully), and confirm the exact line item names or item variation IDs from Square. Never match by price alone.

## Netlify production Functions environment variables

- SQUARE_ACCESS_TOKEN — the production Square token
- SQUARE_WEBHOOK_SIGNATURE_KEY — the webhook subscription signing key
- SQUARE_GIFT_2H_CATALOG_ID and SQUARE_GIFT_4H_CATALOG_ID — exact distinct Square order line-item catalog variation IDs; preferred when available
- OR SQUARE_GIFT_2H_ITEM_NAME and SQUARE_GIFT_4H_ITEM_NAME — exact, dedicated Square order line-item names (case sensitive; if a catalog ID is configured, it takes precedence)
- RESEND_API_KEY and RESEND_FROM_EMAIL — existing verified Resend sending credentials; confirm configured
- SQUARE_ENVIRONMENT — omit for production; sandbox only for a separate test configuration
- SQUARE_WEBHOOK_URL — optional override if the exact subscription URL differs from the default above

Set these in Project configuration > Environment variables (Functions scope, production context). Redeploy. Do not expose any credentials in front-end code.

## Test and operations

- An unsigned POST must return 403 once configuration is complete. A signed Square sample notification for a non-gift payment must not send a gift.
- Test each gift package end-to-end using an authorized test purchase and your own buyer email, ideally in a separate sandbox using sandbox payment links and configuration; never reuse real customer details for tests. Confirm an email arrives and contains the correct duration and unique code. Confirm the BCC copy reaches booking@allaroundchitown.com. Confirm repeated events do not create another code. Production checkout behavior must be checked before advertising automated delivery.
- The private site-wide Netlify Blobs store **aact-gift-certificates** contains records keyed by payment ID, with code, order ID, duration, email, delivery status and redemption status. Only access it as an authorized site administrator. Do not expose it publicly.
- If Square has no buyer email, the system sends the owner a manual-delivery alert instead of guessing the address. Failed delivery attempts are retried by Square; verify pending records and any late failures manually. Resend API acceptance does not guarantee inbox delivery. Check the Resend dashboard for bounces.
- When a recipient books, verify the code against the stored record, verify the payment is still completed and not refunded, and manually mark the certificate used in your records after confirming the booking. Automated redemption, refunds/chargeback reconciliation and a certificate management dashboard are not included. A refund or dispute must be reconciled manually.
- The website's current manual delivery instructions should remain until end-to-end delivery is confirmed. Then replace them with instructions to check email and forward the certificate. Never advertise automatic delivery before the test passes.
