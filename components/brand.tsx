export function PixelmarkLogo({ className = '' }: { className?: string }) {
  return (
    <svg className={className} width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M3 11V3h8M21 3h8v8M29 21v8h-8M11 29H3v-8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 22V10h6a5 5 0 0 1 0 10h-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function DocumentIllustration() {
  return (
    <div className="document-illustration" aria-hidden="true">
      <div className="document-echo" />
      <div className="document-paper">
        <div className="paper-kicker"><span className="paper-dot" />새로운 아이디어의 시작</div>
        <div className="paper-title">작은 생각이<br />선명한 문서로.</div>
        <div className="paper-rule" />
        <div className="paper-subtitle">함께 만드는 오늘</div>
        <div className="paper-line paper-line-long" />
        <div className="paper-line" />
        <div className="paper-table">
          <div /><div /><div /><div /><div /><div />
        </div>
        <div className="paper-footer">PIXELMARK <span>01</span></div>
        <span className="paper-focus paper-focus-one" />
        <span className="paper-focus paper-focus-two" />
      </div>
      <div className="document-format"><span>#</span> Markdown</div>
    </div>
  );
}
