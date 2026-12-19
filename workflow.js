function deliveryAction(state, action, data, planForRoad) {
  const manifest = state.manifest;
  if (action === "dispatch") {
    if (manifest) throw Error("This load is already dispatched.");
    const { plan, order } = planForRoad();
    if (!plan.weight)
      throw Error(
        "The truck is empty. Open Village reports and enter stock and requirements for your stops.",
      );
    for (const row of plan.rows)
      state.catalog.find((p) => p.id === row.item).available -= row.packs;
    state.manifest = {
      id: "NP-" + crypto.randomUUID().slice(0, 8).toUpperCase(),
      time: new Date().toISOString(),
      networkVersion: 2,
      road: state.road || "pass",
      stops: [...order],
      plan,
      receipts: {},
    };
    return;
  }
  if (!manifest) throw Error("There is no dispatched load.");
  const adjustStock = (row, count) => {
    const product = state.catalog.find((p) => p.id === row.item);
    const report = state.villages.find((v) => v.id === row.village).reports[
      row.item
    ];
    report[0] += count * product.pack;
  };
  if (action === "reopen") {
    for (const row of manifest.plan.rows) {
      if (Object.hasOwn(manifest.receipts, row.key))
        adjustStock(row, -manifest.receipts[row.key]);
      state.catalog.find((p) => p.id === row.item).available += row.packs;
    }
    state.manifest = null;
    return;
  }
  if (action === "village-receipt") {
    if (
      data.manifestId !== manifest.id ||
      !Array.isArray(data.lines) ||
      !data.lines.length
    ) {
      throw Error("Select pending deliveries on the current trip.");
    }
    const pending = new Map(
      manifest.plan.rows
        .filter(
          (row) =>
            row.village === data.village &&
            row.packs > 0 &&
            !Object.hasOwn(manifest.receipts, row.key),
        )
        .map((row) => [row.key, row]),
    );
    const validated = data.lines.map(({ key, count }) => {
      const row = pending.get(key);
      if (!row || !Number.isInteger(count) || count < 0 || count > row.packs) {
        throw Error("Check the stop, pending items and received quantities.");
      }
      pending.delete(key);
      return { row, count };
    });
    for (const { row, count } of validated) {
      adjustStock(row, count);
      manifest.receipts[row.key] = count;
    }
    return;
  }
  const row = manifest.plan.rows.find((r) => r.key === data.key && r.packs > 0);
  if (!row) throw Error("Choose a dispatched supply line.");
  const done = Object.hasOwn(manifest.receipts, row.key);
  if (action === "undo-receipt" && done) {
    adjustStock(row, -manifest.receipts[row.key]);
    delete manifest.receipts[row.key];
  } else if (action === "receipt" && !done) {
    if (
      !Number.isInteger(data.count) ||
      data.count < 0 ||
      data.count > row.packs
    )
      throw Error("Received packages must be between zero and the sent count.");
    adjustStock(row, data.count);
    manifest.receipts[row.key] = data.count;
  } else
    throw Error("This receipt has already changed. Review the current status.");
}
if (typeof module !== "undefined") module.exports = { deliveryAction };
