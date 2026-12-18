const balanceNumberFormat = new Intl.NumberFormat("es-AR", {
  maximumFractionDigits: 2,
});

/** Format display values without changing the precision of balance calculations. */
export function formatBalanceAmount(value: number): string {
  return balanceNumberFormat.format(Object.is(value, -0) ? 0 : value);
}
