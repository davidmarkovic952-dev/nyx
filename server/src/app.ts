import { existsSync } from "node:fs";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import { z } from "zod";
import type { Config } from "./config.js";
import type { Db } from "./db.js";
import { createDrop, destroyDrop, DropError, getStatus, keepVigil, openDrop } from "./drops.js";

const id = z.object({ id: z.string().regex(/^[0-9A-Za-z]{22}$/) });

const createBody = z.discriminatedUnion("ritual", [
  z.object({
    ritual: z.literal("burn"),
    envelope: z.string().min(1).max(140_000),
    has_passphrase: z.boolean().default(false),
    ttl_hours: z.number().int().min(1).max(24 * 30).default(24 * 7),
  }),
  z.object({
    ritual: z.literal("capsule"),
    envelope: z.string().min(1).max(140_000),
    has_passphrase: z.boolean().default(false),
    unlock_at: z.coerce.date(),
  }),
  z.object({
    ritual: z.literal("vigil"),
    envelope: z.string().min(1).max(140_000),
    has_passphrase: z.boolean().default(false),
    vigil_hours: z.number().int().min(1).max(24 * 365),
  }),
]);

const manageToken = (headers: Record<string, unknown>) => headers["x-manage-token"] as string | undefined;

export async function buildApp(db: Db, cfg: Config, opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger
      ? {
          // Request bodies are never logged, and ids are trimmed: a log line
          // should not be enough to find someone's message.
          serializers: { req: (req) => ({ method: req.method, url: req.url.replace(/[0-9A-Za-z]{22}/, "<id>") }) },
        }
      : false,
    bodyLimit: 200_000,
  });

  // Only the API is rate limited. Static files (the app shell, fonts) are not,
  // or a single page load with its assets would eat the whole budget.
  await app.register(rateLimit, {
    max: cfg.RATE_LIMIT_PER_MINUTE,
    timeWindow: "1 minute",
    allowList: (req) => !req.url.startsWith("/api/"),
  });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof z.ZodError) return reply.code(422).send({ error: "invalid_request", issues: err.issues });
    if (err instanceof DropError) return reply.code(err.statusCode).send({ error: err.code, message: err.message });
    const e = err as { statusCode?: number; message?: string };
    if (e.statusCode && e.statusCode < 500) return reply.code(e.statusCode).send({ error: e.message });
    app.log.error(err);
    return reply.code(500).send({ error: "internal_error" });
  });

  // Responses must never be cached anywhere between Nyx and the reader.
  app.addHook("onSend", async (_req, reply) => {
    reply.header("cache-control", "no-store");
    reply.header("referrer-policy", "no-referrer");
  });

  app.get("/api/health", async () => {
    await db.query("SELECT 1");
    return { status: "ok" };
  });

  app.post("/api/drops", async (req, reply) => {
    const body = createBody.parse(req.body);
    const drop = await createDrop(db, {
      ritual: body.ritual,
      envelope: body.envelope,
      hasPassphrase: body.has_passphrase,
      burnTtlHours: body.ritual === "burn" ? body.ttl_hours : undefined,
      unlockAt: body.ritual === "capsule" ? body.unlock_at : undefined,
      vigilHours: body.ritual === "vigil" ? body.vigil_hours : undefined,
    });
    return reply.code(201).send(drop);
  });

  app.get("/api/drops/:id", async (req) => getStatus(db, id.parse(req.params).id));

  // POST, not GET: opening a burn message destroys it, and nothing that merely
  // fetches a link (previews, scanners, prefetch) may ever do that.
  app.post("/api/drops/:id/open", async (req) => openDrop(db, id.parse(req.params).id));

  app.post("/api/drops/:id/vigil", async (req) => keepVigil(db, id.parse(req.params).id, manageToken(req.headers)));

  app.delete("/api/drops/:id", async (req, reply) => {
    await destroyDrop(db, id.parse(req.params).id, manageToken(req.headers));
    return reply.code(204).send();
  });

  if (cfg.WEB_DIST && existsSync(cfg.WEB_DIST)) {
    await app.register(fastifyStatic, { root: cfg.WEB_DIST });
    // Client-side routes (/d/:id, /m/:id) all load the app shell.
    app.setNotFoundHandler((req, reply) =>
      req.url.startsWith("/api/") ? reply.code(404).send({ error: "not_found" }) : reply.sendFile("index.html"),
    );
  }

  return app;
}
