import { session } from '@/server/session.mjs';
import { readJob } from '@/server/storage.mjs';
import { publicJob } from '@/server/generation.mjs';
export const dynamic = 'force-dynamic';
export async function GET(_request, {params}) {
  const job = await readJob(await session(), (await params).id);
  return job ? Response.json(publicJob(job), { headers: { 'Cache-Control': 'no-store' } }) : Response.json({error:'找不到此任务。'}, {status:404});
}
