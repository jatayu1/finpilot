import { Request, Response, NextFunction, RequestHandler } from 'express';
import { plainToInstance, ClassConstructor } from 'class-transformer';
import {
  validate as runClassValidator,
  ValidationError as FieldValidationError,
} from 'class-validator';
import { ValidationError } from '../common/AppError';

function validationMessages(errors: FieldValidationError[], parentPath = ''): string[] {
  return errors.flatMap((error) => {
    const path = [parentPath, error.property].filter(Boolean).join('.');
    // Keep existing top-level wording stable. Nested DTOs need their full path so users can
    // distinguish openingUsage.amount (or items.0.amount) from another amount in the form.
    const messages = Object.values(error.constraints ?? {}).map((message) =>
      parentPath ? `${path}: ${message}` : message,
    );
    return [...messages, ...validationMessages(error.children ?? [], path)];
  });
}

// Generic request validator. Usage on a route: validate(RegisterDto)  /  validate(SomeQueryDto, 'query').
//
// It does the four steps a DTO needs to actually mean anything:
//   1. plainToInstance → turn the raw JSON into a real DTO class instance (this runs @Transform,
//      e.g. lowercasing the email). Decorators do nothing on a plain object.
//   2. validate({ whitelist: true }) → run the rules AND strip any field the DTO didn't declare,
//      so a client-sent `role`/`status`/`id` is dropped (mass-assignment guard).
//   3. on failure → collect each field's message and throw ValidationError → 400 via errorHandler.
//   4. on success → hand the cleaned instance to the rest of the request.
export function validate<T extends object>(
  DtoClass: ClassConstructor<T>,
  source: 'body' | 'query' | 'params' = 'body',
): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const instance = plainToInstance(DtoClass, req[source] ?? {});
      const errors = await runClassValidator(instance, { whitelist: true });

      if (errors.length > 0) {
        // Nested DTO parents may have no constraints themselves; their children contain them.
        const messages = validationMessages(errors);
        throw new ValidationError(messages.join(' ') || 'Validation failed.');
      }

      // Pass the cleaned/normalized data downstream. In Express 5 `req.query` is a getter that
      // reparses the URL; mutating one returned object is lost on the next access. Shadow that
      // prototype getter on this request with the validated DTO instance instead.
      if (source === 'body') {
        req.body = instance;
      } else if (source === 'query') {
        Object.defineProperty(req, 'query', {
          value: instance,
          configurable: true,
          enumerable: true,
        });
      } else {
        Object.assign(req.params, instance);
      }

      next();
    } catch (err) {
      next(err); // forward ValidationError (or anything unexpected) to the central errorHandler
    }
  };
}
