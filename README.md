# MidnightVault + TADS Mini App starter

This starter contains:
- `index.html`: Telegram Mini App screen with a TADS fullscreen rewarded placement.
- `server.js`: verifies TADS HMAC-SHA256 reward webhooks and sends a Telegram video.
- The bot's delivered video message is scheduled for deletion after 30 minutes.

## Important: values you must obtain

1. TADS **App key**: after adding your app in the TADS publisher dashboard.
2. TADS **Widget ID**: after creating a `Fullscreen Banner` widget.
3. TADS **Webhook signing secret**: TADS dashboard → Monetization → Webhooks.
4. Telegram bot token: from @BotFather. Keep it secret.
5. Telegram `VIDEO_FILE_ID`: the file ID of the video already uploaded to Telegram.

## Configure the frontend

In `index.html`:
- Replace `YOUR_TADS_APP_KEY` with the TADS app key.
- Replace `YOUR_TADS_WIDGET_ID` with the widget ID.

The TADS widget must be `Fullscreen Banner`, with rewarded use enabled/configured in the dashboard. Set the webhook URL to:
`https://YOUR-BACKEND-DOMAIN/tads/reward`
Choose POST.

## Configure the backend

Install Node.js 18 or newer, then run:

```bash
npm install
cp .env.example .env
```

Fill `.env` with your real values. Do not publish `.env` or put the bot token or webhook secret in `index.html`.

Run locally with:

```bash
npm start
```

Deploy the backend to a public HTTPS host. Deploy `index.html` to a static HTTPS host. The URL of the static page is the Mini App URL you register with @BotFather and enter in TADS.

## Telegram setup

In @BotFather, use `/mybots` → select your bot → Bot Settings → Menu Button (or the Mini App/Web App setup available for your bot) and set the hosted `index.html` URL. The exact BotFather menu labels can vary. Use the same URL in TADS.

The bot must be able to message the user. A user generally needs to start the bot before the bot can send them a private message.

## Reward security and behavior

- The browser callback is only used for status text. It is not trusted to unlock the video.
- The backend verifies the TADS `X-TADS-Signature` header and rejects requests older than five minutes.
- The server sends the video only after a valid signed TADS webhook.
- TADS may retry webhook requests. This starter applies a 30-second per-user cooldown to reduce duplicate deliveries. It is an in-memory starter implementation; production deployments should use persistent storage and a durable job queue.
- The 30-minute deletion timer is in memory. If the server restarts before 30 minutes, deletion may not run. Use a persistent job queue for production.
- The bot deletes only its own Telegram message. It cannot delete copies users save, download, or forward.

## Current limitation

This is a starter project, not a deployed Mini App. You still need to add your real TADS app key/widget ID, configure secrets, upload/deploy the files, and set the Mini App URL. Never share your bot token or webhook signing secret in chat.
