export const CATEGORIES = [
  'Bug/Technical Issue',
  'Billing',
  'Feature Request',
  'General Inquiry',
] as const;

export const URGENCIES = ['Low', 'Medium', 'High', 'Critical'] as const;

export type Category = (typeof CATEGORIES)[number];
export type Urgency = (typeof URGENCIES)[number];
export type IntegrationProvider = 'notion' | 'whatsapp';
export type IntegrationStatus = 'pending' | 'success' | 'failed';
export type FailureSimulationMode = 'none' | '429' | '500' | 'timeout';

export interface IntegrationSync {
  id: string;
  incidentId: string;
  provider: IntegrationProvider;
  status: IntegrationStatus;
  attempts: number;
  lastError: string | null;
  externalId: string | null;
  lastAttemptAt: string | null;
}

export interface Incident {
  id: string;
  messageId: string;
  senderPhone: string;
  customerName: string;
  messageText: string;
  messageTimestamp: string;
  category: Category | null;
  sentiment: 'Positive' | 'Neutral' | 'Negative' | null;
  urgency: Urgency | null;
  summary: string | null;
  aiProvider: string | null;
  isCategoryOverridden: boolean;
  syncs: IntegrationSync[];
  createdAt: string;
  updatedAt: string;
}

export interface DashboardMetrics {
  totalMessages: number;
  highCriticalCount: number;
  failedSyncsCount: number;
  categoryDistribution: Record<string, number>;
}
