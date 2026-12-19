import test from "node:test";
import assert from "node:assert/strict";
import planner from "../planner.js";
import workflow from "../workflow.js";
const { planTrip, seed } = planner,
  { deliveryAction } = workflow;
function example() {
  const state = { ...structuredClone(seed), manual: {}, manifest: null };
  const plan = planTrip(state);
  const row = plan.rows.find((row) => row.packs);
  const product = state.catalog.find((p) => p.id === row.item);
  const report = state.villages.find((v) => v.id === row.village).reports[
    row.item
  ];
  const stock = report[0],
    depot = state.catalog.map((p) => p.available);
  deliveryAction(state, "dispatch", {}, () => ({
    plan,
    order: state.villages.map((v) => v.id),
  }));
  return { state, row, report, stock, product, depot };
}
test("receipts can be undone and corrected without applying stock twice", () => {
  const { state, row, report, stock, product } = example();
  const receive = (n) =>
    deliveryAction(state, "receipt", { key: row.key, count: n });
  receive(row.packs);
  assert.equal(report[0], stock + row.packs * product.pack);
  assert.throws(() => receive(row.packs));
  assert.equal(report[0], stock + row.packs * product.pack);
  deliveryAction(state, "undo-receipt", { key: row.key });
  assert.equal(report[0], stock);
  assert.throws(() => deliveryAction(state, "undo-receipt", { key: row.key }));
  receive(0);
  assert.equal(report[0], stock);
  assert.equal(state.manifest.receipts[row.key], 0);
});
test("reopening restores depot packages and reverses confirmed receipts", () => {
  const { state, row, report, stock, depot } = example();
  deliveryAction(state, "receipt", { key: row.key, count: row.packs });
  deliveryAction(state, "reopen", {});
  assert.equal(state.manifest, null);
  assert.equal(report[0], stock);
  assert.deepEqual(
    state.catalog.map((p) => p.available),
    depot,
  );
});
test("planning supports an ordered route of more than thirty stops", () => {
  const villages = Array.from({ length: 35 }, (_, i) => ({
    ...seed.villages[0],
    id: "v" + i,
  }));
  const plan = planTrip({ ...seed, villages });
  assert.deepEqual(
    [...new Set(plan.rows.map((r) => r.village))],
    villages.map((v) => v.id),
  );
});
test("village receipt rejects mixed stops and repeats without partial stock changes", () => {
  const { state } = example();
  const sent = state.manifest.plan.rows.filter((r) => r.packs);
  const first = sent[0],
    other = sent.find((r) => r.village !== first.village);
  const data = {
    manifestId: state.manifest.id,
    village: first.village,
    lines: [
      { key: first.key, count: 1 },
      { key: other.key, count: 1 },
    ],
  };
  const confirm = () => deliveryAction(state, "village-receipt", data);
  const before = structuredClone(state);
  assert.throws(confirm);
  assert.deepEqual(state, before);
  data.lines.pop();
  confirm();
  const after = structuredClone(state);
  assert.throws(confirm);
  assert.deepEqual(state, after);
});
