import https from 'node:https';
import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { getApiKey, DIFY_BASE } from './secrets.mjs';
import { persist, saveAsset } from './storage.mjs';

export function publicJob(job) { const { owner, sourceName, ...visible } = job; return visible; }
async function update(job, patch) { Object.assign(job, patch); await persist(job); }
async function stage(job, step, label, detail) { await update(job, { step: Math.max(job.step, step), label, detail, timeline: [...job.timeline, { at: Date.now(), step, label, detail }].slice(-40) }); }
async function dify(endpoint, options = {}) {
  const apiKey = await getApiKey();
  const response = await fetch(`${DIFY_BASE}${endpoint}`, { ...options, headers: { Authorization: `Bearer ${apiKey}`, ...options.headers }, signal: options.signal || AbortSignal.timeout(45_000) });
  if (!response.ok) {
    let detail = ''; try { detail = (await response.json()).message || ''; } catch {}
    const hint = response.status === 401 ? 'Dify 密钥无效，请重新配置。' : response.status === 429 ? 'Dify 请求过多或额度不足，请稍后重试。' : `Dify 请求失败（${response.status}）。`;
    throw new Error(`${hint} ${detail.replaceAll(apiKey, '[redacted]').slice(0, 350)}`.trim());
  }
  return response;
}
function collectImages(value, target, context = false) {
  if (!value) return;
  if (Array.isArray(value)) { value.forEach(v => collectImages(v, target, context)); return; }
  if (typeof value === 'object') {
    const isImage = value.type === 'image' || String(value.mime_type || '').startsWith('image/');
    for (const [key, child] of Object.entries(value)) {
      if (['url', 'remote_url', 'download_url', 'image_url'].includes(key) && typeof child === 'string' && (isImage || context)) target.add(child);
      else if (!['inputs', 'process_data'].includes(key)) collectImages(child, target, context || isImage || /images|files/.test(key));
    }
  } else if (typeof value === 'string') {
    for (const match of value.matchAll(/!?\[[^\]]*\]\((https?:\/\/[^\s)]+|\/files\/[^\s)]+)\)/g)) target.add(match[1]);
    for (const match of value.matchAll(/https?:\/\/[^\s<>"'\]\)]+/g)) if (/\.(png|jpe?g|webp)(\?|$)|\/files\/tools\//i.test(match[0])) target.add(match[0]);
  }
}
function publicAddress(address) {
  const p = address.split('.').map(Number);
  return p.length === 4 && ![0, 10, 127].includes(p[0]) && !(p[0] === 169 && p[1] === 254) && !(p[0] === 172 && p[1] >= 16 && p[1] <= 31) && !(p[0] === 192 && p[1] === 168) && !(p[0] === 100 && p[1] >= 64 && p[1] <= 127) && p[0] < 224;
}
async function downloadImage(raw, redirects = 0, signal) {
  const url = new URL(raw, 'https://api.dify.ai');
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443') || redirects > 3) throw new Error('图片下载地址不安全。');
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  if (!addresses.length || addresses.some(({ address }) => !publicAddress(address))) throw new Error('图片地址必须为公网 HTTPS 地址。');
  const pinned = addresses[0].address;
  return new Promise((resolve, reject) => {
    const request = https.get(url, { signal, lookup: (_host, options, callback) => options.all ? callback(null, [{ address: pinned, family: 4 }]) : callback(null, pinned, 4) }, response => {
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) { response.resume(); resolve(downloadImage(new URL(response.headers.location, url).href, redirects + 1, signal)); return; }
      const type = String(response.headers['content-type'] || '').split(';')[0];
      if (response.statusCode !== 200 || !['image/png', 'image/jpeg', 'image/webp'].includes(type)) { response.resume(); reject(new Error(`生成图下载失败（${response.statusCode}）。`)); return; }
      const chunks = []; let size = 0;
      response.on('data', chunk => { size += chunk.length; if (size > 25_000_000) request.destroy(new Error('生成图超过 25 MB。')); else chunks.push(chunk); });
      response.on('error', reject); response.on('end', () => resolve({ data: Buffer.concat(chunks), type }));
    });
    request.setTimeout(60_000, () => request.destroy(new Error('图片下载超时。'))); request.on('error', reject);
  });
}
export async function run(job, file) {
  const apiKey = await getApiKey();
  const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 260_000);
  try {
    await stage(job, 0, '上传商品参考图', '正在安全上传压缩后的图片');
    const form = new FormData(); form.append('file', file, job.sourceName); form.append('user', job.owner);
    const uploaded = await (await dify('/files/upload', { method: 'POST', body: form, signal: controller.signal })).json();
    const fileRef = { type: 'image', transfer_method: 'local_file', upload_file_id: uploaded.id };
    await stage(job, 1, '分析商品与场景', '正在启动商品图创作流程');
    const query = `请根据上传的商品参考图生成 ${job.count} 张独立场景图，比例 ${job.ratio}，场景类型：${job.scene}。严格保持商品的颜色、形状、品牌 Logo、材质及关键部件。${job.scene === '两种都要' ? '在总数量内兼顾纯商品展示和人物与商品自然互动。' : ''}请直接生成图片并返回可下载的图片，不要只提供方案。${job.prompt ? `补充要求：${job.prompt}` : ''}`;
    const response = await dify('/chat-messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal, body: JSON.stringify({ inputs: { product_image: fileRef, ratio: job.ratio, scene: job.scene, count: job.count }, query, user: job.owner, response_mode: 'streaming', auto_generate_name: false }) });
    const reader = response.body.getReader(), decoder = new TextDecoder(), urls = new Set();
    let buffer = '', answer = '', ended = false;
    while (true) {
      const { value, done } = await reader.read(); buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, '\n');
      let boundary;
      while ((boundary = buffer.indexOf('\n\n')) !== -1) {
        const block = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
        const data = block.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
        if (!data || data === '[DONE]') continue;
        let event; try { event = JSON.parse(data); } catch { continue; }
        const node = event.data || {};
        if (event.event === 'error') throw new Error(event.message || 'Dify 生成失败。');
        if (event.event === 'workflow_started') { job.workflowRunId = event.workflow_run_id; await stage(job, 1, '分析商品与场景', '正在识别外观并规划画面'); }
        if (event.event === 'node_started') {
          const title = node.title || '处理创作任务';
          const generation = /图像|生图|出图|绘图|图片生成|image|flux|dall|gemini/i.test(title) || ['tool', 'iteration'].includes(node.node_type);
          await stage(job, generation ? 2 : job.step, generation || job.step >= 2 ? '生成场景图片' : '分析商品与场景', title);
        }
        if (event.event === 'node_finished') {
          if (node.status === 'failed') throw new Error(node.error || `${node.title || '工作流节点'}执行失败。`);
          if (node.node_type !== 'start') collectImages(node.outputs, urls);
        }
        if (['message', 'agent_message'].includes(event.event)) answer += event.answer || '';
        if (event.event === 'message_replace') answer = event.answer || '';
        if (event.event === 'message_file' && event.type === 'image') collectImages(event, urls, true);
        if (event.event === 'workflow_finished') {
          if (['failed', 'stopped'].includes(node.status)) throw new Error(node.error || 'Dify 工作流未成功完成。');
          collectImages(node.outputs, urls); job.workflowRunId ||= event.workflow_run_id;
        }
        if (event.event === 'workflow_paused') throw new Error('Dify 流程需要人工确认，请先在 Dify 中完成配置。');
        if (event.event === 'message_end') { collectImages(event.files, urls, true); ended = true; }
      }
      if (done) break;
    }
    const finalUrls = new Set(); collectImages(answer, finalUrls);
    const candidates = [...new Set([...finalUrls, ...urls])].filter(url => !url.includes(uploaded.id));
    if (!candidates.length) throw new Error(ended ? 'Dify 已完成回复，但没有返回可下载的图片。请检查 Chatflow 生图节点和结束回复是否输出图片。' : 'Dify 连接中断，尚未收到图片。请重试。');
    await stage(job, 3, '整理生成结果', `已收到 ${candidates.length} 个图片结果，正在保存原图`);
    let failed = 0; const hashes = new Set();
    for (const url of candidates) {
      if (job.images.length >= job.count) break;
      try {
        const { data, type } = await downloadImage(url, 0, controller.signal);
        const hash = createHash('sha256').update(data).digest('hex');
        if (hashes.has(hash)) continue;
        hashes.add(hash);
        const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' })[type];
        const filename = `${job.images.length + 1}.${ext}`;
        await saveAsset(job, filename, data, type);
        job.images.push({ filename, url: `/api/jobs/${job.id}/images/${filename}`, bytes: data.length }); await update(job, { images: [...job.images] });
      } catch (error) { failed++; console.error('Image download:', error.message); }
    }
    if (!job.images.length) throw new Error('已生成图片，但原图下载失败。请检查网络或 Dify 返回的图片链接。');
    job.warning = job.images.length < job.count ? `本次成功保存 ${job.images.length}/${job.count} 张${failed ? '，部分图片下载失败' : '，Dify 返回数量不足'}。` : '';
    await update(job, { status: 'done', step: 4, label: '图片已生成', detail: `已保存 ${job.images.length} 张原图`, completedAt: Date.now() });
  } catch (error) {
    await update(job, { status: 'error', error: String(controller.signal.aborted ? '本次生成超过平台运行时限，请检查 Dify 运行记录后重试。' : error.message).replaceAll(apiKey, '[redacted]').slice(0, 500), completedAt: Date.now() });
  } finally { clearTimeout(timer); await persist(job); }
}
