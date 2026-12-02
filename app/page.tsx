'use client';

import { useEffect, useRef, useState } from 'react';
import { Aperture, ArrowDownToLine, Check, ChevronDown, Clock3, ImagePlus, Layers3, Maximize, Minus, Plus, ScanLine, ShieldCheck, Sparkles, X, CircleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { compressImage } from '@/lib/compress-image';

type Job = {
  id: string; ratio: string; scene: string; count: number; prompt: string; reference: string;
  status: 'running' | 'done' | 'error'; step: number; label: string; detail: string;
  createdAt: number; completedAt?: number; error?: string; warning?: string;
  timeline: { at: number; label: string; detail: string }[];
  images: { filename: string; url: string; bytes: number }[];
};
const ratios = ['1:1', '3:4', '4:3', '2:3', '3:2', '16:9', '9:16'];
const stages = ['上传参考图', '分析与构思', '生成场景', '保存原图'];
const size = (bytes: number) => bytes < 1_000_000 ? `${Math.round(bytes / 1000)} KB` : `${(bytes / 1_000_000).toFixed(2)} MB`;

function Progress({ job }: { job: Job }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const seconds = Math.max(0, Math.floor((now - job.createdAt) / 1000));
  return <div className="progress-card" role="status" aria-live="polite">
    <div className="progress-heading"><span className="working-icon"><Aperture size={20} /></span><div><strong>{job.label}</strong><p>{job.detail || '正在准备你的创作任务'}</p></div><span className="elapsed" aria-live="off">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span></div>
    <ol className="stage-list">{stages.map((label, i) => <li key={label} className={cn(i < job.step && 'finished', i === job.step && 'current')}><span>{i < job.step ? <Check size={12} /> : <span className="stage-dot" />}</span>{label}</li>)}</ol>
    <p className="progress-note">{seconds < 120 ? '通常需要 1–2 分钟，好画面值得等一会儿。' : '仍在生成中，实际耗时取决于模型和排队情况。你可以刷新页面继续查看。'}</p>
    <details className="execution-details"><summary>查看执行记录</summary><ul>{job.timeline.map((entry, i) => <li key={i}><time>{new Date(entry.at).toLocaleTimeString('zh-CN', { hour12: false })}</time>{entry.detail || entry.label}</li>)}</ul></details>
  </div>;
}

export default function Home() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [originalSize, setOriginalSize] = useState(0);
  const [ratio, setRatio] = useState('1:1');
  const [scene, setScene] = useState('两种都要');
  const [count, setCount] = useState(2);
  const [prompt, setPrompt] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [connectionError, setConnectionError] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const selection = useRef(0);
  const end = useRef<HTMLDivElement>(null);
  const running = jobs.find(job => job.status === 'running');
  const busy = compressing || submitting || !!running;

  useEffect(() => {
    let live = true;
    fetch('/api/jobs').then(async response => { if (!response.ok) throw new Error(); const data = await response.json() as Job[]; if (live) setJobs(data); })
      .catch(() => { if (live) setError('未能连接本地生成服务，请确认服务已启动后刷新页面。'); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    if (!running?.id) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function poll() {
      try {
        const response = await fetch(`/api/jobs/${running!.id}`, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error();
        const incoming = await response.json() as Job;
        if (!active) return;
        setConnectionError(false);
        setJobs(previous => previous.map(job => job.id === incoming.id ? incoming : job));
        if (incoming.status !== 'running') return;
      } catch { if (!active) return; setConnectionError(true); }
      timer = setTimeout(poll, 3000);
    }
    void poll();
    return () => { active = false; controller.abort(); clearTimeout(timer); };
  }, [running?.id]);
  useEffect(() => { if (jobs.length) end.current?.scrollIntoView({ behavior: 'instant', block: 'end' }); }, [jobs.length]);

  async function pickFile(source?: File) {
    if (!source || busy) return;
    const token = ++selection.current; setCompressing(true); setError('');
    try { const compressed = await compressImage(source); if (token === selection.current) { setFile(compressed); setOriginalSize(source.size); } }
    catch (cause) { setError(cause instanceof Error ? cause.message : '图片处理失败，请重试。'); }
    finally { if (token === selection.current) setCompressing(false); if (fileInput.current) fileInput.current.value = ''; }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (busy || loading) return;
    if (!file) { setError('先上传一张商品图，就可以开始创作。'); fileInput.current?.click(); return; }
    setSubmitting(true); setError('');
    try {
      const form = new FormData(); form.append('file', file); form.append('ratio', ratio); form.append('scene', scene); form.append('count', String(count)); form.append('prompt', prompt);
      const response = await fetch('/api/generations', { method: 'POST', body: form }); const data = await response.json() as Job;
      if (!response.ok) throw new Error(data.error || '提交失败，请重试。');
      setJobs(previous => [...previous, data]); setPrompt('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '网络连接失败，请重试。'); }
    finally { setSubmitting(false); }
  }
  async function useExample() {
    try { const response = await fetch('/sample.webp'); if (!response.ok) throw new Error(); await pickFile(new File([await response.blob()], 'headphones.webp', { type: 'image/webp' })); textarea.current?.focus(); }
    catch { setError('示例图片加载失败，请直接上传商品照片。'); }
  }
  async function reuse(job: Job) {
    if (busy) return;
    setRatio(job.ratio); setScene(job.scene); setCount(job.count); setPrompt(job.prompt);
    try { const response = await fetch(job.reference); if (!response.ok) throw new Error(); const blob = await response.blob(); await pickFile(new File([blob], 'product', { type: blob.type })); textarea.current?.focus(); }
    catch { setError('参考图读取失败，请重新上传。'); }
  }

  return <div className="studio-shell">
    <header className="app-header"><a className="brand" href="/" aria-label="Frame 商品图工作台首页"><span className="brand-mark"><ScanLine size={23} /></span><span>frame<span className="brand-period">.</span></span><span className="brand-divider" /><span className="brand-description">商品图 Agent</span></a><span className="local-badge"><ShieldCheck size={15} />商品视觉工作台</span></header>
    <main className={cn('workspace', jobs.length > 0 && 'has-conversation')}>
      {!jobs.length && <section className="welcome">
        <span className="eyebrow"><span /> PRODUCT IMAGE STUDIO</span>
        <h1>让好商品，<br />有好画面<span className="hero-period">。</span></h1>
        <p className="intro">给我一张商品照，剩下的交给想象力。<br className="mobile-break" />从纯粹的产品展示，到真实的生活场景。</p>
        <div className="visual-note"><span className="note-line" /><Aperture size={17} /><span>一张参考图，无限新视角</span><span className="note-line" /></div>
      </section>}

      {!!jobs.length && <section className="conversation" aria-label="创作对话">
        <div className="conversation-heading"><span><Aperture size={17} /> 我的创作</span><span>{jobs.length} 次灵感落地</span></div>
        {jobs.map(job => <article className="turn" key={job.id}>
          <div className="user-message"><img src={job.reference} alt="本次创作的商品参考图" /><div><p>{job.prompt || '为这件商品，创造新的场景。'}</p><span>{job.ratio} <i /> {job.scene} <i /> {job.count} 张</span></div><span className="you-label">你</span></div>
          <div className="agent-message"><span className="agent-avatar"><ScanLine size={19} /></span><div className="agent-body"><div className="agent-name">Frame <span>商品视觉助手</span></div>
            {job.status === 'running' && <><Progress job={job} />{connectionError && <p className="connection-warning" role="status">进度连接暂时断开，正在重新连接。任务仍会在后台执行。</p>}</>}
            {job.status === 'error' && <div className="job-error" role="alert"><CircleAlert size={19} /><div><strong>这次创作遇到了一点问题</strong><p>{job.error}</p><button type="button" onClick={() => reuse(job)} disabled={busy}>重新载入这次设置</button></div></div>}
            {!!job.images.length && <>
              {job.status === 'done' && <p className="result-intro">新的场景，已经就位。<span>为你生成了 {job.images.length} 张商品图。</span></p>}
              <div className="image-wall">{job.images.map((image, index) => <figure className="result-card" key={image.filename}><a className="result-image" href={image.url} target="_blank" rel="noreferrer" aria-label={`查看生成图片 ${index + 1} 原图`} style={{ aspectRatio: job.ratio.replace(':', '/') }}><img src={image.url} alt={`商品场景图 ${index + 1}`} loading="lazy" /></a><figcaption><span>场景 {String(index + 1).padStart(2, '0')}<small>{job.ratio} · {size(image.bytes)}</small></span><a href={`${image.url}?download=1`} download aria-label={`下载场景 ${index + 1} 原图`}><ArrowDownToLine size={17} /><span>下载</span></a></figcaption></figure>)}</div>
            </>}
            {job.warning && <p className="connection-warning" role="status">{job.warning}</p>}
            {job.status === 'done' && <div className="result-footer"><span><Check size={14} /> 原图已安全保存</span><button type="button" disabled={busy} onClick={() => reuse(job)}><Plus size={14} /> 再创作一组</button></div>}
          </div></div>
        </article>)}<div ref={end} />
      </section>}

      <div className="composer-wrap">
        <form className={cn('composer', dragging && 'is-dragging')} onSubmit={submit} onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true); }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }} onDrop={event => { event.preventDefault(); setDragging(false); void pickFile(event.dataTransfer.files[0]); }} aria-label="商品图生成设置" aria-busy={busy}>
          <input ref={fileInput} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" aria-label="上传商品照片" disabled={busy} onChange={event => void pickFile(event.target.files?.[0])} tabIndex={-1} />
          <div className="composer-content"><div className="upload-area">
            <button type="button" className={cn('upload-button', file && 'has-file')} onClick={() => fileInput.current?.click()} disabled={busy} aria-label={file ? '更换商品参考图' : '上传商品图'}>{preview ? <img src={preview} alt="已选择的商品参考图" /> : <><ImagePlus size={25} strokeWidth={1.4} /><span>{compressing ? '处理图片中…' : '上传商品图'}</span></>}</button>
            {file && <button type="button" className="remove-file" aria-label="移除商品参考图" disabled={busy} onClick={() => { setFile(null); setOriginalSize(0); }}><X size={12} /></button>}
          </div><div className="prompt-area"><label htmlFor="creative-prompt" className="sr-only">描述你想要的画面，选填</label><textarea id="creative-prompt" ref={textarea} placeholder="描述你想要的画面，或者直接交给我…" value={prompt} maxLength={1500} rows={3} onChange={event => setPrompt(event.target.value)} disabled={busy} aria-describedby="upload-help" /><p id="upload-help">{compressing ? '正在浏览器内处理照片，压缩至 3 MB 以内…' : file ? <><Check size={13} />{originalSize > file.size ? `${size(originalSize)} → ${size(file.size)} · 已自动压缩` : `${size(file.size)} · 商品图已就绪`}</> : '拖入或上传一张商品照，手机照片也可以'}</p></div></div>
          <div className="composer-toolbar"><div className="options"><label className="option"><Maximize size={15} /><span className="sr-only">图片尺寸</span><select value={ratio} onChange={event => setRatio(event.target.value)} disabled={busy}>{ratios.map(value => <option key={value}>{value}</option>)}</select><ChevronDown size={12} /></label><span className="option-divider" /><label className="option scene-select"><Layers3 size={15} /><span className="sr-only">场景类型</span><select value={scene} onChange={event => setScene(event.target.value)} disabled={busy}><option>两种都要</option><option>纯商品展示场景</option><option>人机交互场景</option></select><ChevronDown size={12} /></label><span className="option-divider" /><div className="count-control" role="group" aria-label="生成数量"><button type="button" onClick={() => setCount(value => value - 1)} disabled={busy || count === 1} aria-label="减少生成数量"><Minus size={13} /></button><output aria-live="polite">{count} 张</output><button type="button" onClick={() => setCount(value => value + 1)} disabled={busy || count === 4} aria-label="增加生成数量"><Plus size={13} /></button></div></div><button type="submit" className="generate-button" disabled={busy || loading}><Sparkles size={16} />{compressing ? '压缩中' : submitting ? '提交中' : running ? '生成中' : '生成'}</button></div>
          {error && <p className="form-error" role="alert"><CircleAlert size={16} />{error}</p>}
        </form>
        <div className="composer-caption"><span><ShieldCheck size={13} />照片自动压缩 · 保留商品细节</span><span><Clock3 size={13} />预计 1–2 分钟</span></div>
        {!jobs.length && <div className="inspiration"><span>从这里开始</span><button type="button" onClick={useExample} disabled={busy}><img src="/sample.webp" alt="" />试试这张商品图</button><button type="button" onClick={() => { setScene('纯商品展示场景'); setPrompt('极简摄影棚，柔和自然光，突出商品材质与细节。'); textarea.current?.focus(); }} disabled={busy}>极简棚拍</button><button type="button" onClick={() => { setScene('人机交互场景'); setPrompt('真实生活中的自然互动，人物正在使用商品，柔和日光。'); textarea.current?.focus(); }} disabled={busy}>生活方式</button></div>}
      </div>
    </main><footer className="app-footer"><span>一点灵感，一张好图。</span><span>MADE WITH FRAME</span></footer>
  </div>;
}
