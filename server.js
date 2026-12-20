import express from "express";
import crypto from "node:crypto";
import Database from "better-sqlite3";

const app = express();
const PORT = process.env.PORT || 3000;
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const VIDEO_FILE_ID = process.env.VIDEO_FILE_ID;
const TADS_SECRET = process.env.TADS_WEBHOOK_SECRET;
const EXPECTED_WIDGET_ID = String(process.env.TADS_WIDGET_ID || "13991");
const DB_PATH = process.env.DB_PATH || "./midnightvault.sqlite";
const VIDEO_LIFETIME_MS = 30 * 60 * 1000;
const DUPLICATE_WINDOW_MS = 60 * 1000;

if (!BOT_TOKEN || !VIDEO_FILE_ID || !TADS_SECRET) {
  console.error("Missing TELEGRAM_BOT_TOKEN, VIDEO_FILE_ID, or TADS_WEBHOOK_SECRET.");
  process.exit(1);
}

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS rewards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    telegram_id TEXT NOT NULL,
    widget_id TEXT NOT NULL,
    received_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    message_id INTEGER,
    chat_id TEXT,
    delete_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_rewards_status ON rewards(status);
  CREATE INDEX IF NOT EXISTS idx_rewards_delete_at ON rewards(delete_at);
`);

const insertReward = db.prepare(`
  INSERT INTO rewards (telegram_id, widget_id, received_at, status)
  VALUES (?, ?, ?, 'pending')
`);
const findRecent = db.prepare(`
  SELECT id FROM rewards
  WHERE telegram_id = ? AND widget_id = ? AND received_at >= ?
  ORDER BY received_at DESC LIMIT 1
`);
const pendingRewards = db.prepare(`
  SELECT * FROM rewards WHERE status = 'pending' ORDER BY id LIMIT 10
`);
const markSent = db.prepare(`
  UPDATE rewards SET status = 'sent', message_id = ?, chat_id = ?, delete_at = ?
  WHERE id = ?
`);
const markFailed = db.prepare(`
  UPDATE rewards SET status = 'failed' WHERE id = ?
`);
const dueDeletions = db.prepare(`
  SELECT * FROM rewards WHERE status = 'sent' AND delete_at <= ? LIMIT 20
`);
const markDeleted = db.prepare(`
  UPDATE rewards SET status = 'deleted' WHERE id = ?
`);

function verifyTadsSignature(header, rawBody) {
  if (!header || !TADS_SECRET) return false;
  const match = /^t=(\d+),v1=([a-f0-9]+)$/i.exec(header.trim());
  if (!match) return false;

  const timestamp = Number(match[1]);
  const signature = match[2].toLowerCase();
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(timestamp) || Math.abs(nowSeconds - timestamp) > 300) return false;

  const expected = crypto
    .createHmac("sha256", TADS_SECRET)
    .update(`${timestamp}.`)
    .update(rawBody)
    .digest("hex");

  const a = Buffer.from(signature, "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function telegramApi(method, payload) {
  const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error(result.description || `Telegram API error (${response.status})`);
  }
  return result.result;
}

// TADS sends the signed raw JSON body. Keep rawBody for signature verification.
app.post("/tads/reward", express.raw({ type: "application/json", limit: "32kb" }), (req, res) => {
  const rawBody = req.body;
  if (!Buffer.isBuffer(rawBody)) {
    return res.status(400).send("Expected application/json");
  }

  if (!verifyTadsSignature(req.get("X-TADS-Signature"), rawBody)) {
    return res.status(401).send("Invalid signature");
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return res.status(400).send("Invalid JSON");
  }

  const telegramId = String(payload.telegram_id || "");
  const widgetId = String(payload.widget_id || "");
  if (!/^\d+$/.test(telegramId) || widgetId !== EXPECTED_WIDGET_ID) {
    return res.status(400).send("Invalid telegram_id or widget_id");
  }

  const now = Date.now();
  const recent = findRecent.get(telegramId, widgetId, now - DUPLICATE_WINDOW_MS);
  if (!recent) insertReward.run(telegramId, widgetId, now);

  // Acknowledge quickly. The worker sends the video after the reward is stored.
  return res.sendStatus(200);
});

app.get("/health", (_req, res) => res.json({ ok: true }));

async function processPendingRewards() {
  for (const reward of pendingRewards.all()) {
    try {
      const sent = await telegramApi("sendVideo", {
        chat_id: reward.telegram_id,
        video: VIDEO_FILE_ID,
        caption: "Your requested video"
      });
      const deleteAt = Date.now() + VIDEO_LIFETIME_MS;
      markSent.run(sent.message_id, String(sent.chat.id), deleteAt, reward.id);
    } catch (error) {
      console.error(`Could not deliver reward ${reward.id}:`, error.message);
      // Keep pending for a retry on the next worker pass.
    }
  }
}

async function processDueDeletions() {
  for (const reward of dueDeletions.all(Date.now())) {
    try {
      await telegramApi("deleteMessage", {
        chat_id: reward.chat_id,
        message_id: reward.message_id
      });
      markDeleted.run(reward.id);
    } catch (error) {
      console.error(`Could not delete message for reward ${reward.id}:`, error.message);
      // Keep as sent; the next pass will retry.
    }
  }
}

app.listen(PORT, () => {
  console.log(`MidnightVault backend listening on port ${PORT}`);
  setInterval(() => {
    processPendingRewards().catch(err => console.error("Reward worker:", err));
    processDueDeletions().catch(err => console.error("Deletion worker:", err));
  }, 5000);
});
