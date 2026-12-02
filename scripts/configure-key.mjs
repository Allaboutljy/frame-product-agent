import { mkdir, writeFile } from 'node:fs/promises';
import { randomBytes, createCipheriv } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = path.join(root, '.local');
if (process.stdin.isTTY) process.stdin.setRawMode(true);
process.stdout.write('Paste Dify API key (hidden), then Enter: ');
let value = '';
for await (const chunk of process.stdin) {
  const text = chunk.toString();
  if (text.includes('\u0003')) process.exit(1);
  value += text;
  if (/[\r\n]/.test(value)) break;
}
if (process.stdin.isTTY) process.stdin.setRawMode(false);
const apiKey = value.trim().replace(/^<|>$/g, '');
if (!/^app-[a-zA-Z0-9_-]+$/.test(apiKey)) throw new Error('Invalid Dify application key');
const key = randomBytes(32);
const iv = randomBytes(12);
const cipher = createCipheriv('aes-256-gcm', key, iv);
const encrypted = Buffer.concat([cipher.update(apiKey, 'utf8'), cipher.final()]);
await mkdir(directory, { recursive: true, mode: 0o700 });
await writeFile(path.join(directory, 'master.key'), key, { mode: 0o600 });
await writeFile(path.join(directory, 'dify.enc.json'), JSON.stringify({ iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: encrypted.toString('base64') }), { mode: 0o600 });
console.log('\nDify key encrypted locally with AES-256-GCM.');
process.exit(0);
