(async () => {
  const fieldRole = location.hash === "#driver" ? "driver" : "receiver";
  const copy = JSON.parse(
    sessionStorage.getItem(
      "field:" +
        fieldRole +
        ":" +
        new URLSearchParams(location.search).get("id"),
    ) || "null",
  );
  const trip =
    copy?.token && copy.token === sessionStorage.getItem("setuToken")
      ? copy.trip
      : null;
  const notice = document.querySelector("#notice");
  function clearTrip() {
    sessionStorage.removeItem("field:driver:" + trip.id);
    document.querySelector("#field").replaceChildren();
    location.replace("/");
  }
  if (trip && fieldRole === "driver") {
    try {
      const data = await teamCall();
      const live = data.trips.find((t) => t.id === trip.id);
      if (
        !live ||
        !["driver", "admin"].includes(data.role) ||
        live.driver.version !== trip.driver?.version
      ) {
        clearTrip();
        return;
      }
    } catch {
      notice.textContent = "Reconnect to verify trip access.";
      return;
    }
  }
  const field = document.querySelector("#field");
  function add(tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    field.append(el);
    return el;
  }
  if ("serviceWorker" in navigator)
    navigator.serviceWorker
      .register("/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then(
        () =>
          (notice.textContent =
            fieldRole === "driver"
              ? "Driver access checked online."
              : "Offline trip available on this browser."),
      );
  if (!trip) add("p", "Open a trip from Field team first.");
  else {
    const key = "setu:offline:" + trip.id + ":" + copy.token;
    const driver = location.hash === "#driver";
    add("p", trip.id + " · " + (driver ? "Driver" : "Village representative"));
    if (!driver) {
      setInterval(async () => {
        try {
          const data = await teamCall();
          if (!data.trips.some((t) => t.id === trip.id)) location.replace("/");
        } catch {
          notice.textContent =
            "Offline. Reconnect before confirming a receipt.";
        }
      }, 15000);
    }
    if (driver) {
      const watch = add("button", "Start live GPS");
      const output = add("p", "");
      let tracking = null;
      const stop = () => {
        if (tracking !== null) navigator.geolocation.clearWatch(tracking);
        tracking = null;
        watch.textContent = "Start live GPS";
      };
      async function send(point, manual) {
        try {
          await teamCall({
            action: "position",
            id: trip.id,
            version: trip.driver.version,
            point,
            manual,
          });

          output.textContent =
            (manual ? "Manual" : "Live") +
            " position shared · " +
            point.join(", ");
        } catch (err) {
          if (err.status === 403) {
            stop();
            clearTrip();
            return;
          }
          output.textContent = err.message;
        }
      }
      watch.onclick = () => {
        if (tracking !== null) {
          stop();
          output.textContent = "Live GPS stopped.";
          return;
        }
        if (!navigator.geolocation) {
          output.textContent = "GPS unavailable. Enter coordinates below.";
          return;
        }
        tracking = navigator.geolocation.watchPosition(
          (p) => send([p.coords.latitude, p.coords.longitude], false),
          () => {
            stop();
            output.textContent =
              "GPS unavailable. Allow location access or use manual entry.";
          },
          { enableHighAccuracy: true },
        );
        watch.textContent = "Stop live GPS";
      };
      add("h3", "Manual position");
      const form = add("form", "");
      form.innerHTML =
        '<label>Latitude<input name="lat" type="number" min="-90" max="90" step="any" required></label><label>Longitude<input name="lon" type="number" min="-180" max="180" step="any" required></label><button>Save manual position</button>';
      form.onsubmit = (e) => {
        e.preventDefault();
        stop();
        send(
          [form.elements.lat.valueAsNumber, form.elements.lon.valueAsNumber],
          true,
        );
      };
      if (trip.assignment) add("p", trip.assignment.message);
      const canvas = add("canvas", "Route outline");
      canvas.hidden = !!trip.assignment?.hold;
      const alert = add("a", "");
      alert.href = "/";
      alert.setAttribute("role", "alert");
      setInterval(async () => {
        try {
          const fresh = (await teamCall()).trips.find((t) => t.id === trip.id);
          if (!fresh || fresh.driver.version !== trip.driver.version) {
            stop();
            clearTrip();
            return;
          }
          if (
            fresh.assignment?.token !== trip.assignment?.token ||
            fresh.assignment?.message !== trip.assignment?.message
          ) {
            canvas.hidden = true;
            alert.textContent =
              "Itinerary changed. " +
              (fresh?.assignment?.message || "") +
              " Open trips to review.";
            field.prepend(alert);
          }
        } catch {
          notice.textContent =
            "Offline or disconnected. This copy may be outdated.";
        }
      }, 5000);
      canvas.width = 600;
      canvas.height = 320;
      const ctx = canvas.getContext("2d"),
        points = trip.legs.flat();
      const bounds = points.reduce(
        ([a, b, c, d], [x, y]) => [
          Math.min(a, x),
          Math.max(b, x),
          Math.min(c, y),
          Math.max(d, y),
        ],
        [90, -90, 180, -180],
      );
      const [a, b, c, d] = bounds;
      const xy = ([x, y]) => [
        20 + (560 * (y - c)) / (d - c || 1),
        300 - (280 * (x - a)) / (b - a || 1),
      ];
      ctx.strokeStyle = "#245d59";
      ctx.lineWidth = 4;
      for (const point of points) ctx.lineTo(...xy(point));
      ctx.stroke();
      ctx.font = "bold 20px sans-serif";
      trip.legs.forEach((l, i) => ctx.fillText(i + 1, ...xy(l.at(-1))));
      add("small", "Offline route sketch · schematic");
    }
    trip.stops.forEach((s, i) => {
      add("h2", i + 1 + ". " + s.name);
      add("p", s.point.join(", "));
      const code = trip.id + "-" + ((s.originalIndex ?? i) + 1);
      if (driver) {
        const qr = qrcode(0, "M");
        qr.addData(code);
        qr.make();
        add("div", "").innerHTML = qr.createSvgTag(3);
        add("small", "Trip reference " + code);
      }
      let reference, photo;
      const quantities = [];
      const stored = JSON.parse(sessionStorage.getItem(key) || "{}");
      if (!driver && s.rows.some((r) => !r.done)) {
        add(
          "p",
          "Enter the driver reference once. Reduce quantities for short deliveries, or tick Pending for supplies still on the way.",
        );
        reference = add("input", "");
        reference.placeholder = "Enter trip QR reference";
        photo = add("input", "");
        photo.type = "file";
        photo.accept = "image/*";
        photo.setAttribute("capture", "environment");
      }
      for (const row of s.rows) {
        add(
          "p",
          row.name + " × " + row.packs + (row.done ? " · Recorded" : ""),
        );
        if (driver || row.done) continue;
        const input = add("input", "");
        input.type = "number";
        input.min = 0;
        input.max = row.packs;
        input.required = true;
        input.value = stored[row.key]?.count ?? row.packs;
        input.setAttribute("aria-label", "Received " + row.name);
        const label = add("label", " Pending ");
        const defer = document.createElement("input");
        defer.type = "checkbox";
        defer.onchange = () => {
          input.disabled = defer.checked;
        };
        label.prepend(defer);
        quantities.push({ row, input, defer });
      }
      if (quantities.length) {
        const button = add("button", "Review village receipt");
        const feedback = add("p", "");
        button.onclick = async () => {
          const selected = quantities.filter(
            (q) => !q.defer.checked && !q.row.done,
          );
          if (!selected.length) {
            feedback.textContent = "Select at least one delivered item.";
            return;
          }
          if (selected.some((q) => !q.input.reportValidity())) return;
          reference.setCustomValidity("");
          if (reference.value.trim() !== code) {
            feedback.textContent =
              "Check the driver QR reference for this stop.";
            reference.focus();
            return;
          }
          let proof = "";
          if (photo.files[0]) {
            try {
              const image = await createImageBitmap(photo.files[0]);
              const canvas = document.createElement("canvas");
              canvas.width = 400;
              canvas.height = Math.min(600, (400 * image.height) / image.width);
              canvas
                .getContext("2d")
                .drawImage(image, 0, 0, canvas.width, canvas.height);
              proof = canvas.toDataURL("image/jpeg", 0.65);
            } catch {
              feedback.textContent = "Choose another image.";
              return;
            }
          }
          const queue = JSON.parse(sessionStorage.getItem(key) || "{}");
          for (const { row } of quantities) delete queue[row.key];
          selected.forEach(({ row, input }, index) => {
            queue[row.key] = {
              photo: index === 0 ? proof : "",
              count: input.valueAsNumber,
              time: new Date().toLocaleString(),
            };
          });
          try {
            sessionStorage.setItem(key, JSON.stringify(queue));
          } catch {
            feedback.textContent = "Storage full. Try without a photo.";
            return;
          }
          const payload = {
            action: "confirm-delivery",
            id: trip.id,
            index: s.originalIndex ?? i,
            reference: code,
            entries: Object.fromEntries(
              selected.map(({ row }) => [row.key, queue[row.key]]),
            ),
          };
          const confirm = document.createElement("button"),
            cancel = document.createElement("button");
          feedback.textContent =
            s.name +
            " · " +
            selected
              .map(
                ({ row }) =>
                  row.name +
                  " " +
                  payload.entries[row.key].count +
                  "/" +
                  row.packs,
              )
              .join(" · ") +
            ". Unselected items stay pending.";
          confirm.textContent = "Confirm and send to dispatcher";
          cancel.textContent = "Edit quantities";
          feedback.append(confirm, cancel);
          const lock = (value) => {
            button.disabled = reference.disabled = photo.disabled = value;
            for (const q of quantities) {
              q.defer.disabled = value || q.row.done;
              q.input.disabled = value || q.row.done || q.defer.checked;
            }
          };
          lock(true);
          cancel.onclick = () => {
            feedback.replaceChildren();
            lock(false);
          };
          confirm.onclick = async () => {
            cancel.disabled = confirm.disabled = true;
            try {
              await teamCall(payload);
            } catch (err) {
              feedback.textContent =
                "Receipt not confirmed. Check the trip and connection, then retry. " +
                err.message;
              lock(false);
              return;
            }
            for (const q of selected) q.row.done = true;
            lock(false);
            button.hidden = quantities.every((q) => q.row.done);
            feedback.textContent =
              "Receipt recorded for " + s.name + ". Sent to dispatcher.";
          };
        };
      }
    });
  }
})();
