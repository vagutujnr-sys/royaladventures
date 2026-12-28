import { useEffect, useRef, useState } from "react";

type PaypalButton = {
  isEligible(): boolean;
  render(container: HTMLElement): Promise<void>;
};

type PaypalSdk = {
  FUNDING: { PAYPAL: string; CARD: string };
  Buttons(options: {
    fundingSource: string;
    style: { layout: "vertical"; shape: "rect" };
    createOrder(): string;
    onApprove(data: { orderID: string }): Promise<void>;
    onError(error: unknown): void;
  }): PaypalButton;
};

declare global {
  interface Window {
    paypal?: PaypalSdk;
  }
}

let sdkLoad: { clientId: string; promise: Promise<PaypalSdk> } | null = null;

function loadPaypalSdk(clientId: string): Promise<PaypalSdk> {
  if (window.paypal) return Promise.resolve(window.paypal);
  if (sdkLoad?.clientId === clientId) return sdkLoad.promise;
  if (sdkLoad) {
    return Promise.reject(new Error("PayPal checkout is already configured for another account."));
  }

  const promise = new Promise<PaypalSdk>((resolve, reject) => {
    const script = document.createElement("script");
    const params = new URLSearchParams({
      "client-id": clientId,
      currency: "USD",
      intent: "capture",
      components: "buttons",
      "enable-funding": "card",
    });
    script.src = `https://www.paypal.com/sdk/js?${params.toString()}`;
    script.async = true;
    script.onload = () => {
      if (window.paypal) {
        resolve(window.paypal);
      } else {
        script.remove();
        reject(new Error("PayPal checkout did not initialize."));
      }
    };
    script.onerror = () => {
      script.remove();
      reject(new Error("PayPal checkout could not be loaded."));
    };
    document.head.append(script);
  });
  sdkLoad = { clientId, promise };
  void promise.catch(() => {
    if (sdkLoad?.promise === promise) sdkLoad = null;
  });
  return promise;
}

type PaypalCheckoutButtonsProps = {
  clientId: string;
  orderId: string;
  onApprove(orderId: string): Promise<void>;
};

export function PaypalCheckoutButtons({
  clientId,
  orderId,
  onApprove,
}: PaypalCheckoutButtonsProps) {
  const paypalButtonContainer = useRef<HTMLDivElement>(null);
  const cardButtonContainer = useRef<HTMLDivElement>(null);
  const onApproveRef = useRef(onApprove);
  const [isLoading, setIsLoading] = useState(true);
  const [reloadCount, setReloadCount] = useState(0);
  const [paypalUnavailable, setPaypalUnavailable] = useState(false);
  const [cardUnavailable, setCardUnavailable] = useState(false);
  const [error, setError] = useState("");

  onApproveRef.current = onApprove;

  useEffect(() => {
    let active = true;
    paypalButtonContainer.current?.replaceChildren();
    cardButtonContainer.current?.replaceChildren();
    setIsLoading(true);
    setPaypalUnavailable(false);
    setCardUnavailable(false);
    setError("");

    void loadPaypalSdk(clientId)
      .then(async (sdk) => {
        if (!active || !paypalButtonContainer.current || !cardButtonContainer.current) return;
        const sharedOptions = {
          style: { layout: "vertical" as const, shape: "rect" as const },
          createOrder: () => orderId,
          onApprove: ({ orderID }: { orderID: string }) => onApproveRef.current(orderID),
          onError: () => {
            if (active) setError("PayPal could not complete checkout. Please try again.");
          },
        };
        const paypalButton = sdk.Buttons({
          ...sharedOptions,
          fundingSource: sdk.FUNDING.PAYPAL,
        });
        if (paypalButton.isEligible()) {
          await paypalButton.render(paypalButtonContainer.current);
        } else {
          setPaypalUnavailable(true);
        }

        if (!active) return;
        const cardButton = sdk.Buttons({
          ...sharedOptions,
          fundingSource: sdk.FUNDING.CARD,
        });
        if (cardButton.isEligible()) {
          await cardButton.render(cardButtonContainer.current);
        } else {
          setCardUnavailable(true);
        }
      })
      .catch(() => {
        if (active) setError("PayPal checkout could not be loaded. Please try again.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [clientId, orderId, reloadCount]);

  return (
    <div className="paypal-checkout-buttons">
      {isLoading && <p role="status">Loading secure PayPal checkout…</p>}
      {error && <p role="alert">{error}</p>}
      {error && (
        <button
          className="button button-outline"
          type="button"
          disabled={isLoading}
          onClick={() => setReloadCount((count) => count + 1)}
        >
          Reload PayPal checkout
        </button>
      )}
      <div ref={paypalButtonContainer} />
      {paypalUnavailable && (
        <p role="alert">PayPal checkout is unavailable for this transaction.</p>
      )}
      <div ref={cardButtonContainer} />
      {!isLoading && cardUnavailable && (
        <p className="paypal-card-unavailable">
          Card payment without a PayPal account may not be available for this transaction.
        </p>
      )}
    </div>
  );
}
