import { useEffect, useState } from 'react';
import DataTable from '../../components/DataTable';
import LoadingBlock from '../../components/LoadingBlock';
import PageIntro from '../../components/PageIntro';
import SectionCard from '../../components/SectionCard';
import StatusBanner from '../../components/StatusBanner';
import { getJson } from '../../lib/api';

export default function NamecheapPage() {
  const [domains, setDomains] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;

    async function loadDomains() {
      try {
        const result = await getJson('/api/namecheap/domains');
        if (mounted) {
          setDomains(Array.isArray(result.data) ? result.data : []);
        }
      } catch (requestError) {
        if (mounted) {
          setError(requestError.message);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    loadDomains();

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <PageIntro
        aside={(
          <div className="surface-panel surface-panel-muted space-y-3">
            <div className="surface-panel-meta">Registrar workflow</div>
            <div className="surface-panel-title">Review metadata here, then jump straight to the registrar.</div>
            <div className="surface-panel-copy">
              Domain creation, renewal, lock state, and DNS ownership stay visible in one table with direct access to the matching Namecheap control panel.
            </div>
          </div>
        )}
        description="Inspect retained Namecheap domain metadata and move directly into registrar management when a domain needs attention."
        eyebrow="Registrar Visibility"
        stats={[
          { label: 'Primary Use', value: 'Domain Review', detail: 'Creation, renewal, lock, and DNS state.' },
          { label: 'Action Path', value: 'Direct Link', detail: 'Open the matching registrar page from the table.' },
          { label: 'Data Shape', value: 'Single Table', detail: 'Fast review for a smaller operational surface.' },
        ]}
        title="Namecheap Domains"
      />

      <SectionCard
        collapsible
        title="Registrar Inventory"
        description="View registrar metadata and jump directly into the registrar control panel for a domain when you need to take action."
      >
        {loading ? <LoadingBlock label="Loading Namecheap domains..." /> : null}
        {error ? <StatusBanner tone="error">{error}</StatusBanner> : null}
        {!loading ? (
          <DataTable
            columns={[
              { header: 'Domain', render: (row) => row.domain },
              { header: 'Created', render: (row) => row.created },
              { header: 'Expires', render: (row) => row.expires },
              { header: 'Auto Renew', render: (row) => (row.autoRenew ? 'Yes' : 'No') },
              { header: 'Locked', render: (row) => (row.isLocked ? 'Yes' : 'No') },
              { header: 'Our DNS', render: (row) => (row.isOurDNS ? 'Yes' : 'No') },
              {
                header: 'Action',
                render: (row) => (
                  <a
                    className="action-button"
                    href={`https://ap.www.namecheap.com/domains/domaincontrolpanel/${encodeURIComponent(row.domain)}/domain`}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Open in Namecheap
                  </a>
                ),
              },
            ]}
            emptyMessage="No Namecheap domains were returned."
            rowKey={(row) => row.domain}
            rows={domains}
          />
        ) : null}
      </SectionCard>
    </div>
  );
}
