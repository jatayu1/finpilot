import { Brackets, EntityManager } from 'typeorm';
import { AppDataSource } from '../config/data-source';
import { ChargeInput, PaymentService } from '../common/PaymentService';
import { ConflictError, NotFoundError, ValidationError } from '../common/AppError';
import { Payment, PaymentStatus, PaymentType } from '../entities/Payment';
import { isPositive, toStored } from '../utils/money';

class SimulatedPaymentService implements PaymentService {
  async charge(manager: EntityManager, input: ChargeInput) {
    if (await manager.findOne(Payment, { where: { engagementId: input.engagementId } })) {
      throw new ConflictError('A simulated payment already exists for this engagement.');
    }
    const amount = toStored(input.amount);
    if (!isPositive(amount)) throw new ValidationError('Payment amount must be greater than 0.');

    const payment = manager.create(Payment, {
      engagementId: input.engagementId,
      memberId: input.memberId,
      advisorId: input.advisorId,
      amount,
      type: input.type as PaymentType,
      status: PaymentStatus.SIMULATED_PAID,
      nextChargeAt: null,
      paidAt: new Date(),
    });
    await manager.save(Payment, payment);
    return { paymentId: payment.id, status: payment.status };
  }

  async refund(manager: EntityManager, paymentId: string): Promise<void> {
    const payment = await manager.findOne(Payment, {
      where: { id: paymentId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!payment) throw new NotFoundError('Simulated payment not found.');
    if (payment.status === PaymentStatus.REFUNDED_SIM) return;
    if (payment.status !== PaymentStatus.SIMULATED_PAID) {
      throw new ConflictError('This simulated payment cannot be refunded.');
    }
    payment.status = PaymentStatus.REFUNDED_SIM;
    await manager.save(Payment, payment);
  }
}

export const simulatedPaymentService: PaymentService = new SimulatedPaymentService();

export interface PublicPayment {
  id: string;
  engagementId: string;
  memberId: string;
  advisorId: string;
  amount: string;
  type: PaymentType;
  status: PaymentStatus;
  paidAt: Date | null;
  createdAt: Date;
  perspective: 'PAID' | 'RECEIVED' | 'BOTH';
}

export async function listPayments(userId: string): Promise<PublicPayment[]> {
  const payments = await AppDataSource.getRepository(Payment)
    .createQueryBuilder('payment')
    .where(
      new Brackets((where) => {
        where
          .where('payment.memberId = :userId', { userId })
          .orWhere('payment.advisorId = :userId', { userId });
      }),
    )
    .orderBy('payment.createdAt', 'DESC')
    .addOrderBy('payment.id', 'ASC')
    .getMany();

  return payments.map((payment) => ({
    id: payment.id,
    engagementId: payment.engagementId,
    memberId: payment.memberId,
    advisorId: payment.advisorId,
    amount: payment.amount,
    type: payment.type,
    status: payment.status,
    paidAt: payment.paidAt,
    createdAt: payment.createdAt,
    perspective:
      payment.memberId === userId && payment.advisorId === userId
        ? 'BOTH'
        : payment.memberId === userId
          ? 'PAID'
          : 'RECEIVED',
  }));
}
