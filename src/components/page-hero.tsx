type PageHeroProps = {
  eyebrow: string;
  title: string;
  description: string;
  image: string;
};

export function PageHero({ eyebrow, title, description, image }: PageHeroProps) {
  return (
    <section className="page-hero" aria-labelledby="page-title">
      <img className="page-hero-image" src={image} alt="" aria-hidden="true" />
      <div className="page-hero-shade" />
      <div className="container page-hero-content">
        <span className="eyebrow">{eyebrow}</span>
        <h1 id="page-title">{title}</h1>
        <p>{description}</p>
      </div>
    </section>
  );
}
