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

The Supabase schema and booking/inventory rules are in `supabase/migrations/202612240001_booking_operations.sql`. Run the migrations in order, including `202612250003_gear_catalog_and_images.sql`, `202612250004_paypal_checkout.sql`, and `202612250005_payment_method_settings.sql`, in the Supabase SQL Editor. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the project API settings. These are public client settings; never put the Supabase service-role key or PayPal secrets in `VITE_` variables.

`supabase/seed.sql` contains local-only inventory and sample booking fixtures and is loaded by `supabase db reset`. It uses fictional `.test` customers and leaves all payments pending. Do not run it against production data.

The rental form creates unconfirmed requests through the database RPC when Supabase is configured. `/admin` authenticates with Supabase Auth, verifies the account with `is_admin()`, and loads inventory and bookings from the database. Inventory edits, booking requests, approval, cancellation, pickup/drop-off scheduling, and offline payment recording are persisted through authorized database operations. There is no fixture fallback: the dashboard reports configuration or migration errors instead of showing sample records. Admin approval checks overlapping bookings and stock inside Postgres.

Apply `supabase/migrations/202612250001_initial_admin_setup.sql` after the booking migration. `supabase/migrations/202612250002_admin_delete_pending_booking.sql` adds the admin-only delete action for unpaid booking requests awaiting review. Copy `.env.admin.example` to the ignored `.env.admin.local` file, set the server-only service key, project URL, intended `INITIAL_ADMIN_EMAIL`, and a random one-time `ADMIN_SETUP_TOKEN` (generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`), then open `/admin/setup`. The page sends an invitation for the configured initial admin; the recipient sets their password through the account provider. The service-role key, setup token, and admin email must never use `VITE_` names or be committed. Remove or rotate the setup token after the initial invitation.

Alternatively, create the Auth user in the Supabase Dashboard and run `supabase/admin-access.sql` to grant database admin permissions.

After the migrations are applied and an admin is configured, sign in at `/admin`. PayPal checkout creates and captures orders on the server and marks a booking paid only after the provider's completed capture is checked against the server-calculated USD total. Configure `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_ENVIRONMENT` (`sandbox` or `live`), and `PUBLIC_SITE_URL` in `.env.admin.local` for local work, or as server environment variables in production. Keep the client secret server-only. Use sandbox credentials and `http://localhost:8080` for local validation; live transactions require PayPal live credentials and a production site URL. A real PayPal transaction cannot be tested until those credentials are configured.

Signed-in administrators can invite additional admin accounts from the dashboard's **Admin Accounts** section. The invitation is sent through Supabase Auth; the recipient sets their own password. The server verifies the caller's access token and admin membership before granting the new account admin access, so `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` must be configured server-side.

The dashboard's **Payment Methods** section controls which configured methods appear at public checkout, their customer-facing labels/instructions, and display order. Bank transfer starts disabled. Enter the bank name, account name, and account number in the dashboard before enabling it; branch, SWIFT/BIC, and extra instructions are optional. These bank details are displayed at checkout and emailed to the customer after their booking request is saved. Bank-transfer bookings stay pending until staff verifies and records the received transfer, then approves the booking. The email endpoint must be reachable and PHP mail must be configured for the customer email; a web application firewall 406 response prevents delivery.

The public gear list reads `gear_catalog`; inventory descriptions and images are edited through `/admin`. Image uploads use the public `gear-images` bucket, with write access restricted to admins. Inventory, bookings, schedule, and payments lists include search/status filters and six-record pagination.

If the initial invitation was accepted but the password is rejected, use **Forgot password?** on `/admin` to request a Supabase Auth reset link. The reset page redirects to the current site's `/admin` URL, so add your local admin URL (for example `http://127.0.0.1:8080/admin`) and production admin URL to Supabase Auth's allowed redirect URLs.

Daily USD rates are seeded for local development: chairs $15, umbrellas $20, bikes $40, kayaks $80, paddleboards $70, and sea scooters $120. Jet skis and fishing charters are marked not bookable / coming soon. Snorkel sets and coolers remain quote-only until rates are provided.

## Booking email API

After a booking request is stored, checkout sends a best-effort notification to `https://royaladventures.codemathphp.co.za/api.php`. The endpoint sends multipart plain-text and branded HTML emails, with the company logo and booking details, to the customer and `adventures@royaladventurescayman.com`. A notification failure does not undo the saved request or stop PayPal checkout; the customer is told to contact the team if the email could not be delivered. Set `VITE_BOOKING_EMAIL_API_URL` in the deployment environment to override the endpoint. The browser sends JSON as `text/plain` to avoid a cross-origin `OPTIONS` preflight; `emailer/api.php` accepts both `application/json` and `text/plain`.

The email endpoint does not store or confirm reservations or process payments. The operations recipient is fixed in `emailer/api.php`. Configure on the PHP host:

- `ROYAL_ADVENTURES_EMAIL_FROM` with a sender address authorized by the mail host (defaults to `no-reply@royaladventurescayman.com`).
- `ROYAL_ADVENTURES_ALLOWED_ORIGINS` with comma-separated website origins when they differ from the production defaults. Include `http://localhost:8080` for local browser testing.

The host must support PHP 7.4 or newer and have `mail()` configured. Deploy the current `emailer/api.php` after updates. The API accepts the same booking-request JSON and emails requests only; it does not store or confirm reservations or process payments. Requests are limited to five per IP per ten minutes. The hosted route must allow requests through its web application firewall; a ModSecurity 406 response prevents the email notification from reaching PHP.
