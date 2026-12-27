import { assertTestTargets } from "../targets";
import { expect, type APIRequestContext, type Page } from "@playwright/test";

type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";

const apiBaseURL = process.env.REACT_APP_SERVER_BASE_URL?.replace(/\/$/, "");

function resolveApiURL(path: string): string {
  if (!apiBaseURL) {
    throw new Error("REACT_APP_SERVER_BASE_URL is required for e2e API calls.");
  }

  return `${apiBaseURL}/${path.replace(/^\//, "")}`;
}

export async function getAccessToken(page: Page): Promise<string> {
  const response = await page.request.post(resolveApiURL("session"), {
    headers: { "x-companion": "web" },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()).token;
}

export async function apiJson<T>(
  page: Page,
  request: APIRequestContext,
  path: string,
  options: {
    method?: HttpMethod;
    data?: Record<string, unknown>;
    expectedStatus?: number | number[];
  } = {},
): Promise<T> {
  assertTestTargets(process.env);
  const token = await getAccessToken(page);
  const expectedStatuses = Array.isArray(options.expectedStatus)
    ? options.expectedStatus
    : [options.expectedStatus ?? 200];
  const response = await request.fetch(resolveApiURL(path), {
    maxRedirects: 0,
    method: options.method ?? "GET",
    headers: {
      authorization: `Bearer ${token}`,
    },
    data: options.data,
  });
  const text = await response.text();

  expect(
    expectedStatuses,
    `${options.method ?? "GET"} request should return ${expectedStatuses.join(
      " or ",
    )}. Received ${response.status()}`,
  ).toContain(response.status());

  return text ? (JSON.parse(text) as T) : (undefined as T);
}
