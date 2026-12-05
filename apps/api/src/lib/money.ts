export function rupiah(value: number): string {
  return `Rp ${Math.round(value).toLocaleString('id-ID')}`;
}

export function parseMoney(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error('Money must be a non-negative integer (whole IDR)');
  }
  return value;
}
