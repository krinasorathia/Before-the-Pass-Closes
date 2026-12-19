import test from "node:test";
import assert from "node:assert/strict";
import { answer, intent } from "../assistant.mjs";
const now = Date.parse("2026-12-19T09:00:00Z");
const trip = () => ({
  id: "1",
  number: "Trip 1",
  name: "Demo",
  status: "In transit",
  location: {
    point: [30.01, 78],
    time: new Date(now).toISOString(),
    source: "Manual",
  },
  legs: [
    [
      [30, 78],
      [30.02, 78],
    ],
    [
      [30.02, 78],
      [30.04, 78],
    ],
  ],
  stops: ["Prini", "Naggar"].map((name, i) => ({
    name,
    point: [30.02 + i * 0.02, 78],
    rows: [{ name: "Water", packs: 4, done: false }],
  })),
});
const ask = (t, q) => answer([t], [], "village", { q }, now).text;
test("arrival uses road shape, intermediate unloading time, source and IST", () => {
  const t = trip();
  assert.match(
    ask(t, "Where is the driver?"),
    /1.1 km.*\nLast reported · Manual/,
  );
  assert.match(
    ask(t, "How long till the amenities reach Naggar?"),
    /13 min.*\n3.3 km/,
  );
  assert.match(ask(t, "when will supplies reach Prini?"), /IST · about 3 min/);
  t.durations = [600, 300];
  assert.match(ask(t, "ETA"), /about 5 min|about 6 min/);
});
test("no speculative ETAs for absent, stale, delayed, held or off-route fixes", () => {
  for (const o of [
    { location: null },
    { status: "Delayed" },
    { assignment: { hold: true, message: "Blocked" } },
    {
      location: {
        ...trip().location,
        time: new Date(now - 900000).toISOString(),
      },
    },
    { location: { ...trip().location, point: [31, 79] } },
  ]) {
    assert.doesNotMatch(
      ask({ ...trip(), ...o }, "ETA"),
      /Estimated arrival|departing now/,
    );
  }
});
test("diverted stops, recorded receipts and incident details stay linked", () => {
  const t = trip();
  t.assignment = {
    order: [1, 0],
    legs: [
      [
        [30.01, 78],
        [30.04, 78],
      ],
      [
        [30.04, 78],
        [30.02, 78],
      ],
    ],
    message: "Detour",
  };
  assert.match(
    answer([t], [], "driver", { q: "next stop" }, now).text,
    /Naggar → Prini/,
  );
  t.stops[0].rows[0] = { name: "Water", packs: 4, done: true, received: 2 };
  assert.match(ask(t, "when will supplies arrive in Prini"), /2\/4/);
  assert.match(
    answer(
      [t],
      [
        {
          trip: "1",
          severity: "High",
          kind: "SOS",
          place: "Bridge",
          status: "Open",
        },
      ],
      "driver",
      { q: "Active incidents" },
    ).text,
    /Bridge/,
  );
});
test("trip selection, empty workspace and local language examples", () => {
  const t = trip(),
    b = { ...trip(), id: "2", number: "Trip 2" };
  assert.equal(answer([t, b], [], "driver", { trip: "2", q: "ETA" }).trip, "2");
  assert.match(answer([], [], "driver", { q: "ETA" }).text, /No active/);
  assert.equal(intent("truck kahan hai"), "location");
  assert.equal(intent("कब आएगा"), "eta");
  assert.equal(intent("what supplies are coming"), "supplies");
  assert.equal(intent("next stop"), "next");
  assert.equal(intent("start live GPS"), "gps");
});
