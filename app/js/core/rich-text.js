// Basil's replies as safe HTML: paragraphs, short lists, **bold**, *italic* and links.
// Everything is escaped first, so nothing in a reply can become markup of its own.
import { escapeHTML } from './page-renderer.js';

function inline(s) {
  return escapeHTML(s)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
}

export function richText(text) {
  const out = [];
  let list = null, para = [];
  const endPara = () => { if (para.length) { out.push(`<p>${para.join('<br>')}</p>`); para = []; } };
  const endList = () => { if (list) { out.push(`<${list.tag}>${list.items.map((i) => `<li>${i}</li>`).join('')}</${list.tag}>`); list = null; } };
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    const bullet = /^[-•*]\s+(.*)$/.exec(line), numbered = /^\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      endPara();
      const tag = bullet ? 'ul' : 'ol';
      if (list && list.tag !== tag) endList();
      list ||= { tag, items: [] };
      list.items.push(inline((bullet || numbered)[1]));
    } else if (!line) { endPara(); endList(); }
    else { endList(); para.push(inline(line.replace(/^#{1,4}\s+/, ''))); }
  }
  endPara(); endList();
  return out.join('');
}

/** A reply as it should be spoken: no markup, links or list marks. */
export function speakable(text) {
  return String(text || '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_#`]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s+\n/g, '\n').trim();
}
