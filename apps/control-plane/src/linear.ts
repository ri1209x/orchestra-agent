import type {
  Env,
  LinearExecutionMessage,
  LinearViewer,
  OAuthTokenResponse,
  RunnerResponse,
} from "./types";
import { storeInstallation } from "./persistence";

const LINEAR_GRAPHQL_URL = "https://api.linear.app/graphql";
const LINEAR_TOKEN_URL = "https://api.linear.app/oauth/token";
const LINEAR_AUTHORIZE_URL = "https://linear.app/oauth/authorize";

async function postGraphQL<T>(
  accessToken: string,
  query: string,
  variables?: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(LINEAR_GRAPHQL_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(`Linear GraphQL request failed with status ${response.status}`);
  }

  const payload = (await response.json()) as {
    data?: T;
    errors?: Array<{ message: string }>;
  };

  if (payload.errors?.length) {
    throw new Error(payload.errors.map((error) => error.message).join("; "));
  }

  if (!payload.data) {
    throw new Error("Linear GraphQL request returned no data");
  }

  return payload.data;
}

export function buildInstallUrl(request: Request, env: Env): string {
  const callbackUrl = new URL("/oauth/callback", request.url).toString();
  const scopes = ["read", "write", "app:assignable", "app:mentionable"].join(",");
  const url = new URL(LINEAR_AUTHORIZE_URL);

  url.searchParams.set("client_id", env.LINEAR_CLIENT_ID);
  url.searchParams.set("redirect_uri", callbackUrl);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", scopes);
  url.searchParams.set("actor", "app");
  url.searchParams.set("state", crypto.randomUUID());

  return url.toString();
}

export async function exchangeAuthorizationCode(
  request: Request,
  env: Env,
  code: string,
): Promise<OAuthTokenResponse> {
  const redirectUri = new URL("/oauth/callback", request.url).toString();
  const body = new URLSearchParams({
    code,
    redirect_uri: redirectUri,
    client_id: env.LINEAR_CLIENT_ID,
    client_secret: env.LINEAR_CLIENT_SECRET,
    grant_type: "authorization_code",
  });

  const response = await fetch(LINEAR_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  if (!response.ok) {
    throw new Error(`Linear OAuth token exchange failed with status ${response.status}`);
  }

  return (await response.json()) as OAuthTokenResponse;
}

export async function fetchViewer(accessToken: string): Promise<LinearViewer> {
  const data = await postGraphQL<{ viewer: LinearViewer }>(
    accessToken,
    `
      query Viewer {
        viewer {
          id
          organization {
            id
            name
          }
        }
      }
    `,
  );

  return data.viewer;
}

export async function persistInstallationFromCode(
  request: Request,
  env: Env,
  code: string,
): Promise<LinearViewer> {
  const tokens = await exchangeAuthorizationCode(request, env, code);
  const viewer = await fetchViewer(tokens.access_token);

  await storeInstallation(env, {
    installationId: viewer.id,
    organizationId: viewer.organization?.id,
    viewerId: viewer.id,
    tokens,
  });

  return viewer;
}

export async function createThoughtActivity(
  accessToken: string,
  message: LinearExecutionMessage,
): Promise<void> {
  await postGraphQL(
    accessToken,
    `
      mutation CreateAgentActivity($input: AgentActivityCreateInput!) {
        agentActivityCreate(input: $input) {
          success
        }
      }
    `,
    {
      input: {
        agentSessionId: message.sessionId,
        content: {
          type: "thought",
          body: `Received task for ${message.issueIdentifier ?? "this session"}. Planning and starting execution now.`,
        },
      },
    },
  );
}

export async function updateSessionExternalUrl(
  accessToken: string,
  sessionId: string,
  externalUrl: string,
): Promise<void> {
  await postGraphQL(
    accessToken,
    `
      mutation UpdateAgentSession($input: AgentSessionUpdateInput!) {
        agentSessionUpdate(input: $input) {
          success
        }
      }
    `,
    {
      input: {
        id: sessionId,
        externalUrls: [
          {
            label: "Execution",
            url: externalUrl,
          },
        ],
      },
    },
  );
}

export async function createErrorActivity(
  accessToken: string,
  sessionId: string,
  errorMessage: string,
): Promise<void> {
  await postGraphQL(
    accessToken,
    `
      mutation CreateAgentActivity($input: AgentActivityCreateInput!) {
        agentActivityCreate(input: $input) {
          success
        }
      }
    `,
    {
      input: {
        agentSessionId: sessionId,
        content: {
          type: "error",
          body: errorMessage,
        },
      },
    },
  );
}

export async function syncRunnerResult(
  accessToken: string,
  sessionId: string,
  result: RunnerResponse,
): Promise<void> {
  const contentType =
    result.status === "failed"
      ? "error"
      : result.status === "awaiting_input"
        ? "elicitation"
        : "response";

  await postGraphQL(
    accessToken,
    `
      mutation CreateAgentActivity($input: AgentActivityCreateInput!) {
        agentActivityCreate(input: $input) {
          success
        }
      }
    `,
    {
      input: {
        agentSessionId: sessionId,
        content: {
          type: contentType,
          body: result.summary,
        },
      },
    },
  );
}
