# Orchestra x Linear Agent on Cloudflare

This repository contains an initial production-oriented foundation for a Linear-native agent that receives delegated work from Linear and executes it through Orchestra on Cloudflare.

## What is included

- Requirements definition: [docs/requirements.md](./docs/requirements.md)
- System design: [docs/architecture.md](./docs/architecture.md)
- Technology selection: [docs/tech-selection.md](./docs/tech-selection.md)
- Implementation task board: [docs/implementation-tasks.md](./docs/implementation-tasks.md)
- Cloudflare control plane:
  - Linear webhook receiver
  - OAuth callback
  - Queue producer / consumer
  - Workflow execution controller
  - Container binding for the Orchestra runner
- Python Orchestra runner:
  - Linear GraphQL client
  - Agent activity emission
  - Multi-agent orchestration skeleton using `mainframe-orchestra`

## Selected architecture

1. Linear delegates or mentions the agent, which creates an `AgentSessionEvent`.
2. A Cloudflare Worker verifies the webhook signature and timestamp, acknowledges the session in Linear within 10 seconds, and enqueues execution.
3. A Queue consumer starts a Cloudflare Workflow per webhook delivery and correlates it back to the Linear session.
4. The Workflow dispatches work to a Python Orchestra runner hosted as a Cloudflare Container.
5. The runner reads issue context, executes the Orchestra flow, and writes progress back to Linear as Agent Activities.

## Repository layout

```text
docs/
  requirements.md
  architecture.md
  tech-selection.md
apps/
  control-plane/
    migrations/
    src/
containers/
  orchestra-runner/
    src/app/
```

## Local setup

### 1. Control plane

```bash
cd /Users/inoueryuga/FullstackProject/orchestra-agent/apps/control-plane
npm install
cp .dev.vars.example .dev.vars
```

Set the required secrets in `.dev.vars` or via `wrangler secret put`:

- `LINEAR_CLIENT_ID`
- `LINEAR_CLIENT_SECRET`
- `LINEAR_WEBHOOK_SECRET`
- `LINEAR_ACCESS_TOKEN` for single-workspace MVP mode, or leave empty and use OAuth install flow
- `TOKEN_ENCRYPTION_KEY`
- `OPENAI_API_KEY`

### 2. Orchestra runner container

The Cloudflare Worker builds the container from [containers/orchestra-runner/Dockerfile](./containers/orchestra-runner/Dockerfile) during deployment.

## Deploy

```bash
cd /Users/inoueryuga/FullstackProject/orchestra-agent/apps/control-plane
npx wrangler d1 migrations apply linear-agent-db
npx wrangler deploy
```

## Operational APIs

- `GET /health`
- `GET /runs?limit=50`
- `GET /runs/:sessionId`

## Linear application setup

Configure a Linear OAuth application with:

- Webhook URL: `https://<your-worker-domain>/webhooks/linear`
- OAuth callback URL: `https://<your-worker-domain>/oauth/callback`
- Scopes: `read`, `write`, `app:assignable`, `app:mentionable`
- Webhook categories: `Agent session events`
- OAuth actor mode: `actor=app`

For internal single-workspace use, you can bootstrap with a fixed `LINEAR_ACCESS_TOKEN` and add OAuth token storage later.

## Current implementation level

This repository is a strong starting point, not a finished product. It already includes:

- concrete requirements and architecture
- secure webhook verification
- execution decoupling and retry design
- Linear activity updates
- an Orchestra-based runner skeleton

You still need to:

- create the Linear OAuth application
- create the Cloudflare resources and fill real binding IDs
- install dependencies
- add domain-specific execution tools if the agent must modify GitHub repos, infrastructure, or internal systems
# orchestra-agent
