import { Container } from "@cloudflare/containers";
import { buildInstallUrl, createThoughtActivity, persistInstallationFromCode } from "./linear";
import {
  getRunBySessionId,
  listRecentRuns,
  markWebhookProcessed,
  resolveLinearAccessToken,
  upsertRun,
} from "./persistence";
import type { Env, LinearExecutionMessage, LinearWebhookPayload } from "./types";
import { isSupportedAgentSessionAction, normalizeExecutionMessage, verifyLinearWebhook } from "./webhooks";
export { LinearExecutionWorkflow } from "./workflow";

export class OrchestraRunnerContainer extends Container {
  defaultPort = 8000;
  sleepAfter = "10m";

  override get envVars(): Record<string, string> {
    return {
      OPENAI_API_KEY: this.env.OPENAI_API_KEY,
    };
  }
}

function json(data: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(data, null, 2), {
    ...init,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...(init?.headers ?? {}),
    },
  });
}

async function handleOAuthCallback(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (!code) {
    return json({ error: "Missing OAuth code" }, { status: 400 });
  }

  const viewer = await persistInstallationFromCode(request, env, code);

  return json({
    ok: true,
    viewerId: viewer.id,
    organizationId: viewer.organization?.id ?? null,
    message: "Linear app installation stored successfully.",
  });
}

async function handleLinearWebhook(request: Request, env: Env): Promise<Response> {
  const rawBody = await request.text();
  let payload: LinearWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as LinearWebhookPayload;
  } catch {
    return json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  await verifyLinearWebhook(
    rawBody,
    payload,
    request.headers.get("Linear-Signature"),
    env.LINEAR_WEBHOOK_SECRET,
  );

  if (payload.type !== "AgentSessionEvent") {
    return json({ ok: true, ignored: true, reason: "Non-agent event" });
  }
  if (!isSupportedAgentSessionAction(payload.action)) {
    return json({ ok: true, ignored: true, reason: "Unsupported agent action" });
  }

  const message = normalizeExecutionMessage(request.headers, payload);
  const isNew = await markWebhookProcessed(env, message.deliveryId, payload.type ?? "AgentSessionEvent");
  if (!isNew) {
    return json({ ok: true, deduplicated: true });
  }

  const accessToken = await resolveLinearAccessToken(env, message.organizationId);
  await createThoughtActivity(accessToken, message);
  await upsertRun(env, message.sessionId, "queued", undefined, message.issueId);
  await env.LINEAR_AGENT_QUEUE.send(message);

  return json({ ok: true, sessionId: message.sessionId }, { status: 202 });
}

async function handleRunsList(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const rawLimit = Number(url.searchParams.get("limit") ?? "50");
  const limit = Number.isFinite(rawLimit) ? rawLimit : 50;
  const runs = await listRecentRuns(env, limit);
  return json({ ok: true, count: runs.length, runs });
}

async function handleRunBySession(sessionId: string, env: Env): Promise<Response> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(sessionId);
  } catch {
    return json({ error: "Invalid session ID" }, { status: 400 });
  }

  const run = await getRunBySessionId(env, decoded);
  if (!run) {
    return json({ error: "Run not found" }, { status: 404 });
  }
  return json({ ok: true, run });
}

async function handleQueue(messages: MessageBatch<LinearExecutionMessage>, env: Env): Promise<void> {
  for (const message of messages.messages) {
    const body = message.body;
    try {
      await env.LINEAR_EXECUTION_WORKFLOW.create({
        id: body.deliveryId,
        params: body,
      });
      message.ack();
    } catch (error) {
      if (error instanceof Error && error.message.includes("already used")) {
        message.ack();
        continue;
      }
      message.retry();
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const runMatch = url.pathname.match(/^\/runs\/([^/]+)$/);

    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true });
    }
    if (request.method === "GET" && url.pathname === "/runs") {
      return handleRunsList(request, env);
    }
    if (request.method === "GET" && runMatch?.[1]) {
      return handleRunBySession(runMatch[1], env);
    }

    if (request.method === "GET" && url.pathname === "/oauth/start") {
      return Response.redirect(buildInstallUrl(request, env), 302);
    }

    if (request.method === "GET" && url.pathname === "/oauth/callback") {
      return handleOAuthCallback(request, env);
    }

    if (request.method === "POST" && url.pathname === "/webhooks/linear") {
      return handleLinearWebhook(request, env);
    }

    return json({ error: "Not found" }, { status: 404 });
  },

  async queue(batch: MessageBatch<LinearExecutionMessage>, env: Env): Promise<void> {
    await handleQueue(batch, env);
  },
};
