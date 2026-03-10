from __future__ import annotations

from fastapi import FastAPI, HTTPException

from .linear_client import LinearGraphQLClient
from .models import ExecutionRequest, ExecutionResponse
from .orchestra_agent import parse_orchestra_summary, run_orchestra_execution

app = FastAPI(title="orchestra-runner", version="0.1.0")


@app.get("/health")
async def health() -> dict[str, bool]:
    return {"ok": True}


@app.post("/sessions/execute", response_model=ExecutionResponse)
async def execute_session(request: ExecutionRequest) -> ExecutionResponse:
    linear = LinearGraphQLClient(
        access_token=request.linearAccessToken,
        api_url=request.linearApiUrl,
    )

    try:
        await linear.create_activity(
            request.sessionId,
            {
                "type": "action",
                "action": "Preparing",
                "parameter": request.issueIdentifier or request.sessionId,
                "result": "Loading latest issue context and starting the Orchestra flow.",
            },
        )

        if request.issueId:
            await linear.move_issue_to_started(request.issueId)

        raw_summary = await run_orchestra_execution(request, linear)
        status, summary = parse_orchestra_summary(raw_summary)
        return ExecutionResponse(status=status, summary=summary)

    except Exception as exc:
        try:
            await linear.create_activity(
                request.sessionId,
                {
                    "type": "error",
                    "body": f"Runner failure: {exc}",
                },
            )
        except Exception:
            pass

        raise HTTPException(status_code=500, detail=str(exc)) from exc
