export const CATEGORIES = [
  'Bug/Technical Issue',
  'Billing',
  'Feature Request',
  'General Inquiry',
] as const;

export const SENTIMENTS = ['Positive', 'Neutral', 'Negative'] as const;

export const URGENCIES = ['Low', 'Medium', 'High', 'Critical'] as const;

export const INTEGRATION_PROVIDERS = ['notion', 'whatsapp'] as const;

export type Category = (typeof CATEGORIES)[number];
export type Sentiment = (typeof SENTIMENTS)[number];
export type Urgency = (typeof URGENCIES)[number];
export type IntegrationProviderType = (typeof INTEGRATION_PROVIDERS)[number];
export type FailureSimulationMode = 'none' | '429' | '500' | 'timeout';

export interface AiTriageResult {
  category: Category;
  sentiment: Sentiment;
  urgency: Urgency;
  summary: string;
}

export interface SimulationOptions {
  notionFailure?: FailureSimulationMode;
  whatsappFailure?: FailureSimulationMode;
}

export function isHighPriorityUrgency(urgency: string | null | undefined): boolean {
  return urgency === 'High' || urgency === 'Critical';
}
