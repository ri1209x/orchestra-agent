# Requirements Definition

## 1. Goal

Build an agent that works natively inside Linear. When a user delegates an issue to the agent or mentions the agent in a thread, the system should automatically start execution, report progress back in Linear, and finish with a visible result or a clear request for human input.

## 2. Target outcomes

- Users can trigger execution directly from Linear without leaving the tool.
- Agent state is visible in Linear while work is running.
- Long-running work is durable and retryable.
- Failures are observable and recoverable.
- The system can expand from an internal single-workspace deployment to multi-workspace SaaS.

## 3. Primary user stories

### US-01 Delegate execution from Linear

As a product or engineering user, I want to assign an issue to the agent so that the agent starts work automatically.

Acceptance criteria:

- Delegating an issue to the app creates an execution session.
- The agent posts an initial acknowledgement in under 10 seconds.
- The agent continues reporting progress inside Linear.

### US-02 Mention the agent in an issue or comment thread

As a user, I want to mention the agent in context so that it understands the current thread and acts on it.

Acceptance criteria:

- Mentioning the agent starts a session using the thread context.
- Follow-up prompts continue the same session when applicable.

### US-03 Resume and retry safely

As an operator, I want execution to survive transient failures so that users do not lose work due to network or infrastructure errors.

Acceptance criteria:

- Webhook intake is idempotent.
- Queue retries and workflow retries are enabled.
- Duplicate webhook deliveries do not cause duplicate execution.

### US-04 Maintain human control

As a team lead, I want the agent to ask for clarification when confidence is low so that the system does not take unsafe actions.

Acceptance criteria:

- The agent can emit an elicitation or error activity to Linear.
- The human remains responsible for the issue.
- Unsafe or ambiguous tasks do not auto-complete silently.

## 4. Functional requirements

### FR-01 Linear-native trigger

- Receive `AgentSessionEvent` webhooks from Linear.
- Support `created` and `prompted` actions.
- Verify `Linear-Signature` and `webhookTimestamp`.

### FR-02 Immediate acknowledgement

- Emit a `thought` activity within 10 seconds of session creation.
- Optionally attach an external execution URL to the session.

### FR-03 Durable execution orchestration

- Persist inbound events.
- Enqueue execution jobs.
- Start a durable workflow instance per inbound execution event while correlating state by Linear session.

### FR-04 Orchestra-based agent execution

- Run a Python Orchestra workflow for planning and execution.
- Allow custom tools for business actions.
- Support multi-agent decomposition when needed.

### FR-05 Linear feedback loop

- Read issue context and prompt context.
- Emit progress as `thought`, `action`, `response`, `elicitation`, or `error`.
- Optionally move the issue into a started state when execution begins.

### FR-06 Installation and auth

- Support a single-workspace MVP using a fixed token.
- Support OAuth app installation for production mode.
- Securely store refreshable tokens per workspace.

### FR-07 Observability and operations

- Record workflow state per session.
- Track webhook deduplication, execution status, and last error.
- Support dead-letter handling for poison messages.

## 5. Non-functional requirements

### NFR-01 Reliability

- The control plane must acknowledge Linear webhooks within 5 seconds.
- The system must tolerate duplicate deliveries and transient retries.

### NFR-02 Security

- Verify webhook authenticity.
- Encrypt stored OAuth tokens at rest.
- Avoid exposing model or API secrets to the client side.

### NFR-03 Scalability

- Support concurrent issue execution.
- Scale to zero when idle.
- Separate ingress from execution compute.

### NFR-04 Transparency

- Users must understand whether the agent is thinking, executing, waiting, failed, or complete.

### NFR-05 Extensibility

- The system must allow new tools to be added without redesigning the control plane.

## 6. Scope

### In scope for this repository

- Requirements and architecture
- Cloudflare control plane scaffold
- Orchestra runner scaffold
- Linear webhook, queue, workflow, and activity integration design

### Out of scope for the current iteration

- Full SaaS tenant management UI
- Billing
- Fine-grained RBAC portal
- Domain-specific execution tools for GitHub, Slack, or infra unless added later

## 7. Assumptions

- Linear Agent APIs are used rather than generic issue webhooks.
- Cloudflare Paid plan is acceptable because Containers require it.
- The first production rollout targets one internal workspace, then expands.

## 8. Risks

- Linear Agent APIs are still in Developer Preview, so schema and behavior may change.
- Orchestra runs best in a full Python runtime, so it should not be forced into a plain Worker runtime.
- If execution tools are too powerful without approval boundaries, the agent may take actions with insufficient human oversight.

## 9. Definition of done

- A user can delegate a Linear issue to the app.
- The system acknowledges promptly, runs an Orchestra flow, and posts progress back to Linear.
- Failures are visible in Linear and recorded in the control plane.
- The deployment has a documented Cloudflare and Linear setup path.
