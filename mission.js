function scoreCamp(profile, rows, days) {
  const known = rows.filter((r) => !r.unknown);
  const unmet = known.filter(
    (r) => r.stock < r.use * (r.mode === "target" ? 1 : days),
  ).length;
  const shortage = known.length ? Math.round((50 * unmet) / known.length) : 0;
  const vulnerable = profile.people
    ? Math.min(25, Math.round((25 * profile.support) / profile.people))
    : 0;
  return (
    shortage +
    vulnerable +
    (profile.isolated ? 15 : 0) +
    (profile.urgent ? 10 : 0)
  );
}
function splitFleet(rows, items, fleet) {
  const vehicles = fleet.map((v) => ({
    ...v,
    weight: 0,
    volume: 0,
    loads: [],
  }));
  const pending = [];
  for (const row of rows.filter((r) => r.packs)) {
    let remaining = row.packs;
    const p = items[row.item];
    const ordered = [...vehicles].sort(
      (a, b) =>
        Number(b.loads.some((l) => l.stop === row.village)) -
        Number(a.loads.some((l) => l.stop === row.village)),
    );
    for (const truck of ordered) {
      const packs = Math.min(
        remaining,
        Math.floor((truck.kg - truck.weight) / p.kg),
        Math.floor((truck.litres - truck.volume) / p.litres),
      );
      if (packs <= 0) continue;
      truck.loads.push({ stop: row.village, item: p.name, packs });
      truck.weight += packs * p.kg;
      truck.volume += packs * p.litres;
      remaining -= packs;
      if (!remaining) break;
    }
    if (remaining) pending.push({ ...row, packs: remaining });
  }
  return { vehicles, pending };
}
function exposure({ snow, wind, visibility, temp }) {
  const flags = [];
  if (snow >= 2) flags.push("Snow ≥ 2 cm");
  if (wind >= 40) flags.push("Wind ≥ 40 km/h");
  if (visibility < 1000) flags.push("Visibility below 1 km");
  if (temp <= 0) flags.push("Freezing conditions");
  return {
    flags,
    level: flags.length >= 2 ? "High" : flags.length ? "Elevated" : "Low",
  };
}
if (typeof module !== "undefined")
  module.exports = { scoreCamp, splitFleet, exposure };
