import { readFile } from 'node:fs/promises';
import { createDecipheriv } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = process.cwd();
export const LOCAL = path.join(ROOT, '.local');
export const DIFY_BASE = 'https://api.dify.ai/v1';
export async function getApiKey() {
  if (process.env.DIFY_API_KEY) return process.env.DIFY_API_KEY;
  const [key, encrypted] = await Promise.all([
    readFile(path.join(LOCAL, 'master.key')),
    readFile(path.join(LOCAL, 'dify.enc.json'), 'utf8'),
  ]);
  const { iv, tag, data } = JSON.parse(encrypted);
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}
