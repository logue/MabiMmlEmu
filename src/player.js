import SMF from '@logue/smfplayer';
import * as zip from '@zip.js/zip.js';
import QueryString from 'query-string';
import { createWriteStream } from 'streamsaver';

/** 書庫から読み込む対象とする拡張子 */
const availableExts = ['.mml', '.mms', '.mmi', '.ms2mml'];

/**
 * @param {string} id
 * @returns {any} Carbon Web Componentsの要素
 */
const $ = id => document.getElementById(id);

const info = $('info');
const files = $('files');
const zips = $('zips');
const playButton = $('play');
const progress = $('music-progress');

/** 音源の準備ができるまで操作できないボタン */
const transport = ['prev', 'play', 'stop', 'next', 'panic'].map($);
/** 書庫の読み込み中は操作できない項目 */
const archiveControls = [files, zips, $('download')];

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

/** @type {import('@zip.js/zip.js').FileEntry[]} 選択中の書庫に含まれるファイル */
let entries = [];

/** 曲が読み込まれているか */
let isLoaded = false;

/** 再生中か（曲の終了検出と、再生ボタンの表示に使用） */
let isPlaying = false;

/** 音源の準備が完了したら解決される */
const synthReady = new Promise(resolve => {
  window.addEventListener('message', ({ data, source }) => {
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
      resolve(true);
    }
  });
});

/**
 * 通知欄の更新
 *
 * @param {'info' | 'success' | 'error'} kind
 * @param {string} title
 * @param {string} subtitle
 */
function notify(kind, title, subtitle = '') {
  info.kind = kind;
  info.title = title;
  info.subtitle = subtitle;
}

/**
 * 非同期処理の失敗を通知欄に表示する
 *
 * @param {Promise<unknown>} promise
 */
function run(promise) {
  promise.catch(error => {
    console.error(error);
    notify('error', 'Error', error.message);
  });
}

/**
 * 再生ボタンの表示を切り替える
 *
 * @param {boolean} playing
 */
function setPlaying(playing) {
  if (isPlaying === playing) {
    return;
  }
  isPlaying = playing;
  playButton
    .querySelector('[slot="icon"]')
    .replaceWith(
      $(playing ? 'icon-pause' : 'icon-play').content.cloneNode(true)
    );
  playButton.querySelector('[slot="tooltip-content"]').textContent = playing
    ? 'Pause'
    : 'Play';
}

/** 再生 */
function play() {
  player.play();
  setPlaying(true);
}

/** 一時停止 */
function pause() {
  player.stop();
  // 予約済みのイベントが残っていると、すぐ再開したときに二重に再生される
  window.clearTimeout(player.timer);
  player.resume = 0;
  setPlaying(false);
}

/** マスターボリュームの反映 */
function applyVolume() {
  player.setMasterVolume(Math.round((Number($('volume').value) / 100) * 16383));
}

/**
 * MML/MIDI/MLDファイルを読み込んで再生する
 *
 * @param {string} filename ファイル名
 * @param {Uint8Array} buffer ファイルの中身
 */
async function playBuffer(filename, buffer) {
  await synthReady;

  pause();
  player.sendAllSoundOff();
  player.sendGmReset();
  $('text_event').value = '';
  $('lyrics').innerText = '';

  switch (filename.split('.').pop().toLowerCase()) {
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

  $('music_title').value = player.getSequenceName(1);
  $('copyright').value = player.getCopyright();
  notify('success', 'Now playing', filename);
}

/**
 * 書庫のファイルを展開する
 *
 * @param {string} filename
 */
async function extract(filename) {
  const entry = entries.find(e => e.filename === filename);
  if (!entry) {
    throw new Error(`"${filename}" is not found.`);
  }
  return entry.getData(new zip.Uint8ArrayWriter());
}

/**
 * 書庫の曲を再生する
 *
 * @param {string} filename
 */
async function playEntry(filename) {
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
 *
 * @param {number} offset
 */
async function playOffset(offset) {
  if (entries.length === 0) {
    return;
  }
  const current = entries.findIndex(e => e.filename === files.value);
  const next = (current + offset + entries.length) % entries.length;
  await playEntry(entries[next].filename);
}

/** 今と違う曲をランダムに再生する */
function playRandom() {
  // 1～(曲数-1)だけずらすことで、同じ曲が続かないようにする
  const offset = 1 + Math.floor(Math.random() * (entries.length - 1));
  return playOffset(offset);
}

/**
 * 選択肢を入れ替える
 *
 * @param {any} select
 * @param {{ text: string, value: string }[]} items
 */
function setItems(select, items) {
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
 *
 * @param {string} url
 */
async function fetchArchive(url) {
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
 *
 * @param {string} url
 */
async function openArchive(url) {
  archiveControls.forEach(e => (e.disabled = true));
  try {
    const reader = new zip.ZipReader(
      new zip.BlobReader(await fetchArchive(url))
    );
    const all = await reader.getEntries({ filenameEncoding: 'shift_jis' });
    entries = all.filter(
      entry =>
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
async function download() {
  const filename = files.value;
  const bytes = await extract(filename);
  const writer = createWriteStream(filename, {
    size: bytes.byteLength,
  }).getWriter();
  await writer.write(bytes);
  await writer.close();
}

/** 曲の終了時に、設定に応じて次の曲へ進む */
function onEnd() {
  setPlaying(false);
  if ($('playerloop').checked) {
    play();
  } else if ($('random').checked) {
    run(playRandom());
  } else {
    run(playOffset(1));
  }
}

/** 再生位置や歌詞などの表示を更新する */
function update() {
  if (!isLoaded) {
    return;
  }
  const position = player.getPosition();
  const length = player.getLength();

  progress.value = length ? Math.floor((position / length) * 100) : 0;
  progress.label = `${player.getTime()} / ${player.getTotalTime()}`;
  progress.helperText = `Tempo: ${player.getTempo()}`;
  $('text_event').value = player.getTextEvent();
  // @see https://jp.yamaha.com/files/download/other_assets/7/321757/xfspc.pdf
  $('lyrics').innerText = player
    .getLyrics()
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
function bindEvents() {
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
  $('download').addEventListener('click', () => run(download()));

  files.addEventListener('cds-select-selected', e =>
    run(playEntry(e.detail.value))
  );
  zips.addEventListener('cds-select-selected', e =>
    run(openArchive(e.detail.value))
  );
  $('volume').addEventListener('cds-slider-changed', applyVolume);
  $('tempo').addEventListener('cds-slider-changed', e =>
    player.setTempoRate(Number(e.detail.value))
  );
  $('local-file').addEventListener(
    'cds-file-uploader-drop-container-changed',
    e => {
      /** @type {File | undefined} */
      const file = e.detail.addedFiles[0];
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
async function main() {
  bindEvents();
  applyVolume();
  notify('info', 'Loading soundfont...');
  player.setWebMidiLink(wmlUrl);
  window.setInterval(update, 600);

  const base = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/files/`;
  /** @type {Record<string, string>[]} */
  const list = await fetch(`${base}index.json`).then(r => r.json());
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

if (import.meta.env.VITE_GOOGLE_ANALYTICS_ID) {
  // Global site tag (gtag.js) - Google Analytics
  ((w, d, s, l, i) => {
    w[l] = w[l] || [];
    w[l].push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
    const f = d.getElementsByTagName(s)[0];
    const j = d.createElement(s);
    const dl = l !== 'dataLayer' ? '&l=' + l : '';
    j.async = true;
    j.src = 'https://www.googletagmanager.com/gtm.js?id=' + i + dl;
    f.parentNode.insertBefore(j, f);
  })(
    window,
    document,
    'script',
    'dataLayer',
    import.meta.env.VITE_GOOGLE_ANALYTICS_ID
  );
}
