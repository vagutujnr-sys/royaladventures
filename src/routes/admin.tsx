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
    ],
  }),
  component: AdminDashboard,
});
