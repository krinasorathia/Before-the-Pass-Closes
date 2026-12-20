import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);

export async function publishIncident(topic, id, report, demo, execute = run) {
  const region = topic.split(":")[3];
  const subject = (demo ? "[DEMO] " : "") + "SETU | " + report.severity + " | " + report.kind + " | #" + id;
  const message = [
    demo ? "SETU demonstration workspace" : "SETU emergency report",
    "Incident #" + id + " - " + report.severity + " - " + report.kind,
    "Reported by: " + report.role,
    "Time (UTC): " + report.created,
    "Open SETU > Emergencies and find this incident for location and details.",
    "This notification does not contact public emergency services."
  ].join("\n");
  const {stdout} = await execute("aws", ["sns", "publish", "--topic-arn", topic,
    "--region", region, "--subject", subject, "--message", message,
    "--output", "json", "--no-cli-pager"], {timeout:45000, windowsHide:true});
  const result = JSON.parse(stdout);
  if (!result.MessageId) throw Error("Missing SNS message ID");
  return result.MessageId;
}

export function startAlerts(db, topic, demo, publish = publishIncident, clock = Date.now) {
  db.exec(`CREATE TABLE IF NOT EXISTS emergency_sns(
    incident INTEGER PRIMARY KEY, topic TEXT, demo INTEGER, state TEXT,
    attempts INTEGER DEFAULT 0, due INTEGER DEFAULT 0, message_id TEXT);
    DROP TRIGGER IF EXISTS temp.queue_incident;`);
  // The insert and the notification job commit together. Never replay old reports.
  db.function("setu_alert_topic", () => topic || "");
  db.function("setu_is_demo", () => Number(demo));
  db.exec(`CREATE TEMP TRIGGER queue_incident AFTER INSERT ON main.incidents
    BEGIN
      INSERT INTO emergency_sns(incident,topic,demo,state)
      VALUES(NEW.id, setu_alert_topic(), setu_is_demo(),
        CASE WHEN setu_alert_topic()='' THEN 'off' ELSE 'queued' END);
    END;`);
  const claim = db.prepare(`UPDATE emergency_sns SET state='sending',attempts=attempts+1,due=? WHERE incident=(
    SELECT incident FROM emergency_sns WHERE topic=? AND demo=? AND state IN ('queued','retry','sending')
      AND due<=? AND attempts<3 ORDER BY incident LIMIT 1) RETURNING incident,attempts`);
  const read = db.prepare("SELECT report FROM incidents WHERE id=?");
  const finish = db.prepare("UPDATE emergency_sns SET state=?,due=?,message_id=? WHERE incident=? AND attempts=?");
  const lookup = db.prepare("SELECT state FROM emergency_sns WHERE incident=?");
  let busy = false;
  async function tick() {
    if (!topic || busy) return;
    busy = true;
    try {
      const now = clock();
      db.prepare("UPDATE emergency_sns SET state='failed' WHERE state='sending' AND attempts>=3 AND due<=?").run(now);
      const row = claim.get(now+90000,topic,Number(demo),now);
      if (!row) return;
      const {incident:id,attempts} = row;
      const report = JSON.parse(read.get(id).report);
      if (report.status === "Resolved") {
        finish.run("resolved",0,null,id,attempts);
        return;
      }
      let message;
      try {
        message = await publish(topic,id,report,demo);
      } catch (err) {
        finish.run(attempts<3 ? "retry" : "failed",clock()+(attempts===1?15000:60000),null,id,attempts);
        console.warn("SETU SNS incident",id,"attempt",attempts,err.code || "publish failed");
        return;
      }
      finish.run("accepted",0,message,id,attempts);
    } finally { busy=false; }
  }
  const timer = setInterval(()=>tick().catch(()=>console.warn("SETU alert queue unavailable")),1000);
  timer.unref();
  return {tick, stop:()=>clearInterval(timer), status:id=>lookup.get(id)?.state};
}
