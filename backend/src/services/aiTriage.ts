import { env } from '../config/env';
import {
  AiTriageResult,
  CATEGORIES,
  Category,
  SENTIMENTS,
  Sentiment,
  URGENCIES,
  Urgency,
} from '../types/triage';

const DEFAULT_TRIAGE: AiTriageResult = {
  category: 'General Inquiry',
  sentiment: 'Neutral',
  urgency: 'Medium',
  summary: 'Review customer message manually and follow up with the appropriate team.',
};

function matchEnumCaseInsensitive<T extends readonly string[]>(
  value: unknown,
  allowed: T,
  fallback: T[number]
): T[number] {
  if (typeof value !== 'string') {
    return fallback;
  }
  const normalized = value.trim().toLowerCase();
  const exact = allowed.find((item) => item.toLowerCase() === normalized);
  return exact ?? fallback;
}

function normalizeSummary(value: unknown, fallbackMessage?: string): string {
  if (typeof value === 'string') {
    const cleaned = value.replace(/\s+/g, ' ').trim();
    if (cleaned.length > 0) {
      // Enforce maximum of 2 sentences
      const sentences = cleaned.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [cleaned];
      const limited = sentences
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 2)
        .join(' ');
      return limited.length > 400 ? `${limited.slice(0, 397)}...` : limited;
    }
  }

  if (fallbackMessage && fallbackMessage.trim().length > 0) {
    const preview = fallbackMessage.replace(/\s+/g, ' ').trim().slice(0, 140);
    return `Tindak lanjuti pesan pelanggan: "${preview}".`;
  }

  return DEFAULT_TRIAGE.summary;
}

function extractJsonObject(rawText: string): string {
  const trimmed = rawText.trim();

  // Strip markdown fences such as ```json ... ```
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }

  return candidate;
}

/**
 * Safely parses raw LLM output into a valid AiTriageResult.
 * Never throws on malformed JSON, missing fields, or out-of-enum values.
 */
export function parseAiTriageOutput(
  rawText: string,
  fallbackMessage?: string
): { result: AiTriageResult; usedFallback: boolean } {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return {
      result: {
        ...DEFAULT_TRIAGE,
        summary: normalizeSummary(undefined, fallbackMessage),
      },
      usedFallback: true,
    };
  }

  try {
    const jsonSlice = extractJsonObject(rawText);
    const parsed: unknown = JSON.parse(jsonSlice);

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        result: {
          ...DEFAULT_TRIAGE,
          summary: normalizeSummary(undefined, fallbackMessage),
        },
        usedFallback: true,
      };
    }

    const record = parsed as Record<string, unknown>;
    const category = matchEnumCaseInsensitive(record.category, CATEGORIES, DEFAULT_TRIAGE.category);
    const sentiment = matchEnumCaseInsensitive(
      record.sentiment,
      SENTIMENTS,
      DEFAULT_TRIAGE.sentiment
    );
    const urgency = matchEnumCaseInsensitive(record.urgency, URGENCIES, DEFAULT_TRIAGE.urgency);
    const summary = normalizeSummary(record.summary, fallbackMessage);

    const hadInvalidField =
      record.category === undefined ||
      record.sentiment === undefined ||
      record.urgency === undefined ||
      record.summary === undefined ||
      (typeof record.category === 'string' &&
        !CATEGORIES.some((c) => c.toLowerCase() === record.category?.toString().trim().toLowerCase())) ||
      (typeof record.sentiment === 'string' &&
        !SENTIMENTS.some((s) => s.toLowerCase() === record.sentiment?.toString().trim().toLowerCase())) ||
      (typeof record.urgency === 'string' &&
        !URGENCIES.some((u) => u.toLowerCase() === record.urgency?.toString().trim().toLowerCase()));

    return {
      result: { category, sentiment, urgency, summary },
      usedFallback: hadInvalidField,
    };
  } catch {
    return {
      result: {
        ...DEFAULT_TRIAGE,
        summary: normalizeSummary(undefined, fallbackMessage),
      },
      usedFallback: true,
    };
  }
}

/**
 * Deterministic keyword-based mock triage used when no LLM API key is configured
 * or when the LLM provider is unreachable.
 */
export function runKeywordMockTriage(messageText: string): AiTriageResult {
  const lower = messageText.toLowerCase();

  const hasAny = (keywords: string[]) => keywords.some((kw) => lower.includes(kw));

  // 1. Category detection
  let category: Category = 'General Inquiry';
  if (
    hasAny([
      'force close',
      'crash',
      'error',
      'bug',
      'blank',
      'freeze',
      'hang',
      'down',
      '500',
      'timeout',
      'tidak bisa login',
      'gagal memuat',
      'tidak berfungsi',
    ])
  ) {
    category = 'Bug/Technical Issue';
  } else if (
    hasAny([
      'bayar',
      'pembayaran',
      'tagihan',
      'billing',
      'invoice',
      'refund',
      'saldo',
      'terpotong',
      'double charge',
      'transaksi',
      'payment',
      'charge',
    ])
  ) {
    category = 'Billing';
  } else if (
    hasAny([
      'fitur',
      'feature',
      'saran',
      'tambah',
      'dark mode',
      'export',
      'request',
      'usulan',
      'semoga bisa',
    ])
  ) {
    category = 'Feature Request';
  }

  // 2. Urgency detection
  let urgency: Urgency = 'Low';
  if (
    hasAny([
      'force close',
      'crash',
      'down',
      'double charge',
      'saldo terpotong',
      'uang hilang',
      'data hilang',
      'hack',
      'darurat',
      'critical',
      'tidak bisa bayar',
      'tombol bayar',
      '[simulate_',
    ])
  ) {
    urgency = 'Critical';
  } else if (
    hasAny([
      'error',
      'gagal',
      'refund',
      'tidak bisa',
      'urgent',
      'segera',
      'komplain',
      'parah',
      'bug',
    ])
  ) {
    urgency = 'High';
  } else if (hasAny(['lambat', 'kendala', 'masalah', 'tagihan', 'invoice', 'bingung'])) {
    urgency = 'Medium';
  }

  // 3. Sentiment detection
  let sentiment: Sentiment = 'Neutral';
  if (
    hasAny([
      'force close',
      'crash',
      'error',
      'gagal',
      'kecewa',
      'parah',
      'buruk',
      'jelek',
      'marah',
      'komplain',
      'terpotong',
      'tidak bisa',
      'lambat',
      '!',
    ])
  ) {
    sentiment = 'Negative';
  } else if (
    hasAny(['terima kasih', 'thanks', 'bagus', 'keren', 'mantap', 'membantu', 'suka', 'great'])
  ) {
    sentiment = 'Positive';
  }

  // 4. Actionable summary (max 2 sentences)
  const actionMap: Record<Category, string> = {
    'Bug/Technical Issue':
      'Investigasi kendala teknis yang dilaporkan pelanggan pada alur aplikasi terkait. Segera koordinasikan dengan tim engineering untuk perbaikan dan beri pembaruan ke pelanggan.',
    Billing:
      'Verifikasi log transaksi dan status pembayaran pelanggan di sistem billing. Pastikan tidak ada potongan ganda dan konfirmasi penyelesaian kepada pelanggan.',
    'Feature Request':
      'Catat usulan fitur dari pelanggan ke backlog produk untuk evaluasi prioritas. Kirimkan konfirmasi bahwa masukan telah diterima tim produk.',
    'General Inquiry':
      'Berikan jawaban informatif sesuai pertanyaan pelanggan melalui kanal dukungan. Pastikan tidak ada kendala lanjutan sebelum menutup percakapan.',
  };

  return {
    category,
    sentiment,
    urgency,
    summary: actionMap[category],
  };
}

function buildLlmPrompt(messageText: string): string {
  return [
    'Analyze the following customer support message and return ONLY a valid JSON object with exact keys: category, sentiment, urgency, summary.',
    `Allowed category values: ${CATEGORIES.join(', ')}`,
    `Allowed sentiment values: ${SENTIMENTS.join(', ')}`,
    `Allowed urgency values: ${URGENCIES.join(', ')}`,
    'summary: actionable summary for the operations team, maximum 2 sentences.',
    `Customer message: """${messageText}"""`,
  ].join('\n');
}

export async function analyzeMessageWithAi(
  messageText: string
): Promise<{ result: AiTriageResult; provider: 'llm' | 'mock' }> {
  const shouldUseLlm = env.aiProvider !== 'mock' && Boolean(env.llmApiKey);

  if (!shouldUseLlm) {
    return {
      result: runKeywordMockTriage(messageText),
      provider: 'mock',
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.llmTimeoutMs);

  try {
    const endpoint = `${env.llmBaseUrl.replace(/\/$/, '')}/chat/completions`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.llmApiKey}`,
      },
      body: JSON.stringify({
        model: env.llmModel,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'You are a strict incident triage classifier. Always respond with a single valid JSON object and no extra prose.',
          },
          {
            role: 'user',
            content: buildLlmPrompt(messageText),
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`LLM HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content ?? '';
    const { result } = parseAiTriageOutput(content, messageText);

    return {
      result,
      provider: 'llm',
    };
  } catch (error) {
    console.warn(
      '[aiTriage] LLM call failed, falling back to keyword mock:',
      error instanceof Error ? error.message : String(error)
    );
    return {
      result: runKeywordMockTriage(messageText),
      provider: 'mock',
    };
  } finally {
    clearTimeout(timeout);
  }
}
