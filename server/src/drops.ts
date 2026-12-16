import type { Db } from "./db.js";
import { hashProof, hashToken, newDropId, newManageToken, tokenMatches } from "./tokens.js";

/** Wrong access proofs allowed before a message destroys itself. */
export const MAX_ATTEMPTS = 5;

export type Ritual = "burn" | "capsule" | "vigil";
export type State = "ready" | "sealed" | "burned";

export interface CreateInput {
  ritual: Ritual;
  envelope: string;
  hasPassphrase: boolean;
  /** SHA-256 of the access proof, computed in the browser (32 bytes). */
  accessHash: Buffer;
  /** burn: how long the unread message survives (hours). */
  burnTtlHours?: number;
  /** capsule: the moment it unseals. */
  unlockAt?: Date;
  /** vigil: how often the sender must check in (hours). */
  vigilHours?: number;
}

export class DropError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

// The state is computed by Postgres with its own clock, so every instance of
// the API agrees on whether a capsule has opened, regardless of server drift.
const STATE_SQL = `
  CASE
    WHEN ritual = 'burn' AND opened_at IS NOT NULL THEN 'burned'
    WHEN ritual = 'capsule' AND now() < unlock_at THEN 'sealed'
    WHEN ritual = 'vigil' AND now() <= last_vigil_at + vigil_interval THEN 'sealed'
    ELSE 'ready'
  END`;

export async function createDrop(db: Db, input: CreateInput) {
  const id = newDropId();
  const manageToken = newManageToken();
  const now = Date.now();

  let expiresSql: string;
  const params: unknown[] = [id, input.ritual, input.envelope, input.hasPassphrase, hashToken(manageToken), input.accessHash];
  switch (input.ritual) {
    case "burn":
      params.push(input.burnTtlHours ?? 24 * 7);
      expiresSql = "now() + make_interval(hours => $7)";
      break;
    case "capsule": {
      const unlock = input.unlockAt!.getTime();
      if (unlock < now + 60_000) throw new DropError(422, "unlock_too_soon", "A capsule must stay sealed for at least a minute");
      if (unlock > now + 10 * 365 * 24 * 3600_000) throw new DropError(422, "unlock_too_far", "A capsule can be sealed for at most 10 years");
      params.push(input.unlockAt);
      // Once unsealed, it stays readable for 30 days.
      expiresSql = "$7::timestamptz + interval '30 days'";
      break;
    }
    case "vigil":
      params.push(input.vigilHours);
      // A vigil is open-ended; the purge job removes it 30 days after release.
      expiresSql = "now() + interval '10 years'";
      break;
  }

  const { rows } = await db.query(
    `INSERT INTO drops (id, ritual, envelope, has_passphrase, manage_token_hash, access_hash,
                        unlock_at, vigil_interval, last_vigil_at, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6,
             ${input.ritual === "capsule" ? "$7" : "NULL"},
             ${input.ritual === "vigil" ? "make_interval(hours => $7)" : "NULL"},
             ${input.ritual === "vigil" ? "now()" : "NULL"},
             ${expiresSql})
     RETURNING id, ritual, unlock_at, expires_at`,
    params,
  );
  return { ...rows[0], manage_token: manageToken };
}

/** Public metadata. Never returns the envelope, and never burns anything:
 *  link previews and chat-app crawlers fetch URLs on their own. */
export async function getStatus(db: Db, id: string) {
  const { rows } = await db.query(
    `SELECT id, ritual, has_passphrase, ${MAX_ATTEMPTS} - failed_attempts AS attempts_left, unlock_at, expires_at, created_at,
            CASE WHEN ritual = 'vigil' THEN last_vigil_at + vigil_interval END AS releases_if_silent_after,
            ${STATE_SQL} AS state
       FROM drops WHERE id = $1 AND expires_at > now()`,
    [id],
  );
  if (!rows[0]) throw new DropError(404, "not_found", "Nothing waits here");
  const status = rows[0];
  // Hiding the vigil deadline keeps the sender's check-in rhythm private.
  if (status.ritual === "vigil") delete status.releases_if_silent_after;
  return status as { id: string; ritual: Ritual; state: State; [k: string]: unknown };
}

/**
 * Hands out the envelope if the drop is ready AND the caller presents the
 * access proof. Comparing SHA-256(proof) in SQL is fine: an attacker learns
 * nothing useful from timing on a hash of a value they cannot choose the
 * preimage for.
 *
 * A burn message is read and destroyed in one statement: the row lock taken by
 * FOR UPDATE makes concurrent readers queue, and when the second one gets the
 * row, `opened_at IS NULL` no longer matches. Exactly one reader ever sees it.
 * A wrong proof does NOT burn it, so a mistyped passphrase costs one attempt,
 * not the message.
 */
export async function openDrop(db: Db, id: string, proof: string | undefined): Promise<{ envelope: string; ritual: Ritual }> {
  const proofHash = hashProof(proof);

  const burned = await db.query(
    `UPDATE drops d
        SET envelope = NULL, opened_at = now()
       FROM (SELECT id, envelope FROM drops
              WHERE id = $1 AND ritual = 'burn' AND opened_at IS NULL AND expires_at > now()
                AND access_hash = $2
              FOR UPDATE) old
      WHERE d.id = old.id
     RETURNING old.envelope`,
    [id, proofHash],
  );
  if (burned.rows[0]) return { envelope: burned.rows[0].envelope, ritual: "burn" };

  const status = await getStatus(db, id);
  if (status.state === "burned") throw new DropError(410, "burned", "This message was already read and has turned to ash");
  if (status.state === "sealed") throw new DropError(423, "sealed", "The seal holds");

  if (status.ritual !== "burn") {
    const { rows } = await db.query(
      `SELECT envelope FROM drops
        WHERE id = $1 AND ritual <> 'burn' AND expires_at > now() AND access_hash = $2 AND ${STATE_SQL} = 'ready'`,
      [id, proofHash],
    );
    if (rows[0]) return { envelope: rows[0].envelope, ritual: status.ritual };
  }

  return failedAttempt(db, id);
}

/** Counts a wrong proof. On the last allowed attempt the message destroys itself. */
async function failedAttempt(db: Db, id: string): Promise<never> {
  const { rows } = await db.query(
    "UPDATE drops SET failed_attempts = failed_attempts + 1 WHERE id = $1 RETURNING failed_attempts",
    [id],
  );
  if (!rows[0]) throw new DropError(404, "not_found", "Nothing waits here");
  const left = MAX_ATTEMPTS - rows[0].failed_attempts;
  if (left <= 0) {
    await db.query("DELETE FROM drops WHERE id = $1", [id]);
    throw new DropError(410, "destroyed", "Too many wrong keys. The message destroyed itself");
  }
  throw new DropError(403, "wrong_key", "The key does not fit", { attempts_left: left });
}

async function requireToken(db: Db, id: string, token: string | undefined) {
  const { rows } = await db.query("SELECT ritual, manage_token_hash FROM drops WHERE id = $1 AND expires_at > now()", [id]);
  // Same answer for "no such drop" and "wrong token", so tokens can't be probed per id.
  if (!rows[0] || !tokenMatches(token, rows[0].manage_token_hash)) {
    throw new DropError(404, "not_found", "Nothing waits here");
  }
  return rows[0] as { ritual: Ritual };
}

/** The sender proves they are still here. Only works while the seal holds:
 *  a vigil that has already released cannot be resealed. */
export async function keepVigil(db: Db, id: string, token: string | undefined) {
  const drop = await requireToken(db, id, token);
  if (drop.ritual !== "vigil") throw new DropError(409, "not_a_vigil", "Only a vigil can be kept");
  const { rows } = await db.query(
    `UPDATE drops SET last_vigil_at = now()
      WHERE id = $1 AND now() <= last_vigil_at + vigil_interval
     RETURNING last_vigil_at + vigil_interval AS releases_if_silent_after`,
    [id],
  );
  if (!rows[0]) throw new DropError(409, "already_released", "The vigil lapsed and the message was released");
  return rows[0];
}

export async function destroyDrop(db: Db, id: string, token: string | undefined) {
  await requireToken(db, id, token);
  await db.query("DELETE FROM drops WHERE id = $1", [id]);
}

/** Removes expired drops, old burn tombstones and long-released vigils.
 *  The advisory lock lets every instance run the job without doing it twice. */
export async function purge(db: Db, tombstoneDays: number): Promise<number> {
  const client = await db.connect();
  try {
    const { rows } = await client.query("SELECT pg_try_advisory_lock(4206901) AS got");
    if (!rows[0].got) return 0;
    try {
      const res = await client.query(
        `DELETE FROM drops
          WHERE expires_at <= now()
             OR opened_at < now() - make_interval(days => $1)
             OR (ritual = 'vigil' AND last_vigil_at + vigil_interval < now() - interval '30 days')`,
        [tombstoneDays],
      );
      return res.rowCount ?? 0;
    } finally {
      await client.query("SELECT pg_advisory_unlock(4206901)");
    }
  } finally {
    client.release();
  }
}
