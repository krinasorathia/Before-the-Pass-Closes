import test from "node:test";
import assert from "node:assert/strict";
import mission from "../mission.js";
import { touches } from "../operations.mjs";
import { handler } from "../aws/api.mjs";
import planner from "../planner.js";
test("incident exclusion detects crossing between geometry vertices", () => {
  const road = [
    [30, 78],
    [30.01, 78],
  ];
  assert.equal(touches(road, [30.005, 78], 150), true);
  assert.equal(touches(road, [30.005, 78.01], 150), false);
});
test("fleet respects both limits and accounts for unassigned stock", () => {
  const result = mission.splitFleet(
    [{ item: "a", village: "x", packs: 9 }],
    { a: { kg: 3, litres: 5 } },
    [
      { kg: 6, litres: 100 },
      { kg: 100, litres: 15 },
    ],
  );
  assert.deepEqual(
    result.vehicles.map((v) => v.loads[0].packs),
    [2, 3],
  );
  assert.equal(result.pending[0].packs, 4);
});
test("priority and snow warning concentrate on reported needs", () => {
  assert.equal(
    mission.scoreCamp(
      { people: 100, support: 40, isolated: true, urgent: true },
      [{ stock: 0, use: 10 }],
      3,
    ),
    85,
  );
  assert.equal(
    mission.exposure({ snow: 4, temp: -1, wind: 20, visibility: 1500 }).level,
    "High",
  );
});
test("API Gateway planner matches local dispatch calculations", async () => {
  const r = await handler({
    requestContext: { http: {} },
    body: JSON.stringify(planner.seed),
  });
  assert.deepEqual(JSON.parse(r.body), planner.planTrip(planner.seed));
});
