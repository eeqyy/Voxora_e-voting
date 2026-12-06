-- 0003_admin_event_sync_rpc.sql
-- Atomic PostgreSQL RPC for updating an event and syncing jury/vote categories in one transaction

CREATE OR REPLACE FUNCTION public.admin_update_event_and_categories(
  p_event_id UUID,
  p_event_patch JSONB DEFAULT '{}'::jsonb,
  p_jury_sync JSONB DEFAULT NULL,
  p_vote_sync JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_patch JSONB := COALESCE(p_event_patch, '{}'::jsonb);
  v_delete_ids UUID[];
  v_updated_count INTEGER;
  v_expected_updates INTEGER;
  v_jury_categories JSONB;
  v_vote_categories JSONB;
BEGIN
  IF p_event_id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_EVENT_ID',
      'message', 'Event ID is required'
    );
  END IF;

  SELECT *
  INTO v_event
  FROM public.events
  WHERE id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'EVENT_NOT_FOUND',
      'message', 'Event not found'
    );
  END IF;

  IF v_patch <> '{}'::jsonb THEN
    UPDATE public.events
    SET
      slug = CASE WHEN v_patch ? 'slug' THEN v_patch->>'slug' ELSE slug END,
      name = CASE WHEN v_patch ? 'name' THEN v_patch->>'name' ELSE name END,
      is_active = CASE WHEN v_patch ? 'is_active' THEN (v_patch->>'is_active')::boolean ELSE is_active END,
      voting_start_at = CASE WHEN v_patch ? 'voting_start_at' THEN (v_patch->>'voting_start_at')::timestamptz ELSE voting_start_at END,
      voting_end_at = CASE WHEN v_patch ? 'voting_end_at' THEN (v_patch->>'voting_end_at')::timestamptz ELSE voting_end_at END,
      is_frozen = CASE WHEN v_patch ? 'is_frozen' THEN (v_patch->>'is_frozen')::boolean ELSE is_frozen END,
      vote_price = CASE WHEN v_patch ? 'vote_price' THEN (v_patch->>'vote_price')::integer ELSE vote_price END,
      free_vote_enabled = CASE WHEN v_patch ? 'free_vote_enabled' THEN (v_patch->>'free_vote_enabled')::boolean ELSE free_vote_enabled END,
      paid_vote_enabled = CASE WHEN v_patch ? 'paid_vote_enabled' THEN (v_patch->>'paid_vote_enabled')::boolean ELSE paid_vote_enabled END,
      jury_count = CASE WHEN v_patch ? 'jury_count' THEN (v_patch->>'jury_count')::smallint ELSE jury_count END,
      jury_slot_labels = CASE WHEN v_patch ? 'jury_slot_labels' THEN v_patch->'jury_slot_labels' ELSE jury_slot_labels END,
      is_jury_locked = CASE WHEN v_patch ? 'is_jury_locked' THEN (v_patch->>'is_jury_locked')::boolean ELSE is_jury_locked END
    WHERE id = p_event_id
    RETURNING *
    INTO v_event;
  END IF;

  IF p_jury_sync IS NOT NULL THEN
    SELECT COALESCE(ARRAY(
      SELECT jsonb_array_elements_text(COALESCE(p_jury_sync->'delete_ids', '[]'::jsonb))::uuid
    ), ARRAY[]::uuid[])
    INTO v_delete_ids;

    IF array_length(v_delete_ids, 1) IS NOT NULL THEN
      DELETE FROM public.jury_categories
      WHERE event_id = p_event_id
        AND id = ANY(v_delete_ids);
    END IF;

    -- Park any retained row whose name is changing to avoid unique_violation during swaps/renames
    UPDATE public.jury_categories jc
    SET name = '__tmp_swap_' || jc.id::text || '_' || gen_random_uuid()::text
    FROM jsonb_to_recordset(COALESCE(p_jury_sync->'updates', '[]'::jsonb))
      AS u(id UUID, name TEXT, min_score INTEGER, max_score INTEGER, sort_order INTEGER)
    WHERE jc.id = u.id
      AND jc.event_id = p_event_id
      AND jc.name IS DISTINCT FROM u.name;

    SELECT jsonb_array_length(COALESCE(p_jury_sync->'updates', '[]'::jsonb))
    INTO v_expected_updates;

    IF v_expected_updates > 0 THEN
      UPDATE public.jury_categories jc
      SET
        name = u.name,
        min_score = u.min_score,
        max_score = u.max_score,
        sort_order = u.sort_order
      FROM jsonb_to_recordset(COALESCE(p_jury_sync->'updates', '[]'::jsonb))
        AS u(id UUID, name TEXT, min_score INTEGER, max_score INTEGER, sort_order INTEGER)
      WHERE jc.id = u.id
        AND jc.event_id = p_event_id;

      GET DIAGNOSTICS v_updated_count = ROW_COUNT;
      IF v_updated_count <> v_expected_updates THEN
        RAISE EXCEPTION 'One or more jury category IDs do not belong to event %', p_event_id
          USING ERRCODE = 'P0002';
      END IF;
    END IF;

    INSERT INTO public.jury_categories (event_id, name, min_score, max_score, sort_order)
    SELECT p_event_id, ins.name, ins.min_score, ins.max_score, ins.sort_order
    FROM jsonb_to_recordset(COALESCE(p_jury_sync->'inserts', '[]'::jsonb))
      AS ins(name TEXT, min_score INTEGER, max_score INTEGER, sort_order INTEGER);
  END IF;

  IF p_vote_sync IS NOT NULL THEN
    SELECT COALESCE(ARRAY(
      SELECT jsonb_array_elements_text(COALESCE(p_vote_sync->'delete_ids', '[]'::jsonb))::uuid
    ), ARRAY[]::uuid[])
    INTO v_delete_ids;

    IF array_length(v_delete_ids, 1) IS NOT NULL THEN
      DELETE FROM public.vote_categories
      WHERE event_id = p_event_id
        AND id = ANY(v_delete_ids);
    END IF;

    -- Park any retained row whose division or name is changing to avoid unique_violation during swaps/renames
    UPDATE public.vote_categories vc
    SET name = '__tmp_swap_' || vc.id::text || '_' || gen_random_uuid()::text
    FROM jsonb_to_recordset(COALESCE(p_vote_sync->'updates', '[]'::jsonb))
      AS u(id UUID, division TEXT, name TEXT, sort_order INTEGER)
    WHERE vc.id = u.id
      AND vc.event_id = p_event_id
      AND (vc.division IS DISTINCT FROM u.division OR vc.name IS DISTINCT FROM u.name);

    SELECT jsonb_array_length(COALESCE(p_vote_sync->'updates', '[]'::jsonb))
    INTO v_expected_updates;

    IF v_expected_updates > 0 THEN
      UPDATE public.vote_categories vc
      SET
        division = u.division,
        name = u.name,
        sort_order = u.sort_order
      FROM jsonb_to_recordset(COALESCE(p_vote_sync->'updates', '[]'::jsonb))
        AS u(id UUID, division TEXT, name TEXT, sort_order INTEGER)
      WHERE vc.id = u.id
        AND vc.event_id = p_event_id;

      GET DIAGNOSTICS v_updated_count = ROW_COUNT;
      IF v_updated_count <> v_expected_updates THEN
        RAISE EXCEPTION 'One or more vote category IDs do not belong to event %', p_event_id
          USING ERRCODE = 'P0002';
      END IF;
    END IF;

    INSERT INTO public.vote_categories (event_id, division, name, sort_order)
    SELECT p_event_id, ins.division, ins.name, ins.sort_order
    FROM jsonb_to_recordset(COALESCE(p_vote_sync->'inserts', '[]'::jsonb))
      AS ins(division TEXT, name TEXT, sort_order INTEGER);
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(jc) ORDER BY jc.sort_order ASC), '[]'::jsonb)
  INTO v_jury_categories
  FROM public.jury_categories jc
  WHERE jc.event_id = p_event_id;

  SELECT COALESCE(jsonb_agg(to_jsonb(vc) ORDER BY vc.sort_order ASC), '[]'::jsonb)
  INTO v_vote_categories
  FROM public.vote_categories vc
  WHERE vc.event_id = p_event_id;

  RETURN jsonb_build_object(
    'ok', true,
    'event', to_jsonb(v_event),
    'jury_categories', v_jury_categories,
    'vote_categories', v_vote_categories
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_event_and_categories(UUID, JSONB, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_event_and_categories(UUID, JSONB, JSONB, JSONB) TO service_role;
