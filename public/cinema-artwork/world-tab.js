// The Cinema entrance owns timing and layout; the existing Global Voices globe
// owns geography, projection, zoom, touch and country hit-testing.
export function createWorldTab(frame, { request, select, changed }) {
  let mounted = false, loaded = false, phase = "loading";
  let groups = [], stories = [], active = false;
  let blendStarted = null;
  const smooth = v => { const x = Math.max(0, Math.min(1, v)); return x*x*(3-2*x); };
  function send(type, extra = {}) {
    frame.contentWindow?.postMessage(JSON.stringify({ type, ...extra }), location.origin);
  }
  function warm() {
    if (!mounted) {
      mounted = true;
      frame.src = "/global-voices-globe.html?embed=cinema";
    }
    request("world-feed");
  }
  function enter() {
    active = true;
    blendStarted = null;
    warm();
    if (loaded) send("cinemaReset");
  }
  function leave() {
    active = false;
    blendStarted = null;
  }
  function receive(data) {
    if (!Array.isArray(data.groups) || !Array.isArray(data.stories)) return;
    phase = data.phase;
    groups = data.groups;
    stories = data.stories;
    if (loaded) send("newsCountries", { names: groups.map(group => group.country) });
    changed();
  }
  function draw(w, h, x, y, sceneAlpha, elapsed, reduced, panelOpen) {
    const size = (354 / 390 / .9) * Math.min(w,h);
    frame.style.width = frame.style.height = size + "px";
    frame.style.left = x + "px";
    frame.style.top = y + "px";
    if (active && loaded && elapsed >= 1040 && blendStarted === null) blendStarted = performance.now();
    const mapAlpha = active && loaded && blendStarted !== null
      ? reduced ? 1 : smooth((performance.now()-blendStarted)/620) : 0;
    const visible = mapAlpha*sceneAlpha;
    frame.style.opacity = String(visible);
    frame.style.visibility = visible > .001 ? "visible" : "hidden";
    const interactive = active && visible > .84 && !panelOpen;
    frame.style.pointerEvents = interactive ? "auto" : "none";
    frame.tabIndex = interactive ? 0 : -1;
    return mapAlpha;
  }
  window.addEventListener("message", event => {
    if (event.origin !== location.origin || event.source !== frame.contentWindow || typeof event.data !== "string") return;
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }
    if (msg.type === "layerLoaded" && msg.layer === "110m") {
      loaded = true;
      send("newsCountries", { names: groups.map(group => group.country) });
      if (active) send("cinemaReset");
      changed();
    }
    if (msg.type === "layerFailed" && msg.layer === "110m") {
      frame.dataset.failed = "true";
      changed();
    }
    if (msg.type === "countryClicked" && active && typeof msg.countryName === "string") {
      const group = groups.find(entry => entry.country === msg.countryName);
      if (group) select(group.country);
    }
  });
  return {
    warm, enter, leave, receive, draw,
    get loaded() { return loaded; },
    get failed() { return frame.dataset.failed === "true"; },
    get phase() { return phase; },
    get groups() { return groups; },
    get stories() { return stories; },
  };
}
