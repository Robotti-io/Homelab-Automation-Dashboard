import { useEffect, useMemo, useState } from 'react';
import DataTable from '../../components/DataTable';
import LoadingBlock from '../../components/LoadingBlock';
import PageIntro from '../../components/PageIntro';
import SectionCard from '../../components/SectionCard';
import StatusBanner from '../../components/StatusBanner';
import { deleteJson, getJson, postJson, putJson } from '../../lib/api';

const EMPTY_SUMMARY = {
  counts: {
    networks: 0,
    hosts: 0,
    dnsRecords: 0,
    firewallRules: 0,
    websites: 0,
    relationships: 0,
  },
  activeSources: {},
  warnings: [],
  conflicts: [],
  networks: [],
  hosts: [],
  dnsRecords: [],
  firewallRules: [],
  websites: [],
  relationships: [],
};

const EMPTY_RELATIONSHIPS = {
  relationships: [],
  warnings: [],
};

const CHANGE_LABELS = {
  networks: 'Networks',
  hosts: 'Hosts',
  dnsRecords: 'DNS Records',
  firewallRules: 'Firewall Rules',
  websites: 'Websites',
  relationships: 'Relationships',
};

function SummaryMetric({ label, value }) {
  return (
    <div className="metric-card">
      <div className="metric-label">{label}</div>
      <div className="metric-value">{value}</div>
    </div>
  );
}

function NoteButton({ onClick, note }) {
  return (
    <button className="action-button" onClick={onClick} type="button">
      {note ? 'Edit note' : 'Add note'}
    </button>
  );
}

export default function InventoryPage() {
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [relationships, setRelationships] = useState(EMPTY_RELATIONSHIPS);
  const [importSources, setImportSources] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [previewResult, setPreviewResult] = useState(null);
  const [selectedSourceType, setSelectedSourceType] = useState('opnsense');
  const [selectedFile, setSelectedFile] = useState(null);
  const [pendingImport, setPendingImport] = useState(null);
  const [relationshipFilter, setRelationshipFilter] = useState('');
  const [selectedNote, setSelectedNote] = useState(null);
  const [noteDraft, setNoteDraft] = useState('');

  useEffect(() => {
    loadInventoryPage();
  }, []);

  const entityLabelLookup = useMemo(() => {
    const lookup = new Map();
    summary.networks.forEach((entity) => lookup.set(entity.id, entity.name || entity.cidr || entity.id));
    summary.hosts.forEach((entity) => lookup.set(entity.id, entity.fqdn || entity.hostname || entity.primaryIp || entity.id));
    summary.dnsRecords.forEach((entity) => lookup.set(entity.id, `${entity.fqdn} (${entity.type})`));
    summary.firewallRules.forEach((entity) => lookup.set(entity.id, entity.description || entity.id));
    summary.websites.forEach((entity) => lookup.set(entity.id, entity.externalHostname || entity.id));
    return lookup;
  }, [summary]);

  const filteredRelationships = useMemo(() => {
    const filter = relationshipFilter.trim().toLowerCase();

    if (!filter) {
      return relationships.relationships;
    }

    return relationships.relationships.filter((relationship) => {
      const haystack = [
        relationship.relationshipType,
        relationship.status,
        relationship.detail,
        relationship.unresolvedTarget,
        entityLabelLookup.get(relationship.fromId),
        entityLabelLookup.get(relationship.toId),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(filter);
    });
  }, [entityLabelLookup, relationshipFilter, relationships]);

  const previewRows = previewResult
    ? Object.entries(previewResult.changes).map(([entityType, change]) => ({
      entityType,
      ...change.counts,
    }))
    : [];

  async function loadInventoryPage() {
    setLoading(true);
    setError('');

    try {
      const [summaryResult, relationshipResult, importSourceResult] = await Promise.all([
        getJson('/api/inventory/summary'),
        getJson('/api/inventory/relationships'),
        getJson('/api/inventory/import-sources'),
      ]);

      setSummary(summaryResult.data || EMPTY_SUMMARY);
      setRelationships(relationshipResult.data || EMPTY_RELATIONSHIPS);
      setImportSources(Array.isArray(importSourceResult.data) ? importSourceResult.data : []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  async function buildImportPayload() {
    if (!selectedFile) {
      throw new Error('Choose a source export file before previewing or applying.');
    }

    const selectedSource = importSources.find((source) => source.sourceType === selectedSourceType);
    if (selectedSource && selectedFile.size > selectedSource.maxBytes) {
      throw new Error(`${selectedSource.label} imports are limited to ${selectedSource.maxBytes} bytes.`);
    }

    return {
      sourceType: selectedSourceType,
      fileName: selectedFile.name,
      content: await selectedFile.text(),
    };
  }

  function handleFileSelection(event) {
    const file = event.target.files && event.target.files[0];
    const selectedSource = importSources.find((source) => source.sourceType === selectedSourceType);

    setPreviewResult(null);
    setPendingImport(null);

    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (selectedSource && file.size > selectedSource.maxBytes) {
      setSelectedFile(null);
      setError(`${selectedSource.label} imports are limited to ${selectedSource.maxBytes} bytes.`);
      return;
    }

    setError('');
    setSelectedFile(file);
  }

  async function handlePreviewImport(event) {
    event.preventDefault();

    setSaving(true);
    setError('');
    setMessage('');

    try {
      const payload = await buildImportPayload();
      const result = await postJson('/api/inventory/imports/preview', payload);
      setPendingImport(payload);
      setPreviewResult(result.data || null);
      setMessage('Preview generated. Review the change summary before applying the import.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleApplyImport() {
    setSaving(true);
    setError('');
    setMessage('');

    try {
      const payload = pendingImport || (await buildImportPayload());
      const result = await postJson('/api/inventory/imports/apply', payload);
      setPreviewResult(result.data || null);
      setMessage('Import applied. Inventory views and relationships were refreshed from the latest source snapshot.');
      await loadInventoryPage();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteImportSource(sourceType) {
    if (!window.confirm(`Remove the retained ${sourceType} dataset?`)) {
      return;
    }

    try {
      setSaving(true);
      setError('');
      setMessage('');
      await deleteJson(`/api/inventory/imports/${sourceType}`);
      if (previewResult && previewResult.snapshot.sourceType === sourceType) {
        setPreviewResult(null);
      }
      setMessage(`Removed the retained ${sourceType} dataset.`);
      await loadInventoryPage();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  function beginNoteEdit(entityType, entity) {
    setSelectedNote({
      entityType,
      entityId: entity.id,
      label: entity.name || entity.hostname || entity.fqdn || entity.externalHostname || entity.description || entity.id,
    });
    setNoteDraft(entity.note || '');
  }

  async function handleSaveNote(event) {
    event.preventDefault();
    if (!selectedNote) {
      return;
    }

    setSaving(true);
    setError('');
    setMessage('');

    try {
      await putJson('/api/inventory/notes', {
        entityType: selectedNote.entityType,
        entityId: selectedNote.entityId,
        note: noteDraft,
      });
      setMessage('Note updated.');
      await loadInventoryPage();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageIntro
        aside={(
          <div className="surface-panel surface-panel-muted space-y-3">
            <div className="surface-panel-meta">Source of truth</div>
            <div className="surface-panel-title">Imports stay authoritative. Notes stay operator-owned.</div>
            <div className="surface-panel-copy">
              Preview infrastructure exports before applying them, review derived entities and relationships, then add notes without overwriting imported values.
            </div>
          </div>
        )}
        description="Import infrastructure exports, preview the resulting changes, inspect the current derived inventory, and keep operator context attached to the entities that need it."
        eyebrow="Configuration Intelligence"
        stats={[
          { label: 'Import Modes', value: 'Preview + Apply', detail: 'Review the change summary before writing a new snapshot.' },
          { label: 'Inventory Scope', value: 'Derived', detail: 'Networks, hosts, DNS, websites, rules, and relationships.' },
          { label: 'Operator Context', value: 'Notes', detail: 'Attach local knowledge without changing imported values.' },
        ]}
        title="Inventory Operations"
      />

      <SectionCard
        collapsible
        title="Configuration Imports"
        description="Import OPNSense, Windows DNS, and NGINX exports, preview the derived inventory changes, and apply authoritative source snapshots without uploading raw files directly to the backend."
      >
        <form className="grid gap-4 lg:grid-cols-[220px_1fr_auto_auto]" onSubmit={handlePreviewImport}>
          <select aria-label="Import source type" className="field-input" onChange={(event) => setSelectedSourceType(event.target.value)} value={selectedSourceType}>
            {importSources.map((source) => (
              <option key={source.sourceType} value={source.sourceType}>
                {source.label}
              </option>
            ))}
          </select>
          <input aria-label="Import source file" className="field-input" onChange={handleFileSelection} type="file" />
          <button className="action-button" disabled={saving || !selectedFile} type="submit">
            Preview import
          </button>
          <button className="action-button action-button-primary" disabled={saving || !selectedFile} onClick={handleApplyImport} type="button">
            Apply import
          </button>
        </form>

        {loading ? <LoadingBlock label="Loading inventory imports..." /> : null}
        {error ? <StatusBanner tone="error">{error}</StatusBanner> : null}
        {message ? <StatusBanner tone="success">{message}</StatusBanner> : null}

        {!loading ? (
          <div className="grid gap-4 lg:grid-cols-3">
            {importSources.map((source) => {
              const activeSummary = summary.activeSources[source.sourceType];
              return (
                <div key={source.sourceType} className="surface-panel surface-panel-muted">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="metric-label">{source.label}</div>
                      <div className="mt-3 text-sm leading-6 text-[var(--color-ink-muted)]">{source.description}</div>
                    </div>
                    {source.active ? <span className="status-pill status-pill-success">Active</span> : null}
                  </div>
                  <div className="mt-5 space-y-2 text-sm text-[var(--color-ink-muted)]">
                    <div>Max size: {source.maxBytes} bytes</div>
                    <div>Accepted: {source.acceptedExtensions.join(', ')}</div>
                    <div>Imported: {activeSummary ? activeSummary.importedAt : 'Not imported yet'}</div>
                    <div>File: {activeSummary ? activeSummary.fileName : '-'}</div>
                  </div>
                  {source.active ? (
                    <div className="mt-4 flex flex-wrap gap-3">
                      <button className="action-button action-button-danger" onClick={() => handleDeleteImportSource(source.sourceType)} type="button">
                        Remove dataset
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}
      </SectionCard>

      <SectionCard
        collapsible
        title="Preview Results"
        description="Review creates, updates, unchanged items, removals, warnings, and conflicts before applying a source snapshot."
      >
        {!previewResult ? <StatusBanner tone="neutral">Select a source and file to generate a preview.</StatusBanner> : null}

        {previewResult ? (
          <div className="space-y-5">
            <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
              {Object.entries(previewResult.summary.counts).map(([key, value]) => (
                <SummaryMetric key={key} label={CHANGE_LABELS[key] || key} value={value} />
              ))}
            </div>

            <DataTable
              columns={[
                { header: 'Entity', render: (row) => CHANGE_LABELS[row.entityType] || row.entityType },
                { header: 'Created', render: (row) => row.created },
                { header: 'Updated', render: (row) => row.updated },
                { header: 'Unchanged', render: (row) => row.unchanged },
                { header: 'Removed', render: (row) => row.removed },
              ]}
              emptyMessage="No change summary is available."
              rowKey={(row) => row.entityType}
              rows={previewRows}
            />

            {previewResult.warnings.length ? (
              <DataTable
                columns={[
                  { header: 'Severity', render: (row) => row.severity },
                  { header: 'Message', render: (row) => row.message },
                  { header: 'Target', render: (row) => row.target || '-' },
                ]}
                emptyMessage="No warnings were reported."
                rowKey={(row, index) => `${row.code}-${row.target}-${index}`}
                rows={previewResult.warnings}
              />
            ) : null}

            {previewResult.conflicts.length ? (
              <DataTable
                columns={[
                  { header: 'Severity', render: (row) => row.severity },
                  { header: 'Message', render: (row) => row.message },
                  { header: 'Target', render: (row) => row.target || '-' },
                ]}
                emptyMessage="No conflicts were reported."
                rowKey={(row, index) => `${row.code}-${row.target}-${index}`}
                rows={previewResult.conflicts}
              />
            ) : null}
          </div>
        ) : null}
      </SectionCard>

      <SectionCard
        collapsible
        title="Inventory Overview"
        description="Inspect the latest derived inventory entities created from retained source snapshots and any legacy manual networks that still exist in the local dataset."
      >
        <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
          {Object.entries(summary.counts).map(([key, value]) => (
            <SummaryMetric key={key} label={CHANGE_LABELS[key] || key} value={value} />
          ))}
        </div>

        {summary.warnings.length ? <StatusBanner tone="warning">{summary.warnings.length} unresolved relationships or source warnings need review.</StatusBanner> : null}
        {summary.conflicts.length ? <StatusBanner tone="error">{summary.conflicts.length} inventory conflicts were detected.</StatusBanner> : null}
      </SectionCard>

      <SectionCard
        collapsible
        title="Networks And Hosts"
        description="Read-only inventory structure derived from imported configuration and legacy manual network entries."
      >
        <div className="space-y-6">
          <DataTable
            columns={[
              { header: 'Network', render: (row) => row.name || '-' },
              { header: 'CIDR', render: (row) => row.cidr || '-' },
              { header: 'Interfaces', render: (row) => (row.interfaceNames || []).join(', ') || '-' },
              { header: 'Sources', render: (row) => (row.sourceTypes || []).join(', ') || '-' },
              { header: 'Note', render: (row) => <NoteButton note={row.note} onClick={() => beginNoteEdit('network', row)} /> },
            ]}
            emptyMessage="No networks are currently defined."
            rowKey={(row) => row.id}
            rows={summary.networks}
          />

          <DataTable
            columns={[
              { header: 'Host', render: (row) => row.hostname || row.fqdn || '-' },
              { header: 'FQDN', render: (row) => row.fqdn || '-' },
              { header: 'IP Addresses', render: (row) => (row.ipAddresses || []).join(', ') || '-' },
              {
                header: 'Networks',
                render: (row) =>
                  (row.networkIds || [])
                    .map((networkId) => summary.networks.find((network) => network.id === networkId)?.name || networkId)
                    .join(', ') || '-',
              },
              { header: 'Sources', render: (row) => (row.sourceTypes || []).join(', ') || '-' },
              { header: 'Note', render: (row) => <NoteButton note={row.note} onClick={() => beginNoteEdit('host', row)} /> },
            ]}
            emptyMessage="No hosts are currently derived from the retained source snapshots."
            rowKey={(row) => row.id}
            rows={summary.hosts}
          />
        </div>
      </SectionCard>

      <SectionCard
        collapsible
        title="DNS And Websites"
        description="Review derived DNS records and externally exposed websites alongside their internal proxy targets."
      >
        <div className="space-y-6">
          <DataTable
            columns={[
              { header: 'Record', render: (row) => row.fqdn || '-' },
              { header: 'Type', render: (row) => row.type || '-' },
              { header: 'Value', render: (row) => row.value || row.target || '-' },
              { header: 'TTL', render: (row) => row.ttl || '-' },
              { header: 'Note', render: (row) => <NoteButton note={row.note} onClick={() => beginNoteEdit('dnsRecord', row)} /> },
            ]}
            emptyMessage="No DNS records are currently retained."
            rowKey={(row) => row.id}
            rows={summary.dnsRecords}
          />

          <DataTable
            columns={[
              { header: 'Website', render: (row) => row.externalHostname || '-' },
              { header: 'Class', render: (row) => row.classification || '-' },
              { header: 'Listeners', render: (row) => (row.listeners || []).join(', ') || '-' },
              { header: 'Upstreams', render: (row) => (row.upstreamTargets || []).join(', ') || '-' },
              { header: 'Redirects', render: (row) => (row.redirects || []).join(', ') || '-' },
              { header: 'Note', render: (row) => <NoteButton note={row.note} onClick={() => beginNoteEdit('website', row)} /> },
            ]}
            emptyMessage="No NGINX websites are currently retained."
            rowKey={(row) => row.id}
            rows={summary.websites}
          />
        </div>
      </SectionCard>

      <SectionCard
        collapsible
        title="Firewall Rules"
        description="Inspect normalized OPNSense firewall rules and the parsed source and destination references used for relationship matching."
      >
        <DataTable
          columns={[
            { header: 'Description', render: (row) => row.description || '-' },
            { header: 'Action', render: (row) => row.action || '-' },
            { header: 'Interfaces', render: (row) => (row.interfaceNames || []).join(', ') || '-' },
            { header: 'Source', render: (row) => row.source?.value || row.source?.kind || '-' },
            { header: 'Destination', render: (row) => `${row.destination?.value || row.destination?.kind || '-'}${row.destination?.port ? `:${row.destination.port}` : ''}` },
            { header: 'Note', render: (row) => <NoteButton note={row.note} onClick={() => beginNoteEdit('firewallRule', row)} /> },
          ]}
          emptyMessage="No firewall rules are currently retained."
          rowKey={(row) => row.id}
          rows={summary.firewallRules}
        />
      </SectionCard>

      <SectionCard
        collapsible
        title="Relationships"
        description="Trace how DNS names, websites, upstreams, hosts, networks, and firewall rules connect after the latest source snapshots are reconciled."
      >
        <div className="space-y-5">
          <input
            className="field-input"
            onChange={(event) => setRelationshipFilter(event.target.value)}
            placeholder="Filter relationships by type, entity, detail, or unresolved target"
            value={relationshipFilter}
          />

          <DataTable
            columns={[
              { header: 'Type', render: (row) => row.relationshipType },
              { header: 'From', render: (row) => entityLabelLookup.get(row.fromId) || row.fromId },
              {
                header: 'To',
                render: (row) => (row.toId ? entityLabelLookup.get(row.toId) || row.toId : row.unresolvedTarget || '-'),
              },
              { header: 'Status', render: (row) => row.status },
              { header: 'Detail', render: (row) => row.detail || '-' },
            ]}
            emptyMessage="No relationships matched the current filter."
            rowKey={(row) => row.id}
            rows={filteredRelationships}
          />
        </div>
      </SectionCard>

      <SectionCard
        collapsible
        title="Entity Notes"
        description="Attach operator context without overwriting the authoritative values imported from infrastructure exports."
      >
        {!selectedNote ? <StatusBanner tone="neutral">Select Add note or Edit note from any inventory table to annotate that entity.</StatusBanner> : null}
        {selectedNote ? (
            <form className="space-y-4" onSubmit={handleSaveNote}>
              <div className="surface-panel surface-panel-muted">
                <div className="metric-label">Editing Note</div>
                <div className="mt-3 text-lg font-semibold text-white">{selectedNote.label}</div>
                <div className="mt-1 text-sm text-[var(--color-ink-muted)]">{selectedNote.entityType}</div>
              </div>
            <textarea
              aria-label="Entity note"
              className="field-input min-h-32"
              onChange={(event) => setNoteDraft(event.target.value)}
              placeholder="Add operator context, caveats, or follow-up notes here."
              value={noteDraft}
            />
            <div className="flex flex-wrap gap-3">
              <button className="action-button action-button-primary" disabled={saving} type="submit">
                Save note
              </button>
              <button
                className="action-button"
                onClick={() => {
                  setSelectedNote(null);
                  setNoteDraft('');
                }}
                type="button"
              >
                Clear selection
              </button>
            </div>
          </form>
        ) : null}
      </SectionCard>
    </div>
  );
}
