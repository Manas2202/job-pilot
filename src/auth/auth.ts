import {
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  HttpCode,
  HttpException,
  Inject,
  Injectable,
  Post,
  Req,
  Res,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { APP_CONFIG, Env } from '../config/env';
import { COOKIE, createSession, parseCookies, readSession, safeEqual, SESSION_DAYS } from './session';

export const PUBLIC = 'isPublic';
export const Public = () => SetMetadata(PUBLIC, true);

/** Global guard: every /api route needs a valid session cookie unless marked @Public(). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(APP_CONFIG) private readonly cfg: Env,
    private readonly reflector: Reflector,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest<Request & { user?: string }>();
    const session = readSession(this.cfg.APP_SECRET, parseCookies(req.headers.cookie)[COOKIE]);
    if (!session) throw new UnauthorizedException('Not signed in');
    req.user = session.u;
    return true;
  }
}

/** Tiny in-memory limiter: 5 failed logins per IP per 15 minutes. */
const failures = new Map<string, { count: number; until: number }>();

@Controller('auth')
export class AuthController {
  constructor(@Inject(APP_CONFIG) private readonly cfg: Env) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() body: { username?: string; password?: string }, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const ip = req.ip ?? 'unknown';
    const f = failures.get(ip);
    if (f && f.count >= 5 && f.until > Date.now()) throw new HttpException('Too many attempts. Try again in 15 minutes.', 429);

    const password = this.cfg.AUTH_PASSWORD;
    if (!password) throw new HttpException('AUTH_PASSWORD is not set on the server', 503);
    const ok = safeEqual(body.username ?? '', this.cfg.AUTH_USERNAME) && safeEqual(body.password ?? '', password);
    if (!ok) {
      const cur = f && f.until > Date.now() ? f : { count: 0, until: Date.now() + 15 * 60_000 };
      cur.count++;
      failures.set(ip, cur);
      throw new UnauthorizedException('Wrong username or password');
    }
    failures.delete(ip);
    res.cookie(COOKIE, createSession(this.cfg.APP_SECRET, this.cfg.AUTH_USERNAME), {
      httpOnly: true,
      sameSite: 'strict',
      secure: this.cfg.NODE_ENV === 'production',
      maxAge: SESSION_DAYS * 86400 * 1000,
      path: '/',
    });
    return { username: this.cfg.AUTH_USERNAME };
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  me(@Req() req: Request & { user?: string }) {
    return { username: req.user };
  }
}
