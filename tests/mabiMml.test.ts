import { describe, expect, it } from 'vite-plus/test';
import { parseMabiMml } from '../src/mabiMml';

const parse = (filename: string, lines: string[]) =>
  parseMabiMml(filename, new TextEncoder().encode(lines.join('\r\n')));

describe('parseMabiMml', () => {
  it('3MLE: 空のチャンネルがあっても、以降のチャンネルを読み込む', () => {
    const score = parse('song.mml', [
      '[Settings]',
      'Title=Song',
      'Source=Composer',
      '[ChannelProperty1]',
      'Patch=66',
      'Panpot=32',
      '[Channel1]',
      'cde/* comment */',
      'cde',
      '[Channel2]',
      '[Channel3]',
      'g',
      '[3MLE EXTENSION]',
      'd=abc',
    ]);
    expect(score).toEqual({
      title: 'Song',
      author: 'Composer',
      parts: [
        { inst: 66, pan: 32, mml: ['cdecde'] },
        { inst: 0, pan: 64, mml: [''] },
        { inst: 0, pan: 64, mml: ['g'] },
      ],
    });
  });

  it('Shift_JISの曲名を読み込む', () => {
    // 「曲」のShift_JIS
    const title = [0x8b, 0xc8];
    const ascii = (text: string) => Array.from(new TextEncoder().encode(text));
    const { title: actual } = parseMabiMml(
      'song.mml',
      Uint8Array.from([...ascii('[Settings]\nTitle='), ...title, 0x0a])
    );
    expect(actual).toBe('曲');
  });

  it('MakiMabi Sequence: 楽器番号とパンポットを変換する', () => {
    const score = parse('song.mms', [
      '[mms-file]',
      '[infomation]',
      'title=Song',
      'auther=Composer',
      '[part0]',
      'instrument=18',
      'panpot=-32',
      'ch0_mml=c',
      'ch1_mml=d',
      'ch2_mml=e',
    ]);
    expect(score).toEqual({
      title: 'Song',
      author: 'Composer',
      parts: [{ inst: 65, pan: 32, mml: ['c', 'd', 'e'] }],
    });
  });

  it('MabiIcco: 複数のトラックと、歌とテンポを読み込む', () => {
    const { parts } = parse('song.mmi', [
      '[mml-score]',
      'title=Song',
      'tempo=0T150',
      'mml-track=MML@c,d,e,f;',
      'program=5',
      'songProgram=110',
      'panpot=70',
      'mml-track=MML@g,,,;',
      'program=66',
      'songProgram=-1',
      'panpot=64',
    ]);
    expect(parts).toEqual([
      { inst: 5, pan: 70, mml: ['t150c', 'd', 'e'] },
      { inst: 110, pan: 70, mml: ['f'] },
      { inst: 66, pan: 64, mml: ['g', '', ''] },
      { inst: 66, pan: 64, mml: [''] },
    ]);
  });

  it('メイプルストーリー2: 声部ごとに分ける', () => {
    const { parts } = parse('song.ms2mml', [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<ms2><melody>cde</melody><chord index="1">g</chord></ms2>',
    ]);
    expect(parts.map(({ mml }) => mml)).toEqual([['cde'], ['g']]);
  });

  it('MML以外は再生できない', () => {
    expect(() => parse('song.mid', [])).toThrow('.mid');
  });
});
