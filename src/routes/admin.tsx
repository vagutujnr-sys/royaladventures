import { createFileRoute } from "@tanstack/react-router";
import { AdminDashboard } from "@/components/admin-dashboard";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Team Sign In | Royal Adventures Cayman" },
      {
        name: "description",
        content: "Visual preview of the Royal Adventures Cayman admin dashboard.",
      },
      { name: "theme-color", content: "#0b2942" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "Royal Admin" },
    ],
    links: [
      { rel: "manifest", href: "/admin-manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icon-192.png" },
    ],
  }),
  component: AdminDashboard,
});
