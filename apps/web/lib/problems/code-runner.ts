import type { CodeRunner } from '@ics-select/shared';
import { PyodideRunner } from './pyodide-runner';

declare global {
  interface Window {
    /** Replaces the default runner outside production builds. Browser tests set this before the page loads. */
    __icsCodeRunner?: CodeRunner;
  }
}

let defaultRunner: CodeRunner | null = null;

/** The single place the problem page gets its CodeRunner from. */
export function getCodeRunner(): CodeRunner {
  if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined' && window.__icsCodeRunner) {
    return window.__icsCodeRunner;
  }
  defaultRunner ??= new PyodideRunner();
  return defaultRunner;
}
