CREATE TABLE IF NOT EXISTS linear_installations (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  viewer_id TEXT,
  access_token_encrypted TEXT NOT NULL,
  refresh_token_encrypted TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_linear_installations_org
  ON linear_installations (organization_id);

CREATE TABLE IF NOT EXISTS processed_webhooks (
  delivery_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS agent_runs (
  session_id TEXT PRIMARY KEY,
  issue_id TEXT,
  workflow_instance_id TEXT,
  status TEXT NOT NULL,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
