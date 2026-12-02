import { after } from 'next/server';
import { randomUUID } from 'node:crypto';
import { session } from '@/server/session.mjs';
import { listJobs, persist, saveAsset } from '@/server/storage.mjs';
import { publicJob, run } from '@/server/generation.mjs';
export const runtime = 'nodejs';
export const maxDuration = 300;
export async function POST(request) {
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== request.headers.get('host')) return Response.json({error:'请求来源不被允许。'}, {status:403});
  if (Number(request.headers.get('content-length')) > 3_030_000) return Response.json({error:'图片须压缩到 3 MB 以内。'}, {status:413});
  const owner = await session(); const existing = await listJobs(owner);
  if (existing.some(job => job.status === 'running')) return Response.json({error:'已有任务正在生成，请等待完成。'}, {status:409});
  if (existing.filter(job => Date.now() - job.createdAt < 3_600_000).length >= 10) return Response.json({error:'每小时最多生成 10 组，请稍后再来。'}, {status:429});
  let form;
  try { form = await request.formData(); } catch { return Response.json({error:'上传格式无效。'}, {status:400}); }
  const file = form.get('file'), ratio = form.get('ratio'), scene = form.get('scene'), count = Number(form.get('count')), prompt = String(form.get('prompt') || '').trim();
  if (!(file instanceof File) || !file.size || file.size > 3_000_000 || !['image/jpeg','image/png','image/webp'].includes(file.type)) return Response.json({error:'请上传 3 MB 以内的 JPG、PNG 或 WebP 图片。'}, {status:400});
  if (!['1:1','3:4','4:3','2:3','3:2','16:9','9:16'].includes(ratio) || !['两种都要','纯商品展示场景','人机交互场景'].includes(scene) || !Number.isInteger(count) || count < 1 || count > 4 || prompt.length > 1500) return Response.json({error:'生成参数无效。'}, {status:400});
  const id = randomUUID(); const ext = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type];
  const job = {id,owner,ratio,scene,count,prompt,sourceName:`product.${ext}`,reference:`/api/jobs/${id}/reference`,createdAt:Date.now(),status:'running',step:0,label:'准备上传',detail:'',timeline:[],images:[]};
  try { await saveAsset(job, job.sourceName, Buffer.from(await file.arrayBuffer()), file.type); await persist(job); }
  catch { return Response.json({error:'图片保存失败，请稍后重试。'}, {status:503}); }
  after(async () => { await run(job, file); });
  return Response.json(publicJob(job), {status:202, headers:{'Cache-Control':'no-store'}});
}
