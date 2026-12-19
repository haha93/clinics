import { ErrorCode, Role } from '@clinic/contracts';
import { Injectable } from '@nestjs/common';
import { createRemoteJWKSet, errors, jwtVerify } from 'jose';
import { ClinicError } from '../common/errors.js';
import { ClinicConfig } from '../config.js';

export interface VerifiedToken {
  authUserId: string;
  roles: Role[];
}

const KNOWN_ROLES = Object.values(Role);

@Injectable()
export class TokenVerifier {
  private readonly keys: ReturnType<typeof createRemoteJWKSet>;

  constructor(private readonly config: ClinicConfig) {
    this.keys = createRemoteJWKSet(new URL(config.authJwksUri));
  }

  /** Checks the signature, issuer, audience and expiry of a Keycloak access token. */
  async verify(authorization: string | undefined): Promise<VerifiedToken> {
    const token = /^Bearer (\S+)$/i.exec(authorization ?? '')?.[1];
    if (!token) throw this.unauthenticated();

    try {
      const { payload } = await jwtVerify(token, this.keys, {
        issuer: this.config.authIssuer,
        audience: this.config.authAudience,
        algorithms: ['RS256'],
        requiredClaims: ['sub', 'exp'],
      });
      const granted = (payload.realm_access as { roles?: unknown } | undefined)?.roles;
      return {
        authUserId: payload.sub!,
        roles: Array.isArray(granted) ? KNOWN_ROLES.filter((role) => granted.includes(role)) : [],
      };
    } catch (error) {
      // Failing to reach Keycloak is our problem, not a bad token.
      const tokenIsBad = error instanceof errors.JOSEError && !(error instanceof errors.JWKSTimeout);
      throw tokenIsBad ? this.unauthenticated() : error;
    }
  }

  private unauthenticated() {
    return new ClinicError(ErrorCode.UNAUTHENTICATED, 'Sign in to continue.');
  }
}
