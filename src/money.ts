/** "€1.234,50" */
export function fmtEuro(v: number): string {
  return `€${v.toLocaleString("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
