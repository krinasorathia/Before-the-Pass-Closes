const heldTrips = new Map();
const gate = getEl("gate");
const labels = {
  dispatcher: "Dispatcher",
  admin: "Admin",
  driver: "Driver",
  village: "Village representative",
};
let account, boardMap, selectedTrip, refreshTimer;
let privateMode = false;
function loginView() {
  gate.innerHTML = `<section class="access"><div class="mountain"><img src="setu-logo.png" alt="SETU"><h1>Mountain supply<br>operations</h1></div><form id="sign"><h2>Sign in to SETU</h2><p>Select a demo account to fill its credentials.</p><div class="accounts">${Object.entries(
    {
      ...labels,
      driver: "Driver 1",
      driver2: "Driver 2",
      village: "Prini · Village rep",
      jagatsukh: "Jagatsukh · Village rep",
    },
  )
    .map(
      ([id, name]) =>
        '<button type="button" data-account="' + id + '">' + name + "</button>",
    )
    .join(
      "",
    )}</div><label>Username<input name="role" required autocomplete="username"></label><label>Password<input name="password" type="password" required autocomplete="current-password"></label><button class="primary">Sign in</button><button type="button" id="register">Create account</button><button type="button" id="forgot-password">Forgot password?</button><output></output></form></section>`;
  const form = getEl("sign");
  if (privateMode) {
    form.querySelector(".accounts").remove();
    form.querySelector("p").textContent = "Use your approved account.";
  }
  getEl("register").onclick = registration;
  getEl("forgot-password").onclick = forgotPassword;
  for (const b of gate.querySelectorAll("button[data-account]"))
    b.onclick = () => {
      const id = b.dataset.account;
      form.elements.role.value =
        id === "driver2"
          ? "demo:driver2"
          : id === "jagatsukh"
            ? "demo:jagatsukh"
            : id;
      form.elements.password.value = {
        admin: "Admin24",
        driver: "Drive24",
        driver2: "Drive24",
        dispatcher: "Dispatch24",
        village: "Village24",
        jagatsukh: "Village24",
      }[id];
    };
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const result = await teamCall(
        Object.fromEntries(new FormData(form)),
        "/api/login",
      );
      sessionStorage.setItem("setuToken", result.token);
      location.reload();
    } catch (err) {
      form.querySelector("output").textContent = err.message;
    }
  };
}
function preferences() {
  const p = account.preferences;
  return panel(
    "My account",
    escapeText(account.assignedVillage || labels[account.role]),
    `<form id="preferences"><label>Display name<input name="display" required maxlength="45" value="${escapeText(p.name || labels[account.role])}"></label><label>Tracking refresh<select name="refresh"><option value="15">15 seconds</option><option value="5" ${p.refresh === 5 ? "selected" : ""}>5 seconds</option></select></label><label><input type="checkbox" name="compact" ${p.compact ? "checked" : ""}> Compact spacing</label><button class="primary">Save settings</button></form>`,
  );
}
function updateIdentity() {
  document.body.classList.toggle("dense", !!account.preferences.compact);
  document.querySelector(".local").innerHTML =
    "<span>" +
    escapeText(account.preferences.name || labels[account.role]) +
    (account.role === "driver" ? " · " + escapeText(account.username) : "") +
    (account.assignedVillage
      ? " · " + escapeText(account.assignedVillage)
      : "") +
    '</span><button id="logout">Sign out</button>';
  getEl("logout").onclick = async () => {
    try {
      await teamCall({}, "/api/logout");
    } finally {
      clearSession();
      location.href = "/";
    }
  };
}
function bindPreferences() {
  getEl("preferences").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    account = await teamCall({
      action: "settings",
      name: f.display.value,
      refresh: +f.refresh.value,
      compact: f.compact.checked,
    });
    updateIdentity();
    msg.textContent = "Settings saved.";
  };
}
function openField(id, role) {
  const trip = account.trips.find((t) => t.id === id);
  if (!trip) {
    msg.textContent = "Refresh trips to load this dispatch.";
    return;
  }
  sessionStorage.setItem(
    "field:" + role + ":" + id,
    JSON.stringify({
      token: sessionStorage.getItem("setuToken"),
      trip: role === "driver" ? drivingPlan(trip) : trip,
    }),
  );
  const opened = window.open(
    "/field.html?id=" + encodeURIComponent(id) + "#" + role,
    "_blank",
  );
  if (opened) fieldWindows.add(opened);
  if (role === "driver") sessionStorage.removeItem("field:driver:" + id);
}
function driverLabel(name) {
  const d = account.drivers.find((d) => d.username === name);
  return d ? d.name + " · " + name : "Unassigned";
}
function assignmentControls(t, detail) {
  const box = document.createElement("form");
  box.id = "assign-driver";
  box.innerHTML =
    '<label>Assigned driver<select name="driver"></select></label><button class="primary" disabled>Assign driver</button><output role="status"></output>';
  const select = box.elements.driver,
    button = box.querySelector("button"),
    output = box.querySelector("output");
  select.add(new Option("Unassigned", ""));
  for (const d of account.drivers) {
    const count = account.trips.filter(
      (trip) => trip.driver.username === d.username && trip.id !== t.id,
    ).length;
    select.add(
      new Option(
        driverLabel(d.username) + (count ? " · " + count + " other trips" : ""),
        d.username,
      ),
    );
  }
  select.value = t.driver.username || "";
  if (!account.drivers.length)
    output.textContent = "Admin must enable a driver in Settings first.";
  select.onchange = () => {
    button.disabled = select.value === (t.driver.username || "");
    button.textContent = !select.value
      ? "Unassign driver"
      : t.driver.username
        ? "Reassign driver"
        : "Assign driver";
    output.textContent =
      t.driver.username && !button.disabled
        ? "The previous driver will lose access. A fresh position will be required."
        : "";
  };
  box.onsubmit = async (e) => {
    e.preventDefault();
    if (button.disabled) return;
    button.disabled = select.disabled = true;
    try {
      account = await teamCall({
        action: "assign-driver",
        id: t.id,
        driver: select.value || null,
        version: t.driver.version,
      });
      if (!box.isConnected) return;
      renderTracker();
      getEl("assign-driver").querySelector("output").textContent = select.value
        ? "Assigned to " + driverLabel(select.value) + "."
        : "Driver removed.";
    } catch (err) {
      button.disabled = select.disabled = false;
      output.textContent = err.message;
    }
  };
  detail.querySelector("#monitor").before(box);
}
function renderTracker() {
  const list = getEl("trip-list");
  if (!list) return;
  const trips = account.trips;
  if (account.role === "driver")
    for (const t of trips) heldTrips.set(t.id, t.driver.version);
  const selected = trips.find((t) => t.id === selectedTrip) || trips[0];
  list.innerHTML =
    trips
      .map((t) => {
        const done = t.stops.filter(
          (s) => s.rows.length && s.rows.every((r) => r.done),
        ).length;
        return `<button data-track="${t.id}" aria-pressed="${t === selected}"><b>${t.number} · ${escapeText(t.name)}</b>${["admin", "dispatcher"].includes(account.role) ? "<small>" + escapeText(driverLabel(t.driver.username)) + "</small>" : ""}<small>${t.status || (t.driver && !t.driver.username ? "Awaiting driver" : "Assigned")} · ${done}/${t.stops.length} stops recorded</small><small>${t.location ? t.location.source + " · " + new Date(t.location.time).toLocaleTimeString() : "Awaiting GPS"}</small></button>`;
      })
      .join("") || "<p>No active deliveries for this account.</p>";
  for (const b of list.querySelectorAll("button"))
    b.onclick = () => {
      selectedTrip = b.dataset.track;
      renderTracker();
    };
  const detail = getEl("track-detail");
  boardMap?.remove();
  boardMap = null;
  detail.replaceChildren();
  if (!selected) return;
  const t = drivingPlan(selected),
    position = t.location;
  detail.innerHTML =
    "<h2>" +
    escapeText(t.name) +
    (account.role === "village"
      ? " · " + escapeText(t.number)
      : " · " + t.weight + " kg") +
    " </h2><p>" +
    t.id +
    " · " +
    (position
      ? position.point.join(", ") +
        " · " +
        new Date(position.time).toLocaleString()
      : "Awaiting position") +
    '</p><div id="monitor"></div><div id="trip-actions"></div>' +
    table(
      ["Stop", "Received / sent", "Status"],
      t.stops.map((s) => [
        escapeText(s.name),
        s.rows.reduce((a, r) => a + (r.received || 0), 0) +
          " / " +
          s.rows.reduce((a, r) => a + r.packs, 0),
        !s.rows.length
          ? "No load"
          : s.rows.some((r) => !r.done)
            ? "Pending"
            : s.rows.some((r) => r.received < r.packs)
              ? "Short"
              : "Delivered",
      ]),
    );
  if (["admin", "dispatcher"].includes(account.role))
    assignmentControls(t, detail);
  if (t.assignment) {
    const banner = document.createElement("p");
    banner.className = "route-alert";
    banner.textContent =
      t.assignment.message +
      " " +
      (t.assignment.legs?.length ? t.stops.map((s) => s.name).join(" → ") : "");
    detail.prepend(banner);
  }
  boardMap = L.map("monitor", { scrollWheelZoom: false });
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap contributors",
  }).addTo(boardMap);
  const line = L.polyline(t.legs.flat(), {
    color: "#26766d",
    opacity: t.assignment?.hold ? 0 : 1,
  }).addTo(boardMap);
  const bounds = line.getBounds();
  t.stops.forEach((s) =>
    L.circleMarker(s.point, { radius: 5 })
      .bindTooltip(escapeText(s.name))
      .addTo(boardMap),
  );
  if (position) {
    L.circleMarker(position.point, {
      color: "#b95115",
      radius: 10,
      fillOpacity: 0.9,
    })
      .addTo(boardMap)
      .bindTooltip("Truck · " + position.source, { permanent: true });
    bounds.extend(position.point);
  }
  boardMap.fitBounds(bounds, { padding: [28, 28], maxZoom: 14 });
  function action(label, handler) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = handler;
    getEl("trip-actions").append(b);
  }
  if (["admin", "dispatcher"].includes(account.role))
    action("Open dispatch", () =>
      t.current ? goDispatch() : switchTrip(t.id),
    );
  if (["driver", "admin"].includes(account.role)) {
    const next = t.stops.find((s) => s.rows.some((r) => !r.done));
    if (next && !t.assignment?.hold)
      action("Directions to " + next.name, () =>
        showDirections(t, t.stops.indexOf(next)),
      );
    action("Report SOS", () => openEmergency(t.id, "SOS"));
    action("Driver view · GPS & QR", () => openField(t.id, "driver"));
    for (const status of ["In transit", "Delayed", "Arrived", "Finished"])
      action(status, async () => {
        try {
          await teamCall({
            action: "status",
            id: t.id,
            version: t.driver.version,
            status,
          });
        } catch (err) {
          msg.textContent = err.message;
        }
        await refreshBoard();
      });
  }
  if (["admin", "village"].includes(account.role))
    action("Receive supplies", () => openField(t.id, "receiver"));
}
function goDispatch() {
  tab = "Dispatch record";
  render();
}
async function switchTrip(id) {
  try {
    await teamCall({ action: "switch", revision, id });
    location.href = id ? "/?record=1" : "/";
  } catch (err) {
    msg.textContent = err.message;
  }
}
function renderMessages() {
  if (getEl("open-count"))
    getEl("open-count").textContent =
      account.incidents.filter((r) => r.status !== "Resolved").length +
      " unresolved incidents";
  const el = getEl("messages");
  if (el)
    el.innerHTML =
      account.notices
        .map(
          (n) =>
            "<p><b>" +
            labels[n.role] +
            " · " +
            escapeText(n.trip) +
            "</b> " +
            escapeText(n.message) +
            "<small>" +
            new Date(n.stamp).toLocaleString() +
            "</small></p>",
        )
        .join("") || "No reports yet.";
}
async function refreshBoard() {
  const previous =
    account.trips.find((t) => t.id === selectedTrip) || account.trips[0];
  account = await teamCall();
  const latest = account.trips.find((t) => t.id === previous?.id);
  if (
    previous?.assignment?.token !== latest?.assignment?.token ||
    previous?.assignment?.message !== latest?.assignment?.message
  )
    document.querySelector("dialog.directions")?.close();
  if (getEl("trip-list")) {
    const assign = getEl("assign-driver");
    if (
      assign &&
      (assign.contains(document.activeElement) ||
        !assign.querySelector("button").disabled ||
        assign.elements.driver.disabled)
    )
      return;
    if (account.role === "driver") syncDriverChoices(getEl("notice-form"));
    renderTracker();
    renderMessages();
  }
}
function syncDriverChoices(form) {
  const select = form.elements.trip,
    old = select.value;
  select.replaceChildren(
    ...account.trips.map((t) => new Option(t.number + " · " + t.name, t.id)),
  );
  if (account.trips.some((t) => t.id === old)) select.value = old;
  if (!select.length) select.add(new Option("No trips assigned", ""));
  form.querySelector(".primary,button:last-of-type").disabled =
    !account.trips.length;
  if (old !== select.value) select.onchange?.();
}
function board() {
  const el = getEl("board");
  el.innerHTML =
    `<div class="tools">${["admin", "dispatcher"].includes(account.role) && state.manifest ? '<button id="new-trip" class="primary">Plan another trip</button>' : ""}<button id="refresh">Refresh trips</button><button id="emergency-shortcut">Report emergency</button><span id="open-count"></span></div><div class="monitor-grid"><section id="trip-list"></section><section id="track-detail"></section></div>` +
    panel(
      "Team updates",
      "Village updates are visible to the operations team and the assigned village.",
      `<form id="notice-form"><label>Trip<select name="trip"><option value="">General</option>${account.trips.map((t) => '<option value="' + t.id + '">' + t.number + "</option>").join("")}</select></label><label>Report<select name="type"><option>Supply request</option><option>Stock update</option><option>Message</option></select></label><label>Village and details<input name="message" required maxlength="400"></label><button>Send report</button></form><div id="messages"></div>`,
    );
  if (account.role === "village") {
    el.insertAdjacentHTML(
      "afterbegin",
      '<p class="route-alert"><strong>' +
        escapeText(account.assignedVillage) +
        "</strong> · Your deliveries, reports and receipts are limited to this village.</p>",
    );
    el.insertAdjacentHTML(
      "afterbegin",
      panel(
        "Supply request",
        "Enter existing stock and the target or daily use. During dispatch, use Team updates for urgent changes.",
        account.draft
          ? `<form id="supply-request"><label>Village<select name="village">${account.villages.map((v) => '<option value="' + v.id + '">' + escapeText(v.name) + "</option>").join("")}</select></label><label>Supply<select name="item">${account.catalog.map((p) => '<option value="' + p.id + '">' + escapeText(p.name) + " · " + p.unit + " · " + p.mode + "</option>").join("")}</select></label>${numeric("stock", "On hand", 0, 0)}${numeric("need", "Required", 1)}<button class="primary">Submit requirement</button><output></output></form>`
          : "A dispatch is active.",
      ),
    );
    const form = getEl("supply-request");
    if (form)
      form.onsubmit = async (e) => {
        e.preventDefault();
        const f = form.elements;
        try {
          account = await teamCall({
            action: "request",
            revision: account.revision,
            village: f.village.value,
            item: f.namedItem("item").value,
            stock: +f.stock.value,
            need: +f.need.value,
          });
          form.querySelector("output").textContent = "Report saved.";
          renderMessages();
        } catch (err) {
          form.querySelector("output").textContent = err.message;
        }
      };
  }
  if (getEl("new-trip")) getEl("new-trip").onclick = () => switchTrip("");
  getEl("emergency-shortcut").onclick = () =>
    openEmergency(selectedTrip || account.trips[0]?.id || "");
  getEl("refresh").onclick = async () => {
    await refreshBoard();
    if (getEl("assign-driver")) renderTracker();
  };
  const noticeForm = getEl("notice-form");
  if (account.role !== "village") {
    const label = document.createElement("label");
    label.textContent = "Share with";
    const to = document.createElement("select");
    to.name = "destination";
    label.append(to);
    noticeForm.elements.trip.parentElement.after(label);
    const recipients = () => {
      const trip = account.trips.find(
        (t) => t.id === noticeForm.elements.trip.value,
      );
      to.replaceChildren(new Option("Operations team only", ""));
      for (const v of trip ? trip.stops : account.villages)
        to.add(new Option("Team + " + v.name, v.id));
    };
    noticeForm.elements.trip.onchange = recipients;
    recipients();
  }
  if (account.role === "driver") syncDriverChoices(noticeForm);
  noticeForm.onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    try {
      account = await teamCall({
        action: "notice",
        destination: f.destination?.value,
        id: f.trip.value,
        message: f.type.value + " · " + f.message.value,
      });
      f.message.value = "";
      renderMessages();
    } catch (err) {
      msg.textContent = err.message;
    }
  };
  renderTracker();
  renderMessages();
  refreshBoard();
  refreshTimer = setInterval(
    refreshBoard,
    (account.preferences.refresh || 15) * 1000,
  );
}
function clearBoard() {
  clearInterval(refreshTimer);
  boardMap?.remove();
  boardMap = null;
}
function bindPortal() {
  if (operationsTabs.includes(tab))
    getEl("crumb").textContent = labels[account.role];
  clearBoard();
  getEl("reset").hidden = account.role !== "admin";
  if (
    account.role === "dispatcher" &&
    ["Dispatch record", "Field team"].includes(tab)
  ) {
    const page = tab;
    refreshTimer = setInterval(async () => {
      if (
        writing ||
        document.hidden ||
        page !== tab ||
        root.querySelector(".inline-review")
      )
        return;
      const latest = await routeRequest("/api/workspace");
      if (page !== tab || writing || revision === latest.revision) return;
      state = latest.state;
      revision = latest.revision;
      account = await teamCall();
      render();
    }, 3000);
  }
  if (tab === "Emergencies") emergencies();
  if (tab === "Trips") board();
  if (tab === "Settings") {
    root.insertAdjacentHTML("afterbegin", preferences());
    bindPreferences();
    if (account.role === "admin") {
      if (!account.privateMode)
        root.insertAdjacentHTML(
          "beforeend",
          panel(
            "Demo account access",
            "Disabling access signs the account out.",
            [
              "dispatcher",
              "driver",
              "demo:driver2",
              "village",
              "demo:jagatsukh",
            ]
              .map(
                (id) =>
                  '<button data-toggle="' +
                  id +
                  '">' +
                  (account.disabled.includes(id) ? "Enable " : "Disable ") +
                  (id === "demo:driver2"
                    ? "Driver 2"
                    : id === "driver"
                      ? "Driver 1"
                      : id === "village"
                        ? "Prini"
                        : id === "demo:jagatsukh"
                          ? "Jagatsukh"
                          : labels[id]) +
                  "</button>",
              )
              .join(" "),
          ),
        );
      root.insertAdjacentHTML(
        "beforeend",
        panel(
          "Registered accounts",
          "Verify the request and choose one village before enabling access. Disable an account first to change its village.",
          account.members.length
            ? table(
                [
                  "Name",
                  "Username",
                  "Email",
                  "Role",
                  "Village assignment",
                  "Registered",
                  "Access",
                ],
                account.members.map((m) => [
                  escapeText(m.name),
                  escapeText(m.username),
                  escapeText(m.email),
                  labels[m.role],
                  m.role !== "village"
                    ? "—"
                    : "<small>Requested · " +
                      escapeText(m.requested || "Legacy account") +
                      '</small><select aria-label="Village for ' +
                      m.username +
                      '" data-assign="' +
                      m.username +
                      '" ' +
                      (m.enabled ? "disabled" : "") +
                      '><option value="">Choose village</option>' +
                      account.villages
                        .map(
                          (v) =>
                            '<option value="' +
                            escapeText(v.id) +
                            '" ' +
                            (m.village === v.id ? "selected" : "") +
                            ">" +
                            escapeText(v.name) +
                            (v.name === v.id ? "" : " · " + escapeText(v.id)) +
                            "</option>",
                        )
                        .join("") +
                      "</select>",
                  new Date(m.created).toLocaleDateString(),
                  '<button data-member="' +
                    m.username +
                    '">' +
                    (m.enabled ? "Disable" : "Enable") +
                    "</button>",
                ]),
              )
            : "No registrations yet.",
        ),
      );
      const refresh = document.createElement("button");
      refresh.textContent = "Refresh accounts";
      root.lastElementChild.append(refresh);
      showResetRequests(root);
      refresh.onclick = async () => {
        account = await teamCall();
        if (refresh.isConnected) render();
      };
      for (const b of root.querySelectorAll("[data-member]"))
        b.onclick = async () => {
          try {
            account = await teamCall({
              village: root.querySelector(
                '[data-assign="' + b.dataset.member + '"]',
              )?.value,
              action: "member",
              username: b.dataset.member,
              enable: b.textContent === "Enable",
            });
            render();
          } catch (err) {
            msg.textContent = err.message;
          }
        };
      for (const button of root.querySelectorAll("[data-toggle]"))
        button.onclick = async () => {
          const target = button.dataset.toggle;
          if (
            !(await askHere(
              button,
              "Change sign-in access for " + (labels[target] || target) + "?",
            ))
          )
            return;
          account = await teamCall({
            action: "access",
            target,
            enable: account.disabled.includes(target),
          });
          render();
        };
    }
  }
  if (tab === "Impact" && account.role === "admin") {
    const lines = account.trips.flatMap((t) => t.stops.flatMap((s) => s.rows));
    root.insertAdjacentHTML(
      "beforeend",
      '<div class="metrics">' +
        metric("Active dispatches", account.trips.length) +
        metric(
          "Sent packages",
          lines.reduce((n, r) => n + r.packs, 0),
        ) +
        metric(
          "Received",
          lines.reduce((n, r) => n + (r.received || 0), 0),
        ) +
        metric(
          "Short lines",
          lines.filter((r) => r.done && r.received < r.packs).length,
        ) +
        "</div>" +
        panel(
          "Archived trips",
          "Completed deliveries",
          account.archive
            .map(
              (a) =>
                '<a class="pdf-download" href="/api/manifest.pdf?archive=' +
                a.id +
                '">' +
                escapeText(a.title) +
                "</a>",
            )
            .join("") || "No archived deliveries.",
        ),
    );
  }
  if (
    state.manifest &&
    ["Field team", "Dispatch record", "Scenarios"].includes(tab)
  ) {
    const id = state.manifest.id;
    teamCall().then((data) => {
      account = data;
      const t = data.trips.find((t) => t.id === id);
      if (!t) return;
      if (t.location) localSave("gps:" + id, t.location.point);
      const queue = t.queue || {};
      if (
        JSON.stringify(localRead("queue:" + id, {})) !== JSON.stringify(queue)
      ) {
        localSave("queue:" + id, queue);
        if (tab === "Field team" || tab === "Dispatch record") render();
      }
    });
  }
}
function rolePage(page) {
  clearBoard();
  msg.textContent = "";
  getEl("crumb").textContent = labels[account.role];
  for (const b of nav.querySelectorAll("button"))
    b.setAttribute("aria-current", String(b.textContent === page));
  root.innerHTML = '<div class="intro"><h1>' + page + "</h1></div>";
  if (page === "Emergencies") {
    emergencies();
    return;
  }
  if (page === "Settings") {
    root.innerHTML += preferences();
    bindPreferences();
    return;
  }
  if (page === "Village reports") {
    showReports();
    return;
  }
  root.innerHTML += '<div id="board"></div>';
  board();
}
document.addEventListener("click", async (e) => {
  const link = e.target.closest('a[href^="/api/manifest.pdf"]');
  if (!link) return;
  e.preventDefault();
  const response = await fetch(link.href);
  if (!response.ok) {
    msg.textContent = (await response.json()).error;
    return;
  }
  const url = URL.createObjectURL(await response.blob()),
    a = document.createElement("a");
  a.href = url;
  a.download = decodeURIComponent(
    response.headers.get("content-disposition")?.split("UTF-8''")[1] ||
      "SETU-manifest.pdf",
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
});
async function boot() {
  if (!sessionStorage.getItem("setuToken")) {
    privateMode = (await fetch("/login-mode").then((r) => r.json()))
      .privateMode;
    loginView();
    return;
  }
  try {
    account = await teamCall();
  } catch (err) {
    sessionStorage.removeItem("setuToken");
    loginView();
    getEl("sign").querySelector("output").textContent = err.message;
    return;
  }
  if (account.role === "driver") {
    const held = heldTrips;
    const verify = async () => {
      try {
        const current = await teamCall({ action: "my-assignments" });
        if (
          [...held].some(
            ([id, version]) =>
              !current.some((t) => t.id === id && t.version === version),
          )
        )
          location.reload();
        for (const t of current) held.set(t.id, t.version);
      } catch {}
    };
    setInterval(verify, 5000);
    window.addEventListener("focus", verify);
  }
  document.body.classList.remove("locked");
  document.querySelector("header span").firstChild.textContent = "SETU / ";
  if (["admin", "dispatcher"].includes(account.role)) {
    if (location.search.includes("record=1")) tab = "Dispatch record";
    await startWorkspace();
  } else {
    const home = {
      driver: "Assigned trips",
      village: "Incoming deliveries",
    }[account.role];
    getEl("reset").remove();
    const pages = [
      home,
      "Emergencies",
      ...(account.role === "village" ? ["Village reports"] : []),
      "Settings",
    ];
    nav.innerHTML = pages
      .map((name) => "<button>" + name + "</button>")
      .join("");
    nav.onclick = (e) => {
      if (e.target.closest("button")) rolePage(e.target.textContent);
    };
    getEl("home").onclick = (e) => {
      e.preventDefault();
      rolePage(home);
    };
    rolePage(home);
  }
  updateIdentity();
}
boot();

async function showReports(selected, notice = "") {
  const snapshot = await teamCall();
  if (
    !nav
      .querySelector('[aria-current="true"]')
      ?.textContent.includes("Village reports")
  )
    return;
  const v =
    snapshot.villages.find((x) => x.id === selected) || snapshot.villages[0];
  const active = new Set(
    snapshot.trips.flatMap((t) =>
      t.stops.flatMap((s) => s.rows.map((r) => r.key)),
    ),
  );
  const existing = snapshot.catalog.filter((p) =>
    v.reports[p.id]?.some((n) => n !== null),
  );
  const available = snapshot.catalog.filter((p) => !existing.includes(p));
  const row = (p) => {
    const [stock, need] = v.reports[p.id] || [null, null];
    const locked = active.has(v.id + "-" + p.id);
    return [
      escapeText(p.name) +
        "<small>" +
        escapeText(p.unit) +
        " · " +
        (p.mode === "target" ? "Fixed target" : "Daily use") +
        "</small>",
      '<input aria-label="Stock ' +
        p.id +
        '" type="number" min="0" max="1000000" placeholder="Unknown" value="' +
        (stock ?? "") +
        '" ' +
        (locked ? "disabled" : "") +
        ">",
      '<input aria-label="Requirement ' +
        p.id +
        '" type="number" min="1" max="1000000" value="' +
        (need ?? "") +
        '">',
      locked
        ? "Stock via receipts"
        : '<label><input type="checkbox"> Remove</label>',
    ];
  };
  function draw() {
    root.innerHTML =
      '<div class="intro"><h1>Village reports</h1></div>' +
      panel(
        "Stock and requirements",
        "Changes update the shared report. Approved loads keep their original quantities.",
        `
 <label>Village <select id="report-place">${snapshot.villages.map((x) => '<option value="' + x.id + '" ' + (x.id === v.id ? "selected" : "") + ">" + escapeText(x.name) + "</option>").join("")}</select></label>
 <form id="edit-report">
 ${available.length ? '<select id="extra-item" aria-label="Add supply">' + available.map((p) => '<option value="' + p.id + '">' + escapeText(p.name) + "</option>").join("") + '</select><button type="button" id="add-line">Add supply</button>' : ""}
 <div style="width:100%;min-width:0">${table(["Supply", "On hand", "Requirement", ""], existing.map(row))}</div>
 <button class="primary">Save report</button><output role="status">${notice}</output></form>`,
      );
    getEl("report-place").onchange = (e) => showReports(e.target.value);
    const form = getEl("edit-report");
    reportImporter(form, snapshot.catalog, v.name);
    if (getEl("add-line"))
      getEl("add-line").onclick = () => {
        const p = available.splice(
          available.findIndex((p) => p.id === getEl("extra-item").value),
          1,
        )[0];
        existing.push(p);
        const tr = form.querySelector("tbody").insertRow();
        for (const cell of row(p)) tr.insertCell().innerHTML = cell;
        getEl("extra-item").selectedOptions[0].remove();
        if (!available.length) {
          getEl("add-line").remove();
          getEl("extra-item").remove();
        }
        tr.querySelector("input").focus();
      };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const output = form.querySelector("output"),
        changes = [];
      for (const [i, tr] of [...form.querySelectorAll("tbody tr")].entries()) {
        const [stock, need, remove] = tr.querySelectorAll("input");
        const id = existing[i].id,
          prior = v.reports[id];
        if (remove?.checked) {
          if (prior) changes.push({ id, remove: true });
          continue;
        }
        const values = [
          stock.value === "" ? null : stock.valueAsNumber,
          need.value === "" ? null : need.valueAsNumber,
        ];
        if (prior && values.every((n, j) => n === prior[j])) continue;
        if (values[1] === null) {
          output.textContent = "Enter the requirement for " + existing[i].name;
          need.focus();
          return;
        }
        changes.push({ id, stock: values[0], need: values[1] });
      }
      if (!changes.length) {
        output.textContent = "No changes to save.";
        return;
      }
      try {
        await teamCall({
          action: "report",
          village: v.id,
          revision: snapshot.revision,
          changes,
        });
        await showReports(v.id, "Report saved.");
      } catch (err) {
        output.textContent = err.message;
      }
    };
  }
  draw();
}

function showDirections(trip, index) {
  const dialog = document.createElement("dialog");
  dialog.className = "directions";
  dialog.innerHTML =
    '<button class="close">Close</button><h2>Driving directions</h2><label>Destination <select></select></label><div class="leg-map"></div><p></p><a class="primary">Open driving directions in Google Maps ↗</a>';
  document.body.append(dialog);
  const select = dialog.querySelector("select");
  trip.stops.forEach((s, i) =>
    select.add(new Option(i + 1 + ". " + s.name, i)),
  );
  select.value = index;
  dialog.showModal();
  const map = L.map(dialog.querySelector(".leg-map"));
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap contributors",
  }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  function draw() {
    layer.clearLayers();
    const i = +select.value,
      stop = trip.stops[i],
      leg = trip.legs[i];
    const path = L.polyline(leg, { color: "#216c65", weight: 6 }).addTo(layer);
    const bounds = path.getBounds();
    const pin = (point, label, color) => {
      bounds.extend(point);
      L.circleMarker(point, { color, radius: 7, fillOpacity: 1 })
        .addTo(layer)
        .bindTooltip(escapeText(label), { permanent: true });
    };
    pin(leg[0], i ? trip.stops[i - 1].name : "Depot", "#164055");
    pin(stop.point, stop.name, "#be5312");
    if (trip.location) pin(trip.location.point, "Last GPS", "#6451b3");
    map.fitBounds(bounds, { padding: [55, 45], maxZoom: 16 });
    const km =
      leg
        .slice(1)
        .reduce((sum, p, j) => sum + L.latLng(leg[j]).distanceTo(p), 0) / 1000;
    dialog.querySelector("p").textContent =
      "Planned leg · " +
      km.toFixed(1) +
      " km · Destination " +
      stop.point.join(", ") +
      ". Open Maps for turn-by-turn navigation.";
    const query = new URLSearchParams({
      api: "1",
      destination: stop.point.join(","),
      travelmode: "driving",
      dir_action: "navigate",
    });
    if (trip.location) query.set("origin", trip.location.point.join(","));
    const link = dialog.querySelector("a.primary");
    if (trip.assignment?.legs?.length) {
      link.hidden = true;
      link.style.display = "none";
      dialog.querySelector("p").textContent =
        "Assigned detour · " +
        km.toFixed(1) +
        " km. Follow the highlighted route. External navigation may use a different road.";
    }
    link.href = "https://www.google.com/maps/dir/?" + query;
    link.target = "_blank";
    link.rel = "noopener";
  }
  select.onchange = draw;
  draw();
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.onclose = () => {
    map.remove();
    dialog.remove();
  };
}

let emergencyDraft = null;
function openEmergency(id, kind = "Other") {
  emergencyDraft = { id, kind };
  document.querySelectorAll("nav button").forEach((b) => {
    if (
      b.dataset.tab === "Emergencies" ||
      b.textContent.trim() === "Emergencies"
    )
      b.click();
  });
}
function emergencies() {
  const draft = emergencyDraft;
  emergencyDraft = null;
  root.insertAdjacentHTML(
    "beforeend",
    panel(
      "Report an incident",
      "Shared with the operations team and the affected village. This form does not contact public emergency services.",
      `
 <form id="incident"><label>Trip<select name="trip"><option value="">General · no rerouting</option>${account.trips.map((t) => '<option value="' + t.id + '">' + t.number + " · " + escapeText(t.name) + "</option>").join("")}</select></label>
 <label>Priority village<select name="stop"><option value="">Next pending stop</option></select></label>
 <label>Incident type<select name="kind"><option>Road blockage</option><option>Vehicle breakdown</option><option>Medical assistance</option><option>Supply shortage</option><option>SOS</option><option>Other</option></select></label>
 <label>Severity<select name="severity"><option>High</option><option>Critical</option><option>Routine</option></select></label>
 <label>Location or landmark<input name="place" maxlength="120" required></label><button type="button" id="last-gps">Use truck GPS</button>
 <label>Blocked road latitude<input type="number" name="lat" step="any" min="6" max="38"></label><label>Blocked road longitude<input type="number" name="lon" step="any" min="67" max="99"></label><p>For road closures, mark the blocked segment, away from the village and truck. Routes exclude 150 m around this point.</p>
 <label class="long">What happened and what help is needed?<textarea name="details" required maxlength="500" rows="2"></textarea></label><button class="primary">Send report</button><output></output></form>`,
    ) +
      '<section class="panel"><h2>Incident log</h2><select id="incident-filter"><option>Unresolved</option><option>Resolved</option><option>All</option></select> <button id="reload-incidents">Refresh</button><div id="incidents"></div></section>',
  );
  const form = getEl("incident"),
    f = form.elements,
    output = form.querySelector("output"),
    log = getEl("incidents"),
    filter = getEl("incident-filter");
  if (account.role === "driver") syncDriverChoices(form);
  if (account.trips.length === 1) f.trip.value = account.trips[0].id;
  if (draft) {
    f.trip.value = draft.id;
    f.kind.value = draft.kind;
    if (draft.kind === "SOS") {
      f.severity.value = "Critical";
      f.details.value = "Driver requests immediate assistance.";
    }
  }
  function gps() {
    const pos = account.trips.find((t) => t.id === f.trip.value)?.location;
    if (pos) f.place.value = pos.point.join(", ");
    else output.textContent = "No truck position available. Enter a landmark.";
  }
  if (draft?.id && account.trips.find((t) => t.id === draft.id)?.location)
    gps();
  getEl("last-gps").onclick = gps;
  function stopChoices() {
    f.stop.length = 1;
    if (account.role === "village") {
      f.stop.options[0].textContent = account.assignedVillage;
      f.stop.disabled = true;
      return;
    }
    account.trips
      .find((t) => t.id === f.trip.value)
      ?.stops.forEach((s, i) => {
        if (s.rows.some((r) => !r.done)) f.stop.add(new Option(s.name, i));
      });
  }
  stopChoices();
  f.trip.onchange = () => {
    stopChoices();
    f.lat.value = f.lon.value = "";
    f.place.value = "";
    output.textContent = "";
  };
  function draw() {
    const reports = account.incidents
      .filter(
        (r) =>
          filter.value === "All" ||
          (r.status === "Resolved") === (filter.value === "Resolved"),
      )
      .sort(
        (a, b) =>
          ["Critical", "High", "Routine"].indexOf(a.severity) -
          ["Critical", "High", "Routine"].indexOf(b.severity),
      );
    log.replaceChildren();
    if (!reports.length) log.textContent = "No matching reports.";
    for (const r of reports) {
      const card = document.createElement("article");
      card.className = "incident-card " + r.severity;
      card.innerHTML =
        "<strong>#" +
        r.id +
        " · " +
        r.severity +
        " · " +
        r.kind +
        " · " +
        r.status +
        "</strong><p>" +
        escapeText(r.name) +
        " · " +
        escapeText(r.place) +
        " · " +
        labels[r.role] +
        " · " +
        new Date(r.created).toLocaleString() +
        "</p><p>" +
        escapeText(r.details) +
        "</p>" +
        (r.alertState ? "<p role='status'>SNS · " + ({
          off:"Disabled when reported", queued:"Queued", sending:"Sending…",
          retry:"Retry scheduled", accepted:"Accepted by SNS", failed:"Unconfirmed after 3 attempts · Contact dispatch directly",
          resolved:"Resolved before next attempt"
        }[r.alertState] || "Unknown") + "</p>" : "") +
        r.history
          .map(
            (h) =>
              "<p>" +
              h.status +
              " · " +
              labels[h.role] +
              " · " +
              new Date(h.time).toLocaleString() +
              " — " +
              escapeText(h.note) +
              "</p>",
          )
          .join("");
      const active = account.trips.find((t) => t.id === r.trip);
      if (active) {
        const note = document.createElement("p");
        note.textContent =
          "Priority village · " +
          (active.stops[r.stop]?.name || "Route-wide") +
          " · " +
          (active.assignment?.message || "");
        card.append(note);
      }
      if (["admin", "dispatcher"].includes(account.role)) {
        if (active && r.status !== "Resolved") {
          const retry = document.createElement("form");
          retry.innerHTML =
            '<label>Priority<select name="severity"><option>Critical</option><option>High</option><option>Routine</option></select></label><input name="lat" type="number" step="any" placeholder="Block latitude"><input name="lon" type="number" step="any" placeholder="Block longitude"><button>Retry detour</button><output></output>';
          retry.elements.severity.value = r.severity;
          if (r.block) {
            retry.elements.lat.value = r.block[0];
            retry.elements.lon.value = r.block[1];
          }
          retry.oninput = (e) => (e.target.dataset.dirty = "yes");
          retry.onsubmit = async (e) => {
            e.preventDefault();
            const f = retry.elements;
            try {
              account = await teamCall({
                action: "retry-route",
                incident: r.id,
                severity: f.severity.value,
                block:
                  f.lat.value || f.lon.value
                    ? [f.lat.valueAsNumber, f.lon.valueAsNumber]
                    : null,
              });
              draw();
            } catch (err) {
              retry.querySelector("output").textContent = err.message;
            }
          };
          card.append(retry);
        }
        const response = document.createElement("form");
        response.innerHTML =
          '<input aria-label="Response note" placeholder="Response note" required maxlength="300"><button>' +
          { Open: "Acknowledge", Acknowledged: "Resolve", Resolved: "Reopen" }[
            r.status
          ] +
          "</button><output></output>";
        response.onsubmit = async (e) => {
          e.preventDefault();
          try {
            account = await teamCall({
              action: "respond",
              incident: r.id,
              previous: r.status,
              note: response.querySelector("input").value,
            });
            draw();
          } catch (err) {
            response.querySelector("output").textContent = err.message;
          }
        };
        card.append(response);
      }
      log.append(card);
    }
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const button = form.querySelector(".primary");
    button.disabled = true;
    try {
      account = await teamCall({
        action: "incident",
        stop:
          account.role === "village"
            ? null
            : f.stop.value !== ""
              ? +f.stop.value
              : f.stop.options[1]
                ? +f.stop.options[1].value
                : null,
        block:
          f.lat.value || f.lon.value
            ? [f.lat.valueAsNumber, f.lon.valueAsNumber]
            : null,
        id: f.trip.value,
        kind: f.kind.value,
        severity: f.severity.value,
        place: f.place.value,
        details: f.details.value,
      });
      output.textContent = f.trip.value
        ? "Report shared. Check the trip for routing updates."
        : "General report shared. No trip selected for rerouting.";
      form.reset();
      if (account.trips.length === 1) f.trip.value = account.trips[0].id;
      stopChoices();
      filter.value = "Unresolved";
      draw();
    } catch (err) {
      output.textContent = err.message;
    } finally {
      button.disabled = false;
    }
  };
  filter.onchange = draw;
  const reload = async () => {
    try {
      account = await teamCall();
      if (log.isConnected) {
        if (account.role === "driver") syncDriverChoices(form);
        else
          for (const t of account.trips)
            if (!Array.from(f.trip.options).some((o) => o.value === t.id))
              f.trip.add(new Option(t.number + " · " + t.name, t.id));
        draw();
      }
    } catch (err) {
      output.textContent = err.message;
    }
  };
  getEl("reload-incidents").onclick = reload;
  draw();
  reload();
  refreshTimer = setInterval(() => {
    if (
      !log.querySelector(":focus") &&
      ![...log.querySelectorAll("input,select")].some(
        (i) => i.dataset.dirty || (i.type === "text" && i.value),
      )
    )
      reload();
  }, 15000);
}
function drivingPlan(trip) {
  const assignment = trip.assignment;
  if (!assignment?.legs?.length) return trip;
  return {
    ...trip,
    stops: assignment.order.map((i) => ({
      ...trip.stops[i],
      originalIndex: i,
    })),
    legs: assignment.legs,
  };
}
function registration() {
  const form = getEl("sign");
  form.innerHTML =
    '<h2>Create account</h2><label>Full name<input required name="name" maxlength="60"></label><label>Email<input type="email" required name="email"></label><label>Role<select name="role"><option value="driver">Driver</option><option value="village">Village representative</option><option value="dispatcher">Dispatcher</option></select></label><label id="request-village" hidden>Village and district<input name="requested" maxlength="140" placeholder="Village, district, state"></label><small>Admin approval is required before sign-in.</small><label>Username<input name="username" required minlength="3" maxlength="35"></label><label>Password<input type="password" name="password" required minlength="8" maxlength="128" autocomplete="new-password"></label><button class="primary">Create account</button><button type="button">Back to sign in</button><output></output>';
  form.elements.role.onchange = () => {
    const show = form.elements.role.value === "village";
    form.elements.requested.required = show;
    getEl("request-village").style.display = show ? "grid" : "none";
    getEl("request-village").hidden = !show;
  };
  form.elements.role.onchange();
  form.querySelector("[type=button]").onclick = loginView;
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const result = await teamCall(
        Object.fromEntries(new FormData(form)),
        "/api/register",
      );
      loginView();
      getEl("sign").elements.role.value = result.username;
      getEl("sign").querySelector("output").textContent = result.pending
        ? "Registered. Ask Admin to enable your account."
        : "Registered. Enter your password to sign in.";
    } catch (err) {
      form.querySelector("output").textContent = err.message;
    }
  };
}

function forgotPassword() {
  const form = getEl("sign");
  const existing=form.elements.role.value;
  form.innerHTML=`<h2>Forgot password?</h2>
    <p>For approved accounts. The server owner manages the main Admin password separately.</p>
    <label>Username<input name="username" required maxlength="35" autocomplete="username"></label>
    <button class="primary">Request reset</button>
    <button type="button" id="has-code">I have a code</button>
    <button type="button" id="back-sign">Back to sign in</button>
    <output role="status"></output>`;
  form.elements.username.value=existing;
  getEl("back-sign").onclick=loginView;
  function redeem(requested){
    const name=form.elements.username.value;
    form.innerHTML=`<h2>Reset password</h2>
      <p>${requested?"If your account is eligible, the Admin can now see your request. ":""}Contact your Admin privately for a code. It expires 15 minutes after issue.</p>
      <label>Username<input name="username" required maxlength="35" autocomplete="username"></label>
      <label>One-time code<input name="code" required autocomplete="one-time-code" spellcheck="false"></label>
      <label>New password<input type="password" name="password" minlength="12" maxlength="128" required autocomplete="new-password"></label>
      <label>Confirm password<input type="password" name="repeat" minlength="12" maxlength="128" required autocomplete="new-password"></label>
      <button class="primary">Reset password</button>
      <button type="button" id="back-sign">Back to sign in</button><output role="status"></output>`;
    form.elements.username.value=name;
    getEl("back-sign").onclick=loginView;
    form.onsubmit=async e=>{
      e.preventDefault();
      const f=form.elements;
      const output=form.querySelector("output"),button=form.querySelector(".primary");
      if(f.password.value!==f.repeat.value){output.textContent="Passwords must match.";return;}
      button.disabled=true;
      try{
        const username=f.username.value;
        await teamCall({action:"reset",username,code:f.code.value,password:f.password.value},"/api/password-reset");
        loginView();
        getEl("sign").elements.role.value=username;
        getEl("sign").querySelector("output").textContent="Password updated. Sign in again.";
      }catch(err){output.textContent=err.message;}
      finally{button.disabled=false;}
    };
  }
  getEl("has-code").onclick=()=>redeem(false);
  form.onsubmit=async e=>{
    e.preventDefault();
    const button=form.querySelector(".primary");
    button.disabled=true;
    try{
      await teamCall({action:"request",username:form.elements.username.value},"/api/password-reset");
      if(button.isConnected)redeem(true);
    }catch(err){form.querySelector("output").textContent=err.message;}
    finally{button.disabled=false;}
  };
}
function showResetRequests(root) {
  if(account.username!=="admin"||!account.resets?.length)return;
  root.insertAdjacentHTML("beforeend",panel("Password reset requests",
    "Verify the person through a trusted contact before issuing a code. Send it privately, never in an emergency alert.",
    '<div id="reset-requests"></div>'));
  const box=getEl("reset-requests");
  for(const item of account.resets){
    const row=document.createElement("div"), b=document.createElement("button"),out=document.createElement("output");
    row.append(item.username+" ",b,out);box.append(row);
    b.textContent=item.issued?"Replace code":"Issue code";
    b.onclick=async()=>{
      if(!await askHere(b,"Have you verified the identity of "+item.username+"? Any previous code will expire."))return;
      b.disabled=true;
      try{
        const {code}=await teamCall({action:"issue-reset",username:item.username});
        b.textContent="Replace code";
        const value=document.createElement("code"),hide=document.createElement("button");
        value.textContent=code;hide.textContent="Hide";
        hide.onclick=()=>out.replaceChildren();
        out.replaceChildren(" Valid for 15 minutes · ",value," ",hide);
        setTimeout(()=>{if(value.isConnected)out.replaceChildren();},60000);
      }catch(err){out.textContent=err.message;}
      finally{b.disabled=false;}
    };
  }
}
