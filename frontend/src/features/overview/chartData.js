export function chartMaximum(values) {
  const maximum = Math.max(0, ...values.map(Number).filter(Number.isFinite));
  return maximum > 0 ? maximum : 1;
}

export function chartAxisMaximum(values) {
  const maximumValue = Math.max(0, ...values.map(Number).filter(Number.isFinite));
  if (maximumValue === 0) return 1;
  const maximum = maximumValue;
  const magnitude = 10 ** Math.floor(Math.log10(maximum));
  const normalized = maximum / magnitude;
  if (normalized < 1) return magnitude;
  if (normalized < 2) return magnitude * 2;
  if (normalized < 5) return magnitude * 5;
  return magnitude * 10;
}

export function monthAxisLabel(month) {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  return match ? `${match[2]}/${match[1].slice(-2)}` : month;
}
