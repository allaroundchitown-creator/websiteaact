# AACT date-hold booking assistant

The floating booking chat runs on the published pages, collects event date, type, package, name and US phone number, then offers either an inquiry or a **24-hour provisional date hold**. It does not take deposits or guarantee a paid event booking. The existing FormSubmit integration is used for non-hold inquiries.

## Activate actual date holds + owner email

The Netlify build automatically deploys `netlify/functions/chat-reservation.mjs`, which saves holds in the site-wide Netlify Blobs store `aact-chat-date-holds` using strongly consistent reads and atomic conditional writes. No outside database is necessary.

In **Netlify → Site configuration → Environment variables**, set:

- `RESEND_API_KEY` = Resend API key with permission to send emails
- `RESEND_FROM_EMAIL` = verified sending address, e.g. `AACT Reservations <bookings@your-verified-domain.com>`
- `AACT_BOOKED_DATES` = optional comma-separated dates already unavailable in the real event calendar, e.g. `2027-04-10,2027-05-15`.

Verify a sending domain in Resend before using its address. Redeploy after adding environment variables. Notifications are sent to `allaroundchitown@gmail.com`. Never put API keys into client JavaScript or GitHub files.

Before credentials are configured, the chat still emails **inquiries** through the website's existing FormSubmit integration, but clearly says that it cannot reserve dates. It cannot silently mark a date reserved.

## Reservation policy and limitations

- Holds last **24 hours**, then the same date becomes available for another chat hold. An actual booking requires your approval/calendar check and payment of the existing $100 deposit. The chat does not charge cards.
- Every successful hold emails owner details (name, phone, event date/type, package and expiration). Failed notification returns an explicit warning to the visitor; the hold remains saved to prevent double booking.
- **Important:** Your historical bookings are not imported. Add confirmed/unavailable dates to `AACT_BOOKED_DATES` immediately. The chat only knows about its own holds plus that exclusion list. Do not advertise instant guaranteed availability until your existing calendar is integrated.
- One hold per date (not per time slot or booth). More precise inventory/timeslots require a subsequent update.
- Holds and contact details are persisted in Netlify Blobs; implement a retention and administrative cancellation workflow before scaling traffic. Existing FormSubmit leads are governed by that provider's storage and privacy practices.
- Set up FormSubmit address verification if the existing email integration has not already been activated.

## Test after deploy

1. Visit `/check-my-date`, open the chatbot, fill in a future event date, package, name and phone.
2. Select “Just send me package info”; verify an email arrives at `allaroundchitown@gmail.com`.
3. With Resend configured, request a 24-hour hold, check the owner email, then request the same date from a second browser. The second request should be blocked.
4. Use `AACT_BOOKED_DATES` to block any dates you have already booked. Never use real customer contact information for tests without consent.

The build script automatically adds `/booking-chat.css` and `/booking-chat.js` to public page HTML in `dist/`; do not manually modify generated pages.
