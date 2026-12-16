// Which desktop actions need the person's approval, and how to describe them.
const safeKeys =
  /^(?:enter|tab|escape|left|right|up|down|home|end|pageup|pagedown)$/i;

function needsReview(step) {
  if (!step) return false;
  if (step.action.includes("click")) return true;
  if (step.action === "press") return !safeKeys.test(step.text);
  return ["type", "drag"].includes(step.action);
}

// mode: "all" asks for every sensitive action, "clicks" only for clicks,
// "never" asks nothing.
function shouldAsk(mode, step) {
  if (!needsReview(step)) return false;
  if (mode === "never") return false;
  if (mode === "clicks") return step.action.includes("click");
  return true;
}

function describe(step) {
  const at = (x, y) =>
    Math.round(x / 10) + "%, " + Math.round(y / 10) + "%";
  if (step.action.includes("click")) {
    const kind = step.action.replace("_", " ");
    return (
      kind.charAt(0).toUpperCase() +
      kind.slice(1) +
      (step.x != null ? " at " + at(step.x, step.y) : " at the pointer")
    );
  }
  if (step.action === "press") return "Press keys: " + step.text;
  if (step.action === "type")
    return "Type: " + String(step.text).slice(0, 120);
  if (step.action === "drag")
    return "Drag from " + at(step.x, step.y) + " to " + at(step.x2, step.y2);
  return step.action;
}

module.exports = { describe, needsReview, shouldAsk };
