import { isUUID } from 'class-validator';
import { AppDataSource } from '../config/data-source';
import { Goal, GoalStatus } from '../entities/Goal';
import { CreateGoalDto, UpdateGoalDto } from '../dto/goal.dto';
import { ConflictError, NotFoundError, ValidationError } from '../common/AppError';
import { add, equals, isPositive, subtract, toStored } from '../utils/money';

const goalRepo = () => AppDataSource.getRepository(Goal);

export interface PublicGoal {
  id: string;
  name: string;
  targetAmount: string;
  savedAmount: string;
  targetDate: string | null;
  status: GoalStatus;
  createdAt: Date;
  updatedAt: Date;
}

function assertResourceId(id: string): void {
  if (!isUUID(id)) throw new ValidationError('id must be a valid UUID.');
}

function hasReachedTarget(savedAmount: string, targetAmount: string): boolean {
  const difference = subtract(savedAmount, targetAmount);
  return equals(difference, '0.00') || isPositive(difference);
}

function toPublicGoal(goal: Goal): PublicGoal {
  return {
    id: goal.id,
    name: goal.name,
    targetAmount: goal.targetAmount,
    savedAmount: goal.savedAmount,
    targetDate: goal.targetDate,
    status: goal.status,
    createdAt: goal.createdAt,
    updatedAt: goal.updatedAt,
  };
}

async function loadOwned(ownerId: string, id: string): Promise<Goal> {
  assertResourceId(id);
  const goal = await goalRepo().findOne({ where: { id, userId: ownerId } });
  if (!goal) throw new NotFoundError('Goal not found.');
  return goal;
}

// ownerId is explicit so M7 can safely reuse this read for an engaged member.
export async function listForOwner(ownerId: string): Promise<PublicGoal[]> {
  const goals = await goalRepo().find({
    where: { userId: ownerId },
    order: { createdAt: 'DESC' },
  });
  return goals.map(toPublicGoal);
}

export async function getForOwner(ownerId: string, id: string): Promise<PublicGoal> {
  return toPublicGoal(await loadOwned(ownerId, id));
}

export async function create(ownerId: string, dto: CreateGoalDto): Promise<PublicGoal> {
  const goal = goalRepo().create({
    userId: ownerId,
    name: dto.name.trim(),
    targetAmount: toStored(dto.targetAmount),
    savedAmount: '0.00',
    targetDate: dto.targetDate ?? null,
    status: GoalStatus.ACTIVE,
  });
  await goalRepo().save(goal);
  return toPublicGoal(goal);
}

export async function update(ownerId: string, id: string, dto: UpdateGoalDto): Promise<PublicGoal> {
  assertResourceId(id);

  return AppDataSource.transaction(async (manager) => {
    // Serialize target/status edits with contributions, avoiding a stale save that could overwrite
    // a concurrently increased savedAmount or its ACHIEVED transition.
    const goal = await manager.findOne(Goal, {
      where: { id, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!goal) throw new NotFoundError('Goal not found.');

    if (dto.name !== undefined) goal.name = dto.name.trim();
    if (dto.targetAmount !== undefined) goal.targetAmount = toStored(dto.targetAmount);
    if (dto.targetDate !== undefined) goal.targetDate = dto.targetDate;

    if (dto.status === GoalStatus.ARCHIVED) {
      goal.status = GoalStatus.ARCHIVED;
    } else if (goal.status === GoalStatus.ARCHIVED && dto.status !== GoalStatus.ACTIVE) {
      // Editing an archived goal's name/target/deadline must not silently unarchive it.
      goal.status = GoalStatus.ARCHIVED;
    } else if (hasReachedTarget(goal.savedAmount, goal.targetAmount)) {
      // Raising/lowering a target cannot leave the derived completion state stale.
      goal.status = GoalStatus.ACHIEVED;
    } else if (dto.status === GoalStatus.ACTIVE || goal.status === GoalStatus.ACHIEVED) {
      // Explicitly unarchive, or reactivate an achieved goal whose target was raised.
      goal.status = GoalStatus.ACTIVE;
    }

    await manager.save(goal);
    return toPublicGoal(goal);
  });
}

export async function remove(ownerId: string, id: string): Promise<void> {
  assertResourceId(id);
  await AppDataSource.transaction(async (manager) => {
    const goal = await manager.findOne(Goal, {
      where: { id, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!goal) throw new NotFoundError('Goal not found.');
    await manager.remove(goal);
  });
}

export async function contribute(ownerId: string, id: string, amount: string): Promise<PublicGoal> {
  assertResourceId(id);
  const contribution = toStored(amount);
  if (!isPositive(contribution)) {
    // Defensive service-level guard for callers other than the HTTP DTO path.
    throw new ValidationError('Contribution amount must be greater than 0.');
  }

  return AppDataSource.transaction(async (manager) => {
    // SELECT ... FOR UPDATE makes concurrent contributions line up behind one another. Each request
    // sees the last committed savedAmount, adds once, and re-checks completion in the same transaction.
    const goal = await manager.findOne(Goal, {
      where: { id, userId: ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!goal) throw new NotFoundError('Goal not found.');
    if (goal.status === GoalStatus.ARCHIVED) {
      throw new ConflictError('Archived goals cannot receive contributions.');
    }

    goal.savedAmount = add(goal.savedAmount, contribution);
    if (hasReachedTarget(goal.savedAmount, goal.targetAmount)) {
      goal.status = GoalStatus.ACHIEVED;
    }

    await manager.save(goal);
    return toPublicGoal(goal);
  });
}
