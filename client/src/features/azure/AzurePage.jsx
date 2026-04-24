import { useState } from 'react';
import DataTable from '../../components/DataTable';
import LoadingBlock from '../../components/LoadingBlock';
import PageIntro from '../../components/PageIntro';
import SectionCard from '../../components/SectionCard';
import StatusBanner from '../../components/StatusBanner';
import { getJson } from '../../lib/api';
import { zoneRecordKey } from '../../lib/format';

const inventorySections = [
  {
    key: 'resourceGroups',
    title: 'Azure Resource Groups',
    description: 'Load resource groups on demand to inspect placement, tags, and portal access without waiting on unrelated Azure categories.',
    endpoint: '/api/azure/inventory/resource-groups',
    hideResourceGroup: true,
  },
  {
    key: 'webApps',
    title: 'Azure Web Apps',
    description: 'Inspect top-level App Service web apps without loading Function App inventory at the same time.',
    endpoint: '/api/azure/inventory/web-apps',
  },
  {
    key: 'functionApps',
    title: 'Azure Function Apps',
    description: 'Load function app inventory only when needed, while keeping room for future child-function expansion.',
    endpoint: '/api/azure/inventory/function-apps',
  },
  {
    key: 'storageAccounts',
    title: 'Azure Storage Accounts',
    description: 'Review storage account placement and tags without coupling the request to the rest of the Azure inventory.',
    endpoint: '/api/azure/inventory/storage-accounts',
  },
  {
    key: 'serviceBusNamespaces',
    title: 'Azure Service Bus Namespaces',
    description: 'Inspect namespace-level Service Bus inventory first, leaving child queues and topics for a later expansion.',
    endpoint: '/api/azure/inventory/service-bus-namespaces',
  },
  {
    key: 'applicationInsights',
    title: 'Azure Application Insights',
    description: 'Load Application Insights resources independently so monitoring inventory is available without extra Azure page wait time.',
    endpoint: '/api/azure/inventory/application-insights',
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

function renderTags(tags) {
  const entries = Object.entries(tags || {});

  return entries.length ? (
    <div className="space-y-1 text-xs text-[var(--color-ink-muted)]">
      {entries.map(([key, value]) => (
        <div key={key}>
          <span className="font-semibold text-white">{key}:</span> {value}
        </div>
      ))}
    </div>
  ) : (
    '-'
  );
}

function AzureInventoryTable({ resources, hideResourceGroup = false }) {
  const columns = [
    { header: 'Name', render: (row) => row.name },
  ];

  if (!hideResourceGroup) {
    columns.push({ header: 'Resource Group', render: (row) => row.resourceGroup || '-' });
  }

  columns.push(
    { header: 'Location', render: (row) => row.location || '-' },
    { header: 'Kind', render: (row) => row.kind || '-' },
    { header: 'Tags', render: (row) => renderTags(row.tags) },
    {
      header: 'Portal',
      render: (row) =>
        row.portalUrl ? (
          <a className="action-button" href={row.portalUrl} rel="noreferrer" target="_blank">
            Open in Azure
          </a>
        ) : (
          '-'
        ),
    }
  );

  return <DataTable columns={columns} emptyMessage="No Azure resources were returned for this category." rowKey={(row) => row.id || `${row.resourceType}-${row.name}`} rows={resources} />;
}

function AzureRecordsTable({ records }) {
  return (
    <DataTable
      columns={[
        { header: 'Name', render: (row) => row.name },
        { header: 'Type', render: (row) => row.type },
        { header: 'TTL', render: (row) => row.ttl },
        {
          header: 'Values',
          render: (row) => (
            <div className="space-y-1 text-xs text-[var(--color-ink-muted)]">
              {Array.isArray(row.values) ? row.values.map((value) => <div key={value}>{value}</div>) : row.values || '-'}
            </div>
          ),
        },
      ]}
      emptyMessage="No records found for this zone."
      rowKey={(row, index) => `${row.name}-${row.type}-${index}`}
      rows={records}
    />
  );
}

export default function AzurePage() {
  const [inventoryBySection, setInventoryBySection] = useState(createInventoryState);
  const [zones, setZones] = useState([]);
  const [dnsSectionExpanded, setDnsSectionExpanded] = useState(false);
  const [expandedInventorySections, setExpandedInventorySections] = useState({});
  const [zonesLoaded, setZonesLoaded] = useState(false);
  const [loadingZones, setLoadingZones] = useState(false);
  const [zoneError, setZoneError] = useState('');
  const [recordsByZone, setRecordsByZone] = useState({});
  const [recordErrors, setRecordErrors] = useState({});
  const [recordLoading, setRecordLoading] = useState({});
  const [expandedZone, setExpandedZone] = useState('');

  async function loadZones(forceRefresh = false) {
    if ((!forceRefresh && zonesLoaded) || loadingZones) {
      return;
    }

    setLoadingZones(true);
    setZoneError('');

    try {
      const result = await getJson('/api/azure/dns-zones');
      const zoneList = Array.isArray(result.data) ? result.data : [];
      const zonesWithCounts = await Promise.all(
        zoneList.map(async (zone) => {
          try {
            const recordsResult = await getJson(
              `/api/azure/dns-zones/records?resourceGroup=${encodeURIComponent(zone.resourceGroup)}&zoneName=${encodeURIComponent(zone.name)}`
            );
            return {
              ...zone,
              recordCount: typeof recordsResult.count === 'number' ? recordsResult.count : null,
            };
          } catch {
            return { ...zone, recordCount: null };
          }
        })
      );

      setZones(zonesWithCounts);
      setZonesLoaded(true);
    } catch (requestError) {
      setZoneError(requestError.message);
    } finally {
      setLoadingZones(false);
    }
  }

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
    setExpandedInventorySections((current) => ({
      ...current,
      [section.key]: expanded,
    }));

    if (!expanded) {
      return;
    }

    void loadInventorySection(section.key, section.endpoint);
  }

  function renderRefreshButton(label, onRefresh, disabled) {
    return (
      <button className="action-button" disabled={disabled} onClick={onRefresh} type="button">
        Refresh {label}
      </button>
    );
  }

  async function toggleRecords(zone) {
    const key = zoneRecordKey(zone.resourceGroup, zone.name);

    if (expandedZone === key) {
      setExpandedZone('');
      return;
    }

    setExpandedZone(key);

    if (recordsByZone[key]) {
      return;
    }

    setRecordLoading((current) => ({ ...current, [key]: true }));
    setRecordErrors((current) => ({ ...current, [key]: '' }));

    try {
      const result = await getJson(
        `/api/azure/dns-zones/records?resourceGroup=${encodeURIComponent(zone.resourceGroup)}&zoneName=${encodeURIComponent(zone.name)}&all=1`
      );
      setRecordsByZone((current) => ({ ...current, [key]: result.records || [] }));
    } catch (requestError) {
      setRecordErrors((current) => ({ ...current, [key]: requestError.message }));
    } finally {
      setRecordLoading((current) => ({ ...current, [key]: false }));
    }
  }

  return (
    <div className="space-y-6">
      <PageIntro
        aside={(
          <div className="surface-panel surface-panel-muted space-y-3">
            <div className="surface-panel-meta">Load strategy</div>
            <div className="surface-panel-title">DNS and inventory stay lazy until you open the section.</div>
            <div className="surface-panel-copy">
              Keep the route fast on first load, then expand only the Azure datasets you need to review. Portal links stay close to the relevant records.
            </div>
          </div>
        )}
        description="Review Azure DNS zones and platform inventory in on-demand sections so large datasets stay practical to scan and refresh."
        eyebrow="Platform Visibility"
        stats={[
          { label: 'DNS Detail', value: 'Inline', detail: 'Zone records expand below the summary list.' },
          { label: 'Inventory Sets', value: String(inventorySections.length), detail: 'Core Azure categories available on demand.' },
          { label: 'Refresh Model', value: 'Per Section', detail: 'Reload only the data that needs a fresh read.' },
        ]}
        title="Azure Operations"
      />

      <SectionCard
        actions={dnsSectionExpanded ? renderRefreshButton('resources', () => void loadZones(true), loadingZones) : null}
        collapsible
        defaultExpanded={false}
        onExpandedChange={(expanded) => {
          setDnsSectionExpanded(expanded);
          if (expanded) {
            void loadZones();
          }
        }}
        title="Azure DNS Zones"
        description="Load DNS zones only when needed, then inspect tags, record counts, and record inventories while keeping outbound portal access available per zone."
      >
        {!zonesLoaded && !loadingZones && !zoneError ? <StatusBanner tone="neutral">Expand this section to load Azure DNS zones.</StatusBanner> : null}
        {loadingZones ? <LoadingBlock label="Loading Azure DNS zones..." /> : null}
        {zoneError ? <StatusBanner tone="error">{zoneError}</StatusBanner> : null}
        {zonesLoaded && loadingZones ? <StatusBanner tone="neutral">Refreshing Azure DNS zones while keeping the current results visible.</StatusBanner> : null}
        {zonesLoaded ? (
          <DataTable
            columns={[
              { header: 'Name', render: (row) => row.name },
              { header: 'Resource Group', render: (row) => row.resourceGroup },
              { header: 'Tags', render: (row) => renderTags(row.tags) },
              { header: 'Record Count', render: (row) => row.recordCount ?? '-' },
              {
                header: 'Portal',
                render: (row) => (
                  <a
                    className="action-button"
                    href={`https://portal.azure.com/#@/resource/subscriptions/${encodeURIComponent(row.subscriptionId || '')}/resourceGroups/${encodeURIComponent(row.resourceGroup)}/providers/Microsoft.Network/dnszones/${encodeURIComponent(row.name)}`}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Open in Azure
                  </a>
                ),
              },
              {
                header: 'Records',
                render: (row) => {
                  const key = zoneRecordKey(row.resourceGroup, row.name);
                  return (
                    <button className="action-button" onClick={() => toggleRecords(row)} type="button">
                      {expandedZone === key ? 'Hide records' : 'Show records'}
                    </button>
                  );
                },
              },
            ]}
            emptyMessage="No Azure DNS zones were returned."
            rowKey={(row) => zoneRecordKey(row.resourceGroup, row.name)}
            rows={zones}
          />
        ) : null}
      </SectionCard>

      {zonesLoaded ? (
        <SectionCard
          collapsible
          title="Zone Record Detail"
          description="Expanded record detail is shown below the main list so you can keep zone context visible while drilling into record values."
        >
          {!expandedZone ? <StatusBanner tone="neutral">Select a zone above to inspect its records.</StatusBanner> : null}
          {expandedZone && recordLoading[expandedZone] ? <LoadingBlock label="Loading zone records..." /> : null}
          {expandedZone && recordErrors[expandedZone] ? <StatusBanner tone="error">{recordErrors[expandedZone]}</StatusBanner> : null}
          {expandedZone && !recordLoading[expandedZone] && !recordErrors[expandedZone] ? (
            <AzureRecordsTable records={recordsByZone[expandedZone] || []} />
          ) : null}
        </SectionCard>
      ) : null}

      {inventorySections.map((section) => {
        const sectionState = inventoryBySection[section.key];
        const isExpanded = Boolean(expandedInventorySections[section.key]);

        return (
          <SectionCard
            actions={
              isExpanded
                ? renderRefreshButton(section.title.toLowerCase(), () => void loadInventorySection(section.key, section.endpoint, true), sectionState.loading)
                : null
            }
            key={section.key}
            collapsible
            defaultExpanded={false}
            onExpandedChange={(expanded) => handleSectionExpanded(section, expanded)}
            title={section.title}
            description={section.description}
          >
            {!sectionState.loaded && !sectionState.loading && !sectionState.error ? (
              <StatusBanner tone="neutral">Expand this section to load {section.title.toLowerCase()}.</StatusBanner>
            ) : null}
            {sectionState.loading ? <LoadingBlock label={`Loading ${section.title.toLowerCase()}...`} /> : null}
            {sectionState.error ? <StatusBanner tone="error">{sectionState.error}</StatusBanner> : null}
            {sectionState.loaded ? (
              <div className="space-y-4">
                {sectionState.loading ? <StatusBanner tone="neutral">Refreshing {section.title.toLowerCase()} while keeping the current results visible.</StatusBanner> : null}
                <StatusBanner tone="neutral">Loaded {sectionState.totalCount} resources.</StatusBanner>
                <AzureInventoryTable hideResourceGroup={section.hideResourceGroup} resources={sectionState.resources} />
              </div>
            ) : null}
          </SectionCard>
        );
      })}
    </div>
  );
}
