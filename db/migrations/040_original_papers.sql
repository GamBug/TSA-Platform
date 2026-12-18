-- Original papers (ADR-017, owner decisions of 2026-12-18): the questions that belonged to one paper of the owner's example
-- sources, kept in their original order per section. Append-only; a slot's latest row wins. Additive: nothing reads these
-- tables until a later step seals a paper section into a form.

CREATE TABLE tsa.original_papers (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9][A-Z0-9-]{2,63}$'),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 3 AND 200),
  source_label text NOT NULL CHECK (length(btrim(source_label)) BETWEEN 3 AND 500),
  created_by text NOT NULL CHECK (length(created_by) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp() CHECK (isfinite(created_at))
);

-- The sections a paper has, at the exam's length: Math 40, Reading 20, Science 40 questions.
CREATE TABLE tsa.original_paper_sections (
  paper_id uuid NOT NULL REFERENCES tsa.original_papers(id) ON DELETE RESTRICT,
  section text NOT NULL CHECK (section IN ('MATH','READING','SCIENCE')),
  question_count integer NOT NULL CHECK (question_count = CASE section WHEN 'READING' THEN 20 ELSE 40 END),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp() CHECK (isfinite(created_at)),
  PRIMARY KEY (paper_id, section)
);

-- One row per slot revision. A filled slot names an approved question version bound to its content hash; a gap keeps the
-- version it would use when there is one (quarantined or not yet approved) and says why it cannot be used.
CREATE TABLE tsa.original_paper_slots (
  id uuid PRIMARY KEY,
  paper_id uuid NOT NULL,
  section text NOT NULL,
  ordinal integer NOT NULL CHECK (ordinal BETWEEN 1 AND 40),
  source_number integer NOT NULL CHECK (source_number BETWEEN 1 AND 999),
  question_version_id uuid REFERENCES tsa.question_versions(id) ON DELETE RESTRICT,
  content_hash text CHECK (content_hash ~ '^sha256:[0-9a-f]{64}$'),
  gap_reason text CHECK (gap_reason IN ('MISSING','NOT_APPROVED','QUARANTINED','DUPLICATE')),
  recorded_by text NOT NULL CHECK (length(recorded_by) BETWEEN 1 AND 120),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp() CHECK (isfinite(recorded_at)),
  FOREIGN KEY (paper_id, section) REFERENCES tsa.original_paper_sections(paper_id, section) ON DELETE RESTRICT,
  CHECK ((question_version_id IS NULL) = (content_hash IS NULL)),
  CHECK (gap_reason IS NOT NULL OR question_version_id IS NOT NULL),
  CHECK (gap_reason IS DISTINCT FROM 'MISSING' OR question_version_id IS NULL)
);
CREATE INDEX original_paper_slots_current_idx
  ON tsa.original_paper_slots (paper_id, section, ordinal, recorded_at DESC, id DESC);

CREATE FUNCTION tsa_private.check_original_paper_slot() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,tsa AS $$
BEGIN
  IF NEW.ordinal > (SELECT s.question_count FROM tsa.original_paper_sections s
      WHERE s.paper_id=NEW.paper_id AND s.section=NEW.section) THEN
    RAISE EXCEPTION 'Paper slot is beyond the section length' USING ERRCODE='23514';
  END IF;
  IF NEW.question_version_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM tsa.question_versions v
      WHERE v.id=NEW.question_version_id AND v.content_hash=NEW.content_hash AND v.section::text=NEW.section) THEN
    RAISE EXCEPTION 'Paper slot does not match its question version' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER original_paper_slots_match BEFORE INSERT ON tsa.original_paper_slots
  FOR EACH ROW EXECUTE FUNCTION tsa_private.check_original_paper_slot();
CREATE TRIGGER original_papers_append_only BEFORE UPDATE OR DELETE ON tsa.original_papers
  FOR EACH ROW EXECUTE FUNCTION tsa.reject_immutable_row();
CREATE TRIGGER original_paper_sections_append_only BEFORE UPDATE OR DELETE ON tsa.original_paper_sections
  FOR EACH ROW EXECUTE FUNCTION tsa.reject_immutable_row();
CREATE TRIGGER original_paper_slots_append_only BEFORE UPDATE OR DELETE ON tsa.original_paper_slots
  FOR EACH ROW EXECUTE FUNCTION tsa.reject_immutable_row();

-- The current state of every slot: its latest row.
CREATE VIEW tsa.original_paper_current_slots AS
  SELECT DISTINCT ON (s.paper_id, s.section, s.ordinal)
    s.paper_id, s.section, s.ordinal, s.source_number, s.question_version_id, s.content_hash, s.gap_reason,
    s.recorded_by, s.recorded_at
  FROM tsa.original_paper_slots s
  ORDER BY s.paper_id, s.section, s.ordinal, s.recorded_at DESC, s.id DESC;

REVOKE ALL ON tsa.original_papers, tsa.original_paper_sections, tsa.original_paper_slots, tsa.original_paper_current_slots
  FROM PUBLIC, tsa_web, tsa_factory, tsa_exam, tsa_bank;
REVOKE ALL ON FUNCTION tsa_private.check_original_paper_slot() FROM PUBLIC;
