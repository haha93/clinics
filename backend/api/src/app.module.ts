import { createRequire } from 'node:module';
import { ErrorCode } from '@clinic/contracts';
import { ApolloDriver, type ApolloDriverConfig } from '@nestjs/apollo';
import { Logger, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { GraphQLModule } from '@nestjs/graphql';
import type { GraphQLFormattedError } from 'graphql';
import { AppointmentsModule } from './appointments/appointments.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ClinicModule } from './clinic/clinic.module.js';
import { GraphqlExceptionFilter } from './common/graphql-exception.filter.js';
import { scalars } from './common/scalars.js';
import { CoreModule } from './core.module.js';
import { DoctorsModule } from './doctors/doctors.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PatientsModule } from './patients/patients.module.js';
import { StaffModule } from './staff/staff.module.js';

const schemaPath = createRequire(import.meta.url).resolve('@clinic/contracts/schema.graphql');
const logger = new Logger('GraphQL');

/** Logs unexpected errors and hides their details from the client. */
function formatError(formatted: GraphQLFormattedError, error: unknown): GraphQLFormattedError {
  const code = formatted.extensions?.code;
  if (code && code !== ErrorCode.INTERNAL_SERVER_ERROR) return formatted;
  const original = (error as { originalError?: unknown }).originalError ?? error;
  logger.error(original instanceof Error ? original.stack : original);
  return {
    message: 'Something went wrong. Try again.',
    path: formatted.path,
    extensions: { code: ErrorCode.INTERNAL_SERVER_ERROR },
  };
}

@Module({
  imports: [
    CoreModule,
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      typePaths: [schemaPath],
      resolvers: scalars,
      includeStacktraceInErrorResponses: false,
      formatError,
    }),
    AuthModule,
    ClinicModule,
    PatientsModule,
    DoctorsModule,
    AppointmentsModule,
    NotificationsModule,
    StaffModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: GraphqlExceptionFilter }],
})
export class AppModule {}
