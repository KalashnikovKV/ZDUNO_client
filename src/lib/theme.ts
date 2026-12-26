import { useEffect } from 'react';
import type { Theme } from '../api/quizApi';

const COMPANY_GROUNDS: readonly string[] = ['ink', 'plum', 'slate', 'teal'] satisfies Theme[];

/**
 * Puts the page on the company’s ground: zduno.css reads <html data-theme>. No attribute is the
 * default yellow, so 'form', a missing value (an older server) and an unknown one all remove it.
 * Only the attribute changes, never an inline style: the CSP stays strict.
 */
export function applyTheme(theme: Theme | undefined) {
  const root = document.documentElement;
  if (theme && COMPANY_GROUNDS.includes(theme)) root.dataset.theme = theme;
  else delete root.dataset.theme;
}

/** The company’s ground while this page is on screen; the default yellow again once it is gone. */
export function useTheme(theme: Theme | undefined) {
  useEffect(() => {
    applyTheme(theme);
    return () => applyTheme(undefined);
  }, [theme]);
}
