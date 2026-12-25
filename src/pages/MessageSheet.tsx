import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../ui/Logo';

interface MessageSheetProps {
  title: string;
  children?: ReactNode;
  busy?: boolean;
  /** A way forward that is better than starting over, such as "Try again". */
  action?: ReactNode;
}

/** A short sheet for loading, missing and closed states, with the way back. */
export function MessageSheet({ title, children, busy, action }: MessageSheetProps) {
  return (
    <main className="grid min-h-dvh place-items-center px-3 py-8 sm:px-6">
      <section className="sheet w-full max-w-[29rem]" aria-busy={busy || undefined}>
        <header className="border-b-2 border-graphite px-6 py-4 sm:px-9">
          <Link to="/">
            <Logo className="text-[1.75rem]" />
            <span className="sr-only">, join a quiz</span>
          </Link>
        </header>
        <div className="px-6 pb-9 pt-7 sm:px-9">
          <h1 className="text-[1.75rem]">{title}</h1>
          {children ? <p className="mt-2 text-graphite-soft">{children}</p> : null}
          {busy ? null : (
            <div className="mt-7 flex flex-wrap gap-3">
              {action}
              <Link to="/" className="btn btn-secondary">
                Enter another code
              </Link>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
