import { useState } from 'react';

function SectionToggleIcon({ expanded }) {
  return expanded ? (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="m6 15 6-6 6 6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  ) : (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="m6 9 6 6 6-6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

export default function SectionCard({ title, description, actions, children, collapsible = false, defaultExpanded = true, onExpandedChange }) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  function toggleExpanded() {
    setIsExpanded((current) => {
      const nextExpanded = !current;

      if (onExpandedChange) {
        onExpandedChange(nextExpanded);
      }

      return nextExpanded;
    });
  }

  return (
    <section className="section-card space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-2">
          <h2 className="section-card-title">{title}</h2>
          {description ? <p className="section-card-description">{description}</p> : null}
        </div>
        <div className="flex flex-wrap gap-3">
          {actions}
          {collapsible ? (
            <button
              aria-expanded={isExpanded}
              className="action-button"
              onClick={toggleExpanded}
              type="button"
            >
              {isExpanded ? 'Collapse' : 'Expand'}
              <span className="ml-2 inline-flex h-4 w-4 items-center justify-center">
                <SectionToggleIcon expanded={isExpanded} />
              </span>
            </button>
          ) : null}
        </div>
      </div>
      {isExpanded ? children : null}
    </section>
  );
}
