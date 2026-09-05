import { IsUUID } from 'class-validator';

/** Shared validator for the ubiquitous `/:id` resource parameter. */
export class ResourceIdDto {
  @IsUUID(undefined, { message: 'id must be a valid UUID.' })
  id!: string;
}
