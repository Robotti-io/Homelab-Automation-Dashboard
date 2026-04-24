import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';

const sidebarPreferenceKey = 'dashboard-sidebar-compact';

function OverviewIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="M4 5.5h7v5H4zM13 5.5h7v8h-7zM4 12.5h7V20H4zM13 15.5h7V20h-7z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function GitLabIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="M12 20 6.3 11.2l1.9-5.7 3.8 11.1 3.8-11.1 1.9 5.7L12 20Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="M9 18c-4 1.2-4-2-5.5-2.5M14.5 20v-3.1c0-1 .1-1.6-.4-2.2 2.4-.3 4.9-1.2 4.9-5.4 0-1.2-.4-2.2-1.1-3 .1-.3.5-1.5-.1-3.1 0 0-.9-.3-3.2 1.1a11.2 11.2 0 0 0-5.8 0C6.5 2.9 5.6 3.2 5.6 3.2c-.6 1.6-.2 2.8-.1 3.1a4.4 4.4 0 0 0-1.1 3c0 4.1 2.4 5.1 4.9 5.4-.5.6-.5 1.4-.5 2.2V20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function AzureIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="m5 18 6.5-12h4L9 18H5Zm8 0 2.3-4H20l-2.4 4H13Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function M365Icon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="M4.5 6.5 12 4l7.5 2.5v11L12 20l-7.5-2.5v-11ZM9 9h6M9 12h6M9 15h3" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function DomainIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm-8-8h16M12 4a12.8 12.8 0 0 1 0 16M12 4a12.8 12.8 0 0 0 0 16" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function InvoiceIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="M7 4h8l4 4v12H7zM15 4v4h4M10 13h6M10 17h4M10 9h2" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function QueueIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="M6 7h12M6 12h12M6 17h12M4 7h.01M4 12h.01M4 17h.01" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function InventoryIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="M5 7h14v10H5zM9 17v3M15 17v3M8.5 11h.01M12 11h.01M15.5 11h.01" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function ScheduledJobsIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="M7 4v3M17 4v3M4 9h16M6 7h12a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V8a1 1 0 0 1 1-1Zm6 4v3l2 1" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function CollapseIcon({ compact }) {
  return compact ? (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="m9 6 6 6-6 6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  ) : (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="m15 6-6 6 6 6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

const navItems = [
  { to: '/', label: 'Overview', description: 'Operational summary and route access.', icon: OverviewIcon },
  { to: '/gitlab', label: 'GitLab', description: 'Delivery health, automerge, and MR review.', icon: GitLabIcon },
  { to: '/github', label: 'GitHub', description: 'Pull request lookup and diff review.', icon: GitHubIcon },
  { to: '/azure', label: 'Azure', description: 'DNS and platform inventory on demand.', icon: AzureIcon },
  { to: '/m365', label: 'M365', description: 'Tenant datasets for users and licensing.', icon: M365Icon },
  { to: '/namecheap', label: 'Namecheap', description: 'Registrar visibility and direct links.', icon: DomainIcon },
  { to: '/wave', label: 'Wave', description: 'Customer and invoice inspection.', icon: InvoiceIcon },
  { to: '/rabbitmq', label: 'RabbitMQ', description: 'Queue snapshots and message shapes.', icon: QueueIcon },
  { to: '/inventory', label: 'Inventory', description: 'Imported infrastructure state and notes.', icon: InventoryIcon },
  { to: '/scheduled-jobs', label: 'Scheduled Jobs', description: 'Recurring report configuration and runtime status.', icon: ScheduledJobsIcon },
];

export default function AppLayout() {
  const [isSidebarCompact, setIsSidebarCompact] = useState(false);

  useEffect(() => {
    const savedValue = window.localStorage.getItem(sidebarPreferenceKey);
    if (savedValue === 'true') {
      setIsSidebarCompact(true);
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem(sidebarPreferenceKey, String(isSidebarCompact));
  }, [isSidebarCompact]);

  return (
    <div className="app-shell px-3 py-3 md:px-4 md:py-4">
      <div className={`grid w-full gap-6 ${isSidebarCompact ? 'xl:grid-cols-[92px_minmax(0,1fr)]' : 'xl:grid-cols-[252px_minmax(0,1fr)]'}`}>
        <aside className={`glass-panel-strong rounded-4xl p-3 xl:sticky xl:top-4 xl:h-[calc(100vh-2rem)] xl:overflow-y-auto ${isSidebarCompact ? 'sidebar-compact' : ''}`}>
          <div className="space-y-3">
            <div className={`surface-panel ${isSidebarCompact ? 'p-2.5' : 'p-3'}`}>
              <div className={`${isSidebarCompact ? 'space-y-3 text-center' : 'space-y-3'}`}>
                <div className={`flex ${isSidebarCompact ? 'justify-center' : 'items-start justify-between gap-3'}`}>
                  <img
                    alt="Robotti logomark"
                    className="sidebar-brand-icon h-12 w-12 rounded-2xl border border-white/8 bg-black/15 p-2"
                    src="/images/homelab_automation_dashboard.png"
                  />
                  {!isSidebarCompact ? (
                    <button
                      aria-label="Collapse sidebar"
                      className="sidebar-toggle"
                      onClick={() => setIsSidebarCompact(true)}
                      type="button"
                    >
                      <CollapseIcon compact={false} />
                    </button>
                  ) : null}
                </div>
                {!isSidebarCompact ? (
                  <div className="space-y-3">
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.24em] text-[var(--color-ink-faint)]">
                        Created by <br /><span className="font-robotti">Robotti Tech Services</span>
                      </p>
                    </div>
                  </div>
                ) : null}
                {isSidebarCompact ? (
                  <button
                    aria-label="Expand sidebar"
                    className="sidebar-toggle mx-auto"
                    onClick={() => setIsSidebarCompact(false)}
                    type="button"
                  >
                    <CollapseIcon compact />
                  </button>
                ) : null}
              </div>
            </div>
            <nav className="space-y-1.5">
              {navItems.map((item) => (
                <NavLink
                  aria-label={item.label}
                  key={item.to}
                  end={item.to === '/'}
                  to={item.to}
                  title={isSidebarCompact ? item.label : undefined}
                  className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''} ${isSidebarCompact ? 'nav-link-compact' : ''}`}
                >
                  <div className="nav-link-icon">
                    <item.icon />
                  </div>
                  {!isSidebarCompact ? (
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-white">{item.label}</div>
                    </div>
                  ) : null}
                </NavLink>
              ))}
            </nav>
          </div>
        </aside>
        <main className="space-y-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
