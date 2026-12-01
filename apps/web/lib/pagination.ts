export type PageItem = number | 'gap';

export function pageItems(current: number, total: number, radius = 1): PageItem[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);

  const visible = new Set([1, total]);
  for (let n = current - radius; n <= current + radius; n += 1) {
    if (n > 1 && n < total) visible.add(n);
  }

  const sorted = [...visible].sort((a, b) => a - b);
  const items: PageItem[] = [];
  sorted.forEach((n, index) => {
    const previous = sorted[index - 1];
    if (previous !== undefined && n - previous === 2) items.push(previous + 1);
    else if (previous !== undefined && n - previous > 2) items.push('gap');
    items.push(n);
  });
  return items;
}

export function rangeLabel(page: number, pageSize: number, total: number): string {
  if (total === 0) return '0 de 0';
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  return `${first}–${last} de ${total}`;
}
