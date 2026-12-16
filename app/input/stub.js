// This first release drives Windows only. Other desktops get a clear answer
// instead of a half-working driver.
const unsupported = () => {
  throw Error("Input control is available on Windows in this release.");
};

module.exports = {
  click: unsupported,
  cursor: () => ({ x: 0, y: 0 }),
  drag: unsupported,
  mouseDown: unsupported,
  mouseUp: unsupported,
  move: unsupported,
  press: unsupported,
  scroll: unsupported,
  type: unsupported,
};
