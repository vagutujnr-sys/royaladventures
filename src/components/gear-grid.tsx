import { usePublicGear } from "@/hooks/use-public-gear";

export function GearGrid({ limit }: { limit?: number }) {
  const { items, isLoading, error, refresh } = usePublicGear();

  if (isLoading) {
    return (
      <p className="gear-catalog-message" role="status">
        Loading available gear…
      </p>
    );
  }
  if (error) {
    return (
      <div className="gear-catalog-message" role="alert">
        <p>{error}</p>
        <button className="button button-outline" type="button" onClick={refresh}>
          Try again
        </button>
      </div>
    );
  }

  const visibleItems = limit === undefined ? items : items.slice(0, limit);
  if (visibleItems.length === 0) {
    return <p className="gear-catalog-message">No rental gear is currently listed.</p>;
  }

  return (
    <div className="equipment-grid">
      {visibleItems.map((item, index) => (
        <a
          key={item.id}
          className="equipment-card"
          href="/rental-gear"
          aria-label={`View ${item.title} rentals`}
        >
          <img src={item.image} alt={item.label} loading="lazy" />
          <div className="equipment-overlay" />
          <span className="equipment-number">{String(index + 1).padStart(2, "0")}</span>
          <div className="equipment-copy">
            <h3>{item.title}</h3>
            <p>{item.description}</p>
            <span>
              {item.comingSoon ? "Coming soon" : "View rental options"}{" "}
              <span aria-hidden="true">→</span>
            </span>
          </div>
        </a>
      ))}
    </div>
  );
}
