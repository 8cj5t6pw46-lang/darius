// Readable text of a stored message (tool results and search blocks are left out).
export function textOf(row) {
  let content; try { content = JSON.parse(row.content); } catch { return ''; }
  if (typeof content === 'string') return content;
  return (content || []).filter(b => b && b.type === 'text').map(b => b.text).join('');
}
