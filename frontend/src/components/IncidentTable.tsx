import {
  CATEGORIES,
  Category,
  Incident,
  IntegrationProvider,
  IntegrationSync,
  Urgency,
} from '../types/incident';

interface IncidentTableProps {
  incidents: Incident[];
  loading: boolean;
  selectedUrgency: Urgency | 'All';
  onUrgencyChange: (urgency: Urgency | 'All') => void;
  onOverrideCategory: (id: string, category: Category) => Promise<void>;
  onRetrySync: (id: string, provider?: IntegrationProvider) => Promise<void>;
  busyIncidentId: string | null;
}

const URGENCY_FILTERS: Array<Urgency | 'All'> = ['All', 'Critical', 'High', 'Medium', 'Low'];

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getUrgencyClass(urgency: string | null): string {
  switch (urgency) {
    case 'Critical':
      return 'urgency--critical';
    case 'High':
      return 'urgency--high';
    case 'Medium':
      return 'urgency--medium';
    default:
      return 'urgency--low';
  }
}

function SyncLedgerRow({
  label,
  sync,
  disabled,
  onRetry,
}: {
  label: string;
  sync?: IntegrationSync;
  disabled: boolean;
  onRetry: () => void;
}) {
  if (!sync) {
    return (
      <div className="sync-line">
        <div className="sync-line-top">
          <span className="sync-provider">{label}</span>
          <span className="sync-status sync-status--none">—</span>
        </div>
      </div>
    );
  }

  return (
    <div className="sync-line">
      <div className="sync-line-top">
        <span className="sync-provider">{label}</span>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          {sync.status === 'failed' && (
            <button
              type="button"
              className="inline-link"
              disabled={disabled}
              onClick={onRetry}
            >
              retry
            </button>
          )}
          <span
            className={`sync-status sync-status--${sync.status}`}
            title={sync.externalId ?? sync.lastError ?? undefined}
          >
            {sync.status} · {sync.attempts}x
          </span>
        </div>
      </div>
      {sync.lastError && <div className="sync-err">{sync.lastError}</div>}
    </div>
  );
}

export function IncidentTable({
  incidents,
  loading,
  selectedUrgency,
  onUrgencyChange,
  onOverrideCategory,
  onRetrySync,
  busyIncidentId,
}: IncidentTableProps) {
  return (
    <section className="panel" aria-label="Incident Feed">
      <div className="panel-header">
        <div className="panel-title-group">
          <h2 className="panel-title">Incident Feed</h2>
          <span className="panel-count">{incidents.length} items</span>
        </div>

        <div className="segmented" role="group" aria-label="Filter by urgency">
          {URGENCY_FILTERS.map((level) => (
            <button
              key={level}
              type="button"
              className={`segmented-btn ${selectedUrgency === level ? 'segmented-btn--active' : ''}`}
              onClick={() => onUrgencyChange(level)}
            >
              {level}
            </button>
          ))}
        </div>
      </div>

      {loading && incidents.length === 0 ? (
        <div className="empty-box">Loading incidents...</div>
      ) : incidents.length === 0 ? (
        <div className="empty-box">
          <p>No incidents match the current filter.</p>
          <p>Use &ldquo;Simulate Webhook&rdquo; in the header to send a test message.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Incident &amp; Triage Summary</th>
                <th>Category</th>
                <th>Urgency</th>
                <th>Integrations</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {incidents.map((incident) => {
                const notionSync = incident.syncs.find((s) => s.provider === 'notion');
                const waSync = incident.syncs.find((s) => s.provider === 'whatsapp');
                const hasFailed = incident.syncs.some((s) => s.status !== 'success');
                const isBusy = busyIncidentId === incident.id;

                return (
                  <tr key={incident.id}>
                    <td className="col-incident">
                      <div className="incident-head">
                        <span className="customer-name">{incident.customerName}</span>
                        <span className="id-tag">{incident.messageId}</span>
                        <span className="mono-meta">{incident.senderPhone}</span>
                      </div>

                      <p className="incident-body">{incident.messageText}</p>

                      {incident.summary && <div className="triage-note">{incident.summary}</div>}

                      <div className="incident-foot">
                        <span className="mono-meta">{formatTimestamp(incident.messageTimestamp)}</span>
                        {incident.sentiment && (
                          <>
                            <span className="meta-sep">/</span>
                            <span>Sentiment: {incident.sentiment}</span>
                          </>
                        )}
                        {incident.aiProvider && (
                          <>
                            <span className="meta-sep">/</span>
                            <span className="mono-meta">engine:{incident.aiProvider}</span>
                          </>
                        )}
                      </div>
                    </td>

                    <td>
                      <div className="category-wrap">
                        <select
                          aria-label={`Category for ${incident.messageId}`}
                          className="category-select"
                          value={incident.category ?? 'General Inquiry'}
                          disabled={isBusy}
                          onChange={(e) =>
                            onOverrideCategory(incident.id, e.target.value as Category)
                          }
                        >
                          {CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        {incident.isCategoryOverridden && (
                          <span className="override-flag">manual override</span>
                        )}
                      </div>
                    </td>

                    <td>
                      <span className={`urgency-indicator ${getUrgencyClass(incident.urgency)}`}>
                        <span className="urgency-dot" />
                        {incident.urgency ?? 'Pending'}
                      </span>
                    </td>

                    <td>
                      <div className="sync-ledger">
                        <SyncLedgerRow
                          label="Notion"
                          sync={notionSync}
                          disabled={isBusy}
                          onRetry={() => onRetrySync(incident.id, 'notion')}
                        />
                        <SyncLedgerRow
                          label="WhatsApp"
                          sync={waSync}
                          disabled={isBusy}
                          onRetry={() => onRetrySync(incident.id, 'whatsapp')}
                        />
                      </div>
                    </td>

                    <td>
                      {hasFailed ? (
                        <button
                          type="button"
                          className="btn btn-xs btn-danger-outline"
                          disabled={isBusy}
                          onClick={() => onRetrySync(incident.id)}
                        >
                          {isBusy ? 'Retrying...' : 'Retry All'}
                        </button>
                      ) : (
                        <span className="mono-meta">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
