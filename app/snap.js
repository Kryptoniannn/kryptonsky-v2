// Pick the control a person meant when their click lands on or near it.
// A point inside a control always wins (smallest one); otherwise the nearest
// control rectangle within reach, preferring smaller controls at equal distance.

function center(item) {
  return {
    x: Math.round(item.x + item.w / 2),
    y: Math.round(item.y + item.h / 2),
    name: item.name,
  };
}

function distanceToRect(point, item) {
  const dx = Math.max(item.x - point.x, 0, point.x - (item.x + item.w));
  const dy = Math.max(item.y - point.y, 0, point.y - (item.y + item.h));
  return Math.hypot(dx, dy);
}

function snapToControl(items, point, { reach = 48 } = {}) {
  if (!Array.isArray(items) || !items.length || !point) return null;
  const inside = items
    .filter(
      (item) =>
        point.x >= item.x &&
        point.x <= item.x + item.w &&
        point.y >= item.y &&
        point.y <= item.y + item.h,
    )
    .sort((a, b) => a.w * a.h - b.w * b.h);
  if (inside.length) return center(inside[0]);
  let best = null;
  for (const item of items) {
    const d = distanceToRect(point, item);
    if (d > reach) continue;
    if (
      !best ||
      d < best.d - 4 ||
      (Math.abs(d - best.d) <= 4 && item.w * item.h < best.item.w * best.item.h)
    )
      best = { item, d };
  }
  return best ? center(best.item) : null;
}

// The classic Windows caption buttons by geometry, for windows that do not
// expose them to accessibility at all (Notepad is one).
function snapToTitleBar(window, point, { width = 46, height = 32 } = {}) {
  if (!window || !point) return null;
  const right = window.x + window.w;
  const top = window.y;
  if (point.y < top - 4 || point.y > top + height + 8) return null;
  if (point.x < right - width * 3 - 14 || point.x > right + 8) return null;
  const names = ["Minimize", "Maximize", "Close"];
  for (let index = 0; index < 3; index++) {
    const left = right - width * (3 - index);
    if (point.x >= left - 8 && point.x <= left + width + 8)
      return {
        x: Math.round(left + width / 2),
        y: Math.round(top + height / 2),
        name: names[index],
      };
  }
  return null;
}

module.exports = { snapToControl, snapToTitleBar };
