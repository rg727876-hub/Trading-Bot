import { z } from 'zod';

export type NotificationEvent = 'BOT_STARTED' | 'BOT_PAUSED' | 'BOT_STOPPED';

const schema = z.object({
  TELEGRAM_ENABLED: z.enum(['true', 'false']).default('false'),
  TELEGRAM_BOT_TOKEN: z.string().min(1).optional(),
  TELEGRAM_CHAT_ID: z
    .string()
    .regex(/^-?\d+$/)
    .optional(),
});

/** Sends fixed paper lifecycle messages; never accepts commands or destination overrides. */
export class TelegramNotifier {
  private readonly settings: z.infer<typeof schema>;

  public constructor(
    environment: Record<string, string | undefined>,
    private readonly transport: typeof fetch = fetch,
  ) {
    const parsed = schema.safeParse(environment);
    if (!parsed.success) throw new Error('Invalid Telegram configuration');
    this.settings = parsed.data;
    if (
      this.settings.TELEGRAM_ENABLED === 'true' &&
      (!this.settings.TELEGRAM_BOT_TOKEN || !this.settings.TELEGRAM_CHAT_ID)
    ) {
      throw new Error('Enabled Telegram requires token and chat ID');
    }
  }

  public async notify(event: NotificationEvent): Promise<void> {
    if (this.settings.TELEGRAM_ENABLED !== 'true') return;
    try {
      const response = await this.transport(
        `https://api.telegram.org/bot${this.settings.TELEGRAM_BOT_TOKEN}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: this.settings.TELEGRAM_CHAT_ID,
            text: `[PAPER] ${event}`,
          }),
          signal: AbortSignal.timeout(5000),
        },
      );
      if (!response.ok) throw new Error();
      const payload: unknown = await response.json();
      if (!z.object({ ok: z.literal(true) }).safeParse(payload).success) throw new Error();
    } catch {
      throw new Error('Telegram notification failed');
    }
  }
}
