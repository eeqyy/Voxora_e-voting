export type Division = 'SMP' | 'SMA';

export type TransactionStatus =
  | 'PENDING'
  | 'PAID'
  | 'EXPIRED'
  | 'FAILED'
  | 'LATE_PAID';

export type VoteSource = 'free_google' | 'paid_qris';

export type AuditActorType = 'admin' | 'voter' | 'webhook';

export interface AdminUser {
  user_id: string;
  email: string;
  display_name: string;
  created_at: string;
}

export interface EventConfig {
  id: string;
  slug: string;
  name: string;
  is_active: boolean;
  voting_start_at: string;
  voting_end_at: string;
  is_frozen: boolean;
  vote_price: number;
  free_vote_enabled: boolean;
  paid_vote_enabled: boolean;
  jury_count: number;
  jury_slot_labels: string[];
  is_jury_locked: boolean;
  created_at: string;
}

export interface Contingent {
  id: string;
  event_id: string;
  division: Division;
  display_number: number;
  school_name: string;
  team_name: string | null;
  origin_city: string | null;
  photo_url: string | null;
}

export interface JuryCategory {
  id: string;
  event_id: string;
  name: string;
  min_score: number;
  max_score: number;
  sort_order: number;
}

export interface JuryScore {
  id: string;
  event_id: string;
  contingent_id: string;
  jury_category_id: string;
  jury_slot: number;
  score: number;
  notes: string | null;
  updated_by: string;
  updated_at: string;
}

export interface JuryScoreEntry {
  jury_category_id: string;
  score: number;
}

export interface JuryScoreInput {
  contingent_id: string;
  jury_slot: number;
  scores: JuryScoreEntry[];
  notes?: string | null;
  expected_updated_at?: string | null;
  force_overwrite?: boolean;
}

export interface ContingentPenalty {
  id: string;
  event_id: string;
  contingent_id: string;
  reason: string;
  points: number;
  created_by: string;
  created_at: string;
}

export interface VoteCategory {
  id: string;
  event_id: string;
  division: Division;
  name: string;
  sort_order: number;
}

export interface ContingentVoteTotal {
  contingent_id: string;
  vote_category_id: string;
  total_votes: number;
  updated_at: string;
}

export interface VoterUser {
  id: string;
  email: string;
  full_name: string;
  created_at: string;
}

export interface Transaction {
  id: string;
  order_id: string;
  event_id: string;
  vote_category_id: string;
  contingent_id: string;
  user_id: string | null;
  voter_name: string | null;
  support_message: string | null;
  vote_quantity: number;
  amount: number;
  status: TransactionStatus;
  qris_payload: string | null;
  qris_url: string | null;
  paid_at: string | null;
  expires_at: string;
  created_at: string;
}

export interface Vote {
  id: string;
  event_id: string;
  vote_category_id: string;
  contingent_id: string;
  user_id: string | null;
  transaction_id: string | null;
  source: VoteSource;
  vote_weight: number;
  ip_address: string | null;
  device_fingerprint: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  event_id: string;
  actor_type: AuditActorType;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}
