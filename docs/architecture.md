# System Architecture

## 1. Architecture summary

The system is split into two layers:

- Control plane on Cloudflare
- Execution plane running Orchestra in Python

This separation keeps webhook latency low, keeps retries durable, and allows Orchestra to run in a full Python environment.

## 2. High-level diagram

```mermaid
flowchart LR
  A["Linear Agent Session Event"] --> B["Cloudflare Worker<br/>Webhook Receiver"]
  B --> C["Signature / Timestamp Verification"]
  C --> D["Immediate Agent Activity<br/>thought"]
  C --> E["Cloudflare Queue"]
  E --> F["Cloudflare Workflow"]
  F --> G["Cloudflare Container<br/>Python Orchestra Runner"]
  G --> H["Linear GraphQL API"]
  F --> I["D1<br/>installations / runs / dedupe"]
  G --> I
```

## 3. Component responsibilities

### 3.1 Cloudflare Worker

- Receives Linear webhooks
- Verifies HMAC signature and timestamp
- Deduplicates deliveries
- Sends the initial `thought` activity quickly
- Pushes execution requests to Cloudflare Queues
- Handles OAuth callback and token persistence

### 3.2 Cloudflare Queues

- Buffers work away from the webhook path
- Enables retry with backoff
- Protects the execution layer from burst traffic
- Sends poison jobs to a dead-letter queue

### 3.3 Cloudflare Workflows

- Owns durable session execution
- Retries network-bound steps safely
- Persists step state
- Serves as the orchestration backbone between Queue and Container

### 3.4 Cloudflare Container

- Hosts a Python API process
- Runs Orchestra with full Python dependency support
- Scales to zero when idle
- Avoids forcing `mainframe-orchestra` into a restricted runtime

### 3.5 D1

- Stores workspace installations and encrypted tokens
- Stores session runs and status
- Stores processed webhook IDs for dedupe

## 4. Execution sequence

### 4.1 Session created

1. User delegates an issue to the agent in Linear.
2. Linear sends `AgentSessionEvent.created`.
3. Worker verifies signature and timestamp.
4. Worker resolves the Linear token and posts an acknowledgement activity.
5. Worker writes a queue message.
6. Queue consumer starts a Workflow instance keyed by the webhook delivery ID and correlates it to the Linear session.
7. Workflow calls the Orchestra runner container.
8. Runner reads the issue context, executes the Orchestra flow, and posts progress back to Linear.
9. Workflow persists final status in D1.

### 4.2 Follow-up prompt

1. User responds in the same Agent Session.
2. Linear sends `AgentSessionEvent.prompted`.
3. Worker enqueues the follow-up against the same session.
4. Workflow can either create a new run or correlate to the existing session lifecycle.

## 5. State model

### Session states in Linear

- `pending`
- `active`
- `awaitingInput`
- `error`
- `complete`

### Internal states in D1

- `queued`
- `running`
- `completed`
- `failed`

## 6. Security model

- Webhook authenticity is verified using HMAC-SHA256 over the raw body.
- Replay protection uses `webhookTimestamp` with a 60-second window.
- OAuth tokens are encrypted before being stored in D1.
- Secrets live in Cloudflare secret bindings, not in source control.

## 7. Extensibility

This design supports adding:

- GitHub execution tools
- Slack notification tools
- R2 artifact storage
- AI Gateway for LLM observability
- human approval steps with `waitForEvent`

## 8. Recommended rollout phases

### Phase 1

- Internal single-workspace deployment
- Fixed `LINEAR_ACCESS_TOKEN`
- Basic Orchestra planning / execution / response loop

### Phase 2

- OAuth installation per workspace
- Refresh token handling
- External URL deep-links from Linear to a run dashboard

### Phase 3

- GitHub or infrastructure tool adapters
- Approval gates for sensitive actions
- Multi-tenant admin and observability UI
