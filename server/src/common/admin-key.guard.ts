import * as crypto from 'node:crypto';
import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { loadConfig } from './config';

@Injectable()
export class AdminKeyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const config = loadConfig();
    if (!config.adminApiKey) {
      if (process.env.NODE_ENV === 'production') {
        throw new ForbiddenException('Set ADMIN_API_KEY before enabling document mutations in production.');
      }
      return true;
    }

    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | string[] | undefined> }>();
    const supplied = request.headers['x-admin-key'];
    if (typeof supplied !== 'string') {
      throw new ForbiddenException('A valid X-Admin-Key header is required for this operation.');
    }
    const expectedBuffer = Buffer.from(config.adminApiKey);
    const suppliedBuffer = Buffer.from(supplied);
    const valid = suppliedBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(suppliedBuffer, expectedBuffer);
    if (!valid) {
      throw new ForbiddenException('A valid X-Admin-Key header is required for this operation.');
    }
    return true;
  }
}
