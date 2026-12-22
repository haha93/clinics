// Creates .env from .env.example, with a random value for each blank password and secret.
// In an existing .env, only settings that are missing are added.
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const target = new URL('../../.env', import.meta.url);
const example = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8').replace(
  /^(\w+_(?:PASSWORD|SECRET))=$/gm,
  (_, name) => `${name}=${randomBytes(12).toString('hex')}`,
);

if (!existsSync(target)) {
  writeFileSync(target, example, { mode: 0o600 });
  console.log('Created .env. The demo user passwords are in it.');
} else {
  const current = readFileSync(target, 'utf8');
  const present = new Set([...current.matchAll(/^(\w+)=/gm)].map(([, name]) => name));
  const missing = [...example.matchAll(/^(\w+)=.*$/gm)].filter(([, name]) => !present.has(name));
  if (missing.length === 0) {
    console.log('.env already has every setting.');
  } else {
    appendFileSync(target, `\n${missing.map(([line]) => line).join('\n')}\n`);
    console.log(`Added to .env: ${missing.map(([, name]) => name).join(', ')}`);
  }
}
