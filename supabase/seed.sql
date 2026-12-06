-- seed.sql
-- Sample LKBB event seed data for local development & QA:
-- - 1 event (lkbb-garuda-2026)
-- - 4 jury_categories (PBB, Variasi & Formasi, Danton, Kostum & Make-up)
-- - 4 vote_categories (2 SMP, 2 SMA)
-- - 6 contingents (3 SMP, 3 SMA)

INSERT INTO public.events (
  id,
  slug,
  name,
  is_active,
  voting_start_at,
  voting_end_at,
  is_frozen,
  vote_price,
  free_vote_enabled,
  paid_vote_enabled,
  jury_count,
  jury_slot_labels,
  is_jury_locked
)
VALUES (
  '10000000-0000-4000-8000-000000000001',
  'lkbb-garuda-2026',
  'LKBB Garuda Nusantara 2026',
  true,
  NOW() - INTERVAL '1 hour',
  NOW() + INTERVAL '12 hours',
  false,
  2000,
  true,
  true,
  4,
  '["Juri 1", "Juri 2", "Juri 3", "Juri 4"]'::jsonb,
  false
)
ON CONFLICT (slug) DO NOTHING;

-- 4 Jury Categories
INSERT INTO public.jury_categories (id, event_id, name, min_score, max_score, sort_order)
VALUES
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'PBB', 0, 100, 1),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Variasi & Formasi', 0, 100, 2),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'Danton', 0, 100, 3),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'Kostum & Make-up', 0, 100, 4)
ON CONFLICT (event_id, name) DO NOTHING;

-- 4 Public Vote Categories (2 SMP, 2 SMA)
INSERT INTO public.vote_categories (id, event_id, division, name, sort_order)
VALUES
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'SMP', 'Pasukan Terfavorit SMP', 1),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'SMP', 'Danton Terfavorit SMP', 2),
  ('30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'SMA', 'Pasukan Terfavorit SMA', 1),
  ('30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'SMA', 'Danton Terfavorit SMA', 2)
ON CONFLICT (event_id, division, name) DO NOTHING;

-- 6 Contingents (3 SMP, 3 SMA)
INSERT INTO public.contingents (id, event_id, division, display_number, school_name, team_name, origin_city, photo_url)
VALUES
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'SMP', 1, 'SMPN 1 Bandung', 'Pasbara Muda A', 'Kota Bandung', NULL),
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'SMP', 2, 'SMPN 5 Cimahi', 'Cakra Paksi', 'Kota Cimahi', NULL),
  ('40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'SMP', 3, 'SMP Al-Azhar 12', 'Satria Muda', 'Kab. Bekasi', NULL),
  ('40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'SMA', 1, 'SMAN 3 Bandung', 'Bramasta Garuda', 'Kota Bandung', NULL),
  ('40000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', 'SMA', 2, 'SMAN 1 Bogor', 'Paskibra Padjajaran', 'Kota Bogor', NULL),
  ('40000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', 'SMA', 3, 'SMKN 2 Depok', 'Wiratama Sakti', 'Kota Depok', NULL)
ON CONFLICT (event_id, division, display_number) DO NOTHING;

-- Initialize zeroed vote totals for each contingent within its matching division categories
INSERT INTO public.contingent_vote_totals (contingent_id, vote_category_id, total_votes)
SELECT c.id, vc.id, 0
FROM public.contingents c
JOIN public.vote_categories vc
  ON vc.event_id = c.event_id
 AND vc.division = c.division
WHERE c.event_id = '10000000-0000-4000-8000-000000000001'
ON CONFLICT (contingent_id, vote_category_id) DO NOTHING;
