const CACHE_NAME = 'soundfont';

/**
 * 読み込み状況の通知先
 *
 * @param received 受信済みのバイト数
 * @param total 全体のバイト数（不明な場合は0）
 */
export type ProgressHandler = (received: number, total: number) => void;

/**
 * 音源をダウンロードする
 */
async function download(
  url: string,
  onProgress: ProgressHandler
): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`Could not load the soundfont (${response.status})`);
  }

  const total = Number(response.headers.get('Content-Length')) || 0;
  let received = 0;
  let notified = 0;
  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      received += chunk.byteLength;
      controller.enqueue(chunk);
      // 通知が多すぎると重くなるため、1MiBごとに間引く
      if (received - notified >= 1024 ** 2) {
        notified = received;
        onProgress(received, total);
      }
    },
  });
  return new Response(response.body.pipeThrough(counter), {
    headers: response.headers,
  });
}

/**
 * 音源を取得する。サイズが大きいため、一度取得したものはキャッシュから読み込む
 */
export async function loadSoundfont(
  url: string,
  onProgress: ProgressHandler
): Promise<ArrayBuffer> {
  const cache = await window.caches?.open(CACHE_NAME);
  const cached = await cache?.match(url);
  if (cached) {
    return cached.arrayBuffer();
  }

  const buffer = await (await download(url, onProgress)).arrayBuffer();
  try {
    await cache?.put(url, new Response(buffer));
  } catch (error) {
    // 容量不足などで保存できなくても、再生には支障がない
    console.warn('Could not cache the soundfont:', error);
  }
  return buffer;
}
