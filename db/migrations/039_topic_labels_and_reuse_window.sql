-- Topic labels, topic-spread selection support, a reuse window over recent attempts and long-lived guest sessions
-- (ADR-016, owner decisions of 2026-12-18). Additive: with tsa.reuse_window_attempts unset every function behaves as before.

-- Topic labels: append-only, bound to a question version and its content hash; the latest row wins.
CREATE TABLE tsa.question_topic_labels (
  id uuid PRIMARY KEY,
  question_version_id uuid NOT NULL REFERENCES tsa.question_versions(id) ON DELETE RESTRICT,
  content_hash text NOT NULL CHECK (content_hash ~ '^sha256:[0-9a-f]{64}$'),
  section text NOT NULL CHECK (section IN ('MATH','READING','SCIENCE')),
  topic_code text NOT NULL CHECK (topic_code ~ '^(MATH|READING|SCIENCE)\.[A-Z]{2,16}$' AND starts_with(topic_code, section || '.')),
  subtopic_code text NOT NULL CHECK (subtopic_code ~ '^(MATH|READING|SCIENCE)\.[A-Z]{2,16}\.[A-Z][A-Z0-9_]{1,47}$'
    AND starts_with(subtopic_code, topic_code || '.')),
  labeller text NOT NULL CHECK (length(labeller) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp() CHECK (isfinite(created_at))
);
CREATE INDEX question_topic_labels_version_idx ON tsa.question_topic_labels (question_version_id, created_at DESC, id DESC);

CREATE FUNCTION tsa_private.check_topic_label() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,tsa AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM tsa.question_versions v
    WHERE v.id=NEW.question_version_id AND v.content_hash=NEW.content_hash AND v.section::text=NEW.section) THEN
    RAISE EXCEPTION 'Topic label does not match its question version' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER question_topic_labels_match BEFORE INSERT ON tsa.question_topic_labels
  FOR EACH ROW EXECUTE FUNCTION tsa_private.check_topic_label();
CREATE TRIGGER question_topic_labels_append_only BEFORE UPDATE OR DELETE ON tsa.question_topic_labels
  FOR EACH ROW EXECUTE FUNCTION tsa.reject_immutable_row();
REVOKE ALL ON tsa.question_topic_labels FROM PUBLIC, tsa_web, tsa_factory, tsa_exam, tsa_bank;
REVOKE ALL ON FUNCTION tsa_private.check_topic_label() FROM PUBLIC;

CREATE FUNCTION tsa.assembly_topic_labels(version_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
DECLARE result jsonb;
BEGIN
  PERFORM tsa.assembly_candidate();
  IF version_ids IS NULL OR cardinality(version_ids)=0 THEN RETURN '{}'::jsonb; END IF;
  IF cardinality(version_ids)>10000 THEN RAISE EXCEPTION 'Too many version labels requested' USING ERRCODE='22023'; END IF;
  SELECT COALESCE(jsonb_object_agg(l.question_version_id::text,
    jsonb_build_object('topic',l.topic_code,'subtopic',l.subtopic_code)),'{}'::jsonb)
  INTO result
  FROM (SELECT DISTINCT ON (t.question_version_id) t.question_version_id,t.topic_code,t.subtopic_code
    FROM tsa.question_topic_labels t
    JOIN tsa.question_versions v ON v.id=t.question_version_id AND v.content_hash=t.content_hash
    WHERE t.question_version_id=ANY(version_ids)
    ORDER BY t.question_version_id,t.created_at DESC,t.id DESC) l;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION tsa.assembly_topic_labels(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tsa.assembly_topic_labels(uuid[]) TO tsa_exam;

-- The history that blocks reuse: the lifetime history by default; with tsa.reuse_window_attempts=N only the questions of
-- the user's last N attempts (0: none).
CREATE FUNCTION tsa_private.reuse_history(who uuid) RETURNS TABLE(question_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
DECLARE setting text:=nullif(current_setting('tsa.reuse_window_attempts',true),''); window_size integer;
BEGIN
  IF setting IS NULL THEN
    RETURN QUERY SELECT h.question_id FROM tsa.student_question_history h WHERE h.user_id=who;
    RETURN;
  END IF;
  IF setting !~ '^[0-9]{1,2}$' THEN RAISE EXCEPTION 'Invalid reuse window' USING ERRCODE='22023'; END IF;
  window_size:=setting::integer;
  IF window_size=0 THEN RETURN; END IF;
  RETURN QUERY SELECT DISTINCT fs.question_id
    FROM (SELECT a.form_id FROM tsa.attempts a WHERE a.user_id=who ORDER BY a.created_at DESC, a.id DESC LIMIT window_size) recent
    JOIN tsa.form_slots fs ON fs.form_id=recent.form_id;
END;
$$;
REVOKE ALL ON FUNCTION tsa_private.reuse_history(uuid) FROM PUBLIC;

-- When the caller last saw each question and duplicate group, used only to prefer questions never seen.
CREATE FUNCTION tsa.assembly_seen_questions() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $$
DECLARE who uuid; result jsonb;
BEGIN
  who:=tsa.assembly_candidate();
  WITH seen AS MATERIALIZED (
    SELECT fs.question_id, max(a.created_at) AS seen_at
    FROM tsa.attempts a JOIN tsa.form_slots fs ON fs.form_id=a.form_id
    WHERE a.user_id=who GROUP BY fs.question_id
  )
  SELECT jsonb_build_object(
    'questions',COALESCE((SELECT jsonb_object_agg(s.question_id::text,s.seen_at) FROM seen s),'{}'::jsonb),
    'groups',COALESCE((SELECT jsonb_object_agg(g.group_id::text,g.seen_at) FROM (
      SELECT m.group_id,max(s.seen_at) AS seen_at FROM seen s JOIN tsa.duplicate_group_members m ON m.question_id=s.question_id
      GROUP BY m.group_id) g),'{}'::jsonb))
  INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION tsa.assembly_seen_questions() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tsa.assembly_seen_questions() TO tsa_exam;

-- The stock and both commit functions read history through reuse_history; a question served again outside the window
-- keeps its first-assignment row.
DO $$
DECLARE
  target text;
  definition text;
  old_fragment text;
  new_fragment text;
BEGIN
  target := 'tsa.assembly_standalone_stock(uuid)';
  definition := pg_get_functiondef(target::regprocedure);

    old_fragment := $old$'historyQuestionIds',COALESCE((SELECT jsonb_agg(question_id ORDER BY question_id) FROM tsa.student_question_history WHERE user_id=who),'[]'::jsonb),$old$;
    new_fragment := $new$'historyQuestionIds',COALESCE((SELECT jsonb_agg(h.question_id ORDER BY h.question_id) FROM tsa_private.reuse_history(who) h),'[]'::jsonb),$new$;
    IF position(old_fragment IN definition)=0 OR position(old_fragment IN replace(definition,old_fragment,''))>0 THEN
      RAISE EXCEPTION 'Missing history question ids seam in %', target;
    END IF;
    definition := replace(definition, old_fragment, new_fragment);

    old_fragment := $old$FROM tsa.student_question_history h
      JOIN tsa.duplicate_group_members m ON m.question_id=h.question_id WHERE h.user_id=who),'[]'::jsonb),$old$;
    new_fragment := $new$FROM tsa_private.reuse_history(who) h
      JOIN tsa.duplicate_group_members m ON m.question_id=h.question_id),'[]'::jsonb),$new$;
    IF position(old_fragment IN definition)=0 OR position(old_fragment IN replace(definition,old_fragment,''))>0 THEN
      RAISE EXCEPTION 'Missing history group ids seam in %', target;
    END IF;
    definition := replace(definition, old_fragment, new_fragment);

  EXECUTE definition;

  FOREACH target IN ARRAY ARRAY['tsa.assembly_commit_personal(text,text,jsonb)', 'tsa.assembly_commit_simulation(text,text,jsonb)'] LOOP
    definition := pg_get_functiondef(target::regprocedure);

    old_fragment := $old$JOIN tsa.student_question_history h ON h.user_id=who
      LEFT JOIN tsa.duplicate_group_members hm ON hm.question_id=h.question_id$old$;
    new_fragment := $new$JOIN tsa_private.reuse_history(who) h ON true
      LEFT JOIN tsa.duplicate_group_members hm ON hm.question_id=h.question_id$new$;
    IF position(old_fragment IN definition)=0 OR position(old_fragment IN replace(definition,old_fragment,''))>0 THEN
      RAISE EXCEPTION 'Missing history check seam in %', target;
    END IF;
    definition := replace(definition, old_fragment, new_fragment);

    old_fragment := $old$SELECT who,(s->>'questionId')::uuid,attempt_id FROM jsonb_array_elements(selected) s;
  END IF;$old$;
    new_fragment := $new$SELECT who,(s->>'questionId')::uuid,attempt_id FROM jsonb_array_elements(selected) s
    ON CONFLICT(user_id,question_id) DO NOTHING;
  END IF;$new$;
    IF position(old_fragment IN definition)=0 OR position(old_fragment IN replace(definition,old_fragment,''))>0 THEN
      RAISE EXCEPTION 'Missing history insert seam in %', target;
    END IF;
    definition := replace(definition, old_fragment, new_fragment);

    EXECUTE definition;
  END LOOP;
END $$;

-- Guests keep their browser session for 30 days; staff sessions are still issued for 8 hours by the application.
DO $$
DECLARE constraint_name text;
BEGIN
  SELECT c.conname INTO constraint_name FROM pg_constraint c
  WHERE c.conrelid='tsa_private.local_auth_sessions'::regclass AND c.contype='c'
    AND pg_get_constraintdef(c.oid) LIKE '%08:00:00%';
  IF constraint_name IS NULL THEN RAISE EXCEPTION 'Missing session lifetime constraint'; END IF;
  EXECUTE format('ALTER TABLE tsa_private.local_auth_sessions DROP CONSTRAINT %I', constraint_name);
END $$;
ALTER TABLE tsa_private.local_auth_sessions ADD CONSTRAINT local_auth_sessions_lifetime_check
  CHECK (expires_at <= created_at + interval '30 days');
