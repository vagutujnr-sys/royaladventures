import bikes from "@/assets/bikes.jpeg";
import cooler from "@/assets/Gemini_Generated_Image_a81b641a218a6200 (1).jpeg";
import ocean from "@/assets/royal-ocean-hero.jpg";
import paddleboard from "@/assets/Gemini_Generated_Image_a81b641a218a6200 (2).jpeg";
import kayak from "@/assets/kayaking.jpg";
import chairs from "@/assets/umbrella and beach chairs.jpeg";
import snorkel from "@/assets/snorkel gear.jpeg";
import jetSki from "@/assets/jetski.jpeg";
import boat from "@/assets/boat.jpeg";

export type GearItem = {
  id: string;
  title: string;
  description: string;
  image: string;
  label: string;
  dailyRateUsd: number | null;
  comingSoon: boolean;
};

export const fallbackGearImages: Record<string, { src: string; label: string }> = {
  "snorkel-gear-sets": {
    src: snorkel,
    label: "Snorkel mask and fins on a Caribbean beach",
  },
  paddleboards: { src: paddleboard, label: "Paddleboards ready for the water" },
  kayaks: { src: kayak, label: "Visitors kayaking together in clear Caribbean water" },
  "beach-chairs": { src: chairs, label: "Beach chairs beneath a beach umbrella" },
  "beach-umbrellas": { src: chairs, label: "A beach umbrella shading a chair" },
  "cooler-floatie-bundles": {
    src: cooler,
    label: "A cooler and floaties on a sandy beach",
  },
  bikes: { src: bikes, label: "Cruiser bikes on a Grand Cayman beach" },
  "sea-scooters": { src: ocean, label: "Clear Caribbean water for sea scooter adventures" },
  "jet-skis": { src: jetSki, label: "A jet ski in clear turquoise water" },
  "fishing-charters": { src: boat, label: "A fishing charter boat on Caribbean water" },
};

function publicGearRows(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw new Error("Gear list is not available.");
  return value.map((row) => {
    if (typeof row !== "object" || row === null || Array.isArray(row)) {
      throw new Error("Gear list contains an invalid item.");
    }
    return row as Record<string, unknown>;
  });
}

export function mapPublicGearItems(
  value: unknown,
  getPublicImageUrl: (imagePath: string) => string,
): GearItem[] {
  return publicGearRows(value).map((row) => {
    const id = row["id"];
    const title = row["name"];
    const description = row["description"];
    const imagePath = row["image_path"];
    const bookable = row["bookable"];
    const rawRate = row["daily_rate_usd"];

    if (
      typeof id !== "string" ||
      typeof title !== "string" ||
      typeof description !== "string" ||
      typeof bookable !== "boolean" ||
      (imagePath !== null && imagePath !== undefined && typeof imagePath !== "string")
    ) {
      throw new Error("Gear list contains an invalid item.");
    }

    const dailyRateUsd = rawRate === null || rawRate === undefined ? null : Number(rawRate);
    if (dailyRateUsd !== null && !Number.isFinite(dailyRateUsd)) {
      throw new Error(`The price for ${title} is invalid.`);
    }

    const fallbackImage = fallbackGearImages[id];
    const image = imagePath ? getPublicImageUrl(imagePath) : (fallbackImage?.src ?? "");
    const label = description || fallbackImage?.label || title;

    return { id, title, description, image, label, dailyRateUsd, comingSoon: !bookable };
  });
}

export const faqs = [
  {
    question: "What can I rent?",
    answer:
      "Choose from snorkel gear, paddleboards, kayaks, beach chairs and umbrellas, coolers, and floaties. Ask us about boat options and current availability.",
  },
  {
    question: "Where do you deliver?",
    answer:
      "We serve Grand Cayman, with delivery to resorts and condos or pickup options. Get in touch to confirm arrangements for your stay.",
  },
  {
    question: "How do I arrange a rental?",
    answer:
      "Choose the equipment you need, then contact us to confirm availability and delivery or pickup details. Reservation contact information is being added soon.",
  },
];
