import { useEffect } from 'react';

export const SUFFIX = 'ZDUNO';

/**
 * Sets the browser tab title while the calling screen is mounted and puts the previous one back
 * on unmount (or when the title changes). `undefined` leaves the title alone, so a screen can
 * wait for data before it names itself.
 */
export function useDocumentTitle(title: string | undefined) {
  useEffect(() => {
    if (title === undefined) return;
    const previous = document.title;
    document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
