export interface PaginationParams {
  page: number;
  limit: number;
  skip: number;
}

export function parsePagination(
  query: { page?: unknown; limit?: unknown },
  defaults: { defaultLimit?: number; maxLimit?: number } = {}
): PaginationParams {
  const defaultLimit = defaults.defaultLimit ?? 10;
  const maxLimit = defaults.maxLimit ?? 100;

  const rawPage = typeof query.page === 'string' ? parseInt(query.page, 10) : Number(query.page);
  const rawLimit = typeof query.limit === 'string' ? parseInt(query.limit, 10) : Number(query.limit);

  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit >= 1
      ? Math.min(Math.floor(rawLimit), maxLimit)
      : defaultLimit;

  return { page, limit, skip: (page - 1) * limit };
}
