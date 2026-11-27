import type { QueryParameters } from './queryTypes';
import type { QueryResult } from 'neo4j-driver';

export interface MutationTransaction { run(text: string, parameters?: QueryParameters): PromiseLike<Pick<QueryResult, 'records'>> }
export interface MutationResult<T> { value: T; cleanupFailed: boolean }
export class MutationFailure extends Error {
  constructor(message: string, readonly outcome: 'rejected' | 'unknown', readonly code?: string, readonly candidate?: unknown) { super(message); }
}
export function errorCode(error: unknown): string | undefined {
  return error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : undefined;
}
export function errorMessage(error: unknown) { return error instanceof Error ? error.message : 'The operation could not be completed.'; }
