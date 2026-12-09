import { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import type { useCollections } from "./useCollections";
import type { Track } from "./usePlayer";

type PlaylistDialogProps = {
  track?: Track;
  saved: ReturnType<typeof useCollections>;
  onDismiss: () => void;
  onSaved: (name: string) => void;
};

export function PlaylistDialog({ track, saved, onDismiss, onSaved }: PlaylistDialogProps) {
  const { collections, saving, createPlaylist, setPlaylistTrack } = saved;
  const [creating, setCreating] = useState(!track);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const playlists = collections?.playlists ?? [];
  const trimmedName = name.trim();

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useLayoutEffect(() => {
    if (creating) nameRef.current?.focus();
    else titleRef.current?.focus();
  }, [creating]);

  function close() {
    dialogRef.current?.close();
    onDismiss();
  }

  function changeView(next: boolean) {
    setError("");
    setCreating(next);
  }

  async function savePlaylist(playlistName: string, save: () => Promise<boolean>) {
    if (saving) return;
    setError("");
    if (await save()) {
      close();
      onSaved(playlistName);
    } else {
      setError("Không lưu được danh sách phát. Hãy thử lại.");
    }
  }

  return (
    <dialog ref={dialogRef} className="playlist-dialog" aria-labelledby="playlist-dialog-title"
      aria-describedby={track ? "playlist-dialog-track" : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) close();
      }}>
      <h2 id="playlist-dialog-title" ref={titleRef} tabIndex={-1}>
        {creating ? "Tạo danh sách phát" : "Thêm vào danh sách phát"}
      </h2>
      {track && <p id="playlist-dialog-track" className="playlist-dialog-track">{track.title}</p>}

      {creating ? (
        <form className="playlist-form" onSubmit={(event) => {
          event.preventDefault();
          if (trimmedName) void savePlaylist(trimmedName, () => createPlaylist(trimmedName, track?.id));
        }}>
          <label htmlFor="playlist-name">Tên danh sách phát</label>
          <input ref={nameRef} id="playlist-name" required value={name} readOnly={saving}
            onChange={(event) => setName(event.target.value)} />
          {error && <p className="playlist-error" role="alert">{error}</p>}
          <div className="playlist-dialog-actions">
            {track ? (
              <button className="button-secondary" type="button" disabled={saving} onClick={() => changeView(false)}>
                Quay lại
              </button>
            ) : (
              <button className="button-secondary" type="button" disabled={saving} onClick={close}>Hủy</button>
            )}
            <button className="button-primary" type="submit" disabled={saving || !trimmedName}>
              {saving ? "Đang tạo…" : track ? "Tạo và thêm" : "Tạo danh sách"}
            </button>
          </div>
        </form>
      ) : track && (
        <>
          {playlists.length ? (
            <ul className="playlist-choices">
              {playlists.map((playlist) => {
                const containsTrack = playlist.trackIds.includes(track.id);
                return (
                  <li key={playlist.id}>
                    <button className="button-secondary playlist-choice" type="button" disabled={saving || containsTrack}
                      onClick={() => void savePlaylist(playlist.name, () => setPlaylistTrack(playlist.id, track.id, true))}>
                      <span>{playlist.name}</span>
                      {containsTrack && <small>Đã thêm</small>}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : <p className="empty-state">Bạn chưa có danh sách phát.</p>}
          {error && <p className="playlist-error" role="alert">{error}</p>}
          <div className="playlist-dialog-actions">
            <button className="button-secondary" type="button" disabled={saving} onClick={close}>Hủy</button>
            <button className="button-primary" type="button" disabled={saving} onClick={() => changeView(true)}>
              <Icon name="plus" /> Tạo danh sách mới
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
