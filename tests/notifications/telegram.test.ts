import { describe, expect, it, vi } from 'vitest';
import { TelegramNotifier } from '../../src/notifications/telegram.js';

describe('TelegramNotifier', () => {
  it('does not send when disabled', async () => {
    const transport = vi.fn();
    await new TelegramNotifier({}, transport).notify('BOT_STARTED');
    expect(transport).not.toHaveBeenCalled();
  });

  it('requires credentials when enabled', () => {
    expect(() => new TelegramNotifier({ TELEGRAM_ENABLED: 'true' })).toThrow();
  });

  it('sends a paper event only to the configured chat', async () => {
    const transport = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    const notifier = new TelegramNotifier(
      { TELEGRAM_ENABLED: 'true', TELEGRAM_BOT_TOKEN: '123:fake', TELEGRAM_CHAT_ID: '42' },
      transport,
    );
    await notifier.notify('BOT_STARTED');
    expect(transport).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ chat_id: '42', text: '[PAPER] BOT_STARTED' }),
      }),
    );
  });

  it('sanitizes transport failures without leaking the token', async () => {
    const notifier = new TelegramNotifier(
      { TELEGRAM_ENABLED: 'true', TELEGRAM_BOT_TOKEN: '123:fake', TELEGRAM_CHAT_ID: '42' },
      vi.fn().mockRejectedValue(new Error('123:fake')),
    );
    await expect(notifier.notify('BOT_STARTED')).rejects.toThrow('Telegram notification failed');
  });

  it('rejects Telegram API errors even with HTTP success', async () => {
    const notifier = new TelegramNotifier(
      { TELEGRAM_ENABLED: 'true', TELEGRAM_BOT_TOKEN: '123:fake', TELEGRAM_CHAT_ID: '42' },
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: false }) }),
    );
    await expect(notifier.notify('BOT_STARTED')).rejects.toThrow('Telegram notification failed');
  });
});
