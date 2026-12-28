import SoundFont from '@logue/sf2synth';
import '@logue/sf2synth/dist/style.css';

/** 音源のURL（R2上のファイルをassets.logue.devのWorkerが配信する） */
const soundfontUrl =
  import.meta.env.VITE_SOUNDFONT_URL ||
  'https://assets.logue.dev/mabimml/MSXspirit.sf2';

const CACHE_NAME = 'soundfont';

const placeholder = document.getElementById('placeholder');

/**
 * 読み込み状況を表示し、埋め込み元のプレイヤーにも通知する
 *
 * @param {number} received 受信済みのバイト数
 * @param {number} total 全体のバイト数（不明な場合は0）
 */
function onProgress(received, total) {
  const mib = Math.floor(received / 1024 ** 2);
  const text = total
    ? `${Math.floor((received / total) * 100)}%`
    : `${mib} MiB`;
  placeholder.textContent = `Loading soundfont... ${text}`;
  window.parent.postMessage(`link,progress,${received},${total}`, '*');
}

/**
 * 音源をダウンロードする
 *
 * @param {string} url
 * @returns {Promise<Response>}
 */
async function download(url) {
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`Could not load the soundfont (${response.status})`);
  }

  const total = Number(response.headers.get('Content-Length')) || 0;
  let received = 0;
  let notified = 0;
  const counter = new TransformStream({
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
 *
 * @param {string} url
 * @returns {Promise<ArrayBuffer>}
 */
async function loadSoundfont(url) {
  const cache = await window.caches?.open(CACHE_NAME);
  const cached = await cache?.match(url);
  if (cached) {
    return cached.arrayBuffer();
  }

  const buffer = await (await download(url)).arrayBuffer();
  try {
    await cache?.put(url, new Response(buffer));
  } catch (error) {
    // 容量不足などで保存できなくても、再生には支障がない
    console.warn('Could not cache the soundfont:', error);
  }
  return buffer;
}

async function main() {
  const wml = new SoundFont.WebMidiLink({
    drawSynth: true,
    placeholder: 'placeholder',
  });
  // sf2synth.js 0.11.0では、コンストラクタに渡したcolorModeが反映されない
  wml.setColorMode('auto');

  onProgress(0, 0);
  wml.setupByBuffer(await loadSoundfont(soundfontUrl));
}

main().catch(error => {
  console.error(error);
  placeholder.textContent = error.message;
  window.parent.postMessage(`link,error,${error.message}`, '*');
});
