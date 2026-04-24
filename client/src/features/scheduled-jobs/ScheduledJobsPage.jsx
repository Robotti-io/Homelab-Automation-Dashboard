import { useEffect, useState } from 'react';
import DataTable from '../../components/DataTable';
import LoadingBlock from '../../components/LoadingBlock';
import PageIntro from '../../components/PageIntro';
import SectionCard from '../../components/SectionCard';
import StatusBanner from '../../components/StatusBanner';
import { getJson, postJson, putJson } from '../../lib/api';

const JOB_FIELD_GROUPS = {
  'security-report': [
    { key: 'windowHours', label: 'Window Hours', type: 'number' },
    { key: 'topN', label: 'Top N Results', type: 'number' },
    { key: 'timeoutMs', label: 'Timeout (ms)', type: 'number' },
    { key: 'hostnames', label: 'Hostnames', type: 'list' },
    { key: 'thresholds.invalidRequests', label: 'Invalid Request Threshold', type: 'number' },
    { key: 'thresholds.totalRequests', label: 'Total Request Threshold', type: 'number' },
    { key: 'thresholds.invalidPct', label: 'Invalid Percentage Threshold', type: 'number' },
    { key: 'thresholds.distinctInvalidPaths', label: 'Distinct Invalid Paths Threshold', type: 'number' },
    { key: 'thresholds.minRequestsForRate', label: 'Minimum Requests For Rate', type: 'number' },
    { key: 'thresholds.hourlyBurstThreshold', label: 'Hourly Burst Threshold', type: 'number' },
  ],
  'analytics-report': [
    { key: 'lookbackDays', label: 'Lookback Days', type: 'number' },
    { key: 'topN', label: 'Top N Results', type: 'number' },
    { key: 'timeoutMs', label: 'Timeout (ms)', type: 'number' },
  ],
};

function formatTimestamp(value) {
  if (!value) {
    return 'Not yet';
  }

  return new Date(value).toLocaleString();
}

function cloneJobDraft(job) {
  return {
    enabled: job.enabled,
    schedule: {
      cron: job.schedule.cron,
      timezone: job.schedule.timezone,
    },
    parameters: JSON.parse(JSON.stringify(job.parameters)),
  };
}

function buildDrafts(jobs) {
  return jobs.reduce((drafts, job) => {
    drafts[job.jobId] = cloneJobDraft(job);
    return drafts;
  }, {});
}

function buildExpanded(jobs) {
  return jobs.reduce((acc, job) => {
    acc[job.jobId] = { config: false, secrets: false, history: false };
    return acc;
  }, {});
}

function getNestedValue(source, path) {
  return path.split('.').reduce((current, segment) => (current ? current[segment] : undefined), source);
}

function setNestedValue(source, path, value) {
  const segments = path.split('.');
  const nextValue = JSON.parse(JSON.stringify(source || {}));
  let cursor = nextValue;

  for (let index = 0; index < segments.length - 1; index += 1) {
    if (!cursor[segments[index]] || typeof cursor[segments[index]] !== 'object') {
      cursor[segments[index]] = {};
    }
    cursor = cursor[segments[index]];
  }

  cursor[segments[segments.length - 1]] = value;
  return nextValue;
}

function formatLabel(value) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function formatSecretLabel(value) {
  return formatLabel(value)
    .replace(/\bSmtp\b/g, 'SMTP')
    .replace(/\bIp\b/g, 'IP')
    .replace(/\bId\b/g, 'ID');
}

function flattenSecretFields(secretNode, path = []) {
  if (!secretNode || typeof secretNode !== 'object') {
    return [];
  }

  if (Object.prototype.hasOwnProperty.call(secretNode, 'configured')) {
    const fieldPath = path.join('.');
    return [{
      path: fieldPath,
      label: formatSecretLabel(fieldPath),
      configured: Boolean(secretNode.configured),
    }];
  }

  return Object.entries(secretNode).flatMap(([key, value]) => flattenSecretFields(value, [...path, key]));
}

function buildSecretsPayload(secretDraft) {
  return Object.entries(secretDraft || {}).reduce((payload, [path, value]) => {
    if (!value) {
      return payload;
    }

    return setNestedValue(payload, path, value);
  }, {});
}

function SummaryMetric({ label, value, detail }) {
  return (
    <div className="metric-card">
      <div className="metric-label">{label}</div>
      <div className="metric-value">{value}</div>
      <div className="text-xs text-[var(--color-ink-muted)]">{detail}</div>
    </div>
  );
}

export default function ScheduledJobsPage() {
  const [jobs, setJobs] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [secretDrafts, setSecretDrafts] = useState({});
  const [expanded, setExpanded] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingJobId, setSavingJobId] = useState('');
  const [savingSecretJobId, setSavingSecretJobId] = useState('');
  const [runningJobId, setRunningJobId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    loadJobsPage();
  }, []);

  async function loadJobsPage() {
    setLoading(true);
    setError('');

    try {
      const listResult = await getJson('/api/scheduled-jobs');
      const listedJobs = Array.isArray(listResult.data?.jobs) ? listResult.data.jobs : [];
      const detailResults = await Promise.all(listedJobs.map((job) => getJson(`/api/scheduled-jobs/${job.jobId}`)));
      const hydratedJobs = detailResults.map((result) => ({
        ...result.data.job,
        runs: Array.isArray(result.data.runs) ? result.data.runs : [],
      }));

      setJobs(hydratedJobs);
      setDrafts(buildDrafts(hydratedJobs));
      setExpanded(buildExpanded(hydratedJobs));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  function updateDraft(jobId, path, value) {
    setDrafts((current) => ({
      ...current,
      [jobId]: setNestedValue(current[jobId], path, value),
    }));
  }

  function toggleSection(jobId, section) {
    setExpanded((current) => ({
      ...current,
      [jobId]: {
        ...(current[jobId] || { config: false, secrets: false, history: false }),
        [section]: !((current[jobId] || {})[section]),
      },
    }));
  }

  function updateSecretDraft(jobId, path, value) {
    setSecretDrafts((current) => ({
      ...current,
      [jobId]: {
        ...(current[jobId] || {}),
        [path]: value,
      },
    }));
  }

  async function handleSaveConfig(jobId) {
    setSavingJobId(jobId);
    setError('');
    setMessage('');

    try {
      await putJson(`/api/scheduled-jobs/${jobId}/config`, drafts[jobId]);
      setMessage('Scheduled job configuration saved and scheduler state refreshed.');
      await loadJobsPage();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingJobId('');
    }
  }

  async function handleSaveSecrets(jobId) {
    const secretsPayload = {
      secrets: buildSecretsPayload(secretDrafts[jobId]),
    };

    if (!Object.keys(secretsPayload.secrets).length) {
      setError('Enter at least one secret value before saving.');
      return;
    }

    setSavingSecretJobId(jobId);
    setError('');
    setMessage('');

    try {
      await putJson(`/api/scheduled-jobs/${jobId}/secrets`, secretsPayload);
      setSecretDrafts((current) => ({
        ...current,
        [jobId]: {},
      }));
      setMessage('Scheduled job secrets saved. Existing values remain write-only.');
      await loadJobsPage();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingSecretJobId('');
    }
  }

  async function handleRunJob(jobId) {
    setRunningJobId(jobId);
    setError('');
    setMessage('');

    try {
      const result = await postJson(`/api/scheduled-jobs/${jobId}/run`, {});
      setMessage(result.data?.run?.status === 'skipped' ? 'Run request skipped because the job is already running.' : 'Manual run started. Status will refresh from the backend.');
      await loadJobsPage();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRunningJobId('');
    }
  }

  function renderField(jobId, field) {
    const value = getNestedValue(drafts[jobId]?.parameters, field.key);

    if (field.type === 'list') {
      return (
        <label className="space-y-2 text-sm text-[var(--color-ink-muted)]" key={field.key}>
          <span>{field.label}</span>
          <textarea
            aria-label={`${jobs.find((job) => job.jobId === jobId)?.name} ${field.label}`}
            className="field-input min-h-28"
            onChange={(event) => updateDraft(jobId, `parameters.${field.key}`, event.target.value.split('\n').map((entry) => entry.trim()).filter(Boolean))}
            value={Array.isArray(value) ? value.join('\n') : ''}
          />
        </label>
      );
    }

    return (
      <label className="space-y-2 text-sm text-[var(--color-ink-muted)]" key={field.key}>
        <span>{field.label}</span>
        <input
          aria-label={`${jobs.find((job) => job.jobId === jobId)?.name} ${field.label}`}
          className="field-input"
          onChange={(event) => updateDraft(jobId, `parameters.${field.key}`, field.type === 'number' ? Number(event.target.value) : event.target.value)}
          type={field.type}
          value={value ?? ''}
        />
      </label>
    );
  }

  if (loading) {
    return <LoadingBlock label="Loading scheduled jobs..." />;
  }

  return (
    <div className="space-y-6">
      <PageIntro
        aside={(
          <div className="surface-panel surface-panel-muted space-y-3">
            <div className="surface-panel-meta">Execution model</div>
            <div className="surface-panel-title">Configuration stays durable. Execution stays isolated.</div>
            <div className="surface-panel-copy">
              Each job keeps its own schedule, write-only secrets, and run history while the report execution moves into a child process to protect the main server loop.
            </div>
          </div>
        )}
        description="Configure recurring security and analytics reports, store required delivery secrets without read-back, trigger runs manually, and monitor recent execution history from one page."
        eyebrow="Operator Automation"
        stats={[
          { label: 'Built-in Jobs', value: String(jobs.length), detail: 'Security and analytics reporting ship as first-class jobs.' },
          { label: 'Secret Handling', value: 'Write-only', detail: 'Configured state is visible, raw values are not.' },
          { label: 'Execution', value: 'Child Process', detail: 'Runs are isolated from the Express event loop.' },
        ]}
        title="Scheduled Jobs"
      />

      {error ? <StatusBanner tone="error">{error}</StatusBanner> : null}
      {message ? <StatusBanner tone="success">{message}</StatusBanner> : null}

      {jobs.map((job) => {
        const draft = drafts[job.jobId];
        const fieldGroups = JOB_FIELD_GROUPS[job.jobId] || [];
        const secretFields = flattenSecretFields(job.secrets);
        const expandedState = expanded[job.jobId] || { config: false, secrets: false, history: false };
        const readinessTone = job.validation.isConfigComplete ? 'success' : 'warning';
        const executionTone = job.status.state === 'running' ? 'info' : job.status.lastOutcome === 'failed' ? 'error' : 'neutral';

        return (
          <SectionCard
            title={job.name}
            key={job.jobId}
            description={`Job ID: ${job.jobId}`}
            actions={(
              <>
                <button className="action-button" onClick={() => toggleSection(job.jobId, 'config')} type="button">
                  {expandedState.config ? 'Hide configuration' : 'Edit configuration'}
                </button>
                <button className="action-button" onClick={() => toggleSection(job.jobId, 'secrets')} type="button">
                  {expandedState.secrets ? 'Hide secrets' : 'Manage secrets'}
                </button>
                <button className="action-button" onClick={() => toggleSection(job.jobId, 'history')} type="button">
                  {expandedState.history ? 'Hide history' : 'View history'}
                </button>
                <button
                  className="action-button action-button-primary"
                  disabled={runningJobId === job.jobId || job.status.state === 'running' || !job.validation.isConfigComplete || !job.enabled}
                  onClick={() => handleRunJob(job.jobId)}
                  type="button"
                >
                  Run now
                </button>
              </>
            )}
          >
            <div className="space-y-5">
              <div className="grid gap-4 xl:grid-cols-4">
                <SummaryMetric label="Job Status" value={job.enabled ? 'Enabled' : 'Disabled'} detail={`Next run: ${job.nextRunAt ? formatTimestamp(job.nextRunAt) : 'Not scheduled'}`} />
                <SummaryMetric label="Current State" value={job.status.state} detail={`Last outcome: ${job.status.lastOutcome || 'Not yet'}`} />
                <SummaryMetric label="Last Completed" value={formatTimestamp(job.status.lastCompletedAt)} detail={`Current run: ${job.status.currentRunId || 'None'}`} />
                <SummaryMetric label="Config Readiness" value={job.validation.isConfigComplete ? 'Ready' : 'Incomplete'} detail={job.validation.missingFields.length ? job.validation.missingFields.join(', ') : 'All required runtime inputs are configured.'} />
              </div>

              <div className="grid gap-4 xl:grid-cols-2">
                <StatusBanner tone={readinessTone}>
                  Configuration readiness: {job.validation.isConfigComplete ? 'Ready to run' : `Missing ${job.validation.missingFields.join(', ')}`}
                </StatusBanner>
                <StatusBanner tone={executionTone}>
                  Execution status: {job.status.state === 'running' ? 'Currently running' : `Last outcome ${job.status.lastOutcome || 'not recorded yet'}`}
                </StatusBanner>
              </div>

              {expandedState.config ? (
                <div className="space-y-4 rounded-lg border border-[var(--color-border-subtle)]/60 bg-black/10 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-white">Configuration</div>
                      <div className="text-sm text-[var(--color-ink-muted)]">
                        Update cron scheduling, non-secret parameters, and runtime behavior. Saving immediately refreshes the active scheduler registrations.
                      </div>
                    </div>
                    <button className="action-button action-button-primary" disabled={savingJobId === job.jobId} onClick={() => handleSaveConfig(job.jobId)} type="button">
                      Save configuration
                    </button>
                  </div>

                  <div className="grid gap-4 xl:grid-cols-2">
                    <label className="space-y-2 text-sm text-[var(--color-ink-muted)]">
                      <span>Enabled</span>
                      <select
                        aria-label={`${job.name} Enabled`}
                        className="field-input"
                        onChange={(event) => updateDraft(job.jobId, 'enabled', event.target.value === 'true')}
                        value={String(draft.enabled)}
                      >
                        <option value="true">Enabled</option>
                        <option value="false">Disabled</option>
                      </select>
                    </label>

                    <label className="space-y-2 text-sm text-[var(--color-ink-muted)]">
                      <span>Cron Expression</span>
                      <input
                        aria-label={`${job.name} Cron Expression`}
                        className="field-input"
                        onChange={(event) => updateDraft(job.jobId, 'schedule.cron', event.target.value)}
                        value={draft.schedule.cron}
                      />
                    </label>

                    <label className="space-y-2 text-sm text-[var(--color-ink-muted)]">
                      <span>Timezone</span>
                      <input
                        aria-label={`${job.name} Timezone`}
                        className="field-input"
                        onChange={(event) => updateDraft(job.jobId, 'schedule.timezone', event.target.value)}
                        value={draft.schedule.timezone}
                      />
                    </label>

                    <label className="space-y-2 text-sm text-[var(--color-ink-muted)]">
                      <span>Email From</span>
                      <input
                        aria-label={`${job.name} Email From`}
                        className="field-input"
                        onChange={(event) => updateDraft(job.jobId, 'parameters.email.from', event.target.value)}
                        value={draft.parameters.email.from}
                      />
                    </label>

                    <label className="space-y-2 text-sm text-[var(--color-ink-muted)] xl:col-span-2">
                      <span>Email Recipients</span>
                      <textarea
                        aria-label={`${job.name} Email Recipients`}
                        className="field-input min-h-28"
                        onChange={(event) => updateDraft(job.jobId, 'parameters.email.to', event.target.value.split('\n').map((entry) => entry.trim()).filter(Boolean))}
                        value={draft.parameters.email.to.join('\n')}
                      />
                    </label>

                    <label className="space-y-2 text-sm text-[var(--color-ink-muted)]">
                      <span>Email Subject Prefix</span>
                      <input
                        aria-label={`${job.name} Email Subject Prefix`}
                        className="field-input"
                        onChange={(event) => updateDraft(job.jobId, 'parameters.email.subjectPrefix', event.target.value)}
                        value={draft.parameters.email.subjectPrefix}
                      />
                    </label>

                    <label className="space-y-2 text-sm text-[var(--color-ink-muted)]">
                      <span>Database Host</span>
                      <input
                        aria-label={`${job.name} Database Host`}
                        className="field-input"
                        onChange={(event) => updateDraft(job.jobId, 'parameters.database.host', event.target.value)}
                        value={draft.parameters.database.host}
                      />
                    </label>

                    <label className="space-y-2 text-sm text-[var(--color-ink-muted)]">
                      <span>Database Port</span>
                      <input
                        aria-label={`${job.name} Database Port`}
                        className="field-input"
                        onChange={(event) => updateDraft(job.jobId, 'parameters.database.port', Number(event.target.value))}
                        type="number"
                        value={draft.parameters.database.port}
                      />
                    </label>

                    <label className="space-y-2 text-sm text-[var(--color-ink-muted)]">
                      <span>Database User</span>
                      <input
                        aria-label={`${job.name} Database User`}
                        className="field-input"
                        onChange={(event) => updateDraft(job.jobId, 'parameters.database.user', event.target.value)}
                        value={draft.parameters.database.user}
                      />
                    </label>

                    <label className="space-y-2 text-sm text-[var(--color-ink-muted)]">
                      <span>Database Name</span>
                      <input
                        aria-label={`${job.name} Database Name`}
                        className="field-input"
                        onChange={(event) => updateDraft(job.jobId, 'parameters.database.name', event.target.value)}
                        value={draft.parameters.database.name}
                      />
                    </label>

                    <label className="space-y-2 text-sm text-[var(--color-ink-muted)]">
                      <span>SMTP Host</span>
                      <input
                        aria-label={`${job.name} SMTP Host`}
                        className="field-input"
                        onChange={(event) => updateDraft(job.jobId, 'parameters.smtp.host', event.target.value)}
                        value={draft.parameters.smtp.host}
                      />
                    </label>

                    <label className="space-y-2 text-sm text-[var(--color-ink-muted)]">
                      <span>SMTP Port</span>
                      <input
                        aria-label={`${job.name} SMTP Port`}
                        className="field-input"
                        onChange={(event) => updateDraft(job.jobId, 'parameters.smtp.port', Number(event.target.value))}
                        type="number"
                        value={draft.parameters.smtp.port}
                      />
                    </label>

                    <label className="space-y-2 text-sm text-[var(--color-ink-muted)]">
                      <span>SMTP User</span>
                      <input
                        aria-label={`${job.name} SMTP User`}
                        className="field-input"
                        onChange={(event) => updateDraft(job.jobId, 'parameters.smtp.user', event.target.value)}
                        value={draft.parameters.smtp.user}
                      />
                    </label>

                    <label className="space-y-2 text-sm text-[var(--color-ink-muted)]">
                      <span>SMTP Secure</span>
                      <select
                        aria-label={`${job.name} SMTP Secure`}
                        className="field-input"
                        onChange={(event) => updateDraft(job.jobId, 'parameters.smtp.secure', event.target.value === 'true')}
                        value={String(draft.parameters.smtp.secure)}
                      >
                        <option value="false">False</option>
                        <option value="true">True</option>
                      </select>
                    </label>

                    <label className="space-y-2 text-sm text-[var(--color-ink-muted)]">
                      <span>SMTP Require TLS</span>
                      <select
                        aria-label={`${job.name} SMTP Require TLS`}
                        className="field-input"
                        onChange={(event) => updateDraft(job.jobId, 'parameters.smtp.requireTls', event.target.value === 'true')}
                        value={String(draft.parameters.smtp.requireTls)}
                      >
                        <option value="true">True</option>
                        <option value="false">False</option>
                      </select>
                    </label>

                    {fieldGroups.map((field) => renderField(job.jobId, field))}
                  </div>
                </div>
              ) : null}

              {expandedState.secrets ? (
                <div className="space-y-4 rounded-lg border border-[var(--color-border-subtle)]/60 bg-black/10 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-white">Secrets</div>
                      <div className="text-sm text-[var(--color-ink-muted)]">
                        Required secret names come from the backend schema. Values stay write-only after save.
                      </div>
                    </div>
                    <button className="action-button action-button-primary" disabled={savingSecretJobId === job.jobId} onClick={() => handleSaveSecrets(job.jobId)} type="button">
                      Save secrets
                    </button>
                  </div>

                  <div className="grid gap-4 xl:grid-cols-2">
                    {secretFields.map((field) => (
                      <label className="space-y-2 text-sm text-[var(--color-ink-muted)]" key={field.path}>
                        <span>{field.label}</span>
                        <input
                          aria-label={`${job.name} ${field.label}`}
                          className="field-input"
                          onChange={(event) => updateSecretDraft(job.jobId, field.path, event.target.value)}
                          type="password"
                          value={secretDrafts[job.jobId]?.[field.path] || ''}
                        />
                      </label>
                    ))}
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    {secretFields.map((field) => (
                      <StatusBanner key={`${field.path}-status`} tone={field.configured ? 'success' : 'warning'}>
                        {field.label}: {field.configured ? 'Configured' : 'Missing'}
                      </StatusBanner>
                    ))}
                  </div>
                </div>
              ) : null}

              {expandedState.history ? (
                <div className="space-y-4 rounded-lg border border-[var(--color-border-subtle)]/60 bg-black/10 p-4">
                  <div>
                    <div className="text-sm font-semibold text-white">Run History</div>
                    <div className="text-sm text-[var(--color-ink-muted)]">
                      Monitor the latest run attempts and overlap skips without leaving the job card.
                    </div>
                  </div>
                  <DataTable
                    columns={[
                      { header: 'Status', render: (row) => row.status },
                      { header: 'Trigger', render: (row) => row.triggerType },
                      { header: 'Started', render: (row) => formatTimestamp(row.startedAt) },
                      { header: 'Completed', render: (row) => formatTimestamp(row.completedAt) },
                      { header: 'Duration', render: (row) => (row.durationMs == null ? '-' : `${row.durationMs} ms`) },
                      { header: 'Summary', render: (row) => row.summary || row.errorMessage || '-' },
                    ]}
                    emptyMessage="No runs have been recorded for this job yet."
                    rowKey={(row) => row.runId}
                    rows={job.runs || []}
                  />
                </div>
              ) : null}

              {!expandedState.config && !expandedState.secrets && !expandedState.history ? (
                <div className="grid gap-4 xl:grid-cols-3">
                  <div className="rounded-lg border border-[var(--color-border-subtle)]/60 bg-black/10 p-4">
                    <div className="text-xs uppercase tracking-[0.2em] text-[var(--color-ink-muted)]">Configuration</div>
                    <div className="mt-2 text-sm text-[var(--color-ink-muted)]">
                      {job.validation.isConfigComplete ? 'Runtime configuration is complete.' : `Missing: ${job.validation.missingFields.join(', ')}`}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--color-border-subtle)]/60 bg-black/10 p-4">
                    <div className="text-xs uppercase tracking-[0.2em] text-[var(--color-ink-muted)]">Secrets</div>
                    <div className="mt-2 text-sm text-[var(--color-ink-muted)]">
                      {secretFields.filter((field) => field.configured).length} of {secretFields.length} required secret values configured.
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--color-border-subtle)]/60 bg-black/10 p-4">
                    <div className="text-xs uppercase tracking-[0.2em] text-[var(--color-ink-muted)]">Recent Activity</div>
                    <div className="mt-2 text-sm text-[var(--color-ink-muted)]">
                      {job.runs && job.runs.length
                        ? `${formatTimestamp(job.runs[0].startedAt)} - ${job.runs[0].status}`
                        : 'No runs recorded yet.'}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </SectionCard>
        );
      })}
    </div>
  );
}
