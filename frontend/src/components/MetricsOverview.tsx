import { CATEGORIES, DashboardMetrics } from '../types/incident';

interface MetricsOverviewProps {
  metrics: DashboardMetrics | null;
  loading: boolean;
}

const CATEGORY_COLORS: Record<string, string> = {
  'Bug/Technical Issue': '#ef4444',
  Billing: '#f59e0b',
  'Feature Request': '#6366f1',
  'General Inquiry': '#0ea5e9',
};

export function MetricsOverview({ metrics, loading }: MetricsOverviewProps) {
  const total = metrics?.totalMessages ?? 0;
  const highCritical = metrics?.highCriticalCount ?? 0;
  const failedSyncs = metrics?.failedSyncsCount ?? 0;

  return (
    <section className="metrics-grid" aria-label="Metrics Overview">
      <div className="kpi-stack">
        <div className="card kpi-card">
          <span className="kpi-label">Total Messages</span>
          <strong className="kpi-value">{loading && !metrics ? '—' : total}</strong>
          <span className="kpi-hint">Incoming webhook events stored</span>
        </div>

        <div className="card kpi-card kpi-card--danger">
          <span className="kpi-label">High / Critical Tickets</span>
          <strong className="kpi-value">{loading && !metrics ? '—' : highCritical}</strong>
          <span className="kpi-hint">Auto-escalated to Notion &amp; WhatsApp</span>
        </div>

        <div className="card kpi-card kpi-card--warn">
          <span className="kpi-label">Failed Syncs</span>
          <strong className="kpi-value">{loading && !metrics ? '—' : failedSyncs}</strong>
          <span className="kpi-hint">Integrations awaiting manual retry</span>
        </div>
      </div>

      <div className="card distribution-card">
        <div className="card-header-inline">
          <h2>Category Distribution</h2>
          <span className="muted-text">{total} total</span>
        </div>

        <div className="distribution-list">
          {CATEGORIES.map((category) => {
            const count = metrics?.categoryDistribution?.[category] ?? 0;
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
            return (
              <div key={category} className="distribution-row">
                <div className="distribution-meta">
                  <span className="distribution-name">
                    <span
                      className="color-dot"
                      style={{ backgroundColor: CATEGORY_COLORS[category] ?? '#64748b' }}
                    />
                    {category}
                  </span>
                  <span className="distribution-count">
                    {count} <span className="muted-text">({pct}%)</span>
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: CATEGORY_COLORS[category] ?? '#64748b',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
