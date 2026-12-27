import type { Request } from 'express';

// Named parameters on these routes are single segments. Express 5 also
// supports wildcard parameters, which would produce arrays.
export type RouteRequest = Request<Record<string, string>>;
