import { IsNull } from 'typeorm';
import { AppDataSource } from '../config/data-source';
import { Category, CategoryKind } from '../entities/Category';
import { Transaction } from '../entities/Transaction';
import { Budget } from '../entities/Budget';
import { CreateCategoryDto, UpdateCategoryDto } from '../dto/category.dto';
import { ConflictError, ForbiddenError, NotFoundError } from '../common/AppError';

// Lazy repository accessors — resolved after AppDataSource.initialize() (same pattern as auth.service).
const categoryRepo = () => AppDataSource.getRepository(Category);
const transactionRepo = () => AppDataSource.getRepository(Transaction);
const budgetRepo = () => AppDataSource.getRepository(Budget);

// The shape returned to clients. `isSystem` is DERIVED from userId (no stored flag → one source of
// truth), and the internal userId column is never leaked.
export interface PublicCategory {
  id: string;
  name: string;
  kind: CategoryKind;
  isSystem: boolean;
  createdAt: Date;
  updatedAt: Date;
}

function toPublicCategory(c: Category): PublicCategory {
  return {
    id: c.id,
    name: c.name,
    kind: c.kind,
    isSystem: c.userId === null, // SYSTEM categories have no owner
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

// Load a category that `ownerId` is allowed to MODIFY (their own CUSTOM ones only):
//   • missing               → 404
//   • SYSTEM (userId null)   → 403 (everyone can SEE them; nobody may edit/delete them)
//   • another user's         → 404 (privacy: behave as if it doesn't exist for this owner, rule #3)
async function loadOwnedCustom(ownerId: string, id: string): Promise<Category> {
  const category = await categoryRepo().findOne({ where: { id } });
  if (!category) throw new NotFoundError('Category not found.');
  if (category.userId === null) throw new ForbiddenError('System categories cannot be modified.');
  if (category.userId !== ownerId) throw new NotFoundError('Category not found.');
  return category;
}

// Friendly pre-check mirroring the (userId, name, kind) unique index, so a duplicate returns a clean
// 409 instead of a raw DB constraint error. `exceptId` skips the row being renamed (used by update).
async function assertNameFree(
  ownerId: string,
  name: string,
  kind: CategoryKind,
  exceptId?: string,
): Promise<void> {
  const clash = await categoryRepo().findOne({ where: { userId: ownerId, name, kind } });
  if (clash && clash.id !== exceptId) {
    throw new ConflictError('You already have a category with this name and kind.');
  }
}

function postgresCode(error: unknown): string | undefined {
  const candidate = error as { code?: string; driverError?: { code?: string } };
  return candidate.code ?? candidate.driverError?.code;
}

// GET /categories — the member's full picker: shared SYSTEM categories + their own CUSTOM ones.
export async function listForOwner(ownerId: string): Promise<PublicCategory[]> {
  // An array of where-objects is OR'd by TypeORM: userId IS NULL (system) OR userId = ownerId (own).
  const categories = await categoryRepo().find({
    where: [{ userId: IsNull() }, { userId: ownerId }],
    order: { kind: 'ASC', name: 'ASC' },
  });
  return categories.map(toPublicCategory);
}

// POST /categories — create a CUSTOM category owned by this member (isSystem=false is implied by the
// owner being set). The server assigns userId; the DTO whitelist already dropped any client-sent one.
export async function create(ownerId: string, dto: CreateCategoryDto): Promise<PublicCategory> {
  const name = dto.name.trim();
  await assertNameFree(ownerId, name, dto.kind);
  const category = categoryRepo().create({
    userId: ownerId,
    name,
    kind: dto.kind,
  });
  try {
    await categoryRepo().save(category);
  } catch (error) {
    if (postgresCode(error) === '23505') {
      throw new ConflictError('You already have a category with this name and kind.');
    }
    throw error;
  }
  return toPublicCategory(category);
}

// PATCH /categories/:id — rename a CUSTOM category. Only the name changes (kind is fixed once
// transactions are tagged with it, per the DTO). System/others' categories are rejected upstream.
export async function update(
  ownerId: string,
  id: string,
  dto: UpdateCategoryDto,
): Promise<PublicCategory> {
  const category = await loadOwnedCustom(ownerId, id);
  const name = dto.name.trim();
  await assertNameFree(ownerId, name, category.kind, category.id); // kind fixed → only name moves
  category.name = name;
  try {
    await categoryRepo().save(category);
  } catch (error) {
    if (postgresCode(error) === '23505') {
      throw new ConflictError('You already have a category with this name and kind.');
    }
    throw error;
  }
  return toPublicCategory(category);
}

// DELETE /categories/:id — delete a CUSTOM category, but only when nothing references it.
export async function remove(ownerId: string, id: string): Promise<void> {
  const category = await loadOwnedCustom(ownerId, id);

  // Referential guard (spec / rule #10): a category in use may NOT be deleted → 409. The onDelete
  // RESTRICT on Transaction.categoryId is the DB backstop; this pre-check turns it into a clean error.
  const inUse = await transactionRepo().count({ where: { categoryId: id } });
  if (inUse > 0) {
    throw new ConflictError(
      'This category is used by existing transactions and cannot be deleted.',
    );
  }
  const budgetUse = await budgetRepo().count({ where: { categoryId: id } });
  if (budgetUse > 0) {
    throw new ConflictError('This category is used by an existing budget and cannot be deleted.');
  }

  try {
    await categoryRepo().remove(category);
  } catch (error) {
    // Close the race between the friendly counts and another request creating a reference.
    if (postgresCode(error) === '23503') {
      throw new ConflictError('This category is in use and cannot be deleted.');
    }
    throw error;
  }
}
