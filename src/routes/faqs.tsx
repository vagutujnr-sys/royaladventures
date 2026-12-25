import { createFileRoute } from '@tanstack/react-router';
import { PageHero } from '@/components/page-hero';
import { faqs } from '@/lib/site-content';
import sunset from '@/assets/royal-sunset.jpg';

export const Route = createFileRoute('/faqs')({
  head: () => ({ meta: [
    { title: 'FAQs | Royal Adventures Cayman' },
    { name: 'description', content: 'Answers to common questions about Royal Adventures Cayman gear rentals and delivery in Grand Cayman.' },
  ] }),
  component: FaqsPage,
});

function FaqsPage() {
  return (
    <>
      <PageHero
        eyebrow="Good to know"
        title="FAQs"
        description="Find answers to common questions about gear, delivery, and getting started."
        image={sunset}
      />
      <section className="faq-section faq-page-section">
        <div className="container faq-layout">
          <div><span className="eyebrow">Need a hand?</span><h2>Frequently asked questions</h2></div>
          <div className="faq-list">
            {faqs.map(({ question, answer }) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
          </div>
        </div>
      </section>
    </>
  );
}
