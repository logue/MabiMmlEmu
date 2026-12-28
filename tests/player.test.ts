import { readFileSync } from 'node:fs';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vite-plus/test';
import { mockCloudflare } from './mocks/cloudflare';

const ARCHIVE = '/files/3MLE_Sample.zip';

/** smfplayer.jsのモック */
const smf = vi.hoisted(() => ({
  // WebMidiLinkのIFRAMEのwindowの代わり
  frame: {} as Window,
  pause: true,
  position: 0,
  play: vi.fn(),
  stop: vi.fn(),
  load3MleFile: vi.fn(),
  loadMidiFile: vi.fn(),
  setMasterVolume: vi.fn(),
  setTempoRate: vi.fn(),
  setPosition: vi.fn(),
  sendAllSoundOff: vi.fn(),
}));

vi.mock('@logue/smfplayer', () => ({
  default: {
    Player: class {
      get pause() {
        return smf.pause;
      }
      resume = 0;
      time = 0;
      timer = 0;
      play = smf.play;
      stop = smf.stop;
      load3MleFile = smf.load3MleFile;
      loadMidiFile = smf.loadMidiFile;
      setMasterVolume = smf.setMasterVolume;
      setTempoRate = smf.setTempoRate;
      setPosition = smf.setPosition;
      sendAllSoundOff = smf.sendAllSoundOff;
      sendGmReset = vi.fn();
      setWebMidiLink = vi.fn();
      getWebMidiLink = () => ({ contentWindow: smf.frame });
      getSequenceName = () => 'Song title';
      getCopyright = () => 'Composer';
      getLyrics = () => '&mla/la';
      getTextEvent = () => null;
      getPosition = () => smf.position;
      getLength = () => 100;
      getTempo = () => 120;
      getTime = () => '0:00:01';
      getTotalTime = () => '0:00:02';
    },
  },
}));

/** flmml-on-html5のモック */
const flmml = vi.hoisted(() => ({
  listeners: new Map<string, () => void>(),
  play: vi.fn(),
  pause: vi.fn(),
  stop: vi.fn(),
}));

vi.mock('flmml-on-html5', () => ({
  FlMML: class {
    play = flmml.play;
    pause = flmml.pause;
    stop = flmml.stop;
    setMasterVolume = vi.fn();
    addEventListener = (type: string, listener: () => void) =>
      flmml.listeners.set(type, listener);
    getNowMSec = () => 5000;
    getTotalMSec = () => 10000;
    getNowTimeStr = () => '00:05';
    getTotalTimeStr = () => '00:10';
  },
}));

vi.mock('streamsaver', () => ({ createWriteStream: vi.fn() }));

/** Carbonの要素。テストでは未定義の要素なので、使うプロパティだけを扱う */
interface Control extends HTMLElement {
  value: string;
  checked: boolean;
  disabled: boolean;
  kind: string;
  subtitle: string;
}

const $ = (id: string) => document.getElementById(id) as Control;

/** 書庫に含まれる曲名（選択肢から取得） */
const songs = () =>
  Array.from($('files').children, e => e.getAttribute('value') ?? '');

/** index.astroにあるIDから、画面を組み立てる */
function buildPage(): void {
  const source = readFileSync(
    `${process.cwd()}/src/pages/index.astro`,
    'utf-8'
  );
  document.body.replaceChildren(
    ...Array.from(
      source.matchAll(/<([a-z][a-z-]*)\s[^>]*?\bid="([^"]+)"/g),
      ([, tag, id]) => {
        const element = document.createElement(tag);
        element.id = id;
        return element;
      }
    )
  );
  for (const name of ['play', 'pause']) {
    $(`icon-${name}`).innerHTML = `<svg slot="icon" class="${name}"></svg>`;
  }
  $('play').innerHTML =
    '<svg slot="icon" class="play"></svg><span slot="tooltip-content"></span>';
  $('volume').value = '50';
}

/** WebMidiLinkからのメッセージを再現する */
function receive(data: string, source: Window = smf.frame): void {
  const event = new MessageEvent('message', { data });
  Object.defineProperty(event, 'source', { value: source });
  window.dispatchEvent(event);
}

/** プレイヤーを起動し、書庫が開くまで待つ */
async function start(hash = ''): Promise<void> {
  window.history.replaceState(null, '', `/${hash}`);
  await import('../src/player');
  await vi.waitFor(() => {
    expect(songs().length).toBeGreaterThan(1);
    expect($('files').disabled).toBe(false);
  });
}

/** 曲が読み込まれるまで待つ */
const loaded = (times: number) =>
  vi.waitFor(() => {
    expect(smf.load3MleFile).toHaveBeenCalledTimes(times);
    expect($('info').subtitle).toBe($('files').value);
  });

/** 曲を最後まで再生した状態にして、画面を更新させる */
function finishSong(): void {
  smf.pause = true;
  smf.position = 100;
  vi.advanceTimersByTime(600);
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  // 画面の更新だけを手動で進める（書庫の展開には実際のタイマーを使う）
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  vi.stubEnv('VITE_WML_URL', '');
  vi.stubEnv('VITE_GOOGLE_ANALYTICS_ID', '');
  smf.frame = {} as Window;
  smf.pause = true;
  smf.position = 0;
  buildPage();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('起動', () => {
  it('書庫を開いて、曲の一覧を表示する', async () => {
    mockCloudflare();
    await start();

    expect($('zips').value).toBe(ARCHIVE);
    expect(songs().every(name => name.endsWith('.mml'))).toBe(true);
    expect(songs()).toContain($('files').value);
  });

  it('R2に置いた書庫を開く', async () => {
    const zip = readFileSync(`${process.cwd()}/public${ARCHIVE}`);
    const fetchMock = mockCloudflare(
      new Map([['mabimml/files/曲 #1.zip', new Uint8Array(zip)]])
    );
    await start();

    const url = '/files/%E6%9B%B2%20%231.zip';
    expect($('zips').value).toBe(url);
    expect($('zips').textContent).toBe('曲 #1');
    expect(fetchMock.mock.calls.map(([input]) => input)).toContain(url);
  });

  it('書庫を取得できなければ、エラーを表示する', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('index.json')
          ? Response.json([{ Missing: 'missing.zip' }])
          : new Response('Not Found', { status: 404 })
      )
    );
    await import('../src/player');

    await vi.waitFor(() => expect($('info').kind).toBe('error'));
    expect($('info').subtitle).toBe('Could not load /files/missing.zip (404)');
  });
});

describe('音源からの通知', () => {
  beforeEach(async () => {
    mockCloudflare();
    await start();
  });

  it('読み込み状況とエラーを表示する', () => {
    receive('link,progress,50,200');
    expect($('info').subtitle).toBe('25%');

    receive('link,error,Could not load the soundfont (403)');
    expect($('info').kind).toBe('error');
    expect($('info').subtitle).toBe('Could not load the soundfont (403)');
  });

  it('準備ができたら、ボタンを操作できるようにする', () => {
    $('play').disabled = true;
    receive('link,ready');
    expect($('play').disabled).toBe(false);
  });

  it('WebMidiLink以外からのメッセージは無視する', () => {
    $('play').disabled = true;
    receive('link,ready', {} as Window);
    expect($('play').disabled).toBe(true);
  });
});

describe('再生', () => {
  beforeEach(() => {
    mockCloudflare();
  });

  it('URLで指定された曲を、音源の準備ができてから再生する', async () => {
    await start();
    const song = songs()[1];
    vi.resetModules();
    buildPage();

    await start(
      `#zip=${encodeURIComponent(ARCHIVE)}&file=${encodeURIComponent(song)}`
    );
    expect(smf.load3MleFile).not.toHaveBeenCalled();

    receive('link,ready');
    await loaded(1);
    expect($('files').value).toBe(song);
    expect(smf.play).toHaveBeenCalledOnce();
    expect($('music_title').value).toBe('Song title');
  });

  it('再生ボタンで再生と一時停止を切り替える', async () => {
    await start();
    receive('link,ready');

    $('play').click();
    await loaded(1);
    expect($('play').querySelector('svg')?.getAttribute('class')).toBe('pause');

    smf.stop.mockClear();
    $('play').click();
    expect(smf.stop).toHaveBeenCalledOnce();
    expect($('play').querySelector('svg')?.getAttribute('class')).toBe('play');

    // 再開では曲を読み込み直さない
    $('play').click();
    expect(smf.play).toHaveBeenCalledTimes(2);
    expect(smf.load3MleFile).toHaveBeenCalledTimes(1);
  });

  it('先頭の曲の前は最後の曲、最後の曲の次は先頭の曲になる', async () => {
    await start();
    receive('link,ready');
    $('files').value = songs()[0];

    $('prev').click();
    await loaded(1);
    expect($('files').value).toBe(songs().at(-1));

    $('next').click();
    await loaded(2);
    expect($('files').value).toBe(songs()[0]);
  });

  it('停止すると先頭に戻り、URLの指定を消す', async () => {
    await start();
    receive('link,ready');
    $('play').click();
    await loaded(1);
    await vi.waitFor(() => expect(window.location.hash).not.toBe(''));

    $('stop').click();
    expect(smf.setPosition).toHaveBeenCalledWith(0);
    expect(window.location.hash).toBe('');
  });

  it('ローカルファイルを、拡張子に応じた形式で読み込む', async () => {
    await start();
    receive('link,ready');

    $('local-file').dispatchEvent(
      new CustomEvent('cds-file-uploader-drop-container-changed', {
        detail: { addedFiles: [new File(['MThd'], 'song.MID')] },
      })
    );

    await vi.waitFor(() => expect(smf.loadMidiFile).toHaveBeenCalledOnce());
    expect(new TextDecoder().decode(smf.loadMidiFile.mock.calls[0][0])).toBe(
      'MThd'
    );
  });

  it('音量とテンポをプレイヤーに反映する', async () => {
    await start();
    expect(smf.setMasterVolume).toHaveBeenLastCalledWith(8192);

    $('volume').value = '100';
    $('volume').dispatchEvent(new CustomEvent('cds-slider-changed'));
    expect(smf.setMasterVolume).toHaveBeenLastCalledWith(16383);

    $('tempo').dispatchEvent(
      new CustomEvent('cds-slider-changed', { detail: { value: 1.5 } })
    );
    expect(smf.setTempoRate).toHaveBeenLastCalledWith(1.5);
  });
});

describe('曲の終了', () => {
  beforeEach(async () => {
    mockCloudflare();
    await start();
    receive('link,ready');
    $('files').value = songs()[0];
    $('play').click();
    await loaded(1);
  });

  it('再生中は次の曲に進まず、歌詞を表示する', () => {
    smf.pause = false;
    smf.position = 50;
    vi.advanceTimersByTime(600);

    expect(smf.play).toHaveBeenCalledTimes(1);
    // innerTextに設定した改行は<br>になる
    expect($('lyrics').innerHTML).toBe('👨‍🎤la<br>la');
  });

  it('次の曲に進む', async () => {
    finishSong();
    await loaded(2);
    expect($('files').value).toBe(songs()[1]);
  });

  it('ループが有効なら、同じ曲を繰り返す', () => {
    $('playerloop').checked = true;
    finishSong();

    expect(smf.play).toHaveBeenCalledTimes(2);
    expect(smf.load3MleFile).toHaveBeenCalledTimes(1);
  });

  it.each([0, 0.999])(
    'ランダムが有効なら、違う曲に進む（乱数: %s）',
    async value => {
      vi.spyOn(Math, 'random').mockReturnValue(value);
      $('random').checked = true;
      finishSong();
      await loaded(2);
      expect($('files').value).not.toBe(songs()[0]);
    }
  );
});

describe('音源の切り替え', () => {
  const select = (value: string) =>
    $('engine').dispatchEvent(
      new CustomEvent('cds-select-selected', { detail: { value } })
    );
  const flmmlPlayed = (times: number) =>
    vi.waitFor(() => {
      expect(flmml.play).toHaveBeenCalledTimes(times);
      expect($('info').subtitle).toBe($('files').value);
    });

  beforeEach(async () => {
    mockCloudflare();
    await start();
    $('files').value = songs()[0];
  });

  it('FlMMLは、サウンドフォントを待たずに変換したMMLを再生する', async () => {
    $('play').disabled = true;
    select('flmml');
    expect($('play').disabled).toBe(false);
    expect($('panic').disabled).toBe(true);
    expect($('tempo').disabled).toBe(true);

    $('play').click();
    await flmmlPlayed(1);
    expect(flmml.play.mock.calls[0][0]).toContain('$track1 = @3');
    expect($('music_title').value).not.toBe('');
    expect(smf.play).not.toHaveBeenCalled();

    vi.advanceTimersByTime(600);
    expect(Reflect.get($('music-progress'), 'label')).toBe('00:05 / 00:10');
  });

  it('FlMMLの使用中は、サウンドフォントの読み込み状況を表示しない', () => {
    select('flmml');
    receive('link,progress,50,200');
    expect($('info').subtitle).toBe('');

    select('sf2');
    expect($('info').subtitle).toBe('25%');
    expect($('play').disabled).toBe(true);
  });

  it('再生中に切り替えると、同じ曲を新しい音源で再生する', async () => {
    receive('link,ready');
    $('play').click();
    await loaded(1);

    select('flmml');
    await flmmlPlayed(1);
    expect(smf.stop).toHaveBeenCalled();

    select('sf2');
    await loaded(2);
    expect(flmml.stop).toHaveBeenCalled();
  });

  it('準備を待つ間に切り替えた曲は、元の音源で鳴らさない', async () => {
    $('play').click();
    // 書庫から曲を展開し、音源の準備を待っている状態にする
    await new Promise(resolve => setTimeout(resolve, 200));
    select('flmml');
    receive('link,ready');
    $('play').click();
    await flmmlPlayed(1);
    expect(smf.play).not.toHaveBeenCalled();
  });

  it('FlMMLでも、曲が終わると次の曲に進む', async () => {
    select('flmml');
    $('play').click();
    await flmmlPlayed(1);

    flmml.listeners.get('complete')?.();
    vi.advanceTimersByTime(600);
    await flmmlPlayed(2);
    expect($('files').value).toBe(songs()[1]);
  });

  it('演奏の準備中に停止したら、準備が終わっても鳴らさない', async () => {
    select('flmml');
    $('play').click();
    await flmmlPlayed(1);
    $('stop').click();
    flmml.stop.mockClear();

    flmml.listeners.get('compilecomplete')?.();
    expect(flmml.stop).toHaveBeenCalledOnce();
  });

  it('MIDIファイルは、FlMMLでは再生できないことを表示する', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    select('flmml');
    $('local-file').dispatchEvent(
      new CustomEvent('cds-file-uploader-drop-container-changed', {
        detail: { addedFiles: [new File(['MThd'], 'song.mid')] },
      })
    );
    await vi.waitFor(() =>
      expect($('info').subtitle).toBe('FlMML cannot play .mid files.')
    );
  });
});
