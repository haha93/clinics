import { CombinedGraphQLErrors } from '@apollo/client/errors';
import type { ClinicErrorExtensions, ErrorCode } from '@clinic/contracts';

/** The first GraphQL error's extensions, when the API sent one with a known shape. */
export function clinicError(error: unknown): (ClinicErrorExtensions & { message: string }) | null {
  if (!CombinedGraphQLErrors.is(error)) return null;
  const first = error.errors[0];
  const ext = first?.extensions as Partial<ClinicErrorExtensions> | undefined;
  if (!first || !ext?.code) return null;
  return { ...(ext as ClinicErrorExtensions), message: first.message };
}

export function hasCode(error: unknown, code: ErrorCode): boolean {
  return clinicError(error)?.code === code;
}

/** A sentence for a toast when nothing more specific applies. */
export function errorMessage(error: unknown): string {
  const ce = clinicError(error);
  if (ce?.code === 'FORBIDDEN') return 'Your role is not allowed to do this.';
  if (ce?.code === 'UNAUTHENTICATED') return 'Your session has ended. Sign in again.';
  if (ce?.message && ce.code !== 'INTERNAL_SERVER_ERROR') return ce.message;
  return 'Something went wrong. Try again.';
}
