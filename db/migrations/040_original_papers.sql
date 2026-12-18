-- Original papers (ADR-017, owner decisions of 2026-12-18): the questions that belonged to one paper of the owner's example
-- sources, kept in their original order per section, published by section and sealed into fixed forms that students take
-- as "Đề soạn sẵn". Append-only throughout; a slot's latest row wins. Random tests are unchanged.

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
  -- A filled gap that is not one of the paper's own questions: written by a person or the AI studio, shown as such.
  substitute boolean NOT NULL DEFAULT false,
  FOREIGN KEY (paper_id, section) REFERENCES tsa.original_paper_sections(paper_id, section) ON DELETE RESTRICT,
  CHECK ((question_version_id IS NULL) = (content_hash IS NULL)),
  CHECK (gap_reason IS NOT NULL OR question_version_id IS NOT NULL),
  CHECK (gap_reason IS DISTINCT FROM 'MISSING' OR question_version_id IS NULL),
  CHECK (NOT substitute OR (question_version_id IS NOT NULL AND gap_reason IS NULL))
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
    s.recorded_by, s.recorded_at, s.substitute
  FROM tsa.original_paper_slots s
  ORDER BY s.paper_id, s.section, s.ordinal, s.recorded_at DESC, s.id DESC;

REVOKE ALL ON tsa.original_papers, tsa.original_paper_sections, tsa.original_paper_slots, tsa.original_paper_current_slots
  FROM PUBLIC, tsa_web, tsa_factory, tsa_exam, tsa_bank;
REVOKE ALL ON FUNCTION tsa_private.check_original_paper_slot() FROM PUBLIC;


-- A publication of one paper section, pinned to the versions its slots named at that moment. The latest publication of a
-- section is its offering unless it was withdrawn; publishing again (after a gap was filled) supersedes the earlier one.
CREATE TABLE tsa.original_paper_offerings (
  id uuid PRIMARY KEY,
  paper_id uuid NOT NULL,
  section text NOT NULL,
  versions jsonb NOT NULL CHECK (jsonb_typeof(versions) = 'array' AND jsonb_array_length(versions) BETWEEN 1 AND 40),
  content_hash text NOT NULL CHECK (content_hash ~ '^sha256:[0-9a-f]{64}$'),
  published_by text NOT NULL CHECK (length(published_by) BETWEEN 1 AND 120),
  published_at timestamptz NOT NULL DEFAULT clock_timestamp() CHECK (isfinite(published_at)),
  FOREIGN KEY (paper_id, section) REFERENCES tsa.original_paper_sections(paper_id, section) ON DELETE RESTRICT
);
CREATE INDEX original_paper_offerings_current_idx ON tsa.original_paper_offerings (paper_id, section, published_at DESC, id DESC);

CREATE TABLE tsa.original_paper_withdrawals (
  offering_id uuid PRIMARY KEY REFERENCES tsa.original_paper_offerings(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
  withdrawn_by text NOT NULL CHECK (length(withdrawn_by) BETWEEN 1 AND 120),
  withdrawn_at timestamptz NOT NULL DEFAULT clock_timestamp() CHECK (isfinite(withdrawn_at))
);

-- An offering names every slot of its section once, in order, each bound to its version's content hash.
CREATE FUNCTION tsa_private.check_original_paper_offering() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,tsa AS $$
BEGIN
  IF jsonb_array_length(NEW.versions) <> (SELECT s.question_count FROM tsa.original_paper_sections s
      WHERE s.paper_id=NEW.paper_id AND s.section=NEW.section)
    OR EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.versions) WITH ORDINALITY x(item, ord)
      WHERE jsonb_typeof(item) <> 'object' OR (item->>'ordinal')::integer IS DISTINCT FROM ord::integer
        OR item - ARRAY['ordinal','questionVersionId','contentHash','substitute'] <> '{}'::jsonb
        OR jsonb_typeof(item->'substitute') IS DISTINCT FROM 'boolean'
        OR NOT EXISTS(SELECT 1 FROM tsa.question_versions v WHERE v.id::text=item->>'questionVersionId'
          AND v.content_hash=item->>'contentHash' AND v.section::text=NEW.section))
    OR (SELECT count(DISTINCT v.question_id) FROM jsonb_array_elements(NEW.versions) item
        JOIN tsa.question_versions v ON v.id::text=item->>'questionVersionId') <> jsonb_array_length(NEW.versions)
    OR NEW.content_hash <> 'sha256:'||encode(sha256(convert_to(NEW.versions::text,'UTF8')),'hex') THEN
    RAISE EXCEPTION 'Paper offering does not match its section' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER original_paper_offerings_match BEFORE INSERT ON tsa.original_paper_offerings
  FOR EACH ROW EXECUTE FUNCTION tsa_private.check_original_paper_offering();
CREATE TRIGGER original_paper_offerings_append_only BEFORE UPDATE OR DELETE ON tsa.original_paper_offerings
  FOR EACH ROW EXECUTE FUNCTION tsa.reject_immutable_row();
CREATE TRIGGER original_paper_withdrawals_append_only BEFORE UPDATE OR DELETE ON tsa.original_paper_withdrawals
  FOR EACH ROW EXECUTE FUNCTION tsa.reject_immutable_row();

CREATE VIEW tsa.original_paper_current_offerings AS
  SELECT o.id, o.paper_id, o.section, o.versions, o.content_hash, o.published_by, o.published_at
  FROM (SELECT DISTINCT ON (paper_id, section) * FROM tsa.original_paper_offerings
        ORDER BY paper_id, section, published_at DESC, id DESC) o
  WHERE NOT EXISTS(SELECT 1 FROM tsa.original_paper_withdrawals w WHERE w.offering_id=o.id);

-- True when a version may still be sealed into a new form: approved, eligible and deliverable, for every question type.
CREATE FUNCTION tsa_private.original_paper_version_ready(version_id uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
DECLARE previous text:=current_setting('tsa.enable_cloze_matching',true); ready boolean;
BEGIN
  PERFORM set_config('tsa.enable_cloze_matching','true',true);
  ready:=tsa.bank_question_selection_allowed(version_id);
  PERFORM set_config('tsa.enable_cloze_matching',COALESCE(previous,''),true);
  RETURN ready;
END;
$$;

-- Owner-side commands (the bank:papers command and the admin page). They write the Bank, never a form.
CREATE FUNCTION tsa_private.original_paper_fill(target_paper uuid, target_section text, target_ordinal integer,
  target_version uuid, actor text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
DECLARE current record; v record; slot_id uuid:=gen_random_uuid();
BEGIN
  SELECT * INTO current FROM tsa.original_paper_current_slots
    WHERE paper_id=target_paper AND section=target_section AND ordinal=target_ordinal;
  IF NOT FOUND THEN RAISE EXCEPTION 'No such paper slot' USING ERRCODE='22023'; END IF;
  SELECT * INTO v FROM tsa.question_versions WHERE id=target_version;
  IF NOT FOUND OR v.section::text<>target_section THEN RAISE EXCEPTION 'The question is not of this section' USING ERRCODE='22023'; END IF;
  IF NOT tsa_private.original_paper_version_ready(v.id) THEN
    RAISE EXCEPTION 'Only an approved question that students can receive fills a slot' USING ERRCODE='22023';
  END IF;
  IF EXISTS(SELECT 1 FROM tsa.original_paper_current_slots s JOIN tsa.question_versions o ON o.id=s.question_version_id
      WHERE s.paper_id=target_paper AND s.section=target_section AND s.ordinal<>target_ordinal AND o.question_id=v.question_id) THEN
    RAISE EXCEPTION 'The question is already in this paper section' USING ERRCODE='22023';
  END IF;
  -- Another version of the slot's own question keeps the slot's standing; any other question is a substitute.
  INSERT INTO tsa.original_paper_slots(id,paper_id,section,ordinal,source_number,question_version_id,content_hash,gap_reason,
    recorded_by,substitute)
  VALUES(slot_id,target_paper,target_section,target_ordinal,current.source_number,v.id,v.content_hash,NULL,actor,
    CASE WHEN (SELECT o.question_id FROM tsa.question_versions o WHERE o.id=current.question_version_id)=v.question_id
      THEN current.substitute ELSE true END);
  RETURN slot_id;
END;
$$;

CREATE FUNCTION tsa_private.original_paper_publish(target_paper uuid, target_section text, actor text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
DECLARE pinned jsonb; existing record; offering_id uuid:=gen_random_uuid(); expected integer; problem text;
BEGIN
  SELECT question_count INTO expected FROM tsa.original_paper_sections WHERE paper_id=target_paper AND section=target_section;
  IF NOT FOUND THEN RAISE EXCEPTION 'No such paper section' USING ERRCODE='22023'; END IF;
  -- Every ordinal without a slot, or whose current slot is a gap or holds a version that cannot be served.
  SELECT string_agg(n::text, ', ' ORDER BY n) INTO problem FROM generate_series(1, expected) AS n
    LEFT JOIN tsa.original_paper_current_slots s ON s.paper_id=target_paper AND s.section=target_section AND s.ordinal=n
    WHERE s.ordinal IS NULL OR s.gap_reason IS NOT NULL OR s.question_version_id IS NULL
       OR NOT tsa_private.original_paper_version_ready(s.question_version_id);
  IF problem IS NOT NULL THEN
    RAISE EXCEPTION 'The paper section still has gaps or unusable questions at %', problem USING ERRCODE='22023';
  END IF;
  SELECT jsonb_agg(jsonb_build_object('ordinal',s.ordinal,'questionVersionId',s.question_version_id,
    'contentHash',s.content_hash,'substitute',s.substitute) ORDER BY s.ordinal) INTO pinned
  FROM tsa.original_paper_current_slots s WHERE s.paper_id=target_paper AND s.section=target_section;
  IF pinned IS NULL OR jsonb_array_length(pinned)<>expected THEN
    RAISE EXCEPTION 'The paper section is incomplete' USING ERRCODE='22023';
  END IF;
  SELECT * INTO existing FROM tsa.original_paper_current_offerings WHERE paper_id=target_paper AND section=target_section;
  IF FOUND AND existing.versions=pinned THEN RETURN existing.id; END IF;
  INSERT INTO tsa.original_paper_offerings(id,paper_id,section,versions,content_hash,published_by)
    VALUES(offering_id,target_paper,target_section,pinned,
      'sha256:'||encode(sha256(convert_to(pinned::text,'UTF8')),'hex'),actor);
  RETURN offering_id;
END;
$$;

CREATE FUNCTION tsa_private.original_paper_withdraw(target_offering uuid, why text, actor text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM tsa.original_paper_offerings WHERE id=target_offering) THEN
    RAISE EXCEPTION 'No such paper offering' USING ERRCODE='22023';
  END IF;
  INSERT INTO tsa.original_paper_withdrawals(offering_id,reason,withdrawn_by) VALUES(target_offering,why,actor)
    ON CONFLICT (offering_id) DO NOTHING;
  RETURN FOUND;
END;
$$;

-- Exam side. A form is sealed from published offerings the first time a student asks for it, in the database that serves
-- attempts, and reused by every later attempt: the questions of the paper section in their original order, with the
-- platform's section clocks of the blueprint that serves the matching random test.
CREATE TABLE tsa_private.original_paper_forms (
  form_id uuid PRIMARY KEY REFERENCES tsa.forms(id) ON DELETE RESTRICT,
  scope text NOT NULL CHECK (scope IN ('MATH','READING','SCIENCE','FULL')),
  math_offering_id uuid REFERENCES tsa.original_paper_offerings(id) ON DELETE RESTRICT,
  reading_offering_id uuid REFERENCES tsa.original_paper_offerings(id) ON DELETE RESTRICT,
  science_offering_id uuid REFERENCES tsa.original_paper_offerings(id) ON DELETE RESTRICT,
  blueprint_version_id uuid NOT NULL REFERENCES tsa.blueprint_versions(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp() CHECK (isfinite(created_at)),
  CHECK (CASE scope
    WHEN 'MATH' THEN math_offering_id IS NOT NULL AND reading_offering_id IS NULL AND science_offering_id IS NULL
    WHEN 'READING' THEN reading_offering_id IS NOT NULL AND math_offering_id IS NULL AND science_offering_id IS NULL
    WHEN 'SCIENCE' THEN science_offering_id IS NOT NULL AND math_offering_id IS NULL AND reading_offering_id IS NULL
    ELSE math_offering_id IS NOT NULL AND reading_offering_id IS NOT NULL AND science_offering_id IS NOT NULL END)
);
CREATE UNIQUE INDEX original_paper_forms_identity ON tsa_private.original_paper_forms
  (scope, math_offering_id, reading_offering_id, science_offering_id, blueprint_version_id) NULLS NOT DISTINCT;
CREATE TRIGGER original_paper_forms_append_only BEFORE UPDATE OR DELETE ON tsa_private.original_paper_forms
  FOR EACH ROW EXECUTE FUNCTION tsa.reject_immutable_row();

-- A current offering every version of which may still be sealed under this connection's question-type settings.
CREATE FUNCTION tsa_private.original_paper_offering_ready(target_offering uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
  SELECT EXISTS(SELECT 1 FROM tsa.original_paper_current_offerings o WHERE o.id=target_offering)
    AND NOT EXISTS(SELECT 1 FROM tsa.original_paper_offerings o CROSS JOIN LATERAL jsonb_array_elements(o.versions) item
      WHERE o.id=target_offering AND NOT tsa.bank_question_selection_allowed((item->>'questionVersionId')::uuid))
$$;

-- The one taxonomy version shared by the questions of the given offerings, or NULL.
CREATE FUNCTION tsa_private.original_paper_taxonomy(offerings uuid[]) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,tsa AS $$
  SELECT CASE WHEN count(DISTINCT v.taxonomy_version_id)=1 THEN min(v.taxonomy_version_id::text)::uuid END
  FROM tsa.original_paper_offerings o CROSS JOIN LATERAL jsonb_array_elements(o.versions) item
  JOIN tsa.question_versions v ON v.id=(item->>'questionVersionId')::uuid
  WHERE o.id=ANY(offerings)
$$;

-- The blueprint whose random test the scope mirrors: the offered section test of that section, or the mixed full test.
CREATE FUNCTION tsa_private.original_paper_blueprint(target_scope text, target_taxonomy uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
  SELECT b.id FROM tsa.blueprint_versions b JOIN tsa.blueprint_offerings o ON o.blueprint_version_id=b.id
  WHERE o.enabled AND clock_timestamp()>=o.available_from AND clock_timestamp()<o.available_until
    AND b.taxonomy_version_id=target_taxonomy
    AND CASE WHEN target_scope='FULL' THEN tsa_private.simulation_active(b.id)
      ELSE tsa.section_test_config(b.config) AND b.config->'sections'->0->>'section'=target_scope
        AND tsa_private.cloze_matching_active(b.id) END
  ORDER BY o.available_until DESC, b.id LIMIT 1
$$;

CREATE FUNCTION tsa_private.original_paper_seal(target_scope text, target_blueprint uuid,
  math_offering uuid, reading_offering uuid, science_offering uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
DECLARE b record; run_id uuid:=gen_random_uuid(); new_form uuid:=gen_random_uuid(); manifest jsonb; picks jsonb; slot_row record;
  new_slot uuid; snapshot jsonb; secret jsonb; digest text;
BEGIN
  SELECT * INTO STRICT b FROM tsa.blueprint_versions WHERE id=target_blueprint;
  -- The blueprint's sections in order, each filled by its offering's versions in the paper's order.
  SELECT jsonb_agg(jsonb_build_object('sectionId',sec->>'id','ordinal',n,'versionId',version_id) ORDER BY n) INTO picks FROM (
    SELECT sec, (item->>'questionVersionId')::uuid AS version_id,
      row_number() OVER (ORDER BY sec_ord, (item->>'ordinal')::integer) AS n
    FROM jsonb_array_elements(b.config->'sections') WITH ORDINALITY s(sec, sec_ord)
    JOIN tsa.original_paper_offerings o ON o.section=sec->>'section'
      AND o.id=CASE sec->>'section' WHEN 'MATH' THEN math_offering WHEN 'READING' THEN reading_offering ELSE science_offering END
    CROSS JOIN LATERAL jsonb_array_elements(o.versions) item) ordered;
  IF picks IS NULL THEN RAISE EXCEPTION 'Nothing to seal' USING ERRCODE='22023'; END IF;
  manifest:=jsonb_build_object('schemaVersion','original-paper-manifest/1','scope',target_scope,'blueprintVersionId',b.id,
    'offerings',jsonb_build_object('MATH',math_offering,'READING',reading_offering,'SCIENCE',science_offering),
    'versions',(SELECT jsonb_agg(p->'versionId' ORDER BY (p->>'ordinal')::integer) FROM jsonb_array_elements(picks) p));
  digest:='sha256:'||encode(sha256(convert_to(manifest::text,'UTF8')),'hex');
  INSERT INTO tsa.assembly_runs(id,blueprint_version_id,user_id,form_mode,reuse_mode,history_revision,bank_revision,
    request_hash,seed,algorithm_version,limits,manifest,manifest_hash,outcome,diagnostics)
  VALUES(run_id,b.id,NULL,'PUBLISHED_FIXED','FIXED_AS_PUBLISHED',NULL,
    (SELECT eligibility_revision::text FROM tsa.bank_state WHERE id=1),digest,0,'assembly/1','{}'::jsonb,manifest,digest,
    'SUCCESS',jsonb_build_object('source','ORIGINAL_PAPER'));
  INSERT INTO tsa.forms(id,assembly_run_id,blueprint_version_id,mode,owner_user_id,content_hash,policy_versions,sealed_at)
  VALUES(new_form,run_id,b.id,'PUBLISHED_FIXED',NULL,digest,
    jsonb_build_object('scoring',b.config->>'scoringPolicy','release',b.config->>'releasePolicy'),clock_timestamp());
  INSERT INTO tsa.form_sections(form_id,section_id,section,ordinal,duration_seconds,question_count)
    SELECT new_form,sec->>'id',(sec->>'section')::tsa.question_section,(ord-1)::integer,(sec->>'durationSeconds')::integer,
      (sec->>'count')::integer
    FROM jsonb_array_elements(b.config->'sections') WITH ORDINALITY x(sec, ord);
  FOR slot_row IN SELECT p->>'sectionId' AS section_id, (p->>'ordinal')::integer AS ordinal, v.id AS version_id, v.question_id,
      v.content, v.interaction, v.stimulus_version_id, sv.stimulus_id, sv.content AS stimulus_content,
      qs.answer_key, qs.explanation, qs.scoring_policy_version
    FROM jsonb_array_elements(picks) p JOIN tsa.question_versions v ON v.id=(p->>'versionId')::uuid
    JOIN tsa_private.question_secrets qs ON qs.question_version_id=v.id
    LEFT JOIN tsa.stimulus_versions sv ON sv.id=v.stimulus_version_id
    ORDER BY (p->>'ordinal')::integer LOOP
    new_slot:=gen_random_uuid();
    snapshot:=jsonb_build_object('slotId',new_slot,'sectionId',slot_row.section_id,'ordinal',slot_row.ordinal,
      'stimulus',CASE WHEN slot_row.stimulus_version_id IS NULL THEN 'null'::jsonb
        ELSE jsonb_build_object('id',slot_row.stimulus_id,'content',slot_row.stimulus_content) END,
      'content',slot_row.content,'interaction',slot_row.interaction);
    secret:=jsonb_build_object('answerKey',slot_row.answer_key,'explanation',slot_row.explanation,'policyVersion',slot_row.scoring_policy_version);
    INSERT INTO tsa.form_slots(form_id,slot_id,section_id,ordinal,question_id,question_version_id,bundle_id,public_snapshot,snapshot_hash)
    VALUES(new_form,new_slot,slot_row.section_id,slot_row.ordinal,slot_row.question_id,slot_row.version_id,NULL,snapshot,
      'sha256:'||encode(sha256(convert_to(snapshot::text,'UTF8')),'hex'));
    INSERT INTO tsa_private.form_slot_secrets(form_id,slot_id,key_snapshot,explanation_snapshot,policy_version,secret_hash)
    VALUES(new_form,new_slot,slot_row.answer_key,slot_row.explanation,slot_row.scoring_policy_version,
      'sha256:'||encode(sha256(convert_to(secret::text,'UTF8')),'hex'));
  END LOOP;
  PERFORM tsa.assert_form_integrity(new_form);
  INSERT INTO tsa.form_availability(form_id,available_from,available_until)
    VALUES(new_form,clock_timestamp(),clock_timestamp()+interval '100 years');
  INSERT INTO tsa_private.original_paper_forms(form_id,scope,math_offering_id,reading_offering_id,science_offering_id,blueprint_version_id)
    VALUES(new_form,target_scope,math_offering,reading_offering,science_offering,b.id);
  INSERT INTO tsa.audit_events(id,service_actor,action,entity_type,entity_id)
    VALUES(gen_random_uuid(),'EXAM:original-paper','ORIGINAL_PAPER_FORM_SEALED','form',new_form::text);
  RETURN new_form;
END;
$$;

-- The sealed form of these offerings under the blueprint that serves the scope now, sealing it on first use.
CREATE FUNCTION tsa_private.original_paper_form(target_scope text, math_offering uuid, reading_offering uuid,
  science_offering uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
DECLARE blueprint uuid; existing uuid;
BEGIN
  IF EXISTS(SELECT 1 FROM unnest(ARRAY[math_offering,reading_offering,science_offering]) x(id)
      WHERE x.id IS NOT NULL AND NOT tsa_private.original_paper_offering_ready(x.id)) THEN RETURN NULL; END IF;
  blueprint:=tsa_private.original_paper_blueprint(target_scope,
    tsa_private.original_paper_taxonomy(array_remove(ARRAY[math_offering,reading_offering,science_offering],NULL)));
  IF blueprint IS NULL THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('original-paper-form:'||target_scope||':'||COALESCE(math_offering::text,'')
    ||':'||COALESCE(reading_offering::text,'')||':'||COALESCE(science_offering::text,'')||':'||blueprint::text,0));
  SELECT form_id INTO existing FROM tsa_private.original_paper_forms WHERE scope=target_scope
    AND math_offering_id IS NOT DISTINCT FROM math_offering AND reading_offering_id IS NOT DISTINCT FROM reading_offering
    AND science_offering_id IS NOT DISTINCT FROM science_offering AND blueprint_version_id=blueprint;
  IF FOUND THEN RETURN existing; END IF;
  RETURN tsa_private.original_paper_seal(target_scope,blueprint,math_offering,reading_offering,science_offering);
END;
$$;

-- How many attempts the current student has made on forms that include an offering.
CREATE FUNCTION tsa_private.original_paper_attempt_count(target_offering uuid, who uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
  SELECT count(*)::integer FROM tsa.attempts a JOIN tsa_private.original_paper_forms f ON f.form_id=a.form_id
  WHERE a.user_id=who AND target_offering IN (f.math_offering_id,f.reading_offering_id,f.science_offering_id)
$$;

-- The protocol a connection serves: the section tests (cloze/matching on, simulation off) or the mixed full test.
CREATE FUNCTION tsa_private.original_paper_scope_allowed(target_scope text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,tsa_private AS $$
  SELECT CASE WHEN target_scope='FULL' THEN tsa_private.mixed_simulation_requested()
    WHEN target_scope IN ('MATH','READING','SCIENCE') THEN COALESCE(current_setting('tsa.enable_cloze_matching',true),'false')='true'
      AND COALESCE(current_setting('tsa.enable_full_simulation',true),'false')<>'true'
    ELSE false END
$$;

CREATE FUNCTION tsa.exam_paper_catalog(target_scope text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
DECLARE who uuid:=tsa.assembly_candidate(); items jsonb:='[]'::jsonb; whole jsonb:=NULL; ready boolean;
BEGIN
  IF NOT tsa_private.original_paper_scope_allowed(target_scope) THEN RAISE EXCEPTION 'Unsupported paper scope' USING ERRCODE='22023'; END IF;
  IF target_scope='FULL' THEN
    SELECT bool_and(EXISTS(SELECT 1 FROM tsa.original_paper_current_offerings o WHERE o.section=sec
        AND tsa_private.original_paper_offering_ready(o.id)
        AND tsa_private.original_paper_blueprint('FULL',tsa_private.original_paper_taxonomy(ARRAY[o.id])) IS NOT NULL))
      INTO ready FROM unnest(ARRAY['MATH','READING','SCIENCE']) sec;
    whole:=jsonb_build_object('available',COALESCE(ready,false),'questionCount',100,'durationSeconds',9000,
      'attemptCount',(SELECT count(*)::integer FROM tsa.attempts a JOIN tsa_private.original_paper_forms f ON f.form_id=a.form_id
        WHERE a.user_id=who AND f.scope='FULL'));
  ELSE
    SELECT COALESCE(jsonb_agg(jsonb_build_object('offeringId',o.id,'name',p.name,'source',p.source_label,'section',o.section,
        'questionCount',(b.config->'sections'->0->>'count')::integer,'durationSeconds',(b.config->'sections'->0->>'durationSeconds')::integer,
        'substituteCount',(SELECT count(*)::integer FROM jsonb_array_elements(o.versions) item WHERE item->'substitute'='true'::jsonb),
        'attemptCount',tsa_private.original_paper_attempt_count(o.id,who)) ORDER BY p.name, o.id),'[]'::jsonb) INTO items
    FROM tsa.original_paper_current_offerings o JOIN tsa.original_papers p ON p.id=o.paper_id
    CROSS JOIN LATERAL (SELECT tsa_private.original_paper_blueprint(target_scope,tsa_private.original_paper_taxonomy(ARRAY[o.id])) AS id) chosen
    JOIN tsa.blueprint_versions b ON b.id=chosen.id
    WHERE o.section=target_scope AND tsa_private.original_paper_offering_ready(o.id);
  END IF;
  RETURN jsonb_build_object('scope',target_scope,'items',items,'full',whole);
END;
$$;

CREATE FUNCTION tsa.exam_paper_attempt_create(creation_key text, body_hash text, target_scope text, target_offering uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
DECLARE who uuid; prior record; outcome jsonb; picked uuid[]; chosen uuid; form uuid; a record; next_revision bigint;
  receipt jsonb; route text:='POST /api/v6/papers/attempts'; sec text;
BEGIN
  IF creation_key IS NULL OR creation_key !~ '^[!-~]{1,128}$' OR body_hash IS NULL OR body_hash !~ '^sha256:[0-9a-f]{64}$'
    OR NOT tsa_private.original_paper_scope_allowed(target_scope)
    OR (target_scope='FULL') <> (target_offering IS NULL) THEN
    RETURN jsonb_build_object('status','ERROR','code','VALIDATION_ERROR');
  END IF;
  who:=tsa.assembly_user_lock();
  SELECT * INTO prior FROM tsa.idempotency_records WHERE actor_id=who AND route_scope=route AND idempotency_key=creation_key;
  IF FOUND THEN
    IF prior.request_hash<>body_hash THEN RETURN jsonb_build_object('status','ERROR','code','IDEMPOTENCY_CONFLICT'); END IF;
    RETURN jsonb_build_object('status','REPLAY','receipt',prior.safe_response);
  END IF;
  outcome:=tsa.assembly_active_state(true);
  IF outcome->>'status'<>'READY' THEN RETURN outcome; END IF;
  IF target_scope='FULL' THEN
    -- One published paper per section, the one this student has taken least, ties at random.
    FOREACH sec IN ARRAY ARRAY['MATH','READING','SCIENCE'] LOOP
      SELECT o.id INTO chosen FROM tsa.original_paper_current_offerings o
      WHERE o.section=sec AND tsa_private.original_paper_offering_ready(o.id)
        AND tsa_private.original_paper_blueprint('FULL',tsa_private.original_paper_taxonomy(ARRAY[o.id])) IS NOT NULL
      ORDER BY tsa_private.original_paper_attempt_count(o.id,who), random() LIMIT 1;
      IF chosen IS NULL THEN RETURN jsonb_build_object('status','ERROR','code','FORM_UNAVAILABLE'); END IF;
      picked:=picked||chosen;
    END LOOP;
    form:=tsa_private.original_paper_form('FULL',picked[1],picked[2],picked[3]);
  ELSE
    IF NOT EXISTS(SELECT 1 FROM tsa.original_paper_current_offerings WHERE id=target_offering AND section=target_scope) THEN
      RETURN jsonb_build_object('status','ERROR','code','NOT_FOUND');
    END IF;
    form:=tsa_private.original_paper_form(target_scope,
      CASE WHEN target_scope='MATH' THEN target_offering END,
      CASE WHEN target_scope='READING' THEN target_offering END,
      CASE WHEN target_scope='SCIENCE' THEN target_offering END);
  END IF;
  IF form IS NULL OR NOT tsa.bank_form_delivery_allowed(form) THEN
    RETURN jsonb_build_object('status','ERROR','code','FORM_UNAVAILABLE');
  END IF;
  INSERT INTO tsa.attempts(id,user_id,form_id,form_mode,reuse_mode,reuse_policy_version,created_at,
    admission_until_at_creation,start_before_at)
  VALUES(gen_random_uuid(),who,form,'PUBLISHED_FIXED','FIXED_AS_PUBLISHED','reuse/1',clock_timestamp(),
    clock_timestamp()+interval '1 day',clock_timestamp()+interval '600 seconds') RETURNING * INTO a;
  INSERT INTO tsa.student_question_history(user_id,question_id,first_attempt_id)
    SELECT who,s.question_id,a.id FROM tsa.form_slots s WHERE s.form_id=form ORDER BY s.question_id
    ON CONFLICT(user_id,question_id) DO NOTHING;
  UPDATE tsa.student_allocation_state SET revision=revision+1,updated_at=clock_timestamp()
    WHERE user_id=who RETURNING revision INTO next_revision;
  receipt:=jsonb_build_object('attemptId',a.id,'formId',a.form_id,'state','CREATED','scope',target_scope,
    'formMode','PUBLISHED_FIXED','reuseMode','FIXED_AS_PUBLISHED','reusePolicyVersion','reuse/1',
    'startBefore',tsa.exam_instant(a.start_before_at));
  INSERT INTO tsa.idempotency_records(id,actor_id,route_scope,idempotency_key,request_hash,response_status,safe_response,
    resource_id,related_attempt_id)
  VALUES(gen_random_uuid(),who,route,creation_key,body_hash,201,receipt,a.id,a.id);
  INSERT INTO tsa.audit_events(id,actor_id,action,entity_type,entity_id,before_revision,after_revision)
    VALUES(gen_random_uuid(),who,'ORIGINAL_PAPER_ATTEMPT_ASSIGNED','attempt',a.id::text,next_revision-1,next_revision);
  RETURN jsonb_build_object('status','CREATED','receipt',receipt);
END;
$$;

-- Students reach papers only through the two exam functions; everything else stays with the owner.
REVOKE ALL ON tsa.original_paper_offerings, tsa.original_paper_withdrawals, tsa.original_paper_current_offerings,
  tsa_private.original_paper_forms FROM PUBLIC, tsa_web, tsa_factory, tsa_exam, tsa_bank;
REVOKE ALL ON FUNCTION tsa_private.check_original_paper_offering(), tsa_private.original_paper_version_ready(uuid),
  tsa_private.original_paper_fill(uuid,text,integer,uuid,text), tsa_private.original_paper_publish(uuid,text,text),
  tsa_private.original_paper_withdraw(uuid,text,text), tsa_private.original_paper_offering_ready(uuid),
  tsa_private.original_paper_taxonomy(uuid[]), tsa_private.original_paper_blueprint(text,uuid),
  tsa_private.original_paper_seal(text,uuid,uuid,uuid,uuid), tsa_private.original_paper_form(text,uuid,uuid,uuid),
  tsa_private.original_paper_attempt_count(uuid,uuid), tsa_private.original_paper_scope_allowed(text),
  tsa.exam_paper_catalog(text), tsa.exam_paper_attempt_create(text,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tsa.exam_paper_catalog(text), tsa.exam_paper_attempt_create(text,text,text,uuid) TO tsa_exam;
