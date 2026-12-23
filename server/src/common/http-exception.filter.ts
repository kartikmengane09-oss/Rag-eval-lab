import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';

interface ErrorResponseBody {
  message?: string | string[];
  error?: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<{
      headersSent?: boolean;
      status?: (code: number) => { json: (body: unknown) => void };
    }>();
    const request = ctx.getRequest<{ method?: string; url?: string }>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let error = 'InternalServerError';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const res = body as ErrorResponseBody;
        message = res.message ?? exception.message;
        error = res.error ?? exception.name;
      } else {
        message = exception.message;
      }
    } else if (exception instanceof Error) {
      // Never leak stack traces or internal secrets to clients.
      this.logger.error(
        `Unhandled error on ${request?.method} ${request?.url}: ${exception.message}`,
        exception.stack,
      );
      if ((exception as Error & { code?: string }).code === 'LIMIT_FILE_SIZE') {
        status = HttpStatus.PAYLOAD_TOO_LARGE;
        error = 'PayloadTooLarge';
        message = 'Uploaded file exceeds the maximum allowed size.';
      }
    }

    if (response && typeof response.status === 'function' && !response.headersSent) {
      response.status(status).json({
        statusCode: status,
        error,
        message,
        timestamp: new Date().toISOString(),
        path: request?.url ?? '',
      });
    }
  }
}
