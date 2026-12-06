-- 0002_rpc_functions.sql
-- Atomic PostgreSQL RPC functions with strict search_path and privilege isolation

-- 1. Atomic free Google OAuth vote
CREATE OR REPLACE FUNCTION public.cast_free_vote(
  p_event_id UUID,
  p_vote_category_id UUID,
  p_contingent_id UUID,
  p_user_id UUID,
  p_ip INET DEFAULT NULL,
  p_fingerprint TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_category public.vote_categories%ROWTYPE;
  v_contingent public.contingents%ROWTYPE;
  v_vote_id UUID;
  v_vote_created_at TIMESTAMPTZ;
  v_user_exists BOOLEAN;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'UNAUTHORIZED',
      'message', 'Authenticated voter ID is required'
    );
  END IF;

  SELECT *
  INTO v_event
  FROM public.events
  WHERE id = p_event_id;

  IF NOT FOUND OR NOT v_event.is_active THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'EVENT_NOT_FOUND',
      'message', 'Active event not found'
    );
  END IF;

  IF NOT v_event.free_vote_enabled THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'FREE_VOTE_DISABLED',
      'message', 'Free voting is disabled for this event'
    );
  END IF;

  IF NOW() < v_event.voting_start_at THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'VOTING_NOT_STARTED',
      'message', 'Voting has not started yet'
    );
  END IF;

  IF NOW() > v_event.voting_end_at THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'VOTING_ENDED',
      'message', 'Voting has already ended'
    );
  END IF;

  SELECT *
  INTO v_category
  FROM public.vote_categories
  WHERE id = p_vote_category_id
    AND event_id = p_event_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'CATEGORY_NOT_FOUND',
      'message', 'Vote category not found for this event'
    );
  END IF;

  SELECT *
  INTO v_contingent
  FROM public.contingents
  WHERE id = p_contingent_id
    AND event_id = p_event_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'CONTINGENT_NOT_FOUND',
      'message', 'Contingent not found for this event'
    );
  END IF;

  IF v_contingent.division <> v_category.division THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'DIVISION_MISMATCH',
      'message', 'Contingent division does not match vote category division'
    );
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id)
  INTO v_user_exists;

  IF NOT v_user_exists THEN
    INSERT INTO public.users (id, email, full_name)
    SELECT
      au.id,
      COALESCE(au.email, au.id::text || '@unknown.local'),
      COALESCE(
        NULLIF(au.raw_user_meta_data->>'full_name', ''),
        NULLIF(au.raw_user_meta_data->>'name', ''),
        COALESCE(au.email, 'Voter')
      )
    FROM auth.users au
    WHERE au.id = p_user_id
    ON CONFLICT (id) DO NOTHING;

    SELECT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id)
    INTO v_user_exists;

    IF NOT v_user_exists THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'USER_NOT_FOUND',
        'message', 'Voter account not found'
      );
    END IF;
  END IF;

  BEGIN
    INSERT INTO public.votes (
      event_id,
      vote_category_id,
      contingent_id,
      user_id,
      source,
      vote_weight,
      ip_address,
      device_fingerprint
    )
    VALUES (
      p_event_id,
      p_vote_category_id,
      p_contingent_id,
      p_user_id,
      'free_google',
      1,
      p_ip,
      p_fingerprint
    )
    RETURNING id, created_at
    INTO v_vote_id, v_vote_created_at;
  EXCEPTION
    WHEN unique_violation THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'ALREADY_VOTED',
        'message', 'You have already used your free vote for this category'
      );
  END;

  INSERT INTO public.contingent_vote_totals (
    contingent_id,
    vote_category_id,
    total_votes,
    updated_at
  )
  VALUES (
    p_contingent_id,
    p_vote_category_id,
    1,
    NOW()
  )
  ON CONFLICT (contingent_id, vote_category_id)
  DO UPDATE SET
    total_votes = public.contingent_vote_totals.total_votes + 1,
    updated_at = NOW();

  INSERT INTO public.audit_logs (
    event_id,
    actor_type,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata,
    ip_address
  )
  VALUES (
    p_event_id,
    'voter',
    p_user_id::text,
    'CAST_FREE_VOTE',
    'vote',
    v_vote_id::text,
    jsonb_build_object(
      'vote_category_id', p_vote_category_id,
      'contingent_id', p_contingent_id,
      'source', 'free_google',
      'vote_weight', 1,
      'device_fingerprint', p_fingerprint
    ),
    p_ip
  );

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'VOTE_RECORDED',
    'vote_id', v_vote_id,
    'created_at', v_vote_created_at
  );
END;
$$;

-- 2. Idempotent atomic QRIS paid vote confirmation (handles LATE_PAID safely)
CREATE OR REPLACE FUNCTION public.confirm_paid_vote(
  p_order_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tx public.transactions%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_vote_id UUID;
  v_late_reason TEXT;
BEGIN
  SELECT *
  INTO v_tx
  FROM public.transactions
  WHERE order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'TRANSACTION_NOT_FOUND',
      'message', 'Transaction not found'
    );
  END IF;

  IF v_tx.status <> 'PENDING' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'code', 'ALREADY_PROCESSED',
      'idempotent', true,
      'status', v_tx.status,
      'transaction_id', v_tx.id
    );
  END IF;

  SELECT *
  INTO v_event
  FROM public.events
  WHERE id = v_tx.event_id;

  IF NOT FOUND OR NOT v_event.is_active OR NOT v_event.paid_vote_enabled OR NOW() > v_event.voting_end_at THEN
    v_late_reason := CASE
      WHEN NOT FOUND OR NOT v_event.is_active THEN 'EVENT_INACTIVE'
      WHEN NOT v_event.paid_vote_enabled THEN 'PAID_VOTE_DISABLED'
      ELSE 'AFTER_VOTING_END'
    END;

    UPDATE public.transactions
    SET
      status = 'LATE_PAID',
      paid_at = COALESCE(paid_at, NOW())
    WHERE id = v_tx.id;

    INSERT INTO public.audit_logs (
      event_id,
      actor_type,
      actor_id,
      action,
      entity_type,
      entity_id,
      metadata
    )
    VALUES (
      v_tx.event_id,
      'webhook',
      v_tx.order_id,
      'LATE_PAID_TRANSACTION',
      'transaction',
      v_tx.id::text,
      jsonb_build_object(
        'order_id', v_tx.order_id,
        'vote_category_id', v_tx.vote_category_id,
        'contingent_id', v_tx.contingent_id,
        'vote_quantity', v_tx.vote_quantity,
        'amount', v_tx.amount,
        'reason', v_late_reason
      )
    );

    RETURN jsonb_build_object(
      'ok', true,
      'code', 'LATE_PAID',
      'idempotent', false,
      'status', 'LATE_PAID',
      'transaction_id', v_tx.id,
      'vote_id', NULL
    );
  END IF;

  UPDATE public.transactions
  SET
    status = 'PAID',
    paid_at = COALESCE(paid_at, NOW())
  WHERE id = v_tx.id;

  INSERT INTO public.votes (
    event_id,
    vote_category_id,
    contingent_id,
    user_id,
    transaction_id,
    source,
    vote_weight
  )
  VALUES (
    v_tx.event_id,
    v_tx.vote_category_id,
    v_tx.contingent_id,
    v_tx.user_id,
    v_tx.id,
    'paid_qris',
    v_tx.vote_quantity
  )
  RETURNING id
  INTO v_vote_id;

  INSERT INTO public.contingent_vote_totals (
    contingent_id,
    vote_category_id,
    total_votes,
    updated_at
  )
  VALUES (
    v_tx.contingent_id,
    v_tx.vote_category_id,
    v_tx.vote_quantity,
    NOW()
  )
  ON CONFLICT (contingent_id, vote_category_id)
  DO UPDATE SET
    total_votes = public.contingent_vote_totals.total_votes + v_tx.vote_quantity,
    updated_at = NOW();

  INSERT INTO public.audit_logs (
    event_id,
    actor_type,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    v_tx.event_id,
    'webhook',
    v_tx.order_id,
    'CONFIRM_PAID_VOTE',
    'vote',
    v_vote_id::text,
    jsonb_build_object(
      'order_id', v_tx.order_id,
      'transaction_id', v_tx.id,
      'vote_category_id', v_tx.vote_category_id,
      'contingent_id', v_tx.contingent_id,
      'source', 'paid_qris',
      'vote_weight', v_tx.vote_quantity,
      'amount', v_tx.amount
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'PAID_VOTE_CONFIRMED',
    'idempotent', false,
    'status', 'PAID',
    'transaction_id', v_tx.id,
    'vote_id', v_vote_id
  );
END;
$$;

-- 3. All-or-nothing jury slot score saver with optimistic-lock conflict detection
CREATE OR REPLACE FUNCTION public.save_jury_slot_scores(
  p_event_id UUID,
  p_contingent_id UUID,
  p_jury_slot SMALLINT,
  p_scores_json JSONB,
  p_notes TEXT DEFAULT NULL,
  p_admin_id UUID DEFAULT NULL,
  p_expected_updated_at TIMESTAMPTZ DEFAULT NULL,
  p_force_overwrite BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_contingent public.contingents%ROWTYPE;
  v_cat RECORD;
  v_cat_count INTEGER := 0;
  v_unknown_key_count INTEGER := 0;
  v_raw_val JSONB;
  v_numeric_val NUMERIC;
  v_int_val INTEGER;
  v_current_updated_at TIMESTAMPTZ;
  v_current_slot_total INTEGER := 0;
  v_before_scores JSONB := '{}'::jsonb;
  v_new_slot_total INTEGER := 0;
  v_now TIMESTAMPTZ;
BEGIN
  IF p_admin_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.admin_users WHERE user_id = p_admin_id
  ) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'UNAUTHORIZED_ADMIN',
      'message', 'Admin user not found'
    );
  END IF;

  SELECT *
  INTO v_event
  FROM public.events
  WHERE id = p_event_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'EVENT_NOT_FOUND',
      'message', 'Event not found'
    );
  END IF;

  IF v_event.is_jury_locked THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'JURY_LOCKED',
      'message', 'Jury scores are locked for this event'
    );
  END IF;

  IF p_jury_slot IS NULL OR p_jury_slot < 1 OR p_jury_slot > v_event.jury_count THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_JURY_SLOT',
      'message', 'Jury slot is out of range for this event'
    );
  END IF;

  -- Lock contingent row to serialize concurrent writes on the same contingent/slot
  SELECT *
  INTO v_contingent
  FROM public.contingents
  WHERE id = p_contingent_id
    AND event_id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'CONTINGENT_NOT_FOUND',
      'message', 'Contingent not found for this event'
    );
  END IF;

  IF p_scores_json IS NULL OR jsonb_typeof(p_scores_json) <> 'object' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_SCORES_PAYLOAD',
      'message', 'Scores payload must be a JSON object mapping category IDs to integer scores'
    );
  END IF;

  SELECT COUNT(*)
  INTO v_unknown_key_count
  FROM jsonb_object_keys(p_scores_json) AS k
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.jury_categories jc
    WHERE jc.event_id = p_event_id
      AND jc.id::text = k
  );

  IF v_unknown_key_count > 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'UNKNOWN_JURY_CATEGORY',
      'message', 'Scores payload contains unknown jury category IDs'
    );
  END IF;

  FOR v_cat IN
    SELECT id, name, min_score, max_score
    FROM public.jury_categories
    WHERE event_id = p_event_id
    ORDER BY sort_order ASC
  LOOP
    v_cat_count := v_cat_count + 1;
    v_raw_val := p_scores_json -> (v_cat.id::text);

    IF v_raw_val IS NULL OR jsonb_typeof(v_raw_val) <> 'number' THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'INCOMPLETE_OR_INVALID_SCORES',
        'message', format('All jury categories are required (missing or invalid: %s)', v_cat.name)
      );
    END IF;

    v_numeric_val := (v_raw_val #>> '{}')::NUMERIC;
    IF v_numeric_val <> trunc(v_numeric_val) THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'INCOMPLETE_OR_INVALID_SCORES',
        'message', format('Score for %s must be an integer', v_cat.name)
      );
    END IF;

    IF v_numeric_val < v_cat.min_score OR v_numeric_val > v_cat.max_score THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'SCORE_OUT_OF_RANGE',
        'message', format('Score for %s must be between %s and %s', v_cat.name, v_cat.min_score, v_cat.max_score)
      );
    END IF;

    v_int_val := v_numeric_val::INTEGER;
  END LOOP;

  IF v_cat_count = 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'NO_JURY_CATEGORIES',
      'message', 'No jury categories configured for this event'
    );
  END IF;

  SELECT
    MAX(updated_at),
    COALESCE(SUM(score), 0),
    COALESCE(jsonb_object_agg(jury_category_id::text, score), '{}'::jsonb)
  INTO
    v_current_updated_at,
    v_current_slot_total,
    v_before_scores
  FROM public.jury_scores
  WHERE event_id = p_event_id
    AND contingent_id = p_contingent_id
    AND jury_slot = p_jury_slot;

  IF v_current_updated_at IS NOT NULL AND NOT COALESCE(p_force_overwrite, false) THEN
    IF p_expected_updated_at IS NULL OR v_current_updated_at <> p_expected_updated_at THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'SCORE_CONFLICT',
        'message', 'Slot has already been filled or modified by another device',
        'current_updated_at', v_current_updated_at,
        'current_total_score', v_current_slot_total
      );
    END IF;
  END IF;

  -- Truncate to millisecond precision so JS Date ISO timestamps round-trip identically
  v_now := date_trunc('milliseconds', clock_timestamp());

  FOR v_cat IN
    SELECT id
    FROM public.jury_categories
    WHERE event_id = p_event_id
  LOOP
    v_int_val := ((p_scores_json ->> (v_cat.id::text))::NUMERIC)::INTEGER;
    v_new_slot_total := v_new_slot_total + v_int_val;

    INSERT INTO public.jury_scores (
      event_id,
      contingent_id,
      jury_category_id,
      jury_slot,
      score,
      notes,
      updated_by,
      updated_at
    )
    VALUES (
      p_event_id,
      p_contingent_id,
      v_cat.id,
      p_jury_slot,
      v_int_val,
      p_notes,
      p_admin_id,
      v_now
    )
    ON CONFLICT (contingent_id, jury_category_id, jury_slot)
    DO UPDATE SET
      score = EXCLUDED.score,
      notes = EXCLUDED.notes,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at;
  END LOOP;

  INSERT INTO public.audit_logs (
    event_id,
    actor_type,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_event_id,
    'admin',
    p_admin_id::text,
    CASE WHEN v_current_updated_at IS NULL THEN 'CREATE_JURY_SLOT_SCORES' ELSE 'UPDATE_JURY_SLOT_SCORES' END,
    'jury_score_slot',
    p_contingent_id::text || ':' || p_jury_slot::text,
    jsonb_build_object(
      'contingent_id', p_contingent_id,
      'jury_slot', p_jury_slot,
      'before', v_before_scores,
      'after', p_scores_json,
      'notes', p_notes,
      'force_overwrite', COALESCE(p_force_overwrite, false)
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'SCORES_SAVED',
    'updated_at', v_now,
    'total_slot_score', v_new_slot_total
  );
END;
$$;

-- 4. Public leaderboard RPC (masks total_votes & neutralizes rank order during Freeze Mode)
CREATE OR REPLACE FUNCTION public.get_public_leaderboard(
  p_event_slug TEXT,
  p_division TEXT DEFAULT NULL,
  p_vote_category_id UUID DEFAULT NULL
)
RETURNS TABLE (
  event_id UUID,
  is_frozen BOOLEAN,
  vote_category_id UUID,
  vote_category_name TEXT,
  division TEXT,
  contingent_id UUID,
  display_number INTEGER,
  school_name TEXT,
  team_name TEXT,
  origin_city TEXT,
  photo_url TEXT,
  total_votes INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    e.id AS event_id,
    e.is_frozen,
    vc.id AS vote_category_id,
    vc.name AS vote_category_name,
    vc.division,
    c.id AS contingent_id,
    c.display_number,
    c.school_name,
    c.team_name,
    c.origin_city,
    c.photo_url,
    CASE
      WHEN e.is_frozen THEN NULL::INTEGER
      ELSE COALESCE(cvt.total_votes, 0)
    END AS total_votes
  FROM public.events e
  JOIN public.vote_categories vc
    ON vc.event_id = e.id
  JOIN public.contingents c
    ON c.event_id = e.id
   AND c.division = vc.division
  LEFT JOIN public.contingent_vote_totals cvt
    ON cvt.contingent_id = c.id
   AND cvt.vote_category_id = vc.id
  WHERE e.slug = p_event_slug
    AND e.is_active = true
    AND (p_division IS NULL OR vc.division = p_division)
    AND (p_vote_category_id IS NULL OR vc.id = p_vote_category_id)
  ORDER BY
    vc.division ASC,
    vc.sort_order ASC,
    CASE WHEN e.is_frozen THEN 0 ELSE COALESCE(cvt.total_votes, 0) END DESC,
    c.display_number ASC;
$$;

-- Privilege isolation: mutating SECURITY DEFINER RPCs are restricted to service_role only
REVOKE ALL ON FUNCTION public.cast_free_vote(UUID, UUID, UUID, UUID, INET, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cast_free_vote(UUID, UUID, UUID, UUID, INET, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.confirm_paid_vote(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_paid_vote(TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.save_jury_slot_scores(UUID, UUID, SMALLINT, JSONB, TEXT, UUID, TIMESTAMPTZ, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_jury_slot_scores(UUID, UUID, SMALLINT, JSONB, TEXT, UUID, TIMESTAMPTZ, BOOLEAN) TO service_role;

-- Public leaderboard RPC safely masks frozen events and may be called by anon/authenticated/service_role
REVOKE ALL ON FUNCTION public.get_public_leaderboard(TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_leaderboard(TEXT, TEXT, UUID) TO anon, authenticated, service_role;
