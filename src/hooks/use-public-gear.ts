import { useCallback, useEffect, useState } from "react";
import { mapPublicGearItems, type GearItem } from "@/lib/site-content";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";

export const GEAR_IMAGE_BUCKET = "gear-images";

type PublicGearState = {
  items: GearItem[];
  isLoading: boolean;
  error: string;
};

export function usePublicGear() {
  const [state, setState] = useState<PublicGearState>({
    items: [],
    isLoading: true,
    error: "",
  });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setState({
        items: [],
        isLoading: false,
        error: "Gear is temporarily unavailable. Please try again later.",
      });
      return;
    }

    const client = supabase;
    let active = true;
    async function loadGear() {
      const { data, error } = await client
        .from("gear_catalog")
        .select("id, name, description, image_path, daily_rate_usd, bookable")
        .order("name");
      if (error) throw error;

      const items = mapPublicGearItems(
        data,
        (imagePath) =>
          client.storage.from(GEAR_IMAGE_BUCKET).getPublicUrl(imagePath).data.publicUrl,
      );
      if (active) setState({ items, isLoading: false, error: "" });
    }

    setState((current) => ({ ...current, isLoading: true, error: "" }));
    void loadGear().catch((error: unknown) => {
      if (!active) return;
      const message =
        error instanceof Error ? error.message.replace(/\bSupabase\b/gi, "gear service") : "";
      setState({
        items: [],
        isLoading: false,
        error: message
          ? `Gear could not be loaded: ${message}`
          : "Gear could not be loaded. Please try again.",
      });
    });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);
  return { ...state, refresh };
}
