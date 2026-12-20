# MidnightVault TADS backend

This backend receives TADS reward webhooks, verifies the HMAC signature, sends a Telegram video, and schedules the sent message for deletion after 30 minutes.

## Important
- GitHub Pages hosts only the Mini App frontend. This Node.js backend must run on a backend host.
- Do not put your Telegram bot token or TADS signing secret in `index.html`, GitHub Pages, or a public repository.
- The bot user must have pressed Start in Telegram before the bot can send them a private message.
- Set a persistent disk and point `DB_PATH` to it if your hosting provider supports one. Without persistent storage, queued rewards and deletion schedules can be lost when the service restarts.
- TADS's documented payload contains `telegram_id` and `widget_id`, but no unique event ID. This starter suppresses duplicate deliveries for the same user/widget within 60 seconds. A separate legitimate reward inside that window may also be suppressed.

## Environment variables
- `TELEGRAM_BOT_TOKEN`: token from BotFather (keep secret)
- `VIDEO_FILE_ID`: Telegram `file_id` for the video to send
- `TADS_WEBHOOK_SECRET`: account signing secret from TADS Monetization > Webhooks
- `TADS_WIDGET_ID`: `13991`
- `DB_PATH`: database path; use your host's persistent disk path if available

## Deploy
Use a Node.js web service from this folder/repository. Build command: `npm install`. Start command: `npm start`.

After deployment, your webhook endpoint is:
`https://YOUR-BACKEND-DOMAIN/tads/reward`

Health check:
`https://YOUR-BACKEND-DOMAIN/health`

Configure the TADS widget webhook as POST to the `/tads/reward` endpoint. Do not configure it until you have the real deployed backend URL.

## Video file ID
Send the video to your bot in a private Telegram chat, then obtain its `file_id` using a bot API method or a bot-management tool. Do not use the public channel URL as `VIDEO_FILE_ID`.
