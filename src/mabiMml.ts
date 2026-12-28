import type { MabiMmlPart } from './MabiMml2Flmml';

/** MMLファイルの内容 */
export interface MabiMmlScore {
  title: string;
  author: string;
  parts: MabiMmlPart[];
}

/** 角括弧で区切られた1区画 */
interface Section {
  name: string;
  lines: string[];
  values: Record<string, string>;
}

/** パンポットの中央 */
const CENTER = 64;

/** MakiMabi Sequenceの楽器番号と、マビノギの楽器番号の対応 */
const mmsInstruments = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 65, 66, 67, 68,
  69, 70, 71, 72, 73, 74, 75, 76, 18,
];

/** 文字コードを判別して文字列にする（多くのファイルはShift_JIS） */
function decode(buffer: Uint8Array): string {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(buffer);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('shift_jis').decode(buffer);
  }
}

/** INI形式のファイルを区画ごとに分ける */
function parseSections(text: string): Section[] {
  const sections: Section[] = [];
  for (const line of text.split(/\r\n|\r|\n/)) {
    const name = line.match(/^\s*\[([^\]]+)\]\s*$/)?.[1];
    if (name !== undefined) {
      sections.push({ name, lines: [], values: {} });
      continue;
    }
    const section = sections.at(-1);
    if (!section) {
      continue;
    }
    section.lines.push(line);
    const separator = line.indexOf('=');
    if (separator > 0) {
      section.values[line.slice(0, separator).trim()] = line
        .slice(separator + 1)
        .trim();
    }
  }
  return sections;
}

/** 数値に変換する。数値でなければ既定値を返す */
function toNumber(value: string | undefined, fallback: number): number {
  const number = Number.parseInt(value ?? '', 10);
  return Number.isNaN(number) ? fallback : number;
}

/** 3MLE（.mml）。1チャンネルが1つの声部になっている */
function parse3Mle(sections: Section[]): MabiMmlScore {
  const find = (name: string) =>
    sections.find(section => section.name.toLowerCase() === name.toLowerCase())
      ?.values ?? {};
  const settings = find('Settings');
  return {
    title: settings.Title ?? '',
    author: settings.Source ?? '',
    parts: sections.flatMap(({ name, lines }) => {
      const channel = name.match(/^Channel(\d+)$/i)?.[1];
      if (!channel) {
        return [];
      }
      const property = find(`ChannelProperty${channel}`);
      return {
        inst: toNumber(property.Patch, 0),
        pan: toNumber(property.Panpot, CENTER),
        mml: [lines.join('').replace(/\/\*.*?\*\//g, '')],
      };
    }),
  };
}

/** MakiMabi Sequence（.mms） */
function parseMakiMabi(sections: Section[]): MabiMmlScore {
  // 「infomation」と「auther」は、ファイル形式側のつづり
  const header = sections.find(({ name }) => name === 'infomation')?.values;
  return {
    title: header?.title ?? '',
    author: header?.auther ?? '',
    parts: sections
      .filter(({ values }) => 'ch0_mml' in values)
      .map(({ values }) => ({
        inst: mmsInstruments[toNumber(values.instrument, 0)] ?? 0,
        pan: toNumber(values.panpot, 0) + CENTER,
        mml: [values.ch0_mml, values.ch1_mml ?? '', values.ch2_mml ?? ''],
      })),
  };
}

/** MabiIcco（.mmi） */
function parseMabiIcco(sections: Section[]): MabiMmlScore {
  const score = sections.find(({ name }) => name === 'mml-score');
  if (!score) {
    throw new Error('Not MabiIcco File.');
  }

  // 同じキーがトラックの数だけ繰り返される
  const tracks: Record<string, string>[] = [];
  for (const line of score.lines) {
    const [, key, value] = line.match(/^([^=]+)=(.*)$/) ?? [];
    if (key === 'mml-track') {
      tracks.push({});
    }
    if (key) {
      Object.assign(tracks.at(-1) ?? {}, { [key]: value });
    }
  }

  const parts = tracks.flatMap(track => {
    const [melody = '', chord1 = '', chord2 = '', song = ''] = track[
      'mml-track'
    ]
      .replace(/^MML@|;\s*$/g, '')
      .split(',');
    const inst = toNumber(track.program, 0);
    const pan = toNumber(track.panpot, CENTER);
    const songProgram = toNumber(track.songProgram, -1);
    return [
      { inst, pan, mml: [melody, chord1, chord2] },
      { inst: songProgram < 0 ? inst : songProgram, pan, mml: [song] },
    ];
  });

  // テンポは「位置T値」の形で、MMLとは別に記録されている
  const tempo = score.values.tempo?.match(/T(\d+)/)?.[1];
  if (tempo && parts[0]) {
    parts[0].mml[0] = `t${tempo}${parts[0].mml[0]}`;
  }
  return {
    title: score.values.title ?? '',
    author: score.values.author ?? '',
    parts,
  };
}

/** メイプルストーリー2（.ms2mml）。楽器の情報は含まれない */
function parseMapleStory2(text: string): MabiMmlScore {
  const document = new DOMParser().parseFromString(text, 'text/xml');
  return {
    title: '',
    author: '',
    parts: Array.from(document.querySelectorAll('ms2 > *'), element => ({
      inst: 0,
      pan: CENTER,
      mml: [element.textContent?.trim() ?? ''],
    })),
  };
}

/**
 * MMLファイルを解析する
 *
 * @param filename ファイル名。拡張子で形式を判別する
 * @param buffer ファイルの中身
 */
export function parseMabiMml(
  filename: string,
  buffer: Uint8Array
): MabiMmlScore {
  const extension = filename.split('.').pop()?.toLowerCase();
  const text = decode(buffer);
  switch (extension) {
    case 'mml':
      return parse3Mle(parseSections(text));
    case 'mms':
      return parseMakiMabi(parseSections(text));
    case 'mmi':
      return parseMabiIcco(parseSections(text));
    case 'ms2mml':
      return parseMapleStory2(text);
    default:
      throw new Error(`FlMML cannot play .${extension} files.`);
  }
}
