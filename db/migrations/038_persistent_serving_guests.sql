-- Persistent serving-DB metadata and on-demand single-use synthetic guest minting (ADR-015).
-- Additive migration; existing migrations 001-037 and retained Bank data stay unchanged.

CREATE TABLE tsa_private.serving_db_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  epoch_id uuid NOT NULL,
  bank_fingerprint text,
  initialized_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_synced_at timestamptz,
  last_started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  rotated_from_epoch_id uuid
);

REVOKE ALL ON tsa_private.serving_db_state
  FROM PUBLIC, tsa_web, tsa_bank, tsa_factory, tsa_exam, tsa_identity, tsa_exam_worker;

CREATE FUNCTION tsa_private.mint_synthetic_guest() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, tsa, tsa_private AS $$
DECLARE
  v_id uuid;
  v_subject text;
  v_display_name text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM tsa_private.local_synthetic_environment
     WHERE singleton AND profile = 'SYNTHETIC_ONLY' AND seed_version = 'local-identity/1'
  ) THEN
    RAISE EXCEPTION 'Database is not explicitly initialized as SYNTHETIC_ONLY' USING ERRCODE = '55000';
  END IF;

  v_id := gen_random_uuid();
  v_subject := 'guest-mint-' || v_id::text;
  v_display_name := 'Demo Guest ' || substr(v_id::text, 1, 8);

  INSERT INTO tsa.users (id, issuer, subject, display_name)
  VALUES (v_id, 'urn:tsa:local-synthetic', v_subject, v_display_name);

  INSERT INTO tsa.user_roles (user_id, role)
  VALUES (v_id, 'CANDIDATE'::tsa.user_role);

  RETURN jsonb_build_object(
    'id', v_id,
    'issuer', 'urn:tsa:local-synthetic',
    'subject', v_subject,
    'displayName', v_display_name
  );
END;
$$;

REVOKE ALL ON FUNCTION tsa_private.mint_synthetic_guest()
  FROM PUBLIC, tsa_web, tsa_bank, tsa_factory, tsa_exam, tsa_exam_worker;
GRANT EXECUTE ON FUNCTION tsa_private.mint_synthetic_guest() TO tsa_identity;
