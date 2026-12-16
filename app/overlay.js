const canvas = document.getElementById("layer");
const context = canvas.getContext("2d");

function fit() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener("resize", fit);
fit();

function rounded(x, y, width, height, radius) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}

window.kryptonMark.onMark(({ text, x, y }) => {
  fit();
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.font = "600 15px 'Segoe UI', system-ui, sans-serif";
  const width = context.measureText(text).width + 24;
  const height = 32;
  // Keep the tag next to the point but fully on screen.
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
});
