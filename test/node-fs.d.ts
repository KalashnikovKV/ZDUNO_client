// The tests read a few source files as text; the project has no Node types, so only this is declared.
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
}
