import test from "node:test";
import assert from "node:assert/strict";
import { diversion } from "../diversion.mjs";
import { setupRoles } from "../roles.mjs";
import { DatabaseSync } from "node:sqlite";
const legs = [
  [
    [30, 78],
    [30, 78.02],
  ],
  [
    [30, 78.02],
    [30, 78.04],
  ],
];
const trip = {
  legs,
  stops: legs.map((l) => ({ point: l[1], rows: [{ done: false }] })),
};
const block = {
  stop: 0,
  kind: "Road blockage",
  block: [30, 78.01],
  severity: "High",
};
async function mockRoad(url) {
  const [a, b] = url
    .split("/driving/")[1]
    .split("?")[0]
    .split(";")
    .map((p) => p.split(",").map(Number));
  return {
    routes: [
      [a, b],
      [a, [78.01, 30.01], b],
    ].map((coordinates) => ({ geometry: { coordinates } })),
  };
}
test("detour avoids the closure and keeps the affected village", async () => {
  const result = await diversion(trip, [block], mockRoad);
  assert.deepEqual(result.order, [0, 1]);
  assert.deepEqual(result.legs[0][1], [30.01, 78.01]);
});
test("critical goes before high and the latest GPS is used", async () => {
  const location = { point: [30, 78.001] };
  const result = await diversion(
    { ...trip, location },
    [
      { stop: 0, severity: "High" },
      { stop: 1, severity: "Critical" },
    ],
    mockRoad,
  );
  assert.deepEqual(result.order, [1, 0]);
  assert.deepEqual(result.legs[0][0], location.point);
});
test("no complete route and missing closure coordinates require review", async () => {
  await assert.rejects(
    diversion(trip, [block], async (url) => ({
      routes: (await mockRoad(url)).routes.slice(0, 1),
    })),
    /No complete/,
  );
  await assert.rejects(
    diversion(trip, [{ ...block, block: null }], mockRoad),
    /coordinates/,
  );
});
for (const role of ["driver", "village", "dispatcher"]) {
  test(
    role + " report updates driver assignment and preserves receipt order",
    async () => {
      const db = new DatabaseSync(":memory:");
      db.exec("CREATE TABLE trip_archive(id INTEGER,title TEXT)");
      const state = {
        road: "pass",
        villages: [
          { id: "A", name: "A" },
          { id: "B", name: "B" },
        ],
        catalog: [{ id: "food", name: "Food" }],
        manifest: {
          id: "T",
          stops: ["A", "B"],
          receipts: {},
          plan: {
            rows: ["A", "B"].map((village) => ({
              key: village,
              village,
              item: "food",
              packs: 2,
            })),
          },
        },
      };
      const team = setupRoles(
        db,
        () => ({ state, revision: 0 }),
        { pass: { legs, name: "Pass" } },
        mockRoad,
      );
      db.exec("UPDATE village_access SET village='B' WHERE username='village'");
      const send = (role, body = {}) =>
        team.handle("/api/team", body, {}, role);
      send("dispatcher", {
        action: "assign-driver",
        id: "T",
        version: 0,
        driver: "driver",
      });
      const report = send(role, {
        action: "incident",
        id: "T",
        stop: 1,
        kind: "SOS",
        severity: "Critical",
        place: "B",
        details: "Alternate access needed",
      }).incidents[0];
      await new Promise((resolve) => setImmediate(resolve));
      const t = send("driver").trips[0];
      assert.deepEqual(t.assignment.order, [1, 0]);
      assert.deepEqual(
        t.stops.map((s) => s.name),
        ["A", "B"],
      );
      send("dispatcher", {
        action: "retry-route",
        incident: report.id,
        severity: "High",
      });
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(send("driver").incidents[0].severity, "High");
      db.close();
    },
  );
}
test("dispatcher registration needs approval and credentials stay private", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE trip_archive(id INTEGER,title TEXT)");
  const team = setupRoles(
    db,
    () => ({ state: { catalog: [], villages: [] }, revision: 0 }),
    {},
  );
  const payload = {
    name: "Test user",
    email: "test@example.org",
    role: "dispatcher",
    username: "testuser",
    password: "demo-pass",
  };
  assert.equal(team.handle("/api/register", payload).pending, true);
  assert.throws(() => team.handle("/api/register", payload));
  const login = () =>
    team.handle("/api/login", { role: "testuser", password: "demo-pass" });
  assert.throws(login);
  const member = team.handle(
    "/api/team",
    { action: "member", username: "testuser", enable: true },
    {},
    "admin",
  ).members[0];
  assert.equal(member.email, payload.email);
  assert.equal(member.hash, undefined);
  const req = { headers: { authorization: "Bearer " + login().token } };
  assert.equal(team.authorize(req, "/api/team"), "dispatcher");
  assert.deepEqual(team.handle("/api/team", {}, req, "dispatcher").members, []);
  team.handle(
    "/api/team",
    { action: "member", username: "testuser", enable: false },
    {},
    "admin",
  );
  assert.throws(() => team.authorize(req, "/api/team"));
  db.close();
});
