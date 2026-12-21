export function isPositive(n: number): boolean {
  return n > 0;
}

export function requireNonEmpty(value: string): string {
  if (!value.trim()) throw new Error("empty");
  return value.trim();
}
