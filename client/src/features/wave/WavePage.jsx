import { useEffect, useState } from 'react';
import DataTable from '../../components/DataTable';
import LoadingBlock from '../../components/LoadingBlock';
import PageIntro from '../../components/PageIntro';
import SectionCard from '../../components/SectionCard';
import StatusBanner from '../../components/StatusBanner';
import { getJson } from '../../lib/api';
import { formatDate } from '../../lib/format';

function InvoicePanel({ customerId, invoiceState, onPageChange }) {
  if (invoiceState.loading) {
    return <LoadingBlock label="Loading invoices..." />;
  }

  if (invoiceState.error) {
    return <StatusBanner tone="error">{invoiceState.error}</StatusBanner>;
  }

  return (
    <div className="surface-panel surface-panel-muted space-y-4">
      <DataTable
        columns={[
          {
            header: 'Invoice #',
            render: (row) =>
              row.viewUrl ? (
                <a className="table-link" href={row.viewUrl} rel="noreferrer" target="_blank">
                  {row.invoiceNumber}
                </a>
              ) : (
                row.invoiceNumber
              ),
          },
          { header: 'Status', render: (row) => row.status },
          { header: 'Total', render: (row) => row.total },
          { header: 'Currency', render: (row) => row.currency },
          { header: 'Created', render: (row) => formatDate(row.createdAt) },
        ]}
        emptyMessage="No invoices were returned for this customer."
        rowKey={(row, index) => `${customerId}-${row.invoiceNumber}-${index}`}
        rows={invoiceState.data}
      />
      {invoiceState.pageInfo?.totalPages > 1 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--color-ink-muted)]">
          {Array.from({ length: invoiceState.pageInfo.totalPages }, (_, index) => index + 1).map((page) => (
            <button
              key={page}
              className={`action-button ${page === invoiceState.page ? 'action-button-primary' : ''}`}
              onClick={() => onPageChange(page)}
              type="button"
            >
              {page}
            </button>
          ))}
          <span className="ml-2 text-xs uppercase tracking-[0.16em] text-[var(--color-ink-faint)]">
            {invoiceState.pageInfo.totalCount} invoices total
          </span>
        </div>
      ) : null}
    </div>
  );
}

export default function WavePage() {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedCustomerId, setExpandedCustomerId] = useState('');
  const [invoiceStateByCustomer, setInvoiceStateByCustomer] = useState({});

  useEffect(() => {
    let mounted = true;

    async function loadCustomers() {
      try {
        const result = await getJson('/api/wave/customers');
        if (mounted) {
          setCustomers(Array.isArray(result.data) ? result.data : []);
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

    loadCustomers();

    return () => {
      mounted = false;
    };
  }, []);

  async function loadInvoices(customerId, page = 1) {
    setInvoiceStateByCustomer((current) => ({
      ...current,
      [customerId]: { data: current[customerId]?.data || [], error: '', loading: true, page, pageInfo: null },
    }));

    try {
      const result = await getJson(`/api/wave/customers/${customerId}/invoices?page=${page}`);
      setInvoiceStateByCustomer((current) => ({
        ...current,
        [customerId]: {
          data: Array.isArray(result.data) ? result.data : [],
          error: '',
          loading: false,
          page,
          pageInfo: result.pageInfo || null,
        },
      }));
    } catch (requestError) {
      setInvoiceStateByCustomer((current) => ({
        ...current,
        [customerId]: { data: [], error: requestError.message, loading: false, page, pageInfo: null },
      }));
    }
  }

  async function toggleInvoices(customerId) {
    if (expandedCustomerId === customerId) {
      setExpandedCustomerId('');
      return;
    }

    setExpandedCustomerId(customerId);

    if (!invoiceStateByCustomer[customerId]) {
      await loadInvoices(customerId, 1);
    }
  }

  return (
    <div className="space-y-6">
      <PageIntro
        aside={(
          <div className="surface-panel surface-panel-muted space-y-3">
            <div className="surface-panel-meta">Billing review</div>
            <div className="surface-panel-title">Customer list first, invoice detail second.</div>
            <div className="surface-panel-copy">
              Move across customers without losing the broader context, then paginate invoice history inline for the selected account.
            </div>
          </div>
        )}
        description="Review Wave customers and inspect invoice history inline so customer context and billing detail stay in the same route."
        eyebrow="Financial Operations"
        stats={[
          { label: 'Customer View', value: 'Inline', detail: 'Invoice detail expands beneath the customer route.' },
          { label: 'History Access', value: 'Paged', detail: 'Move through invoice history without leaving the page.' },
          { label: 'Primary Use', value: 'Billing Review', detail: 'Useful for quick checks across customers and invoice state.' },
        ]}
        title="Wave Customer Review"
      />

      <SectionCard
        collapsible
        title="Wave Customers"
        description="Review customers and expand invoice history inline with pagination preserved inside the same route."
      >
        {loading ? <LoadingBlock label="Loading Wave customers..." /> : null}
        {error ? <StatusBanner tone="error">{error}</StatusBanner> : null}
        {!loading ? (
          <DataTable
            columns={[
              { header: 'Name', render: (row) => row.name },
              { header: 'Email', render: (row) => row.email || '-' },
              {
                header: 'Invoices',
                render: (row) => (
                  <button className="action-button" onClick={() => toggleInvoices(row.id)} type="button">
                    {expandedCustomerId === row.id ? 'Hide invoices' : 'List invoices'}
                  </button>
                ),
              },
            ]}
            emptyMessage="No Wave customers were returned."
            rowKey={(row) => row.id}
            rows={customers}
          />
        ) : null}
      </SectionCard>

      <SectionCard
        collapsible
        title="Invoice Detail"
        description="Invoices stay grouped beneath the customer list so the operator can move across customers without losing context."
      >
        {!expandedCustomerId ? <StatusBanner tone="neutral">Select a customer above to list invoices.</StatusBanner> : null}
        {expandedCustomerId ? (
          <InvoicePanel
            customerId={expandedCustomerId}
            invoiceState={invoiceStateByCustomer[expandedCustomerId] || { data: [], loading: false, error: '', page: 1, pageInfo: null }}
            onPageChange={(page) => loadInvoices(expandedCustomerId, page)}
          />
        ) : null}
      </SectionCard>
    </div>
  );
}
