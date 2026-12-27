import { Readable } from "node:stream";
import type { NextFunction, Request, RequestHandler, Response } from "express";

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status = 500,
    readonly code?: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function asyncHandler(
  handler: (
    request: Request,
    response: Response,
    next: NextFunction,
  ) => Promise<void>,
): RequestHandler {
  return (request, response, next) => {
    void handler(request, response, next).catch(next);
  };
}

export async function readRequestBuffer(
  request: Request,
  maximumBytes = Number.POSITIVE_INFINITY,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const value of request) {
    const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value);
    size += chunk.length;
    if (size > maximumBytes) {
      throw new HttpError("Request body is too large", 413, "PayloadTooLarge");
    }
    chunks.push(chunk);
  }

  return Buffer.concat(chunks, size);
}

export async function readRequestText(
  request: Request,
  maximumBytes = Number.POSITIVE_INFINITY,
): Promise<string> {
  return (await readRequestBuffer(request, maximumBytes)).toString("utf8");
}

export async function readJsonBody<T = unknown>(request: Request): Promise<T> {
  const body = await readRequestText(request);
  return JSON.parse(body) as T;
}

export function requestOrigin(request: Request): string {
  const forwardedProtocol = request.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProtocol || request.protocol || "http";
  const forwardedHost = request.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.get("host") || "localhost";
  return `${protocol}://${host}`;
}

export function copyUpstreamHeaders(
  upstream: globalThis.Response,
  response: Response,
): void {
  const excluded = new Set(["connection", "transfer-encoding"]);
  upstream.headers.forEach((value, name) => {
    if (!excluded.has(name.toLowerCase())) response.setHeader(name, value);
  });

  const getSetCookie = (upstream.headers as Headers & {
    getSetCookie?: () => string[];
  }).getSetCookie;
  if (getSetCookie) {
    const cookies = getSetCookie.call(upstream.headers);
    if (cookies.length) response.setHeader("set-cookie", cookies);
  }
}

export async function streamUpstreamResponse(
  upstream: globalThis.Response,
  response: Response,
  headOnly = false,
): Promise<void> {
  response.status(upstream.status);
  copyUpstreamHeaders(upstream, response);
  if (headOnly || !upstream.body) {
    response.end();
    return;
  }

  await new Promise<void>((resolve, reject) => {
    const stream = Readable.fromWeb(upstream.body as never);
    stream.once("error", reject);
    response.once("error", reject);
    response.once("finish", resolve);
    stream.pipe(response);
  });
}

export function contentLength(request: Request): number | null {
  const header = request.get("content-length");
  if (!header) return null;
  const parsed = Number(header);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}
