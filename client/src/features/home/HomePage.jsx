import { Link } from 'react-router-dom';
import PageIntro from '../../components/PageIntro';
import SectionCard from '../../components/SectionCard';

const cards = [
  {
    title: 'GitLab',
    to: '/gitlab',
    category: 'Delivery',
    detail: 'Pipeline status, recurring refresh, automerge, and assigned merge request diff review.',
    cta: 'Review GitLab operations',
  },
  {
    title: 'GitHub',
    to: '/github',
    category: 'Delivery',
    detail: 'Lookup open pull requests by owner and repository, then inspect file-level diffs.',
    cta: 'Inspect GitHub pull requests',
  },
  {
    title: 'Azure',
    to: '/azure',
    category: 'Platform',
    detail: 'Load DNS and Azure resource inventory sections on demand, then drill into tags, counts, and portal links.',
    cta: 'Open Azure inventory',
  },
  {
    title: 'Namecheap',
    to: '/namecheap',
    category: 'Platform',
    detail: 'Inspect domain metadata and jump directly into registrar management.',
    cta: 'Review registrar data',
  },
  {
    title: 'Wave',
    to: '/wave',
    category: 'Operations',
    detail: 'Browse customers and paginate through invoice history without leaving the dashboard.',
    cta: 'Inspect customer billing',
  },
  {
    title: 'RabbitMQ',
    to: '/rabbitmq',
    category: 'Operations',
    detail: 'Collect queue snapshots and inspect grouped message shapes from one screen.',
    cta: 'Collect queue snapshot',
  },
  {
    title: 'Inventory',
    to: '/inventory',
    category: 'Operations',
    detail: 'Import infrastructure configs, derive inventory state, and inspect relationships.',
    cta: 'Review inventory state',
  },
  {
    title: 'M365',
    to: '/m365',
    category: 'Platform',
    detail: 'Load users, license inventory, shared mailboxes, and distribution groups only when they are needed.',
    cta: 'Inspect tenant data',
  },
  {
    title: 'Scheduled Jobs',
    to: '/scheduled-jobs',
    category: 'Automation',
    detail: 'Configure recurring reports, manage encrypted delivery secrets, and monitor run history.',
    cta: 'Open scheduled jobs',
  },
];

export default function HomePage() {
  return (
    <div className="space-y-6">
      <PageIntro
        aside={(
          <div className="surface-panel surface-panel-muted space-y-4">
            <img alt="robotti" className="h-8 w-auto" src="/brand/robotti-lockup-green-filled.svg" />
            <div className="space-y-2">
              <p className="surface-panel-meta">Dashboard posture</p>
              <p className="surface-panel-copy">
                Practical visibility for day-to-day operations. Review service health, drill into the route that needs attention, and keep the interface calm under dense data.
              </p>
            </div>
          </div>
        )}
        description="Use this dashboard as the operational front door for delivery, platform, and internal service workflows. The routes stay task-focused so operators can move from summary to detail without changing tools."
        eyebrow="Homelab Command Surface"
        stats={[
          { label: 'Service Routes', value: String(cards.length), detail: 'Delivery, platform, and operations surfaces.' },
          { label: 'Load Pattern', value: 'On Demand', detail: 'Most datasets stay lazy until the route needs them.' },
          { label: 'Interaction Model', value: 'Inline', detail: 'Diffs, record detail, and inventory context stay in one workspace.' },
        ]}
        title="Operational Overview"
      >
        <div className="font-console text-sm">Clarity before action.</div>
      </PageIntro>

      <SectionCard
        title="Service Areas"
        description="Choose the area you need to review. Each route keeps its own state and drill-down flow so you can move quickly without losing context."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {cards.map((card) => (
            <Link key={card.to} to={card.to} className="card-link group">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold text-white">{card.title}</h3>
                  <span className="card-link-badge">{card.category}</span>
                </div>
                <p className="text-sm leading-6 text-(--color-ink-muted)">{card.detail}</p>
                <div className="card-link-cta">{card.cta}</div>
              </div>
            </Link>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
