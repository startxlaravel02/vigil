-- Vigil initial schema. Timestamps are timestamptz (UTC). Ids are BIGINT identity; tables exposed in URLs also carry public_id.

CREATE TABLE plans (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  price_month_cents INT NOT NULL DEFAULT 0,
  max_monitors INT NOT NULL,
  min_interval_sec INT NOT NULL,
  max_locations INT NOT NULL,
  max_members INT NOT NULL,
  max_mailboxes INT NOT NULL,
  max_status_pages INT NOT NULL,
  retention_days INT NOT NULL,
  channel_types TEXT[] NOT NULL,
  max_sends_per_day INT NOT NULL DEFAULT 200,
  max_mail_storage_mb INT NOT NULL DEFAULT 1024,
  sort_order INT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE organizations (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  plan_id BIGINT NOT NULL REFERENCES plans(id),
  billing_status TEXT NOT NULL DEFAULT 'active',
  grace_until TIMESTAMPTZ,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  enforce_2fa BOOLEAN NOT NULL DEFAULT false,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  settings JSONB NOT NULL DEFAULT '{}',
  is_system BOOLEAN NOT NULL DEFAULT false,
  deleted_at TIMESTAMPTZ,
  deletion_scheduled_at TIMESTAMPTZ
);
CREATE INDEX organizations_plan_idx ON organizations (plan_id);
CREATE INDEX organizations_deletion_idx ON organizations (deletion_scheduled_at) WHERE deletion_scheduled_at IS NOT NULL;

CREATE TABLE users (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email TEXT NOT NULL,
  password_hash TEXT,
  name TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  locale TEXT NOT NULL DEFAULT 'en',
  theme TEXT NOT NULL DEFAULT 'system',
  totp_secret_enc TEXT,
  totp_enabled BOOLEAN NOT NULL DEFAULT false,
  recovery_codes JSONB NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active',
  email_verified_at TIMESTAMPTZ,
  is_staff BOOLEAN NOT NULL DEFAULT false,
  google_id TEXT,
  last_login_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX users_email_unique ON users (lower(email));
CREATE UNIQUE INDEX users_google_unique ON users (google_id) WHERE google_id IS NOT NULL;

CREATE TABLE memberships (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  project_scope JSONB,
  weekly_summary BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (org_id, user_id)
);
CREATE INDEX memberships_user_idx ON memberships (user_id);

CREATE TABLE invitations (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  invited_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ
);
CREATE INDEX invitations_org_email_idx ON invitations (org_id, email);

CREATE TABLE api_keys (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scopes TEXT[] NOT NULL,
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);
CREATE INDEX api_keys_org_idx ON api_keys (org_id);

CREATE TABLE sessions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_hash TEXT NOT NULL UNIQUE,
  prev_refresh_hash TEXT,
  ip TEXT,
  user_agent TEXT,
  device_fp TEXT,
  impersonator_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  impersonated_org_id BIGINT REFERENCES organizations(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ
);
CREATE INDEX sessions_user_idx ON sessions (user_id, expires_at);
CREATE INDEX sessions_prev_idx ON sessions (prev_refresh_hash) WHERE prev_refresh_hash IS NOT NULL;

CREATE TABLE auth_tokens (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ
);
CREATE INDEX auth_tokens_user_idx ON auth_tokens (user_id, type);

CREATE TABLE subscriptions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  plan_id BIGINT NOT NULL REFERENCES plans(id),
  provider TEXT NOT NULL,
  status TEXT NOT NULL,
  external_id TEXT,
  current_period_end TIMESTAMPTZ
);
CREATE INDEX subscriptions_org_idx ON subscriptions (org_id);
CREATE INDEX subscriptions_plan_idx ON subscriptions (plan_id);

CREATE TABLE usage_counters (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  period DATE NOT NULL,
  check_runs BIGINT NOT NULL DEFAULT 0,
  mail_sent INT NOT NULL DEFAULT 0,
  mail_sent_day DATE,
  mail_sent_today INT NOT NULL DEFAULT 0,
  UNIQUE (org_id, period)
);

CREATE TABLE alert_channels (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  config_enc TEXT NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT false,
  last_test_at TIMESTAMPTZ,
  last_error TEXT
);
CREATE INDEX alert_channels_org_type_idx ON alert_channels (org_id, type);

CREATE TABLE alert_policies (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  steps JSONB NOT NULL DEFAULT '[]',
  quiet_hours JSONB,
  repeat_minutes INT,
  repeat_max INT NOT NULL DEFAULT 0
);
CREATE INDEX alert_policies_org_idx ON alert_policies (org_id);

CREATE TABLE projects (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  default_policy_id BIGINT REFERENCES alert_policies(id) ON DELETE SET NULL,
  UNIQUE (org_id, slug)
);
CREATE INDEX projects_policy_idx ON projects (default_policy_id);

CREATE TABLE locations (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT REFERENCES organizations(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  region TEXT,
  kind TEXT NOT NULL,
  token_hash TEXT,
  allow_private BOOLEAN NOT NULL DEFAULT false,
  version TEXT,
  last_seen_at TIMESTAMPTZ
);
CREATE INDEX locations_org_idx ON locations (org_id);

CREATE TABLE monitor_groups (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  badge_public BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX monitor_groups_org_idx ON monitor_groups (org_id, project_id);
CREATE INDEX monitor_groups_project_idx ON monitor_groups (project_id);

CREATE TABLE monitors (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  group_id BIGINT REFERENCES monitor_groups(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  tags TEXT[] NOT NULL DEFAULT '{}',
  config JSONB NOT NULL DEFAULT '{}',
  secrets_enc TEXT,
  thresholds JSONB NOT NULL DEFAULT '[]',
  interval_sec INT NOT NULL DEFAULT 60,
  timeout_ms INT NOT NULL DEFAULT 10000,
  failure_threshold INT NOT NULL DEFAULT 2,
  recovery_threshold INT NOT NULL DEFAULT 1,
  confirm BOOLEAN NOT NULL DEFAULT true,
  policy_id BIGINT REFERENCES alert_policies(id) ON DELETE SET NULL,
  parent_id BIGINT REFERENCES monitors(id) ON DELETE SET NULL,
  paused BOOLEAN NOT NULL DEFAULT false,
  next_run_at TIMESTAMPTZ,
  secret_token TEXT NOT NULL UNIQUE,
  badge_public BOOLEAN NOT NULL DEFAULT false,
  is_system BOOLEAN NOT NULL DEFAULT false,
  created_by BIGINT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX monitors_due_idx ON monitors (next_run_at) WHERE paused IS FALSE AND next_run_at IS NOT NULL;
CREATE INDEX monitors_org_project_name_idx ON monitors (org_id, project_id, name);
CREATE INDEX monitors_org_type_idx ON monitors (org_id, type);
CREATE INDEX monitors_tags_idx ON monitors USING GIN (tags);
CREATE INDEX monitors_project_idx ON monitors (project_id);
CREATE INDEX monitors_group_idx ON monitors (group_id);
CREATE INDEX monitors_policy_idx ON monitors (policy_id);
CREATE INDEX monitors_parent_idx ON monitors (parent_id);
CREATE INDEX monitors_push_idx ON monitors (type) WHERE paused IS FALSE AND type IN ('heartbeat','node_metrics','server_metrics','mailbox_sync');

CREATE TABLE monitor_locations (
  monitor_id BIGINT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  location_id BIGINT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (monitor_id, location_id)
);
CREATE INDEX monitor_locations_location_idx ON monitor_locations (location_id);

CREATE TABLE monitor_state (
  monitor_id BIGINT PRIMARY KEY REFERENCES monitors(id) ON DELETE CASCADE,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  state TEXT NOT NULL DEFAULT 'pending',
  since TIMESTAMPTZ NOT NULL DEFAULT now(),
  consecutive_failures INT NOT NULL DEFAULT 0,
  consecutive_successes INT NOT NULL DEFAULT 0,
  last_result_id BIGINT,
  last_checked_at TIMESTAMPTZ,
  last_response_ms DOUBLE PRECISION,
  last_message TEXT,
  flapping BOOLEAN NOT NULL DEFAULT false,
  recent_changes JSONB NOT NULL DEFAULT '[]',
  anomaly_streak INT NOT NULL DEFAULT 0,
  expiry_mark INT,
  in_maintenance BOOLEAN NOT NULL DEFAULT false,
  enrichment JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX monitor_state_state_idx ON monitor_state (state, since);
CREATE INDEX monitor_state_org_idx ON monitor_state (org_id, state);

CREATE SEQUENCE check_results_id_seq;
CREATE TABLE check_results (
  id BIGINT NOT NULL DEFAULT nextval('check_results_id_seq'),
  monitor_id BIGINT NOT NULL,
  location_id BIGINT NOT NULL,
  checked_at TIMESTAMPTZ NOT NULL,
  ok BOOLEAN NOT NULL,
  status_code INT,
  response_ms DOUBLE PRECISION,
  dns_ms DOUBLE PRECISION,
  connect_ms DOUBLE PRECISION,
  tls_ms DOUBLE PRECISION,
  ttfb_ms DOUBLE PRECISION,
  message TEXT,
  fail_reason TEXT,
  in_maintenance BOOLEAN NOT NULL DEFAULT false,
  is_confirmation BOOLEAN NOT NULL DEFAULT false,
  details JSONB,
  PRIMARY KEY (id, checked_at)
) PARTITION BY RANGE (checked_at);
CREATE INDEX check_results_monitor_idx ON check_results (monitor_id, checked_at DESC, id DESC);
CREATE INDEX check_results_monitor_loc_idx ON check_results (monitor_id, location_id, checked_at DESC);
CREATE TABLE check_results_default PARTITION OF check_results DEFAULT;

CREATE SEQUENCE metric_samples_id_seq;
CREATE TABLE metric_samples (
  id BIGINT NOT NULL DEFAULT nextval('metric_samples_id_seq'),
  monitor_id BIGINT NOT NULL,
  name TEXT NOT NULL,
  ts TIMESTAMPTZ NOT NULL,
  value DOUBLE PRECISION NOT NULL,
  PRIMARY KEY (id, ts)
) PARTITION BY RANGE (ts);
CREATE INDEX metric_samples_monitor_idx ON metric_samples (monitor_id, name, ts);
CREATE TABLE metric_samples_default PARTITION OF metric_samples DEFAULT;

CREATE TABLE rollups_hourly (
  monitor_id BIGINT NOT NULL,
  location_id BIGINT NOT NULL,
  bucket TIMESTAMPTZ NOT NULL,
  checks INT NOT NULL,
  failures INT NOT NULL,
  avg_ms DOUBLE PRECISION,
  min_ms DOUBLE PRECISION,
  max_ms DOUBLE PRECISION,
  p95_ms DOUBLE PRECISION,
  stddev_ms DOUBLE PRECISION,
  reasons JSONB NOT NULL DEFAULT '{}',
  PRIMARY KEY (monitor_id, location_id, bucket)
);
CREATE INDEX rollups_hourly_bucket_idx ON rollups_hourly (bucket);

CREATE TABLE rollups_daily (LIKE rollups_hourly INCLUDING ALL);

CREATE TABLE rum_minutes (
  monitor_id BIGINT NOT NULL,
  minute TIMESTAMPTZ NOT NULL,
  page TEXT NOT NULL,
  views INT NOT NULL,
  lcp_p75 DOUBLE PRECISION,
  cls_p75 DOUBLE PRECISION,
  inp_p75 DOUBLE PRECISION,
  errors INT NOT NULL DEFAULT 0,
  PRIMARY KEY (monitor_id, minute, page)
);
CREATE INDEX rum_minutes_minute_idx ON rum_minutes (monitor_id, minute);

CREATE TABLE heartbeats (
  monitor_id BIGINT PRIMARY KEY REFERENCES monitors(id) ON DELETE CASCADE,
  last_ping_at TIMESTAMPTZ,
  last_status TEXT,
  ping_count BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE baselines (
  monitor_id BIGINT PRIMARY KEY REFERENCES monitors(id) ON DELETE CASCADE,
  hash TEXT NOT NULL,
  text_snapshot TEXT,
  structure JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE incidents (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  monitor_id BIGINT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  state TEXT NOT NULL DEFAULT 'open',
  severity TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  acknowledged_at TIMESTAMPTZ,
  acknowledged_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  assigned_to BIGINT REFERENCES users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  duration_sec INT,
  cause TEXT,
  trigger_result JSONB,
  parent_incident_id BIGINT REFERENCES incidents(id) ON DELETE SET NULL,
  suppressed BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX incidents_org_started_idx ON incidents (org_id, started_at DESC, id DESC);
CREATE INDEX incidents_org_state_idx ON incidents (org_id, state, started_at DESC);
CREATE INDEX incidents_monitor_idx ON incidents (monitor_id, resolved_at);
CREATE INDEX incidents_ack_by_idx ON incidents (acknowledged_by);
CREATE INDEX incidents_assigned_idx ON incidents (assigned_to);
CREATE INDEX incidents_parent_idx ON incidents (parent_incident_id);

CREATE TABLE incident_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  incident_id BIGINT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  actor_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  body TEXT,
  meta JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX incident_events_idx ON incident_events (incident_id, created_at);
CREATE INDEX incident_events_actor_idx ON incident_events (actor_id);

CREATE TABLE notifications (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  incident_id BIGINT REFERENCES incidents(id) ON DELETE CASCADE,
  monitor_id BIGINT REFERENCES monitors(id) ON DELETE CASCADE,
  channel_id BIGINT REFERENCES alert_channels(id) ON DELETE CASCADE,
  user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  step INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INT NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ,
  error TEXT,
  payload JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notifications_due_idx ON notifications (status, next_attempt_at) WHERE status IN ('pending','retry');
CREATE INDEX notifications_incident_idx ON notifications (incident_id);
CREATE INDEX notifications_org_created_idx ON notifications (org_id, created_at DESC, id DESC);
CREATE INDEX notifications_channel_idx ON notifications (channel_id);
CREATE INDEX notifications_monitor_idx ON notifications (monitor_id, created_at DESC);

CREATE TABLE maintenance_windows (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  scope_type TEXT NOT NULL,
  scope_id BIGINT NOT NULL,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  cron TEXT,
  duration_min INT,
  timezone TEXT NOT NULL DEFAULT 'UTC'
);
CREATE INDEX maintenance_org_idx ON maintenance_windows (org_id, starts_at, ends_at);
CREATE INDEX maintenance_scope_idx ON maintenance_windows (scope_type, scope_id);

CREATE TABLE status_pages (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  custom_domain TEXT UNIQUE,
  theme JSONB NOT NULL DEFAULT '{}',
  published BOOLEAN NOT NULL DEFAULT true
);
CREATE INDEX status_pages_project_idx ON status_pages (project_id);

CREATE TABLE status_components (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  page_id BIGINT NOT NULL REFERENCES status_pages(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  monitor_id BIGINT REFERENCES monitors(id) ON DELETE CASCADE,
  group_id BIGINT REFERENCES monitor_groups(id) ON DELETE CASCADE,
  position INT NOT NULL DEFAULT 0
);
CREATE INDEX status_components_page_idx ON status_components (page_id, position);
CREATE INDEX status_components_monitor_idx ON status_components (monitor_id);
CREATE INDEX status_components_group_idx ON status_components (group_id);

CREATE TABLE status_incidents (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  page_id BIGINT NOT NULL REFERENCES status_pages(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'incident',
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'investigating',
  impact TEXT NOT NULL DEFAULT 'minor',
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ
);
CREATE INDEX status_incidents_page_idx ON status_incidents (page_id, starts_at DESC);

CREATE TABLE status_updates (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  incident_id BIGINT NOT NULL REFERENCES status_incidents(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  body TEXT NOT NULL
);

CREATE TABLE status_subscribers (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  page_id BIGINT NOT NULL REFERENCES status_pages(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  verified BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (page_id, email)
);

CREATE TABLE saved_views (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL,
  name TEXT NOT NULL,
  filters JSONB NOT NULL DEFAULT '{}'
);
CREATE INDEX saved_views_org_user_idx ON saved_views (org_id, user_id, scope);
CREATE INDEX saved_views_user_idx ON saved_views (user_id);

CREATE TABLE monitor_templates (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  settings JSONB NOT NULL
);
CREATE INDEX monitor_templates_org_idx ON monitor_templates (org_id, name);

CREATE TABLE mail_accounts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  email TEXT NOT NULL,
  display_name TEXT,
  color TEXT NOT NULL DEFAULT '#3b5bdb',
  signature TEXT,
  aliases JSONB NOT NULL DEFAULT '[]',
  auth_type TEXT NOT NULL,
  settings JSONB NOT NULL,
  credentials_enc TEXT NOT NULL,
  restricted BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'connecting',
  sync_error TEXT,
  last_sync_at TIMESTAMPTZ,
  sync_lag_ms INT,
  monitor_id BIGINT REFERENCES monitors(id) ON DELETE SET NULL,
  UNIQUE (org_id, email)
);
CREATE INDEX mail_accounts_status_idx ON mail_accounts (status);
CREATE INDEX mail_accounts_monitor_idx ON mail_accounts (monitor_id);

CREATE TABLE mail_account_members (
  account_id BIGINT NOT NULL REFERENCES mail_accounts(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (account_id, user_id)
);
CREATE INDEX mail_account_members_user_idx ON mail_account_members (user_id);

CREATE TABLE mail_folders (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id BIGINT NOT NULL REFERENCES mail_accounts(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  role TEXT,
  uidvalidity BIGINT,
  last_uid BIGINT NOT NULL DEFAULT 0,
  oldest_uid BIGINT,
  initial_done BOOLEAN NOT NULL DEFAULT false,
  unread_count INT NOT NULL DEFAULT 0,
  UNIQUE (account_id, path)
);

CREATE TABLE mail_threads (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  subject_norm TEXT NOT NULL,
  last_message_at TIMESTAMPTZ NOT NULL,
  message_count INT NOT NULL DEFAULT 1,
  assigned_to BIGINT REFERENCES users(id) ON DELETE SET NULL,
  snoozed_until TIMESTAMPTZ
);
CREATE INDEX mail_threads_org_last_idx ON mail_threads (org_id, last_message_at DESC);
CREATE INDEX mail_threads_assignee_idx ON mail_threads (org_id, assigned_to, last_message_at DESC);
CREATE INDEX mail_threads_snooze_idx ON mail_threads (snoozed_until) WHERE snoozed_until IS NOT NULL;
CREATE INDEX mail_threads_assigned_user_idx ON mail_threads (assigned_to);

CREATE TABLE mail_messages (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  account_id BIGINT NOT NULL REFERENCES mail_accounts(id) ON DELETE CASCADE,
  folder_id BIGINT NOT NULL REFERENCES mail_folders(id) ON DELETE CASCADE,
  thread_id BIGINT REFERENCES mail_threads(id) ON DELETE SET NULL,
  uid BIGINT NOT NULL,
  message_id TEXT,
  in_reply_to TEXT,
  from_email TEXT,
  from_name TEXT,
  to_json JSONB NOT NULL DEFAULT '[]',
  cc_json JSONB NOT NULL DEFAULT '[]',
  subject TEXT NOT NULL DEFAULT '',
  snippet TEXT NOT NULL DEFAULT '',
  body_text TEXT NOT NULL DEFAULT '',
  body_path TEXT,
  received_at TIMESTAMPTZ NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT false,
  is_starred BOOLEAN NOT NULL DEFAULT false,
  has_attachments BOOLEAN NOT NULL DEFAULT false,
  search_vector TSVECTOR GENERATED ALWAYS AS (
    setweight(to_tsvector('simple', coalesce(subject, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(from_name, '') || ' ' || coalesce(from_email, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(body_text, '')), 'C')
  ) STORED,
  UNIQUE (account_id, folder_id, uid)
);
CREATE INDEX mail_messages_org_received_idx ON mail_messages (org_id, received_at DESC, id DESC);
CREATE INDEX mail_messages_thread_idx ON mail_messages (thread_id, received_at);
CREATE INDEX mail_messages_folder_idx ON mail_messages (account_id, folder_id, received_at DESC);
CREATE INDEX mail_messages_msgid_idx ON mail_messages (org_id, message_id);
CREATE INDEX mail_messages_folder_fk_idx ON mail_messages (folder_id);
CREATE INDEX mail_messages_search_idx ON mail_messages USING GIN (search_vector);

CREATE TABLE mail_attachments (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  message_id BIGINT NOT NULL REFERENCES mail_messages(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INT NOT NULL,
  storage_path TEXT NOT NULL,
  content_id TEXT
);
CREATE INDEX mail_attachments_message_idx ON mail_attachments (message_id);

CREATE TABLE mail_labels (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#7c5cff',
  UNIQUE (org_id, name)
);

CREATE TABLE mail_message_labels (
  message_id BIGINT NOT NULL REFERENCES mail_messages(id) ON DELETE CASCADE,
  label_id BIGINT NOT NULL REFERENCES mail_labels(id) ON DELETE CASCADE,
  PRIMARY KEY (message_id, label_id)
);
CREATE INDEX mail_message_labels_label_idx ON mail_message_labels (label_id);

CREATE TABLE mail_drafts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  account_id BIGINT NOT NULL REFERENCES mail_accounts(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  payload JSONB NOT NULL
);
CREATE INDEX mail_drafts_account_idx ON mail_drafts (account_id);

CREATE TABLE mail_outbox (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  account_id BIGINT NOT NULL REFERENCES mail_accounts(id) ON DELETE CASCADE,
  user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  payload JSONB NOT NULL,
  send_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'queued',
  attempts INT NOT NULL DEFAULT 0,
  error TEXT
);
CREATE INDEX mail_outbox_due_idx ON mail_outbox (status, send_at);
CREATE INDEX mail_outbox_account_idx ON mail_outbox (account_id);

CREATE TABLE mail_rules (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  conditions JSONB NOT NULL,
  actions JSONB NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true
);
CREATE INDEX mail_rules_org_idx ON mail_rules (org_id);

CREATE TABLE mail_notes (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thread_id BIGINT NOT NULL REFERENCES mail_threads(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL
);
CREATE INDEX mail_notes_thread_idx ON mail_notes (thread_id);
CREATE INDEX mail_notes_user_idx ON mail_notes (user_id);

CREATE TABLE mail_canned_replies (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  body TEXT NOT NULL
);
CREATE INDEX mail_canned_org_idx ON mail_canned_replies (org_id);

CREATE TABLE audit_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT REFERENCES organizations(id) ON DELETE CASCADE,
  actor_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  ip TEXT,
  meta JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_org_created_idx ON audit_logs (org_id, created_at DESC, id DESC);
CREATE INDEX audit_logs_org_entity_idx ON audit_logs (org_id, entity_type, entity_id);
CREATE INDEX audit_logs_actor_idx ON audit_logs (actor_id);

CREATE TABLE webhook_endpoints (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  secret_enc TEXT NOT NULL,
  events TEXT[] NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true
);
CREATE INDEX webhook_endpoints_org_idx ON webhook_endpoints (org_id);

CREATE TABLE webhook_deliveries (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  endpoint_id BIGINT NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INT NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  response_status INT,
  response TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX webhook_deliveries_endpoint_idx ON webhook_deliveries (endpoint_id, created_at DESC);
CREATE INDEX webhook_deliveries_due_idx ON webhook_deliveries (status, next_attempt_at) WHERE status IN ('pending','retry');

CREATE TABLE inbox_notifications (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  payload JSONB NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX inbox_notifications_user_idx ON inbox_notifications (user_id, read_at, created_at DESC);
CREATE INDEX inbox_notifications_org_idx ON inbox_notifications (org_id);

CREATE TABLE reports (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id BIGINT REFERENCES projects(id) ON DELETE SET NULL,
  period TEXT NOT NULL,
  file_path TEXT
);
CREATE INDEX reports_org_period_idx ON reports (org_id, period);
CREATE INDEX reports_project_idx ON reports (project_id);

CREATE TABLE report_schedules (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id BIGINT REFERENCES projects(id) ON DELETE CASCADE,
  frequency TEXT NOT NULL,
  recipients TEXT[] NOT NULL,
  last_sent_at TIMESTAMPTZ
);
CREATE INDEX report_schedules_org_idx ON report_schedules (org_id);
CREATE INDEX report_schedules_project_idx ON report_schedules (project_id);

CREATE TABLE feature_flags (
  key TEXT PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT false,
  description TEXT
);

CREATE TABLE system_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL
);

CREATE TABLE process_heartbeats (
  process_id TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  info JSONB NOT NULL DEFAULT '{}',
  beat_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE idempotency_keys (
  org_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  response JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, key)
);

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'plans','organizations','users','memberships','invitations','api_keys','sessions','auth_tokens','subscriptions','usage_counters',
    'alert_channels','alert_policies','projects','locations','monitor_groups','monitors','incidents',
    'maintenance_windows','status_pages','status_components','status_incidents','status_updates','status_subscribers',
    'saved_views','monitor_templates','mail_accounts','mail_folders','mail_threads','mail_messages','mail_attachments',
    'mail_labels','mail_drafts','mail_outbox','mail_rules','mail_notes','mail_canned_replies','webhook_endpoints','reports','report_schedules'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT now(), ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now()', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t || '_updated_at', t);
  END LOOP;

  FOREACH t IN ARRAY ARRAY[
    'organizations','users','invitations','api_keys','alert_channels','alert_policies','projects','locations','monitor_groups','monitors',
    'incidents','maintenance_windows','status_pages','status_components','status_incidents','saved_views','monitor_templates',
    'mail_accounts','mail_threads','mail_messages','mail_labels','mail_drafts','mail_rules','mail_notes','mail_canned_replies',
    'webhook_endpoints','reports','report_schedules','sessions'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN public_id UUID NOT NULL DEFAULT gen_random_uuid()', t);
    EXECUTE format('CREATE UNIQUE INDEX %I ON %I (public_id)', t || '_public_id_idx', t);
  END LOOP;
END $$;

CREATE INDEX monitors_org_created_idx ON monitors (org_id, created_at DESC, id DESC);
CREATE INDEX status_pages_org_idx ON status_pages (org_id, created_at DESC);
CREATE INDEX mail_drafts_user_idx ON mail_drafts (org_id, user_id, updated_at DESC);

CREATE INDEX status_updates_incident_idx ON status_updates (incident_id, created_at);

-- Monthly partitions for the current month and the next two; the maintenance job keeps creating them ahead of time.
DO $$
DECLARE m DATE; i INT;
BEGIN
  FOR i IN 0..2 LOOP
    m := date_trunc('month', now() AT TIME ZONE 'UTC')::date + (i || ' month')::interval;
    EXECUTE format('CREATE TABLE check_results_%s PARTITION OF check_results FOR VALUES FROM (%L) TO (%L)',
      to_char(m, 'YYYY_MM'), m::timestamptz, (m + interval '1 month')::timestamptz);
    EXECUTE format('CREATE TABLE metric_samples_%s PARTITION OF metric_samples FOR VALUES FROM (%L) TO (%L)',
      to_char(m, 'YYYY_MM'), m::timestamptz, (m + interval '1 month')::timestamptz);
    EXECUTE format('ALTER TABLE check_results_%s SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_analyze_scale_factor = 0.02)', to_char(m, 'YYYY_MM'));
    EXECUTE format('ALTER TABLE metric_samples_%s SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_analyze_scale_factor = 0.02)', to_char(m, 'YYYY_MM'));
  END LOOP;
END $$;

INSERT INTO plans (code, name, price_month_cents, max_monitors, min_interval_sec, max_locations, max_members, max_mailboxes, max_status_pages, retention_days, channel_types, sort_order) VALUES
  ('free',     'Free',     0,     10,   300, 1, 1,  1,  1,  7,   ARRAY['email'], 1),
  ('starter',  'Starter',  1500,  50,   60,  2, 3,  3,  2,  30,  ARRAY['email','telegram'], 2),
  ('pro',      'Pro',      4900,  250,  60,  4, 10, 10, 5,  90,  ARRAY['*'], 3),
  ('business', 'Business', 14900, 1000, 30,  8, 50, 50, 20, 180, ARRAY['*'], 4);

INSERT INTO locations (code, name, region, kind, allow_private) VALUES ('main', 'Built-in (this server)', 'local', 'builtin', false);

INSERT INTO feature_flags (key, enabled, description) VALUES
  ('mailbox', true, 'Mailbox hub'),
  ('webpage_speed', true, 'Lighthouse page speed monitors'),
  ('public_registration', true, 'Allow new sign-ups');
