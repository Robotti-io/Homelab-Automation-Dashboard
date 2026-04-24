import { useState } from 'react';
import DataTable from '../../components/DataTable';
import LoadingBlock from '../../components/LoadingBlock';
import PageIntro from '../../components/PageIntro';
import SectionCard from '../../components/SectionCard';
import StatusBanner from '../../components/StatusBanner';
import { getJson } from '../../lib/api';

const inventorySections = [
  {
    key: 'users',
    title: 'M365 Users',
    description: 'Load Microsoft 365 user accounts on demand to review directory presence, license counts, and sync state without coupling to the other tenant datasets.',
    endpoint: '/api/m365/users',
  },
  {
    key: 'licenses',
    title: 'M365 Licenses',
    description: 'Inspect subscribed SKU inventory with Microsoft-friendly product names, consumed seats, and remaining capacity independently from the user and mailbox lookups.',
    endpoint: '/api/m365/licenses',
  },
  {
    key: 'distributionGroups',
    title: 'M365 Distribution Groups',
    description: 'Review standard mail-enabled distribution groups for this phase. Dynamic distribution groups are intentionally excluded from this implementation.',
    endpoint: '/api/m365/distribution-groups',
  },
  {
    key: 'sharedMailboxes',
    title: 'M365 Shared Mailboxes',
    description: 'Discover shared mailboxes using Microsoft Graph mailbox metadata. Some mailbox types may be excluded if Graph does not expose them reliably through this path.',
    endpoint: '/api/m365/shared-mailboxes',
  },
];

function createInventoryState() {
  return inventorySections.reduce((state, section) => {
    state[section.key] = {
      loaded: false,
      loading: false,
      error: '',
      resources: [],
      totalCount: 0,
    };

    return state;
  }, {});
}

function renderBoolean(value) {
  return value ? 'Yes' : 'No';
}

function UsersTable({ rows }) {
  return (
    <DataTable
      columns={[
        { header: 'Display Name', render: (row) => row.displayName || '-' },
        { header: 'User Principal Name', render: (row) => row.userPrincipalName || '-' },
        { header: 'Mail', render: (row) => row.mail || '-' },
        { header: 'Type', render: (row) => row.userType || '-' },
        { header: 'Enabled', render: (row) => renderBoolean(row.accountEnabled) },
        { header: 'Licenses', render: (row) => row.assignedLicenseCount ?? 0 },
        { header: 'Synced', render: (row) => renderBoolean(row.onPremisesSyncEnabled) },
      ]}
      emptyMessage="No Microsoft 365 users were returned."
      rowKey={(row) => row.id || row.userPrincipalName}
      rows={rows}
    />
  );
}

function LicensesTable({ rows }) {
  return (
    <DataTable
      columns={[
        { header: 'Product', render: (row) => row.productDisplayName || row.skuPartNumber || '-' },
        { header: 'SKU', render: (row) => row.skuPartNumber || '-' },
        { header: 'Status', render: (row) => row.capabilityStatus || '-' },
        { header: 'Applies To', render: (row) => row.appliesTo || '-' },
        { header: 'Consumed', render: (row) => row.consumedUnits ?? 0 },
        { header: 'Purchased', render: (row) => row.enabledUnits ?? 0 },
        { header: 'Available', render: (row) => row.availableUnits ?? 0 },
        { header: 'Plans', render: (row) => row.servicePlanCount ?? 0 },
      ]}
      emptyMessage="No Microsoft 365 subscribed SKUs were returned."
      rowKey={(row) => row.id || row.skuId}
      rows={rows}
    />
  );
}

function DistributionGroupsTable({ rows }) {
  return (
    <DataTable
      columns={[
        { header: 'Display Name', render: (row) => row.displayName || '-' },
        { header: 'Mail', render: (row) => row.mail || '-' },
        { header: 'Alias', render: (row) => row.alias || '-' },
        { header: 'Description', render: (row) => row.description || '-' },
        { header: 'Proxy Addresses', render: (row) => row.proxyAddressCount ?? 0 },
        { header: 'Synced', render: (row) => renderBoolean(row.onPremisesSyncEnabled) },
      ]}
      emptyMessage="No standard Microsoft 365 distribution groups were returned."
      rowKey={(row) => row.id || row.mail || row.displayName}
      rows={rows}
    />
  );
}

function SharedMailboxesTable({ rows }) {
  return (
    <DataTable
      columns={[
        { header: 'Display Name', render: (row) => row.displayName || '-' },
        { header: 'Mail', render: (row) => row.mail || '-' },
        { header: 'User Principal Name', render: (row) => row.userPrincipalName || '-' },
        { header: 'Mailbox Type', render: (row) => row.mailboxType || '-' },
        { header: 'Enabled', render: (row) => renderBoolean(row.accountEnabled) },
        { header: 'Synced', render: (row) => renderBoolean(row.onPremisesSyncEnabled) },
      ]}
      emptyMessage="No shared mailboxes were returned by the current Microsoft Graph discovery path."
      rowKey={(row) => row.id || row.userPrincipalName || row.mail}
      rows={rows}
    />
  );
}

function InventoryTable({ sectionKey, rows }) {
  if (sectionKey === 'users') {
    return <UsersTable rows={rows} />;
  }

  if (sectionKey === 'licenses') {
    return <LicensesTable rows={rows} />;
  }

  if (sectionKey === 'distributionGroups') {
    return <DistributionGroupsTable rows={rows} />;
  }

  return <SharedMailboxesTable rows={rows} />;
}

export default function M365Page() {
  const [inventoryBySection, setInventoryBySection] = useState(createInventoryState);
  const [expandedSections, setExpandedSections] = useState({});

  async function loadInventorySection(sectionKey, endpoint, forceRefresh = false) {
    const sectionState = inventoryBySection[sectionKey];

    if (!sectionState || sectionState.loading || (!forceRefresh && sectionState.loaded)) {
      return;
    }

    setInventoryBySection((current) => ({
      ...current,
      [sectionKey]: {
        ...current[sectionKey],
        loading: true,
        error: '',
      },
    }));

    try {
      const result = await getJson(endpoint);
      const inventory = result.data || {};

      setInventoryBySection((current) => ({
        ...current,
        [sectionKey]: {
          ...current[sectionKey],
          loaded: true,
          loading: false,
          resources: Array.isArray(inventory.resources) ? inventory.resources : [],
          totalCount: typeof inventory.totalCount === 'number' ? inventory.totalCount : 0,
        },
      }));
    } catch (requestError) {
      setInventoryBySection((current) => ({
        ...current,
        [sectionKey]: {
          ...current[sectionKey],
          loading: false,
          error: requestError.message,
        },
      }));
    }
  }

  function handleSectionExpanded(section, expanded) {
    setExpandedSections((current) => ({
      ...current,
      [section.key]: expanded,
    }));

    if (expanded) {
      void loadInventorySection(section.key, section.endpoint);
    }
  }

  function renderRefreshButton(label, onRefresh, disabled) {
    return (
      <button className="action-button" disabled={disabled} onClick={onRefresh} type="button">
        Refresh {label}
      </button>
    );
  }

  return (
    <div className="space-y-6">
      <PageIntro
        aside={(
          <div className="surface-panel surface-panel-muted space-y-3">
            <div className="surface-panel-meta">Tenant access</div>
            <div className="surface-panel-title">Open only the Microsoft 365 dataset you need.</div>
            <div className="surface-panel-copy">
              Users, licenses, groups, and shared mailboxes stay split into their own sections so tenant review stays focused and responsive.
            </div>
          </div>
        )}
        description="Review Microsoft 365 users, licenses, distribution groups, and shared mailboxes through separate on-demand sections."
        eyebrow="Identity And Licensing"
        stats={[
          { label: 'Datasets', value: String(inventorySections.length), detail: 'Users, licenses, groups, and shared mailboxes.' },
          { label: 'Load Pattern', value: 'On Demand', detail: 'Expand a section to fetch only that dataset.' },
          { label: 'Use Case', value: 'Tenant Review', detail: 'Good for quick checks across identity and licensing.' },
        ]}
        title="Microsoft 365 Operations"
      />

      {inventorySections.map((section) => {
        const state = inventoryBySection[section.key];
        const sectionLabel = section.title.toLowerCase();

        return (
          <SectionCard
            key={section.key}
            actions={
              expandedSections[section.key]
                ? renderRefreshButton(sectionLabel, () => void loadInventorySection(section.key, section.endpoint, true), state.loading)
                : null
            }
            collapsible
            defaultExpanded={false}
            description={section.description}
            onExpandedChange={(expanded) => handleSectionExpanded(section, expanded)}
            title={section.title}
          >
            {!state.loaded && !state.loading && !state.error ? (
              <StatusBanner tone="neutral">Expand this section to load {section.title.toLowerCase()}.</StatusBanner>
            ) : null}
            {state.loading ? <LoadingBlock label={`Loading ${section.title.toLowerCase()}...`} /> : null}
            {state.error ? <StatusBanner tone="error">{state.error}</StatusBanner> : null}
            {state.loaded && state.loading ? (
              <StatusBanner tone="neutral">Refreshing {section.title.toLowerCase()} while keeping the current results visible.</StatusBanner>
            ) : null}
            {state.loaded ? (
              <div className="space-y-4">
                <StatusBanner tone="neutral">Loaded {state.totalCount} records.</StatusBanner>
                <InventoryTable rows={state.resources} sectionKey={section.key} />
              </div>
            ) : null}
          </SectionCard>
        );
      })}
    </div>
  );
}
