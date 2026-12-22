import { ErrorCode, type Role } from '@clinic/contracts';
import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { GqlContextType } from '@nestjs/graphql';
import { ClinicError } from '../common/errors.js';
import { Database } from '../database/database.js';
import { requestOf, ROLES_KEY } from './access.js';
import { TokenVerifier } from './token-verifier.js';

/** Runs before every GraphQL query and mutation. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: TokenVerifier,
    private readonly database: Database,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // The only plain HTTP route is the health check.
    if (context.getType<GqlContextType>() !== 'graphql') return true;

    const request = requestOf(context);
    request.signIn ??= this.verifier.verify(request.headers.authorization);
    const { authUserId, roles } = await request.signIn;

    const allowed = this.reflector.get<Role[] | undefined>(ROLES_KEY, context.getHandler()) ?? [];
    if (!roles.some((role) => allowed.includes(role))) {
      throw new ClinicError(ErrorCode.FORBIDDEN, 'Your role does not allow this.');
    }

    if (!request.user) {
      const staff = await this.database.staff.findOne({ authUserId, active: true });
      if (!staff) {
        throw new ClinicError(ErrorCode.STAFF_PROFILE_NOT_FOUND, 'No active staff profile is linked to this login.');
      }
      request.user = { staff, roles };
    }
    return true;
  }
}
