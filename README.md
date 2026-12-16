# Nyx 🌙

[![CI](https://github.com/davidmarkovic952-dev/nyx/actions/workflows/ci.yml/badge.svg)](https://github.com/davidmarkovic952-dev/nyx/actions/workflows/ci.yml)

Messages that wait in the dark.

You write something, pick how it unlocks, and send the link:

- **Burn after reading**: it can be read once. After that it's gone for everyone.
- **Time capsule**: locked until a date you pick. Until then the reader only sees a countdown.
- **Vigil**: basically a dead man's switch. It stays locked as long as you keep checking in. If you go quiet for long enough, it opens.

The server never sees what you wrote. It only stores ciphertext.

![Nyx](docs/nyx-preview.png)

TypeScript, Node.js (Fastify), PostgreSQL, React.

## Why I built it

I wanted a backend project where the hard part isn't CRUD but the guarantees: something that has
to stay correct when two requests hit at the same time, when a link preview bot opens your link
before the actual person does, or when you run more than one server. A "burn after reading"
message is a nice small problem that has all of that.

## How the encryption works

```
sender's browser                       server                         reader's browser
────────────────                       ──────                         ────────────────
random AES-256-GCM key
ciphertext = encrypt(message)  ──▶  stores ciphertext  ──────────▶  fetches ciphertext
link = /d/<id>#k.<key>               never gets the key               key = part after "#"
                                                                       message = decrypt(...)
```

The trick is the `#`. Everything after it (the URL fragment) stays in the browser and is never sent
in a request, so the key never reaches the server or its logs.

A few more details:

- You can add a passphrase. Then the key is derived from it with PBKDF2 (310k iterations) and the
  link by itself opens nothing.
- AES-GCM is authenticated, so a wrong key or a modified ciphertext fails instead of returning garbage.
- Messages get padded to 256-byte blocks before encryption, otherwise the ciphertext length would
  tell you roughly how long the message is.
- The API responds with `Cache-Control: no-store` and `Referrer-Policy: no-referrer`, request bodies
  are never logged and ids are masked in the log.

## The interesting backend parts

**Burn after reading under a race.** If two people open the link at the same moment, "read it, then
delete it" lets both of them read it. I do the read and the destroy in one statement:

```sql
UPDATE drops d SET envelope = NULL, opened_at = now()
  FROM (SELECT id, envelope FROM drops
         WHERE id = $1 AND ritual = 'burn' AND opened_at IS NULL
         FOR UPDATE) old
 WHERE d.id = old.id
RETURNING old.envelope;
```

`FOR UPDATE` makes the second reader wait for the row lock, and when it gets the row,
`opened_at IS NULL` doesn't match anymore, so it gets `410 Gone`. `server/test/race.test.ts` opens
the same message 15 times in parallel (ten rounds) and checks only one reader ever gets it. I also
ran it without `FOR UPDATE` to make sure the test actually catches the bug: three readers got the
"one-time" message.

**Link previews.** Viber, Slack, iMessage, email scanners all open links by themselves to build a
preview. If opening the message were a `GET`, the preview bot would burn it before the real person
ever saw it. So `GET /api/drops/:id` only returns metadata, and the message is only released by an
explicit `POST /api/drops/:id/open` when you click "Break the seal".

**Using the database clock.** Whether a capsule is unlocked or a vigil has lapsed is decided by
Postgres's `now()` inside the query, not by the API server's clock. With several instances they all
agree. Checking in on a vigil is a conditional update (`WHERE now() <= last_vigil_at +
vigil_interval`), so once a vigil has lapsed it can't be resealed, even if the check-in arrives a
millisecond late.

**Ids and tokens.** Ids are 22 base62 chars (~131 random bits), generated with rejection sampling so
there's no modulo bias (there's a test for the distribution). The sender gets a separate manage
link with a 256-bit token. Only its SHA-256 is stored, it's compared in constant time, and a wrong
token returns the same 404 as a missing drop.

**Cleanup.** A purge job removes expired drops, burn tombstones after 7 days and released vigils
after 30 days. It runs under `pg_try_advisory_lock` so with multiple instances only one does it.

**Rate limiting** applies to the API only. I first had it on everything, and then a single page load
with its fonts used up half the budget. Found that while testing the UI.

**Known trade-off:** the server can't verify a passphrase (it never has the key), so if you open a
burn message with the wrong passphrase, it's still consumed. The UI warns you before you click.

## API

| Method | Path | |
| --- | --- | --- |
| POST | `/api/drops` | Seal a message: `{ ritual, envelope, has_passphrase, ttl_hours \| unlock_at \| vigil_hours }`. Returns the id and the manage token (only once). |
| GET | `/api/drops/:id` | Status: ritual and `ready` / `sealed` / `burned`. Never the ciphertext. |
| POST | `/api/drops/:id/open` | Returns the ciphertext if the seal allows it. Burns a burn message. `423` while sealed. |
| POST | `/api/drops/:id/vigil` | Check in on a vigil (`x-manage-token` header). `409` if it already lapsed. |
| DELETE | `/api/drops/:id` | Destroy it (`x-manage-token` header). |

## Running it

```bash
docker compose up --build
```

Then open http://localhost:3000.

Without Docker (Node 22+ and a Postgres running):

```bash
cd server && npm install && cp .env.example .env && npm run dev   # API on :3000
cd web && npm install && npm run dev                                # UI on :5173
```

## Tests

```bash
createdb nyx_test
cd server && npm test   # 18 tests on a real Postgres: the rituals, the race, tokens, purge, rate limit
cd web && npm test      # 5 tests for the browser crypto
```

## Project structure

```
server/src/drops.ts     the rituals, atomic burn, vigil, purge
server/src/app.ts       Fastify routes, headers, rate limiting
server/src/tokens.ts    ids and hashed manage tokens
server/migrations/      schema, with the rules as constraints
web/src/crypto.ts       AES-GCM, PBKDF2, padding
web/src/pages/          Seal, Open, Manage
```

MIT license.
