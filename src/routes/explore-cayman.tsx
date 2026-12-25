import { createFileRoute } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { PageHero } from '@/components/page-hero';
import kayaking from '@/assets/kayaking.jpg';
import beach from '@/assets/royal-beach-gear.jpg';

export const Route = createFileRoute('/explore-cayman')({
  head: () => ({ meta: [
    { title: 'Explore Cayman | Royal Adventures Cayman' },
    { name: 'description', content: 'Discover Grand Cayman’s beaches and turquoise waters with Royal Adventures Cayman.' },
  ] }),
  component: ExploreCaymanPage,
});

function ExploreCaymanPage() {
  return (
    <>
      <PageHero
        eyebrow="Island freedom starts here"
        title="Explore Cayman"
        description="Find your own way to experience Grand Cayman’s clear water, sunlit beaches, and island adventures."
        image={kayaking}
      />
      <section className="page-content">
        <div className="container page-story">
          <div>
            <span className="eyebrow">Make the most of your island stay</span>
            <h2>Find your kind of adventure.</h2>
            <p>Spend the day on the water, discover a stretch of beach, or slow down under an umbrella. Royal Adventures Cayman helps make getting ready easy with gear delivered to your resort or condo, or ready for pickup.</p>
            <a className="button button-primary" href="/rental-gear">Browse rental gear <ArrowRight size={17} /></a>
          </div>
          <img src={beach} alt="Paddleboards on the shore of a clear Caribbean beach" loading="lazy" />
        </div>
      </section>
      <section className="page-link-section">
        <div className="container">
          <div className="section-heading"><span /><h2>Choose your adventure</h2><span /></div>
          <div className="page-link-grid">
            <a href="/boats"><h3>Out on the water</h3><span>Ask about boat options <ArrowRight size={16} /></span></a>
            <a href="/packages"><h3>Plan a beach day</h3><span>Explore gear packages <ArrowRight size={16} /></span></a>
          </div>
        </div>
      </section>
    </>
  );
}
