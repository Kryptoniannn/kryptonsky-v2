const title = document.getElementById("title");
const detail = document.getElementById("detail");
const note = document.getElementById("note");

window.review.onAsk(({ title: heading, detail: text, shortcut }) => {
  title.textContent = heading || "Review this action";
  detail.textContent = text || "";
  note.textContent =
    "Check the active app before continuing. " +
    (shortcut ? shortcut + " allows once, " : "") +
    "Esc cancels.";
});

document
  .getElementById("allow")
  .addEventListener("click", () => window.review.answer(true));
document
  .getElementById("cancel")
  .addEventListener("click", () => window.review.answer(false));
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") window.review.answer(false);
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && event.shiftKey)
    window.review.answer(true);
});
