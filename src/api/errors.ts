import type { SerializedError } from '@reduxjs/toolkit';
import type { FetchBaseQueryError } from '@reduxjs/toolkit/query/react';
import type { SaveOutcome } from '../lib/autosave';

/* A failed request: in the server's words, in codes, and as what it means for a sheet. */

/** What a failed request gives a component. */
export type AnyError = FetchBaseQueryError | SerializedError | undefined;

/** The body of every error response of the API. */
interface ApiErrorBody {
  error?: { code?: string; message?: string; details?: { path: string; message: string }[] };
}

function errorCode(error: AnyError): string | undefined {
  if (!error || !('status' in error)) return undefined;
  return (error.data as ApiErrorBody | undefined)?.error?.code;
}

export function errorStatus(error: AnyError): number | undefined {
  return error && 'status' in error && typeof error.status === 'number' ? error.status : undefined;
}

/**
 * The server's own message, or a plain explanation of a network failure. A 429 keeps the server's
 * words too: they say which limit was hit and how long to wait ("Wait 12 s and try again.").
 */
export function errorMessage(error: AnyError): string {
  if (!error) return '';
  if ('status' in error) {
    const message = (error.data as ApiErrorBody | undefined)?.error?.message;
    if (message) return message;
    if (error.status === 429) return 'Too many tries in a row. Wait a minute and try again.';
    if (error.status === 'FETCH_ERROR') return 'No connection to ZDUNO. Check the internet and try again.';
  }
  return 'Something went wrong. Try again.';
}

/** The server's word on one field of a refused form (400 validation_error), such as the name. */
export function fieldError(error: AnyError, path: string): string | undefined {
  if (errorStatus(error) !== 400 || !error || !('status' in error)) return undefined;
  return (error.data as ApiErrorBody | undefined)?.error?.details?.find((detail) => detail.path === path)
    ?.message;
}

/** A request that failed on the way, not one the server answered: worth trying again later. */
export const lostConnection = (error: AnyError) =>
  Boolean(error && 'status' in error && (error.status === 'FETCH_ERROR' || error.status === 'TIMEOUT_ERROR'));

/** Like errorMessage, for requests about one answer sheet: the participant knows it as a sheet. */
export function sheetErrorMessage(error: AnyError): string {
  const status = errorStatus(error);
  if (status === 404)
    return 'This sheet is no longer available. Enter the quiz code again to start a new sheet.';
  if (status === 410) return 'The organizer closed this quiz. The sheet takes no more answers.';
  if (errorCode(error) === 'attempt_finished') return 'This sheet is already handed in.';
  return errorMessage(error);
}

/**
 * The answer was recorded, but its reply was lost: marking again is refused as already answered.
 * That is a marked answer, not an error; the sheet is re-read to show it.
 */
export const alreadyMarked = (error: AnyError) =>
  errorStatus(error) === 409 && errorCode(error) === 'already_answered';

/**
 * How a save or clear in the modes that save as you go went, for the sheet's saver. Clearing an
 * answer the server does not hold is a 204 anyway; a clear refused with 404 (no such question or
 * sheet) leaves nothing saved either, so it counts as done, and the sheet is re-read all the same
 * (rereadAfter) in case it is the sheet that is gone.
 */
export function saveOutcome(error: AnyError, clearing: boolean): SaveOutcome {
  if (!error) return { kind: 'saved' };
  const status = errorStatus(error);
  if (clearing && status === 404) return { kind: 'saved' };
  const message = sheetErrorMessage(error);
  if (status === 400) return { kind: 'refused', message };
  if (status === 429) return { kind: 'failed', message, failure: 'limit' };
  if (lostConnection(error)) return { kind: 'failed', message, failure: 'network' };
  if (status === undefined || status === 408 || status >= 500)
    return { kind: 'failed', message, failure: 'server' };
  // Time up, handed in, closed, gone, not this device's sheet: the sheet takes no more answers.
  return { kind: 'stopped', message };
}
