import { useEffect } from 'react';
import type { Theme } from '../api/quizApi';

const COMPANY_INKS: readonly string[] = ['ink', 'plum', 'slate', 'teal'] satisfies Theme[];

/**
 * Prints the page in the company's ink: zduno.css reads <html data-theme>. No attribute is the
 * default form green, so 'form', a missing value (an older server) and an unknown one all remove it.
 * Only the attribute changes, never an inline style: the CSP stays strict.
 */
export function applyTheme(theme: Theme | undefined) {
  const root = document.documentElement;
  if (theme && COMPANY_INKS.includes(theme)) root.dataset.theme = theme;
  else delete root.dataset.theme;
}

/** The company's ink while this page is on screen; the default ink again once it is gone. */
export function useTheme(theme: Theme | undefined) {
  useEffect(() => {
    applyTheme(theme);
    return () => applyTheme(undefined);
  }, [theme]);
}
