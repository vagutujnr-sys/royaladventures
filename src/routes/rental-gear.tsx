import { createFileRoute } from "@tanstack/react-router";
import { PageHero } from "@/components/page-hero";
import { GearBookingView } from "@/components/gear-booking-view";
import beach from "@/assets/royal-beach-gear.jpg";

export const Route = createFileRoute("/rental-gear")({
  head: () => ({
    meta: [
      { title: "Rental Gear | Royal Adventures Cayman" },
      {
        name: "description",
        content:
          "Browse snorkel gear, paddleboards, kayaks, beach essentials, bikes and jet skis, then send a gear request for your Grand Cayman getaway.",
      },
    ],
  }),
  component: RentalGearPage,
});

function RentalGearPage() {
  return (
    <>
      <PageHero
        eyebrow="Find your island gear"
        title="Choose gear for your island day"
        description="Explore the collection, select what you need, and send a request for your dates."
        image={beach}
      />
      <GearBookingView />
    </>
  );
}
