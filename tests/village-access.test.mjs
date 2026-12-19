import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { setupRoles } from "../roles.mjs";

function setup() {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE trip_archive(id INTEGER,title TEXT);INSERT INTO trip_archive VALUES(1,'Other private record');CREATE TABLE workspace(id INTEGER PRIMARY KEY,rev INTEGER,body TEXT); CREATE TABLE changes(time TEXT,action TEXT,manifest TEXT,detail TEXT)",
  );
  const ids = ["Prini", "Jagatsukh"];
  const state = {
    manual: {},
    road: "valley",
    catalog: [{ id: "water", name: "Water", pack: 2 }],
    villages: ids.map((id) => ({ id, name: id, reports: { water: [1, 4] } })),
    manifest: {
      id: "T",
      number: "Dispatch 1",
      stops: ids,
      receipts: {},
      plan: {
        rows: ids.map((village) => ({
          village,
          key: village + "-water",
          item: "water",
          packs: 2,
        })),
      },
    },
  };
  db.prepare("INSERT INTO workspace VALUES(1,0,?)").run(JSON.stringify(state));
  const read = () => {
    const r = db.prepare("SELECT * FROM workspace").get();
    return { state: JSON.parse(r.body), revision: r.rev };
  };
  const team = setupRoles(db, read, {
    valley: {
      name: "Jagatsukh road",
      legs: [
        [
          [30, 78],
          [30.01, 78],
        ],
        [
          [30.01, 78],
          [30.02, 78],
        ],
      ],
    },
  });
  const other = structuredClone(state);
  other.manifest.stops = ["Jagatsukh"];
  other.manifest.id = "Other";
  db.prepare("INSERT INTO activeTrips VALUES(?,?)").run(
    "Other",
    JSON.stringify(other),
  );
  db.prepare("INSERT INTO tracking VALUES(?,?)").run(
    "T",
    JSON.stringify({
      location: {
        point: [30, 78],
        time: new Date().toISOString(),
        source: "Manual",
      },
      proofs: { Jagatsukh: "secret" },
      assignment: { hold: true, message: "Jagatsukh details" },
    }),
  );
  const login = (role, password = "Village24") => {
    const { token } = team.handle("/api/login", { role, password });
    const req = { headers: { authorization: "Bearer " + token } };
    return (body = {}, path = "/api/team") =>
      team.handle(path, body, req, team.authorize(req, path));
  };
  return { db, read, login, team };
}
test("one shared truck exposes only assigned stop data, scoped notices, alerts and chat", () => {
  const { login, db } = setup(),
    v = login("village"),
    j = login("demo:jagatsukh");
  j({
    action: "incident",
    kind: "SOS",
    id: "T",
    stop: 1,
    place: "Jagatsukh",
    details: "secret",
    severity: "High",
  });
  j({ action: "notice", id: "T", message: "secret" });
  const result = v();
  assert.deepEqual(
    result.villages.map((v) => v.id),
    ["Prini"],
  );
  assert.deepEqual(
    result.trips.map((t) => t.id),
    ["T"],
  );
  assert.equal(result.trips[0].stops.length, 1);
  assert.deepEqual(result.archive, []);
  assert.doesNotMatch(JSON.stringify(result), /Jagatsukh|secret|Other/);
  for (const q of [
    "ETA",
    "Show load",
    "Active incidents",
    "next stop",
    "fleet summary",
    "show Jagatsukh",
  ]) {
    const answer = v({ action: "ask", q, stop: 1 });
    assert.deepEqual(answer.stops, ["Prini"]);
    assert.doesNotMatch(JSON.stringify(answer), /Jagatsukh|secret|Other/);
  }
  assert.equal(j().incidents[0].details, "secret");
  db.close();
});
test("cross-village report, receipt, supply, emergency and notice writes fail before changes", () => {
  const { login, db, read } = setup(),
    v = login("village");
  for (const body of [
    {
      action: "report",
      village: "Jagatsukh",
      revision: 0,
      changes: [{ id: "water", stock: 1, need: 100 }],
    },
    {
      action: "request",
      village: "Jagatsukh",
      stock: 2,
      need: 4,
      item: "water",
    },
    {
      action: "confirm-delivery",
      id: "T",
      index: 1,
      reference: "T-2",
      entries: { "Jagatsukh-water": { count: 2 } },
    },
    {
      action: "incident",
      id: "T",
      stop: 1,
      kind: "SOS",
      severity: "High",
      details: "help",
      place: "other",
    },
    { action: "notice", id: "Other", message: "test" },
    {
      action: "member",
      enable: true,
      village: "Jagatsukh",
      username: "village",
    },
  ])
    assert.throws(() => v(body), { status: 403 });
  assert.throws(() => v({}, "/api/workspace"), { status: 403 });
  assert.throws(() => v({}, "/api/manifest.pdf"), { status: 403 });
  assert.equal(read().revision, 0);
  v({
    action: "report",
    village: "Prini",
    revision: 0,
    changes: [{ id: "water", stock: 1, need: 8 }],
  });
  assert.equal(read().state.villages[0].reports.water[1], 8);
  db.close();
});
test("non-first stop keeps its own QR, records shortage and loses truck position after receipt", () => {
  const { login, db, read } = setup(),
    j = login("demo:jagatsukh"),
    v = login("village");
  assert.equal(j().trips[0].stops[0].originalIndex, 1);
  j({
    action: "confirm-delivery",
    id: "T",
    index: 1,
    reference: "T-2",
    entries: { "Jagatsukh-water": { count: 1 } },
  });
  assert.equal(read().state.villages[1].reports.water[0], 3);
  assert.equal(j().trips[0].location, undefined);
  assert.equal(v().notices.length, 0);
  assert.ok(v().trips[0].location);
  db.close();
});
test("Admin selects the actual village, can reassign and revokes existing sessions", () => {
  const { team, login, db } = setup(),
    admin = login("admin", "Admin24");
  const u = {
    name: "New rep",
    email: "a@example.org",
    username: "rep1",
    password: "testpassword",
    role: "village",
    requested: "Prini",
  };
  assert.equal(team.handle("/api/register", u).pending, true);
  const open = () => login(u.username, u.password);
  assert.throws(open);
  const set = (village) =>
    admin({ action: "member", enable: true, username: u.username, village });
  assert.throws(() => set("Missing"));
  set("Jagatsukh");
  const old = open();
  assert.equal(old().assignedVillage, "Jagatsukh");
  set("Prini");
  assert.throws(() => old(), { status: 401 });
  assert.equal(open()().assignedVillage, "Prini");
  db.close();
});
test("operations replies reach the intended village only", () => {
  const { db, login } = setup(),
    admin = login("admin", "Admin24");
  admin({
    action: "notice",
    id: "T",
    destination: "Jagatsukh",
    message: "Village message",
  });
  admin({ action: "notice", id: "T", message: "Operations only" });
  assert.equal(login("village")().notices.length, 0);
  assert.deepEqual(
    login("demo:jagatsukh")().notices.map((x) => x.message),
    ["Village message"],
  );
  db.close();
});
test("private mode rejects public demo passwords", () => {
  process.env.SETU_ADMIN_PASSWORD = "Temporary test only";
  try {
    const { db, login } = setup();
    assert.throws(() => login("admin", "Admin24"));
    assert.throws(() => login("village"));
    assert.throws(() => login("driver", "Drive24"));
    assert.equal(
      login("admin", process.env.SETU_ADMIN_PASSWORD)().role,
      "admin",
    );
    db.close();
  } finally {
    delete process.env.SETU_ADMIN_PASSWORD;
  }
});

test("drivers have isolated active trip lists, chat, messages, villages and incidents", () => {
  const { db, login } = setup();
  const dispatch = login("dispatcher", "Dispatch24"),
    a = login("driver", "Drive24"),
    b = login("demo:driver2", "Drive24");
  assert.deepEqual(a().trips, []);
  const request = {
    action: "assign-driver",
    id: "T",
    driver: "driver",
    version: 0,
  };
  assert.throws(() => a(request), { status: 403 });
  assert.throws(() => login("village")(request), { status: 403 });
  dispatch(request);
  dispatch({ ...request, id: "Other", driver: "demo:driver2" });
  a({ action: "notice", id: "T", message: "Only for T" });
  a({
    action: "incident",
    id: "T",
    kind: "SOS",
    place: "Prini",
    stop: 0,
    severity: "Critical",
    details: "Check T",
  });
  assert.deepEqual(
    a().trips.map((t) => t.id),
    ["T"],
  );
  assert.equal(a().trips[0].proofs, undefined);
  assert.deepEqual(
    b().trips.map((t) => t.id),
    ["Other"],
  );
  assert.deepEqual(
    b().villages.map((v) => v.id),
    ["Jagatsukh"],
  );
  assert.equal(b().incidents.length, 0);
  assert.equal(b().notices.length, 0);
  assert.deepEqual(b().archive, []);
  assert.equal(a().notices[0].message, "Only for T");
  assert.deepEqual(
    b({ action: "ask", trip: "T", q: "ETA" }).trips.map((x) => x.id),
    ["Other"],
  );
  for (const action of ["status", "position", "incident", "notice"])
    assert.throws(
      () => b({ action, id: "T", point: [30, 78], status: "Finished" }),
      { status: 403 },
    );
  assert.throws(() => b({}, "/api/manifest.pdf"), { status: 403 });
  db.close();
});
test("driver handoff rejects stale assignments and GPS while preserving the route and receipts", () => {
  const { db, login } = setup();
  const admin = login("admin", "Admin24"),
    dispatch = login("dispatcher", "Dispatch24"),
    a = login("driver", "Drive24"),
    b = login("demo:driver2", "Drive24");
  const assign = {
    action: "assign-driver",
    id: "T",
    driver: "driver",
    version: 0,
  };
  admin(assign);
  const gps = { action: "position", id: "T", version: 1, point: [32, 76] };
  a(gps);
  login("village")({
    action: "confirm-delivery",
    id: "T",
    index: 0,
    reference: "T-1",
    entries: { "Prini-water": { count: 2 } },
  });
  assert.throws(() => dispatch(assign), /assignment changed/);
  dispatch({ ...assign, driver: "demo:driver2", version: 1 });
  assert.throws(() => a(gps), { status: 403 });
  assert.equal(a().trips.length, 0);
  assert.equal(b().trips[0].location, undefined);
  assert.equal(b().trips[0].assignment.hold, true);
  assert.equal(b().trips[0].stops[0].rows[0].received, 2);
  dispatch({ ...assign, id: "Other", driver: "demo:driver2" });
  assert.equal(b().trips.length, 2);
  admin({ ...assign, driver: null, version: 2 });
  assert.equal(b().trips.length, 1);
  dispatch({ ...assign, version: 3 });
  assert.throws(() => a(gps), { status: 403 });
  assert.equal(db.prepare("SELECT count(*) n FROM driver_history").get().n, 5);
  db.close();
});
test("only approved drivers are selectable, disabling removes assignments", () => {
  const { db, login, team } = setup(),
    admin = login("admin", "Admin24"),
    d = login("dispatcher", "Dispatch24");
  team.handle("/api/register", {
    role: "driver",
    username: "newdriver",
    name: "Driver Three",
    email: "driver@example.org",
    password: "test-pass",
  });
  const assign = {
    action: "assign-driver",
    id: "T",
    driver: "newdriver",
    version: 0,
  };
  assert.throws(() => d(assign), /enabled driver/);
  assert.throws(() => d({ ...assign, driver: "admin" }), /enabled driver/);
  admin({ action: "member", username: "newdriver", enable: true });
  d(assign);
  const user = login("newdriver", "test-pass");
  assert.equal(user().trips.length, 1);
  admin({ action: "member", username: "newdriver", enable: false });
  assert.throws(() => user(), { status: 401 });
  assert.equal(d().trips[0].driver.username, null);
  assert.ok(!d().drivers.some((x) => x.username === "newdriver"));
  db.close();
});
