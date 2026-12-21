-- LIKELEMBA+ — initial schema
-- Amounts are stored as BIGINT in the minimal monetary unit (FCFA has no decimals).
-- Financial rows are never deleted in cascade.

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  phone text NOT NULL UNIQUE,
  first_name text,
  last_name text,
  phone_verified_at timestamptz,
  avatar_url text,
  role text NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('MEMBER', 'ADMIN')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'DELETED')),
  country_code text NOT NULL DEFAULT 'CG',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS otp_codes (
  id uuid PRIMARY KEY,
  phone text NOT NULL,
  purpose text NOT NULL DEFAULT 'AUTH' CHECK (purpose IN ('AUTH', 'PHONE_CHANGE', 'PAYMENT_METHOD')),
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_otp_phone ON otp_codes (phone, created_at DESC);

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash text NOT NULL,
  device_info text,
  ip text,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  reminders boolean NOT NULL DEFAULT true,
  payments boolean NOT NULL DEFAULT true,
  payouts boolean NOT NULL DEFAULT true,
  invitations boolean NOT NULL DEFAULT true,
  announcements boolean NOT NULL DEFAULT true,
  security boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS payment_methods (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('MTN_MOMO', 'AIRTEL_MONEY')),
  phone text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider, phone)
);

CREATE TABLE IF NOT EXISTS groups (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  description text,
  image_url text,
  owner_id uuid NOT NULL REFERENCES users(id),
  status text NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'PENDING', 'READY', 'ACTIVE', 'SUSPENDED', 'COMPLETED', 'ARCHIVED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_groups_owner ON groups (owner_id);

CREATE TABLE IF NOT EXISTS group_members (
  id uuid PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  role text NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('OWNER', 'MEMBER')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'LEFT', 'REMOVED')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_group_single_owner
  ON group_members (group_id) WHERE role = 'OWNER' AND status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_group_members_user ON group_members (user_id, status);

CREATE TABLE IF NOT EXISTS invitations (
  id uuid PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  invited_by uuid NOT NULL REFERENCES users(id),
  phone text,
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED', 'EXPIRED')),
  max_uses integer NOT NULL DEFAULT 1 CHECK (max_uses >= 1),
  uses integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_invitations_group ON invitations (group_id);

CREATE TABLE IF NOT EXISTS cycles (
  id uuid PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  cycle_number integer NOT NULL,
  contribution_amount_per_head bigint NOT NULL CHECK (contribution_amount_per_head > 0),
  currency text NOT NULL DEFAULT 'XAF',
  frequency text NOT NULL CHECK (frequency IN ('DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY')),
  start_date date,
  end_date date,
  total_heads integer NOT NULL DEFAULT 0,
  late_rule text,
  status text NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'PENDING_VALIDATION', 'READY', 'ACTIVE', 'COMPLETED', 'CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, cycle_number)
);
-- One live (non-finished) cycle per group.
CREATE UNIQUE INDEX IF NOT EXISTS uq_cycle_live_per_group
  ON cycles (group_id) WHERE status IN ('DRAFT', 'PENDING_VALIDATION', 'READY', 'ACTIVE');

CREATE TABLE IF NOT EXISTS heads (
  id uuid PRIMARY KEY,
  cycle_id uuid NOT NULL REFERENCES cycles(id) ON DELETE CASCADE,
  group_member_id uuid NOT NULL REFERENCES group_members(id),
  head_number integer NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'LEFT', 'CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cycle_id, group_member_id, head_number)
);
CREATE INDEX IF NOT EXISTS idx_heads_cycle ON heads (cycle_id);

CREATE TABLE IF NOT EXISTS turns (
  id uuid PRIMARY KEY,
  cycle_id uuid NOT NULL REFERENCES cycles(id) ON DELETE CASCADE,
  head_id uuid NOT NULL REFERENCES heads(id),
  turn_number integer NOT NULL,
  beneficiary_user_id uuid NOT NULL REFERENCES users(id),
  scheduled_date date,
  status text NOT NULL DEFAULT 'UPCOMING'
    CHECK (status IN ('UPCOMING', 'IN_PROGRESS', 'CONTRIBUTIONS_COMPLETE', 'PAYOUT_PENDING', 'PAID', 'DISPUTED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cycle_id, turn_number),
  UNIQUE (cycle_id, head_id)
);

CREATE TABLE IF NOT EXISTS cycle_participants (
  id uuid PRIMARY KEY,
  cycle_id uuid NOT NULL REFERENCES cycles(id) ON DELETE CASCADE,
  group_member_id uuid NOT NULL REFERENCES group_members(id),
  user_id uuid NOT NULL REFERENCES users(id),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'CONFIRMED', 'DECLINED')),
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cycle_id, group_member_id)
);

CREATE TABLE IF NOT EXISTS contribution_periods (
  id uuid PRIMARY KEY,
  cycle_id uuid NOT NULL REFERENCES cycles(id) ON DELETE CASCADE,
  period_number integer NOT NULL,
  due_date date NOT NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cycle_id, period_number)
);

CREATE TABLE IF NOT EXISTS contributions (
  id uuid PRIMARY KEY,
  cycle_id uuid NOT NULL REFERENCES cycles(id),
  contribution_period_id uuid NOT NULL REFERENCES contribution_periods(id),
  head_id uuid NOT NULL REFERENCES heads(id),
  user_id uuid NOT NULL REFERENCES users(id),
  expected_amount bigint NOT NULL CHECK (expected_amount > 0),
  confirmed_amount bigint NOT NULL DEFAULT 0 CHECK (confirmed_amount >= 0),
  currency text NOT NULL DEFAULT 'XAF',
  status text NOT NULL DEFAULT 'TO_PAY'
    CHECK (status IN ('TO_PAY', 'PENDING', 'PARTIALLY_PAID', 'PAID', 'LATE', 'FAILED', 'CANCELLED')),
  due_date date NOT NULL,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contribution_period_id, head_id)
);
CREATE INDEX IF NOT EXISTS idx_contributions_user ON contributions (user_id, status);
CREATE INDEX IF NOT EXISTS idx_contributions_cycle ON contributions (cycle_id);
CREATE INDEX IF NOT EXISTS idx_contributions_period ON contributions (contribution_period_id);

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  group_id uuid NOT NULL REFERENCES groups(id),
  provider text NOT NULL,
  operator text NOT NULL CHECK (operator IN ('MTN_MOMO', 'AIRTEL_MONEY')),
  phone text NOT NULL,
  internal_reference text NOT NULL UNIQUE,
  provider_reference text,
  amount bigint NOT NULL CHECK (amount > 0),
  provider_fee bigint NOT NULL DEFAULT 0 CHECK (provider_fee >= 0),
  platform_fee bigint NOT NULL DEFAULT 0 CHECK (platform_fee >= 0),
  total_debited bigint NOT NULL CHECK (total_debited > 0),
  currency text NOT NULL DEFAULT 'XAF',
  status text NOT NULL DEFAULT 'CREATED'
    CHECK (status IN ('CREATED', 'INITIATED', 'PENDING', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'REVERSED', 'REFUND_PENDING', 'REFUNDED')),
  provider_status text,
  failure_reason text,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_provider_ref ON payments (provider_reference);

CREATE TABLE IF NOT EXISTS payment_items (
  id uuid PRIMARY KEY,
  payment_id uuid NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  contribution_id uuid NOT NULL REFERENCES contributions(id),
  amount bigint NOT NULL CHECK (amount > 0),
  UNIQUE (payment_id, contribution_id)
);
CREATE INDEX IF NOT EXISTS idx_payment_items_contribution ON payment_items (contribution_id);

CREATE TABLE IF NOT EXISTS payouts (
  id uuid PRIMARY KEY,
  turn_id uuid NOT NULL UNIQUE REFERENCES turns(id),
  cycle_id uuid NOT NULL REFERENCES cycles(id),
  group_id uuid NOT NULL REFERENCES groups(id),
  beneficiary_user_id uuid NOT NULL REFERENCES users(id),
  provider text NOT NULL,
  operator text CHECK (operator IN ('MTN_MOMO', 'AIRTEL_MONEY')),
  phone text,
  payment_method_id uuid REFERENCES payment_methods(id),
  internal_reference text NOT NULL UNIQUE,
  provider_reference text,
  amount bigint NOT NULL CHECK (amount >= 0),
  provider_fee bigint NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'XAF',
  status text NOT NULL DEFAULT 'CREATED'
    CHECK (status IN ('CREATED', 'INITIATED', 'PENDING', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'REVERSED', 'VERIFICATION_REQUIRED')),
  provider_status text,
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payouts_beneficiary ON payouts (beneficiary_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS payment_fees (
  id uuid PRIMARY KEY,
  payment_id uuid REFERENCES payments(id),
  payout_id uuid REFERENCES payouts(id),
  provider_fee bigint NOT NULL DEFAULT 0,
  platform_fee bigint NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'XAF',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (payment_id IS NOT NULL OR payout_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id uuid PRIMARY KEY,
  provider text NOT NULL,
  event_id text NOT NULL,
  event_type text,
  payload jsonb NOT NULL,
  processed_at timestamptz,
  processing_result text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, event_id)
);

CREATE TABLE IF NOT EXISTS announcements (
  id uuid PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users(id),
  title text NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_announcements_group ON announcements (group_id, created_at DESC);

CREATE TABLE IF NOT EXISTS group_events (
  id uuid PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  cycle_id uuid,
  actor_id uuid,
  type text NOT NULL,
  message text NOT NULL,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_group_events_group ON group_events (group_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  data jsonb,
  dedupe_key text UNIQUE,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS push_devices (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expo_token text NOT NULL UNIQUE,
  platform text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS complaints (
  id uuid PRIMARY KEY,
  reference text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id),
  group_id uuid REFERENCES groups(id),
  payment_id uuid REFERENCES payments(id),
  payout_id uuid REFERENCES payouts(id),
  category text NOT NULL CHECK (category IN (
    'PAYMENT_NOT_RECOGNIZED', 'DOUBLE_CHARGE', 'PAYOUT_NOT_RECEIVED', 'WRONG_AMOUNT',
    'WRONG_HEAD', 'WRONG_TURN_ORDER', 'GROUP_ACCESS', 'OTHER'
  )),
  description text NOT NULL,
  status text NOT NULL DEFAULT 'NEW'
    CHECK (status IN ('NEW', 'IN_PROGRESS', 'WAITING_INFO', 'RESOLVED', 'REJECTED')),
  resolution text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_complaints_user ON complaints (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS complaint_events (
  id uuid PRIMARY KEY,
  complaint_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users(id),
  status text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY,
  actor_id uuid,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  old_value jsonb,
  new_value jsonb,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs (entity_type, entity_id, created_at DESC);
