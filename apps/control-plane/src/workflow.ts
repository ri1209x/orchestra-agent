import { WorkflowEntrypoint, WorkflowStep } from "cloudflare:workers";
import { createErrorActivity, syncRunnerResult, updateSessionExternalUrl } from "./linear";
import { buildRunnerRequest, resolveLinearAccessToken, upsertRun } from "./persistence";
import type { Env, LinearExecutionMessage, RunnerResponse } from "./types";

async function invokeRunner(env: Env, payload: LinearExecutionMessage): Promise<RunnerResponse> {
  const accessToken = await resolveLinearAccessToken(env, payload.organizationId);
  const requestBody = buildRunnerRequest(payload, accessToken);
  const container = env.ORCHESTRA_RUNNER.getByName(payload.sessionId);

  const response = await container.fetch(
    new Request("http://container.internal/sessions/execute", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
    }),
  );

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Runner returned ${response.status}: ${text}`);
  }

  return (await response.json()) as RunnerResponse;
}

export class LinearExecutionWorkflow extends WorkflowEntrypoint<Env, LinearExecutionMessage> {
  async run(event: { payload: LinearExecutionMessage }, step: WorkflowStep): Promise<RunnerResponse> {
    const payload = event.payload;

    await step.do("mark run active", async () => {
      await upsertRun(this.env, payload.sessionId, "running", payload.deliveryId, payload.issueId);
      return { sessionId: payload.sessionId };
    });

    try {
      const result = await step.do("execute orchestra runner", async () => invokeRunner(this.env, payload));

      await step.do("record workflow result", async () => {
        const accessToken = await resolveLinearAccessToken(this.env, payload.organizationId);
        await syncRunnerResult(accessToken, payload.sessionId, result);
        if (result.externalUrl) {
          await updateSessionExternalUrl(accessToken, payload.sessionId, result.externalUrl);
        }
        await upsertRun(this.env, payload.sessionId, result.status, payload.deliveryId, payload.issueId);
        return result;
      });

      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown workflow failure";

      await step.do("record workflow failure", async () => {
        await upsertRun(this.env, payload.sessionId, "failed", payload.deliveryId, payload.issueId, message);
        const accessToken = await resolveLinearAccessToken(this.env, payload.organizationId);
        await createErrorActivity(accessToken, payload.sessionId, `Execution failed: ${message}`);
        return { message };
      });

      throw error;
    }
  }
}
