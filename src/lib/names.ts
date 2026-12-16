/** "Aarav Mehta" → "Aarav M.": enough to recognise someone, not enough to look them up. */
export function shortName(name: string) {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]!.toUpperCase()}.` : first!;
}
