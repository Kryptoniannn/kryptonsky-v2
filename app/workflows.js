// Saved sequences of local commands, stored in settings.json.
const { parseLocal } = require("./commands");

const NAME = /^[a-z0-9][a-z0-9 _-]{0,30}$/i;
const store = () => require("./config");

// "open calculator; type 2+2; press enter" -> steps. Pure, so it is testable.
function compile(text) {
  const parts = String(text ?? "")
    .split(/\s*(?:;|\bthen\b)\s*/i)
    .map((part) => part.trim())
    .filter(Boolean);
  if (!parts.length || parts.length > 20)
    throw Error("A workflow has 1-20 steps.");
  return parts.map((part) => {
    const step = parseLocal(part);
    if (!step || step.action === "hide")
      throw Error("Cannot save: " + part.slice(0, 40));
    return step;
  });
}

function list() {
  const flows = store().load().workflows;
  return flows && typeof flows === "object" ? flows : {};
}

function define(name, text) {
  if (!NAME.test(String(name ?? ""))) throw Error("Invalid workflow name.");
  const steps = compile(text);
  store().save({ workflows: { ...list(), [name.toLowerCase()]: steps } });
  return steps.length;
}

function get(name) {
  const steps = list()[String(name ?? "").toLowerCase()];
  if (!Array.isArray(steps)) throw Error("Workflow not found.");
  return steps;
}

function remove(name) {
  const flows = list();
  const key = String(name ?? "").toLowerCase();
  if (!flows[key]) throw Error("Workflow not found.");
  delete flows[key];
  store().save({ workflows: flows });
  return true;
}

module.exports = { compile, define, get, list, remove };
