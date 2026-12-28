import { FlMML } from 'flmml-on-html5';
import workerURL from 'flmml-on-html5/dist/flmml-on-html5.worker.js?url';
import { parseMabiMml } from '../mabiMml';
import MabiMml2Flmml from '../MabiMml2Flmml';
import type { Engine, EngineStatus, SongInfo } from './engine';

/** 音量の上限。パート数の多い曲では、合計が最大値の約2.5倍になり音割れする */
const MAX_GAIN = 0.4;

/** FLMMLに変換し、flmml-on-html5で鳴らす音源。サウンドフォントは使わない */
export class FlmmlEngine implements Engine {
  readonly isRealtime = false;
  readonly ready = Promise.resolve();
  readonly #flmml = new FlMML({ workerURL });
  #mml = '';
  /** 再生中か（compilecompleteとの行き違いの検出にも使用） */
  #isPlaying = false;
  #isEnded = false;

  constructor() {
    this.#flmml.addEventListener('compilecomplete', () => {
      // 演奏の準備中に停止した場合、準備が終わると鳴り始めてしまう
      if (!this.#isPlaying) {
        this.#flmml.stop();
      }
    });
    this.#flmml.addEventListener('complete', () => {
      this.#isEnded = this.#isPlaying;
    });
  }

  load(filename: string, buffer: Uint8Array): SongInfo {
    this.stop();
    const { title, author, parts } = parseMabiMml(filename, buffer);
    this.#mml = new MabiMml2Flmml(parts).mml;
    return { title, copyright: author };
  }

  play(): void {
    this.#isPlaying = true;
    this.#isEnded = false;
    this.#flmml.play(this.#mml);
  }

  pause(): void {
    this.#isPlaying = false;
    this.#flmml.pause();
  }

  stop(): void {
    this.#isPlaying = false;
    this.#isEnded = false;
    this.#flmml.stop();
  }

  panic(): void {
    // 音が鳴り続けることはない
  }

  setVolume(volume: number): void {
    this.#flmml.setMasterVolume((volume / 100) * 127 * MAX_GAIN);
  }

  setTempoRate(): void {
    // テンポはMMLに含まれるため、演奏中は変更できない
  }

  getStatus(): EngineStatus {
    const total = this.#flmml.getTotalMSec();
    const now = this.#isEnded ? total : this.#flmml.getNowMSec();
    return {
      progress: total ? Math.min(100, Math.floor((now / total) * 100)) : 0,
      time: this.#flmml.getNowTimeStr(),
      totalTime: this.#flmml.getTotalTimeStr(),
      textEvent: '',
      lyrics: '',
      isEnded: this.#isEnded,
    };
  }
}
