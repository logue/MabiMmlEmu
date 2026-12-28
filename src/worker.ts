import type { Fetcher, R2Bucket } from '@cloudflare/workers-types';

export interface Env {
  /** ビルドした静的ファイル（public/filesを含む） */
  ASSETS: Pick<Fetcher, 'fetch'>;
  /** 書庫を置くR2バケット */
  BUCKET: R2Bucket;
}

/** 書庫を公開するパス */
const PATH = '/files/';

/** R2バケット内での書庫の置き場所 */
const PREFIX = 'mabimml/files/';

/** ブラウザに保存させ、使う前に更新の有無だけを確認させる */
const CACHE_CONTROL = 'public, max-age=0, must-revalidate';

/** R2にある書庫のファイル名の一覧 */
async function listArchives(bucket: R2Bucket): Promise<string[]> {
  const names: string[] = [];
  let cursor: string | undefined;
  do {
    // 一度に取得できるのは1000件まで
    const page = await bucket.list({ prefix: PREFIX, delimiter: '/', cursor });
    names.push(...page.objects.map(({ key }) => key.slice(PREFIX.length)));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return names.filter(name => /.\.zip$/i.test(name));
}

/** 書庫をR2から取り出す。なければundefinedを返す */
async function getArchive(
  request: Request,
  bucket: R2Bucket,
  name: string
): Promise<Response | undefined> {
  const object = await bucket.get(PREFIX + name, {
    onlyIf: { etagDoesNotMatch: parseEtag(request) },
  });
  if (!object) {
    return undefined;
  }
  const headers = new Headers({
    'Cache-Control': CACHE_CONTROL,
    'Content-Type': 'application/zip',
    ETag: object.httpEtag,
  });
  if (!('body' in object)) {
    return new Response(null, { status: 304, headers });
  }
  headers.set('Content-Length', String(object.size));
  return new Response(object.body as unknown as ReadableStream, { headers });
}

/** ブラウザが持っている版のETag */
function parseEtag(request: Request): string | undefined {
  return request.headers
    .get('If-None-Match')
    ?.match(/^(?:W\/)?"([^"]*)"$/)?.[1];
}

/** パスからファイル名を取り出す。書庫でなければundefinedを返す */
function parseName(url: string): string | undefined {
  const { pathname } = new URL(url);
  if (!pathname.startsWith(PATH) || !/\.zip$/i.test(pathname)) {
    return undefined;
  }
  try {
    return decodeURIComponent(pathname.slice(PATH.length));
  } catch {
    return undefined;
  }
}

/**
 * /files/以下をR2から配信する。R2にないものは、同梱のファイルを返す
 */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const useAssets = async () =>
      (await env.ASSETS.fetch(request.url, {
        method: request.method,
        headers: [...request.headers],
      })) as unknown as Response;

    if (request.method !== 'GET') {
      return useAssets();
    }
    if (new URL(request.url).pathname === `${PATH}index.json`) {
      const names = await listArchives(env.BUCKET);
      return names.length > 0
        ? Response.json(
            names.map(name => ({ [name.replace(/\.zip$/i, '')]: name })),
            { headers: { 'Cache-Control': CACHE_CONTROL } }
          )
        : useAssets();
    }
    const name = parseName(request.url);
    return (
      (name && (await getArchive(request, env.BUCKET, name))) || useAssets()
    );
  },
};
