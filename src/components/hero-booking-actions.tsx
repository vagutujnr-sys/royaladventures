import { useState } from "react";
import { Bike, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { bookingWhatsappUrl, contactDetails } from "@/lib/contact-details";

export function HeroBookingActions() {
  const [contactOpen, setContactOpen] = useState(false);

  return (
    <>
      <div className="hero-actions">
        <button
          className="button button-primary"
          type="button"
          aria-haspopup="dialog"
          aria-expanded={contactOpen}
          onClick={() => setContactOpen(true)}
        >
          Get In Touch
        </button>
        <a className="button button-light-outline" href="/rental-gear">
          <Bike size={18} aria-hidden="true" />
          Browse Rentals
        </a>
      </div>

      <Dialog open={contactOpen} onOpenChange={setContactOpen}>
        <DialogContent className="hero-contact-dialog">
          <DialogHeader className="hero-contact-header">
            <span className="eyebrow">Royal Adventures Cayman</span>
            <DialogTitle className="hero-contact-title">Let’s get you geared up.</DialogTitle>
            <DialogDescription className="hero-contact-description">
              Contact our Grand Cayman team to plan your rental or ask a question.
            </DialogDescription>
          </DialogHeader>

          <div className="hero-contact-methods">
            <a className="hero-contact-method" href={`tel:${contactDetails.phoneLink}`}>
              <span className="hero-contact-icon">
                <Phone size={19} aria-hidden="true" />
              </span>
              <span>
                <span className="hero-contact-label">Call us</span>
                <span className="hero-contact-value">{contactDetails.phone}</span>
              </span>
            </a>
            <a className="hero-contact-method" href={`mailto:${contactDetails.email}`}>
              <span className="hero-contact-icon">
                <Mail size={19} aria-hidden="true" />
              </span>
              <span>
                <span className="hero-contact-label">Email us</span>
                <span className="hero-contact-value">{contactDetails.email}</span>
              </span>
            </a>
          </div>

          <p className="hero-contact-location">
            <MapPin size={17} aria-hidden="true" />
            {contactDetails.location}
          </p>

          <a
            className="button hero-whatsapp-button"
            href={bookingWhatsappUrl}
            target="_blank"
            rel="noreferrer"
          >
            <MessageCircle size={20} aria-hidden="true" />
            Chat with us on WhatsApp
          </a>
        </DialogContent>
      </Dialog>
    </>
  );
}
