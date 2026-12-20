import express from "express";
import crypto from "node:crypto";

const app = express();
const PORT = Number(process.env.PORT || 3000);

const required = ["TADS_WEBHOOK_SECRET", "TELEGRAM_BOT_TOKEN", "VIDEO_FILE_ID"];
for (const key of required) {
  if (!process.env[key]) console.warn(`Missing environment variable: ${key}`);
}

// TADS signs the exact raw POST body. Do not parse JSON before verifying it.
app.post("/tads/reward", express.raw({ type: "application/json" }), async (req, res) => {
  try {
    const header = Object.fromEntries(
      String(req.get("x-tads-signature") || "")
        .split(",")
        .map(part => part.trim().split("="))
    );

    const timestamp = String(header.t || "");
    const received = String(header.v1 || "");
    const age = Math.abs(Date.now() / 1000 - Number(timestamp));

    if (!timestamp || !received || !Number.isFinite(age) || age >= 300) {
      return res.sendStatus(401);
    }

    const secret = process.env.TADS_WEBHOOK_SECRET;
    if (!secret) return res.sendStatus(500);

    const expected = crypto
      .createHmac("sha256", secret)
      .update(`${timestamp}.${req.body.toString("utf8")}`)
      .digest("hex");

    const a = Buffer.from(received, "hex");
    const b = Buffer.from(expected, "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.sendStatus(401);
    }

    const payload = JSON.parse(req.body.toString("utf8"));
    const telegramId = String(payload.telegram_id || "");
    if (!/^\d+$/.test(telegramId)) return res.sendStatus(400);

    // TADS may retry webhook deliveries. Telegram sendVideo is performed only
    // after a valid signed webhook. A short per-user cooldown limits duplicate
    // deliveries caused by retries; adjust if you intentionally allow multiple
    // rewards in quick succession.
    const now = Date.now();
    globalThis.lastReward ??= new Map();
    const previous = globalThis.lastReward.get(telegramId) || 0;
    if (now - previous < 30_000) return res.sendStatus(200);

    const token = process.env.TELEGRAM_BOT_TOKEN;
    const videoFileId = process.env.VIDEO_FILE_ID;
    if (!token || !videoFileId) return res.sendStatus(500);

    const telegramResponse = await fetch(`https://api.telegram.org/bot${token}/sendVideo`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: telegramId,
        video: videoFileId,
        caption: "Here is your video."
      })
    });

    const result = await telegramResponse.json();
    if (!telegramResponse.ok || !result.ok) {
      console.error("Telegram sendVideo failed:", result);
      return res.sendStatus(502);
    }

    globalThis.lastReward.set(telegramId, now);

    // Delete the bot's delivered message after 30 minutes.
    const messageId = result.result.message_id;
    setTimeout(async () => {
      try {
        await fetch(`https://api.telegram.org/bot${token}/deleteMessage`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: telegramId, message_id: messageId })
        });
      } catch (error) {
        console.error("Scheduled delete failed:", error);
      }
    }, 30 * 60 * 1000);

    return res.sendStatus(200);
  } catch (error) {
    console.error("Reward webhook error:", error);
    return res.sendStatus(500);
  }
});

app.get("/health", (_req, res) => res.json({ ok: true }));
app.listen(PORT, () => console.log(`MidnightVault Mini App backend listening on ${PORT}`));
