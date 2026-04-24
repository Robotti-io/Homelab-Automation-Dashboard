import { useState } from 'react';
import DataTable from '../../components/DataTable';
import LoadingBlock from '../../components/LoadingBlock';
import PageIntro from '../../components/PageIntro';
import SectionCard from '../../components/SectionCard';
import StatusBanner from '../../components/StatusBanner';
import { getJson } from '../../lib/api';

function DiffViewer({ title, fileDiffs }) {
  if (!fileDiffs || (typeof fileDiffs === 'object' && Object.keys(fileDiffs).length === 0)) {
    return <StatusBanner tone="warning">No diff data found for this pull request.</StatusBanner>;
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
      {Object.entries(fileDiffs).map(([filename, diff]) => (
        <div key={filename} className="surface-panel surface-panel-muted space-y-3">
          <div className="detail-panel-meta">{filename}</div>
          <pre className="text-sm text-[var(--color-ink-muted)]">{diff}</pre>
        </div>
      ))}
    </div>
  );
}

export default function GitHubPage() {
  const [owner, setOwner] = useState('');
  const [repo, setRepo] = useState('');
  const [pullRequests, setPullRequests] = useState([]);
  const [selectedDiff, setSelectedDiff] = useState(null);
  const [loading, setLoading] = useState(false);
  const [diffLoading, setDiffLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleLookup(event) {
    event.preventDefault();

    if (!owner.trim() || !repo.trim()) {
      setError('Owner and repository are required.');
      return;
    }

    setLoading(true);
    setSelectedDiff(null);
    setError('');

    try {
      const result = await getJson(`/api/github/prs?owner=${encodeURIComponent(owner.trim())}&repo=${encodeURIComponent(repo.trim())}`);
      setPullRequests(Array.isArray(result.data) ? result.data : []);
    } catch (requestError) {
      setError(requestError.message);
      setPullRequests([]);
    } finally {
      setLoading(false);
    }
  }

  async function handleDiff(prNumber) {
    setDiffLoading(true);
    setError('');

    try {
      const result = await getJson(
        `/api/github/pr-diff?owner=${encodeURIComponent(owner.trim())}&repo=${encodeURIComponent(repo.trim())}&prNumber=${encodeURIComponent(prNumber)}`
      );
      setSelectedDiff({ prNumber, data: result.data });
    } catch (requestError) {
      setError(requestError.message);
      setSelectedDiff(null);
    } finally {
      setDiffLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageIntro
        aside={(
          <div className="surface-panel surface-panel-muted space-y-3">
            <div className="surface-panel-meta">Review path</div>
            <div className="surface-panel-title">Repository lookup, then inline diff review.</div>
            <div className="surface-panel-copy">
              Keep owner, repository, open pull requests, and diff output in one route so review context stays visible.
            </div>
          </div>
        )}
        description="Search a GitHub repository by owner and name, review the current open pull requests, and inspect per-file diffs without leaving the dashboard."
        eyebrow="Delivery Review"
        stats={[
          { label: 'Search Input', value: 'Owner + Repo', detail: 'Target one repository at a time.' },
          { label: 'Diff Output', value: 'Inline', detail: 'File-level changes stay on the same page.' },
          { label: 'Primary Use', value: 'PR Review', detail: 'Useful when a quick review path is enough.' },
        ]}
        title="GitHub Pull Request Review"
      />

      <SectionCard
        collapsible
        title="Repository Lookup"
        description="Search a repository by owner and name, then load the current open pull requests for inline review."
      >
        <form className="grid gap-4 md:grid-cols-[1fr_1fr_auto]" onSubmit={handleLookup}>
          <input
            className="field-input"
            onChange={(event) => setOwner(event.target.value)}
            placeholder="Repository owner"
            value={owner}
          />
          <input
            className="field-input"
            onChange={(event) => setRepo(event.target.value)}
            placeholder="Repository name"
            value={repo}
          />
          <button className="action-button action-button-primary" type="submit">
            List open PRs
          </button>
        </form>

        {error ? <StatusBanner tone="error">{error}</StatusBanner> : null}
        {loading ? <LoadingBlock label="Loading pull requests..." /> : null}

        {!loading ? (
          <DataTable
            columns={[
              { header: 'PR #', render: (row) => row.number },
              { header: 'Title', render: (row) => row.title },
              { header: 'Author', render: (row) => row.user?.login || '-' },
              {
                header: 'Action',
                render: (row) => (
                  <button className="action-button" onClick={() => handleDiff(row.number)} type="button">
                    View diff
                  </button>
                ),
              },
            ]}
            emptyMessage="Run a repository lookup to view open pull requests."
            rowKey={(row) => row.number}
            rows={pullRequests}
          />
        ) : null}
      </SectionCard>

      <SectionCard
        collapsible
        title="Selected Pull Request Diff"
        description="Diff output is rendered below the repository results so the active review target stays visible without leaving the route."
      >
        {diffLoading ? <LoadingBlock label="Loading pull request diff..." /> : null}
        {!diffLoading && selectedDiff ? (
          <div className="space-y-4">
            <div className="surface-panel surface-panel-muted text-sm text-[var(--color-ink-muted)]">
              Diff for PR #{selectedDiff.prNumber}
            </div>
            <DiffViewer fileDiffs={selectedDiff.data?.fileDiffs} />
          </div>
        ) : null}
        {!diffLoading && !selectedDiff ? (
          <StatusBanner tone="neutral">Choose a pull request from the table above to inspect its diff.</StatusBanner>
        ) : null}
      </SectionCard>
    </div>
  );
}
