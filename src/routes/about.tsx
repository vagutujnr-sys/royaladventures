import { createFileRoute } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { PageHero } from '@/components/page-hero';
import beach from '@/assets/royal-beach-gear.jpg';
import sunset from '@/assets/royal-sunset.jpg';

export const Route = createFileRoute('/about')({
  head: () => ({ meta: [
    { title: 'About Us | Royal Adventures Cayman' },
    { name: 'description', content: 'Learn how Royal Adventures Cayman makes beach and watersports gear rentals easy in Grand Cayman.' },
  ] }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <>
      <PageHero
        eyebrow="Explore. Discover. Adventure."
        title="About Royal Adventures"
        description="We make it easier to enjoy Grand Cayman, with beach and watersports gear ready for your island stay."
        image={sunset}
      />
      <section className="page-content">
        <div className="container page-story">
          <div>
            <span className="eyebrow">Your island escape, made easier</span>
            <h2>Your beach day. Your gear. Your way.</h2>
            <p>Royal Adventures Cayman makes beach and watersports equipment hiring effortless, so you can make the most of Grand Cayman’s world-famous waters.</p>
            <p>From snorkel kits to paddleboards, we deliver the gear. You make the memories.</p>
            <a className="button button-primary" href="/explore-cayman">Explore Cayman <ArrowRight size={17} /></a>
          </div>
          <img src={beach} alt="Paddleboards ready for a day on a white sand Caribbean beach" loading="lazy" />
        </div>
      </section>
    </>
  );
}
