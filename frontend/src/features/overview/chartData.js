export function chartMaximum(values) {
  const maximum = Math.max(0, ...values.map(Number).filter(Number.isFinite));
  return maximum > 0 ? maximum : 1;
}

export function monthAxisLabel(month) {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  return match ? `${match[2]}/${match[1]}` : month;
}
