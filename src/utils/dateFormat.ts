const MONTHS_LOWER = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

export function formatCreditDate(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    return `${day}:${MONTHS_LOWER[now.getMonth()]}`;
  }
  const day = String(d.getDate()).padStart(2, '0');
  const month = MONTHS_LOWER[d.getMonth()];
  return `${day}:${month}`;
}
