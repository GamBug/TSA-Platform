-- Difficulty-shaped 4:3:3 assembly (ADR-012, EXAM-102): allow section tests (blueprint/1, /4) and full simulations
-- (blueprint/3, /5) to commit a difficulty-narrowed manifest when opted in via tsa.enable_difficulty_shaping='true'.
-- Every unit in the narrowed manifest must still match a live, eligible unit in stock->'units' (minus exposureCount),
-- with exact projected rightsVersions, exact projected conflicts, and exact history arrays. FAILURE manifests and
-- unshaped calls keep full-stock equality unchanged.

CREATE FUNCTION tsa.assembly_difficulty_ratings(version_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
DECLARE result jsonb;
BEGIN
  PERFORM tsa.assembly_candidate();
  IF version_ids IS NULL OR cardinality(version_ids)=0 THEN RETURN '{}'::jsonb; END IF;
  IF cardinality(version_ids)>10000 THEN RAISE EXCEPTION 'Too many version ratings requested' USING ERRCODE='22023'; END IF;
  WITH requested AS (
    SELECT DISTINCT v.id, v.content_hash, v.difficulty->>'target' AS target_level
    FROM tsa.question_versions v
    JOIN tsa.question_workflow w ON w.question_version_id=v.id AND w.state='APPROVED'
    WHERE v.id = ANY(version_ids)
  ),
  latest AS (
    SELECT DISTINCT ON (r.question_version_id) r.question_version_id AS id, r.evidence->>'level' AS rated_level
    FROM tsa.validation_runs r
    JOIN requested req ON req.id=r.question_version_id AND req.content_hash=r.input_hash
    WHERE r.kind='DIFFICULTY_RATING' AND r.validator_version='difficulty-ensemble/1' AND r.outcome='PASS'
    ORDER BY r.question_version_id, r.created_at DESC, r.id DESC
  )
  SELECT COALESCE(jsonb_object_agg(req.id::text, COALESCE(l.rated_level, req.target_level)), '{}'::jsonb)
  INTO result
  FROM requested req
  LEFT JOIN latest l ON l.id=req.id
  WHERE COALESCE(l.rated_level, req.target_level) IN ('EASY','MEDIUM','HARD');
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION tsa.assembly_difficulty_ratings(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tsa.assembly_difficulty_ratings(uuid[]) TO tsa_exam;

DO $$
DECLARE
  target text;
  definition text;
  old_fragment text;
  new_fragment text;
BEGIN
  FOREACH target IN ARRAY ARRAY['tsa.assembly_commit_personal(text,text,jsonb)', 'tsa.assembly_commit_simulation(text,text,jsonb)'] LOOP
    definition := pg_get_functiondef(target::regprocedure);

    old_fragment := $old$fresh_conflicts jsonb; reading_experiment boolean:=false;$old$;
    new_fragment := $new$fresh_conflicts jsonb; reading_experiment boolean:=false; difficulty_shaped boolean:=false;$new$;
    IF position(old_fragment IN definition)=0 OR position(old_fragment IN replace(definition,old_fragment,''))>0 THEN
      RAISE EXCEPTION 'Missing difficulty_shaped declaration seam in %', target;
    END IF;
    definition := replace(definition, old_fragment, new_fragment);

    old_fragment := $old$reading_experiment:=COALESCE(current_setting('tsa.enable_reading_experiment',true),'false')='true'
    AND tsa_private.reading_experiment_supported(b.id);$old$;
    new_fragment := $new$reading_experiment:=COALESCE(current_setting('tsa.enable_reading_experiment',true),'false')='true'
    AND tsa_private.reading_experiment_supported(b.id);
  difficulty_shaped:=NOT reading_experiment
    AND COALESCE(current_setting('tsa.enable_difficulty_shaping',true),'false')='true'
    AND plan->'result'->>'status'='SUCCESS'
    AND jsonb_typeof(m->'units')='array' AND jsonb_array_length(m->'units')>0
    AND (tsa.section_test_config(b.config) OR tsa_private.simulation_active(b.id));$new$;
    IF position(old_fragment IN definition)=0 OR position(old_fragment IN replace(definition,old_fragment,''))>0 THEN
      RAISE EXCEPTION 'Missing difficulty_shaped flag seam in %', target;
    END IF;
    definition := replace(definition, old_fragment, new_fragment);

    old_fragment := $old$INTO fresh_members FROM jsonb_array_elements(stock->'units') u
    WHERE NOT reading_experiment OR tsa_private.reading_experiment_unit_supported(u);$old$;
    new_fragment := $new$INTO fresh_members FROM jsonb_array_elements(stock->'units') u
    WHERE (NOT reading_experiment OR tsa_private.reading_experiment_unit_supported(u))
      AND (NOT difficulty_shaped OR EXISTS(SELECT 1 FROM jsonb_array_elements(m->'units') mu WHERE mu->>'id'=u->>'id'));$new$;
    IF position(old_fragment IN definition)=0 OR position(old_fragment IN replace(definition,old_fragment,''))>0 THEN
      RAISE EXCEPTION 'Missing difficulty_shaped fresh_members seam in %', target;
    END IF;
    definition := replace(definition, old_fragment, new_fragment);

    old_fragment := $old$INTO fresh_conflicts FROM jsonb_array_elements(stock->'conflicts') edge
    WHERE NOT reading_experiment OR (EXISTS(SELECT 1 FROM jsonb_array_elements(fresh_members) u WHERE u->>'id'=edge->>'leftUnitId')$old$;
    new_fragment := $new$INTO fresh_conflicts FROM jsonb_array_elements(stock->'conflicts') edge
    WHERE NOT (reading_experiment OR difficulty_shaped) OR (EXISTS(SELECT 1 FROM jsonb_array_elements(fresh_members) u WHERE u->>'id'=edge->>'leftUnitId')$new$;
    IF position(old_fragment IN definition)=0 OR position(old_fragment IN replace(definition,old_fragment,''))>0 THEN
      RAISE EXCEPTION 'Missing difficulty_shaped fresh_conflicts seam in %', target;
    END IF;
    definition := replace(definition, old_fragment, new_fragment);

    old_fragment := $old$INTO current_rights FROM jsonb_array_elements(stock->'rightsVersions') r
    WHERE NOT reading_experiment OR EXISTS(SELECT 1 FROM jsonb_array_elements(fresh_members) u$old$;
    new_fragment := $new$INTO current_rights FROM jsonb_array_elements(stock->'rightsVersions') r
    WHERE NOT (reading_experiment OR difficulty_shaped) OR EXISTS(SELECT 1 FROM jsonb_array_elements(fresh_members) u$new$;
    IF position(old_fragment IN definition)=0 OR position(old_fragment IN replace(definition,old_fragment,''))>0 THEN
      RAISE EXCEPTION 'Missing difficulty_shaped current_rights seam in %', target;
    END IF;
    definition := replace(definition, old_fragment, new_fragment);

    old_fragment := $old$OR (reading_experiment AND m->'conflicts' IS DISTINCT FROM fresh_conflicts)
    OR (NOT reading_experiment AND m->'conflicts' IS DISTINCT FROM stock->'conflicts')$old$;
    new_fragment := $new$OR ((reading_experiment OR difficulty_shaped) AND m->'conflicts' IS DISTINCT FROM fresh_conflicts)
    OR (NOT (reading_experiment OR difficulty_shaped) AND m->'conflicts' IS DISTINCT FROM stock->'conflicts')$new$;
    IF position(old_fragment IN definition)=0 OR position(old_fragment IN replace(definition,old_fragment,''))>0 THEN
      RAISE EXCEPTION 'Missing difficulty_shaped conflicts check seam in %', target;
    END IF;
    definition := replace(definition, old_fragment, new_fragment);

    EXECUTE definition;
  END LOOP;
END $$;
