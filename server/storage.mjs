import { put, get, list } from '@vercel/blob';
import { mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { LOCAL } from './secrets.mjs';

const cloud = () => Boolean(process.env.VERCEL || process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);
const root = path.join(LOCAL, 'results');
const key = (job, filename) => `jobs/${job.owner}/${job.id}/${filename}`;
export async function saveAsset(job, filename, data, contentType) {
  if (cloud()) return put(key(job, filename), data, { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType });
  const dir = path.join(root, job.id); await mkdir(dir, { recursive: true, mode: 0o700 });
  await writeFile(path.join(dir, filename), data, { mode: 0o600 });
}
export async function persist(job) { await saveAsset(job, 'job.json', JSON.stringify(job), 'application/json'); }
export async function readJob(owner, id) {
  if (!/^[a-f0-9-]{36}$/.test(id)) return null;
  let job;
  if (cloud()) {
    const result = await get(key({owner,id}, 'job.json'), { access: 'private', useCache: false });
    if (!result || result.statusCode !== 200) return null;
    job = await new Response(result.stream).json();
  } else {
    try { job = JSON.parse(await readFile(path.join(root, id, 'job.json'), 'utf8')); } catch { return null; }
  }
  if (job.owner !== owner) return null;
  if (job.status === 'running' && Date.now() - job.createdAt > 300_000) {
    job.status = 'error'; job.error = '本次任务超时或服务中断，请检查 Dify 运行记录后重试。';
  }
  return job;
}
export async function listJobs(owner) {
  let ids = [];
  if (cloud()) {
    let cursor;
    do {
      const result = await list({ prefix: `jobs/${owner}/`, limit: 1000, cursor });
      ids.push(...result.blobs.filter(blob => blob.pathname.endsWith('/job.json')).map(blob => blob.pathname.split('/')[2]));
      cursor = result.hasMore ? result.cursor : undefined;
    } while (cursor && ids.length < 100);
  } else { try { ids = await readdir(root); } catch { return []; } }
  const jobs = await Promise.all(ids.map(id => readJob(owner, id)));
  return jobs.filter(Boolean).sort((a,b) => a.createdAt - b.createdAt).slice(-50);
}
export async function readAsset(job, filename) {
  if (cloud()) {
    const result = await get(key(job, filename), { access: 'private' });
    if (!result || result.statusCode !== 200) return null;
    return result.stream;
  }
  try { return await readFile(path.join(root, job.id, filename)); } catch { return null; }
}
