# Telegram notifications

The optional notifier sends fixed `[PAPER]` lifecycle alerts for Start, Pause and Stop.
It is disabled by default. In your local `.env.development`, set `TELEGRAM_ENABLED=true`,
`TELEGRAM_BOT_TOKEN` and the numeric `TELEGRAM_CHAT_ID` for your destination chat.
Start a conversation with your Telegram bot before using private-chat notifications.
Restart the backend after changing these settings.

Never commit credentials or place the token in frontend configuration. Messages contain
only lifecycle events. Transport errors are sanitized and do not interrupt bot controls.
Requests time out after five seconds; no automatic retries or duplicate deliveries are attempted.

Inbound commands are not implemented. Tests use injected HTTP transports and send no real
Telegram messages. A real delivery must be checked separately after configuring credentials.
