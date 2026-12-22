-- Hand-picked full tests (ADR-019, owner decision of 2026-12-22): the owner names a pre-made full test and chooses its Math,
-- Reading and Science papers; students pick one from a list. This replaces the full test that combined papers at random.
-- Append-only: a change withdraws a full test and adds another. A full test follows its papers' current publications, so
-- a corrected section reaches it without a new row.

CREATE TABLE tsa.original_paper_full_tests (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (name = btrim(name) AND length(name) BETWEEN 3 AND 200),
  math_paper_id uuid NOT NULL REFERENCES tsa.original_papers(id) ON DELETE RESTRICT,
  reading_paper_id uuid NOT NULL REFERENCES tsa.original_papers(id) ON DELETE RESTRICT,
  science_paper_id uuid NOT NULL REFERENCES tsa.original_papers(id) ON DELETE RESTRICT,
  created_by text NOT NULL CHECK (length(created_by) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp() CHECK (isfinite(created_at))
);

CREATE TABLE tsa.original_paper_full_test_withdrawals (
  full_test_id uuid PRIMARY KEY REFERENCES tsa.original_paper_full_tests(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
  withdrawn_by text NOT NULL CHECK (length(withdrawn_by) BETWEEN 1 AND 120),
  withdrawn_at timestamptz NOT NULL DEFAULT clock_timestamp() CHECK (isfinite(withdrawn_at))
);

CREATE FUNCTION tsa_private.check_original_paper_full_test() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,tsa AS $$
BEGIN
  IF (SELECT count(*) FROM tsa.original_paper_sections s
      WHERE (s.paper_id=NEW.math_paper_id AND s.section='MATH') OR (s.paper_id=NEW.reading_paper_id AND s.section='READING')
        OR (s.paper_id=NEW.science_paper_id AND s.section='SCIENCE')) <> 3 THEN
    RAISE EXCEPTION 'A full test needs a paper with each section' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER original_paper_full_tests_match BEFORE INSERT ON tsa.original_paper_full_tests
  FOR EACH ROW EXECUTE FUNCTION tsa_private.check_original_paper_full_test();
CREATE TRIGGER original_paper_full_tests_append_only BEFORE UPDATE OR DELETE ON tsa.original_paper_full_tests
  FOR EACH ROW EXECUTE FUNCTION tsa.reject_immutable_row();
CREATE TRIGGER original_paper_full_test_withdrawals_append_only BEFORE UPDATE OR DELETE ON tsa.original_paper_full_test_withdrawals
  FOR EACH ROW EXECUTE FUNCTION tsa.reject_immutable_row();

CREATE VIEW tsa.original_paper_current_full_tests AS
  SELECT t.id, t.name, t.math_paper_id, t.reading_paper_id, t.science_paper_id, t.created_by, t.created_at
  FROM tsa.original_paper_full_tests t
  WHERE NOT EXISTS(SELECT 1 FROM tsa.original_paper_full_test_withdrawals w WHERE w.full_test_id=t.id);

-- Owner-side commands (the bank:papers command and the admin page).
CREATE FUNCTION tsa_private.original_paper_full_test_add(test_name text, math_paper uuid, reading_paper uuid,
  science_paper uuid, actor text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
DECLARE clean text:=btrim(test_name); picked uuid[]; problem text; new_id uuid:=gen_random_uuid();
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('original-paper-full-tests',0));
  SELECT string_agg(x.section, ', ' ORDER BY x.ord) INTO problem
    FROM (VALUES (1,'MATH',math_paper),(2,'READING',reading_paper),(3,'SCIENCE',science_paper)) x(ord,section,paper)
    LEFT JOIN tsa.original_paper_current_offerings o ON o.paper_id=x.paper AND o.section=x.section
    WHERE o.id IS NULL;
  IF problem IS NOT NULL THEN
    RAISE EXCEPTION 'Not published yet: % of the chosen paper', problem USING ERRCODE='22023';
  END IF;
  SELECT array_agg(o.id) INTO picked FROM tsa.original_paper_current_offerings o
    WHERE (o.paper_id=math_paper AND o.section='MATH') OR (o.paper_id=reading_paper AND o.section='READING')
      OR (o.paper_id=science_paper AND o.section='SCIENCE');
  IF tsa_private.original_paper_taxonomy(picked) IS NULL THEN
    RAISE EXCEPTION 'The three papers use different topic lists, so one test cannot hold them' USING ERRCODE='22023';
  END IF;
  -- The Bank's own collation folds ASCII letters only; Vietnamese names need the Unicode one.
  IF EXISTS(SELECT 1 FROM tsa.original_paper_current_full_tests
      WHERE lower(normalize(name,NFC) COLLATE "pg_c_utf8")=lower(normalize(clean,NFC) COLLATE "pg_c_utf8")) THEN
    RAISE EXCEPTION 'A full test with this name is already open' USING ERRCODE='22023';
  END IF;
  IF EXISTS(SELECT 1 FROM tsa.original_paper_current_full_tests WHERE math_paper_id=math_paper
      AND reading_paper_id=reading_paper AND science_paper_id=science_paper) THEN
    RAISE EXCEPTION 'A full test with these three papers is already open' USING ERRCODE='22023';
  END IF;
  INSERT INTO tsa.original_paper_full_tests(id,name,math_paper_id,reading_paper_id,science_paper_id,created_by)
    VALUES(new_id,clean,math_paper,reading_paper,science_paper,actor);
  RETURN new_id;
END;
$$;

CREATE FUNCTION tsa_private.original_paper_full_test_withdraw(target_test uuid, why text, actor text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM tsa.original_paper_full_tests WHERE id=target_test) THEN
    RAISE EXCEPTION 'No such full test' USING ERRCODE='22023';
  END IF;
  INSERT INTO tsa.original_paper_full_test_withdrawals(full_test_id,reason,withdrawn_by) VALUES(target_test,why,actor)
    ON CONFLICT (full_test_id) DO NOTHING;
  RETURN FOUND;
END;
$$;

-- Exam side. The current Math, Reading and Science publications of an open full test, or NULL while it cannot be served.
CREATE FUNCTION tsa_private.original_paper_full_test_offerings(target_test uuid) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
  SELECT ARRAY[m.id,r.id,s.id] FROM tsa.original_paper_current_full_tests t
  JOIN tsa.original_paper_current_offerings m ON m.paper_id=t.math_paper_id AND m.section='MATH'
  JOIN tsa.original_paper_current_offerings r ON r.paper_id=t.reading_paper_id AND r.section='READING'
  JOIN tsa.original_paper_current_offerings s ON s.paper_id=t.science_paper_id AND s.section='SCIENCE'
  WHERE t.id=target_test
    AND tsa_private.original_paper_blueprint('FULL',tsa_private.original_paper_taxonomy(ARRAY[m.id,r.id,s.id])) IS NOT NULL
    AND tsa_private.original_paper_offering_ready(m.id) AND tsa_private.original_paper_offering_ready(r.id)
    AND tsa_private.original_paper_offering_ready(s.id)
$$;

-- How many attempts a student has made on the three papers of a full test together, whichever publications they had then.
CREATE FUNCTION tsa_private.original_paper_full_test_attempt_count(target_test uuid, who uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
  SELECT count(*)::integer FROM tsa.attempts a
  JOIN tsa_private.original_paper_forms f ON f.form_id=a.form_id AND f.scope='FULL'
  JOIN tsa.original_paper_offerings m ON m.id=f.math_offering_id
  JOIN tsa.original_paper_offerings r ON r.id=f.reading_offering_id
  JOIN tsa.original_paper_offerings s ON s.id=f.science_offering_id
  JOIN tsa.original_paper_full_tests t ON t.math_paper_id=m.paper_id AND t.reading_paper_id=r.paper_id AND t.science_paper_id=s.paper_id
  WHERE a.user_id=who AND t.id=target_test
$$;

CREATE FUNCTION tsa.exam_full_test_catalog() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
DECLARE who uuid:=tsa.assembly_candidate(); tests jsonb;
BEGIN
  IF NOT tsa_private.original_paper_scope_allowed('FULL') THEN RAISE EXCEPTION 'Unsupported paper scope' USING ERRCODE='22023'; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('fullTestId',t.id,'name',t.name,
      'papers',jsonb_build_object('MATH',m.name,'READING',r.name,'SCIENCE',s.name),
      'substituteCount',(SELECT count(*)::integer FROM tsa.original_paper_offerings o
        CROSS JOIN LATERAL jsonb_array_elements(o.versions) item WHERE o.id=ANY(chosen.ids) AND item->'substitute'='true'::jsonb),
      'attemptCount',tsa_private.original_paper_full_test_attempt_count(t.id,who)) ORDER BY t.name, t.id),'[]'::jsonb) INTO tests
  FROM tsa.original_paper_current_full_tests t
  JOIN tsa.original_papers m ON m.id=t.math_paper_id
  JOIN tsa.original_papers r ON r.id=t.reading_paper_id
  JOIN tsa.original_papers s ON s.id=t.science_paper_id
  CROSS JOIN LATERAL (SELECT tsa_private.original_paper_full_test_offerings(t.id) AS ids OFFSET 0) chosen
  WHERE chosen.ids IS NOT NULL;
  RETURN jsonb_build_object('scope','FULL','items','[]'::jsonb,'full',jsonb_build_object('available',jsonb_array_length(tests)>0,
    'questionCount',100,'durationSeconds',9000,'attemptCount',(SELECT count(*)::integer FROM tsa.attempts a
      JOIN tsa_private.original_paper_forms f ON f.form_id=a.form_id WHERE a.user_id=who AND f.scope='FULL'),'tests',tests));
END;
$$;

-- Attempt creation as before, except that a full test may be named; its grants stay as they are.
CREATE OR REPLACE FUNCTION tsa.exam_paper_attempt_create(creation_key text, body_hash text, target_scope text, target_offering uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
DECLARE who uuid; prior record; outcome jsonb; picked uuid[]; chosen uuid; form uuid; a record; next_revision bigint;
  receipt jsonb; route text:='POST /api/v6/papers/attempts'; sec text;
BEGIN
  IF creation_key IS NULL OR creation_key !~ '^[!-~]{1,128}$' OR body_hash IS NULL OR body_hash !~ '^sha256:[0-9a-f]{64}$'
    OR NOT tsa_private.original_paper_scope_allowed(target_scope)
    OR (target_scope<>'FULL' AND target_offering IS NULL) THEN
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
  IF target_scope='FULL' AND target_offering IS NOT NULL THEN
    -- The full test the student chose, made of its three papers' current publications.
    IF NOT EXISTS(SELECT 1 FROM tsa.original_paper_current_full_tests WHERE id=target_offering) THEN
      RETURN jsonb_build_object('status','ERROR','code','NOT_FOUND');
    END IF;
    picked:=tsa_private.original_paper_full_test_offerings(target_offering);
    IF picked IS NULL THEN RETURN jsonb_build_object('status','ERROR','code','FORM_UNAVAILABLE'); END IF;
    form:=tsa_private.original_paper_form('FULL',picked[1],picked[2],picked[3]);
  ELSIF target_scope='FULL' THEN
    -- Only the release before hand-picked full tests asks without naming one, for example after a rollback: one
    -- published paper per section, the one this student has taken least, ties at random.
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

REVOKE ALL ON tsa.original_paper_full_tests, tsa.original_paper_full_test_withdrawals, tsa.original_paper_current_full_tests
  FROM PUBLIC, tsa_web, tsa_factory, tsa_exam, tsa_bank;
REVOKE ALL ON FUNCTION tsa_private.check_original_paper_full_test(),
  tsa_private.original_paper_full_test_add(text,uuid,uuid,uuid,text), tsa_private.original_paper_full_test_withdraw(uuid,text,text),
  tsa_private.original_paper_full_test_offerings(uuid), tsa_private.original_paper_full_test_attempt_count(uuid,uuid),
  tsa.exam_full_test_catalog() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tsa.exam_full_test_catalog() TO tsa_exam;
