import { useEffect, useRef, useState } from "react";

export type Track = {
  id: number;
  title: string;
  artist: string;
  album: string;
  url: string;
};

const repeatModes = ["off", "all", "one"] as const;

export function usePlayer() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [current, setCurrent] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [history, setHistory] = useState<Track[]>([]);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<(typeof repeatModes)[number]>("off");
  const [error, setError] = useState("");

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      if (!audio) return;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    };
  }, []);

  function playAudio(audio: HTMLAudioElement) {
    setError("");
    void audio.play().catch((problem: DOMException) => {
      if (problem.name !== "AbortError") {
        setError("Không phát được bài này. Hãy thử lại hoặc chọn bài khác.");
      }
    });
  }

  function start(track: Track) {
    const audio = audioRef.current;
    if (!audio) return;

    setCurrent(track);
    audio.src = track.url;
    playAudio(audio);
  }

  function togglePlayback() {
    const audio = audioRef.current;
    if (!audio || !current) return;

    if (audio.paused) playAudio(audio);
    else audio.pause();
  }

  function seek(seconds: number) {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration)) return;

    audio.currentTime = Math.min(seconds, audio.duration);
    return audio.currentTime;
  }

  function changeVolume(level: number) {
    const audio = audioRef.current;
    if (!audio) return;

    audio.volume = level;
    audio.muted = false;
  }

  function toggleMute() {
    const audio = audioRef.current;
    if (!audio) return;

    const silent = audio.muted || audio.volume === 0;
    if (audio.volume === 0) audio.volume = 0.5;
    audio.muted = !silent;
  }

  function cycleRepeat() {
    setRepeat((mode) => repeatModes[(repeatModes.indexOf(mode) + 1) % repeatModes.length]);
  }

  function playNow(track: Track) {
    if (current && current.id !== track.id) {
      setHistory([...history, current]);
    }
    start(track);
  }

  function playPlaylist(tracks: Track[], firstTrackId = tracks[0]?.id) {
    const firstIndex = tracks.findIndex((track) => track.id === firstTrackId);
    if (firstIndex === -1) return;

    const playlistIds = new Set(tracks.map((track) => track.id));
    const remaining = [...tracks.slice(firstIndex + 1), ...tracks.slice(0, firstIndex)];
    setQueue((queued) => [...remaining, ...queued.filter((track) => !playlistIds.has(track.id))]);
    playNow(tracks[firstIndex]);
  }

  function next() {
    const cycling = queue.length === 0 && repeat === "all" && current !== null;
    const choices = cycling ? [...history, current] : queue;
    if (!choices.length) return;

    const pick = shuffle ? Math.floor(Math.random() * choices.length) : 0;
    setQueue(choices.filter((_, index) => index !== pick));

    if (cycling) {
      setHistory([]);
    } else if (current) {
      setHistory([...history, current]);
    }

    start(choices[pick]);
  }

  function previous() {
    const last = history.at(-1);
    if (!last) return;

    setHistory(history.slice(0, -1));
    if (current) setQueue([current, ...queue]);
    start(last);
  }

  function enqueue(track: Track, first = false) {
    setQueue((items) => first ? [track, ...items] : [...items, track]);
  }

  function remove(index: number) {
    setQueue((items) => items.filter((_, position) => position !== index));
  }

  function move(index: number, step: -1 | 1) {
    setQueue((items) => {
      const destination = index + step;
      if (destination < 0 || destination >= items.length) return items;

      const ordered = [...items];
      const [track] = ordered.splice(index, 1);
      ordered.splice(destination, 0, track);
      return ordered;
    });
  }

  return {
    audioRef, current, queue, history, shuffle, setShuffle, repeat, cycleRepeat,
    error, playNow, playPlaylist, togglePlayback, seek, changeVolume, toggleMute, next, previous, enqueue, remove, move,
  };
}
