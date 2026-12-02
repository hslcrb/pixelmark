import type { DocumentBlock } from './types';

/** Keep OCR content literal. In particular, never turn image text into HTML. */
export function escapeMarkdown(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\\`*_\[\]|~])/g, '\\$1')
    .replace(/^(\s*)(#{1,6})(?=\s)/gm, '$1\\$2')
    .replace(/^(\s*)([-+])(?=\s)/gm, '$1\\$2')
    .replace(/^(\s*)(\d+)([.)])(?=\s)/gm, '$1$2\\$3');
}

const tableCell = (text: string): string => text.split(/\r?\n/).map(escapeMarkdown).join('<br>');

export function serializeMarkdown(blocks: DocumentBlock[], preserveLineBreaks = true): string {
  return blocks.map((block) => {
    switch (block.type) {
      case 'heading': return `${'#'.repeat(block.level)} ${escapeMarkdown(block.text)}`;
      case 'paragraph': return block.lines.map(escapeMarkdown).join(preserveLineBreaks ? '  \n' : ' ');
      case 'list': return block.items.map((item, index) => {
        const marker = block.ordered ? `${item.index ?? (block.start ?? 1) + index}.` : '-';
        const check = item.checked == null ? '' : `[${item.checked ? 'x' : ' '}] `;
        return `${marker} ${check}${escapeMarkdown(item.text).replace(/\n/g, '\n  ')}`;
      }).join('\n');
      case 'table': return [
        `| ${block.header.map(tableCell).join(' | ')} |`,
        `| ${block.header.map(() => '---').join(' | ')} |`,
        ...block.rows.map((row) => `| ${row.map(tableCell).join(' | ')} |`),
      ].join('\n');
    }
  }).join('\n\n');
}

export function serializePlainText(blocks: DocumentBlock[]): string {
  return blocks.map((block) => {
    switch (block.type) {
      case 'heading': return block.text;
      case 'paragraph': return block.lines.join('\n');
      case 'list': return block.items.map((item, index) => {
        const marker = block.ordered ? `${item.index ?? (block.start ?? 1) + index}.` : '•';
        const check = item.checked == null ? '' : `[${item.checked ? 'x' : ' '}] `;
        return `${marker} ${check}${item.text}`;
      }).join('\n');
      case 'table': return [block.header, ...block.rows].map((row) => row.join('\t')).join('\n');
    }
  }).join('\n\n');
}
