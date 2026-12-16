// Primary-display frames as JPEG base64, small enough for a live session.
const { desktopCapturer, screen } = require("electron");

async function capturePrimary({ width = 1600, quality = 58 } = {}) {
  const display = screen.getPrimaryDisplay();
  const size = {
    width: Math.round(display.bounds.width),
    height: Math.round(display.bounds.height),
  };
  const sources = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize: size,
  });
  const source =
    sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
  if (!source) throw Error("No screen is available to capture.");
  let image = source.thumbnail;
  if (!image || image.isEmpty()) throw Error("The screen capture was empty.");
  if (image.getSize().width > width) image = image.resize({ width });
  return image.toJPEG(quality).toString("base64");
}

module.exports = { capturePrimary };
