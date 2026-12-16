// One canvas, two layers: a single label mark and the number badges.
const canvas = document.getElementById("layer");
const context = canvas.getContext("2d");
const state = { mark: null, numbers: [] };

function fit() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener("resize", () => {
  fit();
  draw();
});
fit();

function rounded(x, y, width, height, radius) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}

function draw() {
  context.clearRect(0, 0, canvas.width, canvas.height);
  const { mark, numbers } = state;

  for (const { n, x, y } of numbers) {
    context.fillStyle = "#10b981";
    context.beginPath();
    context.arc(x, y, 13, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "#04120c";
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = "#04120c";
    context.font = "700 13px 'Segoe UI', system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(String(n), x, y + 1);
  }
  context.textAlign = "start";
  context.textBaseline = "alphabetic";

  if (mark) {
    const { text, x, y } = mark;
    context.font = "600 15px 'Segoe UI', system-ui, sans-serif";
    const width = context.measureText(text).width + 24;
    const height = 32;
    const left = Math.min(canvas.width - width - 8, Math.max(8, x + 12));
    const top = Math.min(canvas.height - height - 8, Math.max(8, y - height / 2));
    context.fillStyle = "#10b981";
    rounded(left, top, width, height, 10);
    context.fill();
    context.fillStyle = "#04120c";
    context.fillText(text, left + 12, top + 21);
    context.strokeStyle = "#f0fdf4";
    context.lineWidth = 2;
    context.beginPath();
    context.arc(x, y, 6, 0, Math.PI * 2);
    context.stroke();
  }
}

window.kryptonMark.onMark((mark) => {
  state.mark = mark;
  draw();
});
window.kryptonMark.onNumbers((points) => {
  state.numbers = Array.isArray(points) ? points : [];
  if (!state.numbers.length) state.mark = null;
  draw();
});
