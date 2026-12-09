import { useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { Icon } from "./Icon";
import { TrackArtwork } from "./TrackArtwork";
import type { usePlayer } from "./usePlayer";
import "./PlayerToolbar.css";

const repeatLabels = { off: "Tắt", all: "Cả lượt phát", one: "Bài hiện tại" };

function formatTime(seconds: number) {
  const time = Math.floor(seconds);
  return `${Math.floor(time / 60)}:${String(time % 60).padStart(2, "0")}`;
}

function rangeFill(fraction: number): CSSProperties {
  return { "--range-fill": `${fraction * 100}%` } as CSSProperties;
}

export function PlayerToolbar({ player }: { player: ReturnType<typeof usePlayer> }) {
  const [playing, setPlaying] = useState(false);
  const [timeline, setTimeline] = useState({ elapsed: 0, duration: 0 });
  const [sound, setSound] = useState({ muted: false, volume: 1 });
  const { current, repeat } = player;
  const { elapsed, duration } = timeline;
  const muted = sound.muted || sound.volume === 0;
  const volume = muted ? 0 : sound.volume;

  function syncTimeline(audio: HTMLAudioElement) {
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    setTimeline({ elapsed: Math.min(audio.currentTime, duration), duration });
  }

  function seek(seconds: number) {
    const elapsed = player.seek(seconds);
    if (elapsed !== undefined) setTimeline((previous) => ({ ...previous, elapsed }));
  }

  return (
    <footer className="player-toolbar" aria-label="Trình phát nhạc">
      <div className="player-track">
        <TrackArtwork key={current?.id} trackId={current?.id} className="player-artwork" />
        <div className="player-track-text" aria-live="polite">
          <p className="player-title" title={current?.title}>{current?.title ?? "Chưa chọn bài hát"}</p>
          {current && <p className="player-artist" title={current.artist}>{current.artist}</p>}
        </div>
      </div>

      <div className="player-transport">
        <button type="button" className="player-button" aria-label="Bài trước" title="Bài trước"
          disabled={!player.history.length} onClick={player.previous}>
          <Icon name="previous" />
        </button>
        <button type="button" className="player-button player-play" aria-label={playing ? "Tạm dừng" : "Phát"}
          title={playing ? "Tạm dừng" : "Phát"} disabled={!current} onClick={player.togglePlayback}>
          <Icon name={playing ? "pause" : "play"} />
        </button>
        <button type="button" className="player-button" aria-label="Bài tiếp" title="Bài tiếp"
          disabled={!player.queue.length && !(current && repeat === "all")} onClick={player.next}>
          <Icon name="next" />
        </button>
      </div>

      <div className="player-timeline">
        <span aria-hidden="true">{formatTime(elapsed)}</span>
        <input type="range" className="player-range" min={0} max={duration || 1} step="any" value={elapsed}
          aria-label="Vị trí phát" aria-valuetext={`${formatTime(elapsed)} / ${formatTime(duration)}`}
          style={rangeFill(duration ? elapsed / duration : 0)} disabled={!duration}
          onChange={(event) => seek(event.currentTarget.valueAsNumber)} />
        <span aria-hidden="true">{formatTime(duration)}</span>
      </div>

      <div className="player-options">
        <div className="player-volume">
          <button type="button" className="player-button" aria-label={muted ? "Bật tiếng" : "Tắt tiếng"}
            title={muted ? "Bật tiếng" : "Tắt tiếng"} onClick={player.toggleMute}>
            <Icon name={muted ? "muted" : "sound"} />
          </button>
          <input type="range" className="player-range" min={0} max={1} step={0.01} value={volume}
            aria-label="Âm lượng" aria-valuetext={`${Math.round(volume * 100)}%`} style={rangeFill(volume)}
            onChange={(event) => player.changeVolume(event.currentTarget.valueAsNumber)} />
        </div>
        <button type="button" className="player-button" aria-label="Phát ngẫu nhiên" title="Phát ngẫu nhiên"
          aria-pressed={player.shuffle} onClick={() => player.setShuffle(!player.shuffle)}>
          <Icon name="shuffle" />
        </button>
        <button type="button" className="player-button" aria-label={`Lặp · ${repeatLabels[repeat]}`}
          title={`Lặp · ${repeatLabels[repeat]}`} aria-pressed={repeat !== "off"} onClick={player.cycleRepeat}>
          <Icon name="repeat" />
          {repeat === "one" && <span className="player-repeat-one" aria-hidden="true">1</span>}
        </button>
        <Link className="player-button" to="/now-playing" aria-label="Hàng đợi phát" title="Hàng đợi phát">
          <Icon name="queue" />
        </Link>
      </div>

      <audio ref={player.audioRef} preload="metadata" loop={repeat === "one"}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onTimeUpdate={(event) => syncTimeline(event.currentTarget)}
        onDurationChange={(event) => syncTimeline(event.currentTarget)}
        onEmptied={(event) => syncTimeline(event.currentTarget)}
        onVolumeChange={({ currentTarget: audio }) => setSound({ volume: audio.volume, muted: audio.muted })}
        onEnded={() => { setPlaying(false); player.next(); }} />
      {player.error && <p className="player-error" role="status">{player.error}</p>}
    </footer>
  );
}
