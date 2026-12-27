export type FhirPrimitive = boolean | number | string | null;

export type FhirJson = FhirPrimitive | FhirJson[] | { [key: string]: FhirJson | undefined };

export interface FhirResource extends Record<string, unknown> {
  resourceType: string;
  id?: string;
}

export interface FhirBundleEntry {
  fullUrl?: string;
  resource?: FhirResource;
  search?: { mode: 'include' | 'match' | 'outcome' };
  request?: {
    method: 'DELETE' | 'GET' | 'HEAD' | 'PATCH' | 'POST' | 'PUT';
    url: string;
    ifNoneExist?: string;
    ifMatch?: string;
  };
  response?: {
    status: string;
    location?: string;
    etag?: string;
    lastModified?: string;
  };
}

export interface FhirBundle extends FhirResource {
  resourceType: 'Bundle';
  type:
    | 'batch'
    | 'batch-response'
    | 'collection'
    | 'document'
    | 'history'
    | 'message'
    | 'searchset'
    | 'transaction'
    | 'transaction-response';
  total?: number;
  link?: Array<{ relation: string; url: string }>;
  entry?: FhirBundleEntry[];
}

export type DetectionEventLike = {
  _id?: unknown;
  id?: unknown;
  runId: string;
  type: string;
  trigger?: string;
  status: string;
  patient: unknown;
  device: unknown;
  organization?: unknown;
  startedAt: Date | string;
  endedAt: Date | string;
  localConfidence?: number | null;
  aiConfidence?: number | null;
  summary?: string;
  aiUsage?: Record<string, unknown> | null;
  feedback?: {
    rating?: string;
    note?: string;
    updatedAt?: Date | string;
    updatedBy?: string;
  } | null;
  createdAt?: Date | string;
  updatedAt?: Date | string;
};
