import type { NumberGrouping } from '../types';

export function localeForNumberGrouping(numberGrouping: NumberGrouping): 'en-IN' | 'en-US' {
  return numberGrouping === 'INDIAN' ? 'en-IN' : 'en-US';
}
