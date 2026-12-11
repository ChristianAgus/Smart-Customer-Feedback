import { CATEGORIES, DashboardMetrics } from '../types/incident';

interface MetricsOverviewProps {
  metrics: DashboardMetrics | null;
  loading: boolean;
}

const CATEGORY_SWATCHES: Record<string, string> = {
  'Bug/Technical Issue': '#18181b',
  Billing: '#d97706',
  'Feature Request': '#6366f1',
  'General Inquiry': '#a1a1aa',
};

export function MetricsOverview({ metrics, loading }: MetricsOverviewProps) {
  const total = metrics?.totalMessages ?? 0;
  const highCritical = metrics?.highCriticalCount ?? 0;
  const failedSyncs = metrics?.failedSyncsCount ?? 0;

  return (
    <section className="metrics-strip" aria-label="Metrics Overview">
      <div className="metric-cell">
        <span className="metric-label">Total Messages</span>
        <span className="metric-number">{loading && !metrics ? '—' : total}</span>
        <span className="metric-foot">Stored webhooks</span>
      </div>

      <div className="metric-cell">
        <span className="metric-label">High / Critical</span>
        <span
          className={`metric-number ${highCritical > 0 ? 'metric-number--critical' : ''}`}
        >
          {loading && !metrics ? '—' : highCritical}
        </span>
        <span className="metric-foot">Escalated incidents</span>
      </div>

      <div className="metric-cell">
        <span className="metric-label">Failed Syncs</span>
        <span className={`metric-number ${failedSyncs > 0 ? 'metric-number--warn' : ''}`}>
          {loading && !metrics ? '—' : failedSyncs}
        </span>
        <span className="metric-foot">Needs retry</span>
      </div>

      <div className="metric-cell">
        <span className="metric-label">Category Distribution</span>
        <div className="dist-bar" role="img" aria-label="Category distribution bar">
          {CATEGORIES.map((category) => {
            const count = metrics?.categoryDistribution?.[category] ?? 0;
            const widthPct = total > 0 ? (count / total) * 100 : 0;
            if (widthPct <= 0) return null;
            return (
              <div
                key={category}
                className="dist-segment"
                style={{
                  width: `${widthPct}%`,
                  backgroundColor: CATEGORY_SWATCHES[category] ?? '#71717a',
                }}
                title={`${category}: ${count}`}
              />
            );
          })}
        </div>
        <div className="dist-legend">
          {CATEGORIES.map((category) => {
            const count = metrics?.categoryDistribution?.[category] ?? 0;
            return (
              <div key={category} className="dist-item">
                <span className="dist-item-left" title={category}>
                  <span
                    className="dist-swatch"
                    style={{ backgroundColor: CATEGORY_SWATCHES[category] ?? '#71717a' }}
                  />
                  {category}
                </span>
                <span className="dist-val">{count}</span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
