CREATE TYPE ritual AS ENUM ('burn', 'capsule', 'vigil');

CREATE TABLE drops (
    -- 128 random bits, base62. Unguessable, so the id alone is not enumerable.
    id                 TEXT PRIMARY KEY,
    ritual             ritual      NOT NULL,
    -- Ciphertext envelope produced in the browser. The server cannot read it:
    -- the key lives in the URL fragment, which browsers never send.
    envelope           TEXT,
    has_passphrase     BOOLEAN     NOT NULL DEFAULT FALSE,
    -- SHA-256 of the manage token. The token itself is shown to the sender once.
    manage_token_hash  BYTEA       NOT NULL,

    -- capsule: sealed until this moment.
    unlock_at          TIMESTAMPTZ,
    -- vigil (dead man's switch): sealed while the sender keeps checking in.
    vigil_interval     INTERVAL,
    last_vigil_at      TIMESTAMPTZ,

    opened_at          TIMESTAMPTZ,   -- burn: when it was read and destroyed
    expires_at         TIMESTAMPTZ NOT NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT envelope_size CHECK (envelope IS NULL OR length(envelope) <= 140000),
    CONSTRAINT capsule_needs_unlock CHECK (ritual <> 'capsule' OR unlock_at IS NOT NULL),
    CONSTRAINT vigil_needs_interval CHECK (
        ritual <> 'vigil' OR (vigil_interval IS NOT NULL AND last_vigil_at IS NOT NULL)
    ),
    -- A burned message keeps a tombstone (so the reader learns it was already
    -- read, not that it never existed) but never its ciphertext.
    CONSTRAINT burned_has_no_envelope CHECK (opened_at IS NULL OR envelope IS NULL)
);

CREATE INDEX drops_expiry ON drops (expires_at);
