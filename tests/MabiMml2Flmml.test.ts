import { describe, expect, it } from 'vite-plus/test';
import MabiMml2Flmml from '../src/MabiMml2Flmml';

describe('MabiMml2Flmml', () => {
  const converter = new MabiMml2Flmml([]);

  it.each([
    ['音程と長さはそのまま残す', 'l8cd+4.&', 'l8cd+4.&'],
    ['オクターブを1つ上げる', 'o4c', 'o5c'],
    ['不等号の向きを入れ替える', 'c>d<e', 'c<d>e'],
    ['同じオクターブの絶対音階', 'o4n48', 'o5C'],
    ['1つ上のオクターブの絶対音階', 'o4n61', 'o5<C+>'],
    ['1つ下のオクターブの絶対音階', 'o4n47', 'o5>B<'],
    ['離れたオクターブの絶対音階', 'o4n72', 'o5o7Co5'],
    ['空のMML', '', ''],
  ])('メロディ: %s', (_, mml, expected) => {
    expect(converter.flmml_track(mml, false)).toBe(expected);
  });

  it('ドラムは音程を無視して、長さだけを残す', () => {
    expect(converter.flmml_track('o4l8cd+4.>e&n40', true)).toBe('l8cc4.c&c');
  });

  it('空のパートは飛ばし、楽器の定義と演奏データを出力する', () => {
    const { mml } = new MabiMml2Flmml([
      { inst: 0, pan: 64, mml: ['', '', ''] },
      { inst: 66, pan: 32, mml: ['cd', 'e', 'f'] },
    ]);

    expect(mml).not.toContain('$track1');
    expect(mml).toContain('$track2 = @4 @N64');
    expect(mml).toContain('@P32');
    // メロディと和音1だけを使う
    expect(mml).toContain('$track2 ccc;');
  });
});
