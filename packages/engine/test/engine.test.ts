import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeDocument, escapeMarkdown } from '../src/index';
import type { OCRLine, OCRWord, TableGrid } from '../src/index';

const line = (text: string, y: number, options: { x?: number; width?: number; height?: number; confidence?: number; id?: string; words?: OCRWord[] } = {}): OCRLine => ({
  id: options.id,
  text,
  bbox: { x0: options.x ?? 20, y0: y, x1: (options.x ?? 20) + (options.width ?? 260), y1: y + (options.height ?? 20) },
  ...(options.confidence == null ? {} : { confidence: options.confidence }),
  words: options.words,
});

test('empty input is an empty document with unknown confidence', () => {
  const result = analyzeDocument([]);
  assert.equal(result.markdown, '');
  assert.equal(result.confidence, null);
  assert.equal(result.stats.sourceLines, 0);
  assert.deepEqual(result.blocks, []);
});

test('recognizes Korean headings and lists from independent layout evidence', () => {
  const result = analyzeDocument([
    line('공모분야', 20, { height: 36, width: 145 }),
    line('• AI 서비스톤: 생성형 도구를 활용한 서비스 구현', 80),
    line('• AI 아이디어 기획톤: 문제 정의와 해결 방안', 112),
    line('참가 학생에게 수료증과 대학생 멘토링을 제공합니다.', 170),
    line('예선 일정은 캠퍼스별 운영 시간에 따라 달라집니다.', 202),
  ]);
  assert.equal(result.blocks[0].type, 'heading');
  assert.match(result.markdown, /^## 공모분야/);
  assert.equal(result.blocks[1].type, 'list');
  assert.match(result.markdown, /- AI 서비스톤/);
  assert.match(result.markdown, /기획톤: 문제 정의와 해결 방안/);
});

test('three aligned spatial rows become a table without inventing cells', () => {
  const result = analyzeDocument([
    line('구분', 20, { x: 20, width: 45 }), line('일정', 20, { x: 180, width: 45 }), line('장소', 20, { x: 340, width: 45 }),
    line('예선', 65, { x: 20, width: 45 }), line('07.29', 65, { x: 180, width: 65 }), line('대학 캠퍼스', 65, { x: 340, width: 110 }),
    line('본선', 110, { x: 20, width: 45 }), line('08.08', 110, { x: 180, width: 65 }), line('광교', 110, { x: 340, width: 45 }),
  ]);
  assert.equal(result.stats.tables, 1);
  const table = result.blocks[0];
  assert.equal(table.type, 'table');
  if (table.type !== 'table') return;
  assert.deepEqual(table.header, ['구분', '일정', '장소']);
  assert.deepEqual(table.rows, [['예선', '07.29', '대학 캠퍼스'], ['본선', '08.08', '광교']]);
  assert.equal(table.sourceLineIds.length, 9);
  assert.match(result.markdown, /\| 예선 \| 07.29 \| 대학 캠퍼스 \|/);
  assert.ok(result.issues.some((issue) => issue.code === 'table-header-assumed'));
});

test('detects columns inside a single OCR line using word boxes', () => {
  const makeRow = (text: string[], y: number) => line(text.join(' '), y, { words: text.map((value, index) => ({
    text: value, bbox: { x0: 20 + index * 180, y0: y, x1: 20 + index * 180 + value.length * 10, y1: y + 20 }, confidence: 91,
  })) });
  const result = analyzeDocument([makeRow(['단계', '일정'], 20), makeRow(['예선', '07.29'], 60), makeRow(['본선', '08.08'], 100)]);
  assert.equal(result.stats.tables, 1);
  assert.equal(result.confidence, 91);
});

test('two aligned rows remain text until sufficient evidence arrives', () => {
  const input = [
    line('Name', 20, { x: 20, width: 45 }), line('Value', 20, { x: 200, width: 45 }),
    line('First', 60, { x: 20, width: 45 }), line('One', 60, { x: 200, width: 45 }),
  ];
  const before = analyzeDocument(input);
  const after = analyzeDocument([...input,
    line('Second', 100, { x: 20, width: 60 }), line('Two', 100, { x: 200, width: 45 }),
  ]);
  assert.equal(before.stats.tables, 0);
  assert.equal(after.stats.tables, 1);
  assert.ok(before.plainText.includes('First One'));
  assert.ok(after.plainText.includes('First\tOne'));
});

test('ordinary prose spaces are not mistaken for table columns', () => {
  const words = ['This', 'is', 'ordinary', 'paragraph', 'text'];
  const makeLine = (y: number): OCRLine => {
    let x = 20;
    const boxedWords = words.map((text) => {
      const word = { text, bbox: { x0: x, y0: y, x1: x + text.length * 8, y1: y + 20 } };
      x = word.bbox.x1 + 8;
      return word;
    });
    return line(words.join(' '), y, { words: boxedWords });
  };
  const result = analyzeDocument([makeLine(20), makeLine(50), makeLine(80)]);
  assert.equal(result.stats.tables, 0);
  assert.equal(result.blocks.length, 1);
});

test('unsafe HTML and Markdown image syntax remain literal text', () => {
  const source = '<script>alert(1)</script> ![track](https://example.test/x) `code` a|b & raw';
  const escaped = escapeMarkdown(source);
  assert.ok(!escaped.includes('<script>'));
  assert.ok(escaped.includes('&lt;script&gt;'));
  assert.ok(escaped.includes('!\\[track\\]'));
  assert.ok(escaped.includes('\\`code\\`'));
  assert.ok(escaped.includes('a\\|b'));
  assert.ok(escaped.includes('&amp; raw'));
});

test('table pipes and code markers cannot break cell boundaries', () => {
  const result = analyzeDocument([
    line('A|B', 20, { x: 20, width: 45 }), line('`code`', 20, { x: 200, width: 65 }),
    line('<tag>', 60, { x: 20, width: 55 }), line('two', 60, { x: 200, width: 35 }),
    line('three', 100, { x: 20, width: 55 }), line('four', 100, { x: 200, width: 45 }),
  ]);
  assert.ok(result.markdown.includes('| A\\|B | \\`code\\` |'));
  assert.ok(result.markdown.includes('&lt;tag&gt;'));
});

test('retains observed ordered-list numbers and checkbox states', () => {
  const ordered = analyzeDocument([line('3. Prepare image', 20), line('5. Review output', 52)]);
  assert.equal(ordered.markdown, '3. Prepare image\n5. Review output');
  const checks = analyzeDocument([line('☐ Review table', 20), line('☑ Save markdown', 52)]);
  assert.equal(checks.markdown, '- [ ] Review table\n- [x] Save markdown');
});

test('OCR uncertainty is surfaced, weighted, and never silently repaired', () => {
  const result = analyzeDocument([
    line('틀린 OCR', 20, { confidence: 42, id: 'review-me' }),
    line('정확한 텍스트', 50, { confidence: 96, id: 'known' }),
  ]);
  assert.ok(result.plainText.includes('틀린 OCR'));
  assert.deepEqual(result.issues.find((issue) => issue.code === 'low-confidence')?.lineIds, ['review-me']);
  assert.ok(result.confidence !== null && result.confidence > 42 && result.confidence < 96);
});

test('invalid boxes are excluded and the caller input stays unchanged', () => {
  const input = [line('valid', 20, { id: 'same' }), line('second', 50, { id: 'same' }),
    { text: 'invalid', bbox: { x0: 10, y0: 20, x1: Number.NaN, y1: 40 } }];
  const before = structuredClone(input);
  const result = analyzeDocument(input);
  assert.equal(result.stats.sourceLines, 2);
  assert.ok(result.issues.some((issue) => issue.code === 'invalid-geometry'));
  assert.equal(new Set(result.blocks.flatMap((block) => block.sourceLineIds)).size, 2);
  assert.deepEqual(input, before);
});

test('format switches disable only their corresponding structural inference', () => {
  const input = [
    line('Title', 0, { height: 44 }),
    line('This is sufficiently long body text.', 65),
    line('Another normal body text line here.', 95),
  ];
  const result = analyzeDocument(input, { detectHeadings: false, preserveLineBreaks: false });
  assert.equal(result.stats.headings, 0);
  assert.ok(!result.markdown.includes('  \n'));
});

const ruledGrid: TableGrid = {
  bbox: { x0: 200, y0: 100, x1: 600, y1: 400 },
  xBoundaries: [200, 400, 600],
  yBoundaries: [100, 160, 280, 400],
};

test('pixel-derived grids preserve multi-line cells and keep adjacent text outside', () => {
  const mixedWords: OCRWord[] = [
    { text: '대회일정', bbox: { x0: 20, y0: 120, x1: 100, y1: 142 }, confidence: 94 },
    { text: '구분', bbox: { x0: 270, y0: 120, x1: 310, y1: 140 }, confidence: 97 },
    { text: '일정', bbox: { x0: 470, y0: 120, x1: 510, y1: 140 }, confidence: 96 },
  ];
  const result = analyzeDocument([
    line('대회일정 구분 일정', 120, { x: 20, width: 490, height: 22, words: mixedWords }),
    line('서면심사 및', 185, { x: 245, width: 110 }),
    line('참가팀 발표', 218, { x: 245, width: 110 }),
    line('07.28(화)', 205, { x: 450, width: 100 }),
    line('멘토링 및', 305, { x: 255, width: 90 }),
    line('예선', 340, { x: 280, width: 40 }),
    line('07.29(수) ~', 300, { x: 440, width: 120 }),
    line('08.05(수) 中', 330, { x: 440, width: 120 }),
    line('각 대학 진행', 360, { x: 440, width: 120 }),
    line('※ 세부 일정은 변경될 수 있습니다.', 425, { x: 200, width: 350 }),
  ], { tableGrids: [ruledGrid] });
  const table = result.blocks.find((block) => block.type === 'table');
  assert.ok(table && table.type === 'table');
  assert.deepEqual(table.header, ['구분', '일정']);
  assert.deepEqual(table.rows, [
    ['서면심사 및\n참가팀 발표', '07.28(화)'],
    ['멘토링 및\n예선', '07.29(수) ~\n08.05(수) 中\n각 대학 진행'],
  ]);
  assert.ok(result.markdown.includes('서면심사 및<br>참가팀 발표'));
  assert.ok(result.plainText.includes('대회일정'));
  assert.ok(result.plainText.includes('※ 세부 일정은 변경될 수 있습니다.'));
  assert.ok(!table.header.join(' ').includes('대회일정'));
  assert.equal(result.stats.tables, 1);
});

test('partial grid results contain empty cells without invented placeholders', () => {
  const result = analyzeDocument([line('예선', 200, { x: 260, width: 40 })], { tableGrids: [ruledGrid] });
  const table = result.blocks[0];
  assert.equal(table.type, 'table');
  if (table.type !== 'table') return;
  assert.deepEqual(table.header, ['', '']);
  assert.deepEqual(table.rows, [['예선', ''], ['', '']]);
  assert.equal(result.plainText.replace(/\s/g, ''), '예선');
  assert.equal(analyzeDocument([], { tableGrids: [ruledGrid] }).stats.tables, 0);
});

test('a crossing line without word boxes is not swallowed by a grid', () => {
  const result = analyzeDocument([
    line('Outside paragraph overlapping the table', 185, { x: 20, width: 360 }),
    line('inside', 320, { x: 230, width: 65 }),
  ], { tableGrids: [ruledGrid] });
  assert.ok(result.blocks.some((block) => block.type === 'paragraph' && block.text.includes('Outside paragraph')));
  const table = result.blocks.find((block) => block.type === 'table');
  assert.ok(table && table.type === 'table');
  assert.ok(!JSON.stringify(table.rows).includes('Outside paragraph'));
});

test('separate left section labels precede adjacent right-side text', () => {
  const result = analyzeDocument([
    line('공모분야', 20, { x: 20, width: 80, height: 24 }),
    line('AI 서비스톤: 생성형 도구로 서비스 결과물을 구현하는 분야', 22, { x: 240, width: 600, height: 20 }),
    line('AI 아이디어 기획톤: 문제를 정의하고 해결방안을 제안', 52, { x: 240, width: 560, height: 20 }),
    line('참여혜택', 180, { x: 20, width: 80, height: 24 }),
    line('- 참여 학생 대상 수료증과 멘토링을 제공합니다.', 182, { x: 240, width: 480, height: 20 }),
  ]);
  assert.equal(result.blocks[0].type, 'heading');
  assert.ok(result.markdown.startsWith('## 공모분야\n\nAI 서비스톤'));
  assert.ok(result.markdown.includes('## 참여혜택\n\n- 참여 학생'));
});

test('left labels combined into one OCR line can still be separated by geometry', () => {
  const result = analyzeDocument([
    line('공모분야 AI 서비스톤 서비스 결과물을 구현하는 분야', 20, { x: 20, width: 650, height: 24, words: [
      { text: '공모분야', bbox: { x0: 20, y0: 20, x1: 100, y1: 44 } },
      { text: 'AI 서비스톤 서비스 결과물을 구현하는 분야', bbox: { x0: 240, y0: 22, x1: 670, y1: 42 } },
    ] }),
    line('다른 기획 분야는 문제를 정의하고 해결방안을 제안합니다.', 52, { x: 240, width: 600 }),
  ]);
  assert.ok(result.markdown.startsWith('## 공모분야\n\nAI 서비스톤'));
});

test('invalid table boundaries are ignored without losing recognized text', () => {
  const bad = { ...ruledGrid, xBoundaries: [200, 600, 400] };
  const result = analyzeDocument([line('keep this text', 200, { x: 260, width: 100 })], { tableGrids: [bad] });
  assert.equal(result.stats.tables, 0);
  assert.ok(result.plainText.includes('keep this text'));
  assert.ok(result.issues.some((issue) => issue.code === 'invalid-geometry'));
});

test('grid cells preserve source whitespace between Korean OCR word chunks', () => {
  const words: OCRWord[] = [
    { text: '서', separatorBefore: '', bbox: { x0: 230, y0: 200, x1: 245, y1: 220 } },
    { text: '면', separatorBefore: '', bbox: { x0: 247, y0: 200, x1: 262, y1: 220 } },
    { text: '심사', separatorBefore: '', bbox: { x0: 264, y0: 200, x1: 294, y1: 220 } },
    { text: '및', separatorBefore: ' ', bbox: { x0: 305, y0: 200, x1: 320, y1: 220 } },
  ];
  const result = analyzeDocument([line('서면심사 및', 200, { x: 230, width: 90, words })], { tableGrids: [ruledGrid] });
  const table = result.blocks.find((block) => block.type === 'table');
  assert.ok(table && table.type === 'table');
  assert.equal(table.rows[0][0], '서면심사 및');
  assert.ok(!result.markdown.includes('서 면 심사'));
});

test('unknown spacing between independent OCR lines keeps the original safe default', () => {
  const result = analyzeDocument([
    line('첫', 200, { x: 230, width: 20, words: [{ text: '첫', separatorBefore: '', bbox: { x0: 230, y0: 200, x1: 250, y1: 220 } }] }),
    line('문장', 200, { x: 270, width: 40, words: [{ text: '문장', separatorBefore: '', bbox: { x0: 270, y0: 200, x1: 310, y1: 220 } }] }),
  ], { tableGrids: [ruledGrid] });
  const table = result.blocks.find((block) => block.type === 'table');
  assert.ok(table && table.type === 'table');
  assert.equal(table.rows[0][0], '첫 문장');
});
