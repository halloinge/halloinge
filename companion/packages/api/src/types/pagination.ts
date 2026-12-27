import type { HydratedDocument, Model } from 'mongoose';

// Static installed only on schemas using the shared paginate plugin.
export interface PaginatedModel<T> extends Model<T> {
  paginate(
    filter: Record<string, unknown>,
    options: Record<string, unknown>
  ): Promise<{
    results: HydratedDocument<T>[];
    page: number;
    limit: number;
    totalPages: number;
    totalResults: number;
  }>;
}
