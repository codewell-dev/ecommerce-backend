import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from './schemas/user.schema';
import { PaginationDto } from '../../common/dto/pagination.dto';
import type { PaginatedResult } from '../../common/types';

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {}

  async findAll(
    tenantId: string,
    pagination: PaginationDto,
  ): Promise<PaginatedResult<UserDocument>> {
    const { skip, limit, sortBy = 'createdAt', sortOrder } = pagination;
    const sortDir = sortOrder === 'asc' ? 1 : -1;
    const filter = { tenantId };

    const [data, total] = await Promise.all([
      this.userModel
        .find(filter)
        .select('-password -refreshToken -passwordResetToken')
        .sort({ [sortBy]: sortDir })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.userModel.countDocuments(filter),
    ]);

    return {
      data: data as unknown as UserDocument[],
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

  async findById(tenantId: string, id: string): Promise<UserDocument> {
    const user = await this.userModel
      .findOne({ _id: id, tenantId })
      .select('-password -refreshToken')
      .lean()
      .exec();
    if (!user) throw new NotFoundException('User not found');
    return user as UserDocument;
  }

  async deactivate(tenantId: string, id: string): Promise<void> {
    const result = await this.userModel.findOneAndUpdate(
      { _id: id, tenantId },
      { $set: { isActive: false } },
    );
    if (!result) throw new NotFoundException('User not found');
  }
}
