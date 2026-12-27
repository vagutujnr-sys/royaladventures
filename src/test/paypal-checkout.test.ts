import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: (handler: (...args: never[]) => unknown) => handler,
  createServerFn: () => ({
    validator: () => ({
      handler: (handler: (input: { data: Record<string, unknown> }) => Promise<unknown>) => handler,
    }),
  }),
}));

import { createPaypalOrder } from "@/lib/paypal-checkout";

beforeEach(() => {
  vi.stubEnv("PAYPAL_CLIENT_ID", "");
  vi.stubEnv("PAYPAL_CLIENT_SECRET", "");
  vi.stubEnv("PUBLIC_SITE_URL", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("createPaypalOrder configuration", () => {
  it("reports missing server settings before attempting online checkout", async () => {
    await expect(
      createPaypalOrder({
        data: {
          bookingReference: "RA-2A304CEF",
          checkoutToken: "a".repeat(64),
        },
      }),
    ).rejects.toThrow(
      "PayPal checkout is not configured on the server. Missing: PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PUBLIC_SITE_URL.",
    );
  });
});
