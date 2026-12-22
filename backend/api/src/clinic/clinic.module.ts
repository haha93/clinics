import { Module } from '@nestjs/common';
import { ClinicResolver } from './clinic.resolver.js';
import { HealthController } from './health.controller.js';

@Module({ controllers: [HealthController], providers: [ClinicResolver] })
export class ClinicModule {}
