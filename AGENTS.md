## Project guidelines

- Keep the shared coastal theme in `src/styles.css` and site imagery in `src/assets`.
- Keep public routes consistent with the shared layout in `src/components/site-layout.tsx`.
- Treat booking requests as unconfirmed until staff approval or verified payment.
- Keep inventory changes and payment verification on the server; never trust browser-only state for stock reservations.
- Keep payment credentials out of client code and source control.
