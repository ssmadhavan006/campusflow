import { getAxiosErrorInfo } from '../services/api';

export function getErrorMessage(error: unknown, fallback: string): string {
  const axiosInfo = getAxiosErrorInfo(error);
  const data = axiosInfo?.data;
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    const details = data.errors.map((e) => `${e.field}: ${e.message}`).join(', ');
    return `Validation failed: ${details}`;
  }
  if (data?.message) {
    return data.message;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

export function isNotFoundError(error: unknown): boolean {
  return getAxiosErrorInfo(error)?.status === 404;
}
