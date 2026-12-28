/** 曲の情報 */
export interface SongInfo {
  title: string;
  copyright: string;
}

/** 再生状況 */
export interface EngineStatus {
  /** 再生した割合（0～100） */
  progress: number;
  time: string;
  totalTime: string;
  /** 現在のテンポ（取得できない音源では省略） */
  tempo?: number;
  textEvent: string;
  lyrics: string;
  /** 最後まで再生したか */
  isEnded: boolean;
}

/** 曲を読み込んで鳴らす音源 */
export interface Engine {
  /** 演奏できる状態になったら解決される */
  readonly ready: Promise<void>;
  /** 演奏中のテンポ変更と、全ての音の停止に対応しているか */
  readonly isRealtime: boolean;

  /** 曲を読み込む。演奏中の曲は止まる */
  load(filename: string, buffer: Uint8Array): SongInfo;
  /** 再生または再開する */
  play(): void;
  pause(): void;
  /** 停止して先頭に戻す */
  stop(): void;
  /** 鳴り続けている音を止める */
  panic(): void;
  /** @param volume 音量（0～100） */
  setVolume(volume: number): void;
  /** @param rate テンポの倍率 */
  setTempoRate(rate: number): void;
  getStatus(): EngineStatus;
}
