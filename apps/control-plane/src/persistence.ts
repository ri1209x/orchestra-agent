import { decrypt, encrypt } from "./crypto";
import type {
  AgentRunRecord,
  Env,
  LinearExecutionMessage,
  LinearTokenRecord,
  OAuthTokenResponse,
} from "./types";

function expiresAtFromNow(expiresIn?: number): string | null {
  if (!expiresIn) {
    return null;
  }
  return new Date(Date.now() + expiresIn * 1000).toISOString();
}

export async function markWebhookProcessed(
  env: Env,
  deliveryId: string,
  eventType: string,
): Promise<boolean> {
  const existing = await env.DB.prepare(
    "SELECT delivery_id FROM processed_webhooks WHERE delivery_id = ?",
  )
    .bind(deliveryId)
    .first<{ delivery_id: string }>();

  if (existing) {
    return false;
  }

  await env.DB.prepare(
    "INSERT INTO processed_webhooks (delivery_id, event_type) VALUES (?, ?)",
  )
    .bind(deliveryId, eventType)
    .run();

  return true;
}

export async function upsertRun(
  env: Env,
  sessionId: string,
  status: string,
  workflowInstanceId?: string,
  issueId?: string,
  lastError?: string,
): Promise<void> {
  await env.DB.prepare(
    `
      INSERT INTO agent_runs (session_id, issue_id, workflow_instance_id, status, last_error, updated_at)
      VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(session_id) DO UPDATE SET
        issue_id = excluded.issue_id,
        workflow_instance_id = COALESCE(excluded.workflow_instance_id, agent_runs.workflow_instance_id),
        status = excluded.status,
        last_error = excluded.last_error,
        updated_at = CURRENT_TIMESTAMP
    `,
  )
    .bind(sessionId, issueId ?? null, workflowInstanceId ?? null, status, lastError ?? null)
    .run();
}

export async function getRunBySessionId(
  env: Env,
  sessionId: string,
): Promise<AgentRunRecord | null> {
  return env.DB.prepare(
    `
      SELECT session_id, issue_id, workflow_instance_id, status, last_error, created_at, updated_at
      FROM agent_runs
      WHERE session_id = ?
      LIMIT 1
    `,
  )
    .bind(sessionId)
    .first<AgentRunRecord>();
}

export async function listRecentRuns(env: Env, limit = 50): Promise<AgentRunRecord[]> {
  const bounded = Math.max(1, Math.min(limit, 200));
  const { results } = await env.DB.prepare(
    `
      SELECT session_id, issue_id, workflow_instance_id, status, last_error, created_at, updated_at
      FROM agent_runs
      ORDER BY updated_at DESC
      LIMIT ?
    `,
  )
    .bind(bounded)
    .all<AgentRunRecord>();
  return results ?? [];
}

export async function storeInstallation(
  env: Env,
  input: {
    installationId: string;
    organizationId?: string;
    viewerId?: string;
    tokens: OAuthTokenResponse;
  },
): Promise<void> {
  const accessEncrypted = await encrypt(env.TOKEN_ENCRYPTION_KEY, input.tokens.access_token);
  const refreshEncrypted = input.tokens.refresh_token
    ? await encrypt(env.TOKEN_ENCRYPTION_KEY, input.tokens.refresh_token)
    : null;

  await env.DB.prepare(
    `
      INSERT INTO linear_installations (
        id,
        organization_id,
        viewer_id,
        access_token_encrypted,
        refresh_token_encrypted,
        expires_at,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET
        organization_id = excluded.organization_id,
        viewer_id = excluded.viewer_id,
        access_token_encrypted = excluded.access_token_encrypted,
        refresh_token_encrypted = excluded.refresh_token_encrypted,
        expires_at = excluded.expires_at,
        updated_at = CURRENT_TIMESTAMP
    `,
  )
    .bind(
      input.installationId,
      input.organizationId ?? null,
      input.viewerId ?? null,
      accessEncrypted,
      refreshEncrypted,
      expiresAtFromNow(input.tokens.expires_in),
    )
    .run();
}

export async function getInstallationByOrganization(
  env: Env,
  organizationId?: string,
): Promise<LinearTokenRecord | null> {
  if (organizationId) {
    const byOrg = await env.DB.prepare(
      `
        SELECT id, organization_id, viewer_id, access_token_encrypted, refresh_token_encrypted, expires_at
        FROM linear_installations
        WHERE organization_id = ?
        LIMIT 1
      `,
    )
      .bind(organizationId)
      .first<LinearTokenRecord>();

    if (byOrg) {
      return byOrg;
    }
  }

  return env.DB.prepare(
    `
      SELECT id, organization_id, viewer_id, access_token_encrypted, refresh_token_encrypted, expires_at
      FROM linear_installations
      ORDER BY updated_at DESC
      LIMIT 1
    `,
  ).first<LinearTokenRecord>();
}

export async function resolveLinearAccessToken(
  env: Env,
  organizationId?: string,
): Promise<string> {
  if (env.LINEAR_ACCESS_TOKEN) {
    return env.LINEAR_ACCESS_TOKEN;
  }

  const installation = await getInstallationByOrganization(env, organizationId);
  if (!installation) {
    throw new Error("No Linear installation found. Configure LINEAR_ACCESS_TOKEN or complete OAuth install.");
  }

  return decrypt(env.TOKEN_ENCRYPTION_KEY, installation.access_token_encrypted);
}

export function buildRunnerRequest(
  message: LinearExecutionMessage,
  linearAccessToken: string,
): LinearExecutionMessage & { linearAccessToken: string; linearApiUrl: string } {
  return {
    ...message,
    linearAccessToken,
    linearApiUrl: "https://api.linear.app/graphql",
  };
}
