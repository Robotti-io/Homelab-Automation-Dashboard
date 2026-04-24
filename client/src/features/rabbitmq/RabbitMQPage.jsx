import { useState } from 'react';
import LoadingBlock from '../../components/LoadingBlock';
import PageIntro from '../../components/PageIntro';
import SectionCard from '../../components/SectionCard';
import StatusBanner from '../../components/StatusBanner';
import { getJson } from '../../lib/api';

function QueueTable({ queueResults }) {
  const entries = Object.entries(queueResults || {});

  if (!entries.length) {
    return <StatusBanner tone="warning">No queue results were returned.</StatusBanner>;
  }

  return (
    <div className="space-y-6">
      {entries.map(([queue, messages]) => {
        const allKeys = Array.from(new Set((messages || []).flatMap((item) => Object.keys(item.message || {}))));

        return (
          <div key={queue} className="surface-panel surface-panel-muted space-y-4">
            <h3 className="detail-panel-title">{queue}</h3>
            {!messages || !messages.length ? (
              <StatusBanner tone="neutral">No messages found for this queue.</StatusBanner>
            ) : (
              <div className="data-table overflow-x-auto">
                <table>
                  <thead>
                    <tr>
                      {allKeys.map((key) => (
                        <th key={key}>{key}</th>
                      ))}
                      <th>Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {messages.map((entry, index) => (
                      <tr key={`${queue}-${index}`}>
                        {allKeys.map((key) => (
                          <td key={key}>{entry.message?.[key] ?? ''}</td>
                        ))}
                        <td>{entry.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function RabbitMQPage() {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSnapshot() {
    setLoading(true);
    setError('');

    try {
      const result = await getJson('/api/rabbitmq/snapshot');
      setSnapshot(result.queueResults || null);
    } catch (requestError) {
      setError(requestError.message);
      setSnapshot(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageIntro
        aside={(
          <div className="surface-panel surface-panel-muted space-y-3">
            <div className="surface-panel-meta">Collection model</div>
            <div className="surface-panel-title">Trigger a fresh queue snapshot when you need it.</div>
            <div className="surface-panel-copy">
              The route stays quiet until you collect a snapshot, then groups message shapes by queue so review starts with the current state.
            </div>
          </div>
        )}
        description="Collect grouped RabbitMQ queue snapshots and inspect representative message payloads without dropping into a separate tool."
        eyebrow="Messaging Visibility"
        stats={[
          { label: 'Snapshot Mode', value: 'Manual', detail: 'Collect a fresh read only when it is needed.' },
          { label: 'Output Shape', value: 'Grouped', detail: 'Results stay organized by queue name.' },
          { label: 'Primary Use', value: 'Queue Review', detail: 'Useful for operational spot checks and message inspection.' },
        ]}
        title="RabbitMQ Snapshot"
      />

      <SectionCard
        collapsible
        actions={
          <button className="action-button action-button-primary" onClick={handleSnapshot} type="button">
            Collect snapshot
          </button>
        }
        title="Queue Snapshot"
        description="Collect grouped queue snapshots and inspect representative message shapes without dropping into a separate tool."
      >
        {loading ? <LoadingBlock label="Collecting RabbitMQ snapshot..." /> : null}
        {error ? <StatusBanner tone="error">{error}</StatusBanner> : null}
        {!loading && snapshot ? <QueueTable queueResults={snapshot} /> : null}
        {!loading && !snapshot ? (
          <StatusBanner tone="neutral">Run a snapshot to inspect current RabbitMQ queue contents.</StatusBanner>
        ) : null}
      </SectionCard>
    </div>
  );
}
