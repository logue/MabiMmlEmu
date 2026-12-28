import { describe, expect, it } from 'vite-plus/test';
import worker from '../src/worker';
import { type Bucket, createEnv, createSoundfont } from './mocks/cloudflare';

const FOLDER = 'mabimml/files/';

const request = (path: string, init?: RequestInit) =>
  new Request(`https://mabinogi.logue.dev/files/${path}`, init);

const bucketOf = (...names: string[]): Bucket =>
  new Map(names.map(name => [FOLDER + name, createSoundfont(100)]));

describe('一覧（index.json）', () => {
  it('R2の書庫だけを、拡張子を除いた名前で返す', async () => {
    const bucket = bucketOf('a.zip', '曲.ZIP', 'memo.txt', '.zip', 'sub/b.zip');
    bucket.set('mabimml/MSXspirit.sf2', createSoundfont(1));

    const response = await worker.fetch(
      request('index.json'),
      createEnv(bucket)
    );
    expect(await response.json()).toEqual([{ a: 'a.zip' }, { 曲: '曲.ZIP' }]);
  });

  it('一度に取得できない件数でも、全て返す', async () => {
    const names = ['a.zip', 'b.zip', 'c.zip', 'd.zip', 'e.zip'];
    const response = await worker.fetch(
      request('index.json'),
      createEnv(bucketOf(...names), 2)
    );
    expect(await response.json()).toHaveLength(5);
  });

  it('R2に書庫がなければ、同梱の一覧を返す', async () => {
    const response = await worker.fetch(request('index.json'), createEnv());
    expect(await response.json()).toEqual([
      { '3MLE Sample': '3MLE_Sample.zip' },
    ]);
  });
});

describe('書庫', () => {
  it('同じ名前なら、同梱のファイルよりR2を優先する', async () => {
    const response = await worker.fetch(
      request('3MLE_Sample.zip'),
      createEnv(bucketOf('3MLE_Sample.zip'))
    );
    expect(response.headers.get('Content-Type')).toBe('application/zip');
    expect((await response.arrayBuffer()).byteLength).toBe(100);
  });

  it('更新がなければ304、差し替えたら新しい内容を返す', async () => {
    const bucket = bucketOf('a.zip');
    const env = createEnv(bucket);
    const first = await worker.fetch(request('a.zip'), env);
    const headers = { 'If-None-Match': first.headers.get('ETag') ?? '' };

    const second = await worker.fetch(request('a.zip', { headers }), env);
    expect(second.status).toBe(304);

    bucket.set(`${FOLDER}a.zip`, createSoundfont(200));
    const third = await worker.fetch(request('a.zip', { headers }), env);
    expect(third.status).toBe(200);
    expect((await third.arrayBuffer()).byteLength).toBe(200);
  });

  it.each(['none.zip', '%E0%A4%A.zip', '..%2FMSXspirit.sf2'])(
    'R2にも同梱のファイルにもない %s は404になる',
    async path => {
      const bucket: Bucket = new Map([
        ['mabimml/MSXspirit.sf2', createSoundfont(1)],
      ]);
      const response = await worker.fetch(request(path), createEnv(bucket));
      expect(response.status).toBe(404);
    }
  );
});
