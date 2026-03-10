export interface Env {
  DB: D1Database;
  LINEAR_AGENT_QUEUE: Queue<LinearExecutionMessage>;
  LINEAR_EXECUTION_WORKFLOW: Workflow<LinearExecutionMessage>;
  ORCHESTRA_RUNNER: ContainerNamespace<OrchestraRunnerContainer>;
  LINEAR_CLIENT_ID: string;
  LINEAR_CLIENT_SECRET: string;
  LINEAR_WEBHOOK_SECRET: string;
  LINEAR_ACCESS_TOKEN?: string;
  TOKEN_ENCRYPTION_KEY: string;
  OPENAI_API_KEY: string;
}

export interface LinearExecutionMessage {
  action: "created" | "prompted";
  deliveryId: string;
  organizationId?: string;
  sessionId: string;
  issueId?: string;
  issueIdentifier?: string;
  promptContext?: string;
  promptBody?: string;
  rawPayload: LinearWebhookPayload;
}

export interface LinearWebhookPayload {
  action?: string;
  type?: string;
  webhookTimestamp?: number;
  webhookId?: string;
  url?: string;
  organizationId?: string;
  agentSession?: {
    id?: string;
    issue?: {
      id?: string;
      identifier?: string;
      team?: { id?: string };
    };
    promptContext?: string;
  };
  agentActivity?: {
    id?: string;
    body?: string;
  };
  data?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface LinearTokenRecord {
  id: string;
  organization_id: string | null;
  viewer_id: string | null;
  access_token_encrypted: string;
  refresh_token_encrypted: string | null;
  expires_at: string | null;
}

export interface OAuthTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
}

export interface LinearViewer {
  id: string;
  organization?: {
    id: string;
    name?: string;
  };
}

export interface RunnerRequest extends LinearExecutionMessage {
  linearAccessToken: string;
  linearApiUrl: string;
}

export interface RunnerResponse {
  status: "completed" | "failed" | "awaiting_input";
  summary: string;
  externalUrl?: string;
}

export interface AgentRunRecord {
  session_id: string;
  issue_id: string | null;
  workflow_instance_id: string | null;
  status: string;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContainerNamespace<T> {
  getByName(name: string): T;
}

export interface OrchestraRunnerContainer {
  fetch(request: Request): Promise<Response>;
}
