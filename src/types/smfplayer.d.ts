/**
 * smfplayer.js（0.8.0）には型定義が含まれないため、使用する範囲を宣言する
 *
 * @see https://github.com/logue/smfplayer.js
 */
declare module '@logue/smfplayer' {
  class Player {
    /**
     * @param target WebMidiLinkを挿入する要素のセレクタ
     * @param targetOrigin WebMidiLinkのオリジン
     */
    constructor(target?: string, targetOrigin?: string);

    /** 停止中か */
    pause: boolean;
    /** 再開時の待ち時間（ミリ秒） */
    resume: number;
    /** 現在位置のTick */
    time: number;
    /** 次のイベントを予約しているタイマーのID */
    timer: number;

    play(): void;
    stop(): void;

    loadMidiFile(buffer: Uint8Array): void;
    loadMldFile(buffer: Uint8Array): void;
    loadMs2MmlFile(buffer: Uint8Array): void;
    loadMakiMabiSequenceFile(buffer: Uint8Array): void;
    load3MleFile(buffer: Uint8Array): void;
    loadMabiIccoFile(buffer: Uint8Array): void;

    getWebMidiLink(): HTMLIFrameElement | null;
    setWebMidiLink(port?: string): void;
    setMasterVolume(volume: number): void;
    setTempoRate(tempo: number): void;

    getSequenceName(): string | null;
    getCopyright(): string | null;
    getLyrics(): string | null;
    getTextEvent(): string | null;
    getPosition(): number;
    setPosition(pos: number): void;
    getLength(): number;
    getTempo(): number;
    getTime(): string;
    getTotalTime(): string;

    sendGmReset(lv?: boolean): void;
    sendAllSoundOff(): void;
  }

  const SMF: { Player: typeof Player };
  export default SMF;
}
