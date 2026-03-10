from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from mainframe_orchestra import Agent, Conduct, OpenaiModels, Task

from .linear_client import LinearGraphQLClient
from .models import ExecutionRequest


def parse_orchestra_summary(text: str) -> tuple[Literal["completed", "awaiting_input"], str]:
    normalized = text.strip()
    upper = normalized.upper()
    if upper.startswith("STATUS: AWAITING_INPUT"):
        summary = normalized.split("\n", 1)[1].strip() if "\n" in normalized else "Need additional input."
        return "awaiting_input", summary
    if upper.startswith("STATUS: COMPLETED"):
        summary = normalized.split("\n", 1)[1].strip() if "\n" in normalized else "Completed."
        return "completed", summary
    return "completed", normalized


@dataclass
class LinearExecutionTools:
    request: ExecutionRequest
    linear: LinearGraphQLClient

    async def lookup_issue(self) -> str:
        """
        Fetch the latest Linear issue context for the current execution.
        Use this before making a decision if you need the freshest issue state.
        """
        if not self.request.issueId:
            return "No issueId was provided for this session."
        issue = await self.linear.fetch_issue_context(self.request.issueId)
        return str(issue)

    async def report_progress(self, message: str) -> str:
        """
        Send a visible progress update back to the current Linear agent session.
        Use this whenever the user should understand what the agent is doing.
        """
        await self.linear.create_activity(
          self.request.sessionId,
          {
            "type": "action",
            "action": "Executing",
            "parameter": self.request.issueIdentifier or self.request.sessionId,
            "result": message,
          },
        )
        return "Progress reported to Linear."

    async def move_issue_to_started(self) -> str:
        """
        Move the current issue into the first started workflow state when appropriate.
        Use this when implementation or active execution begins.
        """
        if not self.request.issueId:
            return "No issueId was provided, so no state update was performed."
        await self.linear.move_issue_to_started(self.request.issueId)
        return "Issue state checked and updated if needed."


async def run_orchestra_execution(request: ExecutionRequest, linear: LinearGraphQLClient) -> str:
    tools = LinearExecutionTools(request=request, linear=linear)

    planner = Agent(
        agent_id="linear_planner",
        role="Linear execution planner",
        goal="Translate a Linear issue into a concrete execution plan with clear assumptions and risks.",
        attributes="Systematic, concise, strong at breaking ambiguous work into steps.",
        llm=OpenaiModels.gpt_4_1,
        tools=[tools.lookup_issue, tools.report_progress],
    )

    operator = Agent(
        agent_id="linear_operator",
        role="Linear task operator",
        goal="Carry out the issue using available tools, report progress, and produce a final outcome.",
        attributes="Pragmatic, transparent about uncertainty, avoids overclaiming completed work.",
        llm=OpenaiModels.gpt_4_1,
        tools=[tools.lookup_issue, tools.report_progress, tools.move_issue_to_started],
    )

    conductor = Agent(
        agent_id="linear_conductor",
        role="Orchestra conductor for Linear tasks",
        goal="Coordinate planning and execution for a delegated Linear issue.",
        attributes="Decisive, explicit about the boundary between completed work and requested follow-up.",
        llm=OpenaiModels.gpt_4_1,
        tools=[Conduct.conduct_tool(planner, operator)],
    )

    context = request.promptContext or "No promptContext was provided by Linear."
    latest_prompt = request.promptBody or "No follow-up prompt body was provided."
    instruction = f"""
    You are executing a Linear agent session.

    Session ID: {request.sessionId}
    Issue ID: {request.issueId or "unknown"}
    Issue Identifier: {request.issueIdentifier or "unknown"}
    Action: {request.action}

    Context from Linear:
    {context}

    Latest prompt from the user:
    {latest_prompt}

    Requirements:
    - Use available tools when you need current issue data or need to report progress.
    - If the task is ambiguous or blocked, clearly say what input is required.
    - Do not claim changes were made outside the available tools.
    - Return output in this format:
      STATUS: COMPLETED or STATUS: AWAITING_INPUT
      <User-facing summary in plain text>
    """

    result = await Task.create(
        agent=conductor,
        instruction=instruction,
    )
    return str(result)
