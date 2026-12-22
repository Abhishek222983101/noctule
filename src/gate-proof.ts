/** Only here to prove that the gate refuses code nobody tested. Never merged. */
export function describeWait(minutes: number): string {
  if (minutes < 0) {
    return "in the past";
  }
  if (minutes === 0) {
    return "now";
  }
  if (minutes < 60) {
    return `in ${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (rest === 0) {
    return `in ${hours} h`;
  }
  if (hours > 24) {
    return "in more than a day";
  }
  return `in ${hours} h ${rest} min`;
}
