# ☾ Nyx

[![CI](https://github.com/davidmarkovic952-dev/nyx/actions/workflows/ci.yml/badge.svg)](https://github.com/davidmarkovic952-dev/nyx/actions/workflows/ci.yml)

**Messages that wait in the dark.** Nyx seals a message with one of three rituals and hands you a link:

| Ritual | What happens |
| --- | --- |
| 🜂 **Burn after reading** | Opens exactly once. Then only ash remains. |
| ⧗ **Time capsule** | Stays sealed until the date you choose, then opens for whoever holds the link. |
| ☾ **Vigil** | A dead man's switch. Sealed for as long as you keep checking in. Fall silent, and it opens. |

The server never knows what any message says. It stores ciphertext, and the key lives in the
part of the link browsers never send anywhere.

![Nyx: sealing a message, and a time capsule counting down](docs/nyx-preview.png)

Built with **TypeScript, Node.js (Fastify), PostgreSQL and React**.

---

## How the secrecy works

```
browser (sender)                          server                         browser (reader)
────────────────                          ──────                         ────────────────
AES-256-GCM key = random
ciphertext = encrypt(message)  ──POST──▶  stores { ciphertext }  ──────▶  fetches ciphertext
link = /d/<id>#k.<key>                    never sees the key               key = part after "#"
                                                                          message = decrypt(...)
```

- The key sits in the **URL fragment** (after `#`). Browsers do not send fragments in requests,
  so the key never reaches the server or its logs.
- With an optional **passphrase**, the key comes from PBKDF2 (310,000 iterations) instead, and
  the link alone opens nothing.
- AES-GCM is authenticated: a tampered ciphertext or a wrong key fails to decrypt instead of
  producing garbage.
- Messages are **padded to 256-byte blocks** before encryption, so the size of the ciphertext
  does not give away whether you wrote "yes" or a long letter.
- The API sends `Cache-Control: no-store` and `Referrer-Policy: no-referrer`, and its request
  log masks drop ids. Bodies are never logged.

## The backend problems worth a look

### A burn message must open exactly once, even under a race

Two tabs, or two people, open the link in the same millisecond. A naive "read it, then delete it"
lets both read it. Nyx reads and destroys in **one statement**:

```sql
UPDATE drops d SET envelope = NULL, opened_at = now()
  FROM (SELECT id, envelope FROM drops
         WHERE id = $1 AND ritual = 'burn' AND opened_at IS NULL
         FOR UPDATE) old
 WHERE d.id = old.id
RETURNING old.envelope;
```

`FOR UPDATE` makes concurrent readers queue on the row. When the second one gets it,
`opened_at IS NULL` no longer matches and it gets `410 Gone`.
`server/test/race.test.ts` fires 15 readers at once, ten times over, and checks that exactly one
reads the message every time. Remove `FOR UPDATE` and the test fails, with three readers
getting the "one-time" message.

### Link previews must not burn the message

Chat apps, email scanners and browsers fetch links on their own to show previews. If opening
were a `GET`, the preview bot would burn the message before the human ever saw it. So
`GET /api/drops/:id` only returns metadata, and destroying happens on an explicit
`POST /api/drops/:id/open` when the reader clicks **Break the seal**.

### Time belongs to the database

Whether a capsule has unsealed or a vigil has lapsed is decided with Postgres's `now()` inside
the query, never with the API server's clock. Every instance agrees, and there is no window
where one server lets a reader in early. A lapsed vigil cannot be resealed: the check-in is a
conditional `UPDATE ... WHERE now() <= last_vigil_at + vigil_interval`, so it loses the race
against the deadline atomically.

### Tokens and ids

- Drop ids are 22 base62 characters (~131 random bits), generated with rejection sampling so
  every character is uniform. A test checks the distribution.
- The sender's manage link carries a 256-bit token. Only its **SHA-256** is stored, compared in
  constant time, and a wrong token gets the same `404` as a missing drop, so tokens can't be
  probed.
- The vigil's release time is not exposed publicly: it would reveal the sender's check-in
  rhythm.

### Cleanup

A purge job deletes expired drops, burn tombstones after 7 days, and released vigils after 30
days. It runs under `pg_try_advisory_lock`, so with several instances only one does the work.

### Honest trade-off

The server cannot check a passphrase (it never sees the key), so a burn message opened with a
wrong passphrase is still consumed. The UI warns about this before you break the seal.

## API

| Method | Path | What |
| --- | --- | --- |
| POST | `/api/drops` | Seal: `{ ritual, envelope, has_passphrase, ttl_hours \| unlock_at \| vigil_hours }`. Returns the id and the manage token, once. |
| GET | `/api/drops/:id` | Public status: ritual, `ready` / `sealed` / `burned`. Never the envelope. |
| POST | `/api/drops/:id/open` | The envelope, if the seal allows it. Burns a burn message. `423` while sealed. |
| POST | `/api/drops/:id/vigil` | Keep a vigil (header `x-manage-token`). `409` once it has lapsed. |
| DELETE | `/api/drops/:id` | Destroy a drop (header `x-manage-token`). |

## Run it

```bash
docker compose up --build
```

Open http://localhost:3000.

For development (Node 22+, a running Postgres):

```bash
cd server && npm install && cp .env.example .env && npm run dev     # API on :3000
cd web && npm install && npm run dev                                  # UI on :5173, proxies /api
```

## Tests

```bash
createdb nyx_test
cd server && npm test     # 17 tests against a real Postgres: rituals, races, tokens, purge
cd web && npm test        # 5 tests for the browser crypto: round-trip, padding, tampering, passphrase
```

## Layout

```
server/
  src/drops.ts        rituals, atomic burn, vigil, purge
  src/app.ts          HTTP API (Fastify), headers, rate limiting
  src/tokens.ts       ids and hashed manage tokens
  migrations/         SQL schema with the invariants as constraints
  test/               Vitest suite, incl. the race test
web/
  src/crypto.ts       AES-GCM, PBKDF2, padding: everything secret happens here
  src/pages/          Seal, Open, Manage
```

## License

MIT
