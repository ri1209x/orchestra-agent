from __future__ import annotations

from typing import Any

import httpx


class LinearGraphQLClient:
    def __init__(self, access_token: str, api_url: str) -> None:
        self._api_url = api_url
        self._headers = {
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        }

    async def query(self, query: str, variables: dict[str, Any] | None = None) -> dict[str, Any]:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                self._api_url,
                headers=self._headers,
                json={"query": query, "variables": variables or {}},
            )
            response.raise_for_status()
            payload = response.json()

        if payload.get("errors"):
            messages = "; ".join(error.get("message", "Unknown error") for error in payload["errors"])
            raise RuntimeError(messages)

        return payload["data"]

    async def create_activity(self, session_id: str, content: dict[str, Any]) -> None:
        await self.query(
            """
            mutation CreateAgentActivity($input: AgentActivityCreateInput!) {
              agentActivityCreate(input: $input) {
                success
              }
            }
            """,
            {
                "input": {
                    "agentSessionId": session_id,
                    "content": content,
                }
            },
        )

    async def fetch_issue_context(self, issue_id: str) -> dict[str, Any]:
        data = await self.query(
            """
            query IssueContext($issueId: String!) {
              issue(id: $issueId) {
                id
                identifier
                title
                description
                state {
                  id
                  name
                  type
                }
                team {
                  id
                  name
                }
              }
            }
            """,
            {"issueId": issue_id},
        )
        return data["issue"]

    async def move_issue_to_started(self, issue_id: str) -> None:
        issue = await self.fetch_issue_context(issue_id)
        current_state = issue.get("state") or {}
        if current_state.get("type") in {"started", "completed", "canceled"}:
            return

        team_id = issue["team"]["id"]
        data = await self.query(
            """
            query TeamStartedStates($teamId: String!) {
              team(id: $teamId) {
                states(filter: { type: { eq: "started" } }) {
                  nodes {
                    id
                    position
                  }
                }
              }
            }
            """,
            {"teamId": team_id},
        )
        states = data["team"]["states"]["nodes"]
        if not states:
            return

        started_state = sorted(states, key=lambda item: item["position"])[0]
        await self.query(
            """
            mutation UpdateIssue($input: IssueUpdateInput!) {
              issueUpdate(input: $input) {
                success
              }
            }
            """,
            {"input": {"id": issue_id, "stateId": started_state["id"]}},
        )
