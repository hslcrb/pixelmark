'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { prepareImage, recognizeIncrementally, type DocumentLanguage } from '@/lib/recognize';
import { createSampleImage } from '@/lib/sample';

export type PixelmarkStatus = 'idle' | 'loading' | 'recognizing' | 'complete' | 'cancelled' | 'error';
interface State {
  status: PixelmarkStatus;
  progress: number;
  stage: string;
  source: { url: string; name: string; width: number; height: number; size: number } | null;
  markdown: string;
  regions: Array<{ id: string; x: number; y: number; width: number; height: number; confidence: number; text: string }>;
  logs: Array<{ id: string; message: string; time: string }>;
  error: string | null;
  warnings: string[];
  stats: { lines: number; blocks: number; confidence: number; elapsedMs: number } | null;
}
const initial: State = { status: 'idle', progress: 0, stage: '이미지를 기다리고 있어요', source: null, markdown: '', regions: [], logs: [], error: null, warnings: [], stats: null };

export function usePixelmark() {
  const [state, setState] = useState<State>(initial);
  const [language, setLanguage] = useState<DocumentLanguage>('kor+eng');
  const active = useRef<AbortController | null>(null);
  const job = useRef(0);
  const previewUrl = useRef<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; job.current++; active.current?.abort(); if (previewUrl.current) URL.revokeObjectURL(previewUrl.current); };
  }, []);

  const cancel = useCallback(() => {
    if (!active.current) return;
    job.current++;
    active.current.abort(); active.current = null;
    setState(previous => ({ ...previous, status: 'cancelled', stage: '중지했어요. 지금까지 읽은 내용은 남아 있어요.' }));
  }, []);

  const reset = useCallback(() => {
    job.current++; active.current?.abort(); active.current = null;
    if (previewUrl.current) { URL.revokeObjectURL(previewUrl.current); previewUrl.current = null; }
    setState(initial);
  }, []);

  const process = useCallback(async (file: File) => {
    active.current?.abort();
    const currentJob = ++job.current;
    const controller = new AbortController(); active.current = controller;
    const current = () => mounted.current && currentJob === job.current && !controller.signal.aborted;
    const start = performance.now();
    let logCount = 0;
    const log = (message: string) => ({ id: `${currentJob}-${logCount++}`, message, time: new Date().toLocaleTimeString('ko-KR', { hour12: false }) });
    setState({ ...initial, status: 'loading', stage: '이미지를 준비하고 있어요', logs: [log('이미지 파일을 기기 안에서 열어요.')] });
    if (previewUrl.current) { URL.revokeObjectURL(previewUrl.current); previewUrl.current = null; }
    let prepared: Awaited<ReturnType<typeof prepareImage>> | null = null;
    try {
      prepared = await prepareImage(file, controller.signal);
      if (!current()) return;
      const url = URL.createObjectURL(file); previewUrl.current = url;
      const originalWarnings = prepared.warnings;
      setState(previous => ({ ...previous, source: { url, name: file.name, width: prepared!.width, height: prepared!.height, size: file.size }, progress: 0.03, warnings: originalWarnings, logs: [...previous.logs, log(`이미지 준비 완료${prepared!.tableGrids.length ? `, 표 ${prepared!.tableGrids.length}개 검출` : ''}`)] }));
      const result = await recognizeIncrementally(prepared, language, controller.signal, update => {
        if (!current()) return;
        setState(previous => ({
          ...previous, status: update.progress >= 0.2 ? 'recognizing' : 'loading', stage: update.stage,
          progress: Math.max(previous.progress, update.progress),
          logs: update.message ? [...previous.logs, log(update.message)] : previous.logs,
          markdown: update.document ? update.document.markdown : previous.markdown,
          regions: update.lines ? update.lines.map((line, index) => ({ id: line.id ?? String(index), x: line.bbox.x0, y: line.bbox.y0, width: line.bbox.x1 - line.bbox.x0, height: line.bbox.y1 - line.bbox.y0, confidence: line.confidence ?? 0, text: line.text })) : previous.regions,
          stats: update.document ? { lines: update.document.stats.sourceLines, blocks: update.document.stats.blocks, confidence: update.document.confidence ?? 0, elapsedMs: performance.now() - start } : previous.stats,
          warnings: update.document ? [...new Set([...originalWarnings, ...update.document.issues.filter(issue => issue.severity === 'warning').map(issue => issue.message)])].slice(0, 5) : previous.warnings,
        }));
      });
      if (!current()) return;
      setState(previous => ({
        ...previous, status: 'complete', progress: 1,
        stage: result.markdown.trim() ? '변환 완료. 문서를 확인하고 가져가세요.' : '읽을 수 있는 글자가 없어요. 더 선명한 이미지로 다시 시도해 주세요.',
        logs: [...previous.logs, log(`변환 완료: ${result.stats.sourceLines}줄, ${result.stats.blocks}개 문서 블록`)],
        stats: { lines: result.stats.sourceLines, blocks: result.stats.blocks, confidence: result.confidence ?? 0, elapsedMs: performance.now() - start },
      }));
    } catch (error) {
      if (!current()) return;
      const message = error instanceof Error ? error.message : '변환 중 문제가 생겼어요. 이미지를 다시 선택해 주세요.';
      setState(previous => ({ ...previous, status: 'error', stage: '변환을 완료하지 못했어요', error: message, logs: [...previous.logs, log(message)] }));
    } finally {
      if (prepared) { prepared.canvas.width = 1; prepared.canvas.height = 1; }
      if (currentJob === job.current) active.current = null;
    }
  }, [language]);

  const processSample = useCallback(async () => {
    const generation = job.current;
    try {
      const image = await createSampleImage();
      if (!mounted.current || generation !== job.current) return;
      await process(image);
    } catch (error) {
      if (!mounted.current || generation !== job.current) return;
      setState(previous => ({ ...previous, status: 'error', error: error instanceof Error ? error.message : '샘플을 준비하지 못했어요.' }));
    }
  }, [process]);

  const setMarkdown = useCallback((markdown: string) => setState(previous => ['complete', 'cancelled', 'error'].includes(previous.status) ? { ...previous, markdown } : previous), []);
  return { ...state, language, setLanguage, process, processSample, cancel, reset, setMarkdown };
}
