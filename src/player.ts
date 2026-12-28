import type CDSIconButton from '@carbon/web-components/es/components/icon-button/icon-button.js';
import type { NOTIFICATION_KIND } from '@carbon/web-components/es/components/notification/defs.js';
import type CDSInlineNotification from '@carbon/web-components/es/components/notification/inline-notification.js';
import type CDSProgressBar from '@carbon/web-components/es/components/progress-bar/progress-bar.js';
import type CDSSelect from '@carbon/web-components/es/components/select/select.js';
import type CDSSlider from '@carbon/web-components/es/components/slider/slider.js';
import type CDSTextInput from '@carbon/web-components/es/components/text-input/text-input.js';
import type CDSTextarea from '@carbon/web-components/es/components/textarea/textarea.js';
import type CDSToggle from '@carbon/web-components/es/components/toggle/toggle.js';
import SMF from '@logue/smfplayer';
import * as zip from '@zip.js/zip.js';
import QueryString from 'query-string';
import { createWriteStream } from 'streamsaver';

/** 書庫から読み込む対象とする拡張子 */
const availableExts = ['.mml', '.mms', '.mmi', '.ms2mml'];

/** 選択肢の項目 */
interface SelectItem {
  text: string;
  value: string;
}

/** IDから要素を取得する。型は呼び出し側で指定する */
function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`#${id} is not found.`);
  }
  return element as T;
}

/** Carbon Web Componentsの独自イベントを受け取る */
function on<T>(
  element: HTMLElement,
  type: string,
  handler: (detail: T) => void
): void {
  element.addEventListener(type, e => handler((e as CustomEvent<T>).detail));
}

const info = $<CDSInlineNotification>('info');
const files = $<CDSSelect>('files');
const zips = $<CDSSelect>('zips');
const playButton = $<CDSIconButton>('play');
const downloadButton = $<CDSIconButton>('download');
const progress = $<CDSProgressBar>('music-progress');
const volume = $<CDSSlider>('volume');
const random = $<CDSToggle>('random');
const loop = $<CDSToggle>('playerloop');
const musicTitle = $<CDSTextInput>('music_title');
const copyright = $<CDSTextInput>('copyright');
const textEvent = $<CDSTextarea>('text_event');
const lyrics = $('lyrics');

/** 音源の準備ができるまで操作できないボタン */
const transport = ['prev', 'play', 'stop', 'next', 'panic'].map(id =>
  $<CDSIconButton>(id)
);
/** 書庫の読み込み中は操作できない項目 */
const archiveControls = [files, zips, downloadButton];

/** 起動時のURLで指定された曲 */
const params = QueryString.parse(window.location.hash);

/** WebMidiLinkのURL */
const wmlUrl = import.meta.env.VITE_WML_URL || './wml/';

/**
 * SMF Player
 * オリジンを省略（'*'）すると、smfplayer.js側でWMLからのメッセージが全て拒否される
 */
const player = new SMF.Player(
  '#wml',
  new URL(wmlUrl, window.location.href).origin
);

/** 選択中の書庫に含まれるファイル */
let entries: zip.FileEntry[] = [];

/** 曲が読み込まれているか */
let isLoaded = false;

/** 再生中か（曲の終了検出と、再生ボタンの表示に使用） */
let isPlaying = false;

/** 音源の準備が完了したら解決される */
const synthReady = new Promise<void>(resolve => {
  window.addEventListener(
    'message',
    ({ data, source }: MessageEvent<unknown>) => {
      if (source !== player.getWebMidiLink()?.contentWindow) {
        return;
      }
      if (typeof data !== 'string') {
        return;
      }
      const [, command, ...args] = data.split(',');
      if (command === 'progress') {
        const [received, total] = args.map(Number);
        notify(
          'info',
          'Loading soundfont...',
          total ? `${Math.floor((received / total) * 100)}%` : ''
        );
      } else if (command === 'error') {
        notify('error', 'Error', args.join(','));
      } else if (data === 'link,ready') {
        transport.forEach(e => (e.disabled = false));
        notify('success', 'Ready');
        // シンセサイザーの表示後の高さに、smfplayer.js側でIFRAMEを合わせる
        window.dispatchEvent(new Event('resize'));
        resolve();
      }
    }
  );
});

/**
 * 通知欄の更新
 */
function notify(
  kind: 'info' | 'success' | 'error',
  title: string,
  subtitle = ''
): void {
  info.kind = kind as NOTIFICATION_KIND;
  info.title = title;
  info.subtitle = subtitle;
}

/**
 * 非同期処理の失敗を通知欄に表示する
 */
function run(promise: Promise<unknown>): void {
  promise.catch((error: unknown) => {
    console.error(error);
    notify(
      'error',
      'Error',
      error instanceof Error ? error.message : String(error)
    );
  });
}

/**
 * 再生ボタンの表示を切り替える
 */
function setPlaying(playing: boolean): void {
  if (isPlaying === playing) {
    return;
  }
  isPlaying = playing;
  playButton
    .querySelector('[slot="icon"]')
    ?.replaceWith(
      $<HTMLTemplateElement>(
        playing ? 'icon-pause' : 'icon-play'
      ).content.cloneNode(true)
    );
  const tooltip = playButton.querySelector('[slot="tooltip-content"]');
  if (tooltip) {
    tooltip.textContent = playing ? 'Pause' : 'Play';
  }
}

/** 再生 */
function play(): void {
  player.play();
  setPlaying(true);
}

/** 一時停止 */
function pause(): void {
  player.stop();
  // 予約済みのイベントが残っていると、すぐ再開したときに二重に再生される
  window.clearTimeout(player.timer);
  player.resume = 0;
  setPlaying(false);
}

/** マスターボリュームの反映 */
function applyVolume(): void {
  player.setMasterVolume(Math.round((Number(volume.value) / 100) * 16383));
}

/**
 * MML/MIDI/MLDファイルを読み込んで再生する
 *
 * @param filename ファイル名
 * @param buffer ファイルの中身
 */
async function playBuffer(filename: string, buffer: Uint8Array): Promise<void> {
  await synthReady;

  pause();
  player.sendAllSoundOff();
  player.sendGmReset();
  textEvent.value = '';
  lyrics.innerText = '';

  switch (filename.split('.').pop()?.toLowerCase()) {
    case 'midi':
    case 'mid':
      // Load MIDI file
      player.loadMidiFile(buffer);
      break;
    case 'mld':
      // Load Polyphonic Ringtone File
      player.loadMldFile(buffer);
      break;
    case 'ms2mml':
      // Load Maple Story 2 MML File
      player.loadMs2MmlFile(buffer);
      break;
    case 'mms':
      // Load MakiMabi Sequence MML File
      player.loadMakiMabiSequenceFile(buffer);
      break;
    case 'mml':
      // Load 3MLE MML File
      player.load3MleFile(buffer);
      break;
    case 'mmi':
      // Load Mabicco MML File
      player.loadMabiIccoFile(buffer);
      break;
  }

  isLoaded = true;
  // 読み込むとマスターボリュームが初期化される
  applyVolume();
  play();

  musicTitle.value = player.getSequenceName() ?? '';
  copyright.value = player.getCopyright() ?? '';
  notify('success', 'Now playing', filename);
}

/**
 * 書庫のファイルを展開する
 */
async function extract(filename: string): Promise<Uint8Array> {
  const entry = entries.find(e => e.filename === filename);
  if (!entry) {
    throw new Error(`"${filename}" is not found.`);
  }
  return entry.getData(new zip.Uint8ArrayWriter());
}

/**
 * 書庫の曲を再生する
 */
async function playEntry(filename: string): Promise<void> {
  files.value = filename;
  await playBuffer(filename, await extract(filename));

  document.title = `${filename} - Mabinogi MML Player`;
  window.history.pushState(
    null,
    '',
    `#zip=${encodeURIComponent(zips.value)}&file=${encodeURIComponent(filename)}`
  );
}

/**
 * 選択中の曲から相対位置にある曲を再生する（端では反対側に戻る）
 */
async function playOffset(offset: number): Promise<void> {
  if (entries.length === 0) {
    return;
  }
  const current = entries.findIndex(e => e.filename === files.value);
  const next = (current + offset + entries.length) % entries.length;
  await playEntry(entries[next].filename);
}

/** 今と違う曲をランダムに再生する */
function playRandom(): Promise<void> {
  // 1～(曲数-1)だけずらすことで、同じ曲が続かないようにする
  const offset = 1 + Math.floor(Math.random() * (entries.length - 1));
  return playOffset(offset);
}

/**
 * 選択肢を入れ替える
 */
function setItems(select: CDSSelect, items: SelectItem[]): void {
  select.replaceChildren(
    ...items.map(({ text, value }) => {
      const item = document.createElement('cds-select-item');
      item.setAttribute('value', value);
      item.textContent = text;
      return item;
    })
  );
}

/**
 * 書庫を取得する。取得済みの場合はキャッシュを使用する
 */
async function fetchArchive(url: string): Promise<Blob> {
  const cache = await window.caches?.open('zips');
  const cached = await cache?.match(url);
  if (cached) {
    return cached.blob();
  }
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) {
    throw new Error(`Could not load ${url} (${response.status})`);
  }
  await cache?.put(url, response.clone());
  return response.blob();
}

/**
 * 書庫を開いて曲の一覧を表示する
 */
async function openArchive(url: string): Promise<void> {
  archiveControls.forEach(e => (e.disabled = true));
  try {
    const reader = new zip.ZipReader(
      new zip.BlobReader(await fetchArchive(url))
    );
    const all = await reader.getEntries({ filenameEncoding: 'shift_jis' });
    entries = all.filter(
      (entry): entry is zip.FileEntry =>
        !entry.directory &&
        availableExts.some(ext => entry.filename.toLowerCase().endsWith(ext))
    );
    setItems(
      files,
      entries.map(({ filename }) => ({ text: filename, value: filename }))
    );
    // いつも先頭の曲にならないように、初期値はランダムにする
    files.value =
      entries[Math.floor(Math.random() * entries.length)]?.filename ?? '';
  } finally {
    archiveControls.forEach(e => (e.disabled = false));
  }
}

/** 選択中の曲をダウンロードする */
async function download(): Promise<void> {
  const filename = files.value;
  const bytes = await extract(filename);
  const writer = createWriteStream(filename, {
    size: bytes.byteLength,
  }).getWriter();
  await writer.write(bytes);
  await writer.close();
}

/** 曲の終了時に、設定に応じて次の曲へ進む */
function onEnd(): void {
  setPlaying(false);
  if (loop.checked) {
    play();
  } else if (random.checked) {
    run(playRandom());
  } else {
    run(playOffset(1));
  }
}

/** 再生位置や歌詞などの表示を更新する */
function update(): void {
  if (!isLoaded) {
    return;
  }
  const position = player.getPosition();
  const length = player.getLength();

  progress.value = length ? Math.floor((position / length) * 100) : 0;
  progress.label = `${player.getTime()} / ${player.getTotalTime()}`;
  progress.helperText = `Tempo: ${player.getTempo()}`;
  textEvent.value = player.getTextEvent() ?? '';
  // @see https://jp.yamaha.com/files/download/other_assets/7/321757/xfspc.pdf
  lyrics.innerText = (player.getLyrics() ?? '')
    .replace(/\//g, '\n') // 改行
    .replace(/>/g, '    ') // インデント
    .replace(/&m/g, '👨‍🎤') // 男性歌手
    .replace(/&f/g, '👩‍🎤') // 女性歌手
    .replace(/&c/g, '👫'); // コーラス

  if (isPlaying && player.pause && length > 0 && position >= length) {
    onEnd();
  }
}

/** 操作の割り当て */
function bindEvents(): void {
  $('prev').addEventListener('click', () => run(playOffset(-1)));
  $('next').addEventListener('click', () => run(playOffset(1)));
  playButton.addEventListener('click', () => {
    if (isPlaying) {
      pause();
    } else if (isLoaded) {
      play();
    } else {
      run(playEntry(files.value));
    }
  });
  $('stop').addEventListener('click', () => {
    pause();
    player.setPosition(0);
    player.time = 0;
    // ハッシュを削除
    window.history.pushState(null, '', window.location.pathname);
  });
  $('panic').addEventListener('click', () => player.sendAllSoundOff());
  downloadButton.addEventListener('click', () => run(download()));

  on<{ value: string }>(files, 'cds-select-selected', ({ value }) =>
    run(playEntry(value))
  );
  on<{ value: string }>(zips, 'cds-select-selected', ({ value }) =>
    run(openArchive(value))
  );
  volume.addEventListener('cds-slider-changed', applyVolume);
  on<{ value: number }>($('tempo'), 'cds-slider-changed', ({ value }) =>
    player.setTempoRate(Number(value))
  );
  on<{ addedFiles: File[] }>(
    $('local-file'),
    'cds-file-uploader-drop-container-changed',
    ({ addedFiles: [file] }) => {
      if (file) {
        run(
          file
            .arrayBuffer()
            .then(buffer => playBuffer(file.name, new Uint8Array(buffer)))
        );
      }
    }
  );
}

/** メイン処理 */
async function main(): Promise<void> {
  bindEvents();
  applyVolume();
  notify('info', 'Loading soundfont...');
  player.setWebMidiLink(wmlUrl);
  window.setInterval(update, 600);

  const base = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/files/`;
  const response = await fetch(`${base}index.json`);
  const list: Record<string, string>[] = await response.json();
  const archives = list
    .flatMap(item => Object.entries(item))
    .map(([text, file]) => ({ text, value: base + file }));
  setItems(zips, archives);

  const requested = archives.find(({ value }) => value === params.zip);
  const archive =
    requested ?? archives[Math.floor(Math.random() * archives.length)];
  if (!archive) {
    return;
  }
  zips.value = archive.value;
  await openArchive(archive.value);

  if (requested && typeof params.file === 'string') {
    await playEntry(params.file);
  }
}

run(main());

const gtmId = import.meta.env.VITE_GOOGLE_ANALYTICS_ID;
if (gtmId) {
  // Google Tag Manager
  window.dataLayer ??= [];
  window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`;
  document.head.append(script);
}
