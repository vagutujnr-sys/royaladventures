import { createFileRoute } from '@tanstack/react-router';
import { ArrowRight, Bike, CalendarDays, ChevronLeft, ChevronRight, Pause, Play, ShieldCheck, Sun, Truck } from 'lucide-react';
import { useHeroSlideshow } from '@/hooks/use-hero-slideshow';
import { GearGrid } from '@/components/gear-grid';
import beach from '@/assets/royal-beach-gear.jpg';
import boat from '@/assets/boat.jpeg';
import hero from '@/assets/kayaking.jpg';
import sunset from '@/assets/royal-sunset.jpg';

export const Route = createFileRoute('/')({
  head: () => ({
    meta: [
      { title: 'Royal Adventures Cayman | Beach & Watersports Gear Rentals' },
      { name: 'description', content: 'Gear up for Grand Cayman with premium snorkel sets, paddleboards, kayaks and beach equipment. Easy rental delivery and pickup for your island getaway.' },
      { property: 'og:title', content: 'Royal Adventures Cayman | Gear Up for the Caribbean' },
      { property: 'og:description', content: 'Your beach day. Your gear. Your way. Discover premium beach and watersports equipment rentals in Grand Cayman.' },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary_large_image' },
    ],
  }),
  component: HomePage,
});

const heroSlides = [
  { image: hero, alt: 'Visitors kayaking together in clear Caribbean water', heading: <>Island Freedom<br />Starts With the<br />Right Gear.</>, accent: '', description: 'Island-wide gear delivery for beach days, water fun, and local adventures.' },
  { image: beach, alt: 'Paddleboards and kayaks on a sunlit Caribbean beach', heading: <>Your beach day.<br />Your adventure.</>, accent: 'Your way.', description: 'Paddle out, explore the coastline, or settle into the sand. Find the beach and watersports gear for your perfect Grand Cayman day.' },
  { image: sunset, alt: 'Golden Caribbean sunset over the ocean', heading: <>Less to carry.<br />More memories.</>, accent: 'Island time awaits.', description: 'From snorkel sets to beach chairs and coolers, leave the heavy lifting to us. Easy delivery and pickup means more time enjoying paradise.' },
];

const benefits = [
  { icon: ShieldCheck, title: 'Sanitized Quality Gear', description: 'Fresh, clean, and ready to go.' },
  { icon: CalendarDays, title: 'Flexible Daily & Weekly Rates', description: 'A beach day or a whole getaway.' },
  { icon: Truck, title: 'Easy Delivery & Pickup', description: 'Less planning. More paradise.' },
  { icon: Sun, title: 'Ready for Every Beach', description: 'Everything for your perfect day.' },
];

function HomePage() {
  const { activeSlide, playing, selectSlide, togglePlaying } = useHeroSlideshow(heroSlides.length);
  const currentSlide = heroSlides[activeSlide] ?? heroSlides[0]!;

  return (
    <>
      <section className={`hero ${playing ? 'is-playing' : ''}`} aria-labelledby="hero-title" aria-roledescription="carousel">
        {heroSlides.map((slide, index) => (
          <div key={slide.alt} className={`hero-slide ${index === activeSlide ? 'is-active' : ''}`} aria-hidden={index !== activeSlide}>
            <img className="hero-photo" src={slide.image} alt={slide.alt} width="1920" height="1080" fetchPriority={index === 0 ? 'high' : 'low'} />
          </div>
        ))}
        <div className="hero-shade" />
        <div className="container hero-content">
          <div className="hero-slide-copy" key={activeSlide} aria-live={playing ? 'off' : 'polite'}>
            <h1 id="hero-title">{currentSlide.heading}{currentSlide.accent && <><br /><span className="hero-accent">{currentSlide.accent}</span></>}</h1>
            <p>{currentSlide.description}</p>
          </div>
          <div className="hero-actions">
            <a className="button button-primary" href="/rental-gear"><Bike size={18} /> Book Gear</a>
            <a className="button button-light-outline" href="/rental-gear">Browse Rentals</a>
          </div>
        </div>
        {<div className="hero-controls" aria-label="Slideshow controls">
          <button type="button" aria-label="Previous slide" onClick={() => selectSlide(activeSlide - 1)}><ChevronLeft size={20} /></button>
          <div className="hero-dots">
            {heroSlides.map((slide, index) => (
              <button key={slide.alt} type="button" aria-label={`Show slide ${index + 1}`} aria-current={activeSlide === index ? 'true' : undefined} onClick={() => selectSlide(index)}><span /></button>
            ))}
          </div>
          <button type="button" aria-label="Next slide" onClick={() => selectSlide(activeSlide + 1)}><ChevronRight size={20} /></button>
          <span className="slide-count">0{activeSlide + 1} / 0{heroSlides.length}</span>
          <button type="button" aria-label={playing ? 'Pause slideshow' : 'Play slideshow'} onClick={togglePlaying}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
        </div>}
      </section>

      <section className="story">
        <div className="container story-layout">
          <div className="story-copy">
            <span className="eyebrow">Welcome to your island escape</span>
            <h2>Your beach day.<br />Your gear.<br /><span className="gold-text">Your way.</span></h2>
            <p>Leave the heavy lifting to us. Royal Adventures Cayman makes beach and watersports equipment hiring effortless, so you can make the most of Grand Cayman’s world-famous waters.</p>
            <p>From snorkel kits to paddleboards, we deliver the gear. You make the memories.</p>
            <a className="button button-outline" href="/packages">View Packages <ArrowRight size={17} /></a>
          </div>
          <div className="story-image">
            <img src={beach} alt="Paddleboards and a kayak ready for a day on a white sand Caribbean beach" loading="lazy" />
            <div className="image-caption"><Sun size={19} /><span>Less to carry. More to explore.</span></div>
          </div>
        </div>
      </section>

      <section className="equipment-section">
        <div className="container">
          <div className="section-heading"><span /><h2>Our rental equipment</h2><span /></div>
          <p className="section-subtitle">Pick your gear. Find your beach. Make it a royal adventure.</p>
          <GearGrid limit={5} />
          <div className="more-gear-action"><a className="button button-primary" href="/rental-gear">Explore More Gear <ArrowRight size={17} /></a></div>
        </div>
      </section>

      <section className="boats-section">
        <div className="container boats-layout">
          <img className="boats-image" src={boat} alt="A boat anchored in the clear turquoise water of Grand Cayman" loading="lazy" />
          <div className="boats-copy">
            <span className="eyebrow">More ways to explore</span>
            <h2>Discover Cayman by boat.</h2>
            <p>Make the most of a day on the water. Contact us to ask about boat options and current availability.</p>
            <a className="button button-primary" href="/boats">Explore Boats <ArrowRight size={17} /></a>
          </div>
        </div>
      </section>

      <section className="benefits-section">
        <div className="benefits-photo"><img src={hero} alt="Visitors kayaking together in clear Caribbean water" loading="lazy" /></div>
        <div className="benefits-content">
          <span className="eyebrow">The royal difference</span>
          <h2>Why rent from<br />Royal Adventures Cayman?</h2>
          <div className="benefits-grid">
            {benefits.map(({ icon: Icon, title, description }) => (
              <div className="benefit" key={title}>
                <div className="benefit-icon"><Icon size={34} strokeWidth={1.6} /></div>
                <h3>{title}</h3>
                <p>{description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="panorama">
        <img src={beach} alt="The turquoise waters and white sand of a Caribbean beach" loading="lazy" />
        <div className="panorama-shade" />
        <div className="container panorama-content">
          <span className="eyebrow light-eyebrow">Your perfect day starts here</span>
          <h2>Everything you need for a<br /><span>perfect beach day.</span></h2>
          <p>Discover top-tier beach and watersports gear delivered right to you.</p>
          <a className="button button-primary" href="/packages">Explore Packages <ArrowRight size={17} /></a>
        </div>
      </section>
    </>
  );
}
