import { expect, it } from "vitest";
import { assertTestTargets, frontend, localApi } from "../e2e/targets";
import target from "../../release-target";

const testEnv = {
  PLAYWRIGHT_USE_LOCAL_API: "1",
  PLAYWRIGHT_BASE_URL: frontend,
  REACT_APP_SERVER_BASE_URL: localApi,
  PLAYWRIGHT_MONGODB_URL: "mongodb://127.0.0.1:27017/inge-e2e-0123456789abcdef",
  PLAYWRIGHT_AUTH_EMAIL: "test@example.invalid",
  PLAYWRIGHT_TEST_ACCOUNT: "test@example.invalid",
  PLAYWRIGHT_AUTH_PASSWORD: "synthetic",
  PLAYWRIGHT_SETUP_TOKEN: "synthetic",
};

it("accepts only a separate test account and a local blank database", () => {
  expect(() => assertTestTargets(testEnv)).not.toThrow();
  for (const override of [
    { PLAYWRIGHT_BASE_URL: target.REACT_APP_AUTH_REDIRECT_URL },
    { REACT_APP_SERVER_BASE_URL: target.REACT_APP_SERVER_BASE_URL },
    { PLAYWRIGHT_MONGODB_URL: "mongodb://other.invalid:27017/inge-e2e-0123456789abcdef" },
    { PLAYWRIGHT_MONGODB_URL: "mongodb://127.0.0.1:27017/shared" },
    { PLAYWRIGHT_MONGODB_URL: testEnv.PLAYWRIGHT_MONGODB_URL + "?replicaSet=other" },
    { PLAYWRIGHT_TEST_ACCOUNT: "" },
    { PLAYWRIGHT_SETUP_TOKEN: "" },
    { PLAYWRIGHT_AUTH_EMAIL: "another@example.invalid" },
  ]) {
    expect(() => assertTestTargets({ ...testEnv, ...override })).toThrow();
  }
});
