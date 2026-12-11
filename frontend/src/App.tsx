import { useCallback, useEffect, useState } from 'react';
import {
  fetchIncidents,
  fetchMetrics,
  overrideIncidentCategory,
  retryIncidentSync,
} from './api/client';
import { IncidentTable } from './components/IncidentTable';
import { MetricsOverview } from './components/MetricsOverview';
import { WebhookSimulatorModal } from './components/WebhookSimulatorModal';
import { Category, DashboardMetrics, Incident, IntegrationProvider, Urgency } from './types/incident';

interface ToastState {
  message: string;
  type: 'success' | 'error';
}

export default function App() {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [selectedUrgency, setSelectedUrgency] = useState<Urgency | 'All'>('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyIncidentId, setBusyIncidentId] = useState<string | null>(null);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error') => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadDashboard = useCallback(
    async (urgencyFilter: Urgency | 'All' = selectedUrgency) => {
      setLoading(true);
      setError(null);
      try {
        const [metricsData, incidentsData] = await Promise.all([
          fetchMetrics(),
          fetchIncidents(urgencyFilter),
        ]);
        setMetrics(metricsData);
        setIncidents(incidentsData);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load dashboard data');
      } finally {
        setLoading(false);
      }
    },
    [selectedUrgency]
  );

  useEffect(() => {
    void loadDashboard(selectedUrgency);
  }, [loadDashboard, selectedUrgency]);

  const handleOverrideCategory = async (id: string, category: Category) => {
    setBusyIncidentId(id);
    try {
      await overrideIncidentCategory(id, category);
      await loadDashboard(selectedUrgency);
      showToast(`Category updated to "${category}"`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update category', 'error');
    } finally {
      setBusyIncidentId(null);
    }
  };

  const handleRetrySync = async (id: string, provider?: IntegrationProvider) => {
    setBusyIncidentId(id);
    try {
      const { retriedProviders } = await retryIncidentSync(id, provider);
      await loadDashboard(selectedUrgency);
      showToast(
        retriedProviders.length > 0
          ? `Retried ${retriedProviders.join(', ')}`
          : 'No failed syncs to retry',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to retry sync', 'error');
    } finally {
      setBusyIncidentId(null);
    }
  };

  return (
    <div>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark">IT</span>
            <span className="brand-title">Incident Triage</span>
            <span className="brand-divider">/</span>
            <span className="brand-sub">Operations</span>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => void loadDashboard(selectedUrgency)}
              disabled={loading}
            >
              {loading ? 'Syncing...' : 'Refresh'}
            </button>
            <button
              type="button"
              className="btn btn-dark"
              onClick={() => setSimulatorOpen(true)}
            >
              + Simulate Webhook
            </button>
          </div>
        </div>
      </header>

      <main className="page-container">
        {error && (
          <div className="error-strip" role="alert">
            <span>API connection error: {error}</span>
            <button
              type="button"
              className="inline-link"
              onClick={() => void loadDashboard(selectedUrgency)}
            >
              Retry
            </button>
          </div>
        )}

        <MetricsOverview metrics={metrics} loading={loading} />

        <IncidentTable
          incidents={incidents}
          loading={loading}
          selectedUrgency={selectedUrgency}
          onUrgencyChange={setSelectedUrgency}
          onOverrideCategory={handleOverrideCategory}
          onRetrySync={handleRetrySync}
          busyIncidentId={busyIncidentId}
        />
      </main>

      {toast && (
        <div className={`toast toast--${toast.type}`} role="status">
          {toast.message}
        </div>
      )}

      <WebhookSimulatorModal
        isOpen={simulatorOpen}
        onClose={() => setSimulatorOpen(false)}
        onSubmitted={() => loadDashboard(selectedUrgency)}
        onNotify={showToast}
      />
    </div>
  );
}
