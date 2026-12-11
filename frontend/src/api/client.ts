import {
  Category,
  DashboardMetrics,
  FailureSimulationMode,
  Incident,
  IntegrationProvider,
  Urgency,
} from '../types/incident';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000').replace(
  /\/$/,
  ''
);

async function parseJsonResponse<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      (payload as { error?: string; message?: string }).error ??
      (payload as { message?: string }).message ??
      `Request failed with status ${response.status}`;
    throw new Error(message);
  }
  return payload as T;
}

export async function fetchMetrics(): Promise<DashboardMetrics> {
  const res = await fetch(`${API_BASE_URL}/api/metrics`);
  const body = await parseJsonResponse<{ data: DashboardMetrics }>(res);
  return body.data;
}

export async function fetchIncidents(urgency?: Urgency | 'All'): Promise<Incident[]> {
  const query = urgency && urgency !== 'All' ? `?urgency=${encodeURIComponent(urgency)}` : '';
  const res = await fetch(`${API_BASE_URL}/api/incidents${query}`);
  const body = await parseJsonResponse<{ data: Incident[] }>(res);
  return body.data;
}

export async function overrideIncidentCategory(id: string, category: Category): Promise<Incident> {
  const res = await fetch(`${API_BASE_URL}/api/incidents/${encodeURIComponent(id)}/category`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ category }),
  });
  const body = await parseJsonResponse<{ data: Incident }>(res);
  return body.data;
}

export async function retryIncidentSync(
  id: string,
  provider?: IntegrationProvider
): Promise<{ incident: Incident; retriedProviders: IntegrationProvider[] }> {
  const res = await fetch(`${API_BASE_URL}/api/incidents/${encodeURIComponent(id)}/retry-sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(provider ? { provider } : {}),
  });
  const body = await parseJsonResponse<{
    data: Incident;
    retriedProviders: IntegrationProvider[];
  }>(res);
  return {
    incident: body.data,
    retriedProviders: body.retriedProviders,
  };
}

export interface SimulateWebhookInput {
  message_id: string;
  sender_phone: string;
  customer_name: string;
  message_text: string;
  timestamp: string;
  notionFailure?: FailureSimulationMode;
  whatsappFailure?: FailureSimulationMode;
}

export async function sendSimulatedWebhook(input: SimulateWebhookInput): Promise<Incident> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (input.notionFailure && input.notionFailure !== 'none') {
    headers['x-simulate-notion-failure'] = input.notionFailure;
  }
  if (input.whatsappFailure && input.whatsappFailure !== 'none') {
    headers['x-simulate-whatsapp-failure'] = input.whatsappFailure;
  }

  const res = await fetch(`${API_BASE_URL}/api/webhooks/incoming-message`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      message_id: input.message_id,
      sender_phone: input.sender_phone,
      customer_name: input.customer_name,
      message_text: input.message_text,
      timestamp: input.timestamp,
    }),
  });
  const body = await parseJsonResponse<{ data: Incident }>(res);
  return body.data;
}
