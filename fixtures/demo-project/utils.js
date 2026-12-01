function formatDuration(ticks) {
  const ticksPerSecond = 4;
  const seconds = Math.floor(ticks / ticksPerSecond);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
