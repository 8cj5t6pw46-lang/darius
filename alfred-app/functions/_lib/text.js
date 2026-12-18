// Readable parts of a stored message. The app's context block, tool results and search blocks are left out.
import { CONTEXT_TAG } from './persona.js';
const parse = row => { try { return JSON.parse(row.content); } catch { return null; } };
const isContext = b => b && b.type === 'text' && b.text.startsWith(`<${CONTEXT_TAG}>`);
export function textOf(row) {
  const content = parse(row);
  if (typeof content === 'string') return content;
  return (content || []).filter(b => b && b.type === 'text' && !isContext(b)).map(b => b.text).join('');
}
// Photos in a stored user message, as data URLs for the browser.
export function imagesOf(row) {
  const content = parse(row);
  if (!Array.isArray(content)) return [];
  return content.filter(b => b && b.type === 'image' && b.source && b.source.type === 'base64').map(b => `data:${b.source.media_type};base64,${b.source.data}`);
}
