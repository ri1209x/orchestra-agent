from typing import Any, Literal

from pydantic import BaseModel, Field


class ExecutionRequest(BaseModel):
    action: Literal["created", "prompted"]
    deliveryId: str
    organizationId: str | None = None
    sessionId: str
    issueId: str | None = None
    issueIdentifier: str | None = None
    promptContext: str | None = None
    promptBody: str | None = None
    rawPayload: dict[str, Any] = Field(default_factory=dict)
    linearAccessToken: str
    linearApiUrl: str = "https://api.linear.app/graphql"


class ExecutionResponse(BaseModel):
    status: Literal["completed", "failed", "awaiting_input"]
    summary: str
    externalUrl: str | None = None
