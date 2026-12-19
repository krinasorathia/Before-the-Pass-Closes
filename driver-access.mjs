const demoDrivers = [
  { username: "driver", name: "Driver 1" },
  { username: "demo:driver2", name: "Driver 2" },
];
export function driverAccess(db, privateMode) {
  db.exec(`CREATE TABLE IF NOT EXISTS trip_drivers(trip TEXT PRIMARY KEY, username TEXT, version INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS driver_history(id INTEGER PRIMARY KEY,trip TEXT,previous TEXT,driver TEXT,actor TEXT,stamp TEXT);`);
  const read = db.prepare(
    "SELECT username,version FROM trip_drivers WHERE trip=?",
  );
  function current(id) {
    return read.get(id) || { username: null, version: 0 };
  }
  function roster() {
    const enabled = db
      .prepare(
        "SELECT username,name FROM members WHERE role='driver' AND enabled=1 ORDER BY name, username",
      )
      .all();
    if (privateMode) return enabled;
    const disabled = db
      .prepare("SELECT role FROM disabled")
      .all()
      .map((r) => r.role);
    return [
      ...demoDrivers.filter((d) => !disabled.includes(d.username)),
      ...enabled,
    ];
  }
  function assign(id, username, version, actor) {
    const previous = current(id);
    if (previous.version !== version)
      throw Error("This assignment changed. Refresh trips and try again.");
    if (username !== null && !roster().some((d) => d.username === username))
      throw Error("Choose an enabled driver.");
    if (previous.username === username) return;
    db.exec("SAVEPOINT driver_change");
    try {
      db.prepare("INSERT OR REPLACE INTO trip_drivers VALUES(?,?,?)").run(
        id,
        username,
        version + 1,
      );
      db.prepare(
        "INSERT INTO driver_history(trip,previous,driver,actor,stamp) VALUES(?,?,?,?,?)",
      ).run(id, previous.username, username, actor, new Date().toISOString());
      // Preserve receipts and emergency routing, but never attribute the old fix to a new driver.
      if (previous.username) {
        const row = db.prepare("SELECT body FROM tracking WHERE id=?").get(id);
        if (row) {
          const info = JSON.parse(row.body);
          delete info.location;
          delete info.status;
          db.prepare("UPDATE tracking SET body=? WHERE id=?").run(
            JSON.stringify(info),
            id,
          );
        }
      }
      db.exec("RELEASE driver_change");
    } catch (e) {
      db.exec("ROLLBACK TO driver_change; RELEASE driver_change");
      throw e;
    }
  }
  function release(username, actor) {
    for (const row of db
      .prepare("SELECT trip,version FROM trip_drivers WHERE username=?")
      .all(username))
      assign(row.trip, null, row.version, actor);
  }
  return { current, roster, assign, release };
}
export function driverDenied() {
  throw Object.assign(
    Error(
      "This trip is not assigned to your driver account. Refresh assigned trips.",
    ),
    { status: 403 },
  );
}
