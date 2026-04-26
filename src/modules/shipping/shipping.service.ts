import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ShippingMethod, ShippingMethodDocument } from './schemas/shipping-method.schema';

export class CreateShippingMethodDto {
  name: string;
  description?: string;
  carrierName?: string;
  rateInCents: number;
  isFreeShipping?: boolean;
  freeShippingThresholdInCents?: number;
  estimatedDaysMin?: number;
  estimatedDaysMax?: number;
  isActive?: boolean;
  sortOrder?: number;
}

export class GetRatesDto {
  country: string;
  state?: string;
  orderValueInCents: number;
  weightGrams?: number;
}

@Injectable()
export class ShippingService {
  constructor(
    @InjectModel(ShippingMethod.name)
    private shippingMethodModel: Model<ShippingMethodDocument>,
  ) {}

  async create(tenantId: string, dto: CreateShippingMethodDto): Promise<ShippingMethodDocument> {
    return new this.shippingMethodModel({ tenantId, ...dto }).save();
  }

  async findAll(tenantId: string): Promise<ShippingMethodDocument[]> {
    return this.shippingMethodModel
      .find({ tenantId, isActive: true })
      .sort({ sortOrder: 1 })
      .lean()
      .exec() as unknown as ShippingMethodDocument[];
  }

  async getAvailableRates(
    tenantId: string,
    dto: GetRatesDto,
  ): Promise<(ShippingMethodDocument & { effectiveRateInCents: number })[]> {
    const methods = await this.shippingMethodModel
      .find({ tenantId, isActive: true })
      .lean()
      .exec();

    return methods
      .filter((m) => {
        const cond = m.conditions;
        if (cond.countries?.length && !cond.countries.includes(dto.country)) return false;
        if (cond.states?.length && dto.state && !cond.states.includes(dto.state)) return false;
        if (cond.minOrderValueInCents && dto.orderValueInCents < cond.minOrderValueInCents) return false;
        if (cond.maxOrderValueInCents && dto.orderValueInCents > cond.maxOrderValueInCents) return false;
        if (cond.minWeightGrams && dto.weightGrams && dto.weightGrams < cond.minWeightGrams) return false;
        if (cond.maxWeightGrams && dto.weightGrams && dto.weightGrams > cond.maxWeightGrams) return false;
        return true;
      })
      .map((m) => ({
        ...m,
        effectiveRateInCents:
          m.isFreeShipping ||
          (m.freeShippingThresholdInCents &&
            dto.orderValueInCents >= m.freeShippingThresholdInCents)
            ? 0
            : m.rateInCents,
      })) as any;
  }

  async update(tenantId: string, id: string, dto: Partial<CreateShippingMethodDto>): Promise<ShippingMethodDocument> {
    const method = await this.shippingMethodModel
      .findOneAndUpdate({ _id: id, tenantId }, { $set: dto }, { new: true })
      .lean()
      .exec();
    if (!method) throw new NotFoundException('Shipping method not found');
    return method as ShippingMethodDocument;
  }

  async remove(tenantId: string, id: string): Promise<void> {
    await this.shippingMethodModel.findOneAndDelete({ _id: id, tenantId });
  }
}
