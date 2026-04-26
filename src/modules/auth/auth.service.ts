import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { User, UserDocument } from '../users/schemas/user.schema';
import {
  RegisterDto,
  LoginDto,
  AuthResponseDto,
  RefreshTokenDto,
} from './dto/auth.dto';
import { JwtPayload, UserRole } from '../../common/types';

const BCRYPT_ROUNDS = 12;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async register(
    dto: RegisterDto,
    tenantId: string,
  ): Promise<AuthResponseDto> {
    const exists = await this.userModel
      .findOne({ tenantId, email: dto.email })
      .lean();

    if (exists) {
      throw new ConflictException('Email already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    const user = await new this.userModel({
      tenantId,
      email: dto.email,
      password: passwordHash,
      role: UserRole.CUSTOMER,
      profile: {
        firstName: dto.firstName,
        lastName: dto.lastName,
      },
    }).save();

    this.logger.log(`User registered: ${user.email} @ ${tenantId}`);
    return this.generateTokenPair(user);
  }

  async login(dto: LoginDto, tenantId: string): Promise<AuthResponseDto> {
    const user = await this.userModel
      .findOne({ tenantId, email: dto.email, isActive: true })
      .select('+password')
      .exec();

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.password);
    if (!passwordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    await this.userModel.findByIdAndUpdate(user._id, {
      $set: { lastLoginAt: new Date() },
      $inc: { loginCount: 1 },
    });

    this.logger.log(`User logged in: ${user.email} @ ${tenantId}`);
    return this.generateTokenPair(user);
  }

  async refreshToken(dto: RefreshTokenDto): Promise<AuthResponseDto> {
    let payload: JwtPayload;
    try {
      payload = this.jwtService.verify<JwtPayload>(dto.refreshToken, {
        secret: this.configService.get<string>('jwt.refreshSecret'),
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.userModel
      .findById(payload.sub)
      .select('+refreshToken')
      .exec();

    if (!user || !user.isActive) {
      throw new UnauthorizedException('User not found or inactive');
    }

    const tokenMatch = await bcrypt.compare(
      dto.refreshToken,
      user.refreshToken ?? '',
    );
    if (!tokenMatch) {
      throw new UnauthorizedException('Refresh token revoked');
    }

    return this.generateTokenPair(user);
  }

  async logout(userId: string): Promise<void> {
    await this.userModel.findByIdAndUpdate(userId, {
      $unset: { refreshToken: 1 },
    });
  }

  async validateJwtPayload(payload: JwtPayload): Promise<UserDocument> {
    const user = await this.userModel
      .findOne({ _id: payload.sub, tenantId: payload.tenantId, isActive: true })
      .lean()
      .exec();

    if (!user) throw new UnauthorizedException();
    return user as UserDocument;
  }

  private async generateTokenPair(user: UserDocument): Promise<AuthResponseDto> {
    const payload: JwtPayload = {
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
      tenantId: user.tenantId,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: this.configService.get<string>('jwt.secret'),
        expiresIn: this.configService.get<string>('jwt.expiresIn'),
      }),
      this.jwtService.signAsync(payload, {
        secret: this.configService.get<string>('jwt.refreshSecret'),
        expiresIn: this.configService.get<string>('jwt.refreshExpiresIn'),
      }),
    ]);

    // Store hashed refresh token
    const hashed = await bcrypt.hash(refreshToken, 10);
    await this.userModel.findByIdAndUpdate(user._id, {
      $set: { refreshToken: hashed },
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: 900, // 15 minutes in seconds
      user: {
        id: user._id.toString(),
        email: user.email,
        role: user.role,
        tenantId: user.tenantId,
        profile: {
          firstName: user.profile?.firstName,
          lastName: user.profile?.lastName,
          avatarUrl: user.profile?.avatarUrl,
        },
      },
    };
  }
}
