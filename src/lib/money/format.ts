/** Formats integer paise in Indian grouping: 123456700n -> "₹12,34,567". */
export function formatINR(paise: bigint): string {
  const negative = paise < 0n;
  const abs = negative ? -paise : paise;
  const rupees = (abs / 100n).toString();
  const rest = abs % 100n;

  const lastThree = rupees.slice(-3);
  const head = rupees.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  const grouped = head ? `${head},${lastThree}` : lastThree;
  const decimals = rest === 0n ? "" : `.${rest.toString().padStart(2, "0")}`;
  return `${negative ? "-" : ""}₹${grouped}${decimals}`;
}

/** For tight spaces, whole rupees and no sign: "2,450", then "1.2L" and "3.4Cr". Rounds half up. */
export function formatShort(paise: bigint): string {
  const rupees = (paise + 50n) / 100n;
  if (rupees < 1_00_000n) return formatINR(rupees * 100n).slice(1);
  const [unit, name] = rupees < 99_95_000n ? [1_00_000n, "L"] : [1_00_00_000n, "Cr"];
  const tenths = (rupees * 20n + unit) / (2n * unit);
  return `${tenths / 10n}${tenths % 10n ? `.${tenths % 10n}` : ""}${name}`;
}
