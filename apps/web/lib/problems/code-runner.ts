import type { CodeRunner } from '@ics-select/shared';
import { PyodideRunner } from './pyodide-runner';

declare global {
  interface Window {
    /** Replaces the default runner. Browser tests set this before the page loads. */
    __icsCodeRunner?: CodeRunner;
  }
}

let defaultRunner: CodeRunner | null = null;

/** The single place the problem page gets its CodeRunner from. */
export function getCodeRunner(): CodeRunner {
  if (typeof window !== 'undefined' && window.__icsCodeRunner) return window.__icsCodeRunner;
  defaultRunner ??= new PyodideRunner();
  return defaultRunner;
}
