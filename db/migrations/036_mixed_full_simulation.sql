-- Mixed full simulation (ADR-009): blueprint/5 reuses the blueprint/3 chess-clock simulation with all six interaction
-- types under practice-binary-v3. A connection opts in with tsa.enable_mixed_simulation beside tsa.enable_full_simulation
-- (/api/v5); then only blueprint/5 forms are visible, and a plain simulation connection (/api/v3) sees only blueprint/3.
ALTER TABLE tsa.blueprint_versions DROP CONSTRAINT blueprint_versions_schema_version_check;
ALTER TABLE tsa.blueprint_versions ADD CONSTRAINT blueprint_versions_schema_version_check
 CHECK(schema_version IN('blueprint/1','blueprint/2','blueprint/3','blueprint/4','blueprint/5'));

CREATE FUNCTION tsa_private.mixed_simulation_requested() RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT COALESCE(current_setting('tsa.enable_full_simulation',true),'false')='true'
  AND COALESCE(current_setting('tsa.enable_mixed_simulation',true),'false')='true'
$$;
REVOKE ALL ON FUNCTION tsa_private.mixed_simulation_requested() FROM PUBLIC;

CREATE OR REPLACE FUNCTION tsa_private.simulation_form(target_form uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,tsa AS $$
 SELECT EXISTS(SELECT 1 FROM tsa.forms f JOIN tsa.blueprint_versions b ON b.id=f.blueprint_version_id
 WHERE f.id=target_form AND b.schema_version IN('blueprint/3','blueprint/5'))
$$;

CREATE FUNCTION tsa_private.mixed_simulation_form(target_form uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,tsa AS $$
 SELECT EXISTS(SELECT 1 FROM tsa.forms f JOIN tsa.blueprint_versions b ON b.id=f.blueprint_version_id
 WHERE f.id=target_form AND b.schema_version='blueprint/5')
$$;
REVOKE ALL ON FUNCTION tsa_private.mixed_simulation_form(uuid) FROM PUBLIC;

-- The blueprint/3 rule is unchanged; blueprint/5 has the same fixed schedule and policies with up to six types.
CREATE OR REPLACE FUNCTION tsa_private.simulation_active(target_blueprint uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
 SELECT COALESCE(current_setting('tsa.enable_full_simulation',true),'false')='true' AND EXISTS(
 SELECT 1 FROM tsa.blueprint_versions b WHERE b.id=target_blueprint
 AND b.schema_version=CASE WHEN tsa_private.mixed_simulation_requested() THEN 'blueprint/5' ELSE 'blueprint/3' END
 AND b.config->>'schemaVersion'=b.schema_version AND b.config->>'profileKind'='FULL_SIMULATION'
 AND b.config->>'scoringPolicy'=CASE WHEN b.schema_version='blueprint/5' THEN 'practice-binary-v3' ELSE 'practice-binary-v1' END
 AND b.config->>'releasePolicy'='after-grade-v1' AND b.config->>'bundlePolicy'='ALL_OR_NONE'
 AND b.config->'sections'='[{"id":"math","section":"MATH","count":40,"durationSeconds":3600},{"id":"reading","section":"READING","count":20,"durationSeconds":1800},{"id":"science","section":"SCIENCE","count":40,"durationSeconds":3600}]'::jsonb
 AND jsonb_array_length(b.config->'allowedTypes') BETWEEN 1 AND CASE WHEN b.schema_version='blueprint/5' THEN 6 ELSE 3 END
 AND jsonb_array_length(b.config->'allowedTypes')=(SELECT count(DISTINCT t) FROM jsonb_array_elements_text(b.config->'allowedTypes') t)
 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(b.config->'allowedTypes') t WHERE t NOT IN
  ('SINGLE_CHOICE','MULTIPLE_CHOICE','TRUE_FALSE_GROUP','NUMERIC_RESPONSE','CLOZE','MATCHING')
  OR (b.schema_version='blueprint/3' AND t NOT IN('SINGLE_CHOICE','MULTIPLE_CHOICE','TRUE_FALSE_GROUP'))))
$$;

CREATE OR REPLACE FUNCTION tsa_private.attempt_api_root() RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN COALESCE(current_setting('tsa.enable_full_simulation',true),'false')='true'
   AND COALESCE(current_setting('tsa.enable_mixed_simulation',true),'false')='true' THEN '/api/v5/attempts'
  WHEN COALESCE(current_setting('tsa.enable_full_simulation',true),'false')='true' THEN '/api/v3/attempts'
  WHEN COALESCE(current_setting('tsa.enable_cloze_matching',true),'false')='true' THEN '/api/v4/attempts'
  WHEN COALESCE(current_setting('tsa.enable_numeric_practice',true),'false')='true' THEN '/api/v2/attempts'
  ELSE '/api/v1/attempts' END
$$;
REVOKE ALL ON FUNCTION tsa_private.attempt_api_root() FROM PUBLIC;

DO $$
DECLARE definition text; target text; fragment text;
BEGIN
 -- An attempt is reachable only through the simulation protocol version that created it.
 definition:=pg_get_functiondef('tsa_private.attempt_protocol_allowed(uuid)'::regprocedure);
 fragment:=$old$THEN tsa_private.simulation_form(f.id)
    WHEN$old$;
 IF position(fragment IN definition)=0 THEN RAISE EXCEPTION 'Missing simulation protocol seam'; END IF;
 EXECUTE replace(definition,fragment,$new$THEN tsa_private.simulation_form(f.id)
     AND tsa_private.mixed_simulation_form(f.id)=tsa_private.mixed_simulation_requested()
    WHEN$new$);

 definition:=pg_get_functiondef('tsa_private.practice_question_compatible(uuid,uuid)'::regprocedure);
 fragment:=$old$((b.schema_version='blueprint/3' AND$old$;
 IF position(fragment IN definition)=0 THEN RAISE EXCEPTION 'Missing simulation compatibility seam'; END IF;
 EXECUTE replace(definition,fragment,$new$((b.schema_version='blueprint/5' AND tsa_private.simulation_active(b.id) AND (
      (q.schema_version='question/1' AND s.scoring_policy_version='practice-binary-v1')
   OR (q.schema_version='question/2' AND s.scoring_policy_version='practice-binary-v2')
   OR (q.schema_version='question/3' AND s.scoring_policy_version='practice-binary-v3'))) OR
    (b.schema_version='blueprint/3' AND$new$);

 definition:=pg_get_functiondef('tsa.bank_question_selection_allowed(uuid)'::regprocedure);
 fragment:=$old$OR COALESCE(current_setting('tsa.enable_cloze_matching',true),'false')='true'))$old$;
 IF position(fragment IN definition)=0 THEN RAISE EXCEPTION 'Missing question/2 selection seam'; END IF;
 definition:=replace(definition,fragment,$new$OR COALESCE(current_setting('tsa.enable_cloze_matching',true),'false')='true'
     OR tsa_private.mixed_simulation_requested()))$new$);
 fragment:=$old$OR (qv.schema_version='question/3' AND COALESCE(current_setting('tsa.enable_cloze_matching',true),'false')='true')$old$;
 IF position(fragment IN definition)=0 THEN RAISE EXCEPTION 'Missing question/3 selection seam'; END IF;
 EXECUTE replace(definition,fragment,$new$OR (qv.schema_version='question/3' AND (COALESCE(current_setting('tsa.enable_cloze_matching',true),'false')='true'
     OR tsa_private.mixed_simulation_requested()))$new$);

 definition:=pg_get_functiondef('tsa.assembly_commit_simulation(text,text,jsonb)'::regprocedure);
 fragment:=$old$m->>'schemaVersion' IS DISTINCT FROM ('assembly-manifest/3')$old$;
 IF position(fragment IN definition)=0 THEN RAISE EXCEPTION 'Missing simulation manifest seam'; END IF;
 definition:=replace(definition,fragment,$new$m->>'schemaVersion' IS DISTINCT FROM (CASE WHEN b.schema_version='blueprint/5' THEN 'assembly-manifest/5' ELSE 'assembly-manifest/3' END)$new$);
 fragment:=$old$'schemaVersion','sealed-form/3'$old$;
 IF position(fragment IN definition)=0 THEN RAISE EXCEPTION 'Missing simulation seal seam'; END IF;
 EXECUTE replace(definition,fragment,$new$'schemaVersion',CASE WHEN b.schema_version='blueprint/5' THEN 'sealed-form/5' ELSE 'sealed-form/3' END$new$);

 FOREACH target IN ARRAY ARRAY['tsa_private.simulation_start(uuid,text,text)', 'tsa.exam_simulation_switch(uuid,text,text,text)'] LOOP
  definition:=pg_get_functiondef(target::regprocedure);
  fragment:=$old$scope:='POST /api/v3/attempts/'||$old$;
  IF position(fragment IN definition)=0 THEN RAISE EXCEPTION 'Missing simulation command scope seam in %',target; END IF;
  EXECUTE replace(definition,fragment,$new$scope:='POST '||tsa_private.attempt_api_root()||'/'||$new$);
 END LOOP;

 -- The simulation history predates practice-binary-v3; mixed results must appear in it.
 definition:=pg_get_functiondef('tsa.exam_simulation_history(integer,timestamptz,uuid)'::regprocedure);
 fragment:=$old$s.policy_version IN('practice-binary-v1','practice-binary-v2')$old$;
 IF position(fragment IN definition)=0 THEN RAISE EXCEPTION 'Missing simulation history policy seam'; END IF;
 EXECUTE replace(definition,fragment,$new$s.policy_version IN('practice-binary-v1','practice-binary-v2','practice-binary-v3')$new$);
END $$;
