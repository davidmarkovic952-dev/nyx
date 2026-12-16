import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().default("postgres://postgres:postgres@localhost:5432/nyx"),
  PORT: z.coerce.number().default(3000),
  // Where the built React app lives. Served by the API in production.
  WEB_DIST: z.string().optional(),
  PURGE_EVERY_MS: z.coerce.number().int().min(1000).default(60_000),
  // How long a burned message's tombstone is kept before it is removed entirely.
  TOMBSTONE_DAYS: z.coerce.number().int().min(0).default(7),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(30),
});

export type Config = z.infer<typeof schema>;

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => schema.parse(env);
