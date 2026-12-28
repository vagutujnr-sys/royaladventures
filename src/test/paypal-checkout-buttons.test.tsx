import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaypalCheckoutButtons } from "@/components/paypal-checkout-buttons";

afterEach(() => {
  cleanup();
  delete window.paypal;
});

describe("PayPal checkout buttons", () => {
  it("renders eligible PayPal and card buttons using the server-created order", async () => {
    const options: Parameters<NonNullable<Window["paypal"]>["Buttons"]>[0][] = [];
    window.paypal = {
      FUNDING: { PAYPAL: "paypal", CARD: "card" },
      Buttons(buttonOptions) {
        options.push(buttonOptions);
        return {
          isEligible: () => true,
          render: async (container) => {
            container.dataset["fundingSource"] = buttonOptions.fundingSource;
          },
        };
      },
    };
    const onApprove = vi.fn().mockResolvedValue(undefined);

    render(
      <PaypalCheckoutButtons
        clientId="public-client-id"
        orderId="ORDER-123"
        onApprove={onApprove}
      />,
    );

    await waitFor(() => expect(options).toHaveLength(2));
    expect(options.map((button) => button["fundingSource"])).toEqual(["paypal", "card"]);
    expect(options.map((button) => button.createOrder())).toEqual(["ORDER-123", "ORDER-123"]);
    const cardButton = options[1];
    expect(cardButton).toBeDefined();
    if (cardButton) await cardButton.onApprove({ orderID: "ORDER-123" });
    expect(onApprove).toHaveBeenCalledWith("ORDER-123");
  });
});
