import { useEffect, useRef, useState } from "react";
import { apiFetch } from "./api";

export type Playlist = {
  id: number;
  name: string;
  trackIds: number[];
};

type Collections = {
  playlists: Playlist[];
  favoriteIds: number[];
};

export function useCollections() {
  const [collections, setCollections] = useState<Collections | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const writeInProgress = useRef(false);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await apiFetch("/api/collections", { signal: controller.signal });
        if (!response.ok) throw new Error("Could not load collections");
        const saved: Collections = await response.json();
        if (!controller.signal.aborted) setCollections(saved);
      } catch {
        if (!controller.signal.aborted) setError("Không tải được danh sách phát và bài hát yêu thích.");
      }
    }

    void load();
    return () => controller.abort();
  }, [loadAttempt]);

  function retryLoad() {
    setError("");
    setLoadAttempt((attempt) => attempt + 1);
  }

  async function save(path: string, options: RequestInit, reportError = true) {
    if (writeInProgress.current) return false;
    writeInProgress.current = true;
    setSaving(true);
    setError("");
    try {
      const response = await apiFetch(path, options);
      if (!response.ok) throw new Error("Could not save collections");
      const saved: Collections = await response.json();
      setCollections(saved);
      return true;
    } catch {
      if (reportError) setError("Không lưu được thay đổi. Hãy thử lại.");
      return false;
    } finally {
      writeInProgress.current = false;
      setSaving(false);
    }
  }

  function createPlaylist(name: string, trackId?: number) {
    return save("/api/playlists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, trackId }),
    }, false);
  }

  function setPlaylistTrack(playlistId: number, trackId: number, included: boolean) {
    return save(`/api/playlists/${playlistId}/tracks/${trackId}`, {
      method: included ? "PUT" : "DELETE",
    }, !included);
  }

  function deletePlaylist(playlistId: number) {
    return save(`/api/playlists/${playlistId}`, { method: "DELETE" }, false);
  }

  function setFavorite(trackId: number, favorite: boolean) {
    return save(`/api/favorites/${trackId}`, { method: favorite ? "PUT" : "DELETE" });
  }

  return { collections, saving, error, retryLoad, createPlaylist, setPlaylistTrack, deletePlaylist, setFavorite };
}
