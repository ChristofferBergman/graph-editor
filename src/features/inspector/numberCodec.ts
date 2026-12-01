export function parseFiniteNumber(text: string): number {
  const trimmed = text.trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed) || !Number.isFinite(Number(trimmed))) throw new Error('Enter a finite floating-point number.');
  return Number(trimmed);
}
