(() => {
  if (!sessionStorage.getItem("setuToken")) return;
  const host = document.createElement("setu-chat");
  document.body.append(host);
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
 :host{position:fixed;right:18px;bottom:18px;z-index:2600;font:14px/1.45 system-ui;color:#14373b;max-width:calc(100vw - 24px)}
 *{box-sizing:border-box}button,select,input{font:inherit;min-width:0;color:inherit;border:1px solid #d3dfdd;border-radius:9px;background:white;padding:9px;cursor:pointer}
 input{cursor:text;flex:1}button:hover{filter:brightness(.95)}button:focus-visible,input:focus,select:focus{outline:3px solid #eab66c}
 #launch,form button{background:#135953;color:white;font-weight:650;border:0}#launch{padding:13px 19px;border-radius:30px;box-shadow:0 5px 18px #10333136}
 #panel{width:min(408px,calc(100vw - 36px));height:min(625px,calc(100dvh - 40px));display:flex;flex-direction:column;border-radius:17px;overflow:hidden;background:#f6f8f6;box-shadow:0 14px 70px #0e363644;border:1px solid #d8e2e1}
 [hidden]{display:none!important}header,form,.row{display:flex;align-items:center;gap:8px;padding:12px 14px;background:white}
 header{background:#123c40;color:white}header div{flex:1}strong{font-size:16px}small{display:block;font-size:12px}header small{color:#c6dfd9}
 header button{background:transparent;color:white;border:0;font-size:20px}
 .row{border-bottom:1px solid #dde5e2}label{flex:1;min-width:0;font-size:12px}select{display:block;width:100%;font-size:13px;margin-top:3px}
 #log{flex:1;overflow:auto;padding:14px}p{white-space:pre-line;overflow-wrap:anywhere;border-radius:12px;padding:11px 13px;margin:0 0 11px;max-width:96%;background:white;border:1px solid #e1e8e5}p small{margin-bottom:4px;color:#52706a}
 p a{display:block;color:#135953;font-weight:600;margin-top:7px}p.user{background:#deeee8;width:fit-content;margin-left:auto}
 #chips{padding:5px 12px;display:flex;flex-wrap:wrap;gap:5px}#chips button{font-size:12px;padding:6px 9px;border-radius:20px}
 form{padding:9px 12px}footer{font-size:11px;padding:0 12px 10px;background:white;color:#496963}
 @media(max-height:520px){#chips,footer,header small{display:none}.row,header{padding:4px 10px}}
 </style><button id="launch" aria-expanded="false">✦ Ask SETU</button>
 <section id="panel" hidden aria-label="SETU assistant"><header><div><strong>✦ Ask SETU</strong><small>Trip assistant · Local AI</small></div><button aria-label="Refresh answer" id="refresh">↻</button><button id="close" aria-label="Close chat">×</button></header>
 <div class="row"><label>Dispatch<select id="dispatch"></select></label><label>Village<select id="stop"></select></label></div>
 <div id="log" role="log" aria-live="polite"></div>
 <div id="chips"></div><form><input maxlength="400" aria-label="Question" placeholder="Ask about your delivery…" required><button>Send</button></form>
 <footer>Estimates only · Chat cannot send emergency alerts.</footer></section>`;
  const el = (s) => root.querySelector(s),
    launch = el("#launch"),
    panel = el("#panel"),
    log = el("#log"),
    input = el("input"),
    dispatch = el("#dispatch"),
    stop = el("#stop");
  const fieldId = location.pathname.endsWith("/field.html")
    ? new URLSearchParams(location.search).get("id")
    : null;
  let last = "",
    serial = 0,
    latest,
    loading = false;
  function bubble(text, user = false, meta = "") {
    const p = document.createElement("p");
    if (user) p.className = "user";
    if (meta) {
      const label = document.createElement("small");
      label.textContent = meta;
      p.append(label);
    }
    p.append(document.createTextNode(text));
    log.append(p);
    while (log.children.length > 40) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
    return p;
  }
  async function ask(q = "", refresh = false) {
    const seq = ++serial;
    loading = true;
    if (!refresh && q) bubble(q, true);
    last = q;
    const trip =
      dispatch.value ||
      fieldId ||
      (typeof selectedTrip !== "undefined" ? selectedTrip : null);
    const dest = stop.value === "" ? null : Number(stop.value);
    const pending = bubble("Checking dispatch…");
    try {
      const a = await teamCall({ action: "ask", q, trip, stop: dest });
      if (seq !== serial) return;
      dispatch.replaceChildren(...a.trips.map((t) => new Option(t.name, t.id)));
      dispatch.value = a.trip || "";
      stop.replaceChildren(...a.stops.map((name, i) => new Option(name, i)));
      stop.value = a.stop ?? "";
      if (refresh) latest?.remove();
      pending.remove();
      latest = bubble(
        a.text,
        false,
        [dispatch.selectedOptions[0]?.text, a.asOf].filter(Boolean).join(" · "),
      );
      if (a.point) {
        const link = document.createElement("a");
        link.href =
          "https://www.google.com/maps/search/?api=1&query=" +
          encodeURIComponent(a.point.join(","));
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Last reported point · Google Maps ↗";
        latest.append(link);
        log.scrollTop = log.scrollHeight;
      }
    } catch {
      if (seq === serial) {
        pending.remove();
        bubble(
          "Could not reach SETU. Earlier replies may be outdated. Reconnect and refresh.",
        );
      }
    } finally {
      pending.remove();
      if (seq === serial) loading = false;
    }
  }
  for (const q of [
    "Where is the driver?",
    "ETA",
    "Next stop",
    "Show load",
    "Active incidents",
    "Fleet summary",
  ]) {
    const button = document.createElement("button");
    button.textContent = q;
    button.onclick = () => ask(q);
    el("#chips").append(button);
  }
  launch.onclick = () => {
    panel.hidden = false;
    launch.hidden = true;
    launch.setAttribute("aria-expanded", "true");
    input.focus();
    ask(last, true);
  };
  el("#close").onclick = () => {
    panel.hidden = true;
    launch.hidden = false;
    launch.setAttribute("aria-expanded", "false");
    launch.focus();
  };
  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape") el("#close").click();
  });
  dispatch.onchange = () => {
    stop.replaceChildren();
    log.replaceChildren();
    ask();
  };
  stop.onchange = () => ask("ETA");
  el("#refresh").onclick = () => ask(last, true);
  el("form").onsubmit = (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (q) ask(q);
    input.value = "";
  };
  setInterval(() => {
    if (
      !panel.hidden &&
      !document.hidden &&
      !loading &&
      !root.activeElement?.matches("select") &&
      log.scrollHeight - log.scrollTop - log.clientHeight < 40
    )
      ask(last, true);
  }, 20000);
})();
