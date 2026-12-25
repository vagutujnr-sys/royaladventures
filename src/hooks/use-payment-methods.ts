import { useCallback, useEffect, useState } from "react";
import { mapPaymentMethodSettings, type PaymentMethodSetting } from "@/lib/payment-methods";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";

type PaymentMethodsState = {
  methods: PaymentMethodSetting[];
  isLoading: boolean;
  error: string;
};

export function usePaymentMethods() {
  const [state, setState] = useState<PaymentMethodsState>({
    methods: [],
    isLoading: true,
    error: "",
  });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setState({
        methods: [],
        isLoading: false,
        error: "Payment options are temporarily unavailable. Please try again later.",
      });
      return;
    }

    let active = true;
    const client = supabase;
    async function loadMethods() {
      const { data, error } = await client
        .from("payment_method_settings")
        .select(
          "method, display_name, description, enabled, sort_order, bank_name, account_name, account_number, branch_name, swift_code, bank_instructions",
        )
        .eq("enabled", true)
        .order("sort_order");
      if (error) throw error;

      const methods = mapPaymentMethodSettings(data);
      if (active) setState({ methods, isLoading: false, error: "" });
    }

    setState((current) => ({ ...current, isLoading: true, error: "" }));
    void loadMethods().catch((error: unknown) => {
      if (!active) return;
      const message =
        error instanceof Error ? error.message.replace(/\bSupabase\b/gi, "booking system") : "";
      setState({
        methods: [],
        isLoading: false,
        error: message
          ? `Payment options could not be loaded: ${message}`
          : "Payment options could not be loaded. Please try again.",
      });
    });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);
  return { ...state, refresh };
}
