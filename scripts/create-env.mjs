// Creates .env from .env.example, with a random value for each blank password.
// An existing .env is left alone.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const target = new URL('../.env', import.meta.url);
const example = new URL('../.env.example', import.meta.url);

if (existsSync(target)) {
  console.log('.env already exists, leaving it as it is.');
} else {
  const content = readFileSync(example, 'utf8').replace(
    /^(\w+_PASSWORD)=$/gm,
    (_, name) => `${name}=${randomBytes(12).toString('hex')}`,
  );
  writeFileSync(target, content, { mode: 0o600 });
  console.log('Created .env. The demo user passwords are in it.');
}
