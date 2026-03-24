import { describe, expect, test } from 'bun:test';

import { createSessionExecutor } from '../scripts/digest-session';

describe('createSessionExecutor', () => {
  test('uses the provided session callback and preserves output', async () => {
    const executor = createSessionExecutor(async ({ prompt, stage }) => {
      expect(stage).toBe('scoring');
      expect(prompt).toContain('hello');
      return 'session output';
    });

    const result = await executor.call('hello', { stage: 'scoring' });
    expect(result).toBe('session output');
  });

  test('wraps session errors with stage context', async () => {
    const executor = createSessionExecutor(async () => {
      throw new Error('boom');
    });

    await expect(executor.call('hello', { stage: 'summaries' })).rejects.toThrow('session summaries failed: boom');
  });
});
