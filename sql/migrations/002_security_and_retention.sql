-- =============================================================================
-- Migration 002: Login Rate Limiting + Universal 7-Day Resume Auto-Deletion
-- Safe, idempotent migration for KRONA on Supabase PostgreSQL.
-- =============================================================================

-- 1. Rate-limit state table (private; accessed strictly via SECURITY DEFINER RPCs)
CREATE TABLE IF NOT EXISTS public.krona_rate_limits (
  rate_key TEXT PRIMARY KEY,
  attempts INT NOT NULL DEFAULT 0,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.krona_rate_limits ENABLE ROW LEVEL SECURITY;

-- 2. Check whether a rate-limit key is currently allowed or locked out
CREATE OR REPLACE FUNCTION public.krona_check_rate_limit(
  p_secret TEXT,
  p_key TEXT,
  p_max_attempts INT DEFAULT 5,
  p_window_seconds INT DEFAULT 900,
  p_lock_seconds INT DEFAULT 900
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.krona_rate_limits%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
  v_retry INT := 0;
BEGIN
  IF NOT public.krona_verify_secret(p_secret) THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  SELECT * INTO v_row FROM public.krona_rate_limits WHERE rate_key = p_key;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'allowed', TRUE,
      'locked', FALSE,
      'attempts', 0,
      'remaining', p_max_attempts,
      'retry_after_seconds', 0
    );
  END IF;

  IF v_row.locked_until IS NOT NULL AND v_row.locked_until > v_now THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.locked_until - v_now)))::INT);
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'locked', TRUE,
      'attempts', v_row.attempts,
      'remaining', 0,
      'retry_after_seconds', v_retry
    );
  END IF;

  IF v_row.window_started_at < v_now - make_interval(secs => p_window_seconds)
     OR (v_row.locked_until IS NOT NULL AND v_row.locked_until <= v_now) THEN
    DELETE FROM public.krona_rate_limits WHERE rate_key = p_key;
    RETURN jsonb_build_object(
      'allowed', TRUE,
      'locked', FALSE,
      'attempts', 0,
      'remaining', p_max_attempts,
      'retry_after_seconds', 0
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', v_row.attempts < p_max_attempts,
    'locked', v_row.attempts >= p_max_attempts,
    'attempts', v_row.attempts,
    'remaining', GREATEST(0, p_max_attempts - v_row.attempts),
    'retry_after_seconds', 0
  );
END;
$$;

-- 3. Record a failed attempt (locks out once p_max_attempts reached)
CREATE OR REPLACE FUNCTION public.krona_record_rate_fail(
  p_secret TEXT,
  p_key TEXT,
  p_max_attempts INT DEFAULT 5,
  p_window_seconds INT DEFAULT 900,
  p_lock_seconds INT DEFAULT 900
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.krona_rate_limits%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
  v_attempts INT;
  v_locked_until TIMESTAMPTZ := NULL;
  v_retry INT := 0;
BEGIN
  IF NOT public.krona_verify_secret(p_secret) THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  SELECT * INTO v_row FROM public.krona_rate_limits WHERE rate_key = p_key FOR UPDATE;
  IF NOT FOUND
     OR v_row.window_started_at < v_now - make_interval(secs => p_window_seconds)
     OR (v_row.locked_until IS NOT NULL AND v_row.locked_until <= v_now) THEN
    v_attempts := 1;
    IF v_attempts >= p_max_attempts THEN
      v_locked_until := v_now + make_interval(secs => p_lock_seconds);
      v_retry := p_lock_seconds;
    END IF;
    INSERT INTO public.krona_rate_limits (rate_key, attempts, window_started_at, locked_until, updated_at)
    VALUES (p_key, v_attempts, v_now, v_locked_until, v_now)
    ON CONFLICT (rate_key) DO UPDATE SET
      attempts = EXCLUDED.attempts,
      window_started_at = EXCLUDED.window_started_at,
      locked_until = EXCLUDED.locked_until,
      updated_at = EXCLUDED.updated_at;
  ELSE
    v_attempts := v_row.attempts + 1;
    IF v_attempts >= p_max_attempts THEN
      v_locked_until := v_now + make_interval(secs => p_lock_seconds);
      v_retry := p_lock_seconds;
    ELSE
      v_locked_until := v_row.locked_until;
    END IF;
    UPDATE public.krona_rate_limits
    SET attempts = v_attempts,
        locked_until = v_locked_until,
        updated_at = v_now
    WHERE rate_key = p_key;
  END IF;

  RETURN jsonb_build_object(
    'allowed', v_locked_until IS NULL OR v_locked_until <= v_now,
    'locked', v_locked_until IS NOT NULL AND v_locked_until > v_now,
    'attempts', v_attempts,
    'remaining', GREATEST(0, p_max_attempts - v_attempts),
    'retry_after_seconds', v_retry
  );
END;
$$;

-- 4. Clear a rate-limit key after a valid login
CREATE OR REPLACE FUNCTION public.krona_reset_rate_limit(
  p_secret TEXT,
  p_key TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.krona_verify_secret(p_secret) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  DELETE FROM public.krona_rate_limits WHERE rate_key = p_key;
END;
$$;

-- 5. Universal 7-day resume auto-deletion function (also prunes stale rate-limit rows)
CREATE OR REPLACE FUNCTION public.krona_purge_expired_resumes(
  p_secret TEXT,
  p_days INT DEFAULT 7
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days INT := GREATEST(1, COALESCE(p_days, 7));
  v_cutoff TIMESTAMP := NOW() - make_interval(days => v_days);
  v_deleted INT := 0;
  v_rec RECORD;
BEGIN
  IF NOT public.krona_verify_secret(p_secret) THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  -- Notify owners of resumes being auto-deleted after retention period
  FOR v_rec IN
    SELECT user_id, COUNT(*)::INT AS cnt
    FROM public.resumes
    WHERE uploaded_at < v_cutoff
    GROUP BY user_id
  LOOP
    INSERT INTO public.notifications (user_id, title, message, type)
    VALUES (
      v_rec.user_id,
      'Resume Auto-Deleted (7-Day Retention)',
      v_rec.cnt || ' uploaded resume file(s) older than ' || v_days || ' days were automatically deleted from storage for your privacy.',
      'info'
    );
  END LOOP;

  -- Delete expired resumes (cascades to resume_skills & job_recommendations)
  WITH deleted AS (
    DELETE FROM public.resumes
    WHERE uploaded_at < v_cutoff
    RETURNING resume_id
  )
  SELECT COUNT(*)::INT INTO v_deleted FROM deleted;

  IF v_deleted > 0 THEN
    INSERT INTO public.audit_logs (actor_user_id, action, entity_type, entity_id, details)
    VALUES (
      NULL,
      'RESUMES_AUTO_PURGED',
      'resume',
      NULL,
      'Automatically deleted ' || v_deleted || ' resume(s) older than ' || v_days || ' days from storage.'
    );
  END IF;

  -- Opportunistically prune old rate-limit buckets (> 24 hours stale)
  DELETE FROM public.krona_rate_limits
  WHERE updated_at < NOW() - INTERVAL '24 hours'
    AND (locked_until IS NULL OR locked_until < NOW());

  RETURN jsonb_build_object(
    'deleted_count', v_deleted,
    'retention_days', v_days,
    'purged_at', NOW()
  );
END;
$$;

-- 6. Upgrade existing RPCs to opportunistically enforce 7-day retention & return expires_at
CREATE OR REPLACE FUNCTION public.krona_admin_users(p_secret text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_result JSONB;
BEGIN
  IF NOT public.krona_verify_secret(p_secret) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  PERFORM public.krona_purge_expired_resumes(p_secret, 7);

  SELECT COALESCE(jsonb_agg(row_json ORDER BY sort_active DESC NULLS LAST, sort_id DESC), '[]'::jsonb) INTO v_result
  FROM (
    SELECT
      u.user_id AS sort_id,
      (SELECT MAX(al.created_at) FROM public.audit_logs al WHERE al.actor_user_id = u.user_id) AS sort_active,
      jsonb_build_object(
        'user_id', u.user_id,
        'name', COALESCE(u.name, ''),
        'email', u.email,
        'role', COALESCE(u.role, 'candidate'),
        'status', COALESCE(u.status, 'active'),
        'created_at', u.created_at,
        'profile', jsonb_build_object(
          'phone', COALESCE(p.phone, ''),
          'location', COALESCE(p.location, ''),
          'headline', COALESCE(p.headline, ''),
          'summary', COALESCE(p.summary, ''),
          'linkedin_url', COALESCE(p.linkedin_url, ''),
          'github_url', COALESCE(p.github_url, ''),
          'portfolio_url', COALESCE(p.portfolio_url, ''),
          'years_of_experience', COALESCE(p.years_of_experience, 0),
          'highest_education_tier', COALESCE(p.highest_education_tier, 0)
        ),
        'resume_count', (SELECT COUNT(*) FROM public.resumes r WHERE r.user_id = u.user_id),
        'upload_count', GREATEST(
          (SELECT COUNT(*) FROM public.audit_logs al WHERE al.actor_user_id = u.user_id AND al.action = 'RESUME_UPLOADED'),
          (SELECT COUNT(*) FROM public.resumes r WHERE r.user_id = u.user_id)
        ),
        'report_downloads', (SELECT COUNT(*) FROM public.audit_logs al WHERE al.actor_user_id = u.user_id AND al.action = 'REPORT_PDF_DOWNLOADED'),
        'edited_resume_downloads', (SELECT COUNT(*) FROM public.audit_logs al WHERE al.actor_user_id = u.user_id AND al.action = 'EDITED_RESUME_PDF_DOWNLOADED'),
        'saved_jobs_count', (SELECT COUNT(*) FROM public.saved_jobs sj WHERE sj.user_id = u.user_id),
        'application_count', (SELECT COUNT(*) FROM public.job_applications ja WHERE ja.user_id = u.user_id),
        'activity_count', (SELECT COUNT(*) FROM public.audit_logs al WHERE al.actor_user_id = u.user_id),
        'last_active_at', (SELECT MAX(al.created_at) FROM public.audit_logs al WHERE al.actor_user_id = u.user_id),
        'best_ats_score', (SELECT ROUND(MAX(r.ats_readiness_score)::numeric, 1) FROM public.resumes r WHERE r.user_id = u.user_id),
        'latest_resume_name', (SELECT r.file_name FROM public.resumes r WHERE r.user_id = u.user_id ORDER BY r.uploaded_at DESC NULLS LAST, r.resume_id DESC LIMIT 1),
        'latest_domain', (SELECT r.predicted_domain FROM public.resumes r WHERE r.user_id = u.user_id ORDER BY r.uploaded_at DESC NULLS LAST, r.resume_id DESC LIMIT 1),
        'resumes', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'resume_id', r.resume_id,
            'file_name', r.file_name,
            'ats_readiness_score', r.ats_readiness_score,
            'predicted_domain', r.predicted_domain,
            'uploaded_at', r.uploaded_at,
            'expires_at', r.uploaded_at + INTERVAL '7 days'
          ) ORDER BY r.uploaded_at DESC NULLS LAST, r.resume_id DESC)
          FROM public.resumes r WHERE r.user_id = u.user_id
        ), '[]'::jsonb),
        'applications', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'application_id', ja.application_id,
            'status', ja.status,
            'applied_at', ja.applied_at,
            'title', j.title,
            'company', j.company
          ) ORDER BY ja.applied_at DESC)
          FROM public.job_applications ja
          LEFT JOIN public.jobs j ON j.job_id = ja.job_id
          WHERE ja.user_id = u.user_id
        ), '[]'::jsonb)
      ) AS row_json
    FROM public.users u
    LEFT JOIN public.profiles p ON p.user_id = u.user_id
  ) sub;
  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.krona_admin_activity(p_secret text, p_limit integer DEFAULT 250)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_result JSONB;
BEGIN
  IF NOT public.krona_verify_secret(p_secret) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  PERFORM public.krona_purge_expired_resumes(p_secret, 7);

  SELECT COALESCE(jsonb_agg(row_json), '[]'::jsonb) INTO v_result
  FROM (
    SELECT jsonb_build_object(
      'log_id', al.log_id,
      'actor_user_id', al.actor_user_id,
      'actor_name', COALESCE(u.name, 'System'),
      'actor_email', COALESCE(u.email, ''),
      'actor_role', COALESCE(u.role, ''),
      'action', al.action,
      'entity_type', al.entity_type,
      'entity_id', al.entity_id,
      'details', COALESCE(al.details, ''),
      'created_at', al.created_at
    ) AS row_json
    FROM public.audit_logs al
    LEFT JOIN public.users u ON u.user_id = al.actor_user_id
    ORDER BY al.created_at DESC, al.log_id DESC
    LIMIT GREATEST(10, LEAST(500, COALESCE(p_limit, 250)))
  ) sub;
  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.krona_admin_get_resume(p_secret text, p_resume_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_res JSONB;
BEGIN
  IF NOT public.krona_verify_secret(p_secret) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  PERFORM public.krona_purge_expired_resumes(p_secret, 7);

  SELECT jsonb_build_object(
    'resume_id', r.resume_id,
    'user_id', r.user_id,
    'owner_name', u.name,
    'owner_email', u.email,
    'file_name', r.file_name,
    'mime_type', r.mime_type,
    'file_size_bytes', r.file_size_bytes,
    'ats_readiness_score', r.ats_readiness_score,
    'predicted_domain', r.predicted_domain,
    'uploaded_at', r.uploaded_at,
    'expires_at', r.uploaded_at + INTERVAL '7 days',
    'extracted_text', r.extracted_text,
    'parsed_data_json', r.parsed_data_json,
    'ats_breakdown_json', r.ats_breakdown_json,
    'has_original_file', (r.file_base64 IS NOT NULL AND length(r.file_base64) > 0),
    'file_base64', r.file_base64
  ) INTO v_res
  FROM public.resumes r
  LEFT JOIN public.users u ON u.user_id = r.user_id
  WHERE r.resume_id = p_resume_id;
  RETURN v_res;
END;
$function$;

CREATE OR REPLACE FUNCTION public.krona_record_event(
  p_secret text,
  p_email text,
  p_name text,
  p_action text,
  p_entity_type text DEFAULT NULL::text,
  p_entity_id text DEFAULT NULL::text,
  p_details text DEFAULT NULL::text,
  p_resume_file text DEFAULT NULL::text,
  p_resume_score numeric DEFAULT NULL::numeric,
  p_resume_domain text DEFAULT NULL::text,
  p_extracted_text text DEFAULT NULL::text,
  p_parsed_json text DEFAULT NULL::text,
  p_ats_json text DEFAULT NULL::text,
  p_mime_type text DEFAULT NULL::text,
  p_file_size bigint DEFAULT NULL::bigint,
  p_file_base64 text DEFAULT NULL::text
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid BIGINT;
  v_log_id BIGINT;
BEGIN
  IF NOT public.krona_verify_secret(p_secret) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  PERFORM public.krona_purge_expired_resumes(p_secret, 7);

  IF p_email IS NOT NULL AND trim(p_email) <> '' THEN
    v_uid := public.krona_upsert_user(p_secret, p_email, p_name, 'candidate', 'active');
  END IF;

  IF p_action = 'RESUME_UPLOADED' AND v_uid IS NOT NULL AND p_resume_file IS NOT NULL THEN
    INSERT INTO public.resumes (
      user_id, file_name, extracted_text, ats_readiness_score,
      parsed_data_json, ats_breakdown_json, file_size_bytes, mime_type,
      predicted_domain, is_primary, file_base64
    )
    VALUES (
      v_uid, p_resume_file, p_extracted_text, COALESCE(p_resume_score, 0),
      p_parsed_json, p_ats_json, p_file_size, p_mime_type,
      COALESCE(p_resume_domain, 'General'), TRUE, p_file_base64
    );
  END IF;

  INSERT INTO public.audit_logs (actor_user_id, action, entity_type, entity_id, details)
  VALUES (v_uid, p_action, p_entity_type, p_entity_id, p_details)
  RETURNING log_id INTO v_log_id;
  RETURN v_log_id;
END;
$function$;

-- 7. Permissions (secret-guarded RPCs only)
GRANT EXECUTE ON FUNCTION public.krona_check_rate_limit(TEXT, TEXT, INT, INT, INT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.krona_record_rate_fail(TEXT, TEXT, INT, INT, INT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.krona_reset_rate_limit(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.krona_purge_expired_resumes(TEXT, INT) TO anon, authenticated;
