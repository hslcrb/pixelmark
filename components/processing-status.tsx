'use client';

// Status transition adapted from KokonutUI's AI Text Loading (MIT),
// https://21st.dev/@kokonutd/components/ai-text-loading.
// Transitions follow real engine events; no simulated timers or progress.
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Circle, LoaderCircle, OctagonX, ScanLine } from 'lucide-react';

type Status = 'idle' | 'loading' | 'recognizing' | 'complete' | 'cancelled' | 'error';

export function ProcessingStatus({
  status,
  stage,
  progress,
  logs,
}: {
  status: Status;
  stage: string;
  progress: number;
  logs: Array<{ id: string; message: string; time: string | number }>;
}) {
  const reducedMotion = useReducedMotion();
  const busy = status === 'loading' || status === 'recognizing';
  const percentage = Math.min(100, Math.max(0, Math.round(progress * 100)));
  const label = stage || (status === 'idle' ? '이미지를 기다리고 있어요' : '작업 준비 중');

  return (
    <section className={`processing-strip status-${status}`} aria-label="변환 상태">
      <div className="processing-main">
        <span className="processing-icon" aria-hidden="true">
          {busy ? <LoaderCircle size={17} className="spin" /> : status === 'complete' ? <Check size={17} /> : status === 'error' ? <OctagonX size={17} /> : <ScanLine size={17} />}
        </span>
        <div className="processing-title" role="status" aria-live="polite" aria-atomic="true">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={label}
              initial={reducedMotion ? false : { opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -5 }}
              transition={{ duration: 0.16 }}
            >
              {label}
            </motion.span>
          </AnimatePresence>
        </div>
        {status !== 'idle' && <span className="progress-value">{percentage}%</span>}
        {status === 'idle' && <span className="local-status"><Circle size={7} fill="currentColor" /> 브라우저에서 실행</span>}
      </div>
      <div className="progress-track" role="progressbar" aria-label="전체 변환 진행률" aria-valuenow={percentage} aria-valuemin={0} aria-valuemax={100}>
        <div className="progress-fill" style={{ width: `${percentage}%` }} />
      </div>
      {logs.length > 0 && (
        <details className="processing-log">
          <summary>처리 기록 <span>{logs.length}개</span></summary>
          <ol>
            {logs.map((log) => (
              <li key={log.id}>
                <span>{log.message}</span>
                <time>{typeof log.time === 'number' ? `${(log.time / 1000).toFixed(1)}s` : log.time}</time>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
