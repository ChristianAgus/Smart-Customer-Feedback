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

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getCategoryClass(category: string | null): string {
  switch (category) {
    case 'Bug/Technical Issue':
      return 'badge-cat-bug';
    case 'Billing':
      return 'badge-cat-billing';
    case 'Feature Request':
      return 'badge-cat-feature';
    default:
      return 'badge-cat-general';
  }
}

function getUrgencyClass(urgency: string | null): string {
  switch (urgency) {
    case 'Critical':
      return 'badge-urg-critical';
    case 'High':
      return 'badge-urg-high';
    case 'Medium':
      return 'badge-urg-medium';
    default:
      return 'badge-urg-low';
  }
}

function SyncPill({
  label,
  sync,
  disabled,
  onRetrySingle,
}: {
  label: string;
  sync?: IntegrationSync;
  disabled: boolean;
  onRetrySingle: () => void;
}) {
  if (!sync) {
    return (
      <div className="sync-row">
        <span className="sync-badge sync-badge--skipped">
          <span className="status-dot" />
          {label}: Not triggered
        </span>
      </div>
    );
  }

  return (
    <div className="sync-row">
      <span
        className={`sync-badge sync-badge--${sync.status}`}
        title={sync.lastError ?? sync.externalId ?? undefined}
      >
        <span className="status-dot" />
        {label}: <strong>{sync.status}</strong> ({sync.attempts}x)
      </span>
      {sync.status === 'failed' && (
        <button
          type="button"
          className="btn-inline-retry"
          disabled={disabled}
          onClick={onRetrySingle}
          title={`Retry ${label} sync`}
        >
          Retry
        </button>
      )}
      {sync.lastError && <div className="sync-error-text">{sync.lastError}</div>}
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
    <section className="card table-card" aria-label="Incident Feed">
      <div className="table-toolbar">
        <div>
          <h2>Incident Feed</h2>
          <p className="muted-text">
            Showing {incidents.length} {incidents.length === 1 ? 'message' : 'messages'}
            {selectedUrgency !== 'All' ? ` filtered by ${selectedUrgency}` : ''}
          </p>
        </div>

        <div className="filter-group" role="group" aria-label="Filter by urgency">
          {URGENCY_FILTERS.map((level) => (
            <button
              key={level}
              type="button"
              className={`filter-pill ${selectedUrgency === level ? 'filter-pill--active' : ''}`}
              onClick={() => onUrgencyChange(level)}
            >
              {level}
            </button>
          ))}
        </div>
      </div>

      {loading && incidents.length === 0 ? (
        <div className="empty-state">Loading incidents...</div>
      ) : incidents.length === 0 ? (
        <div className="empty-state">
          <p>No incidents found for this filter.</p>
          <p className="muted-text">
            Click <strong>+ Simulate Webhook</strong> above to test an incoming customer message.
          </p>
        </div>
      ) : (
        <div className="table-scroll">
          <table className="incident-table">
            <thead>
              <tr>
                <th>Customer &amp; AI Triage</th>
                <th>Category (Manual Override)</th>
                <th>Urgency</th>
                <th>Sync Status (Notion &amp; WA)</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {incidents.map((incident) => {
                const notionSync = incident.syncs.find((s) => s.provider === 'notion');
                const waSync = incident.syncs.find((s) => s.provider === 'whatsapp');
                const hasFailedSync = incident.syncs.some((s) => s.status !== 'success');
                const isBusy = busyIncidentId === incident.id;

                return (
                  <tr key={incident.id}>
                    <td className="col-message">
                      <div className="customer-meta">
                        <strong>{incident.customerName}</strong>
                        <span className="muted-text">{incident.senderPhone}</span>
                        <code className="msg-id">{incident.messageId}</code>
                      </div>
                      <p className="message-text">{incident.messageText}</p>
                      {incident.summary && (
                        <div className="ai-summary">
                          <span className="ai-summary-label">AI Summary:</span> {incident.summary}
                        </div>
                      )}
                      <div className="meta-footer">
                        <span>{formatDateTime(incident.messageTimestamp)}</span>
                        {incident.sentiment && (
                          <span className={`sentiment-tag sentiment--${incident.sentiment.toLowerCase()}`}>
                            {incident.sentiment}
                          </span>
                        )}
                        {incident.aiProvider && (
                          <span className="provider-tag">AI: {incident.aiProvider}</span>
                        )}
                      </div>
                    </td>

                    <td className="col-category">
                      <div className="category-cell">
                        <span className={`badge ${getCategoryClass(incident.category)}`}>
                          {incident.category ?? 'Pending'}
                        </span>
                        {incident.isCategoryOverridden && (
                          <span className="override-note">Manually overridden</span>
                        )}
                        <select
                          aria-label={`Override category for ${incident.messageId}`}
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
                      </div>
                    </td>

                    <td className="col-urgency">
                      <span className={`badge ${getUrgencyClass(incident.urgency)}`}>
                        {incident.urgency ?? 'Pending'}
                      </span>
                    </td>

                    <td className="col-syncs">
                      <div className="sync-stack">
                        <SyncPill
                          label="Notion"
                          sync={notionSync}
                          disabled={isBusy}
                          onRetrySingle={() => onRetrySync(incident.id, 'notion')}
                        />
                        <SyncPill
                          label="WhatsApp"
                          sync={waSync}
                          disabled={isBusy}
                          onRetrySingle={() => onRetrySync(incident.id, 'whatsapp')}
                        />
                      </div>
                    </td>

                    <td className="col-actions">
                      {hasFailedSync ? (
                        <button
                          type="button"
                          className="btn-retry"
                          disabled={isBusy}
                          onClick={() => onRetrySync(incident.id)}
                        >
                          {isBusy ? 'Retrying...' : 'Retry Failed'}
                        </button>
                      ) : (
                        <span className="muted-text action-ok">
                          {incident.syncs.length > 0 ? 'All synced' : 'No action'}
                        </span>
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
