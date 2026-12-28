import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { loadSoundfont } from '../src/soundfont';
import {
  createSoundfont,
  mockCaches,
  mockCloudflare,
  SOUNDFONT_URL,
} from './mocks/cloudflare';

const MIB = 1024 ** 2;
const KEY = 'mabimml/MSXspirit.sf2';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('loadSoundfont', () => {
  it('R2の音源を、内容を変えずにArrayBufferで返す', async () => {
    const data = createSoundfont(3 * MIB + 10);
    mockCloudflare(new Map([[KEY, data]]));
    mockCaches();

    const buffer = await loadSoundfont(SOUNDFONT_URL, vi.fn());

    expect(buffer).toBeInstanceOf(ArrayBuffer);
    expect(Buffer.from(buffer).equals(data)).toBe(true);
  });

  it('1MiBごとに読み込み状況を通知する', async () => {
    const total = 3 * MIB + 10;
    mockCloudflare(new Map([[KEY, createSoundfont(total)]]));
    mockCaches();
    const onProgress = vi.fn();

    await loadSoundfont(SOUNDFONT_URL, onProgress);

    expect(onProgress.mock.calls).toEqual([
      [MIB, total],
      [2 * MIB, total],
      [3 * MIB, total],
    ]);
  });

  it('2回目はキャッシュから読み込み、通信しない', async () => {
    const data = createSoundfont(1000);
    const fetchMock = mockCloudflare(new Map([[KEY, data]]));
    mockCaches();

    await loadSoundfont(SOUNDFONT_URL, vi.fn());
    const buffer = await loadSoundfont(SOUNDFONT_URL, vi.fn());

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(Buffer.from(buffer).equals(data)).toBe(true);
  });

  it('容量不足でキャッシュできなくても、音源は返す', async () => {
    mockCloudflare(new Map([[KEY, createSoundfont(1000)]]));
    mockCaches().put.mockRejectedValue(new Error('QuotaExceededError'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const buffer = await loadSoundfont(SOUNDFONT_URL, vi.fn());

    expect(buffer.byteLength).toBe(1000);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('CacheStorageが使えない環境（非HTTPS）でも読み込める', async () => {
    mockCloudflare(new Map([[KEY, createSoundfont(1000)]]));
    vi.stubGlobal('caches', undefined);

    const buffer = await loadSoundfont(SOUNDFONT_URL, vi.fn());

    expect(buffer.byteLength).toBe(1000);
  });

  it('R2に音源がなければ404で失敗し、キャッシュしない', async () => {
    mockCloudflare();
    const { put } = mockCaches();

    await expect(loadSoundfont(SOUNDFONT_URL, vi.fn())).rejects.toThrow(
      'Could not load the soundfont (404)'
    );
    expect(put).not.toHaveBeenCalled();
  });

  it.each(['https://mabinogi.logue.dev', 'http://localhost:4321'])(
    '%s からは取得できる',
    async origin => {
      mockCloudflare(new Map([[KEY, createSoundfont(10)]]), origin);
      mockCaches();

      const buffer = await loadSoundfont(SOUNDFONT_URL, vi.fn());

      expect(buffer.byteLength).toBe(10);
    }
  );

  it('許可されていないサイトからは403で失敗する', async () => {
    mockCloudflare(
      new Map([[KEY, createSoundfont(10)]]),
      'https://example.com'
    );
    mockCaches();

    await expect(loadSoundfont(SOUNDFONT_URL, vi.fn())).rejects.toThrow(
      'Could not load the soundfont (403)'
    );
  });
});
