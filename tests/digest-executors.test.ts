import { describe, expect, mock, test } from 'bun:test';

import { createApiExecutor } from '../scripts/digest-executors';

describe('createApiExecutor', () => {
  test('falls back to OpenAI-compatible transport after Gemini failure', async () => {
    const fetchMock = mock()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: async () => 'quota exceeded',
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'fallback response' } }],
        }),
      });

    const executor = createApiExecutor({
      geminiApiKey: 'gemini-key',
      openaiApiKey: 'openai-key',
      openaiApiBase: 'https://api.deepseek.com/v1',
      fetchImpl: fetchMock as typeof fetch,
    });

    const result = await executor.call('hello');
    expect(result).toBe('fallback response');

    const firstUrl = fetchMock.mock.calls[0]?.[0];
    const secondUrl = fetchMock.mock.calls[1]?.[0];
    expect(String(firstUrl)).toContain('generativelanguage.googleapis.com');
    expect(String(secondUrl)).toBe('https://api.deepseek.com/v1/chat/completions');
  });

  test('uses OpenAI-compatible transport directly when Gemini is absent', async () => {
    const fetchMock = mock().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'direct response' } }],
      }),
    });

    const executor = createApiExecutor({
      openaiApiKey: 'openai-key',
      fetchImpl: fetchMock as typeof fetch,
    });

    const result = await executor.call('hello');
    expect(result).toBe('direct response');
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('https://api.openai.com/v1/chat/completions');
  });
});
