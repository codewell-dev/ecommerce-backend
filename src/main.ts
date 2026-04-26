import { NestFactory } from '@nestjs/core';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import compression from 'compression';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log', 'verbose', 'debug'],
  });

  const config = app.get(ConfigService);
  const port = config.get<number>('app.port', 3000);
  const nodeEnv = config.get<string>('app.nodeEnv', 'development');
  const swaggerEnabled = config.get<boolean>('app.swaggerEnabled', true);

  // ─── Security ───────────────────────────────────────────
  app.use(
    helmet({
      contentSecurityPolicy: nodeEnv === 'production',
      crossOriginEmbedderPolicy: nodeEnv === 'production',
    }),
  );
  app.use(compression());

  // ─── CORS ───────────────────────────────────────────────
  app.enableCors({
    origin: config.get<string[]>('app.allowedOrigins', ['*']),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Tenant-ID',
      'X-Request-ID',
    ],
  });

  // ─── Global Prefix & Versioning ─────────────────────────
  app.setGlobalPrefix('api');
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  // ─── Global Pipes ───────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
      stopAtFirstError: false,
    }),
  );

  // ─── Global Filters & Interceptors ──────────────────────
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(
    new LoggingInterceptor(),
    new TransformInterceptor(),
  );

  // ─── Swagger ────────────────────────────────────────────
  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle(config.get('app.swaggerTitle', 'SaaS Commerce API'))
      .setDescription(
        `
## Multi-Tenant E-Commerce API

A production-ready, scalable e-commerce backend supporting multiple stores.

### Authentication
All protected endpoints require a **Bearer JWT token**. Obtain tokens via \`POST /api/v1/auth/login\`.

### Multi-Tenancy
Include your **Tenant ID** in every request header: \`X-Tenant-ID: <your-tenant-id>\`

### Rate Limiting
- **100 requests / 60 seconds** per IP (global)
- Auth endpoints: **10 requests / 60 seconds**

### Versioning
All endpoints are versioned: \`/api/v1/...\`
      `.trim(),
      )
      .setVersion(config.get('app.swaggerVersion', '1.0'))
      .setContact('SaaS Commerce', 'https://saascommerce.io', 'api@saascommerce.io')
      .setLicense('Commercial License', 'https://saascommerce.io/license')
      .addServer(`http://localhost:${port}`, 'Local Development')
      .addServer('https://api.saascommerce.io', 'Production')
      .addServer('https://staging-api.saascommerce.io', 'Staging')
      .addBearerAuth(
        {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          name: 'Authorization',
          description: 'Enter your JWT access token',
          in: 'header',
        },
        'JWT-auth',
      )
      .addApiKey(
        {
          type: 'apiKey',
          name: 'X-Tenant-ID',
          in: 'header',
          description: 'Tenant identifier for multi-tenancy routing',
        },
        'Tenant-ID',
      )
      .addTag('Auth', 'Authentication & authorization endpoints')
      .addTag('Tenants', 'Tenant (store) management')
      .addTag('Users', 'User management & profiles')
      .addTag('Products', 'Product catalog management')
      .addTag('Product Variants', 'Product variant & attribute management')
      .addTag('Categories', 'Category hierarchy management')
      .addTag('Cart', 'Shopping cart (Redis-backed)')
      .addTag('Orders', 'Order lifecycle management')
      .addTag('Payments', 'Payment processing (Stripe)')
      .addTag('Inventory', 'Stock & inventory management')
      .addTag('Shipping', 'Shipping methods & rates')
      .addTag('Admin', 'Admin panel endpoints')
      .addTag('Webhooks', 'Incoming webhook handlers')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig, {
      operationIdFactory: (controllerKey, methodKey) =>
        `${controllerKey}_${methodKey}`,
      deepScanRoutes: true,
    });

    SwaggerModule.setup(
      config.get('app.swaggerPath', 'api/docs'),
      app,
      document,
      {
        swaggerOptions: {
          persistAuthorization: true,
          displayRequestDuration: true,
          docExpansion: 'none',
          filter: true,
          showExtensions: true,
          showCommonExtensions: true,
          tryItOutEnabled: true,
          tagsSorter: 'alpha',
          operationsSorter: 'alpha',
        },
        customSiteTitle: 'SaaS Commerce API Docs',
        customfavIcon: 'https://saascommerce.io/favicon.ico',
        customCss: `
          .swagger-ui .topbar { background: #1a1a2e; }
          .swagger-ui .topbar-wrapper .link { display: none; }
          .swagger-ui .info .title { color: #6c63ff; }
          .swagger-ui .btn.authorize { background: #6c63ff; border-color: #6c63ff; }
        `,
      },
    );

    console.log(
      `📚 Swagger docs available at: http://localhost:${port}/api/docs`,
    );
  }

  await app.listen(port);
  console.log(
    `🚀 Application is running on: http://localhost:${port}/api/v1`,
  );
  console.log(`🌍 Environment: ${nodeEnv}`);
}

bootstrap().catch(console.error);
