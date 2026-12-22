const MAX_SIDE = 1000;
const MAX_BYTES = 300 * 1024;

function encode(img: HTMLImageElement, side: number, quality: number): Promise<Blob> {
  const ratio = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
  const ctx = canvas.getContext('2d')!;
  // 透明な画像が黒くならないように
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((done, fail) =>
    canvas.toBlob((b) => (b ? done(b) : fail(new Error('JPEGにできませんでした'))), 'image/jpeg', quality));
}

/** 長辺1000px・300KB以下のJPEGにする。描き直すので、位置情報などのEXIFは残らない */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    for (let side = MAX_SIDE; side >= 250; side *= 0.8) {
      for (const quality of [0.85, 0.75, 0.6]) {
        const blob = await encode(img, side, quality);
        if (blob.size <= MAX_BYTES) return blob;
      }
    }
    throw new Error('小さくできませんでした');
  } finally {
    URL.revokeObjectURL(url);
  }
}
