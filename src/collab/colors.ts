const COLORS = [
  "#ff6e6e",
  "#7cfc00",
  "#6eb5ff",
  "#ff9cf6",
  "#ffd700",
  "#ff8c42",
  "#98d8c8",
  "#c792ea",
  "#82aaff",
  "#f78c6c",
];

export function assignColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash << 5) - hash + userId.charCodeAt(i);
    hash |= 0;
  }
  return COLORS[Math.abs(hash) % COLORS.length];
}
