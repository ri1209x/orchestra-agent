# Implementation Tasks

This document maps the requirements to concrete implementation tasks, ownership domains, execution order, and current status.

## Execution order

1. P0: Foundation setup
2. P1: Control plane hardening
3. P2: Runner behavior and response quality
4. P3: Operational readiness and rollout

## Task allocation

| ID | Phase | Area | Task | Owner | Status | Output |
|---|---|---|---|---|---|---|
| T-001 | P0 | Docs | Define requirements, architecture, and technology decision | Product/Architecture | Completed | `docs/requirements.md`, `docs/architecture.md`, `docs/tech-selection.md` |
| T-002 | P0 | Infra | Bootstrap Cloudflare Worker/Queue/Workflow/Container config | Platform | Completed | `apps/control-plane/wrangler.toml` |
| T-003 | P0 | Data | Create D1 schema for installations, dedupe, and run states | Platform | Completed | `apps/control-plane/migrations/0001_init.sql` |
| T-004 | P1 | Control Plane | Verify Linear webhook signature and replay window | Backend | Completed | `apps/control-plane/src/webhooks.ts` |
| T-005 | P1 | Control Plane | Handle webhook JSON validation and supported actions only | Backend | Completed | `apps/control-plane/src/index.ts` |
| T-006 | P1 | Control Plane | Post immediate agent acknowledgement and enqueue execution | Backend | Completed | `apps/control-plane/src/index.ts`, `apps/control-plane/src/linear.ts` |
| T-007 | P1 | Control Plane | Add run status read APIs for operations visibility | Backend | Completed | `apps/control-plane/src/index.ts`, `apps/control-plane/src/persistence.ts` |
| T-008 | P2 | Runner | Execute Orchestra flow and publish progress to Linear | AI/Backend | Completed | `containers/orchestra-runner/src/app/orchestra_agent.py`, `main.py` |
| T-009 | P2 | Runner | Distinguish `completed` vs `awaiting_input` from agent output | AI/Backend | Completed | `containers/orchestra-runner/src/app/orchestra_agent.py`, `main.py` |
| T-010 | P3 | Ops | Document setup, deployment, and Linear app configuration | Platform | Completed | `README.md` |

## Remaining work for production

| ID | Phase | Task | Owner | Status |
|---|---|---|---|---|
| T-011 | P3 | Add refresh-token rotation and re-auth fallback | Backend | Pending |
| T-012 | P3 | Add observability integration (Sentry or Workers Observability) | Platform | Pending |
| T-013 | P3 | Add domain-specific execution tools (GitHub/infra) with approval gates | AI/Backend | Pending |

## Delivery procedure

1. Create Cloudflare resources and replace placeholder IDs in `wrangler.toml`.
2. Apply D1 migration.
3. Configure secrets and deploy Worker.
4. Register Linear OAuth app and webhook.
5. Validate end-to-end: delegation -> thought activity -> workflow run -> final activity.
6. Add production guardrails (monitoring, approvals, retry policy tuning).
