import { expect, it, vi } from 'vitest';
import { createApiServer } from '../../src/api/server.js';

it('notifies lifecycle events and preserves controls when notification fails', async () => {
  const notify = vi.fn().mockRejectedValue(new Error('transport unavailable'));
  const app = createApiServer({ notifier: { notify } });
  try {
    for (const action of ['start', 'pause', 'stop']) {
      expect((await app.inject({ method: 'POST', url: `/api/bot/${action}` })).statusCode).toBe(
        200,
      );
    }
    expect(notify.mock.calls).toEqual([['BOT_STARTED'], ['BOT_PAUSED'], ['BOT_STOPPED']]);
  } finally {
    await app.close();
  }
});
