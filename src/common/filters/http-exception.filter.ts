import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { MongoServerError } from 'mongodb';
import { Error as MongooseError } from 'mongoose';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let errors: unknown[] | undefined;
    let code = 'INTERNAL_ERROR';

    // ─── NestJS HTTP Exception ────────────────────────────
    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (typeof exceptionResponse === 'object') {
        const res = exceptionResponse as Record<string, unknown>;
        message = (res['message'] as string) ?? message;
        errors = Array.isArray(res['message'])
          ? (res['message'] as unknown[])
          : undefined;
        code = (res['error'] as string) ?? code;
      }
    }

    // ─── MongoDB Duplicate Key Error ──────────────────────
    else if (exception instanceof MongoServerError && exception.code === 11000) {
      status = HttpStatus.CONFLICT;
      message = 'Duplicate entry — resource already exists';
      code = 'DUPLICATE_KEY';
      const field = Object.keys(exception.keyPattern ?? {})[0];
      if (field) message = `'${field}' already exists`;
    }

    // ─── Mongoose Validation Error ────────────────────────
    else if (exception instanceof MongooseError.ValidationError) {
      status = HttpStatus.UNPROCESSABLE_ENTITY;
      message = 'Validation failed';
      code = 'VALIDATION_ERROR';
      errors = Object.values(exception.errors).map((e) => ({
        field: e.path,
        message: e.message,
      }));
    }

    // ─── Mongoose CastError (invalid ObjectId etc.) ───────
    else if (exception instanceof MongooseError.CastError) {
      status = HttpStatus.BAD_REQUEST;
      message = `Invalid value for field '${exception.path}'`;
      code = 'CAST_ERROR';
    }

    // ─── Unknown errors ───────────────────────────────────
    else if (exception instanceof Error) {
      this.logger.error(exception.message, exception.stack);
    }

    const body = {
      success: false,
      statusCode: status,
      code,
      message,
      ...(errors ? { errors } : {}),
      timestamp: new Date().toISOString(),
      path: request.url,
      method: request.method,
    };

    this.logger.warn(
      `[${request.method}] ${request.url} → ${status} — ${message}`,
    );

    response.status(status).json(body);
  }
}
