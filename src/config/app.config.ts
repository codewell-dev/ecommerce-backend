import { registerAs } from '@nestjs/config';

export default registerAs('app', () => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '3000', 10),
  appName: process.env.APP_NAME ?? 'SaaS Commerce API',
  appUrl: process.env.APP_URL ?? 'http://localhost:3000',
  allowedOrigins: (process.env.ALLOWED_ORIGINS ?? '*').split(','),
  throttleTtl: parseInt(process.env.THROTTLE_TTL ?? '60000', 10),
  throttleLimit: parseInt(process.env.THROTTLE_LIMIT ?? '100', 10),
  swaggerEnabled: process.env.SWAGGER_ENABLED !== 'false',
  swaggerTitle: process.env.SWAGGER_TITLE ?? 'SaaS Commerce API',
  swaggerDescription: process.env.SWAGGER_DESCRIPTION ?? '',
  swaggerVersion: process.env.SWAGGER_VERSION ?? '1.0',
  swaggerPath: process.env.SWAGGER_PATH ?? 'api/docs',
}));
