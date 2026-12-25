import { createFileRoute } from "@tanstack/react-router";
import { Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { PageHero } from "@/components/page-hero";
import beach from "@/assets/royal-beach-gear.jpg";

const contactEmail = "adventures@royaladventurescayman.com";
const contactPhone = "+1 (345) 323-6689";
const contactPhoneLink = "+13453236689";
const grandCaymanMapUrl =
  "https://www.google.com/maps/search/?api=1&query=Grand+Cayman%2C+Cayman+Islands";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact Us | Royal Adventures Cayman" },
      {
        name: "description",
        content:
          "Contact Royal Adventures Cayman about beach and watersports equipment rentals in Grand Cayman.",
      },
    ],
  }),
  component: ContactPage,
});

function ContactPage() {
  return (
    <>
      <PageHero
        eyebrow="We’re here to help"
        title="Contact Us"
        description="Get in touch with Royal Adventures Cayman about gear, delivery, and boat options."
        image={beach}
      />
      <section className="page-content contact-page-content">
        <div className="container">
          <span className="eyebrow">Let’s plan your island day</span>
          <h2>How can we help?</h2>
          <p>
            Reach out about gear rentals, delivery, or boat options. We’re based in Grand Cayman and
            happy to help plan your day.
          </p>
          <div className="contact-cards">
            <div>
              <MapPin size={24} aria-hidden="true" />
              <h3>Find us</h3>
              <p>Grand Cayman, Cayman Islands</p>
            </div>
            <a href={`mailto:${contactEmail}`}>
              <Mail size={24} aria-hidden="true" />
              <h3>Email</h3>
              <span>{contactEmail}</span>
            </a>
            <a href={`tel:${contactPhoneLink}`}>
              <Phone size={24} aria-hidden="true" />
              <h3>Call us</h3>
              <span>{contactPhone}</span>
            </a>
            <a href={`https://wa.me/${contactPhoneLink.slice(1)}`} target="_blank" rel="noreferrer">
              <MessageCircle size={24} aria-hidden="true" />
              <h3>WhatsApp</h3>
              <span>{contactPhone}</span>
            </a>
          </div>
          <section className="contact-map-panel" aria-labelledby="contact-map-title">
            <div className="contact-map-heading">
              <h3 id="contact-map-title">Find us on Grand Cayman</h3>
              <p>The map is centered on Grand Cayman; it does not mark a street address.</p>
            </div>
            <div className="contact-map-frame">
              <iframe
                title="Map of Grand Cayman, Cayman Islands"
                src="https://maps.google.com/maps?q=Grand%20Cayman%2C%20Cayman%20Islands&z=10&output=embed"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
              />
            </div>
            <a
              className="contact-map-link"
              href={grandCaymanMapUrl}
              target="_blank"
              rel="noreferrer"
            >
              Open Grand Cayman in Google Maps
            </a>
          </section>
        </div>
      </section>
    </>
  );
}
