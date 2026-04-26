import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Tenant, TenantDocument } from './schemas/tenant.schema';
import { CreateTenantDto, UpdateTenantDto } from './dto/tenant.dto';
import { TenantStatus } from '../../common/types';
import { PaginationDto } from '../../common/dto/pagination.dto';
import type { PaginatedResult } from '../../common/types';

@Injectable()
export class TenantsService {
  private readonly logger = new Logger(TenantsService.name);

  constructor(
    @InjectModel(Tenant.name) private tenantModel: Model<TenantDocument>,
  ) {}

  async create(dto: CreateTenantDto): Promise<TenantDocument> {
    const existing = await this.tenantModel.findOne({ slug: dto.slug }).lean();
    if (existing) {
      throw new ConflictException(`Tenant slug '${dto.slug}' is already taken`);
    }

    const tenant = new this.tenantModel({
      ...dto,
      status: TenantStatus.TRIAL,
      trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000), // 14-day trial
    });

    const saved = await tenant.save();
    this.logger.log(`Tenant created: ${saved.slug}`);
    return saved;
  }

  async findAll(pagination: PaginationDto): Promise<PaginatedResult<TenantDocument>> {
    const { skip, limit, sortBy = 'createdAt', sortOrder } = pagination;
    const sortDir = sortOrder === 'asc' ? 1 : -1;

    const [data, total] = await Promise.all([
      this.tenantModel
        .find()
        .sort({ [sortBy]: sortDir })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.tenantModel.countDocuments(),
    ]);

    return {
      data: data as unknown as TenantDocument[],
      meta: {
        total,
        page: pagination.page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNextPage: pagination.page * limit < total,
        hasPrevPage: pagination.page > 1,
      },
    };
  }

  async findBySlug(slug: string): Promise<TenantDocument> {
    const tenant = await this.tenantModel.findOne({ slug }).lean().exec();
    if (!tenant) throw new NotFoundException(`Tenant '${slug}' not found`);
    return tenant as TenantDocument;
  }

  async findById(id: string): Promise<TenantDocument> {
    const tenant = await this.tenantModel.findById(id).lean().exec();
    if (!tenant) throw new NotFoundException(`Tenant not found`);
    return tenant as TenantDocument;
  }

  async update(id: string, dto: UpdateTenantDto): Promise<TenantDocument> {
    const tenant = await this.tenantModel
      .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
      .lean()
      .exec();
    if (!tenant) throw new NotFoundException(`Tenant not found`);
    return tenant as TenantDocument;
  }

  async suspend(id: string, reason: string): Promise<TenantDocument> {
    const tenant = await this.tenantModel
      .findByIdAndUpdate(
        id,
        {
          $set: {
            status: TenantStatus.SUSPENDED,
            suspendedAt: new Date(),
            suspendReason: reason,
          },
        },
        { new: true },
      )
      .lean()
      .exec();
    if (!tenant) throw new NotFoundException(`Tenant not found`);
    this.logger.warn(`Tenant suspended: ${id} — ${reason}`);
    return tenant as TenantDocument;
  }

  async activate(id: string): Promise<TenantDocument> {
    const tenant = await this.tenantModel
      .findByIdAndUpdate(
        id,
        {
          $set: { status: TenantStatus.ACTIVE },
          $unset: { suspendedAt: 1, suspendReason: 1 },
        },
        { new: true },
      )
      .lean()
      .exec();
    if (!tenant) throw new NotFoundException(`Tenant not found`);
    return tenant as TenantDocument;
  }

  async remove(id: string): Promise<void> {
    const result = await this.tenantModel.findByIdAndDelete(id).exec();
    if (!result) throw new NotFoundException(`Tenant not found`);
    this.logger.log(`Tenant deleted: ${id}`);
  }
}
