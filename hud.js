/* GTVI Remastered — original, game-state-driven HUD.
   Road geometry is read from the same Leonida road data used by the 3D world. */
export function createHud(root) {
  const $ = (s) => root.querySelector(s);
  const map = $("#hud-map");
  const ctx = map?.getContext("2d");
  const healthFill = $("#hud-health-fill");
  const staminaFill = $("#hud-stamina-fill");
  const healthValue = $("#hud-health-value");
  const staminaValue = $("#hud-stamina-value");
  const stars = $("#hud-stars");
  const speed = $("#hud-speed");
  const gear = $("#hud-gear");
  const vehiclePanel = $("#hud-vehicle");
  const hint = $("#hud-hint");
  const area = $(".hud-area");
  const clock = $("#hud-clock");
  const compass = $("#hud-compass");
  const mapLabel = $("#hud-map-label");
  let lastMap = 0;
  let roadSource = null;
  let roadEntries = [];
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const fmt = (n) => String(Math.max(0, Math.round(n))).padStart(2, "0");

  function drawMap(player, yaw, world) {
    const w = map.width, h = map.height, cx = w / 2, cy = h / 2;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#17272b";
    ctx.fillRect(0, 0, w, h);
    // Subtle block grid; actual Leonida road polylines are drawn over it.
    ctx.strokeStyle = "rgba(255,255,255,.055)";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 22) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,h); ctx.stroke(); }
    for (let y = 0; y < h; y += 22) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(w,y); ctx.stroke(); }
    const range = 190, scale = w / (range * 2);
    const roads = world?.roads || [];
    // Build cheap bounds once. The source contains thousands of city roads; never
    // scan every road's full point list on every minimap refresh.
    if (roads !== roadSource) {
      roadSource = roads;
      roadEntries = roads.map((road) => {
        const pts = road.pts;
        if (!pts || pts.length < 2) return null;
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const p of pts) {
          minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
          minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
        }
        return { road, minX, maxX, minZ, maxZ };
      }).filter(Boolean);
    }
    const pad = range + 12;
    for (const entry of roadEntries) {
      if (entry.maxX < player.x - pad || entry.minX > player.x + pad ||
          entry.maxZ < player.z - pad || entry.minZ > player.z + pad) continue;
      const road = entry.road;
      const pts = road.pts;
      let drawing = false;
      for (let i = 0; i < pts.length; i++) {
        const px = cx + (pts[i][0] - player.x) * scale;
        const py = cy + (pts[i][1] - player.z) * scale;
        if (px < -8 || px > w + 8 || py < -8 || py > h + 8) { drawing = false; continue; }
        if (!drawing) { ctx.beginPath(); ctx.moveTo(px,py); drawing = true; }
        else ctx.lineTo(px,py);
      }
      if (drawing) {
        ctx.strokeStyle = road.kind === "highway" ? "#c2b8a4" : road.kind === "main" ? "#9d9a8b" : "#777d78";
        ctx.lineWidth = road.kind === "highway" ? 3.4 : road.kind === "main" ? 2.5 : 1.35;
        ctx.stroke();
      }
    }
    // Player heading marker.
    ctx.save(); ctx.translate(cx,cy); ctx.rotate(yaw);
    ctx.shadowColor = "#000"; ctx.shadowBlur = 8;
    ctx.fillStyle = "#f3e9d6"; ctx.strokeStyle = "#e85c9b"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0,-10); ctx.lineTo(7,8); ctx.lineTo(0,5); ctx.lineTo(-7,8); ctx.closePath();
    ctx.fill(); ctx.stroke(); ctx.restore();
    ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx,cy,13,0,Math.PI*2); ctx.stroke();
  }

  function update(state) {
    const hp = clamp(state.health ?? 100, 0, 100);
    const sp = clamp(state.stamina ?? 100, 0, 100);
    if (healthFill) healthFill.style.width = hp + "%";
    if (staminaFill) staminaFill.style.width = sp + "%";
    if (healthValue) healthValue.textContent = fmt(hp);
    if (staminaValue) staminaValue.textContent = fmt(sp);
    const wanted = clamp(state.wanted ?? 0, 0, 6);
    if (stars) stars.textContent = "★".repeat(wanted) + "☆".repeat(6-wanted);
    if (stars) stars.setAttribute("aria-label", wanted + " wanted stars");
    const driving = !!state.driving;
    if (vehiclePanel) vehiclePanel.hidden = !driving;
    if (driving) {
      const mph = Math.round(Math.abs(state.speed || 0) * 2.23694);
      if (speed) speed.textContent = String(mph).padStart(3,"0");
      if (gear) gear.textContent = state.speed < -0.5 ? "R" : mph < 2 ? "P" : mph < 18 ? "1" : mph < 38 ? "2" : mph < 62 ? "3" : "4";
    }
    if (hint) hint.textContent = state.driving ? "E  EXIT VEHICLE" : state.nearVehicle ? "E  ENTER VEHICLE" : "WASD / JOYSTICK  MOVE     DRAG  LOOK";
    if (area) area.textContent = state.area || "LEONIDA";
    if (clock) clock.textContent = state.time || "";
    if (compass) compass.textContent = state.heading || "N";
    if (mapLabel) mapLabel.textContent = state.area || "LEONIDA";
    const now = performance.now();
    if (map && ctx && state.player && state.world && now - lastMap > 500) {
      drawMap(state.player, state.yaw || 0, state.world);
      lastMap = now;
    }
  }
  return { update };
}
