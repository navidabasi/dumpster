const landfill_PATTERN = /^landfill(?:\s(\d+))?$/i;

export function getNextlandfillName(existingNames: string[]): string {
  const normalized = existingNames.map((name) => name.trim()).filter(Boolean);
  const occupied = new Set<number>();

  for (const name of normalized) {
    const match = name.match(landfill_PATTERN);
    if (!match) continue;

    const nextIndex = match[1] ? Number.parseInt(match[1], 10) : 1;
    if (!Number.isNaN(nextIndex) && nextIndex > 0) {
      occupied.add(nextIndex);
    }
  }

  if (!occupied.has(1)) {
    return "landfill";
  }

  let counter = 2;
  while (occupied.has(counter)) {
    counter += 1;
  }

  return `landfill ${counter}`;
}
