import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from '../../../src/modules/auth/auth.service';
import { User } from '../../../src/modules/users/schemas/user.schema';
import { UserRole } from '../../../src/common/types';

// ─── Mocks ────────────────────────────────────────────────────────────────────

const mockUser = {
  _id: '65a1b2c3d4e5f6a7b8c9d0e1',
  tenantId: 'test-store',
  email: 'john@example.com',
  password: '$2b$12$hashedpassword',
  role: UserRole.CUSTOMER,
  isActive: true,
  profile: { firstName: 'John', lastName: 'Doe' },
  loginCount: 0,
  save: jest.fn().mockResolvedValue(undefined),
};

const mockUserModel = {
  findOne: jest.fn(),
  findById: jest.fn(),
  findByIdAndUpdate: jest.fn(),
  prototype: {
    save: jest.fn(),
  },
};

const mockJwtService = {
  signAsync: jest.fn().mockResolvedValue('mock-token'),
  verify: jest.fn(),
};

const mockConfigService = {
  get: jest.fn().mockImplementation((key: string) => {
    const config: Record<string, string | number> = {
      'jwt.secret': 'test-secret',
      'jwt.expiresIn': '15m',
      'jwt.refreshSecret': 'test-refresh-secret',
      'jwt.refreshExpiresIn': '7d',
    };
    return config[key];
  }),
};

// ─── Test Suite ───────────────────────────────────────────────────────────────

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getModelToken(User.name), useValue: mockUserModel },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    jest.clearAllMocks();
  });

  // ─── register ─────────────────────────────────────────────────────────────

  describe('register()', () => {
    it('should register a new user and return token pair', async () => {
      mockUserModel.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue(null),
      });

      // Mock constructor and save
      const saveMock = jest.fn().mockResolvedValue(mockUser);
      jest
        .spyOn(mockUserModel as any, 'prototype', 'get')
        .mockReturnValue({ save: saveMock });

      // We need to mock the `new this.userModel(...)` call
      // Since jest doesn't support `new` mocking natively, we use a workaround:
      (mockUserModel as any).mockImplementation = jest.fn(() => ({
        ...mockUser,
        save: jest.fn().mockResolvedValue(mockUser),
      }));

      // The service uses `new this.userModel({...}).save()` — mock it
      const MockConstructor = jest.fn().mockImplementation(() => ({
        ...mockUser,
        save: jest.fn().mockResolvedValue(mockUser),
      }));

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          AuthService,
          { provide: getModelToken(User.name), useValue: MockConstructor },
          { provide: JwtService, useValue: mockJwtService },
          { provide: ConfigService, useValue: mockConfigService },
        ],
      }).compile();

      const svc = module.get<AuthService>(AuthService);
      (MockConstructor as any).findOne = jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(null),
      });
      (MockConstructor as any).findByIdAndUpdate = jest.fn().mockResolvedValue(mockUser);

      const result = await svc.register(
        { email: 'john@example.com', password: 'MyP@ssw0rd!' },
        'test-store',
      );

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(result).toHaveProperty('user');
      expect(result.user.email).toBe('john@example.com');
      expect(result.user.tenantId).toBe('test-store');
    });

    it('should throw ConflictException if email already exists', async () => {
      const MockConstructor = jest.fn();
      (MockConstructor as any).findOne = jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(mockUser), // email found
      });

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          AuthService,
          { provide: getModelToken(User.name), useValue: MockConstructor },
          { provide: JwtService, useValue: mockJwtService },
          { provide: ConfigService, useValue: mockConfigService },
        ],
      }).compile();

      const svc = module.get<AuthService>(AuthService);

      await expect(
        svc.register({ email: 'john@example.com', password: 'Pass@123' }, 'test-store'),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ─── login ────────────────────────────────────────────────────────────────

  describe('login()', () => {
    it('should return tokens when credentials are valid', async () => {
      const hashedPwd = await bcrypt.hash('MyP@ssw0rd!', 10);
      const userWithHash = { ...mockUser, password: hashedPwd };

      const MockConstructor = jest.fn();
      (MockConstructor as any).findOne = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(userWithHash),
        }),
      });
      (MockConstructor as any).findByIdAndUpdate = jest.fn().mockResolvedValue(userWithHash);

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          AuthService,
          { provide: getModelToken(User.name), useValue: MockConstructor },
          { provide: JwtService, useValue: mockJwtService },
          { provide: ConfigService, useValue: mockConfigService },
        ],
      }).compile();

      const svc = module.get<AuthService>(AuthService);
      const result = await svc.login(
        { email: 'john@example.com', password: 'MyP@ssw0rd!' },
        'test-store',
      );

      expect(result.accessToken).toBe('mock-token');
      expect(result.user.email).toBe('john@example.com');
    });

    it('should throw UnauthorizedException for wrong password', async () => {
      const hashedPwd = await bcrypt.hash('CorrectPass@1', 10);
      const userWithHash = { ...mockUser, password: hashedPwd };

      const MockConstructor = jest.fn();
      (MockConstructor as any).findOne = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(userWithHash),
        }),
      });

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          AuthService,
          { provide: getModelToken(User.name), useValue: MockConstructor },
          { provide: JwtService, useValue: mockJwtService },
          { provide: ConfigService, useValue: mockConfigService },
        ],
      }).compile();

      const svc = module.get<AuthService>(AuthService);

      await expect(
        svc.login({ email: 'john@example.com', password: 'WrongPass@1' }, 'test-store'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException if user not found', async () => {
      const MockConstructor = jest.fn();
      (MockConstructor as any).findOne = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(null),
        }),
      });

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          AuthService,
          { provide: getModelToken(User.name), useValue: MockConstructor },
          { provide: JwtService, useValue: mockJwtService },
          { provide: ConfigService, useValue: mockConfigService },
        ],
      }).compile();

      const svc = module.get<AuthService>(AuthService);

      await expect(
        svc.login({ email: 'ghost@example.com', password: 'Pass@123' }, 'test-store'),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  // ─── logout ───────────────────────────────────────────────────────────────

  describe('logout()', () => {
    it('should revoke the refresh token', async () => {
      const MockConstructor = jest.fn();
      (MockConstructor as any).findByIdAndUpdate = jest.fn().mockResolvedValue(mockUser);

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          AuthService,
          { provide: getModelToken(User.name), useValue: MockConstructor },
          { provide: JwtService, useValue: mockJwtService },
          { provide: ConfigService, useValue: mockConfigService },
        ],
      }).compile();

      const svc = module.get<AuthService>(AuthService);
      await expect(svc.logout('userId123')).resolves.not.toThrow();
      expect((MockConstructor as any).findByIdAndUpdate).toHaveBeenCalledWith(
        'userId123',
        { $unset: { refreshToken: 1 } },
      );
    });
  });
});
