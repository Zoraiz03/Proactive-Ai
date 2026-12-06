function formatMinutes(totalMinutes) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}:${String(minutes).padStart(2, "0")}`;
}

function previewDuration() {
  const input = document.querySelector("#minutes");
  const output = document.querySelector("#duration");
  const minutes = Number(input.value);

  if (input.value.trim() === "" || !Number.isInteger(minutes) || minutes < 0) {
    output.textContent = "Enter a whole number of minutes.";
    return;
  }

  output.textContent = formatMinutes(minutes);
}

document.querySelector("#preview").addEventListener("click", previewDuration);