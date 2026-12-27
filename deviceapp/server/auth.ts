import { requireDeviceSession } from "./device-session.js";
import type { Application, NextFunction, Request, RequestHandler, Response } from "express";
import { auth as openIdAuth } from "express-openid-connect";
import { config, hasOIDCConfiguration } from "./config.js";
import { asyncHandler } from "./http-utils.js";

const REQUIRED_ROLE = "ai";
const DEFAULT_ROLE_CLAIMS = [
  "https://halloinge.com/roles",
  "https://avatarmediki/roles",
  "roles",
  "role",
  "permissions",
];

const OIDC_ROUTE_PATHS = new Set([
  "/auth/login",
  "/auth/logout",
  "/auth/callback",
  "/auth/backchannel-logout",
  "/auth/access-token",
  "/auth/connect",
]);

type AuthorizedUser = {
  user: Record<string, unknown>;
  roles: string[];
};

type AuthResult =
  | { ok: true; user: AuthorizedUser }
  | {
      ok: false;
      status: 401 | 403 | 500;
      error: string;
      message: string;
      clearSession?: boolean;
    };

type StoreCallback<T = unknown> = (error?: unknown, value?: T | null) => void;

class MemoryBackchannelLogoutStore {
  private readonly records = new Map<
    string,
    { value: unknown; expiresAt: number }
  >();

  get(key: string, callback: StoreCallback): void {
    const record = this.records.get(key);
    if (!record || record.expiresAt <= Date.now()) {
      this.records.delete(key);
      callback(undefined, null);
      return;
    }
    callback(undefined, record.value);
  }

  set(
    key: string,
    value: { cookie?: { expires?: number; maxAge?: number } },
    callback?: StoreCallback,
  ): void {
    const expires = Number(value.cookie?.expires);
    const maxAge = Number(value.cookie?.maxAge);
    const expiresAt = Number.isFinite(expires)
      ? expires
      : Date.now() + (Number.isFinite(maxAge) ? maxAge : 7 * 86_400_000);
    this.records.set(key, { value, expiresAt });
    callback?.();
  }

  destroy(key: string, callback?: StoreCallback): void {
    this.records.delete(key);
    callback?.();
  }
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string");
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function extractRolesFromClaims(
  claims: Record<string, unknown> | undefined,
): string[] {
  if (!claims) return [];
  const keys = [config.auth.roleClaim, ...DEFAULT_ROLE_CLAIMS].filter(Boolean);
  const roles = new Set<string>();
  for (const key of keys) {
    for (const role of toStringArray(claims[key])) roles.add(role);
  }
  return [...roles];
}

function extractRoles(request: Request): string[] {
  const roles = new Set<string>();
  for (const claimSet of [request.oidc?.user, request.oidc?.idTokenClaims]) {
    for (const role of extractRolesFromClaims(claimSet)) roles.add(role);
  }
  return [...roles];
}

function cookieNames(request: Request): string[] {
  const names = new Set(["__session"]);
  const cookieHeader = request.get("cookie") || "";
  for (const item of cookieHeader.split(";")) {
    const name = item.trim().split("=", 1)[0];
    if (
      name === "__session" ||
      /^__session__\d+$/.test(name) ||
      /^__session\.\d+$/.test(name)
    ) {
      names.add(name);
    }
  }
  return [...names];
}

export function clearSessionCookies(request: Request, response: Response): void {
  const cookieOptions = {
    path: config.auth.cookie.path,
    domain: config.auth.cookie.domain || undefined,
    secure: config.auth.cookie.secure,
    sameSite: config.auth.cookie.sameSite,
  };
  for (const name of cookieNames(request)) {
    response.clearCookie(name, cookieOptions);
  }
}

export function checkAiUser(request: Request): AuthResult {
  if (config.auth.isMemoApiKey) {
    return { ok: false, status: 401, error: "Unauthorized", message: "Device credential required" };
  }

  if (!hasOIDCConfiguration()) {
    return {
      ok: false,
      status: 500,
      error: "AuthMisconfigured",
      message: "OIDC is not configured",
    };
  }

  try {
    if (!request.oidc?.isAuthenticated() || !request.oidc.user) {
      return {
        ok: false,
        status: 401,
        error: "Unauthorized",
        message: "User is not authenticated",
      };
    }

    const roles = extractRoles(request);
    if (!roles.includes(REQUIRED_ROLE)) {
      return {
        ok: false,
        status: 403,
        error: "Forbidden",
        message: 'User does not have the required "ai" role',
      };
    }

    return {
      ok: true,
      user: {
        user: request.oidc.user,
        roles,
      },
    };
  } catch {
    console.error("Failed to read OIDC session");
    return {
      ok: false,
      status: 401,
      error: "Unauthorized",
      message: "User is not authenticated",
      clearSession: true,
    };
  }
}

function sendApiAuthError(
  request: Request,
  response: Response,
  result: Extract<AuthResult, { ok: false }>,
): void {
  response.setHeader("cache-control", "no-store");
  if (result.clearSession) clearSessionCookies(request, response);
  response.status(result.status).json({
    error: result.error,
    message: result.message,
  });
}

export const requireAiApiAccess: RequestHandler = (request, response, next) => {
  if (config.auth.isMemoApiKey) return requireDeviceSession(request, response, next);
  const result = checkAiUser(request);
  if (!result.ok) {
    sendApiAuthError(request, response, result);
    return;
  }
  response.locals.aiUser = result.user;
  next();
};

export const requireAiPageAccess: RequestHandler = (request, response, next) => {
  // The unprivileged SPA must load before pairing can begin.
  if (config.auth.isMemoApiKey) return next();
  const result = checkAiUser(request);
  if (result.ok) {
    response.locals.aiUser = result.user;
    next();
    return;
  }

  if (result.clearSession) clearSessionCookies(request, response);
  response.redirect(307, loginRedirectPath(request));
};

function loginRedirectPath(request: Request): string {
  const loginUrl = new URL(
    "/auth/login",
    config.auth.appBaseUrl || "http://localhost",
  );
  loginUrl.searchParams.set(
    "returnTo",
    request.originalUrl || request.url || "/",
  );
  loginUrl.searchParams.set("prompt", "login");
  return `${loginUrl.pathname}${loginUrl.search}`;
}

function queryParameters(request: Request): {
  returnTo: string;
  authorizationParameters: Record<string, string>;
} {
  const requestUrl = new URL(
    request.originalUrl,
    config.auth.appBaseUrl || "http://localhost",
  );
  const returnTo = safeReturnTo(requestUrl.searchParams.get("returnTo"));
  const authorizationParameters: Record<string, string> = {};
  for (const [key, value] of requestUrl.searchParams) {
    if (key !== "returnTo") authorizationParameters[key] = value;
  }
  return { returnTo, authorizationParameters };
}

function safeReturnTo(value: string | null | undefined): string {
  const baseUrl = config.auth.appBaseUrl || "http://localhost";
  try {
    const base = new URL(baseUrl);
    const target = new URL(value || "/", base);
    if (target.origin !== base.origin) return "/";
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return "/";
  }
}

function registerMissingConfigurationRoutes(app: Application): void {
  app.all(
    [
      "/auth/login",
      "/auth/logout",
      "/auth/callback",
      "/auth/backchannel-logout",
      "/auth/access-token",
    ],
    (_request, response) => {
      response.status(500).json({ error: "OIDC is not configured" });
    },
  );
}

function accessTokenRoute(): RequestHandler {
  return asyncHandler(async (request, response) => {
    response.setHeader("cache-control", "no-store");
    if (!request.oidc?.isAuthenticated()) {
      response.status(401).json({
        error: {
          message: "The user does not have an active session.",
          code: "missing_session",
        },
      });
      return;
    }

    try {
      let accessToken = request.oidc.accessToken;
      if (!accessToken) throw new Error("No access token found in the session.");
      if (accessToken.isExpired()) accessToken = await accessToken.refresh();
      response.json({
        token: accessToken.access_token,
        expires_at: Math.floor(Date.now() / 1000) + accessToken.expires_in,
        token_type: accessToken.token_type,
      });
    } catch {
      response.status(401).json({
        error: {
          message: "Could not obtain an access token",
          code: "access_token_error",
        },
      });
    }
  });
}

export function installAuthentication(app: Application): void {
  if (config.auth.isMemoApiKey) return;
  if (!hasOIDCConfiguration()) {
    registerMissingConfigurationRoutes(app);
    return;
  }

  const authorizationParams: Record<string, string> = {
    response_type: "code",
    response_mode: "query",
    scope: "openid profile email",
  };
  if (config.auth.audience) authorizationParams.audience = config.auth.audience;

  const oidcSameSite =
    config.auth.cookie.sameSite === "strict"
      ? "Strict"
      : config.auth.cookie.sameSite === "none"
        ? "None"
        : "Lax";

  const sessionCookie: Record<string, unknown> = {
    secure: config.auth.cookie.secure,
    sameSite: oidcSameSite,
    path: config.auth.cookie.path,
    transient: config.auth.cookie.transient,
  };
  if (config.auth.cookie.domain) sessionCookie.domain = config.auth.cookie.domain;

  app.use(
    openIdAuth({
      authRequired: false,
      idpLogout: true,
      issuerBaseURL: config.auth.issuerBaseUrl,
      baseURL: config.auth.appBaseUrl,
      clientID: config.auth.clientId,
      clientSecret: config.auth.clientSecret || undefined,
      clientAssertionSigningKey:
        config.auth.clientAssertionSigningKey || undefined,
      clientAssertionSigningAlg:
        (config.auth.clientAssertionSigningAlg || undefined) as never,
      clientAuthMethod: config.auth.clientAssertionSigningKey
        ? "private_key_jwt"
        : "client_secret_basic",
      secret: config.auth.secret,
      authorizationParams,
      routes: {
        login: false,
        logout: false,
        callback: "/auth/callback",
        backchannelLogout: "/auth/backchannel-logout",
        postLogoutRedirect: config.auth.appBaseUrl,
      },
      session: {
        name: "__session",
        cookie: sessionCookie as never,
      },
      transactionCookie: {
        name: "__txn",
        sameSite: oidcSameSite as never,
      },
      backchannelLogout: {
        store: new MemoryBackchannelLogoutStore() as never,
      },
    }),
  );

  app.get(
    "/auth/login",
    asyncHandler(async (request, response) => {
      const { returnTo, authorizationParameters } = queryParameters(request);
      await response.oidc.login({
        returnTo,
        authorizationParams: authorizationParameters,
      });
    }),
  );

  app.get(
    "/auth/logout",
    asyncHandler(async (request, response) => {
      const requestedReturnTo =
        typeof request.query.returnTo === "string"
          ? request.query.returnTo
          : "/";
      const returnTo = new URL(
        safeReturnTo(requestedReturnTo),
        config.auth.appBaseUrl,
      ).toString();
      await response.oidc.logout({
        returnTo,
        logoutParams: Object.hasOwn(request.query, "federated")
          ? { federated: "" }
          : undefined,
      });
    }),
  );

  app.get("/auth/access-token", accessTokenRoute());
}

export function registerProfileRoute(app: Application): void {
  app.get("/auth/profile", (request, response) => {
    response.setHeader("cache-control", "no-store");
    if (config.auth.isMemoApiKey) {
      response.status(204).end();
      return;
    }

    const result = checkAiUser(request);
    if (!result.ok) {
      sendApiAuthError(request, response, result);
      return;
    }

    response.json({
      ...result.user.user,
      roles: result.user.roles,
    });
  });
}

export function isAuthProtocolPath(pathname: string): boolean {
  return OIDC_ROUTE_PATHS.has(pathname);
}

export function handleAuthenticationError(
  error: unknown,
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  if (response.headersSent) {
    next(error);
    return;
  }
  console.error("OIDC request failed");
  clearSessionCookies(request, response);
  if (request.path.startsWith("/api/") || request.path === "/auth/profile") {
    response.setHeader("cache-control", "no-store");
    response.status(401).json({
      error: "Unauthorized",
      message: "User is not authenticated",
    });
    return;
  }
  if (!request.path.startsWith("/auth/")) {
    response.redirect(307, loginRedirectPath(request));
    return;
  }
  next(error);
}
