const nativeFetch = window.fetch.bind(window);
window.fetch = (url, opts = {}) => {
  const target = new URL(url, location.href);
  if (
    target.origin === location.origin &&
    target.pathname.startsWith("/api/")
  ) {
    const headers = new Headers(opts.headers);
    headers.set(
      "Authorization",
      "Bearer " + sessionStorage.getItem("setuToken"),
    );
    return nativeFetch(url, { ...opts, headers }).then((response) => {
      if (response.status === 401) {
        clearSession();
        location.replace("/");
      }
      return response;
    });
  }
  return nativeFetch(url, opts);
};
async function teamCall(body = {}, path = "/api/team") {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(Error(data.error), { status: res.status });
  return data;
}

const fieldWindows = new Set();
function clearSession() {
  for (const child of fieldWindows) if (!child.closed) child.close();
  for (const key of Object.keys(sessionStorage))
    if (
      key.startsWith("field:") ||
      key.startsWith("setu:offline:") ||
      key === "setuToken"
    )
      sessionStorage.removeItem(key);
}
