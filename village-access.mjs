import { estimate } from "./assistant.mjs";
export function initializeAccess(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS village_access(username TEXT PRIMARY KEY, requested TEXT, village TEXT);
 INSERT OR IGNORE INTO village_access VALUES('village','','Prini'),('demo:jagatsukh','','Jagatsukh');
 UPDATE members SET enabled=0 WHERE role='village' AND username NOT IN (SELECT username FROM village_access WHERE village IS NOT NULL);`);
  if (
    !db
      .prepare("PRAGMA table_info(notices)")
      .all()
      .some((x) => x.name === "village")
  )
    db.exec("ALTER TABLE notices ADD COLUMN village TEXT");
}
export function denied() {
  throw Object.assign(Error("This action is outside your assigned village."), {
    status: 403,
  });
}
export function villageTrips(trips, id, withETA) {
  return trips.flatMap((t) => {
    const index = t.stops.findIndex((s) => s.id === id);
    if (index < 0) return [];
    const s = t.stops[index];
    const pending = s.rows.some((r) => !r.done);
    const assignment =
      t.assignment && pending
        ? {
            hold: !!t.assignment.hold,
            message: t.assignment.hold
              ? "Delivery on hold. Dispatch is reviewing the route."
              : "Delivery route updated.",
          }
        : undefined;
    const visible = {
      id: t.id,
      number: t.number,
      name: s.name,
      status: !s.rows.length ? "No load" : pending ? t.status : "Receipt recorded",
      location: pending ? t.location : undefined,
      assignment,
      stops: [{ ...s, originalIndex: index }],
      legs: [[s.point]],
    };
    if (withETA)
      visible.villageETA = assignment?.hold
        ? assignment.message
        : estimate(t, index, Date.now());
    return [visible];
  });
}
