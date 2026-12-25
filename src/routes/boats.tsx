import { createFileRoute } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { PageHero } from '@/components/page-hero';
import boat from '@/assets/boat.jpeg';

export const Route = createFileRoute('/boats')({
  head: () => ({ meta: [
    { title: 'Boats | Royal Adventures Cayman' },
    { name: 'description', content: 'Ask Royal Adventures Cayman about boat options for your time on the water in Grand Cayman.' },
  ] }),
  component: BoatsPage,
});

function BoatsPage() {
  return (
    <>
      <PageHero
        eyebrow="More ways to explore"
        title="Boats"
        description="Take in Grand Cayman from the water. Get in touch to ask about boat options and current availability."
        image={boat}
      />
      <section className="page-content">
        <div className="container page-story">
          <div>
            <span className="eyebrow">A day on the water</span>
            <h2>Discover Cayman by boat.</h2>
            <p>Looking for a boat experience during your stay? Contact us to ask about current options and availability. We’ll confirm the details with you.</p>
            <a className="button button-primary" href="/contact">Ask about boats <ArrowRight size={17} /></a>
          </div>
          <img src={boat} alt="A boat anchored in clear turquoise water" loading="lazy" />
        </div>
      </section>
    </>
  );
}
