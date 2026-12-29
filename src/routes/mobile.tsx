import { createFileRoute } from "@tanstack/react-router";
import { ClientAccountDashboard } from "@/components/client-account-dashboard";

export const Route = createFileRoute("/mobile")({
  head: () => ({
    meta: [
      { title: "My Account | Royal Adventures Cayman" },
      {
        name: "description",
        content: "Your bookings, delivery schedule and payment status.",
      },
      { name: "theme-color", content: "#0b2942" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "Adventures Cayman" },
    ],
    links: [
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icon-192.png" },
    ],
  }),
  component: ClientAccountDashboard,
});
