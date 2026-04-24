import { useEffect, useState } from 'react';
import DataTable from '../../components/DataTable';
import LoadingBlock from '../../components/LoadingBlock';
import PageIntro from '../../components/PageIntro';
import SectionCard from '../../components/SectionCard';
import StatusBanner from '../../components/StatusBanner';
import { getJson, postJson } from '../../lib/api';

function formatRefreshTimestamp(timestamp) {
  if (!timestamp) {
    return 'Not refreshed yet';
  }

  return new Date(timestamp).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });
}

function renderStatusPill(status) {
  const tone = {
    success: 'status-pill-success',
    failed: 'status-pill-error',
    running: 'status-pill-info',
    pending: 'status-pill-warning',
    created: 'status-pill-neutral',
    canceled: 'status-pill-neutral',
    skipped: 'status-pill-neutral',
    manual: 'status-pill-neutral',
  };

  return <span className={`status-pill ${tone[status] || 'status-pill-neutral'}`}>{status || '-'}</span>;
}

function renderPipelineJobs(pipelineId, jobs) {
  if (!Array.isArray(jobs) || !jobs.length) {
    return '-';
  }

  return (
    <div className="pipeline-job-list">
      {jobs.map((job, index) => (
        <div key={`${pipelineId}-${job.name}-${index}`} className="pipeline-job-row">
          <span className="pipeline-job-name">{job.name || '-'}</span>
          {renderStatusPill(job.status)}
        </div>
      ))}
    </div>
  );
}

function DiffViewer({ title, fileDiffs }) {
  if (!fileDiffs || (typeof fileDiffs === 'object' && Object.keys(fileDiffs).length === 0)) {
    return <StatusBanner tone="warning">No diff data found for the selected merge request.</StatusBanner>;
  }

  if (typeof fileDiffs === 'string') {
    return (
      <div className="surface-panel surface-panel-muted">
        <pre className="text-sm text-[var(--color-ink-muted)]">{fileDiffs}</pre>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="surface-panel surface-panel-muted text-sm text-[var(--color-ink-muted)]">{title}</div>
      {Object.entries(fileDiffs).map(([filename, diff]) => (
        <div key={filename} className="surface-panel surface-panel-muted space-y-3">
          <div className="detail-panel-meta">{filename}</div>
          <pre className="text-sm text-[var(--color-ink-muted)]">{diff}</pre>
        </div>
      ))}
    </div>
  );
}

export default function GitLabPage() {
  const refreshIntervalSeconds = 60;
  const [pipelineRows, setPipelineRows] = useState([]);
  const [pipelineLoading, setPipelineLoading] = useState(false);
  const [pipelineError, setPipelineError] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState(refreshIntervalSeconds);

  const [automergeRows, setAutomergeRows] = useState([]);
  const [automergeLoading, setAutomergeLoading] = useState(false);
  const [automergeError, setAutomergeError] = useState('');

  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState('');
  const [expandedUsername, setExpandedUsername] = useState('');
  const [mrsByUsername, setMrsByUsername] = useState({});
  const [mrsLoading, setMrsLoading] = useState({});
  const [mrsError, setMrsError] = useState({});
  const [mrsLastUpdated, setMrsLastUpdated] = useState({});
  const [selectedDiff, setSelectedDiff] = useState(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffError, setDiffError] = useState('');

  useEffect(() => {
    loadUsers();
  }, []);

  useEffect(() => {
    if (!autoRefresh) {
      setSecondsRemaining(refreshIntervalSeconds);
      return undefined;
    }

    let refreshTimeout;
    let countdownInterval;
    let cancelled = false;

    async function runRefreshLoop() {
      await loadPipelineStatus();

      if (cancelled) {
        return;
      }

      setSecondsRemaining(refreshIntervalSeconds);

      countdownInterval = setInterval(() => {
        setSecondsRemaining((current) => (current > 1 ? current - 1 : 1));
      }, 1000);

      refreshTimeout = setTimeout(async () => {
        clearInterval(countdownInterval);
        if (!cancelled) {
          await runRefreshLoop();
        }
      }, refreshIntervalSeconds * 1000);
    }

    void runRefreshLoop();

    return () => {
      cancelled = true;
      clearInterval(countdownInterval);
      clearTimeout(refreshTimeout);
    };
  }, [autoRefresh]);

  async function loadPipelineStatus() {
    setPipelineLoading(true);
    setPipelineError('');

    try {
      const result = await getJson('/api/gitlab/pipeline-status');
      setPipelineRows(Array.isArray(result.data) ? result.data : []);
    } catch (requestError) {
      setPipelineError(requestError.message);
    } finally {
      setPipelineLoading(false);
    }
  }

  async function loadUsers() {
    setUsersLoading(true);
    setUsersError('');

    try {
      const result = await getJson('/api/gitlab/users');
      setUsers(Array.isArray(result.data) ? result.data : []);
    } catch (requestError) {
      setUsersError(requestError.message);
    } finally {
      setUsersLoading(false);
    }
  }

  async function runAutomerge() {
    setAutomergeLoading(true);
    setAutomergeError('');

    try {
      const result = await postJson('/api/gitlab/automerge');
      setAutomergeRows(Array.isArray(result.data) ? result.data : []);
    } catch (requestError) {
      setAutomergeError(requestError.message);
      setAutomergeRows([]);
    } finally {
      setAutomergeLoading(false);
    }
  }

  async function loadAssignedMrs(username) {
    setMrsLoading((current) => ({ ...current, [username]: true }));
    setMrsError((current) => ({ ...current, [username]: '' }));

    try {
      const result = await getJson(`/api/gitlab/assigned-mrs?username=${encodeURIComponent(username)}`);
      const rows = Array.isArray(result.data) ? result.data : [];

      setMrsByUsername((current) => ({ ...current, [username]: rows }));
      setMrsLastUpdated((current) => ({ ...current, [username]: Date.now() }));

      setSelectedDiff((current) => {
        if (!current) {
          return current;
        }

        const selectedMrStillVisible = rows.some(
          (row) => String(row.project_id) === String(current.projectId) && String(row.iid) === String(current.mrIid)
        );

        return selectedMrStillVisible ? current : null;
      });
    } catch (requestError) {
      setMrsError((current) => ({ ...current, [username]: requestError.message }));
    } finally {
      setMrsLoading((current) => ({ ...current, [username]: false }));
    }
  }

  async function toggleAssignedMrs(username) {
    if (expandedUsername === username) {
      setExpandedUsername('');
      return;
    }

    setExpandedUsername(username);
    setSelectedDiff(null);
    setDiffError('');

    if (mrsByUsername[username]) {
      return;
    }

    await loadAssignedMrs(username);
  }

  async function loadMrDiff(projectId, mrIid, title) {
    setDiffLoading(true);
    setDiffError('');

    try {
      const result = await getJson(
        `/api/gitlab/mr-diff?projectId=${encodeURIComponent(projectId)}&mrIid=${encodeURIComponent(mrIid)}`
      );
      setSelectedDiff({ projectId, mrIid, title, fileDiffs: result.data?.fileDiffs || null });
    } catch (requestError) {
      setSelectedDiff(null);
      setDiffError(requestError.message);
    } finally {
      setDiffLoading(false);
    }
  }

  const expandedMrs = expandedUsername ? (mrsByUsername[expandedUsername] || []) : [];
  const expandedMrsLoading = Boolean(expandedUsername && mrsLoading[expandedUsername]);
  const expandedMrsError = expandedUsername ? mrsError[expandedUsername] : '';
  const expandedMrsLastUpdated = expandedUsername ? mrsLastUpdated[expandedUsername] : null;

  return (
    <div className="space-y-6">
      <PageIntro
        aside={(
          <div className="surface-panel surface-panel-muted space-y-3">
            <div className="surface-panel-meta">Monitoring posture</div>
            <div className="surface-panel-title">Live delivery visibility without leaving the console.</div>
            <div className="surface-panel-copy">
              Use timed refresh for pipeline checks, run automerge when it is appropriate, and review assigned merge requests with inline diff detail.
            </div>
          </div>
        )}
        description="Monitor active delivery work across pipelines, automerge output, assigned merge requests, and inline diff review from one GitLab route."
        eyebrow="Delivery Operations"
        stats={[
          { label: 'Pipeline Loop', value: '60 sec', detail: 'Optional refresh cadence for active monitoring.' },
          { label: 'Review Depth', value: 'Inline', detail: 'Assigned merge requests and diff context stay together.' },
          { label: 'Primary Tasks', value: '3', detail: 'Pipelines, automerge, and assigned review.' },
        ]}
        title="GitLab Delivery Console"
      />

      <SectionCard
        collapsible
        actions={
          <>
            <button className="action-button" onClick={() => { setAutoRefresh(false); void loadPipelineStatus(); }} type="button">
              Refresh once
            </button>
            {!autoRefresh ? (
              <button className="action-button action-button-primary" onClick={() => setAutoRefresh(true)} type="button">
                Start auto refresh
              </button>
            ) : (
              <button className="action-button action-button-danger" onClick={() => setAutoRefresh(false)} type="button">
                Stop auto refresh
              </button>
            )}
          </>
        }
        title="Pipeline Status"
        description="Run GitLab pipeline status on demand or keep it on a timed refresh loop for active monitoring."
      >
        {autoRefresh ? (
          <StatusBanner tone="info">Auto refresh enabled. Next refresh in {secondsRemaining} seconds.</StatusBanner>
        ) : null}
        {pipelineLoading ? (
          pipelineRows.length ? <StatusBanner tone="info">Refreshing pipeline status while keeping the previous snapshot visible.</StatusBanner> : <LoadingBlock label="Loading pipeline status..." />
        ) : null}
        {pipelineError ? <StatusBanner tone="error">{pipelineError}</StatusBanner> : null}
        <DataTable
          columns={[
            { header: 'Project', render: (row) => row.project || '-' },
            { header: 'Pipeline ID', render: (row) => row.pipelineId || '-' },
            {
              header: 'Branch',
              render: (row) => <span className="pipeline-branch">{row.branch || '-'}</span>,
            },
            { header: 'Status', render: (row) => renderStatusPill(row.status) },
            { header: 'Completion', render: (row) => (row.completion ?? '-') === '-' ? '-' : `${row.completion}%` },
            {
              header: 'Jobs',
              render: (row) => renderPipelineJobs(row.pipelineId, row.jobs),
            },
            {
              header: 'Link',
              render: (row) =>
                row.webUrl ? (
                  <a className="action-button" href={row.webUrl} rel="noreferrer" target="_blank">
                    View
                  </a>
                ) : (
                  '-'
                ),
            },
          ]}
          emptyMessage="No pipelines are currently in progress."
          rowKey={(row, index) => `${row.project}-${row.pipelineId}-${index}`}
          rows={pipelineRows}
        />
      </SectionCard>

      <SectionCard
        collapsible
        actions={
          <button className="action-button action-button-primary" onClick={runAutomerge} type="button">
            Run automerge
          </button>
        }
        title="Automerge"
        description="Execute the existing automerge workflow and inspect the resulting merge requests inline."
      >
        {automergeLoading ? <LoadingBlock label="Running automerge..." /> : null}
        {automergeError ? <StatusBanner tone="error">{automergeError}</StatusBanner> : null}
        {!automergeLoading ? (
          <DataTable
            columns={[
              { header: 'Project', render: (row) => row.project || '-' },
              { header: 'Source', render: (row) => row.source || '-' },
              { header: 'Target', render: (row) => row.target || '-' },
              { header: 'MR ID', render: (row) => row.mrId ?? '-' },
              { header: 'Title', render: (row) => row.title || '-' },
              {
                header: 'Link',
                render: (row) =>
                  row.mrUrl ? (
                    <a className="action-button" href={row.mrUrl} rel="noreferrer" target="_blank">
                      View MR
                    </a>
                  ) : (
                    '-'
                  ),
              },
            ]}
            emptyMessage="Run automerge to see resulting merge requests."
            rowKey={(row, index) => `${row.project}-${row.mrId}-${index}`}
            rows={automergeRows}
          />
        ) : null}
      </SectionCard>

      <SectionCard
        collapsible
        title="Assigned Merge Requests"
        description="Browse GitLab users, expand assigned merge requests for a user, then drill into MR diffs inline."
      >
        {usersLoading ? <LoadingBlock label="Loading GitLab users..." /> : null}
        {usersError ? <StatusBanner tone="error">{usersError}</StatusBanner> : null}
        {!usersLoading ? (
          <DataTable
            columns={[
              { header: 'Name', render: (row) => row.name || '-' },
              { header: 'Username', render: (row) => row.username },
              {
                header: 'Action',
                render: (row) => (
                  <button className="action-button" onClick={() => toggleAssignedMrs(row.username)} type="button">
                    {expandedUsername === row.username ? 'Hide assigned MRs' : 'View assigned MRs'}
                  </button>
                ),
              },
            ]}
            emptyMessage="No GitLab users were returned."
            rowKey={(row) => row.username}
            rows={users}
          />
        ) : null}

        {expandedUsername ? (
          <div className="surface-panel surface-panel-muted mt-6 space-y-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
              <div>
                <h3 className="detail-panel-title">Assigned merge requests for {expandedUsername}</h3>
                <p className="mt-1 text-sm text-[var(--color-ink-muted)]">Use this section to inspect assigned work and drill into MR diffs.</p>
                <p className="mt-2 detail-panel-meta">
                  Last updated {formatRefreshTimestamp(expandedMrsLastUpdated)}
                </p>
              </div>
              <button
                className="action-button action-button-primary disabled:cursor-not-allowed disabled:opacity-60"
                disabled={expandedMrsLoading}
                onClick={() => {
                  void loadAssignedMrs(expandedUsername);
                }}
                type="button"
              >
                {expandedMrsLoading ? 'Refreshing assigned MRs...' : 'Refresh assigned MRs'}
              </button>
            </div>

            {expandedMrsLoading && expandedMrs.length ? (
              <StatusBanner tone="info">Refreshing assigned merge requests while keeping the current results visible.</StatusBanner>
            ) : null}
            {expandedMrsLoading && !expandedMrs.length ? <LoadingBlock label="Loading assigned merge requests..." /> : null}
            {expandedMrsError ? <StatusBanner tone="error">{expandedMrsError}</StatusBanner> : null}
            {!expandedMrsLoading || expandedMrs.length ? (
              <DataTable
                columns={[
                  { header: 'MR #', render: (row) => row.iid },
                  { header: 'Title', render: (row) => row.title },
                  { header: 'Group', render: (row) => row.project_group || '-' },
                  { header: 'Project', render: (row) => row.project_name || '-' },
                  { header: 'Author', render: (row) => row.author?.username || '-' },
                  {
                    header: 'Diff',
                    render: (row) =>
                      row.project_id && row.iid ? (
                        <button
                          className="action-button"
                          onClick={() => loadMrDiff(row.project_id, row.iid, row.title)}
                          type="button"
                        >
                          View diff
                        </button>
                      ) : (
                        '-'
                      ),
                  },
                  {
                    header: 'Link',
                    render: (row) =>
                      row.web_url ? (
                        <a className="action-button" href={row.web_url} rel="noreferrer" target="_blank">
                          View MR
                        </a>
                      ) : (
                        '-'
                      ),
                  },
                ]}
                emptyMessage="No assigned merge requests were returned for this user."
                rowKey={(row, index) => `${row.project_id}-${row.iid}-${index}`}
                rows={expandedMrs}
              />
            ) : null}
          </div>
        ) : null}
      </SectionCard>

      <SectionCard
        collapsible
        title="Merge Request Diff Detail"
        description="MR diffs are rendered below the assigned request list so review context and navigation stay in one page."
      >
        {diffLoading ? <LoadingBlock label="Loading merge request diff..." /> : null}
        {diffError ? <StatusBanner tone="error">{diffError}</StatusBanner> : null}
        {!diffLoading && selectedDiff ? (
          <DiffViewer fileDiffs={selectedDiff.fileDiffs} title={`Diff for MR !${selectedDiff.mrIid} - ${selectedDiff.title}`} />
        ) : null}
        {!diffLoading && !selectedDiff ? (
          <StatusBanner tone="neutral">Choose a merge request above to inspect its diff.</StatusBanner>
        ) : null}
      </SectionCard>
    </div>
  );
}
