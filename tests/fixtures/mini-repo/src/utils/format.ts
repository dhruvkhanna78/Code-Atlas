export function formatCurrency(amount: number): string {
  return "$" + amount.toFixed(2);
}

export function formatDate(iso: string): string {
  return iso.slice(0, 10);
}
