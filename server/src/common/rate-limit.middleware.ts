import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

@Injectable()
export class RateLimitMiddleware implements NestMiddleware {
  private readonly requests = new Map<string, { count: number; resetAt: number }>();
  private readonly windowMs = 60_000;
  private readonly maxRequests = 120;

  use(request: Request, response: Response, next: NextFunction): void {
    const key = request.ip || request.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const current = this.requests.get(key);
    const bucket = !current || current.resetAt <= now
      ? { count: 0, resetAt: now + this.windowMs }
      : current;
    bucket.count++;
    this.requests.set(key, bucket);
    if (this.requests.size > 5000) {
      for (const [address, entry] of this.requests) {
        if (entry.resetAt <= now) this.requests.delete(address);
      }
    }

    if (bucket.count > this.maxRequests) {
      response.status(429).json({ statusCode: 429, message: 'Rate limit exceeded. Try again shortly.' });
      return;
    }
    next();
  }
}
