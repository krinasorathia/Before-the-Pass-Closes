import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { setupRoles } from "../roles.mjs";
test("role sessions, settings isolation and account control", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE trip_archive(id INTEGER,title TEXT)");
  const team = setupRoles(
    db,
    () => ({
      state: { catalog: [], villages: [{ id: "Prini", name: "Prini" }] },
      revision: 0,
    }),
    {},
  );
  const login = (role, password) =>
    team.handle("/api/login", { role, password });
  const admin = login("admin", "Admin24");
  const driver = login("driver", "Drive24");
  const req = { headers: { authorization: "Bearer " + driver.token } };
  assert.equal(team.authorize(req, "/api/team"), "driver");
  assert.throws(() => team.authorize(req, "/api/workspace"));
  const update = (role, body) => team.handle("/api/team", body, req, role);
  update(driver.role, { action: "settings", name: "Sam", refresh: 5 });
  assert.equal(update(driver.role, {}).preferences.name, "Sam");
  assert.equal(update(admin.role, {}).preferences.name, undefined);
  update(admin.role, { action: "access", target: "driver", enable: false });
  assert.throws(() => team.authorize(req, "/api/team"));
  assert.throws(() => login("driver", "Drive24"));
  db.close();
});

test("representative confirms a parked trip once and only the driver or Admin can send GPS", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE trip_archive(id INTEGER,title TEXT);CREATE TABLE workspace(id INTEGER PRIMARY KEY,rev INTEGER,body TEXT);CREATE TABLE changes(time TEXT,action TEXT,manifest TEXT,detail TEXT)",
  );
  const state = {
    catalog: [{ id: "food", name: "Food", pack: 4 }],
    villages: [{ id: "A", name: "A", reports: { food: [1, 4] } }],
  };
  db.prepare("INSERT INTO workspace VALUES(1,0,?)").run(JSON.stringify(state));
  const read = () => {
    const r = db.prepare("SELECT * FROM workspace").get();
    return { state: JSON.parse(r.body), revision: r.rev };
  };
  const team = setupRoles(db, read, {
    pass: {
      name: "Pass",
      legs: [
        [
          [32, 77],
          [32, 78],
        ],
      ],
    },
  });
  db.exec("UPDATE village_access SET village='A' WHERE username='village'");
  const manifest = {
    id: "T",
    stops: ["A"],
    receipts: {},
    plan: { rows: [{ key: "A-food", village: "A", item: "food", packs: 3 }] },
  };
  db.prepare("INSERT INTO activeTrips VALUES(?,?)").run(
    "T",
    JSON.stringify({ manifest, road: "pass" }),
  );
  const send = (role, body) => team.handle("/api/team", body, {}, role);
  const request = {
    action: "confirm-delivery",
    id: "T",
    index: 0,
    reference: "T-1",
    entries: { "A-food": { count: 2 } },
  };
  for (const role of ["driver", "dispatcher"])
    assert.throws(() => send(role, request));
  assert.throws(() => send("village", { ...request, reference: "wrong" }));
  send("village", request);
  assert.throws(() => send("village", request));
  assert.equal(read().state.villages[0].reports.food[0], 9);
  assert.equal(read().revision, 1);
  const gps = { action: "position", id: "T", point: [32, 77] };
  assert.throws(() => send("dispatcher", gps));
  send("dispatcher", {
    action: "assign-driver",
    id: "T",
    version: 0,
    driver: "driver",
  });
  send("driver", gps);
  send("admin", gps);
  db.close();
});
test("dispatcher acknowledges, resolves and reopens a village emergency with audit history", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE trip_archive(id INTEGER,title TEXT)");
  const team = setupRoles(
    db,
    () => ({
      state: { catalog: [], villages: [{ id: "Prini", name: "Prini" }] },
      revision: 0,
    }),
    {},
  );
  const report = team.handle(
    "/api/team",
    {
      action: "incident",
      kind: "Road blockage",
      place: "Prini",
      details: "Snow on road",
      severity: "High",
    },
    {},
    "village",
  ).incidents[0];
  const respond = (role, previous) =>
    team.handle(
      "/api/team",
      {
        action: "respond",
        incident: report.id,
        previous,
        note: "Team updated",
      },
      {},
      role,
    ).incidents[0];
  assert.throws(() => respond("driver", "Open"));
  assert.equal(respond("dispatcher", "Open").status, "Acknowledged");
  assert.throws(() => respond("dispatcher", "Open"));
  assert.equal(respond("dispatcher", "Acknowledged").status, "Resolved");
  const reopened = respond("admin", "Resolved");
  assert.equal(reopened.status, "Open");
  assert.equal(reopened.history.length, 3);
  db.close();
});
