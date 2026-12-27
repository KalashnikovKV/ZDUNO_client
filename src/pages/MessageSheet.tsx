import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../ui/Logo';

interface MessageSheetProps {
  title: string;
  children?: ReactNode;
  busy?: boolean;
  /** A way forward that is better than starting over, such as "Try again". */
  action?: ReactNode;
  /** Text of the link back to the join screen. */
  backLabel?: string;
  /**
   * The message replaced the screen the person was acting on (no navigation, so FocusOnNavigate
   * does not run): the title takes focus and is read out.
   */
  focusTitle?: boolean;
}

/** A short screen for loading, missing and closed states, with the way back. */
export function MessageSheet({
  title,
  children,
  busy,
  action,
  backLabel = 'Enter another code',
  focusTitle,
}: MessageSheetProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusTitle) titleRef.current?.focus();
  }, [focusTitle]);
  return (
    <main className="screen" aria-busy={busy || undefined}>
      <header className="screen-head">
        <Link to="/" className="inline-flex items-center pointer-coarse:min-h-11">
          <Logo className="text-2xl" />
          <span className="sr-only">, join a quiz</span>
        </Link>
      </header>
      <h1 ref={titleRef} tabIndex={focusTitle ? -1 : undefined} className="mt-8">
        {title}
      </h1>
      {children ? <p className="mt-4 text-lg">{children}</p> : null}
      <div className="screen-gap" />
      {busy ? null : (
        <div className="grid gap-3">
          {action}
          <Link to="/" className={`btn btn-big ${action ? 'btn-secondary' : 'btn-primary'}`}>
            {backLabel}
          </Link>
        </div>
      )}
    </main>
  );
}
