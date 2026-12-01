function previewDuration() {
  const minutes = Number(document.querySelector("#minutes").value);
  const duration = formatDuration(minutes * 60);
  document.querySelector("#duration").textContent = duration;
}

document.querySelector("#preview").addEventListener("click", previewDuration);
