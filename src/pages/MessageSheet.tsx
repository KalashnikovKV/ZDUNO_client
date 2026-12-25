import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../ui/Logo';

interface MessageSheetProps {
  title: string;
  children?: ReactNode;
  busy?: boolean;
  /** A way forward that is better than starting over, such as "Try again". */
  action?: ReactNode;
  /** A rubber stamp above the title, such as "Closed". */
  stamp?: string;
  /** Text of the link back to the join screen. */
  backLabel?: string;
  /**
   * The sheet replaced the screen the person was acting on (no navigation, so FocusOnNavigate
   * does not run): the title takes focus and is read out.
   */
  focusTitle?: boolean;
}

/** A short sheet for loading, missing and closed states, with the way back. */
export function MessageSheet({
  title,
  children,
  busy,
  action,
  stamp,
  backLabel = 'Enter another code',
  focusTitle,
}: MessageSheetProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusTitle) titleRef.current?.focus();
  }, [focusTitle]);
  return (
    <main className="mx-auto min-h-dvh max-w-6xl px-3 pb-8 pt-[12vh] sm:px-6">
      <section className="sheet mx-auto w-full max-w-[29rem]" aria-busy={busy || undefined}>
        <header className="border-b-2 border-rule px-6 py-4 sm:px-9">
          <Link to="/">
            <Logo className="text-[1.75rem]" />
            <span className="sr-only">, join a quiz</span>
          </Link>
        </header>
        <div className="px-6 pb-9 pt-7 sm:px-9">
          {stamp ? (
            <p className="stamp-closed mb-4" aria-hidden="true">
              {stamp}
            </p>
          ) : null}
          <h1 ref={titleRef} tabIndex={focusTitle ? -1 : undefined} className="text-[1.75rem]">
            {title}
          </h1>
          {children ? <p className="mt-2 text-graphite-soft">{children}</p> : null}
          {busy ? null : (
            <div className="mt-7 flex flex-wrap gap-3">
              {action}
              <Link to="/" className="btn btn-secondary">
                {backLabel}
              </Link>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
