import { cookies } from 'next/headers';
import { randomUUID, createHmac, timingSafeEqual } from 'node:crypto';
import { getApiKey } from './secrets.mjs';
export async function session() {
  const jar = await cookies(); const value = jar.get('studio_user')?.value || '';
  const sign = id => createHmac('sha256', signingKey).update(id).digest('hex');
  const signingKey = await getApiKey();
  const [id, signature] = value.split('.');
  if (/^[a-f0-9-]{36}$/.test(id)) {
    if (!process.env.VERCEL && !signature) return id;
    if (/^[a-f0-9]{64}$/.test(signature || '') && timingSafeEqual(Buffer.from(signature), Buffer.from(sign(id)))) return id;
  }
  const fresh = randomUUID();
  jar.set('studio_user', `${fresh}.${sign(fresh)}`, { httpOnly: true, secure: !!process.env.VERCEL, sameSite: 'strict', path: '/', maxAge: 31536000 });
  return fresh;
}
