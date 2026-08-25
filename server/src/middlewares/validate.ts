import { Request, Response, NextFunction, RequestHandler } from 'express';
import { plainToInstance, ClassConstructor } from 'class-transformer';
import { validate as runClassValidator } from 'class-validator';
import { ValidationError } from '../common/AppError';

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
  source: 'body' | 'query' = 'body',
): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const instance = plainToInstance(DtoClass, req[source] ?? {});
      const errors = await runClassValidator(instance, { whitelist: true });

      if (errors.length > 0) {
        // Each class-validator error has a `constraints` map of { rule: message }.
        const messages = errors.flatMap((e) => Object.values(e.constraints ?? {}));
        throw new ValidationError(messages.join(' '));
      }

      // Pass the cleaned/normalized data downstream. req.body is writable; req.query in
      // Express 5 is a read-only getter, so mutate its object in place instead of reassigning.
      if (source === 'body') {
        req.body = instance;
      } else {
        Object.assign(req.query, instance);
      }

      next();
    } catch (err) {
      next(err); // forward ValidationError (or anything unexpected) to the central errorHandler
    }
  };
}
