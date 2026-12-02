/** A generated, public sample image. Its text is OCR'd by exactly the same path as an upload. */
export async function createSampleImage(): Promise<File> {
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = 1400; canvas.height = 1150;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#252a34';
  const font = '"Wanted Sans", "Malgun Gothic", "Apple SD Gothic Neo", Arial, sans-serif';
  ctx.font = `700 52px ${font}`; ctx.fillText('작은 기록, 새로운 시작', 90, 115);
  ctx.font = `26px ${font}`; ctx.fillText('2026년 12월의 프로젝트 노트', 90, 170);
  ctx.font = `700 34px ${font}`; ctx.fillText('만들고 싶은 것', 90, 265);
  ctx.font = `26px ${font}`;
  ctx.fillText('- 이미지를 읽고 문서로 정리하기', 90, 322);
  ctx.fillText('- 읽힌 부분부터 바로 확인하기', 90, 370);
  ctx.fillText('- 내 기기에서 안전하게 처리하기', 90, 418);
  ctx.font = `700 34px ${font}`; ctx.fillText('프로젝트 일정', 90, 515);
  const xs = [90, 570, 950, 1310]; const ys = [560, 650, 750, 850, 950];
  ctx.strokeStyle = '#bcc3ce'; ctx.lineWidth = 2;
  for (const x of xs) { ctx.beginPath(); ctx.moveTo(x, ys[0]); ctx.lineTo(x, ys.at(-1)!); ctx.stroke(); }
  for (const y of ys) { ctx.beginPath(); ctx.moveTo(xs[0], y); ctx.lineTo(xs.at(-1)!, y); ctx.stroke(); }
  const rows = [['단계', '일정', '상태'], ['화면 설계', '12월 2일', '완료'], ['문자 인식', '12월 3일', '진행 중'], ['문서 검토', '12월 4일', '예정']];
  rows.forEach((row, r) => { ctx.font = `${r === 0 ? '700' : '400'} 27px ${font}`; row.forEach((cell, c) => ctx.fillText(cell, xs[c] + 30, ys[r] + 57)); });
  ctx.font = `24px ${font}`; ctx.fillText('완성된 Markdown은 직접 고치고 저장할 수 있어요.', 90, 1035);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('샘플 이미지를 만들 수 없어요.')), 'image/png'));
  canvas.width = 1; canvas.height = 1;
  return new File([blob], 'pixelmark-sample.png', { type: 'image/png' });
}
