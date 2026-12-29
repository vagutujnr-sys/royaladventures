import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { HeroBookingActions } from "@/components/hero-booking-actions";

afterEach(() => {
  cleanup();
});

describe("hero booking actions", () => {
  it("opens a contact dialog with the website's phone, email and WhatsApp links", () => {
    render(<HeroBookingActions />);

    expect(screen.getByRole("link", { name: /browse rentals/i })).toHaveAttribute(
      "href",
      "/rental-gear",
    );
    expect(
      screen.getByRole("link", { name: /browse rentals/i }).querySelector("svg"),
    ).toHaveAttribute("aria-hidden", "true");

    fireEvent.click(screen.getByRole("button", { name: "Get In Touch" }));

    expect(screen.getByRole("dialog", { name: "Let’s get you geared up." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /call us/i })).toHaveAttribute(
      "href",
      "tel:+13453236689",
    );
    expect(screen.getByRole("link", { name: /email us/i })).toHaveAttribute(
      "href",
      "mailto:adventures@royaladventurescayman.com",
    );
    expect(screen.getByRole("link", { name: /chat with us on whatsapp/i })).toHaveAttribute(
      "href",
      "https://wa.me/13453236689?text=Hi%20Royal%20Adventures%20Cayman%2C%20I%20would%20like%20help%20booking%20gear.",
    );
  });
});
