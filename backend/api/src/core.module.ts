import { Global, Module } from '@nestjs/common';
import { ClinicTime } from './common/clinic-time.js';
import { Clock } from './common/clock.js';
import { ClinicConfig, loadConfig } from './config.js';
import { Database } from './database/database.js';

/** Settings, time and database, shared by every feature module. */
@Global()
@Module({
  providers: [{ provide: ClinicConfig, useFactory: () => loadConfig() }, Clock, ClinicTime, Database],
  exports: [ClinicConfig, Clock, ClinicTime, Database],
})
export class CoreModule {}
