-- Second lock: the server hands out the ciphertext only to someone who can
-- present the access proof derived (in the browser) from the link key and the
-- passphrase. We store SHA-256(proof), never the proof itself.
ALTER TABLE drops
    ADD COLUMN access_hash     BYTEA,
    ADD COLUMN failed_attempts SMALLINT NOT NULL DEFAULT 0;

-- Every new drop must carry a proof hash. NOT VALID: rows sealed before this
-- migration are left alone instead of failing the deploy.
ALTER TABLE drops
    ADD CONSTRAINT access_hash_required CHECK (access_hash IS NOT NULL AND length(access_hash) = 32) NOT VALID;
