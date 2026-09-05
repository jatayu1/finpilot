import { AppDataSource } from '../config/data-source';
import { NotFoundError, ValidationError } from '../common/AppError';
import { CreateServiceDto, UpdateServiceDto } from '../dto/service.dto';
import { AdvisorProfile } from '../entities/AdvisorProfile';
import { Service, ServiceInterval, ServicePricingType } from '../entities/Service';
import { isPositive, toStored } from '../utils/money';

const serviceRepo = () => AppDataSource.getRepository(Service);

function validatePricing(
  pricingType: ServicePricingType,
  interval: ServiceInterval | null,
  amount: string,
): void {
  if (!isPositive(amount)) throw new ValidationError('Service amount must be greater than 0.');
  if (pricingType === ServicePricingType.RECURRING && interval === null) {
    throw new ValidationError('interval is required for a recurring service.');
  }
  if (pricingType === ServicePricingType.ONE_TIME && interval !== null) {
    throw new ValidationError('interval is not allowed for a one-time service.');
  }
}

async function assertProfile(advisorId: string): Promise<void> {
  if (
    !(await AppDataSource.getRepository(AdvisorProfile).findOne({ where: { userId: advisorId } }))
  ) {
    throw new NotFoundError('Advisor profile not found.');
  }
}

async function loadOwned(advisorId: string, serviceId: string): Promise<Service> {
  const service = await serviceRepo().findOne({ where: { id: serviceId, advisorId } });
  if (!service) throw new NotFoundError('Service not found.');
  return service;
}

export async function listOwn(advisorId: string): Promise<Service[]> {
  await assertProfile(advisorId);
  return serviceRepo().find({
    where: { advisorId },
    order: { isActive: 'DESC', createdAt: 'DESC' },
  });
}

export async function create(advisorId: string, dto: CreateServiceDto): Promise<Service> {
  await assertProfile(advisorId);
  const amount = toStored(dto.amount);
  const interval = dto.interval ?? null;
  validatePricing(dto.pricingType, interval, amount);

  const service = serviceRepo().create({
    advisorId,
    title: dto.title.trim(),
    description: dto.description.trim(),
    pricingType: dto.pricingType,
    amount,
    interval,
    isActive: true,
  });
  return serviceRepo().save(service);
}

export async function update(
  advisorId: string,
  serviceId: string,
  dto: UpdateServiceDto,
): Promise<Service> {
  const service = await loadOwned(advisorId, serviceId);
  if (dto.title !== undefined) service.title = dto.title.trim();
  if (dto.description !== undefined) service.description = dto.description.trim();
  if (dto.pricingType !== undefined) service.pricingType = dto.pricingType;
  if (dto.amount !== undefined) service.amount = toStored(dto.amount);
  if (Object.prototype.hasOwnProperty.call(dto, 'interval')) {
    service.interval = dto.interval ?? null;
  } else if (dto.pricingType === ServicePricingType.ONE_TIME) {
    service.interval = null;
  }
  if (dto.isActive !== undefined) service.isActive = dto.isActive;

  validatePricing(service.pricingType, service.interval, service.amount);
  return serviceRepo().save(service);
}

export async function retire(advisorId: string, serviceId: string): Promise<Service> {
  const service = await loadOwned(advisorId, serviceId);
  service.isActive = false;
  return serviceRepo().save(service);
}

export async function getActiveForAdvisor(advisorId: string, serviceId: string): Promise<Service> {
  const service = await serviceRepo().findOne({
    where: { id: serviceId, advisorId, isActive: true },
  });
  if (!service) throw new NotFoundError('Active advisor service not found.');
  return service;
}
