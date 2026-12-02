import { session } from '@/server/session.mjs';
import { listJobs } from '@/server/storage.mjs';
import { publicJob } from '@/server/generation.mjs';
export const dynamic = 'force-dynamic';
export async function GET() {
  try { return Response.json((await listJobs(await session())).map(publicJob), { headers: { 'Cache-Control': 'no-store' } }); }
  catch { return Response.json({error:'生成服务暂时不可用，请稍后重试。'}, {status:503}); }
}
