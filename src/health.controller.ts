import { Controller, Get } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Public } from './common/decorators';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject } from '@nestjs/common';
import { Cache } from 'cache-manager';

@ApiTags('Health')
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(
    @InjectConnection() private readonly mongoConnection: Connection,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'Health check', description: 'Returns system health status' })
  @ApiResponse({
    status: 200,
    description: 'All systems operational',
    schema: {
      example: {
        status: 'ok',
        uptime: 12345.67,
        timestamp: '2024-01-15T10:30:00.000Z',
        services: {
          database: 'connected',
          redis: 'connected',
        },
        version: '1.0.0',
        environment: 'production',
      },
    },
  })
  async check() {
    const dbState = this.mongoConnection.readyState;
    const dbStatus =
      dbState === 1
        ? 'connected'
        : dbState === 2
          ? 'connecting'
          : 'disconnected';

    let redisStatus = 'unknown';
    try {
      await this.cache.set('health:ping', 'pong', 5000);
      const pong = await this.cache.get('health:ping');
      redisStatus = pong === 'pong' ? 'connected' : 'error';
    } catch {
      redisStatus = 'disconnected';
    }

    const allHealthy = dbStatus === 'connected' && redisStatus === 'connected';

    return {
      status: allHealthy ? 'ok' : 'degraded',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      services: {
        database: dbStatus,
        redis: redisStatus,
      },
      version: process.env.npm_package_version ?? '1.0.0',
      environment: process.env.NODE_ENV ?? 'development',
    };
  }
}
