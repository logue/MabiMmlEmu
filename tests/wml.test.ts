import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import {
  createSoundfont,
  mockCaches,
  mockCloudflare,
} from './mocks/cloudflare';

const synth = vi.hoisted(() => ({
  setColorMode: vi.fn(),
  setupByBuffer: vi.fn(),
}));

vi.mock('@logue/sf2synth', () => ({
  default: {
    WebMidiLink: class {
      setColorMode = synth.setColorMode;
      setupByBuffer = synth.setupByBuffer;
    },
  },
}));

/** 埋め込み元のプレイヤーへの送信 */
const postMessage = vi.fn((_data: string, _targetOrigin: string) => {});

/** 埋め込み元のプレイヤーに送られたメッセージ */
const messages = () => postMessage.mock.calls.map(([data]) => data);

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubEnv('VITE_SOUNDFONT_URL', '');
  vi.stubGlobal('parent', { postMessage });
  document.body.innerHTML = '<div id="placeholder"></div>';
  mockCaches();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('R2の音源をArrayBufferでsf2synth.jsに渡す', async () => {
  const data = createSoundfont(2 * 1024 ** 2);
  mockCloudflare(new Map([['mabimml/MSXspirit.sf2', data]]));

  await import('../src/wml');
  await vi.waitFor(() => expect(synth.setupByBuffer).toHaveBeenCalledOnce());

  const buffer: unknown = synth.setupByBuffer.mock.calls[0][0];
  expect(buffer).toBeInstanceOf(ArrayBuffer);
  expect(Buffer.from(buffer as ArrayBuffer).equals(data)).toBe(true);
  expect(messages()).toEqual([
    'link,progress,0,0',
    'link,progress,1048576,2097152',
    'link,progress,2097152,2097152',
  ]);
});

it('VITE_SOUNDFONT_URLで音源を変更できる', async () => {
  vi.stubEnv('VITE_SOUNDFONT_URL', 'https://assets.logue.dev/other.sf2');
  const fetchMock = mockCloudflare(
    new Map([['other.sf2', createSoundfont(8)]])
  );

  await import('../src/wml');
  await vi.waitFor(() => expect(synth.setupByBuffer).toHaveBeenCalledOnce());

  expect(fetchMock.mock.calls[0][0]).toBe('https://assets.logue.dev/other.sf2');
});

it('音源を取得できなければ、エラーを表示してプレイヤーに通知する', async () => {
  mockCloudflare();
  vi.spyOn(console, 'error').mockImplementation(() => {});

  await import('../src/wml');
  const message = 'Could not load the soundfont (404)';
  await vi.waitFor(() => expect(messages()).toContain(`link,error,${message}`));

  expect(document.querySelector('#placeholder')?.textContent).toBe(message);
  expect(synth.setupByBuffer).not.toHaveBeenCalled();
});
