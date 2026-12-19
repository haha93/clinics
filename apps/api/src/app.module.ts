import { createRequire } from 'node:module';
import { ApolloDriver, type ApolloDriverConfig } from '@nestjs/apollo';
import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { HealthController } from './health.controller.js';

const schemaPath = createRequire(import.meta.url).resolve('@clinic/contracts/schema.graphql');

// Skeleton: the schema is served, but no resolvers exist yet.
@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      typePaths: [schemaPath],
    }),
  ],
  controllers: [HealthController],
})
export class AppModule {}
