import { registerDecorator, ValidationOptions } from 'class-validator';
import { assertMax2Decimals } from '../utils/money';

// A custom class-validator rule: the field must be a valid money amount (numeric, ≤ 2 decimals).
// It reuses money.ts's assertMax2Decimals, so the DTO rule and the storage/arithmetic layer can
// never drift apart — one source of truth for "what a valid amount is".
export function IsMoney(options?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isMoney',
      target: object.constructor,
      propertyName,
      options,
      validator: {
        validate(value: unknown): boolean {
          try {
            assertMax2Decimals(value as string | number);
            return true;
          } catch {
            return false;
          }
        },
        defaultMessage(): string {
          return 'must be a number with at most 2 decimal places';
        },
      },
    });
  };
}
