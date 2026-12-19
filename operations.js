const escapeText = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const localRead = (key, fallback) =>
  JSON.parse(localStorage.getItem("setu:" + key) || "null") ?? fallback;
const localSave = (key, value) =>
  localStorage.setItem("setu:" + key, JSON.stringify(value));
const profileFor = (id) =>
  localRead("profile:" + id, {
    people: 0,
    support: 0,
    isolated: false,
    urgent: false,
  });
const operationsTabs = [
  "Scenarios",
  "Fleet",
  "Impact",
  "Field team",
  "Settings",
];
const getEl = (id) => document.getElementById(id);
const displayTime = (date) =>
  new Date(date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
function missionData(road, plan, scenario = {}) {
  const speed = scenario.speed || Number(localRead("speed", 25));
  const start = new Date(
    scenario.start || sessionStorage.getItem("brief-start") || Date.now(),
  ).getTime();
  const end = new Date(
    scenario.end || sessionStorage.getItem("brief-deadline") || start + 7200000,
  ).getTime();
  let clock = start;
  const stops = road.order.map((id, i) => {
    const rows = plan.rows
      .filter((r) => r.village === id)
      .map((r) => ({ ...r, mode: products[r.item].mode }));
    const packs = rows.reduce((sum, r) => sum + r.packs, 0);
    const profile = profileFor(id);
    const score = scoreCamp(profile, rows, plan.days);
    const line = road.legs[i];
    const metres = line
      .slice(1)
      .reduce((sum, p, j) => sum + L.latLng(line[j]).distanceTo(p), 0);
    const minutes =
      Math.max((metres * 0.06) / speed, (road.durations?.[i] || 0) / 60) +
      3 +
      packs * 0.25;
    clock += minutes * 60000;
    return {
      id,
      name: names[id],
      score,
      packs,
      profile,
      finish: clock,
      late: clock > end,
      rows,
    };
  });
  const late = stops.filter((s) => s.late).length,
    margin = Math.floor((end - clock) / 60000);
  const summary =
    road.name +
    " • " +
    road.km +
    " km • " +
    plan.weight +
    " kg • " +
    late +
    " of " +
    stops.length +
    " stops late • " +
    Math.abs(margin) +
    " min " +
    (margin < 0 ? "over deadline" : "to spare") +
    ". " +
    plan.rows.filter((r) => r.gap).length +
    " unmet lines. " +
    stops
      .map(
        (s) =>
          s.name + " (" + s.packs + " packages, priority " + s.score + "/100)",
      )
      .join(", ");
  return { stops, margin, late, summary, start, end, clock };
}
function metric(label, value) {
  return (
    "<div><small>" + label + "</small><strong>" + value + "</strong></div>"
  );
}
function overviewTools(road, plan) {
  const data = missionData(road, plan);
  const timeline = data.stops
    .map(
      (s, i) =>
        '<button data-locate="' +
        i +
        '"><span>' +
        (i + 1) +
        ". " +
        s.name +
        "<small>" +
        s.packs +
        " packages · Priority " +
        s.score +
        '</small></span><b class="' +
        (s.late ? "hot" : "") +
        '">' +
        displayTime(s.finish) +
        (s.late ? " late" : "") +
        "</b></button>",
    )
    .join("");
  return (
    '<section class="metrics">' +
    metric("Delivery stops", road.order.length) +
    metric("Payload", Math.round((plan.weight / plan.capacity) * 100) + "%") +
    metric("Closure in", '<span id="remaining"></span>') +
    metric("Late stops", data.late) +
    '</section><div class="mission-grid">' +
    tripPanel() +
    '<section class="panel timeline"><h2>Estimated finish</h2>' +
    timeline +
    "<p>" +
    Math.abs(data.margin) +
    " min " +
    (data.margin < 0 ? "over deadline" : "to spare") +
    '</p><button data-op="Scenarios">Review scenarios</button></section></div>'
  );
}
function profileEditor() {
  const p = profileFor(village);
  return (
    '<details class="panel"><summary>Priority factors · ' +
    names[village] +
    '</summary><form id="profile">' +
    numeric("people", "Population", p.people, 0) +
    numeric("support", "People needing support", p.support, 0) +
    '<label><input type="checkbox" name="isolated" ' +
    (p.isolated ? "checked" : "") +
    '> Single access road</label><label><input type="checkbox" name="urgent" ' +
    (p.urgent ? "checked" : "") +
    "> Urgent request</label><button>Save factors</button></form><p>Up to 50 points for the share of reported supplies below demand, 25 for the share needing support, 15 for single access and 10 for urgency. Missing quantities are excluded.</p></details>"
  );
}
function numeric(key, label, value, min = 1, max = 1000000) {
  return (
    "<label>" +
    label +
    '<input type="number" required name="' +
    key +
    '" min="' +
    min +
    '" max="' +
    max +
    '" value="' +
    value +
    '"></label>'
  );
}
function missionPage(road, plan) {
  const d = missionData(road, plan);
  const heading = "";
  if (tab === "Settings")
    return (
      heading +
      panel(
        "AWS connections",
        "Configured resources are listed by environment variable. Run the verification to test Lambda.",
        '<p id="config"></p><button id="verify">Verify load with Lambda</button><output id="result"></output><p>See AWS-SETUP.md for configuration. Dispatch records remain in local SQLite.</p>',
      )
    );
  if (tab === "Field team")
    return (
      heading +
      panel(
        "Trip package",
        "Village confirmations update the dispatch record directly.",
        '<button id="driver">Driver view</button> <button id="receiver">Village representative</button><div id="field-note"></div><h3>Delivery records</h3><div id="queue"></div>',
      )
    );
  if (tab === "Impact") {
    const saved = Number.isFinite(road.originalKm)
      ? road.originalKm - road.km
      : null;
    const receipts = state.manifest?.receipts || {};
    const served = d.stops.filter(
      (s) =>
        s.packs &&
        s.rows.filter((r) => r.packs).every((r) => receipts[r.key] === r.packs),
    );
    return (
      heading +
      '<div class="metrics">' +
      metric("Fully delivered stops", served.length) +
      metric(
        "Reported population there",
        served.reduce((a, s) => a + s.profile.people, 0),
      ) +
      metric(
        "Packages received",
        Object.values(receipts).reduce((a, n) => a + n, 0),
      ) +
      metric(
        "Outstanding supply lines",
        plan.rows.filter((r) => r.gap).length,
      ) +
      "</div>" +
      panel(
        "Route comparison",
        "Fuel and CO₂ estimates assume 8 km/L and 2.68 kg CO₂/L.",
        saved === null
          ? "Calculate a new custom route to compare driving distances."
          : table(
              [
                "Entered order",
                "Planned",
                "Distance saved",
                "Fuel saved",
                "CO₂ avoided",
              ],
              [
                [
                  road.originalKm + " km",
                  road.km + " km",
                  saved.toFixed(1) + " km",
                  (saved / 8).toFixed(1) + " L",
                  ((saved / 8) * 2.68).toFixed(1) + " kg",
                ],
              ],
            ),
      )
    );
  }
  if (tab === "Fleet")
    return (
      heading +
      panel(
        "Vehicle allocation preview",
        "Add available trucks to divide the current package plan. Confirm dispatch uses the original single-truck plan.",
        '<form id="fleet"><label>Vehicle ID<input name="vehicle" maxlength="30" required></label>' +
          numeric("kg", "Payload kg", 850) +
          numeric("litres", "Cargo L", 2300) +
          '<button>Add vehicle</button></form><div id="allocation"></div>',
      )
    );
  return (
    heading +
    panel(
      "Closure simulator",
      "Compare the remaining delivery window and available inventory. Forecasts are advisory.",
      '<form id="simulation">' +
        numeric("days", "Isolation days", plan.days, 1, 30) +
        numeric("speed", "Speed cap · km/h", localRead("speed", 25), 1, 100) +
        numeric(
          "minutes",
          "Minutes until closure",
          Math.max(1, Math.round((d.end - d.start) / 60000)),
        ) +
        numeric("kg", "Payload kg", plan.capacity, 1, 5000) +
        numeric("stock", "Stock available %", 100, 0, 100) +
        numeric("count", "Trucks", 1, 1, 20) +
        '<button>Compare</button></form><div id="comparison"></div>',
    ) +
    panel(
      "Weather exposure",
      "Six-hour outlook at the last stop. The dispatcher sets the closure time.",
      '<button id="forecast">Fetch forecast</button> <button id="snow">Simulate snowfall</button><p id="weather"></p>',
    ) +
    panel(
      "Route priorities and disruptions",
      "Distance minimizes driving distance. Priority sorts by score. Balanced weighs nearby stops by urgency. Detours reject candidate roads within 150 m of the incident.",
      '<form id="reroute"><label>Mode<select name="mode"><option value="distance">Distance</option><option value="balanced">Balanced</option><option value="priority">Priority first</option></select></label><label>Incident<select name="incident"><option>None</option><option>Snowfall</option><option>Landslide</option><option>Road blockage</option><option>Bridge damage</option><option>Vehicle breakdown</option></select></label><label>Blocked latitude<input name="lat" type="number" step="any"></label><label>Blocked longitude<input name="lon" type="number" step="any"></label><button>Calculate alternative</button></form><div id="alternative"></div>',
    ) +
    panel(
      "Mission briefing",
      d.summary,
      '<button data-cloud="brief">Ask Bedrock</button> <button data-cloud="alert">Send SNS alert</button> <button data-cloud="sync">Save DynamoDB snapshot</button><p id="result"></p>',
    )
  );
}
function bindOperations() {
  for (const b of document.querySelectorAll("[data-op]"))
    b.onclick = () => {
      tab = b.dataset.op;
      render();
    };
  for (const b of document.querySelectorAll("[data-locate]"))
    b.onclick = () => tripMap.focus(+b.dataset.locate);
  if (getEl("profile"))
    getEl("profile").onsubmit = (e) => {
      e.preventDefault();
      const f = e.target.elements;
      if (+f.support.value > +f.people.value) {
        msg.textContent = "Support count exceeds population.";
        return;
      }
      localSave("profile:" + village, {
        people: +f.people.value,
        support: +f.support.value,
        isolated: f.isolated.checked,
        urgent: f.urgent.checked,
      });
      render();
    };
  const road = currentRoad(),
    plan = state.manifest?.plan || routePlan(),
    d = missionData(road, plan);
  if (getEl("remaining")) {
    const update = () => {
      const n = Math.max(0, Math.floor((d.end - Date.now()) / 60000));
      getEl("remaining").textContent =
        Math.floor(n / 60) + "h " + (n % 60) + "m";
    };
    update();
    window.closureTimer = setInterval(update, 30000);
  }
  if (tab === "Settings") {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((keys) => {
        if (getEl("config"))
          getEl("config").textContent =
            keys.join(" · ") || "Local mode · No AWS resources configured";
      });
    getEl("verify").onclick = async () => {
      try {
        const v = await postMission("/api/cloud-check", { revision });
        getEl("result").textContent = "Verified by " + v.functionName;
      } catch (e) {
        getEl("result").textContent = e.message;
      }
    };
  }
  if (tab === "Field team") bindField(road, plan);
  if (tab === "Fleet") {
    const fleet = localRead("fleet", [
      { name: "Truck 1", kg: plan.capacity, litres: plan.cargoLitres },
    ]);
    const draw = () => {
      const { vehicles, pending } = splitFleet(plan.rows, products, fleet);
      getEl("allocation").innerHTML =
        table(
          ["Vehicle", "Load", "Assigned deliveries", ""],
          vehicles.map((v, i) => [
            escapeText(v.name),
            v.weight + " / " + v.kg + " kg · " + v.volume + " L",
            v.loads
              .map((l) => names[l.stop] + " · " + l.item + " × " + l.packs)
              .join("<br>") || "Available",
            '<button data-drop="' + i + '">Remove</button>',
          ]),
        ) +
        "<p>" +
        pending.reduce((a, r) => a + r.packs, 0) +
        " unassigned packages</p>";
      for (const truck of vehicles.filter((v) => v.loads.length)) {
        const button = document.createElement("button");
        button.textContent = "Optimize " + truck.name + " itinerary";
        const result = document.createElement("p");
        getEl("allocation").append(button, result);
        button.onclick = async () => {
          const assigned = new Set(truck.loads.map((l) => l.stop));
          const stops = road.order
            .map((id, i) => ({
              id,
              name: names[id],
              point: road.stops?.[i].point || road.legs[i].at(-1),
            }))
            .filter((s) => assigned.has(s.id));
          result.textContent = "Checking roads…";
          try {
            const route = await postMission("/api/routes", {
              depot: road.depot || { name: "Manali", point: road.legs[0][0] },
              stops,
            });
            result.textContent =
              route.km + " km · " + route.stops.map((s) => s.name).join(" → ");
          } catch (err) {
            result.textContent = err.message;
          }
        };
      }
      for (const b of document.querySelectorAll("[data-drop]"))
        b.onclick = () => {
          fleet.splice(+b.dataset.drop, 1);
          localSave("fleet", fleet);
          draw();
        };
    };
    draw();
    getEl("fleet").onsubmit = (e) => {
      e.preventDefault();
      const f = e.target.elements;
      fleet.push({
        name: f.vehicle.value,
        kg: +f.kg.value,
        litres: +f.litres.value,
      });
      localSave("fleet", fleet);
      draw();
      e.target.reset();
    };
  }
  if (tab !== "Scenarios") return;
  getEl("simulation").onsubmit = (e) => {
    e.preventDefault();
    const f = e.target.elements,
      output = getEl("comparison");
    try {
      const catalog = state.catalog.map((p) => ({
        ...p,
        available: Math.floor((p.available * f.stock.value) / 100),
      }));
      const days = +f.days.value,
        count = +f.count.value;
      const test = planTrip({
        ...state,
        villages: routeVillages(),
        catalog,
        manual: {},
        days,
        capacity: Math.min(5000, count * f.kg.value),
        cargoLitres: Math.min(100000, count * plan.cargoLitres),
      });
      const sim = missionData(road, test, {
        speed: +f.speed.value,
        start: d.start,
        end: d.start + 60000 * f.minutes.value,
      });
      const line = (p, x) => [
        p.weight + " kg",
        p.rows.filter((r) => r.gap).length,
        x.late,
        Math.abs(x.margin) + " min " + (x.margin < 0 ? "late" : "spare"),
      ];
      output.innerHTML =
        table(
          ["Plan", "Load", "Unmet lines", "Late stops", "Margin"],
          [
            ["Current", ...line(plan, d)],
            ["Scenario", ...line(test, sim)],
          ],
        ) +
        "<p>Latest estimated departure " +
        new Date(sim.end - (sim.clock - sim.start)).toLocaleString() +
        ". Combined capacity capped at 5,000 kg / 100,000 L. Single itinerary, automatic allocation using current depot stock.</p>";
    } catch (err) {
      output.textContent = err.message;
    }
  };
  const best = document.createElement("button");
  best.textContent = "Compare convoy options";
  getEl("simulation").after(best);
  best.onclick = () => {
    const f = getEl("simulation").elements;
    if (!getEl("simulation").reportValidity()) return;
    getEl("simulation").requestSubmit();
    const options = [];
    for (let count = 1; count <= +f.count.value; count++) {
      const catalog = state.catalog.map((p) => ({
        ...p,
        available: Math.floor((p.available * f.stock.value) / 100),
      }));
      const candidate = planTrip({
        ...state,
        villages: routeVillages(),
        catalog,
        manual: {},
        days: +f.days.value,
        capacity: Math.min(5000, count * f.kg.value),
        cargoLitres: Math.min(100000, count * plan.cargoLitres),
      });
      const split = splitFleet(
        candidate.rows,
        products,
        Array.from({ length: count }, () => ({
          kg: +f.kg.value,
          litres: plan.cargoLitres,
        })),
      );
      if (split.pending.length) continue;
      const timeline = missionData(road, candidate, {
        speed: +f.speed.value,
        start: d.start,
        end: d.start + 60000 * f.minutes.value,
      });
      options.push({
        count,
        gaps: candidate.rows.filter((r) => r.gap).length,
        late: timeline.late,
        margin: timeline.margin,
      });
    }
    const choice = options.sort(
      (a, b) => a.late - b.late || a.gaps - b.gaps || a.count - b.count,
    )[0];
    const note = document.createElement("p");
    note.textContent = choice
      ? "Best tested convoy by late stops, shortages and fleet size · " +
        choice.count +
        " truck(s), " +
        choice.gaps +
        " unmet lines, " +
        choice.late +
        " late stops. " +
        (choice.margin < 0
          ? "Leave at least " +
            -choice.margin +
            " minutes earlier for this itinerary."
          : "Estimated margin " + choice.margin + " minutes.")
      : "No package split fit these vehicles.";
    getEl("comparison").append(note);
  };
  const weather = getEl("weather");
  function showWeather(values, source) {
    const result = exposure(values);
    weather.textContent =
      source +
      " · " +
      result.level +
      " exposure · " +
      (result.flags.join(", ") || "No thresholds crossed") +
      ". " +
      values.temp +
      " °C, " +
      values.snow.toFixed(1) +
      " cm snow, " +
      values.wind +
      " km/h wind, " +
      values.visibility +
      " m visibility.";
  }
  getEl("snow").onclick = () => {
    showWeather({ temp: -5, snow: 8, wind: 42, visibility: 500 }, "Simulation");
    getEl("simulation").elements.minutes.value = 30;
    getEl("simulation").elements.speed.value = 12;
    getEl("simulation").requestSubmit();
  };
  getEl("forecast").onclick = async () => {
    const [latitude, longitude] = road.legs.at(-1).at(-1);
    weather.textContent = "Checking Open-Meteo…";
    try {
      const r = await fetch(
        "https://api.open-meteo.com/v1/forecast?" +
          new URLSearchParams({
            latitude,
            longitude,
            hourly: "temperature_2m,snowfall,wind_speed_10m,visibility",
            forecast_hours: 6,
          }),
        { signal: AbortSignal.timeout(12000) },
      );
      const { hourly: h } = await r.json();
      if (
        !h ||
        [
          ...h.temperature_2m,
          ...h.visibility,
          ...h.snowfall,
          ...h.wind_speed_10m,
        ].some((v) => !Number.isFinite(v))
      )
        throw Error();
      showWeather(
        {
          temp: Math.min(...h.temperature_2m),
          snow: h.snowfall.reduce((a, b) => a + b, 0),
          wind: Math.max(...h.wind_speed_10m),
          visibility: Math.min(...h.visibility),
        },
        "Open-Meteo · " +
          d.stops.at(-1).name +
          " · " +
          new Date().toLocaleString(),
      );
    } catch {
      weather.textContent =
        "Forecast unavailable. Check connectivity or use the labelled simulation.";
    }
  };
  getEl("reroute").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target.elements,
      out = getEl("alternative"),
      incident = f.incident.value;
    if (incident === "Vehicle breakdown") {
      out.textContent =
        "Hold departure and review replacement vehicles in Fleet.";
      return;
    }
    if (incident !== "None" && (!f.lat.value || !f.lon.value)) {
      out.textContent = "Enter both incident coordinates.";
      return;
    }
    const pending = d.stops
      .map((s, i) => ({
        ...s,
        point: road.stops?.[i].point || road.legs[i].at(-1),
      }))
      .filter(
        (s) =>
          !state.manifest ||
          !s.packs ||
          s.rows.some(
            (r) => r.packs && !Object.hasOwn(state.manifest.receipts, r.key),
          ),
      );
    if (!pending.length) {
      out.textContent = "All deliveries recorded.";
      return;
    }
    out.textContent = "Comparing mapped roads…";
    try {
      const depot = state.manifest
        ? { name: "Truck", point: localRead("gps:" + state.manifest.id, null) }
        : road.depot || { name: "Manali", point: road.legs[0][0] };
      if (!depot.point)
        throw Error("Record the truck position in Field team first.");
      const result = await postMission("/api/routes", {
        depot,
        stops: pending.map(({ name, point }) => ({ name, point })),
        scores: pending.map((s) => s.score),
        mode: f.mode.value,
        block: incident === "None" ? null : [+f.lat.value, +f.lon.value],
      });
      out.textContent =
        result.km +
        " km · " +
        result.stops.map((s) => s.name).join(" → ") +
        " ";
      const use = document.createElement("button");
      use.textContent = state.manifest ? "Preview remaining trip" : "Use route";
      use.onclick = () => applyCustom(result);
      out.append(use);
    } catch (err) {
      out.textContent = err.message;
    }
  };
  for (const button of document.querySelectorAll("[data-cloud]"))
    button.onclick = async () => {
      const action = button.dataset.cloud;
      if (
        action !== "brief" &&
        !(await askHere(
          button,
          "Send this mission summary to the configured AWS resource?",
        ))
      )
        return;
      const output = getEl("result");
      output.textContent = "Contacting AWS…";
      try {
        output.textContent = (
          await postMission("/api/operations", {
            action,
            summary: d.summary + " " + weather.textContent,
          })
        ).message;
      } catch (e) {
        output.textContent = e.message;
      }
    };
}
function postMission(path, data) {
  return routeRequest(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}
function bindField(road, plan) {
  const m = state.manifest;
  if(account.role==="dispatcher"){getEl("driver").hidden=true;getEl("receiver").hidden=true;}
  if (!m) {
    getEl("field-note").textContent =
      "Confirm a dispatch to create a field package.";
    getEl("driver").disabled = getEl("receiver").disabled = true;
    return;
  }
  const key = "queue:" + m.id;
  const gps = localRead("gps:" + m.id, null);
  if (gps)
    getEl("field-note").textContent =
      "Last driver position · " + gps.join(", ");
  for (const role of ["driver", "receiver"])
    getEl(role).onclick = () => {
      openField(m.id,role);
    };
  const pending = localRead(key, {});
  const queue=getEl('queue')
  queue.innerHTML=account.role==='dispatcher'?receiptGroups(m):receiptGroups(m,true)||'Open Dispatch record for all receipts and corrections.'
  for(const photo of Object.values(account.trips.find(t=>t.id===m.id)?.proofs||{})){
    const image=document.createElement('img');image.src=photo;image.width=130;image.alt='Delivery evidence';queue.append(image)
  }
  for(const entry of Object.values(pending)){
    if(entry.photo){
      const image=document.createElement('img')
      image.src=entry.photo
      image.width=110
      image.alt='Field delivery evidence'
      queue.append(image)
    }
  }
}

getEl("collapse").onclick = () => {
  document.body.classList.toggle("compact-nav");
  window.dispatchEvent(new Event("resize"));
};
