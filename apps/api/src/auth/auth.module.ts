import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AccessGuard } from './access.guard.js';
import { MeResolver } from './me.resolver.js';
import { TokenVerifier } from './token-verifier.js';

@Module({
  providers: [TokenVerifier, MeResolver, { provide: APP_GUARD, useClass: AccessGuard }],
})
export class AuthModule {}
