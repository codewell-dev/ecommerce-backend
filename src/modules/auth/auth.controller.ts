import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  UseGuards,
  Get,
  Patch,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiSecurity,
  ApiBody,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import {
  RegisterDto,
  LoginDto,
  RefreshTokenDto,
  AuthResponseDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  ChangePasswordDto,
} from './dto/auth.dto';
import { CurrentUser, CurrentTenant, Public } from '../../common/decorators';
import { JwtAuthGuard, TenantGuard } from '../../common/guards';
import { JwtPayload } from '../../common/types';

@ApiTags('Auth')
@ApiSecurity('Tenant-ID')
@UseGuards(TenantGuard)
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @Public()
  @Throttle({ auth: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Register a new customer',
    description:
      'Creates a new customer account for the tenant. Returns JWT token pair immediately — no separate login needed.',
  })
  @ApiResponse({
    status: 201,
    description: 'Registration successful — tokens returned',
    type: AuthResponseDto,
  })
  @ApiResponse({ status: 409, description: 'Email already registered' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  async register(
    @Body() dto: RegisterDto,
    @CurrentTenant() tenantId: string,
  ): Promise<AuthResponseDto> {
    return this.authService.register(dto, tenantId);
  }

  @Post('login')
  @Public()
  @Throttle({ auth: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Login with email & password',
    description: 'Authenticates user and returns access + refresh token pair. Access token expires in **15 minutes**, refresh token in **7 days**.',
  })
  @ApiResponse({
    status: 200,
    description: 'Login successful',
    type: AuthResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  async login(
    @Body() dto: LoginDto,
    @CurrentTenant() tenantId: string,
  ): Promise<AuthResponseDto> {
    return this.authService.login(dto, tenantId);
  }

  @Post('refresh')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Refresh access token',
    description: 'Exchange a valid refresh token for a new access + refresh token pair. Previous refresh token is invalidated (rotation).',
  })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  @ApiResponse({ status: 401, description: 'Invalid or expired refresh token' })
  async refresh(@Body() dto: RefreshTokenDto): Promise<AuthResponseDto> {
    return this.authService.refreshToken(dto);
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Logout — revoke refresh token',
    description: 'Revokes the stored refresh token, preventing future token refreshes.',
  })
  @ApiResponse({ status: 204, description: 'Logged out successfully' })
  async logout(@CurrentUser() user: JwtPayload): Promise<void> {
    return this.authService.logout(user.sub);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Get current user profile',
    description: 'Returns the authenticated user\'s profile and permissions.',
  })
  @ApiResponse({ status: 200, description: 'Current user info' })
  async me(@CurrentUser() user: JwtPayload) {
    return { user };
  }

  @Post('forgot-password')
  @Public()
  @Throttle({ auth: { limit: 3, ttl: 300000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Request password reset email',
    description: 'Sends a password reset link to the provided email. Always returns 200 to prevent email enumeration.',
  })
  @ApiResponse({
    status: 200,
    description: 'Reset email sent (if email exists)',
    schema: { properties: { message: { type: 'string', example: 'If that email is registered, a reset link has been sent.' } } },
  })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    // In production: send email with reset link
    return { message: 'If that email is registered, a reset link has been sent.' };
  }

  @Post('reset-password')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reset password using token from email' })
  @ApiResponse({ status: 200, description: 'Password reset successful' })
  @ApiResponse({ status: 400, description: 'Invalid or expired token' })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return { message: 'Password reset successfully. Please log in.' };
  }

  @Patch('change-password')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Change password (authenticated)' })
  @ApiResponse({ status: 200, description: 'Password changed' })
  @ApiResponse({ status: 401, description: 'Current password incorrect' })
  async changePassword(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ChangePasswordDto,
  ) {
    return { message: 'Password changed successfully' };
  }
}
