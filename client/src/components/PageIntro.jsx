export default function PageIntro({ eyebrow = 'Operations Console', title, description, stats = [], aside, children }) {
  return (
    <section className="page-intro">
      <div className="page-intro-grid">
        <div className="space-y-6">
          <div className="space-y-4">
            {eyebrow ? <p className="page-intro-kicker">{eyebrow}</p> : null}
            <div className="space-y-4">
              <h1 className="page-intro-title text-white">{title}</h1>
              {description ? <p className="page-intro-description">{description}</p> : null}
            </div>
          </div>
          {stats.length ? (
            <div className="summary-grid">
              {stats.map((stat) => (
                <div key={stat.label} className="metric-card">
                  <div className="metric-label">{stat.label}</div>
                  <div className="metric-value">{stat.value}</div>
                  {stat.detail ? <div className="metric-detail">{stat.detail}</div> : null}
                </div>
              ))}
            </div>
          ) : null}
          {children ? <div>{children}</div> : null}
        </div>
        {aside ? <div className="page-intro-aside">{aside}</div> : null}
      </div>
    </section>
  );
}
