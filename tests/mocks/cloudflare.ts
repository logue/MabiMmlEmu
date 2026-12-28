import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { vi } from 'vite-plus/test';
import worker, { type Env } from '../../src/worker';

/** 音源の既定のURL */
export const SOUNDFONT_URL = 'https://assets.logue.dev/mabimml/MSXspirit.sf2';

/** R2バケットの代わり（キーは先頭のスラッシュを除いたパス） */
export type Bucket = Map<string, Uint8Array<ArrayBuffer>>;

/** assets.logue.devのWorkerが許可する参照元 */
const allowedOrigins = ['localhost', 'logue.be', 'logue.dev'];

/** テスト用の音源データを作る */
export function createSoundfont(size: number): Uint8Array<ArrayBuffer> {
  return Uint8Array.from({ length: size }, (_, i) => i % 251);
}

/** 中身を分割して流すストリーム。大きなファイルの受信を再現する */
function toStream(
  data: Uint8Array<ArrayBuffer>,
  chunkSize = 256 * 1024
): ReadableStream<Uint8Array<ArrayBuffer>> {
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= data.byteLength) {
        controller.close();
        return;
      }
      controller.enqueue(data.slice(offset, offset + chunkSize));
      offset += chunkSize;
    },
  });
}

/** R2のファイルを配信する、assets.logue.devのWorkerのモック */
export function handleAssets(request: Request, bucket: Bucket): Response {
  const origin = request.headers.get('Origin') ?? '';
  if (!allowedOrigins.some(allowed => origin.includes(allowed))) {
    return new Response('Access Denied: Invalid Referer', { status: 403 });
  }
  const headers = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
  const key = decodeURIComponent(new URL(request.url).pathname.slice(1));
  const object = bucket.get(key);
  if (!object) {
    return new Response('Not Found', { status: 404, headers });
  }
  return new Response(toStream(object), {
    headers: {
      ...headers,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(object.byteLength),
    },
  });
}

/** 静的ファイル（public/以下）を配信する、ASSETSバインディングのモック */
async function handleStatic(url: string): Promise<Response> {
  try {
    const { pathname } = new URL(url);
    return new Response(
      new Uint8Array(await readFile(`${process.cwd()}/public${pathname}`))
    );
  } catch {
    return new Response('Not Found', { status: 404 });
  }
}

/** R2バインディングのモック（Workerが使う機能のみ） */
function createBucket(bucket: Bucket, pageSize: number) {
  return {
    async list(options: {
      prefix: string;
      delimiter: string;
      cursor?: string;
    }) {
      const { prefix, delimiter, cursor = '0' } = options;
      const keys = [...bucket.keys()]
        .filter(
          key =>
            key.startsWith(prefix) &&
            !key.slice(prefix.length).includes(delimiter)
        )
        .sort();
      const end = Number(cursor) + pageSize;
      return {
        objects: keys.slice(Number(cursor), end).map(key => ({ key })),
        truncated: end < keys.length,
        cursor: String(end),
      };
    },
    async get(key: string, options: { onlyIf: { etagDoesNotMatch?: string } }) {
      const data = bucket.get(key);
      if (!data) {
        return null;
      }
      const etag = createHash('md5').update(data).digest('hex');
      const object = { size: data.byteLength, httpEtag: `"${etag}"` };
      // 条件に合わない場合、R2はbodyのないオブジェクトを返す
      return options.onlyIf.etagDoesNotMatch === etag
        ? object
        : { ...object, body: toStream(data) };
    },
  };
}

/**
 * mabinogi.logue.devのWorkerに渡す、バインディングのモック
 *
 * @param bucket R2バケットの中身
 * @param pageSize 一覧を一度に取得できる件数
 */
export function createEnv(bucket: Bucket = new Map(), pageSize = 1000): Env {
  return {
    ASSETS: { fetch: vi.fn(handleStatic) },
    BUCKET: createBucket(bucket, pageSize),
  } as unknown as Env;
}

/**
 * fetchをCloudflareのモックに差し替える。モックにない宛先への通信は失敗させる
 *
 * @param bucket R2バケットの中身
 * @param origin ページのオリジン
 */
export function mockCloudflare(
  bucket: Bucket = new Map(),
  origin = window.location.origin
) {
  const fetchMock = vi.fn(async (input: string, _init?: RequestInit) => {
    const url = new URL(input, window.location.href);
    // Originはブラウザが付与するヘッダーなので、ここで再現する
    const request = new Request(url);
    Object.defineProperty(request, 'headers', {
      value: new Headers({ Origin: origin }),
    });
    if (url.hostname === 'assets.logue.dev') {
      return handleAssets(request, bucket);
    }
    if (url.origin === window.location.origin) {
      return worker.fetch(request, createEnv(bucket));
    }
    throw new TypeError(`Unexpected request: ${url.href}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** ブラウザのCacheStorageを、メモリ上のモックに差し替える */
export function mockCaches() {
  const stores = new Map<string, Map<string, Response>>();
  const put = vi.fn(
    async (store: Map<string, Response>, url: string, response: Response) => {
      store.set(
        url,
        new Response(await response.arrayBuffer(), {
          headers: response.headers,
        })
      );
    }
  );
  vi.stubGlobal('caches', {
    async open(name: string) {
      const store = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, store);
      return {
        match: async (url: string) => store.get(url)?.clone(),
        put: (url: string, response: Response) => put(store, url, response),
      };
    },
  });
  return { stores, put };
}
