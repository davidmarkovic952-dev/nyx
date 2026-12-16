import pino from "pino";
import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createPool, migrate } from "./db.js";
import { purge } from "./drops.js";

const cfg = loadConfig();
const log = pino({ name: "nyx" });
const db = createPool(cfg.DATABASE_URL);

await migrate(db);
const app = await buildApp(db, cfg, { logger: true });
await app.listen({ port: cfg.PORT, host: "0.0.0.0" });

const timer = setInterval(async () => {
  try {
    const removed = await purge(db, cfg.TOMBSTONE_DAYS);
    if (removed) log.info({ removed }, "purged expired drops");
  } catch (err) {
    log.error({ err }, "purge failed");
  }
}, cfg.PURGE_EVERY_MS);

async function shutdown() {
  clearInterval(timer);
  await app.close();
  await db.end();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
