import { touches } from "./operations.mjs";
const rank = { Critical: 3, High: 2, Routine: 1 };
export async function diversion(trip, reports, fetchRoad) {
  const pending = trip.stops
    .map((s, i) => i)
    .filter((i) => trip.stops[i].rows.some((r) => !r.done));
  if (!pending.length)
    return { message: "All deliveries recorded.", order: [], legs: [] };
  const priority = (i) =>
    Math.max(
      0,
      ...reports.filter((r) => r.stop === i).map((r) => rank[r.severity]),
    );
  const blocks = reports.filter((r) => r.block).map((r) => r.block);
  if (reports.some((r) => r.kind === "Road blockage" && !r.block))
    throw Error(
      "Blocked road needs exact coordinates. Add a location in Emergencies.",
    );
  const start = trip.location?.point || trip.legs[pending[0]][0];
  const order = [...pending].sort((a, b) => priority(b) - priority(a));
  const routes = new Map();
  async function leg(from, i) {
    const to = trip.stops[i].point;
    const pair = [from, to].map(([lat, lon]) => lon + "," + lat).join(";");
    if (!routes.has(pair)) {
      const response = await fetchRoad(
        "https://router.project-osrm.org/route/v1/driving/" +
          pair +
          "?alternatives=true&overview=full&geometries=geojson&radiuses=1000;1000",
      );
      const candidates = (response.routes || [])
        .map((r) => r.geometry.coordinates.map(([x, y]) => [y, x]))
        .filter(
          (line) =>
            line.length > 1 && !blocks.some((p) => touches(line, p, 150)),
        );
      routes.set(pair, candidates);
    }
    return routes.get(pair);
  }
  // Try the highest priority stop first. Backtrack if an approach is blocked.
  let attempts = 0;
  async function visit(from, left, path) {
    if (!left.length) return path;
    for (const i of left) {
      if (
        ++attempts > Math.max(100, order.length * 5) ||
        routes.size > Math.max(16, order.length * 2)
      )
        return null;
      const options = await leg(from, i);
      if (!options.length) continue;
      const chooseAlternate =
        !blocks.length && priority(i) > 0 && options.length > 1;
      const result = await visit(
        trip.stops[i].point,
        left.filter((j) => j !== i),
        [
          ...path,
          {
            i,
            line: options[chooseAlternate ? 1 : 0],
            alternate: chooseAlternate,
          },
        ],
      );
      if (result) return result;
    }
    return null;
  }
  const path = await visit(start, order, []);
  if (!path)
    throw Error(
      "No complete route found outside the exclusion. All pending villages are retained. Review access.",
    );
  const changed = path.some((p, j) => p.i !== pending[j] || p.alternate);
  if (!blocks.length && !changed)
    throw Error(
      "No distinct alternative returned. Review the route or provide the blocked road coordinates.",
    );
  return {
    order: path.map((p) => p.i),
    legs: path.map((p) => p.line),
    message: blocks.length
      ? "Reassigned outside the reported 150 m exclusion zones."
      : "Reassigned by urgency. No exclusion zone supplied.",
    start,
  };
}
