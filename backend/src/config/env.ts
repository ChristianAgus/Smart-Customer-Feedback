import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const parseIntEnv = (value: string | undefined, fallback: number): number => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const env = {
  port: parseIntEnv(process.env.PORT, 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  corsOrigin: (process.env.CORS_ORIGIN ?? 'http://localhost:5173,http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  databaseUrl: process.env.DATABASE_URL ?? '',

  aiProvider: (process.env.AI_PROVIDER ?? 'auto').toLowerCase(),
  llmApiKey: process.env.LLM_API_KEY ?? '',
  llmBaseUrl: process.env.LLM_BASE_URL ?? 'https://openrouter.ai/api/v1',
  llmModel: process.env.LLM_MODEL ?? 'google/gemini-2.0-flash-001',
  llmTimeoutMs: parseIntEnv(process.env.LLM_TIMEOUT_MS, 8000),

  notionMode: (process.env.NOTION_MODE ?? 'mock').toLowerCase(),
  notionApiKey: process.env.NOTION_API_KEY ?? '',
  notionDatabaseId: process.env.NOTION_DATABASE_ID ?? '',

  whatsappMode: (process.env.WHATSAPP_MODE ?? 'mock').toLowerCase(),
  whatsappApiUrl: process.env.WHATSAPP_API_URL ?? '',
  whatsappApiToken: process.env.WHATSAPP_API_TOKEN ?? '',

  integrationTimeoutMs: parseIntEnv(process.env.INTEGRATION_TIMEOUT_MS, 3000),
  integrationMaxRetries: parseIntEnv(process.env.INTEGRATION_MAX_RETRIES, 3),
  integrationRetryBaseMs: parseIntEnv(process.env.INTEGRATION_RETRY_BASE_MS, 300),
};
