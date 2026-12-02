import { session } from '@/server/session.mjs';
import { readJob, readAsset } from '@/server/storage.mjs';
export const dynamic = 'force-dynamic';
export async function GET(request, {params}) {
  const {id, asset} = await params;
  const job = await readJob(await session(), id);
  if (!job) return new Response('Not found', {status:404});
  const resource = asset.join('/');
  const filename = resource === 'reference' ? job.sourceName : job.images.find(image => `images/${image.filename}` === resource)?.filename;
  if (!filename) return new Response('Not found', {status:404});
  const content = await readAsset(job, filename);
  if (!content) return new Response('Not found', {status:404});
  const type = {png:'image/png',jpg:'image/jpeg',webp:'image/webp'}[filename.split('.').at(-1)];
  return new Response(content, {headers: { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=3600', ...(new URL(request.url).searchParams.has('download') ? {'Content-Disposition':`attachment; filename="product-scene-${filename}"`} : {}) }});
}
