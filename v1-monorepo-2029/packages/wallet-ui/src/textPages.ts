/** Display pages preserve every UTF-16 unit and keep surrogate pairs together. */
export function textPages(text: string, pageSize = 12000): string[] {
  if (!Number.isSafeInteger(pageSize) || pageSize < 2) throw new Error('PAGE_SIZE');
  const pages: string[] = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + pageSize, text.length);
    const last = text.charCodeAt(end - 1);
    if (end < text.length && last >= 0xd800 && last <= 0xdbff) end--;
    pages.push(text.slice(start, end));
    start = end;
  }
  return pages.length ? pages : [''];
}
