import { useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';

function focusTarget(): HTMLElement | null {
  return document.querySelector<HTMLElement>('h1') ?? document.querySelector<HTMLElement>('main');
}

/**
 * After the path changes, moves focus to the page's main heading (or <main> when it has none), so
 * a keyboard or screen-reader user does not start again from the top of the document. Does nothing
 * on the first load, and leaves focus alone when the page has already put it somewhere. A page
 * that loads its content later keeps its place: for a few seconds the focus follows the heading
 * as long as the user has not moved it.
 */
export function FocusOnNavigate() {
  const { pathname } = useLocation();
  const previous = useRef(pathname);

  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    if (document.activeElement && document.activeElement !== document.body) return;

    let mine: HTMLElement | null = null;
    const place = () => {
      const active = document.activeElement;
      // The user, or the page itself, put focus somewhere else: leave it.
      if (active && active !== document.body && active !== mine) return;
      const target = focusTarget();
      if (!target || target === mine) return;
      target.tabIndex = -1;
      target.focus();
      mine = target;
    };
    place();
    const observer = new MutationObserver(place);
    observer.observe(document.body, { childList: true, subtree: true });
    const stop = window.setTimeout(() => observer.disconnect(), 3000);
    return () => {
      observer.disconnect();
      window.clearTimeout(stop);
    };
  }, [pathname]);

  return <Outlet />;
}
