import SMF from '@logue/smfplayer';
import type { Engine, EngineStatus, SongInfo } from './engine';

/** 音源の読み込み状況の通知先 */
export interface SoundfontHandlers {
  onProgress(received: number, total: number): void;
  onError(message: string): void;
  onReady(): void;
}

/** smfplayer.jsで解析し、WebMidiLinkの先にあるsf2synth.jsで鳴らす音源 */
export class SmfEngine implements Engine {
  readonly isRealtime = true;
  readonly ready: Promise<void>;
  readonly #player: InstanceType<typeof SMF.Player>;

  /**
   * @param wmlUrl WebMidiLinkのURL
   * @param handlers 音源の読み込み状況の通知先
   */
  constructor(wmlUrl: string, handlers: SoundfontHandlers) {
    // オリジンを省略（'*'）すると、smfplayer.js側でWMLからのメッセージが全て拒否される
    this.#player = new SMF.Player(
      '#wml',
      new URL(wmlUrl, window.location.href).origin
    );
    this.ready = new Promise<void>(resolve => {
      window.addEventListener(
        'message',
        ({ data, source }: MessageEvent<unknown>) => {
          if (source !== this.#player.getWebMidiLink()?.contentWindow) {
            return;
          }
          if (typeof data !== 'string') {
            return;
          }
          const [, command, ...args] = data.split(',');
          if (command === 'progress') {
            handlers.onProgress(Number(args[0]), Number(args[1]));
          } else if (command === 'error') {
            handlers.onError(args.join(','));
          } else if (data === 'link,ready') {
            handlers.onReady();
            // シンセサイザーの表示後の高さに、smfplayer.js側でIFRAMEを合わせる
            window.dispatchEvent(new Event('resize'));
            resolve();
          }
        }
      );
    });
    this.#player.setWebMidiLink(wmlUrl);
  }

  load(filename: string, buffer: Uint8Array): SongInfo {
    const player = this.#player;
    this.pause();
    player.sendAllSoundOff();
    player.sendGmReset();

    switch (filename.split('.').pop()?.toLowerCase()) {
      case 'midi':
      case 'mid':
        // Load MIDI file
        player.loadMidiFile(buffer);
        break;
      case 'mld':
        // Load Polyphonic Ringtone File
        player.loadMldFile(buffer);
        break;
      case 'ms2mml':
        // Load Maple Story 2 MML File
        player.loadMs2MmlFile(buffer);
        break;
      case 'mms':
        // Load MakiMabi Sequence MML File
        player.loadMakiMabiSequenceFile(buffer);
        break;
      case 'mml':
        // Load 3MLE MML File
        player.load3MleFile(buffer);
        break;
      case 'mmi':
        // Load Mabicco MML File
        player.loadMabiIccoFile(buffer);
        break;
    }
    return {
      title: player.getSequenceName() ?? '',
      copyright: player.getCopyright() ?? '',
    };
  }

  play(): void {
    this.#player.play();
  }

  pause(): void {
    this.#player.stop();
    // 予約済みのイベントが残っていると、すぐ再開したときに二重に再生される
    window.clearTimeout(this.#player.timer);
    this.#player.resume = 0;
  }

  stop(): void {
    this.pause();
    this.#player.setPosition(0);
    this.#player.time = 0;
  }

  panic(): void {
    this.#player.sendAllSoundOff();
  }

  setVolume(volume: number): void {
    this.#player.setMasterVolume(Math.round((volume / 100) * 16383));
  }

  setTempoRate(rate: number): void {
    this.#player.setTempoRate(rate);
  }

  getStatus(): EngineStatus {
    const player = this.#player;
    const position = player.getPosition();
    const length = player.getLength();
    return {
      progress: length ? Math.floor((position / length) * 100) : 0,
      time: player.getTime(),
      totalTime: player.getTotalTime(),
      tempo: player.getTempo(),
      textEvent: player.getTextEvent() ?? '',
      lyrics: player.getLyrics() ?? '',
      isEnded: player.pause && length > 0 && position >= length,
    };
  }
}
