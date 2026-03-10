import type { LinearExecutionMessage, LinearWebhookPayload } from "./types";

async function computeHmac(secret: string, rawBody: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  return Array.from(new Uint8Array(signature))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

function safeEqual(expected: string, actual: string): boolean {
  if (expected.length !== actual.length) {
    return false;
  }

  let result = 0;
  for (let index = 0; index < expected.length; index += 1) {
    result |= expected.charCodeAt(index) ^ actual.charCodeAt(index);
  }

  return result === 0;
}

export async function verifyLinearWebhook(
  rawBody: string,
  payload: LinearWebhookPayload,
  signature: string | null,
  secret: string,
): Promise<void> {
  if (!signature) {
    throw new Error("Missing Linear-Signature header");
  }

  const computed = await computeHmac(secret, rawBody);
  if (!safeEqual(computed, signature)) {
    throw new Error("Invalid Linear webhook signature");
  }

  if (!payload.webhookTimestamp) {
    throw new Error("Missing webhookTimestamp");
  }

  const timestampMs =
    payload.webhookTimestamp < 1_000_000_000_000
      ? payload.webhookTimestamp * 1000
      : payload.webhookTimestamp;
  const skew = Math.abs(Date.now() - timestampMs);
  if (skew > 60_000) {
    throw new Error("Webhook timestamp outside replay protection window");
  }
}

function pickString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function nestedRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
}

export function isSupportedAgentSessionAction(action: unknown): action is "created" | "prompted" {
  return action === "created" || action === "prompted";
}

export function normalizeExecutionMessage(
  headers: Headers,
  payload: LinearWebhookPayload,
): LinearExecutionMessage {
  const data = nestedRecord(payload.data);
  const agentSession = payload.agentSession ?? nestedRecord(data?.agentSession);
  const issue = nestedRecord(agentSession?.issue) ?? nestedRecord(data?.issue);
  const sessionId =
    pickString(agentSession?.id) ??
    pickString(data?.agentSessionId) ??
    pickString(data?.id);

  if (!sessionId) {
    throw new Error("Unable to determine agent session ID from webhook payload");
  }

  const action = payload.action === "prompted" ? "prompted" : "created";

  return {
    action,
    deliveryId:
      headers.get("Linear-Delivery") ??
      payload.webhookId ??
      crypto.randomUUID(),
    organizationId:
      pickString(payload.organizationId) ??
      pickString(data?.organizationId),
    sessionId,
    issueId: pickString(issue?.id) ?? pickString(data?.issueId),
    issueIdentifier: pickString(issue?.identifier),
    promptContext:
      pickString(agentSession?.promptContext) ??
      pickString(data?.promptContext),
    promptBody:
      pickString(payload.agentActivity?.body) ??
      pickString(data?.body),
    rawPayload: payload,
  };
}
