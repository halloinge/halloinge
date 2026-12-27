// The shared 1.229.x package ships JavaScript and source, but no declarations.
// Describe only the exports consumed here. Its own ambient mongoose stub would
// otherwise replace the real model types for the whole application.
declare module '@internetderdinge/api' {
  import type { ErrorRequestHandler, RequestHandler, Router } from 'express';
  import type { WebsocketRequestHandler } from 'express-ws';
  import type { ConnectOptions, Model, Schema, Types } from 'mongoose';
  import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
  import type { z } from 'zod';

  export class ApiError extends Error {
    constructor(statusCode: number, message: string, isOperational?: boolean, stack?: string, raw?: unknown);
    statusCode: number;
    isOperational: boolean;
    raw: unknown;
  }
  export const config: { env: string; port: number; mongoose: { url: string; options: ConnectOptions } };
  export const logger: Pick<Console, 'info' | 'warn' | 'error'>;
  export const morgan: { successHandler: RequestHandler; errorHandler: RequestHandler };
  export const errorHandler: ErrorRequestHandler;
  export const errorConverter: ErrorRequestHandler;
  export function initI18n(options: { generatedPath: string }): void;
  export function initDeviceList(options: { list: unknown }): void;
  type RouteHandler = RequestHandler<Record<string, string>>;
  export function catchAsync(handler: RouteHandler): RouteHandler;
  export function pick<T extends object, K extends keyof T>(source: T, keys: K[]): Partial<Pick<T, K>>;
  export function auth(...rights: string[]): RequestHandler;
  export function isAdmin(auth: unknown): boolean;
  export const authLimiter: RequestHandler;
  export const validateAdmin: RequestHandler;
  export const validateAiRole: RequestHandler;
  export const validateCurrentUser: RequestHandler;
  export const validateDevice: RequestHandler;
  export const validateOrganization: RequestHandler;
  export const validateOrganizationDelete: RequestHandler;
  export const validateOrganizationUpdate: RequestHandler;
  export const validateQueryOrganization: RequestHandler;
  export const validateBodyOrganization: RequestHandler;
  export function validateZod(schema: Record<string, z.ZodType>): RequestHandler;

  export type RouteSpec = {
    method: 'get' | 'post' | 'put' | 'patch' | 'delete' | 'options' | 'head';
    path: string;
    handler: RouteHandler;
    summary: string;
    description?: string;
    privateDocs?: boolean;
    validate?: RouteHandler[];
    validateWithRequestSchema?: RouteHandler[];
    requestSchema?: Partial<Record<string, z.ZodType>>;
    requestBody?: { required?: boolean; content: Record<string, { schema: z.ZodType }> };
    responseSchema?: z.ZodType;
  };
  export function buildRouterAndDocs(router: Router, specs: RouteSpec[], basePath?: string, tags?: string[]): void;
  export const registry: OpenAPIRegistry;
  export const userRouteSpecs: RouteSpec[];
  export const accountsRoute: Router;
  export function createDevicesRoute(options?: {
    routeSpecs?: (specs: RouteSpec[]) => RouteSpec[];
    includeInDocs?: (spec: RouteSpec) => boolean;
  }): Router;
  export const iotdeviceRoute: Router;
  export const organizationsRoute: Router;
  export const tokensRoute: Router;
  export const createUserBodyShape: z.ZodRawShape;
  export const updateUserBodyShape: z.ZodRawShape;
  export const zObjectId: z.ZodString;
  export function objectId(): z.ZodString;
  export const zPagination: { query: z.ZodObject };
  export function zGet(key: string): { params: z.ZodObject };
  export const zUpdate: typeof zGet;
  export const zDelete: typeof zGet;
  export function zPatchBody<T extends z.ZodRawShape>(shape: T): z.ZodObject<T>;
  export function extendUserSchema(fields: Record<string, unknown>): void;
  export function setCreateOrganizationOwnerUserHook(hook: () => Record<string, unknown>): void;
  export function toJSON(schema: Schema, timestamps?: boolean): void;
  export function paginate(schema: Schema): void;

  type Id = string | Types.ObjectId;
  type AccountUser = {
    id: string;
    _id: Types.ObjectId;
    organization: Id;
    owner?: string;
    category?: string;
    status?: string;
    role?: string;
    meta?: Record<string, unknown>;
  };
  type PairedDevice = {
    id: string;
    _id: Types.ObjectId;
    organization: Id;
    patient?: Id | null;
    deviceId: string;
    kind: string;
    meta?: Record<string, unknown>;
  };
  export const Device: Model<PairedDevice>;
  export const User: Model<AccountUser>;
  export const Organization: Model<{ name: string; kind: string }>;
  export const usersService: {
    getById(id: Id): Promise<AccountUser | null>;
    getUserByOwner(owner: string, organization: Id): Promise<AccountUser | null>;
    getUsersByOrganization(organization: Id): Promise<AccountUser[]>;
    setBuildInviteEmailHook(hook: (params: { lng: string }) => Record<string, unknown>): void;
  };
  export const devicesService: {
    getById(id: Id): Promise<PairedDevice | null>;
    getDeviceByDeviceId(id: string): Promise<PairedDevice | null>;
    getByIdWithIoT(id: Id): Promise<PairedDevice | null>;
    createDevice(data: Record<string, unknown>): Promise<PairedDevice>;
    deleteById(id: Id, removeHardware?: boolean): Promise<unknown>;
    queryDevicesByUser(
      filter: Record<string, unknown>,
      options: Record<string, unknown>
    ): Promise<{ results: PairedDevice[] }>;
  };
  export const iotDevicesService: {
    liveEventsWs: WebsocketRequestHandler;
    ledLightHint(id: string, payload: unknown): Promise<unknown>;
  };
}
