const LIMIT = 3_000_000;
export async function compressImage(source: File): Promise<File> {
  if (!source.size) throw new Error('这张图片是空文件，请重新选择。');
  if (source.size > 60_000_000) throw new Error('请选择 60 MB 以内的商品照片。');
  let file: Blob = source;
  if (/heic|heif/i.test(source.type + source.name)) {
    const { default: convert } = await import('heic2any');
    const result = await convert({ blob: source, toType: 'image/jpeg', quality: 0.9 });
    file = Array.isArray(result) ? result[0] : result;
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url;
    try { await img.decode(); } catch { throw new Error('无法读取这张图片，请使用 JPG、PNG、WebP 或 HEIC 照片。'); }
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('图片尺寸无效。');
    if (['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size <= LIMIT && Math.max(img.naturalWidth, img.naturalHeight) <= 4096) return new File([file], `product.${file.type.split('/')[1] === 'jpeg' ? 'jpg' : file.type.split('/')[1]}`, { type: file.type });
    const canvas = document.createElement('canvas');
    let scale = Math.min(1, 2560 / Math.max(img.naturalWidth, img.naturalHeight));
    for (let attempt = 0; attempt < 8; attempt++) {
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('浏览器无法压缩图片，请换一个浏览器重试。');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.9, 0.8, 0.68, 0.55]) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (blob && blob.size <= LIMIT) return new File([blob], 'product.jpg', { type: 'image/jpeg' });
      }
      scale *= 0.75;
    }
    throw new Error('图片压缩失败，请选择另一张照片。');
  } finally { URL.revokeObjectURL(url); }
}
