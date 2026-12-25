import { describe, expect, it, vi } from "vitest";
import { mapPublicGearItems } from "@/lib/site-content";

describe("public gear catalog mapping", () => {
  it("uses database content and resolves managed image paths", () => {
    const resolveImage = vi.fn((path: string) => `https://images.example/${path}`);
    const items = mapPublicGearItems(
      [
        {
          id: "kayaks",
          name: "Kayaks",
          description: "Updated kayak description",
          image_path: "kayaks/updated.webp",
          daily_rate_usd: "85.00",
          bookable: true,
        },
        {
          id: "jet-skis",
          name: "Jet skis",
          description: "Coming soon",
          image_path: null,
          daily_rate_usd: null,
          bookable: false,
        },
      ],
      resolveImage,
    );

    expect(items[0]).toMatchObject({
      id: "kayaks",
      title: "Kayaks",
      description: "Updated kayak description",
      image: "https://images.example/kayaks/updated.webp",
      dailyRateUsd: 85,
      comingSoon: false,
    });
    expect(items[1]).toMatchObject({
      title: "Jet skis",
      image: expect.any(String),
      dailyRateUsd: null,
      comingSoon: true,
    });
    expect(resolveImage).toHaveBeenCalledWith("kayaks/updated.webp");
    expect(resolveImage).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed catalog rows rather than hiding catalog errors", () => {
    expect(() => mapPublicGearItems([{ id: "kayaks" }], () => "")).toThrow(
      "Gear list contains an invalid item.",
    );
  });
});
