'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowDownToLine, Braces, Check, ChevronDown, Code2,
  Copy, FileImage, GitBranch, Info, Layers3, LoaderCircle,
  Maximize2, PanelLeftClose, ScanLine, ShieldCheck, Square, Upload, X,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { usePixelmark } from '@/hooks/use-pixelmark';
import { DocumentIllustration, PixelmarkLogo } from './brand';
import { ProcessingStatus } from './processing-status';
import { remarkSafeBreaks } from './remark-safe-breaks';

type OutputTab = 'code' | 'preview';

function readableBytes(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function outputName(name: string | undefined) {
  return `${(name || 'pixelmark').replace(/\.[^.]+$/, '')}.md`;
}

export function Workbench() {
  const model = usePixelmark();
  const reducedMotion = useReducedMotion();
  const inputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const followOutput = useRef(true);
  const dragDepth = useRef(0);
  const noticeTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dragging, setDragging] = useState(false);
  const [outputTab, setOutputTab] = useState<OutputTab>('code');
  const [showBoxes, setShowBoxes] = useState(true);
  const [showGuide, setShowGuide] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [toast, setToast] = useState('');
  const [copied, setCopied] = useState(false);
  const busy = model.status === 'loading' || model.status === 'recognizing';
  const canEdit = model.status === 'complete' || model.status === 'cancelled' || model.status === 'error';
  const hasMarkdown = Boolean(model.markdown.trim());

  const notify = useCallback((message: string) => {
    if (noticeTimeout.current) clearTimeout(noticeTimeout.current);
    setToast(message);
    noticeTimeout.current = setTimeout(() => { setToast(''); setCopied(false); }, 2800);
  }, []);

  const receiveFile = useCallback((file: File) => {
    if (busy) { notify('현재 작업을 중지하면 새 이미지를 열 수 있어요.'); return; }
    setExpanded(false);
    setOutputTab('code');
    void model.process(file).catch(() => {});
  }, [busy, model.process, notify]);

  useEffect(() => {
    function paste(event: ClipboardEvent) {
      const image = Array.from(event.clipboardData?.files || []).find((file) => file.type.startsWith('image/'));
      if (!image) return;
      event.preventDefault();
      receiveFile(image);
    }
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, [receiveFile]);

  useEffect(() => () => { if (noticeTimeout.current) clearTimeout(noticeTimeout.current); }, []);

  useEffect(() => {
    if (!busy || !followOutput.current || !editorRef.current) return;
    const editor = editorRef.current;
    editor.scrollTop = editor.scrollHeight;
    if (gutterRef.current) gutterRef.current.scrollTop = editor.scrollTop;
  }, [model.markdown, busy]);

  useEffect(() => { followOutput.current = true; }, [model.source?.url]);

  async function copyMarkdown() {
    try {
      await navigator.clipboard.writeText(model.markdown);
      setCopied(true);
      notify('Markdown을 복사했어요.');
    } catch {
      setOutputTab('code');
      requestAnimationFrame(() => { editorRef.current?.focus(); editorRef.current?.select(); });
      notify('코드를 선택했어요. Ctrl+C 또는 ⌘C로 복사해 주세요.');
    }
  }

  function downloadMarkdown() {
    const blob = new Blob([model.markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = outputName(model.source?.name);
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Markdown 파일을 저장했어요.');
  }

  const lineCount = Math.max(1, model.markdown.split('\n').length);
  const confidence = model.stats ? Math.round(model.stats.confidence) : null;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#workspace">작업 공간으로 건너뛰기</a>
      <header className="site-header">
        <a href="/" className="brand" aria-label="PIXELMARK 홈">
          <PixelmarkLogo />
          <span>pixelmark<span className="brand-period">.</span></span>
        </a>
        <nav className="header-nav" aria-label="사이트 메뉴">
          <button className={`text-button ${showGuide ? 'active' : ''}`} onClick={() => setShowGuide(!showGuide)} aria-expanded={showGuide} aria-controls="how-it-works">작동 방식 <Info size={14} /></button>
          <a href="https://github.com/hslcrb/pixelmark" target="_blank" rel="noopener noreferrer" className="github-link"><GitBranch size={16} /><span>GitHub</span><span className="open-source-label">오픈소스</span></a>
        </nav>
      </header>

      <main>
        <AnimatePresence>
          {showGuide && (
            <motion.aside id="how-it-works" className="guide-panel" initial={reducedMotion ? false : { height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} aria-label="작동 방식">
              <div className="guide-content">
                <div><ScanLine size={20} /><h2>보이는 글자를 읽고</h2><p>이미지의 글자를 기기 안에서 인식해요. 처음에는 언어 데이터를 내려받아 준비해요.</p></div>
                <div><Layers3 size={20} /><h2>배치에서 구조를 찾고</h2><p>글자의 위치와 크기를 비교해 제목, 목록, 표를 구분해요. 복잡한 배치는 직접 확인해 주세요.</p></div>
                <div><Code2 size={20} /><h2>읽힌 부분부터 문서로</h2><p>각 영역의 인식이 끝나면 Markdown이 갱신돼요. 완료된 문서는 편집하고 가져갈 수 있어요.</p></div>
                <button className="icon-button guide-close" aria-label="작동 방식 닫기" onClick={() => setShowGuide(false)}><X size={18} /></button>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        <section className="workspace-intro">
          <div><h1>픽셀에서 문서로.</h1><p>이미지를 놓으면, 읽힌 부분부터 Markdown으로.</p></div>
          <span className="privacy-note"><ShieldCheck size={16} />이미지는 이 기기 안에</span>
        </section>

        <section id="workspace" className={`workbench ${expanded ? 'output-expanded' : ''}`} aria-label="이미지 Markdown 변환 작업 공간">
          <div className="workbench-toolbar">
            <div className="workbench-context"><span className="context-symbol"><Braces size={16} /></span><span>이미지 → Markdown</span></div>
            <label className="language-select">
              <span>문서 언어</span>
              <select aria-label="문서 언어" value={model.language} onChange={(event) => model.setLanguage(event.target.value as 'kor+eng' | 'eng')} disabled={busy}>
                <option value="kor+eng">한국어 + English</option><option value="eng">English</option>
              </select>
              <ChevronDown size={13} aria-hidden="true" />
            </label>
          </div>

          <div className="workspace-panels">
            <section className="source-panel" aria-label="원본 이미지">
              <div className="panel-header">
                <div className="panel-heading"><FileImage size={16} /><h2>원본 이미지</h2></div>
                {model.source && <button className="small-button" disabled={busy} onClick={() => inputRef.current?.click()}><Upload size={13} />바꾸기</button>}
              </div>
              <input ref={inputRef} className="file-input" type="file" accept="image/png,image/jpeg,image/webp,image/bmp" aria-label="변환할 이미지 파일" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) receiveFile(file); event.target.value = ''; }} />

              <div
                className={`source-surface ${dragging ? 'is-dragging' : ''} ${model.source ? 'has-source' : ''}`}
                onDragEnter={(event) => { event.preventDefault(); dragDepth.current += 1; setDragging(true); }}
                onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = busy ? 'none' : 'copy'; }}
                onDragLeave={(event) => { event.preventDefault(); dragDepth.current -= 1; if (dragDepth.current <= 0) { dragDepth.current = 0; setDragging(false); } }}
                onDrop={(event) => { event.preventDefault(); dragDepth.current = 0; setDragging(false); const file = event.dataTransfer.files[0]; if (file) receiveFile(file); }}
              >
                {dragging && <div className="drag-overlay"><ArrowDownToLine size={28} /><strong>여기에 이미지를 놓아주세요</strong></div>}
                {model.source ? (
                  <>
                    <div className="source-image-scroll">
                      <div className="image-frame" style={{ aspectRatio: `${model.source.width} / ${model.source.height}` }}>
                        {/* Native img keeps local blob URLs inside the browser without an image proxy. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={model.source.url} alt={`인식할 원본: ${model.source.name}`} />
                        {showBoxes && model.regions.length > 0 && <svg className="region-overlay" viewBox={`0 0 ${model.source.width} ${model.source.height}`} aria-label={`인식한 영역 ${model.regions.length}개`}>
                          {model.regions.map((region) => <rect key={region.id} x={region.x} y={region.y} width={region.width} height={region.height} className={region.confidence < 70 ? 'region-low' : 'region-high'}><title>{region.text} · 신뢰도 {Math.round(region.confidence)}%</title></rect>)}
                        </svg>}
                      </div>
                    </div>
                    <div className="source-controls">
                      <label className="checkbox-label"><input type="checkbox" checked={showBoxes} onChange={(event) => setShowBoxes(event.target.checked)} /><span className="custom-checkbox">{showBoxes && <Check size={10} />}</span>인식 영역 보기</label>
                      <span className="image-dimensions">{model.source.width} × {model.source.height}</span>
                    </div>
                  </>
                ) : (
                  <div className="empty-source">
                    <DocumentIllustration />
                    <h3>이미지 속 글자, 꺼내볼까요?</h3>
                    <p>이미지를 끌어 놓거나 붙여넣으세요.</p>
                    <button className="primary-button" onClick={() => inputRef.current?.click()}><Upload size={16} />이미지 선택</button>
                    <span className="file-hint">PNG, JPG, WebP · Ctrl / ⌘ + V</span>
                    <div className="sample-divider"><span />또는<span /></div>
                    <button className="sample-button" disabled={busy} onClick={() => { setOutputTab('code'); void model.processSample().catch(() => {}); }}><ScanLine size={15} />샘플 이미지로 시작</button>
                  </div>
                )}
              </div>
              <div className="panel-footer source-footer">
                {model.source ? <><span className="file-name" title={model.source.name}>{model.source.name}</span><span>{readableBytes(model.source.size)}</span></> : <><ShieldCheck size={13} /><span>업로드 없이 브라우저에서 처리해요</span></>}
              </div>
            </section>

            <section className="output-panel" aria-label="변환 결과">
              <div className="panel-header output-header">
                <div className="output-tabs" role="tablist" aria-label="결과 보기 방식" onKeyDown={(event) => {
                  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                  event.preventDefault();
                  const nextTab = event.key === 'Home' ? 'code' : event.key === 'End' ? 'preview' : outputTab === 'code' ? 'preview' : 'code';
                  setOutputTab(nextTab);
                  document.getElementById(nextTab === 'code' ? 'code-tab' : 'preview-tab')?.focus();
                }}>
                  <button id="code-tab" className={outputTab === 'code' ? 'selected' : ''} role="tab" tabIndex={outputTab === 'code' ? 0 : -1} aria-selected={outputTab === 'code'} aria-controls="markdown-panel" onClick={() => setOutputTab('code')}><Code2 size={15} />Markdown</button>
                  <button id="preview-tab" className={outputTab === 'preview' ? 'selected' : ''} role="tab" tabIndex={outputTab === 'preview' ? 0 : -1} aria-selected={outputTab === 'preview'} aria-controls="markdown-panel" onClick={() => setOutputTab('preview')}>미리보기</button>
                </div>
                <button className="icon-button expand-button" disabled={!model.source} aria-label={expanded ? '원본 이미지 함께 보기' : '결과 넓게 보기'} aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? <PanelLeftClose size={15} /> : <Maximize2 size={15} />}</button>
              </div>

              <div id="markdown-panel" role="tabpanel" aria-labelledby={outputTab === 'code' ? 'code-tab' : 'preview-tab'} className={`output-content ${hasMarkdown ? 'has-markdown' : ''}`}>
                {(hasMarkdown || (canEdit && model.source)) ? outputTab === 'code' ? (
                  <div className="code-editor-wrap">
                    <div ref={gutterRef} className="line-gutter" aria-hidden="true">{Array.from({ length: lineCount }, (_, i) => <span key={i}>{i + 1}</span>)}</div>
                    <textarea ref={editorRef} className="markdown-editor" aria-label="Markdown 코드" placeholder="이곳에서 Markdown을 편집할 수 있어요." value={model.markdown} onChange={(event) => model.setMarkdown(event.target.value)} readOnly={!canEdit} spellCheck={false} wrap="off" onScroll={(event) => { const editor = event.currentTarget; followOutput.current = editor.scrollHeight - editor.scrollTop - editor.clientHeight < 70; if (gutterRef.current) gutterRef.current.scrollTop = editor.scrollTop; }} />
                  </div>
                ) : (
                  <article className="markdown-preview">
                    <ReactMarkdown remarkPlugins={[remarkGfm, remarkSafeBreaks]} skipHtml disallowedElements={['img']} components={{ a: ({ children, href }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> }}>{model.markdown}</ReactMarkdown>
                  </article>
                ) : (
                  <div className="empty-output">
                    <div className={`output-placeholder-icon ${busy ? 'is-working' : ''}`}>{busy ? <LoaderCircle size={26} className="spin" /> : <Code2 size={28} strokeWidth={1.3} />}</div>
                    <h3>{busy ? '첫 번째 영역을 읽고 있어요' : '읽히는 순간, 문서가 됩니다'}</h3>
                    <p>{busy ? '인식이 끝난 영역부터 코드가 여기에 나타나요.' : '제목과 목록, 표까지. 이미지의 구조를 따라\nMarkdown이 이곳에 차곡차곡 쌓여요.'}</p>
                    {!busy && <div className="format-examples" aria-hidden="true"><span><b>#</b> 제목</span><span><b>−</b> 목록</span><span><b>▥</b> 표</span></div>}
                    {busy && <span className="first-load-note">첫 실행은 언어 데이터 준비에 시간이 걸릴 수 있어요.</span>}
                  </div>
                )}
              </div>

              <div className="panel-footer output-footer">
                <span>{busy ? <><span className="live-dot" />읽힌 영역부터 갱신 중</> : hasMarkdown ? `${lineCount}줄 · ${model.markdown.length.toLocaleString('ko-KR')}자${canEdit ? ' · 직접 편집 가능' : ''}` : '.md'}</span>
                <div className="output-actions">
                  <button className="small-button" disabled={!hasMarkdown} onClick={copyMarkdown}>{copied ? <Check size={13} /> : <Copy size={13} />}<span>{copied ? '복사됨' : '복사'}</span></button>
                  <button className="small-button save-button" disabled={!hasMarkdown} onClick={downloadMarkdown}><ArrowDownToLine size={13} /><span>저장</span></button>
                </div>
              </div>
            </section>
          </div>

          <ProcessingStatus status={model.status} stage={model.stage} progress={model.progress} logs={model.logs} />
        </section>

        {(model.error || model.status === 'cancelled') && <div className={`feedback-notice ${model.error ? 'error-notice' : ''}`} role={model.error ? 'alert' : 'status'}><Info size={17} /><p>{model.error || '변환을 중지했어요. 지금까지 읽은 내용은 편집하거나 저장할 수 있어요.'}</p>{!busy && <button className="text-button" onClick={() => inputRef.current?.click()}>다른 이미지 열기</button>}</div>}

        <div className="workspace-bottom">
          <div className="result-summary">
            {model.stats ? <><span><Layers3 size={14} />{model.stats.lines}개 텍스트 영역</span><span>평균 인식 신뢰도 {confidence}%</span><span>{(model.stats.elapsedMs / 1000).toFixed(1)}초</span></> : <span>내용은 더하지 않고, 보이는 글자와 배치를 읽어요.</span>}
          </div>
          {busy ? <button className="cancel-button" onClick={model.cancel}><Square size={10} fill="currentColor" />변환 중지</button> : model.source && <button className="text-button" onClick={() => { setExpanded(false); model.reset(); }}>새 문서 시작</button>}
        </div>

        {model.warnings.length > 0 && <details className="review-notes"><summary><Info size={14} />확인하면 좋은 부분 {model.warnings.length}개<ChevronDown size={14} /></summary><ul>{model.warnings.map((warning, i) => <li key={`${i}-${warning}`}>{warning}</li>)}</ul></details>}
      </main>

      <footer className="site-footer"><span>보이는 것을, 쓸 수 있는 것으로.</span><span>브라우저 OCR <span className="footer-dot">·</span> LLM 없이 <span className="footer-dot">·</span> 오픈소스</span></footer>

      <AnimatePresence>{toast && <motion.div className="toast" style={{ x: '-50%' }} role="status" initial={reducedMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 5 }}><Check size={15} />{toast}</motion.div>}</AnimatePresence>
    </div>
  );
}
