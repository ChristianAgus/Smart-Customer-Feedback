import { parseAiTriageOutput, runKeywordMockTriage } from '../backend/src/services/aiTriage';
import { CATEGORIES, SENTIMENTS, URGENCIES } from '../backend/src/types/triage';

describe('AI Triage Output Parser & Keyword Fallback', () => {
  it('parses clean valid JSON matching all allowed enums', () => {
    const raw = JSON.stringify({
      category: 'Billing',
      sentiment: 'Negative',
      urgency: 'High',
      summary: 'Periksa log transaksi pelanggan terkait potongan ganda. Segera proses refund jika terbukti dobel.',
    });

    const { result, usedFallback } = parseAiTriageOutput(raw);

    expect(usedFallback).toBe(false);
    expect(result).toEqual({
      category: 'Billing',
      sentiment: 'Negative',
      urgency: 'High',
      summary: 'Periksa log transaksi pelanggan terkait potongan ganda. Segera proses refund jika terbukti dobel.',
    });
  });

  it('extracts JSON wrapped in markdown code fences and coerces case-insensitive enums', () => {
    const raw = [
      'Berikut hasil analisisnya:',
      '```json',
      '{',
      '  "category": "bug/technical issue",',
      '  "sentiment": "negative",',
      '  "urgency": "critical",',
      '  "summary": "Perbaiki crash pada halaman checkout."',
      '}',
      '```',
    ].join('\n');

    const { result, usedFallback } = parseAiTriageOutput(raw);

    expect(usedFallback).toBe(false);
    expect(result.category).toBe('Bug/Technical Issue');
    expect(result.sentiment).toBe('Negative');
    expect(result.urgency).toBe('Critical');
  });

  it('does not crash on malformed or truncated JSON and returns safe defaults', () => {
    const raw = '{"category": "Billing", "sentiment": "Negative", "urgency": ';
    const { result, usedFallback } = parseAiTriageOutput(raw, 'Tagihan saya salah');

    expect(usedFallback).toBe(true);
    expect(CATEGORIES).toContain(result.category);
    expect(SENTIMENTS).toContain(result.sentiment);
    expect(URGENCIES).toContain(result.urgency);
    expect(result.summary.length).toBeGreaterThan(0);
  });

  it('sanitizes out-of-enum values and missing fields safely', () => {
    const raw = JSON.stringify({
      category: 'UnknownDepartment',
      sentiment: 'Furious',
      urgency: 'Emergency999',
    });

    const { result, usedFallback } = parseAiTriageOutput(raw, 'Aplikasi error terus');

    expect(usedFallback).toBe(true);
    expect(result.category).toBe('General Inquiry');
    expect(result.sentiment).toBe('Neutral');
    expect(result.urgency).toBe('Medium');
    expect(result.summary).toContain('Aplikasi error terus');
  });

  it('enforces a maximum of 2 sentences on summary', () => {
    const raw = JSON.stringify({
      category: 'General Inquiry',
      sentiment: 'Neutral',
      urgency: 'Low',
      summary: 'Kalimat pertama. Kalimat kedua! Kalimat ketiga yang harus dipotong. Kalimat keempat.',
    });

    const { result } = parseAiTriageOutput(raw);

    expect(result.summary).toBe('Kalimat pertama. Kalimat kedua!');
  });

  it('classifies critical crash and low feature request accurately in keyword mock mode', () => {
    const critical = runKeywordMockTriage(
      'Aplikasi selalu force close saat saya klik tombol bayar!'
    );
    expect(critical.category).toBe('Bug/Technical Issue');
    expect(critical.urgency).toBe('Critical');
    expect(critical.sentiment).toBe('Negative');

    const low = runKeywordMockTriage(
      'Terima kasih aplikasinya bagus, saran fitur dark mode untuk update berikutnya.'
    );
    expect(low.category).toBe('Feature Request');
    expect(low.urgency).toBe('Low');
    expect(low.sentiment).toBe('Positive');
  });
});
