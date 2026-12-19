// Local nearest-neighbour classifier trained on example questions.
// Facts and time calculations always come from the current trip snapshot.
const examples = {
  eta: "when will the supplies reach my village|when will all amenities arrive|how much more time|how long till amenities reach|how long till supplies reach|how long till truck gets here|how long until delivery|arrival time|eta|how far away|expected arrival|kitna time lagega|kab aayega|kab pahuchega|कब आएगा|कितना समय",
  location:
    "where is the driver|where is my truck now|track driver|current position|live location|gps update|cannot contact driver|cannot reach driver|truck kahan hai|गाड़ी कहाँ है",
  supplies:
    "what is being delivered|what supplies are coming|what are we carrying|show load|cargo|list items|how many packs|water food blankets|amenities|kitna saman|सामान",
  receipt:
    "was it received|what was delivered|delivery receipt|shortage|missing items|how do I confirm delivery|under received|proof of delivery",
  next: "where do I go next|next stop|route order|which village is first|directions|remaining villages|where should I go|navigation|agla stop|अगला गाँव",
  emergency:
    "road closed|blockage|emergency|detour|active incidents|sos|help accident|priority|alternative route|report breakdown|landslide|road blocked",
  gps: "how to share gps|how do I update my location|record my position|start live gps|manual coordinates",
  status:
    "status|trip summary|progress|is the truck delayed|any delay|how many stops are left|dispatch overview|delivery update",
  fleet:
    "all trips|fleet summary|which trucks are delayed|which trips are on hold|all dispatches",
  report:
    "how to update village report|upload document|scan report|ocr|stock requirement",
};
function tokens(text) {
  return (
    text
      .toLowerCase()
      .match(/[\p{L}\p{M}\d]+/gu)
      ?.filter(
        (t) =>
          ![
            "the",
            "what",
            "how",
            "to",
            "is",
            "my",
            "do",
            "i",
            "a",
            "are",
            "it",
            "of",
            "in",
            "please",
            "can",
            "you",
            "for",
            "me",
            "and",
            "will",
            "we",
            "there",
            "on",
            "at",
            "this",
            "has",
            "have",
            "tell",
          ].includes(t),
      ) || []
  );
}
const corpus = Object.entries(examples).flatMap(([label, phrases]) =>
  phrases.split("|").map((s) => ({ label, words: new Set(tokens(s)) })),
);
const weights = new Map();
for (const { words } of corpus)
  for (const word of words) weights.set(word, (weights.get(word) || 0) + 1);
for (const [word, n] of weights)
  weights.set(word, Math.log(1 + corpus.length / n) ** 2);
const norm = (words) =>
  Math.sqrt([...words].reduce((a, w) => a + (weights.get(w) || 0), 0));
export function intent(q) {
  const words = new Set(tokens(q));
  let best = 0.26,
    result = "help";
  for (const row of corpus) {
    const dot = [...row.words].reduce(
      (sum, w) => sum + (words.has(w) ? weights.get(w) : 0),
      0,
    );
    const score = dot / (norm(words) * norm(row.words));
    if (score > best) {
      best = score;
      result = row.label;
    }
  }
  return result;
}
const clock = (ms) =>
  new Date(ms).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }) + " IST";
const pending = (s) => s.rows.some((r) => !r.done);
const active = (t) =>
  t.assignment?.legs?.length ? t.assignment.order : t.stops.map((s, i) => i);
const route = (t) => active(t).filter((i) => pending(t.stops[i]));
const duration = (m) =>
  m >= 60 ? Math.floor(m / 60) + " h " + (m % 60) + " min" : m + " min";
function location(t, now) {
  const fix = t.location;
  if (!fix)
    return "No position shared yet. Ask the driver to share GPS from Driver view.";
  const age = Math.floor((now - Date.parse(fix.time)) / 60000);
  return (
    "Last reported · " +
    fix.source +
    " · " +
    fix.point.map((x) => x.toFixed(5)).join(", ") +
    "\n" +
    clock(Date.parse(fix.time)) +
    " · " +
    (age < 1 ? "under a minute ago" : duration(age) + " ago") +
    (age >= 15 ? " (outdated)" : "")
  );
}
// Project GPS onto the nearest segment of the next outstanding leg, in km.
function measure(line, point) {
  const scale = 111.32 * Math.cos((point[0] * Math.PI) / 180);
  let length = 0,
    offset = Infinity,
    along = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i],
      x = (a[1] - point[1]) * scale,
      y = (a[0] - point[0]) * 111.32;
    const dx = (b[1] - a[1]) * scale,
      dy = (b[0] - a[0]) * 111.32;
    const size = Math.hypot(dx, dy),
      u = Math.max(0, Math.min(1, -(x * dx + y * dy) / (size * size || 1)));
    const d = Math.hypot(x + u * dx, y + u * dy);
    if (d < offset) {
      offset = d;
      along = length + size * u;
    }
    length += size;
  }
  return { length, offset, remaining: length - along };
}
export function estimate(t, target, now) {
  const stop = t.stops[target],
    fix = t.location;
  if (!stop.rows.length) return "No packages are assigned to this stop.";
  if (!pending(stop)) return "Receipt recorded. " + receipt(stop);
  if (t.assignment?.hold) return "ETA paused. " + t.assignment.message;
  if (["Finished", "Delayed", "Arrived"].includes(t.status))
    return (
      "ETA paused. Driver status is " +
      t.status +
      ". Check with dispatch before relying on the schedule."
    );
  if (!fix || now - Date.parse(fix.time) >= 900000)
    return "ETA unavailable until a fresh location is shared.";
  const order = active(t),
    dest = order.indexOf(target),
    start = order.findIndex((i) => pending(t.stops[i]));
  if (start < 0 || dest < start)
    return "No current leg for this village. Ask dispatch to review the route.";
  const diverted = !!t.assignment?.legs?.length;
  let km = 0,
    minutes = 0,
    unloads = 0;
  for (let j = start; j <= dest; j++) {
    const leg = (diverted ? t.assignment.legs : t.legs)[j];
    if (!leg?.length) return "Route geometry unavailable.";
    const m = measure(leg, fix.point);
    if (j === start && m.offset > 0.5)
      return "The position is over 500 m from the expected leg. Ask the driver to confirm the route before estimating arrival.";
    const distance = j === start ? m.remaining : m.length;
    km += distance;
    const roadTime = diverted ? 0 : (t.durations?.[j] || 0) / 60;
    minutes += Math.max(
      (distance * 60) / 25,
      (roadTime * distance) / (m.length || 1),
    );
    const s = t.stops[order[j]];
    if (j < dest && pending(s)) {
      unloads++;
      minutes +=
        3 +
        s.rows.filter((r) => !r.done).reduce((n, r) => n + r.packs, 0) * 0.25;
    }
  }
  if (km < 0.1 && unloads === 0)
    return "Last position was near this stop. Awaiting receipt confirmation.";
  const min = Math.ceil(minutes);
  return (
    (t.status === "In transit" ? "Estimated arrival" : "If departing now") +
    " around " +
    clock(now + min * 60000) +
    " · about " +
    duration(min) +
    " from the reported position.\n" +
    km.toFixed(1) +
    " km by road · " +
    unloads +
    (unloads === 1 ? " unloading stop" : " unloading stops") +
    " before arrival. Assumes 25 km/h or slower planned speeds. Traffic and new closures may change this."
  );
}
function receipt(s) {
  const rows = s.rows.filter((r) => r.done);
  return (
    (rows.length
      ? rows
          .map((r) => r.name + " " + r.received + "/" + r.packs + " packs")
          .join(", ")
      : "No receipt yet.") +
    " " +
    s.rows.filter((r) => !r.done).length +
    " items awaiting confirmation."
  );
}
export function answer(trips, incidents, role, body, now = Date.now()) {
  const q = String(body.q || "")
    .slice(0, 400)
    .trim()
    .toLowerCase();
  const requested = trips.find((t) => t.id === body.trip);
  const t = requested || trips[0];
  const result = {
    trips: trips.map((x) => ({ id: x.id, name: x.number + " · " + x.name })),
    trip: t?.id,
    stops: t?.stops.map((s) => s.name) || [],
    asOf: clock(now),
  };
  const say = (text) => ({ ...result, text });
  if (body.trip && !requested)
    return say("This trip is no longer active. Choose a current trip.");
  const type = intent(q);
  if (type === "report")
    return say(
      "Village representative → Village reports → choose your village → Import village report. Read the file, review highlighted values and save.",
    );
  if (type === "gps")
    return say(
      "From Assigned trips, open Driver view · GPS & QR. Choose Start live GPS and allow location access, or enter a manual position. Keep the GPS page open while sharing.",
    );
  if (type === "fleet")
    return say(
      trips
        .map(
          (x) =>
            x.number +
            " · " +
            x.name +
            " · " +
            (x.assignment?.hold ? "On hold" : x.status || "Assigned") +
            " · " +
            route(x).length +
            " pending",
        )
        .join("\n") || "No active trips.",
    );
  if (!t)
    return say(
      "No active trips yet. A dispatcher or Admin must confirm a load first.",
    );
  const order = route(t);
  const matches = t.stops
    .map((s, i) => ({ i, name: s.name.toLowerCase() }))
    .filter((s) => q.includes(s.name))
    .sort((a, b) => b.name.length - a.name.length);
  if (!matches.length) {
    const other = trips.find(
      (x) =>
        x.id !== t.id &&
        x.stops.some((stop) => q.includes(stop.name.toLowerCase())),
    );
    if (other)
      return say(
        "That village is on " +
          other.number +
          " · " +
          other.name +
          ". Choose that dispatch above to check it.",
      );
  }
  const target =
    matches[0]?.i ??
    (Number.isInteger(body.stop) && t.stops[body.stop]
      ? body.stop
      : (order[0] ?? 0));
  result.stop = target;
  const s = t.stops[target],
    next = t.stops[order[0]];
  const alerts = incidents.filter(
    (r) => r.trip === t.id && r.status !== "Resolved",
  );
  const warning = t.assignment?.hold
    ? "ON HOLD · " + t.assignment.message + "\n"
    : "";
  const status =
    (t.status || "Assigned") +
    " · " +
    order.length +
    " stops pending. " +
    (next ? "Next pending: " + next.name + "." : "");
  const show = (msg) => say(warning + msg);
  if (!q) return show(status);
  if (type === "emergency")
    return show(
      (alerts
        .map(
          (r) =>
            r.severity + " · " + r.kind + " · " + r.place + " · " + r.status,
        )
        .join("\n") || "No unresolved incidents linked to this trip.") +
        "\n" +
        (!warning && t.assignment ? t.assignment.message + "\n" : "") +
        "To report one, open Emergencies and select the trip. Chat does not send alerts or contact emergency services.",
    );
  if (!s) return show(status);
  if (type === "receipt")
    return show(
      s.name +
        " · " +
        receipt(s) +
        (role === "village"
          ? " Open Incoming deliveries to confirm quantities or record a shortage."
          : ""),
    );
  if (type === "supplies" && !/\b(when|eta|time|arrive|kab|how long)\b/.test(q))
    return show(
      s.name +
        " · Manifest\n" +
        (s.rows
          .map(
            (r) =>
              r.name +
              " · " +
              r.packs +
              (r.packs === 1 ? " pack" : " packs") +
              (r.done ? " · received " + r.received : " · pending"),
          )
          .join("\n") || "No load for this stop."),
    );
  if (role === "village" && type === "next")
    return show(s.name + " · " + t.villageETA);
  if (type === "next")
    return show(
      status +
        "\n" +
        order.map((i) => t.stops[i].name).join(" → ") +
        (next && !warning
          ? "\n" + next.point.join(", ") + " · Open Directions on the trip map."
          : ""),
    );
  if (["status", "location", "eta"].includes(type) && t.location)
    result.point = t.location.point;
  if (type === "status") return show(status + "\n" + location(t, now));
  if (
    type === "eta" ||
    type === "location" ||
    /\b(when|eta|arrive|kab|how long|time)\b/.test(q)
  ) {
    if (t.location) result.point = t.location.point;
    const plan = t.villageETA ?? estimate(t, target, now);
    return say(s.name + " · " + plan + "\n" + location(t, now));
  }
  return show(
    "I can check this dispatch. Try “Where is the driver?”, “When will supplies arrive?”, “Next stop”, “Show load” or “Active incidents”. Use the village selector to choose a destination.",
  );
}
