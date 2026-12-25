import { createFileRoute } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { PageHero } from '@/components/page-hero';
import beach from '@/assets/royal-beach-gear.jpg';

export const Route = createFileRoute('/packages')({
  head: () => ({ meta: [
    { title: 'Packages | Royal Adventures Cayman' },
    { name: 'description', content: 'Plan a beach day your way with flexible beach and watersports gear options in Grand Cayman.' },
  ] }),
  component: PackagesPage,
});

function PackagesPage() {
  return (
    <>
      <PageHero
        eyebrow="Your perfect day starts here"
        title="Packages"
        description="Bring together the gear that suits your beach day, your adventure, and your time in Grand Cayman."
        image={beach}
      />
      <section className="page-content package-content">
        <div className="container package-intro">
          <span className="eyebrow">Build your island day</span>
          <h2>Pick your gear. Find your beach.</h2>
          <p>From snorkel sets and paddleboards to chairs, umbrellas, and coolers, explore the equipment and choose what works for your getaway. Rental details and availability can be confirmed with our team.</p>
          <a className="button button-primary" href="/rental-gear">View all rental gear <ArrowRight size={17} /></a>
        </div>
        <div className="container package-highlights">
          <article><h3>Beach essentials</h3><p>Settle in with chairs, umbrellas, coolers, and floaties.</p></article>
          <article><h3>Water adventures</h3><p>Explore snorkel gear, kayaks, and paddleboards.</p></article>
          <article><h3>Island exploring</h3><p>Ask us about bikes, jet skis, and boat options.</p></article>
        </div>
      </section>
    </>
  );
}
