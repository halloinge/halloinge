import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';

import { FHIR_MEDIA_TYPE } from './fhir.constants.js';
import type { FhirBundle, FhirResource } from './fhir.types.js';

type BearerAuthentication = {
  type: 'bearer';
  token: string;
};

type SmartBackendAuthentication = {
  type: 'smart-backend';
  clientId: string;
  privateKey: string;
  keyId?: string;
  scopes: string[];
  tokenEndpoint?: string;
  algorithm?: 'ES384' | 'RS384';
};

type NoAuthentication = {
  type: 'none';
};

export type FhirClientAuthentication = BearerAuthentication | NoAuthentication | SmartBackendAuthentication;

export type FhirClientOptions = {
  baseUrl: string;
  authentication: FhirClientAuthentication;
  timeoutMs?: number;
};

type SmartConfiguration = {
  token_endpoint?: string;
  scopes_supported?: string[];
  token_endpoint_auth_methods_supported?: string[];
  token_endpoint_auth_signing_alg_values_supported?: string[];
};

type TokenResponse = {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
};

export class FhirClientError extends Error {
  status: number;

  operationOutcome?: FhirResource;

  constructor(status: number, message: string, operationOutcome?: FhirResource) {
    super(message);
    this.name = 'FhirClientError';
    this.status = status;
    this.operationOutcome = operationOutcome;
  }
}

const secureUrl = (input: string, name: string): URL => {
  const url = new URL(input);
  const developmentHost = ['127.0.0.1', 'localhost'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && developmentHost)) {
    throw new Error(`${name} must use HTTPS`);
  }
  url.hash = '';
  return url;
};

const baseUrl = (input: string): URL => {
  const url = secureUrl(input, 'FHIR base URL');
  url.search = '';
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url;
};

const privateKeyFromEnvironment = (): string | undefined => {
  const encoded = process.env.FHIR_UPSTREAM_SMART_PRIVATE_KEY_BASE64?.trim();
  if (encoded) return Buffer.from(encoded, 'base64').toString('utf8');
  return process.env.FHIR_UPSTREAM_SMART_PRIVATE_KEY?.replace(/\\n/g, '\n').trim() || undefined;
};

export class FhirR4Client {
  readonly baseUrl: URL;

  readonly authentication: FhirClientAuthentication;

  readonly timeoutMs: number;

  private smartConfiguration?: SmartConfiguration;

  private cachedToken?: { accessToken: string; expiresAt: number };

  constructor(options: FhirClientOptions) {
    this.baseUrl = baseUrl(options.baseUrl);
    this.authentication = options.authentication;
    this.timeoutMs = Math.max(1_000, Math.min(options.timeoutMs || 15_000, 60_000));
    if (options.authentication.type === 'none' && process.env.NODE_ENV === 'production') {
      throw new Error('Unauthenticated upstream FHIR access is disabled in production');
    }
  }

  private target(path: string): URL {
    const relative = path.replace(/^\//, '');
    const target = new URL(relative, this.baseUrl);
    if (target.origin !== this.baseUrl.origin || !target.pathname.startsWith(this.baseUrl.pathname)) {
      throw new Error('FHIR request path escaped the configured base URL');
    }
    return target;
  }

  private async json(response: Response): Promise<FhirResource | Record<string, unknown>> {
    const text = await response.text();
    if (!text) return {};
    try {
      return JSON.parse(text) as FhirResource;
    } catch {
      throw new FhirClientError(response.status || 502, 'FHIR server returned invalid JSON');
    }
  }

  private async discoverSmartConfiguration(): Promise<SmartConfiguration> {
    if (this.smartConfiguration) return this.smartConfiguration;
    const discoveryUrl = new URL('.well-known/smart-configuration', this.baseUrl);
    const response = await fetch(discoveryUrl, {
      headers: { accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) throw new FhirClientError(response.status, 'SMART configuration discovery failed');
    const payload = (await response.json()) as SmartConfiguration;
    if (!payload.token_endpoint) throw new FhirClientError(502, 'SMART configuration has no token endpoint');
    this.smartConfiguration = payload;
    return payload;
  }

  private async smartAccessToken(authentication: SmartBackendAuthentication): Promise<string> {
    if (this.cachedToken && this.cachedToken.expiresAt > Date.now() + 30_000) return this.cachedToken.accessToken;
    const discovery = authentication.tokenEndpoint ? undefined : await this.discoverSmartConfiguration();
    const tokenEndpoint = secureUrl(authentication.tokenEndpoint || discovery?.token_endpoint || '', 'SMART token endpoint');
    const now = Math.floor(Date.now() / 1000);
    const assertion = jwt.sign(
      {
        iss: authentication.clientId,
        sub: authentication.clientId,
        aud: tokenEndpoint.toString(),
        exp: now + 300,
        iat: now,
        jti: randomUUID(),
      },
      authentication.privateKey,
      {
        algorithm: authentication.algorithm || 'RS384',
        ...(authentication.keyId ? { keyid: authentication.keyId } : {}),
      },
    );
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      scope: authentication.scopes.join(' '),
      client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
      client_assertion: assertion,
    });
    const response = await fetch(tokenEndpoint, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const payload = (await response.json().catch(() => ({}))) as TokenResponse;
    if (!response.ok || !payload.access_token) {
      throw new FhirClientError(response.status || 502, 'SMART backend authorization failed');
    }
    const lifetimeSeconds = Math.max(30, Math.min(payload.expires_in || 300, 3_600));
    this.cachedToken = {
      accessToken: payload.access_token,
      expiresAt: Date.now() + lifetimeSeconds * 1_000,
    };
    return payload.access_token;
  }

  private async authorizationHeader(): Promise<string | undefined> {
    if (this.authentication.type === 'none') return undefined;
    if (this.authentication.type === 'bearer') return `Bearer ${this.authentication.token}`;
    return `Bearer ${await this.smartAccessToken(this.authentication)}`;
  }

  async request<T extends FhirResource = FhirResource>(path: string, init: RequestInit = {}): Promise<T> {
    const authorization = await this.authorizationHeader();
    const response = await fetch(this.target(path), {
      ...init,
      headers: {
        accept: FHIR_MEDIA_TYPE,
        ...(init.body ? { 'content-type': FHIR_MEDIA_TYPE } : {}),
        ...(authorization ? { authorization } : {}),
        ...(init.headers || {}),
      },
      redirect: 'error',
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const payload = await this.json(response);
    if (!response.ok) {
      const outcome = payload.resourceType === 'OperationOutcome' ? (payload as FhirResource) : undefined;
      throw new FhirClientError(response.status, `FHIR server returned HTTP ${response.status}`, outcome);
    }
    if (!payload.resourceType) throw new FhirClientError(502, 'FHIR response has no resourceType');
    return payload as T;
  }

  metadata(): Promise<FhirResource> {
    return this.request('metadata');
  }

  read<T extends FhirResource = FhirResource>(resourceType: string, id: string): Promise<T> {
    if (!/^[A-Z][A-Za-z]+$/.test(resourceType) || !/^[A-Za-z0-9\-.]{1,64}$/.test(id)) {
      throw new Error('Invalid FHIR resource type or id');
    }
    return this.request<T>(`${resourceType}/${id}`);
  }

  search<T extends FhirBundle = FhirBundle>(resourceType: string, parameters: URLSearchParams): Promise<T> {
    if (!/^[A-Z][A-Za-z]+$/.test(resourceType)) throw new Error('Invalid FHIR resource type');
    return this.request<T>(`${resourceType}?${parameters.toString()}`);
  }

  transaction(bundle: FhirBundle): Promise<FhirBundle> {
    if (bundle.type !== 'transaction') throw new Error('FHIR transaction requires Bundle.type=transaction');
    return this.request<FhirBundle>('', { method: 'POST', body: JSON.stringify(bundle) });
  }
}

export const fhirClientFromEnvironment = (): FhirR4Client | null => {
  const configuredBaseUrl = process.env.FHIR_UPSTREAM_BASE_URL?.trim();
  if (!configuredBaseUrl) return null;
  const mode = process.env.FHIR_UPSTREAM_AUTH_MODE?.trim() || 'smart-backend';
  let authentication: FhirClientAuthentication;

  if (mode === 'bearer') {
    const token = process.env.FHIR_UPSTREAM_BEARER_TOKEN?.trim();
    if (!token) throw new Error('FHIR_UPSTREAM_BEARER_TOKEN is required for bearer authentication');
    authentication = { type: 'bearer', token };
  } else if (mode === 'smart-backend') {
    const clientId = process.env.FHIR_UPSTREAM_SMART_CLIENT_ID?.trim();
    const privateKey = privateKeyFromEnvironment();
    if (!clientId || !privateKey) {
      throw new Error('FHIR_UPSTREAM_SMART_CLIENT_ID and a SMART private key are required');
    }
    authentication = {
      type: 'smart-backend',
      clientId,
      privateKey,
      keyId: process.env.FHIR_UPSTREAM_SMART_KEY_ID?.trim(),
      tokenEndpoint: process.env.FHIR_UPSTREAM_SMART_TOKEN_URL?.trim(),
      scopes: (
        process.env.FHIR_UPSTREAM_SMART_SCOPES ||
        'system/Patient.rs system/MedicationRequest.rs system/MedicationStatement.rs system/Medication.rs'
      )
        .split(/\s+/)
        .filter(Boolean),
      algorithm: process.env.FHIR_UPSTREAM_SMART_ALGORITHM === 'ES384' ? 'ES384' : 'RS384',
    };
  } else if (mode === 'none') {
    authentication = { type: 'none' };
  } else {
    throw new Error(`Unsupported FHIR_UPSTREAM_AUTH_MODE: ${mode}`);
  }

  return new FhirR4Client({ baseUrl: configuredBaseUrl, authentication });
};
