import { createFileRoute, redirect } from "@tanstack/react-router";
import { ClientAccountDashboard } from "@/components/client-account-dashboard";

export const Route = createFileRoute("/account")({
  beforeLoad: () => {
    throw redirect({ to: "/mobile" });
  },
  head: () => ({
    meta: [
      { title: "My Account | Royal Adventures Cayman" },
      {
        name: "description",
        content: "View your Royal Adventures Cayman bookings, payment status and rental schedule.",
      },
    ],
  }),
  component: ClientAccountDashboard,
});
