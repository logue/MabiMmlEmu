import SoundFont from '@logue/sf2synth';
import '@logue/sf2synth/dist/style.css';
import { loadSoundfont } from './soundfont';

/** 音源のURL（R2上のファイルをassets.logue.devのWorkerが配信する） */
const soundfontUrl =
  import.meta.env.VITE_SOUNDFONT_URL ||
  'https://assets.logue.dev/mabimml/MSXspirit.sf2';

/** シンセサイザーの表示先。読み込み状況の表示にも使用する */
const placeholder = document.querySelector<HTMLDivElement>('#placeholder')!;

/**
 * 読み込み状況を表示し、埋め込み元のプレイヤーにも通知する
 *
 * @param received 受信済みのバイト数
 * @param total 全体のバイト数（不明な場合は0）
 */
function onProgress(received: number, total: number): void {
  const mib = Math.floor(received / 1024 ** 2);
  const text = total
    ? `${Math.floor((received / total) * 100)}%`
    : `${mib} MiB`;
  placeholder.textContent = `Loading soundfont... ${text}`;
  window.parent.postMessage(`link,progress,${received},${total}`, '*');
}

async function main(): Promise<void> {
  const wml = new SoundFont.WebMidiLink({
    drawSynth: true,
    placeholder: 'placeholder',
  });
  // sf2synth.js 0.11.0では、コンストラクタに渡したcolorModeが反映されない
  wml.setColorMode('auto');

  onProgress(0, 0);
  wml.setupByBuffer(await loadSoundfont(soundfontUrl, onProgress));
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(error);
  placeholder.textContent = message;
  window.parent.postMessage(`link,error,${message}`, '*');
});
