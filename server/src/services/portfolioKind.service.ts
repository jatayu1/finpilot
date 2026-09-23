import { isUUID } from 'class-validator';
import { EntityManager } from 'typeorm';
import { ConflictError, NotFoundError, ValidationError } from '../common/AppError';
import { AppDataSource } from '../config/data-source';
import { CreatePortfolioKindDto, UpdatePortfolioKindDto } from '../dto/portfolio.dto';
import { Asset } from '../entities/Asset';
import { Liability } from '../entities/Liability';
import { PortfolioKindOption, PortfolioKindScope } from '../entities/PortfolioKind';

export interface PublicPortfolioKindOption {
  id: string;
  scope: PortfolioKindScope;
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicPortfolioKindSummary {
  id: string;
  scope: PortfolioKindScope;
  name: string;
}

const reservedAliases: Record<PortfolioKindScope, ReadonlySet<string>> = {
  [PortfolioKindScope.ASSET]: new Set([
    'property',
    'properties',
    'real estate',
    'vehicle',
    'vehicles',
    'car',
    'cars',
    'investment',
    'investments',
    'other',
  ]),
  [PortfolioKindScope.LIABILITY]: new Set([
    'loan',
    'loans',
    'mortgage',
    'mortgages',
    'credit card',
    'credit cards',
    'creditcard',
    'other',
    'other debt',
  ]),
};

const kindRepo = () => AppDataSource.getRepository(PortfolioKindOption);

function postgresCode(error: unknown): string | undefined {
  const candidate = error as { code?: string; driverError?: { code?: string } };
  return candidate.code ?? candidate.driverError?.code;
}

function assertScope(scope: PortfolioKindScope): void {
  if (!Object.values(PortfolioKindScope).includes(scope)) {
    throw new ValidationError('scope must be ASSET or LIABILITY.');
  }
}

function normalizeDisplayName(value: unknown): { name: string; normalizedName: string } {
  if (typeof value !== 'string') throw new ValidationError('Portfolio kind name is required.');
  const name = value.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (!name) throw new ValidationError('Portfolio kind name is required.');
  if (name.length > 60) {
    throw new ValidationError('Portfolio kind name is too long (max 60 characters).');
  }
  return { name, normalizedName: name.toLocaleLowerCase('en-US') };
}

function aliasKey(name: string): string {
  return name.replace(/[_-]+/gu, ' ').replace(/\s+/gu, ' ').trim();
}

function assertNotBuiltIn(scope: PortfolioKindScope, normalizedName: string): void {
  if (reservedAliases[scope].has(aliasKey(normalizedName))) {
    throw new ConflictError(
      'This name matches a built-in portfolio kind. Choose the built-in option instead.',
    );
  }
}

function toPublic(option: PortfolioKindOption): PublicPortfolioKindOption {
  return {
    id: option.id,
    scope: option.scope,
    name: option.name,
    createdAt: option.createdAt,
    updatedAt: option.updatedAt,
  };
}

export function toPublicSummary(option: PortfolioKindOption): PublicPortfolioKindSummary {
  return { id: option.id, scope: option.scope, name: option.name };
}

async function loadOwned(
  manager: EntityManager,
  ownerId: string,
  id: string,
  lock?: 'pessimistic_read' | 'pessimistic_write',
): Promise<PortfolioKindOption> {
  if (!isUUID(id)) throw new ValidationError('id must be a valid UUID.');
  const option = await manager.findOne(PortfolioKindOption, {
    where: { id, userId: ownerId },
    ...(lock ? { lock: { mode: lock } } : {}),
  });
  if (!option) throw new NotFoundError('Portfolio kind not found.');
  return option;
}

async function assertNameFree(
  manager: EntityManager,
  ownerId: string,
  scope: PortfolioKindScope,
  normalizedName: string,
  exceptId?: string,
): Promise<void> {
  const clash = await manager.findOne(PortfolioKindOption, {
    where: { userId: ownerId, scope, normalizedName },
  });
  if (clash && clash.id !== exceptId) {
    throw new ConflictError('You already have a portfolio kind with this name in this section.');
  }
}

/**
 * Validate an Asset/Liability custom-kind selection and hold a shared row lock until the caller's
 * transaction commits. The lock makes delete-vs-assign races deterministic; the FK remains the
 * final database backstop.
 */
export async function resolveOwnedKindOption(
  manager: EntityManager,
  ownerId: string,
  scope: PortfolioKindScope,
  canonicalKind: string,
  kindOptionId: string | null | undefined,
  fieldName = 'kindOptionId',
): Promise<PortfolioKindOption | null> {
  assertScope(scope);
  if (kindOptionId === null || kindOptionId === undefined) return null;
  if (canonicalKind !== 'OTHER') {
    throw new ValidationError(`${fieldName} can only be used with the canonical OTHER kind.`);
  }
  if (!isUUID(kindOptionId)) {
    throw new ValidationError(`${fieldName} must be a valid portfolio kind id.`);
  }
  const option = await manager.findOne(PortfolioKindOption, {
    where: { id: kindOptionId, userId: ownerId, scope },
    lock: { mode: 'pessimistic_read' },
  });
  if (!option) throw new NotFoundError('Portfolio kind not found.');
  return option;
}

export async function listForOwner(
  ownerId: string,
  scope?: PortfolioKindScope,
): Promise<PublicPortfolioKindOption[]> {
  if (scope !== undefined) assertScope(scope);
  const options = await kindRepo().find({
    where: scope === undefined ? { userId: ownerId } : { userId: ownerId, scope },
    order: { scope: 'ASC', normalizedName: 'ASC', createdAt: 'ASC' },
  });
  return options.map(toPublic);
}

export async function create(
  ownerId: string,
  dto: CreatePortfolioKindDto,
): Promise<PublicPortfolioKindOption> {
  assertScope(dto.scope);
  const { name, normalizedName } = normalizeDisplayName(dto.name);
  assertNotBuiltIn(dto.scope, normalizedName);
  await assertNameFree(AppDataSource.manager, ownerId, dto.scope, normalizedName);
  const option = kindRepo().create({
    userId: ownerId,
    scope: dto.scope,
    name,
    normalizedName,
  });
  try {
    await kindRepo().save(option);
  } catch (error) {
    if (postgresCode(error) === '23505') {
      throw new ConflictError('You already have a portfolio kind with this name in this section.');
    }
    throw error;
  }
  return toPublic(option);
}

export async function update(
  ownerId: string,
  id: string,
  dto: UpdatePortfolioKindDto,
): Promise<PublicPortfolioKindOption> {
  return AppDataSource.transaction(async (manager) => {
    const option = await loadOwned(manager, ownerId, id, 'pessimistic_write');
    const { name, normalizedName } = normalizeDisplayName(dto.name);
    assertNotBuiltIn(option.scope, normalizedName);
    await assertNameFree(manager, ownerId, option.scope, normalizedName, option.id);
    option.name = name;
    option.normalizedName = normalizedName;
    try {
      await manager.save(PortfolioKindOption, option);
    } catch (error) {
      if (postgresCode(error) === '23505') {
        throw new ConflictError(
          'You already have a portfolio kind with this name in this section.',
        );
      }
      throw error;
    }
    return toPublic(option);
  });
}

export async function remove(ownerId: string, id: string): Promise<void> {
  await AppDataSource.transaction(async (manager) => {
    const option = await loadOwned(manager, ownerId, id, 'pessimistic_write');
    // A transaction has one PostgreSQL connection; keep these checks sequential rather than
    // issuing overlapping queries on that connection.
    const assetUses = await manager.count(Asset, { where: { kindOptionId: option.id } });
    const liabilityUses = await manager.count(Liability, { where: { kindOptionId: option.id } });
    if (assetUses + liabilityUses > 0) {
      throw new ConflictError(
        'This portfolio kind is used by an existing item and cannot be deleted.',
      );
    }
    try {
      await manager.remove(PortfolioKindOption, option);
    } catch (error) {
      if (postgresCode(error) === '23503') {
        throw new ConflictError(
          'This portfolio kind is used by an existing item and cannot be deleted.',
        );
      }
      throw error;
    }
  });
}
