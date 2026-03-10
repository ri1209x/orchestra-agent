# Technology Selection

## Selected stack

### Linear integration

- Linear Agents API
- Linear GraphQL API
- Linear OAuth application with `actor=app`

Why:

- Delegation and mention workflows are native to Linear.
- Agent sessions and agent activities provide a first-class UX.
- This is the correct model for "throw a task into Linear and let the agent execute it."

### Cloudflare control plane

- Cloudflare Workers
- Cloudflare Queues
- Cloudflare Workflows
- Cloudflare D1

Why:

- Workers provide fast, globally distributed webhook intake.
- Queues decouple bursty ingress from execution.
- Workflows provide durable long-running orchestration with retries.
- D1 is sufficient for installations, run state, and dedupe metadata.

### Orchestra runtime

- `mainframe-orchestra` on Python
- Hosted in Cloudflare Containers

Why:

- Orchestra is a Python-first framework and benefits from a full runtime.
- Cloudflare Containers can run any language runtime and integrate with Workers.
- This avoids runtime friction that would occur in a plain Worker-only approach.

### API layer inside the container

- FastAPI
- Uvicorn
- httpx

Why:

- Simple and reliable HTTP contract between Workflow and runner
- Good operational familiarity
- Easy health checks and structured request handling

### LLM provider

- OpenAI via Orchestra `OpenaiModels`

Why:

- Strong baseline model quality for planning and execution tasks
- Easy to replace later because Orchestra abstracts providers

Recommended later:

- Put the provider behind Cloudflare AI Gateway for logging, routing, and policy control.

## Why this stack over alternatives

### Not a Worker-only implementation

Rejected because:

- Orchestra is Python-based.
- Complex Python dependencies are a poor fit for the plain Worker runtime.
- Long-running execution belongs behind a durable controller, not in the webhook path.

### Not Durable Objects as the only orchestrator

Rejected for the first iteration because:

- Durable Objects are useful for stateful coordination, but Workflows are better for step retries and durable multi-step execution.
- Workflows fit long-running agent jobs more directly.

Possible later:

- Add Durable Objects if you need live streaming state or per-session sockets.

### Not D1-only without Queues or Workflows

Rejected because:

- It makes retry behavior and concurrency harder to reason about.
- It couples webhook handling too tightly to execution.

### Not generic issue webhooks

Rejected because:

- Agent Sessions and Agent Activities are the native Linear experience.
- Mentioning and delegating the app is cleaner than watching all issue changes.

## Data storage decisions

### D1

Use for:

- installations
- encrypted tokens
- processed webhooks
- agent runs

### R2

Not required for MVP.

Use later for:

- execution logs
- artifacts
- large prompt snapshots

## Suggested production add-ons

- Cloudflare AI Gateway for model observability
- Dead-letter queue for failed jobs
- Cloudflare Access or Zero Trust around any operator dashboard
- Sentry or Workers Observability for alerting

## Final recommendation

For an internal first release, use:

- Linear Agent Sessions
- Worker + Queue + Workflow + D1
- Cloudflare Container hosting the Python Orchestra runner
- OpenAI as the first LLM provider

This is the shortest path to a system that is native in Linear, operationally durable, and technically aligned with Orchestra.

