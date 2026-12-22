import { IANAZone } from 'luxon';

/** Injection token and type for the settings read from the environment. */
export abstract class ClinicConfig {
  abstract readonly mongoUri: string;
  abstract readonly timeZone: string;
  /** The last bookable date is today plus this many days. */
  abstract readonly bookingWindowDays: number;
  abstract readonly authIssuer: string;
  abstract readonly authJwksUri: string;
  abstract readonly authAudience: string;
  abstract readonly keycloakUrl: string;
  abstract readonly keycloakRealm: string;
  /** The API's own Keycloak client, used to manage staff logins. */
  abstract readonly staffClientId: string;
  abstract readonly staffClientSecret: string;
  abstract readonly pubsubProjectId: string;
  /** How often the outbox is checked. 0 turns the relay off. */
  abstract readonly outboxPollMs: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ClinicConfig {
  const required = (name: string) => {
    const value = env[name];
    if (!value) throw new Error(`${name} is not set. See .env.example.`);
    return value;
  };
  const wholeNumber = (name: string, fallback: number) => {
    const value = env[name] ? Number(env[name]) : fallback;
    if (!Number.isInteger(value) || value < 0) throw new Error(`${name} must be a whole number, 0 or more.`);
    return value;
  };

  const timeZone = env.CLINIC_TIMEZONE || 'Asia/Kolkata';
  if (!IANAZone.isValidZone(timeZone)) throw new Error(`CLINIC_TIMEZONE "${timeZone}" is not a known time zone.`);

  return {
    mongoUri: required('MONGODB_URI'),
    timeZone,
    bookingWindowDays: wholeNumber('BOOKING_WINDOW_DAYS', 15),
    authIssuer: required('AUTH_ISSUER'),
    authJwksUri: required('AUTH_JWKS_URI'),
    authAudience: required('AUTH_AUDIENCE'),
    keycloakUrl: required('KEYCLOAK_URL'),
    keycloakRealm: required('KEYCLOAK_REALM'),
    staffClientId: required('KEYCLOAK_STAFF_CLIENT_ID'),
    staffClientSecret: required('KEYCLOAK_STAFF_CLIENT_SECRET'),
    pubsubProjectId: required('PUBSUB_PROJECT_ID'),
    outboxPollMs: wholeNumber('OUTBOX_POLL_MS', 1000),
  };
}
