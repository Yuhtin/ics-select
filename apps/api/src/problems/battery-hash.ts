import { createHash } from 'node:crypto';
import { batteryFingerprintSource, type BatteryCase } from '@ics-select/shared';

/**
 * Fingerprint of a problem's battery: SHA-256 over every case's order, input
 * and expected output, in the order Submit runs them. It changes whenever a
 * case is added, removed, reordered or edited.
 */
export function batteryHash(cases: readonly BatteryCase[]): string {
  return createHash('sha256').update(batteryFingerprintSource(cases), 'utf8').digest('hex');
}
