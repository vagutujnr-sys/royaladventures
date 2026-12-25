import { createFileRoute } from '@tanstack/react-router';
import { Mail, MapPin } from 'lucide-react';
import { PageHero } from '@/components/page-hero';
import beach from '@/assets/royal-beach-gear.jpg';

export const Route = createFileRoute('/contact')({
  head: () => ({ meta: [
    { title: 'Contact Us | Royal Adventures Cayman' },
    { name: 'description', content: 'Contact Royal Adventures Cayman about beach and watersports equipment rentals in Grand Cayman.' },
  ] }),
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
          <p>Tell us what you’re interested in and we’ll confirm the details. Reservation contact information is being added soon.</p>
          <div className="contact-cards">
            <div><MapPin size={24} /><h3>Find us</h3><p>Grand Cayman, Cayman Islands</p></div>
            <div><Mail size={24} /><h3>Email</h3><p>Email details coming soon</p></div>
          </div>
        </div>
      </section>
    </>
  );
}
