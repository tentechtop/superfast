// Redraw the static filament when a user previews or saves a different palette.
(() => {
  const canvas = document.createElement("canvas");
  canvas.className = "brand-orbit";
  canvas.setAttribute("aria-hidden", "true");
  canvas.width = 900;
  canvas.height = 360;
  document.querySelector(".auth-card h1").after(canvas);
  const ctx = canvas.getContext("2d");
  let scheduled = false;
  function draw() {
    scheduled = false;
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.translate(450, 180);
    const colors = getComputedStyle(document.documentElement);
    const accent = colors.getPropertyValue("--accent").trim() || "#a5c1aa";
    const ink = colors.getPropertyValue("--ink").trim() || "#d3d6d4";
    for (let j = 0; j < 150; j++) {
      const phase = (j / 150) * Math.PI * 2;
      ctx.beginPath();
      for (let s = 0; s <= 400; s++) {
        const t = (s / 400) * Math.PI * 2,
          r = 1.64 + 0.53 * Math.cos(2 * t + phase),
          x = r * Math.cos(t),
          y = r * Math.sin(t),
          z = 0.66 * Math.sin(2 * t + phase);
        const x1 = x * 0.93 + z * 0.368,
          z1 = -x * 0.368 + z * 0.93,
          y1 = y * 0.82 - z1 * 0.572;
        const xp = (x1 * 0.94 + y1 * 0.342) * 78,
          yp = (-x1 * 0.342 + y1 * 0.94) * 78;
        if (s === 0) ctx.moveTo(xp, yp);
        else ctx.lineTo(xp, yp);
      }
      const gradient = ctx.createLinearGradient(-160, -130, 150, 130);
      const color = j > 50 && j < 95 ? accent : ink;
      gradient.addColorStop(0, color + "20");
      gradient.addColorStop(0.35, color + "80");
      gradient.addColorStop(0.65, color + "70");
      gradient.addColorStop(1, color + "25");
      ctx.strokeStyle = gradient;
      ctx.lineWidth = j % 7 === 0 ? 1.1 : 0.7;
      ctx.stroke();
    }
  }
  function requestDraw() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(draw);
  }
  window.addEventListener("cosmos-appearance-change", requestDraw);
  requestDraw();
})();
