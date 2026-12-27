export const CODE_LENGTH = 6;

/** Keeps letters and digits only, upper-cased: "ab3-x9k" becomes "AB3X9K". */
export const cleanCode = (raw: string) =>
  raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODE_LENGTH);
