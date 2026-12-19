import { Role } from '@clinic/contracts';
import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { StaffDoc } from '../database/documents.js';

export const ROLES_KEY = 'clinic:roles';

/** Every GraphQL operation must carry one of these. The guard refuses any that does not. */
export const AnyStaff = () => SetMetadata(ROLES_KEY, [Role.RECEPTIONIST, Role.ADMIN]);
export const AdminOnly = () => SetMetadata(ROLES_KEY, [Role.ADMIN]);

export interface SignedInUser {
  staff: StaffDoc;
  roles: Role[];
}

export interface RequestWithUser {
  headers: { authorization?: string };
  /** Shared by the operations in one request, so the token is checked once. */
  signIn?: Promise<{ authUserId: string; roles: Role[] }>;
  user?: SignedInUser;
}

export function requestOf(context: ExecutionContext): RequestWithUser {
  return GqlExecutionContext.create(context).getContext<{ req: RequestWithUser }>().req;
}

export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext): SignedInUser => requestOf(context).user!,
);
