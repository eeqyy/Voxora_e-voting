-- 0001_initial_schema.sql
-- Initial PostgreSQL/Supabase schema and Row Level Security (RLS) policies
-- for E-Voting & Penilaian Juri Lomba Paskibra (LKBB) v2.0

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Admin & Pendamping users (linked to Supabase auth.users)
CREATE TABLE public.admin_users (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Events configuration
CREATE TABLE public.events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  voting_start_at TIMESTAMPTZ NOT NULL,
  voting_end_at TIMESTAMPTZ NOT NULL,
  is_frozen BOOLEAN NOT NULL DEFAULT false,
  vote_price INTEGER NOT NULL DEFAULT 2000 CHECK (vote_price > 0),
  free_vote_enabled BOOLEAN NOT NULL DEFAULT true,
  paid_vote_enabled BOOLEAN NOT NULL DEFAULT true,
  jury_count SMALLINT NOT NULL DEFAULT 4 CHECK (jury_count BETWEEN 1 AND 10),
  jury_slot_labels JSONB NOT NULL DEFAULT '["Juri 1", "Juri 2", "Juri 3", "Juri 4"]'::jsonb,
  is_jury_locked BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_events_voting_window CHECK (voting_end_at > voting_start_at)
);

-- 3. Contingents (separated strictly by division: SMP / SMA)
CREATE TABLE public.contingents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  division TEXT NOT NULL CHECK (division IN ('SMP', 'SMA')),
  display_number INTEGER NOT NULL CHECK (display_number > 0),
  school_name TEXT NOT NULL,
  team_name TEXT,
  origin_city TEXT,
  photo_url TEXT,
  UNIQUE (event_id, division, display_number)
);

-- 4. Jury evaluation categories per event
CREATE TABLE public.jury_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  min_score INTEGER NOT NULL DEFAULT 0 CHECK (min_score >= 0),
  max_score INTEGER NOT NULL DEFAULT 100 CHECK (max_score >= min_score),
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (event_id, name)
);

-- 5. Jury scores (internal only, never publicly exposed)
CREATE TABLE public.jury_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  contingent_id UUID NOT NULL REFERENCES public.contingents(id) ON DELETE CASCADE,
  jury_category_id UUID NOT NULL REFERENCES public.jury_categories(id) ON DELETE CASCADE,
  jury_slot SMALLINT NOT NULL CHECK (jury_slot BETWEEN 1 AND 10),
  score INTEGER NOT NULL CHECK (score >= 0),
  notes TEXT,
  updated_by UUID NOT NULL REFERENCES public.admin_users(user_id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (contingent_id, jury_category_id, jury_slot)
);

-- 6. Contingent penalties (internal only, never publicly exposed)
CREATE TABLE public.contingent_penalties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  contingent_id UUID NOT NULL REFERENCES public.contingents(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  points INTEGER NOT NULL CHECK (points > 0),
  created_by UUID NOT NULL REFERENCES public.admin_users(user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Public vote categories (strictly bound to SMP or SMA division)
CREATE TABLE public.vote_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  division TEXT NOT NULL CHECK (division IN ('SMP', 'SMA')),
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (event_id, division, name)
);

-- 8. Aggregated vote totals per contingent & vote category
CREATE TABLE public.contingent_vote_totals (
  contingent_id UUID NOT NULL REFERENCES public.contingents(id) ON DELETE CASCADE,
  vote_category_id UUID NOT NULL REFERENCES public.vote_categories(id) ON DELETE CASCADE,
  total_votes INTEGER NOT NULL DEFAULT 0 CHECK (total_votes >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (contingent_id, vote_category_id)
);

-- 9. Public voter profiles (linked to Supabase auth.users via Google OAuth)
CREATE TABLE public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. QRIS payment transactions
CREATE TABLE public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL UNIQUE,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  vote_category_id UUID NOT NULL REFERENCES public.vote_categories(id) ON DELETE CASCADE,
  contingent_id UUID NOT NULL REFERENCES public.contingents(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  voter_name TEXT,
  support_message TEXT,
  vote_quantity INTEGER NOT NULL CHECK (vote_quantity > 0),
  amount INTEGER NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'EXPIRED', 'FAILED', 'LATE_PAID')),
  qris_payload TEXT,
  qris_url TEXT,
  paid_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Recorded votes (free_google and paid_qris)
CREATE TABLE public.votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  vote_category_id UUID NOT NULL REFERENCES public.vote_categories(id) ON DELETE CASCADE,
  contingent_id UUID NOT NULL REFERENCES public.contingents(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  transaction_id UUID UNIQUE REFERENCES public.transactions(id) ON DELETE SET NULL,
  source TEXT NOT NULL CHECK (source IN ('free_google', 'paid_qris')),
  vote_weight INTEGER NOT NULL DEFAULT 1 CHECK (vote_weight > 0),
  ip_address INET,
  device_fingerprint TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_free_vote_requires_user CHECK (source <> 'free_google' OR (user_id IS NOT NULL AND vote_weight = 1)),
  CONSTRAINT chk_paid_vote_requires_tx CHECK (source <> 'paid_qris' OR transaction_id IS NOT NULL)
);

-- Enforce max 1 free Google vote per user per vote_category
CREATE UNIQUE INDEX uniq_free_vote_per_user_category
  ON public.votes (user_id, vote_category_id)
  WHERE source = 'free_google';

-- 12. Immutable audit logs
CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('admin', 'voter', 'webhook')),
  actor_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address INET,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Performance indexes
CREATE INDEX idx_contingents_event_division_num
  ON public.contingents (event_id, division, display_number);

CREATE INDEX idx_jury_categories_event_sort
  ON public.jury_categories (event_id, sort_order);

CREATE INDEX idx_jury_scores_event_contingent_slot
  ON public.jury_scores (event_id, contingent_id, jury_slot);

CREATE INDEX idx_contingent_penalties_event_contingent
  ON public.contingent_penalties (event_id, contingent_id);

CREATE INDEX idx_vote_categories_event_division_sort
  ON public.vote_categories (event_id, division, sort_order);

CREATE INDEX idx_contingent_vote_totals_cat_votes
  ON public.contingent_vote_totals (vote_category_id, total_votes DESC);

CREATE INDEX idx_transactions_event_status_created
  ON public.transactions (event_id, status, created_at DESC);

CREATE INDEX idx_transactions_user_created
  ON public.transactions (user_id, created_at DESC);

CREATE INDEX idx_votes_event_cat_created
  ON public.votes (event_id, vote_category_id, created_at DESC);

CREATE INDEX idx_votes_user_created
  ON public.votes (user_id, created_at DESC);

CREATE INDEX idx_audit_logs_event_created
  ON public.audit_logs (event_id, created_at DESC);

-- Enable Row Level Security (RLS) on ALL 12 tables
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contingents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jury_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jury_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contingent_penalties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vote_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contingent_vote_totals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Public read policies (only non-sensitive public tables)
CREATE POLICY events_public_select
  ON public.events
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY contingents_public_select
  ON public.contingents
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY vote_categories_public_select
  ON public.vote_categories
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Block direct public/realtime reads of vote counts while Freeze Mode is active
CREATE POLICY contingent_vote_totals_public_select
  ON public.contingent_vote_totals
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.vote_categories vc
      JOIN public.events e ON e.id = vc.event_id
      WHERE vc.id = contingent_vote_totals.vote_category_id
        AND e.is_frozen = false
    )
  );

-- Authenticated voters can read/maintain only their own profile, votes, and transactions
CREATE POLICY users_select_own
  ON public.users
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

CREATE POLICY users_insert_own
  ON public.users
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

CREATE POLICY users_update_own
  ON public.users
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY votes_select_own
  ON public.votes
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY transactions_select_own
  ON public.transactions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Note: admin_users, jury_categories, jury_scores, contingent_penalties, and audit_logs
-- intentionally have ZERO public/anon/authenticated policies. They are accessed only
-- via server-side service_role routes and SECURITY DEFINER RPCs.

-- Register public leaderboard tables with Supabase Realtime when available
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.contingent_vote_totals;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.events;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;
