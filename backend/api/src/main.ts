import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule);
app.enableCors({ origin: process.env.WEB_ORIGIN });
app.enableShutdownHooks();
await app.listen(Number(process.env.API_PORT ?? 4000));
