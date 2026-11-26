import type { QueryParameters } from './queryTypes';

function isParameterMap(value: unknown): value is QueryParameters {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Validate ordinary JSON values before submission; never round a large integer. */
export function parseParameters(text: string): QueryParameters {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.trim() || '{}', (_key, value: unknown) => {
      if (typeof value === 'number' && (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))) {
        throw new RangeError('Parameter numbers must be finite, and integers must be within JavaScript’s safe range (±9007199254740991). Use a Cypher literal for a larger integer.');
      }
      return value;
    });
  } catch (error) {
    if (error instanceof RangeError) throw error;
    throw new Error('Parameters must be a valid JSON object.', { cause: error });
  }
  if (!isParameterMap(parsed)) throw new Error('Parameters must be a JSON object, such as {"name":"Alice"}.');
  return parsed;
}
