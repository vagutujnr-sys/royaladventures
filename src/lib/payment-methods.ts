export const paymentMethodKeys = ["paypal", "cash", "card_in_person", "bank_transfer"] as const;

export type PaymentMethodKey = (typeof paymentMethodKeys)[number];

export type PaymentMethodSetting = {
  method: PaymentMethodKey;
  displayName: string;
  description: string;
  enabled: boolean;
  sortOrder: number;
  bankName: string;
  accountName: string;
  accountNumber: string;
  branchName: string;
  swiftCode: string;
  bankInstructions: string;
};

function isPaymentMethodKey(value: unknown): value is PaymentMethodKey {
  return typeof value === "string" && paymentMethodKeys.includes(value as PaymentMethodKey);
}

export function mapPaymentMethodSettings(value: unknown): PaymentMethodSetting[] {
  if (!Array.isArray(value)) {
    throw new Error("The booking system returned invalid payment method settings.");
  }

  return value
    .map((entry): PaymentMethodSetting => {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
        throw new Error("The booking system returned an invalid payment method.");
      }

      const row = entry as Record<string, unknown>;
      const sortOrder = Number(row["sort_order"]);
      if (
        !isPaymentMethodKey(row["method"]) ||
        typeof row["display_name"] !== "string" ||
        typeof row["description"] !== "string" ||
        typeof row["enabled"] !== "boolean" ||
        !Number.isInteger(sortOrder) ||
        typeof row["bank_name"] !== "string" ||
        typeof row["account_name"] !== "string" ||
        typeof row["account_number"] !== "string" ||
        typeof row["branch_name"] !== "string" ||
        typeof row["swift_code"] !== "string" ||
        typeof row["bank_instructions"] !== "string"
      ) {
        throw new Error("The booking system returned an invalid payment method.");
      }

      return {
        method: row["method"],
        displayName: row["display_name"],
        description: row["description"],
        enabled: row["enabled"],
        sortOrder,
        bankName: row["bank_name"],
        accountName: row["account_name"],
        accountNumber: row["account_number"],
        branchName: row["branch_name"],
        swiftCode: row["swift_code"],
        bankInstructions: row["bank_instructions"],
      };
    })
    .sort(
      (left, right) => left.sortOrder - right.sortOrder || left.method.localeCompare(right.method),
    );
}
