import {recovery} from "./recovery.mjs";
import { driverAccess, driverDenied } from "./driver-access.mjs";
import { answer } from "./assistant.mjs";
import workflow from "./workflow.js";
import { diversion } from "./diversion.mjs";
import { randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { initializeAccess, denied, villageTrips } from "./village-access.mjs";
const accounts = {
  admin: "Admin24",
  dispatcher: "Dispatch24",
  driver: "Drive24",
  "demo:driver2": "Drive24",
  village: "Village24",
  "demo:jagatsukh": "Village24",
};
export function setupRoles(db, readState, roads, fetchRoad, optimized = {}) {
  const sessions = new Map();
  const privateMode = !!process.env.SETU_ADMIN_PASSWORD;
  if (privateMode && process.env.SETU_ADMIN_PASSWORD.length < 12)
    throw Error("Use at least 12 characters for SETU_ADMIN_PASSWORD.");
  db.exec(`CREATE TABLE IF NOT EXISTS disabled(role TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS members(username TEXT PRIMARY KEY,name TEXT,email TEXT UNIQUE,role TEXT,salt TEXT,hash TEXT,created TEXT,enabled INTEGER);
 CREATE TABLE IF NOT EXISTS activeTrips(id TEXT PRIMARY KEY,body TEXT);
 CREATE TABLE IF NOT EXISTS tracking(id TEXT PRIMARY KEY,body TEXT);
 CREATE TABLE IF NOT EXISTS preferences(role TEXT PRIMARY KEY,body TEXT);
 CREATE TABLE IF NOT EXISTS incidents(id INTEGER PRIMARY KEY,report TEXT);
 CREATE TABLE IF NOT EXISTS notices(id INTEGER PRIMARY KEY,role TEXT,trip TEXT,message TEXT,stamp TEXT);`);
  initializeAccess(db);
  const resets=recovery(db,sessions);
  const drivers = driverAccess(db, privateMode);
  const lookup = (table, id) =>
    JSON.parse(
      db.prepare("SELECT body FROM " + table + " WHERE id=?").get(id)?.body ||
        "{}",
    );
  function list() {
    const { state } = readState();
    const trips = db
      .prepare("SELECT body FROM activeTrips")
      .all()
      .map((r) => JSON.parse(r.body));
    if (state.manifest) trips.unshift(state);
    return trips.map((t) => {
      const m = t.manifest,
        road =
          t.road === "custom"
            ? t.customRoute
            : (t.optimizedDemo ? optimized[t.road] : null) ||
              roads[t.road || "pass"];
      const info = lookup("tracking", m.id);
      return {
        id: m.id,
        number: m.number,
        name: road.name,
        current: m.id === state.manifest?.id,
        weight: m.plan.weight,
        legs: road.legs,
        durations: road.durations,
        ...info,
        driver: drivers.current(m.id),
        stops: m.stops.map((id, i) => ({
          id,
          name: state.villages.find((v) => v.id === id)?.name || id,
          point: road.stops?.[i].point || road.legs[i].at(-1),
          rows: m.plan.rows
            .filter((r) => r.village === id && r.packs)
            .map((r) => ({
              key: r.key,
              name: state.catalog.find((p) => p.id === r.item).name,
              packs: r.packs,
              done: Object.hasOwn(m.receipts, r.key),
              received: m.receipts[r.key],
            })),
        })),
      };
    });
  }
  async function reassign(id) {
    const trip = list().find((t) => t.id === id);
    if (!trip || !fetchRoad) return;
    const reports = db
      .prepare("SELECT report FROM incidents")
      .all()
      .map((r) => JSON.parse(r.report))
      .filter((r) => r.trip === id && r.status !== "Resolved");
    const token = randomUUID();
    function store(result, initial = false) {
      const current = lookup("tracking", id);
      if (!initial && current.assignment?.token !== token) return;
      const priority = reports
        .slice()
        .sort(
          (a, b) =>
            ["Critical", "High", "Routine"].indexOf(a.severity) -
            ["Critical", "High", "Routine"].indexOf(b.severity),
        )[0];
      current.assignment = {
        token,
        ...result,
        message:
          (priority
            ? priority.severity +
              " · " +
              (trip.stops[priority.stop]?.name || "Trip") +
              " — "
            : "") + result.message,
      };
      db.prepare("INSERT OR REPLACE INTO tracking VALUES(?,?)").run(
        id,
        JSON.stringify(current),
      );
    }
    if (!reports.length) {
      store(
        { message: "Incidents resolved. Review original itinerary." },
        true,
      );
      return;
    }
    store(
      {
        hold: true,
        message: "Checking alternate roads. Hold for route review.",
      },
      true,
    );
    try {
      store(await diversion(trip, reports, fetchRoad));
    } catch (err) {
      store({ hold: true, message: "Hold · " + err.message });
    }
  }
  function authorize(req, path) {
    const token = req.headers.authorization?.slice(7),
      session = sessions.get(token);
    if (!session || Date.now() > session.expiry)
      throw Object.assign(Error("Please sign in again."), { status: 401 });
    if (
      !["/api/team", "/api/logout"].includes(path) &&
      !["admin", "dispatcher"].includes(session.role)
    )
      throw Object.assign(
        Error("This account cannot perform this operation."),
        { status: 403 },
      );
    return session.role;
  }
  function handle(path, body, req, role) {
    if(path==="/api/password-reset")return resets.handle(body,req);
    if (path === "/api/register") {
      const username = String(body.username || "")
          .trim()
          .toLowerCase(),
        name = String(body.name || "").trim(),
        email = String(body.email || "")
          .trim()
          .toLowerCase();
      if (
        !/^[a-z0-9._-]{3,35}$/.test(username) ||
        Object.hasOwn(accounts, username) ||
        !name ||
        name.length > 60 ||
        !/^\S+@\S+\.\S+$/.test(email) ||
        email.length > 120 ||
        !["driver", "village", "dispatcher"].includes(body.role) ||
        typeof body.password !== "string" ||
        body.password.length < 8 ||
        body.password.length > 128
      )
        throw Error(
          "Check your details. Use a unique username and at least eight password characters.",
        );
      const request = String(body.requested || "").trim();
      if (body.role === "village" && (!request || request.length > 140))
        throw Error("Enter your village and district for Admin review.");
      const salt = randomUUID();
      const hash = scryptSync(body.password, salt, 64).toString("hex");
      const result = db
        .prepare("INSERT OR IGNORE INTO members VALUES(?,?,?,?,?,?,?,?)")
        .run(
          username,
          name,
          email,
          body.role,
          salt,
          hash,
          new Date().toISOString(),
          0,
        );
      if (!result.changes) throw Error("Username or email already registered.");
      if (body.role === "village")
        db.prepare("INSERT INTO village_access VALUES(?,?,NULL)").run(
          username,
          request,
        );
      return { username, pending: true };
    }
    if (path === "/api/login") {
      const username = String(body.role || "")
        .trim()
        .toLowerCase();
      const member = db
        .prepare("SELECT * FROM members WHERE username=?")
        .get(username);
      const valid = member
        ? member.enabled &&
          timingSafeEqual(
            scryptSync(String(body.password), member.salt, 64),
            Buffer.from(member.hash, "hex"),
          )
        : privateMode
          ? username === "admin" &&
            body.password === process.env.SETU_ADMIN_PASSWORD
          : Object.hasOwn(accounts, username) &&
            !db
              .prepare("SELECT role FROM disabled WHERE role=?")
              .get(username) &&
            accounts[username] === body.password;
      if (!valid)
        throw Error(
          "Check your login details or ask Admin to enable the account.",
        );
      const token = randomUUID(),
        access =
          member?.role ||
          (username === "demo:driver2"
            ? "driver"
            : username === "demo:jagatsukh"
              ? "village"
              : username);
      sessions.set(token, {
        role: access,
        username,
        expiry: Date.now() + 12 * 3600000,
      });
      return { token, role: access };
    }
    const session = sessions.get(req?.headers?.authorization?.slice(7));
    const user = session?.role === role ? session.username : role;
    if(path==="/api/team" && body.action==="issue-reset")return resets.issue(body.username,req);
    if (body.action === "member") {
      if (role !== "admin") denied();
      const member = db
        .prepare("SELECT role FROM members WHERE username=?")
        .get(body.username);
      if (!member) throw Error("Unknown account.");
      if (member.role === "village" && body.enable) {
        if (!readState().state.villages.some((v) => v.id === body.village))
          throw Error("Choose a current village before granting access.");
        db.prepare(
          "INSERT INTO village_access(username,village) VALUES(?,?) ON CONFLICT(username) DO UPDATE SET village=excluded.village",
        ).run(body.username, body.village);
      }
      if(!body.enable)resets.clear(body.username);
      if (!body.enable && member.role === "driver")
        drivers.release(body.username, user);
      db.prepare("UPDATE members SET enabled=? WHERE username=?").run(
        body.enable ? 1 : 0,
        body.username,
      );
      for (const [token, s] of sessions)
        if (s.username === body.username) sessions.delete(token);
    }
    if (path === "/api/logout") {
      sessions.delete(req.headers.authorization.slice(7));
      return {};
    }
    const { state, revision } = readState();
    const rep = role === "village";
    const driver = role === "driver",
      manager = role === "dispatcher" || role === "admin";
    if (driver) {
      if (body.action === "my-assignments")
        return list()
          .filter((t) => t.driver.username === user)
          .map((t) => ({ id: t.id, version: t.driver.version }));
      if (
        body.action &&
        ![
          "position",
          "status",
          "incident",
          "notice",
          "settings",
          "ask",
          "driver-check",
        ].includes(body.action)
      )
        driverDenied();
      if (
        ["position", "status", "incident", "notice", "driver-check"].includes(
          body.action,
        )
      ) {
        const t = list().find(
          (t) => t.id === body.id && t.driver.username === user,
        );
        if (!t || (body.version != null && body.version !== t.driver.version))
          driverDenied();
        if (body.action === "driver-check") return { ok: true };
      }
    }
    if (body.action === "assign-driver") {
      if (!manager) driverDenied();
      if (!list().some((t) => t.id === body.id))
        throw Error("Choose an active dispatch.");
      drivers.assign(body.id, body.driver, body.version, user);
    }
    const own = rep
      ? db
          .prepare("SELECT village FROM village_access WHERE username=?")
          .get(user)?.village
      : null;
    const assigned = rep && state.villages.find((v) => v.id === own);
    if (rep && !assigned)
      throw Object.assign(
        Error("Ask Admin to assign an existing village before signing in."),
        { status: 403 },
      );
    if (
      rep &&
      body.action &&
      ![
        "ask",
        "report",
        "request",
        "incident",
        "notice",
        "settings",
        "confirm-delivery",
      ].includes(body.action)
    )
      denied();
    if (
      rep &&
      ["report", "request"].includes(body.action) &&
      body.village !== own
    )
      denied();
    if (
      rep &&
      body.id &&
      ["notice", "request", "incident", "confirm-delivery"].includes(
        body.action,
      )
    ) {
      const trip = list().find((t) => t.id === body.id);
      const index = trip?.stops.findIndex((s) => s.id === own);
      if (index == null || index < 0) denied();
      if (body.action === "confirm-delivery" && body.index !== index) denied();
      if (
        body.action === "incident" &&
        body.stop != null &&
        body.stop !== index
      )
        denied();
    }
    if (
      body.action === "access" &&
      role === "admin" &&
      Object.hasOwn(accounts, body.target) &&
      body.target !== "admin"
    ) {
      if (body.enable)
        db.prepare("DELETE FROM disabled WHERE role=?").run(body.target);
      else {
        drivers.release(body.target, user);
        db.prepare("INSERT OR IGNORE INTO disabled VALUES(?)").run(body.target);
        for (const [key, value] of sessions)
          if (value.username === body.target) sessions.delete(key);
      }
    }
    if (body.action === "settings") {
      const preferences = {
        name: String(body.name).slice(0, 45),
        compact: !!body.compact,
        refresh: body.refresh === 5 ? 5 : 15,
      };
      db.prepare("INSERT OR REPLACE INTO preferences VALUES(?,?)").run(
        user,
        JSON.stringify(preferences),
      );
    }
    if (body.action === "report") {
      if (role !== "village") throw Error("Village account required.");
      const village = state.villages.find((v) => v.id === body.village);
      if (!village || revision !== body.revision)
        throw Error(
          "The report changed. Reopen Village reports to review the latest figures.",
        );
      const items = new Set(state.catalog.map((p) => p.id));
      if (!Array.isArray(body.changes) || !body.changes.length)
        throw Error("Choose a supply to update.");
      const active = list().flatMap((t) => t.stops.flatMap((s) => s.rows));
      for (const change of body.changes) {
        const key = village.id + "-" + change.id;
        if (!items.delete(change.id)) throw Error("Invalid supply.");
        if (change.remove) {
          if (active.some((row) => row.key === key))
            throw Error(
              "This item is on an active dispatch. Close the trip before removing it.",
            );
          delete village.reports[change.id];
        } else {
          const { stock, need } = change;
          if (
            !Number.isInteger(need) ||
            need < 1 ||
            need > 1000000 ||
            (stock !== null &&
              (!Number.isInteger(stock) || stock < 0 || stock > 1000000))
          )
            throw Error("Check the report quantities.");
          if (
            active.some((row) => row.key === key) &&
            stock !== village.reports[change.id]?.[0]
          )
            throw Error(
              "Stock on an active delivery is updated through receipts. You can edit its requirement.",
            );
          village.reports[change.id] = [stock, need];
        }
        delete state.manual[key];
      }
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare("UPDATE workspace SET rev=rev+1,body=? WHERE id=1").run(
          JSON.stringify(state),
        );
        db.prepare(
          "INSERT INTO notices(role,trip,message,stamp,village) VALUES(?,?,?,?,?)",
        ).run(
          role,
          "",
          "Updated " +
            village.name +
            " · " +
            body.changes.length +
            " supply lines",
          new Date().toISOString(),
          own,
        );
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      return { ok: true };
    }
    if (body.action === "request" && role === "village") {
      const v = state.villages.find((v) => v.id === body.village);
      const p = state.catalog.find((p) => p.id === body.item);
      if (
        !v ||
        !p ||
        !Number.isInteger(body.stock) ||
        body.stock < 0 ||
        body.stock > 1000000 ||
        !Number.isInteger(body.need) ||
        body.need < 1 ||
        body.need > 1000000
      )
        throw Error("Check supply details.");
      if (state.manifest || body.revision !== revision)
        throw Error(
          "Request editing needs an open draft. Refresh or send a team update instead.",
        );
      v.reports[p.id] = [body.stock, body.need];
      delete state.manual[v.id + "-" + p.id];
      db.prepare("UPDATE workspace SET rev=rev+1,body=? WHERE id=1").run(
        JSON.stringify(state),
      );
      body.action = "notice";
      body.message =
        "Request from " +
        v.name +
        " · " +
        p.name +
        " · " +
        body.stock +
        " on hand, " +
        body.need +
        (p.mode === "target" ? " target" : " per day");
    }
    if (body.action === "notice") {
      const destination = rep ? own : body.destination || null;
      if (destination && !rep) {
        if (!state.villages.some((v) => v.id === destination)) denied();
        if (
          body.id &&
          !list()
            .find((t) => t.id === body.id)
            ?.stops.some((s) => s.id === destination)
        )
          denied();
      }
      if (typeof body.message !== "string" || !body.message.trim())
        throw Error("Enter a message.");
      db.prepare(
        "INSERT INTO notices(role,trip,message,stamp,village) VALUES(?,?,?,?,?)",
      ).run(
        role,
        String(body.id || "").slice(0, 25),
        (rep ? assigned.name + " · " : "") + body.message.slice(0, 500),
        new Date().toISOString(),
        destination,
      );
    }
    if (body.action === "incident") {
      const trip = list().find((t) => t.id === body.id);
      if (body.id && !trip) throw Error("Choose an active trip.");
      if (
        !["Critical", "High", "Routine"].includes(body.severity) ||
        ![
          "SOS",
          "Road blockage",
          "Vehicle breakdown",
          "Medical assistance",
          "Supply shortage",
          "Other",
        ].includes(body.kind)
      )
        throw Error("Choose a valid severity and type.");
      const details = String(body.details || "").trim();
      const place = String(body.place || "").trim();
      if (!details || details.length > 500 || !place || place.length > 120)
        throw Error("Enter a location and details.");
      const created = new Date().toISOString();
      const stop =
          rep && trip
            ? trip.stops.findIndex((s) => s.id === own)
            : (body.stop ?? null),
        block = body.block || null;
      if (stop !== null && (!Number.isInteger(stop) || !trip?.stops[stop]))
        throw Error("Select a valid village.");
      if (
        block &&
        (!Array.isArray(block) ||
          block.length !== 2 ||
          !block.every(Number.isFinite) ||
          block[0] < 6 ||
          block[0] > 38 ||
          block[1] < 67 ||
          block[1] > 99)
      )
        throw Error("Check blocked road coordinates.");
      const report = {
        village: own || trip?.stops[stop]?.id || null,
        stop,
        block,
        user,
        trip: trip?.id || "",
        name: trip?.number || "General",
        role,
        created,
        place,
        details,
        kind: body.kind,
        severity: body.severity,
        status: "Open",
        history: [],
      };
      db.prepare("INSERT INTO incidents(report) VALUES(?)").run(
        JSON.stringify(report),
      );
      if (trip) reassign(trip.id);
    }
    if (
      body.action === "retry-route" &&
      ["admin", "dispatcher"].includes(role)
    ) {
      const record = db
        .prepare("SELECT report FROM incidents WHERE id=?")
        .get(body.incident);
      if (!record) throw Error("Unknown report.");
      const r = JSON.parse(record.report);
      if (r.status === "Resolved")
        throw Error("Reopen this incident before retrying.");
      if (body.severity && body.severity !== r.severity) {
        if (!["Critical", "High", "Routine"].includes(body.severity))
          throw Error("Invalid priority.");
        r.history.push({
          role,
          status: "Priority updated",
          time: new Date().toISOString(),
          note: r.severity + " → " + body.severity,
        });
        r.severity = body.severity;
      }
      if (body.block) {
        if (
          !Array.isArray(body.block) ||
          body.block.length !== 2 ||
          !body.block.every(Number.isFinite) ||
          body.block[0] < 6 ||
          body.block[0] > 38 ||
          body.block[1] < 67 ||
          body.block[1] > 99
        )
          throw Error("Invalid coordinates.");
        r.block = body.block;
      }
      db.prepare("UPDATE incidents SET report=? WHERE id=?").run(
        JSON.stringify(r),
        body.incident,
      );
      reassign(r.trip);
    }
    if (body.action === "respond") {
      if (!["admin", "dispatcher"].includes(role))
        throw Error("Response access required.");
      const record = db
        .prepare("SELECT report FROM incidents WHERE id=?")
        .get(body.incident);
      if (!record) throw Error("Report unavailable.");
      const report = JSON.parse(record.report);
      if (report.status !== body.previous)
        throw Error("This incident changed. Refresh before responding.");
      const status = {
        Open: "Acknowledged",
        Acknowledged: "Resolved",
        Resolved: "Open",
      }[report.status];
      const note = String(body.note || "").trim();
      if (!note || note.length > 300) throw Error("Enter a response note.");
      report.history.push({
        role,
        status,
        note,
        time: new Date().toISOString(),
      });
      report.status = status;
      db.prepare("UPDATE incidents SET report=? WHERE id=?").run(
        JSON.stringify(report),
        body.incident,
      );
      if (report.trip) reassign(report.trip);
    }
    const trips = list();
    const visible = driver
      ? trips
          .filter((t) => t.driver.username === user)
          .map(({ proofs, queue, ...rest }) => rest)
      : rep
        ? villageTrips(trips, own, body.action === "ask")
        : trips;
    const ids = new Set(visible.map((t) => t.id));
    const incidents = db
      .prepare("SELECT * FROM incidents ORDER BY id DESC")
      .all()
      .map((row) => ({ id: row.id, ...JSON.parse(row.report) }))
      .filter((r) => (driver ? ids.has(r.trip) : !rep || r.village === own))
      .map((r) =>
        rep ? { ...r, user: undefined, stop: r.stop === null ? null : 0 } : r,
      );
    if (body.action === "ask") {
      return answer(visible, incidents, role, body);
    }
    if (body.action === "switch" && ["dispatcher", "admin"].includes(role)) {
      if (body.revision !== revision)
        throw Error("Workspace changed. Refresh before switching.");
      const target = body.id
        ? lookup("activeTrips", body.id)
        : {
            manifest: null,
            road: "pass",
            routeChosen: false,
            manual: {},
            customRoute: null,
          };
      if (body.id && !target.manifest)
        throw Error("Trip already selected or closed.");
      if (!state.manifest && !body.id) throw Error("A draft is already open.");
      db.exec("BEGIN IMMEDIATE");
      try {
        const {
          manifest,
          road,
          routeChosen,
          manual,
          customRoute,
          optimizedDemo,
          days,
          capacity,
          cargoLitres,
        } = state;
        const snapshot = {
          manifest,
          road,
          routeChosen,
          manual,
          customRoute,
          optimizedDemo,
          days,
          capacity,
          cargoLitres,
        };
        if (manifest)
          db.prepare("INSERT INTO activeTrips VALUES(?,?)").run(
            manifest.id,
            JSON.stringify(snapshot),
          );
        else
          db.prepare("INSERT OR REPLACE INTO cache VALUES('draft-trip',?)").run(
            JSON.stringify(snapshot),
          );
        if (body.id)
          db.prepare("DELETE FROM activeTrips WHERE id=?").run(body.id);
        const draft =
          !body.id &&
          db.prepare("SELECT body FROM cache WHERE key='draft-trip'").get();
        if (draft) {
          Object.assign(target, JSON.parse(draft.body));
          db.exec("DELETE FROM cache WHERE key='draft-trip'");
        }
        db.prepare("UPDATE workspace SET rev=rev+1,body=? WHERE id=1").run(
          JSON.stringify({ ...state, ...target }),
        );
        db.exec("COMMIT");
        return { ok: true };
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    }
    if (body.action === "confirm-delivery") {
      if (!["village", "admin"].includes(role))
        throw Error("Receiving access required.");
      const trip = trips.find((t) => t.id === body.id);
      if (
        !trip ||
        !Number.isInteger(body.index) ||
        !trip.stops[body.index] ||
        body.reference !== trip.id + "-" + (body.index + 1)
      )
        throw Error("Check the active trip and driver reference.");
      const parked = trip.current ? null : lookup("activeTrips", trip.id);
      const manifest = parked?.manifest || state.manifest;
      const village = manifest.stops[body.index];
      if (rep && own !== village) denied();
      const lines = Object.entries(body.entries).map(([key, item]) => ({
        key,
        count: item.count,
      }));
      const now = new Date().toISOString();
      const info = lookup("tracking", trip.id);
      const stop = trip.stops[body.index];
      const text =
        stop.name +
        " · " +
        lines.reduce((sum, line) => sum + line.count, 0) +
        " packages received across " +
        lines.length +
        " items";
      db.exec("BEGIN IMMEDIATE");
      try {
        workflow.deliveryAction({ ...state, manifest }, "village-receipt", {
          manifestId: trip.id,
          village,
          lines,
        });
        for (const line of lines) {
          if (info.queue) delete info.queue[line.key];
          const photo = body.entries[line.key].photo;
          if (
            typeof photo === "string" &&
            photo.startsWith("data:image/jpeg;base64,") &&
            photo.length < 500000
          ) {
            info.proofs ??= {};
            info.proofs[village] = photo;
          }
        }
        if (parked)
          db.prepare("UPDATE activeTrips SET body=? WHERE id=?").run(
            JSON.stringify(parked),
            trip.id,
          );
        db.prepare("UPDATE workspace SET rev=rev+1,body=? WHERE id=1").run(
          JSON.stringify(state),
        );
        db.prepare("INSERT OR REPLACE INTO tracking VALUES(?,?)").run(
          trip.id,
          JSON.stringify(info),
        );
        db.prepare(
          "INSERT INTO changes(time,action,manifest,detail) VALUES(?,?,?,?)",
        ).run(
          now,
          "village-receipt",
          trip.id,
          JSON.stringify({ role, user, village, lines }),
        );
        db.prepare(
          "INSERT INTO notices(role,trip,message,stamp,village) VALUES(?,?,?,?,?)",
        ).run(role, trip.id, text, now, village);
        db.exec("COMMIT");
        return { ok: true };
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    }
    if (["position", "status"].includes(body.action)) {
      const trip = trips.find((t) => t.id === body.id);
      if (!trip) throw Error("This trip is no longer active.");
      const info = lookup("tracking", trip.id);
      {
        if (!["driver", "admin"].includes(role))
          throw Error("Driver access required.");
        if (body.action === "position") {
          const point = body.point;
          if (
            !Array.isArray(point) ||
            point.length !== 2 ||
            !point.every(Number.isFinite) ||
            Math.abs(point[0]) > 90 ||
            Math.abs(point[1]) > 180
          )
            throw Error("Invalid coordinates.");
          info.location = {
            point,
            source: body.manual ? "Manual" : "Live GPS",
            time: new Date().toISOString(),
          };
        } else if (
          ["In transit", "Arrived", "Delayed", "Finished"].includes(body.status)
        )
          info.status = body.status;
      }
      db.prepare("INSERT OR REPLACE INTO tracking VALUES(?,?)").run(
        trip.id,
        JSON.stringify(info),
      );
      return { ok: true };
    }
    return {
      role,
      revision,
      username: user,
      resets: role==="admin" && user==="admin" ? resets.list() : [],
      privateMode,
      assignedVillage: assigned?.name,
      members:
        role === "admin"
          ? db
              .prepare(
                "SELECT username,name,email,role,created,enabled,requested,village FROM members LEFT JOIN village_access USING(username) ORDER BY created DESC",
              )
              .all()
          : [],
      disabled:
        role === "admin"
          ? db
              .prepare("SELECT role FROM disabled")
              .all()
              .map((r) => r.role)
          : [],
      preferences: JSON.parse(
        db.prepare("SELECT body FROM preferences WHERE role=?").get(user)
          ?.body || "{}",
      ),
      drivers: manager ? drivers.roster() : [],
      trips: visible,
      incidents,
      notices: driver
        ? db
            .prepare(
              "SELECT * FROM notices WHERE trip IN (SELECT trip FROM trip_drivers WHERE username=?) ORDER BY id DESC",
            )
            .all(user)
            .filter((n) => ids.has(n.trip))
            .slice(0, 30)
        : rep
          ? db
              .prepare(
                "SELECT * FROM notices WHERE village=? ORDER BY id DESC LIMIT 30",
              )
              .all(own)
          : db.prepare("SELECT * FROM notices ORDER BY id DESC LIMIT 30").all(),
      draft: !state.manifest,
      catalog: state.catalog.map(({ id, name, mode, unit }) => ({
        id,
        name,
        mode,
        unit,
      })),
      villages: (driver
        ? Array.from(
            new Map(
              visible.flatMap((t) => t.stops.map((s) => [s.id, s])),
            ).values(),
          )
        : rep
          ? [assigned]
          : state.villages
      ).map(({ id, name, reports }) => ({
        id,
        name,
        reports: role === "village" ? reports : undefined,
      })),
      archive:
        rep || driver
          ? []
          : db
              .prepare("SELECT id,title FROM trip_archive ORDER BY id DESC")
              .all(),
    };
  }
  return { authorize, handle };
}
