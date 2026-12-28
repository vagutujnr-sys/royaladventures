# Royal Adventures Cayman

Website for beach and watersports equipment rentals in Grand Cayman.

## Development

Requires Node.js 22.12 or newer.

```sh
npm install
npm run dev
```

Create a production build with `npm run build`, preview it with `npm run preview`, or run the built Node server with `npm start`.

## Vercel deployment

The production build uses Nitro's Vercel preset when Vercel builds the project, producing `.vercel/output` with server functions and static assets. Set the Vercel Build Command to `npm run build` and remove any custom Output Directory override such as `dist`; do not deploy this app as a static-only Vite site. Local builds continue to use Nitro's Node server output.

## Supabase backend

The Supabase schema and booking/inventory rules are in `supabase/migrations/202612240001_booking_operations.sql`. Run the migrations in order, including `202612250003_gear_catalog_and_images.sql`, `202612250004_paypal_checkout.sql`, `202612250005_payment_method_settings.sql`, `202612260001_allow_bank_transfer_booking.sql`, and `202612270001_paypal_checkout_permissions.sql`, in the Supabase SQL Editor. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the project API settings. These are public client settings; never put the Supabase service-role key or PayPal secrets in `VITE_` variables.

`supabase/seed.sql` contains local-only inventory and sample booking fixtures and is loaded by `supabase db reset`. It uses fictional `.test` customers and leaves all payments pending. Do not run it against production data.

The rental form creates unconfirmed requests through the database RPC when Supabase is configured. `/admin` authenticates with Supabase Auth, verifies the account with `is_admin()`, and loads inventory and bookings from the database. Inventory edits, booking requests, approval, cancellation, pickup/drop-off scheduling, and offline payment recording are persisted through authorized database operations. There is no fixture fallback: the dashboard reports configuration or migration errors instead of showing sample records. Admin approval checks overlapping bookings and stock inside Postgres.

Apply `supabase/migrations/202612250001_initial_admin_setup.sql` after the booking migration. `supabase/migrations/202612250002_admin_delete_pending_booking.sql` adds the admin-only delete action for unpaid booking requests awaiting review. Copy `.env.admin.example` to the ignored `.env.admin.local` file, set the server-only service key, project URL, intended `INITIAL_ADMIN_EMAIL`, and a random one-time `ADMIN_SETUP_TOKEN` (generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`), then open `/admin/setup`. The page sends an invitation for the configured initial admin; the recipient sets their password through the account provider. The service-role key, setup token, and admin email must never use `VITE_` names or be committed. Remove or rotate the setup token after the initial invitation.

Alternatively, create the Auth user in the Supabase Dashboard and run `supabase/admin-access.sql` to grant database admin permissions.

After the migrations are applied and an admin is configured, sign in at `/admin`. PayPal checkout opens in a PayPal popup and marks a booking paid only after the provider's completed capture is checked against the server-calculated USD total. Configure `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, and `PAYPAL_ENVIRONMENT` (`sandbox` or `live`) in `.env.admin.local` for local work, or as server environment variables in production. Keep the client secret server-only. The checkout includes PayPal's card button when card funding is eligible; eligibility and guest card checkout depend on the merchant account, buyer location, and PayPal's settings. Enable card payments/guest checkout in the PayPal business account if PayPal requires it. Use sandbox credentials for local validation; live transactions require PayPal live credentials. A real PayPal transaction cannot be tested until those credentials are configured.

Signed-in administrators can invite additional admin accounts from the dashboard's **Admin Accounts** section. The invitation is sent through Supabase Auth; the recipient sets their own password. The server verifies the caller's access token and admin membership before granting the new account admin access, so `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` must be configured server-side.

The dashboard's **Payment Methods** section controls which configured methods appear at public checkout, their customer-facing labels/instructions, and display order. Bank transfer starts disabled. Enter the bank name, account name, and account number in the dashboard before enabling it; branch, SWIFT/BIC, and extra instructions are optional. These bank details are displayed at checkout and emailed to the customer after their booking request is saved. Bank-transfer bookings stay pending until staff verifies and records the received transfer, then approves the booking.

The public gear list reads `gear_catalog`; inventory descriptions and images are edited through `/admin`. Image uploads use the public `gear-images` bucket, with write access restricted to admins. Inventory, bookings, schedule, and payments lists include search/status filters and six-record pagination.

If the initial invitation was accepted but the password is rejected, use **Forgot password?** on `/admin` to request a Supabase Auth reset link. The reset page redirects to the current site's `/admin` URL, so add your local admin URL (for example `http://127.0.0.1:8080/admin`) and production admin URL to Supabase Auth's allowed redirect URLs.

Daily USD rates are seeded for local development: chairs $15, umbrellas $20, bikes $40, kayaks $80, paddleboards $70, and sea scooters $120. Jet skis and fishing charters are marked not bookable / coming soon. Snorkel sets and coolers remain quote-only until rates are provided.

## Booking email notifications

After a request is saved, a server-side TanStack Start function loads trusted booking details from Supabase and sends branded notifications to the customer and `adventures@royaladventurescayman.com`. It POSTs each email to the PHP mailer in `emailer/api.php`, which uses PHP's `mail()` function with `developers@codemathphp.co.za` as the sender. The browser never calls the mailer directly, and booking details and the mailer token are not put in URL parameters. Notifications are best-effort and do not undo a saved booking or payment. Bank-transfer emails include the current bank details stored in the dashboard.

Deploy `emailer/api.php` on the PHP host at `https://royaladventures.codemathphp.co.za/emailer/api.php`. Configure a random token of at least 32 characters as `PHP_MAILER_TOKEN` in the PHP host's server environment and set the exact same token as `PHP_MAILER_TOKEN` in Vercel. If the PHP host cannot expose environment variables to PHP, create `royaladventures-mailer-token.php` in the document root with the following contents, replacing the placeholder with the same token configured in Vercel. The document-root file takes precedence over environment variables:

```php
<?php
if (!defined('ROYAL_ADVENTURES_MAILER_CONFIG')) {
    http_response_code(404);
    exit;
}
return 'REPLACE_WITH_A_RANDOM_TOKEN_OF_AT_LEAST_32_CHARACTERS';
```

The config filename is ignored by Git, and its PHP guard returns 404 for direct web requests. Set `PHP_MAILER_URL` to the endpoint URL in Vercel as well. For local development, add those variables to the ignored `.env.admin.local` file; `.env.admin.example` shows their names. Generate a token with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` and never commit it. The app also requires server-side `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to load the saved booking and bank-transfer details.

Booking, approval, payment, and cancellation emails run through the same mailer. If a notification fails, check the Vercel function logs for `Booking email notification failed`; the logs include the booking reference, event, recipient type, and error, but never the mailer token. A successful PHP `mail()` result means the host accepted the message for delivery; confirm receipt in the target inbox when testing.
