-- Mixed section tests (ADR-009): the blueprint/4 practice protocol, whose contracts and practice-binary-v3 scoring already
-- cover all six interaction types, may now select choice question/1 and numeric question/2 versions beside question/3.
-- Each slot keeps its own question's scoring label; the form keeps practice-binary-v3. Existing blueprint/4 offerings
-- are unchanged in effect because allowedTypes still filters stock. Other protocols are untouched.
DO $$
DECLARE definition text; fragment text;
BEGIN
 definition:=pg_get_functiondef('tsa_private.practice_question_compatible(uuid,uuid)'::regprocedure);
 fragment:=$old$(b.schema_version='blueprint/4' AND q.schema_version='question/3' AND s.scoring_policy_version='practice-binary-v3'$old$;
 IF position(fragment IN definition)=0 THEN RAISE EXCEPTION 'Missing blueprint/4 question compatibility seam'; END IF;
 EXECUTE replace(definition,fragment,$new$(b.schema_version='blueprint/4' AND (
      (q.schema_version='question/1' AND s.scoring_policy_version='practice-binary-v1')
   OR (q.schema_version='question/2' AND s.scoring_policy_version='practice-binary-v2')
   OR (q.schema_version='question/3' AND s.scoring_policy_version='practice-binary-v3'))$new$);

 definition:=pg_get_functiondef('tsa.bank_question_selection_allowed(uuid)'::regprocedure);
 fragment:=$old$OR (qv.schema_version='question/2' AND COALESCE(current_setting('tsa.enable_numeric_practice',true),'false')='true')$old$;
 IF position(fragment IN definition)=0 THEN RAISE EXCEPTION 'Missing question/2 selection gate seam'; END IF;
 EXECUTE replace(definition,fragment,$new$OR (qv.schema_version='question/2' AND (COALESCE(current_setting('tsa.enable_numeric_practice',true),'false')='true'
     OR COALESCE(current_setting('tsa.enable_cloze_matching',true),'false')='true'))$new$);
END $$;

-- One grading policy per form. A practice-binary-v3 form is graded by practice-binary-v3 whenever its slots carry
-- choice (v1), numeric (v2) or cloze/matching (v3) labels, including a mixed test that happened to draw one kind only;
-- practice-binary-v3 marks all six types, each question 0 or 1. Every other form keeps its one shared slot label, as
-- before; any other mix has no policy and is refused by grading.
CREATE FUNCTION tsa_private.form_grading_policy(target_form uuid) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,tsa,tsa_private AS $$
 SELECT CASE
  WHEN (SELECT f.policy_versions->>'scoring' FROM tsa.forms f WHERE f.id=target_form)='practice-binary-v3'
   AND bool_and(s.policy_version IN('practice-binary-v1','practice-binary-v2','practice-binary-v3')) THEN 'practice-binary-v3'
  WHEN count(DISTINCT s.policy_version)=1 THEN min(s.policy_version)
  END
 FROM tsa_private.form_slot_secrets s WHERE s.form_id=target_form
$$;
REVOKE ALL ON FUNCTION tsa_private.form_grading_policy(uuid) FROM PUBLIC;

DO $$
DECLARE definition text; target text; fragment text;
BEGIN
 -- Grading jobs are keyed by attempt, policy and input hash wherever they are enqueued.
 FOREACH target IN ARRAY ARRAY[
   'tsa.assembly_active_state(boolean)', 'tsa.exam_reconcile_attempt(uuid)', 'tsa.exam_attempt_submit(uuid,text,text)',
   'tsa.exam_worker_sweep(text,integer)', 'tsa_private.simulation_reconcile(uuid)'
 ] LOOP
  definition:=pg_get_functiondef(target::regprocedure);
  fragment:=$old$SELECT policy_version INTO STRICT policy FROM tsa_private.form_slot_secrets WHERE form_id=a.form_id LIMIT 1;$old$;
  IF position(fragment IN definition)=0 THEN RAISE EXCEPTION 'Missing grading job policy seam in %',target; END IF;
  EXECUTE replace(definition,fragment,$new$policy:=tsa_private.form_grading_policy(a.form_id);$new$);
 END LOOP;

 FOREACH target IN ARRAY ARRAY['tsa.exam_worker_load(uuid,text,bigint)', 'tsa.exam_worker_finish(uuid,text,bigint,jsonb)'] LOOP
  definition:=pg_get_functiondef(target::regprocedure);
  fragment:=$old$SELECT min(policy_version) INTO policy FROM tsa_private.form_slot_secrets WHERE form_id=a.form_id;$old$;
  IF position(fragment IN definition)=0 THEN RAISE EXCEPTION 'Missing worker policy seam in %',target; END IF;
  definition:=replace(definition,fragment,$new$policy:=tsa_private.form_grading_policy(a.form_id);$new$);
  fragment:=$old$OR EXISTS(SELECT 1 FROM tsa_private.form_slot_secrets WHERE form_id=a.form_id AND policy_version<>policy)$old$;
  IF position(fragment IN definition)=0 THEN RAISE EXCEPTION 'Missing worker slot policy seam in %',target; END IF;
  EXECUTE replace(definition,fragment,$new$OR policy IS NULL$new$);
 END LOOP;
END $$;
