const prompt = document.getElementById("prompt");
const status = document.getElementById("status");

let busy = false;

async function submit() {
  const text = prompt.value.trim();
  if (!text || busy) return;
  busy = true;
  prompt.value = "";
  status.textContent = "Working…";
  try {
    const result = await window.krypton.run(text);
    status.textContent = result?.status ?? "";
  } finally {
    busy = false;
    prompt.focus();
  }
}

prompt.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    submit();
  } else if (event.key === "Escape") {
    window.krypton.hide();
  }
});

document.getElementById("stop").addEventListener("click", () => {
  window.krypton.hide();
});

prompt.focus();
