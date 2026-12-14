import { useEffect, useRef, useState, type MouseEvent } from "react";
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AccountSession } from "./AccountSession";
import { AdminAccounts } from "./AdminAccounts";
import { apiFetch, type Account } from "./api";
import { Icon } from "./Icon";
import { DeletePlaylistDialog } from "./DeletePlaylistDialog";
import { Library } from "./Library";
import { PlayerToolbar } from "./PlayerToolbar";
import { PlaylistDialog } from "./PlaylistDialog";
import { TrackArtwork } from "./TrackArtwork";
import { YoutubeImportPage } from "./YoutubeImportPage";
import { useCollections, type Playlist } from "./useCollections";
import { usePlayer, type Track } from "./usePlayer";
import { useYoutubeImport } from "./useYoutubeImport";
import "./App.css";

const navigation = [
  { to: "/", icon: "home", label: "Thư viện" },
  { to: "/playlists", icon: "library", label: "Danh sách phát" },
  { to: "/favorites", icon: "heart", label: "Yêu thích" },
  { to: "/now-playing", icon: "queue", label: "Đang phát" },
  { to: "/import", icon: "download", label: "Nhập nhạc" },
] as const;

function Sidebar({ onCreatePlaylist, canCreate, isAdmin }: {
  onCreatePlaylist: (event: MouseEvent<HTMLButtonElement>) => void;
  canCreate: boolean;
  isAdmin: boolean;
}) {
  return (
    <aside className="sidebar">
      <div className="sidebar-inner">
        <Link className="wordmark" to="/" aria-label="Music Home, thư viện">
          <span className="brand-mark"><Icon name="record" /></span>
          Music Home
        </Link>
        <nav className="main-navigation" aria-label="Điều hướng chính">
          {navigation.map(({ to, icon, label }) => (
            <NavLink key={to} to={to} end={to === "/"}>
              <Icon name={icon} /><span>{label}</span>
            </NavLink>
          ))}
        </nav>
        {isAdmin && <NavLink className="admin-link" to="/admin"><Icon name="user" /> Quản lý tài khoản</NavLink>}
        <button className="sidebar-create" type="button" aria-label="Tạo danh sách phát" aria-haspopup="dialog"
          disabled={!canCreate} onClick={onCreatePlaylist}>
          <Icon name="plus" /><span>Tạo danh sách phát</span>
        </button>
      </div>
    </aside>
  );
}

type SavedTracksProps = {
  trackIds: number[];
  tracksById: Map<number, Track>;
  onPlay: (track: Track) => void;
  onRemove: (trackId: number) => void;
  removeLabel: string;
  saving: boolean;
};

function SavedTracks({ trackIds, tracksById, onPlay, onRemove, removeLabel, saving }: SavedTracksProps) {
  return (
    <ol className="song-list">
      {trackIds.map((id) => {
        const track = tracksById.get(id);
        return (
          <li key={id} className="song-row">
            {track ? (
              <button className="song-play" onClick={() => onPlay(track)}>
                <TrackArtwork trackId={id} className="song-thumbnail" />
                <span><strong>{track.title}</strong><small>{track.artist}</small></span>
                <Icon name="play" />
              </button>
            ) : <span className="missing-song">Bài hát không có trong thư viện</span>}
            <button className="button-secondary" disabled={saving} onClick={() => onRemove(id)}>{removeLabel}</button>
          </li>
        );
      })}
    </ol>
  );
}

function MusicApp({ account, onSignOut, onSessionEnded }: {
  account: Account;
  onSignOut: () => Promise<void>;
  onSessionEnded: () => void;
}) {
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [libraryRevision, setLibraryRevision] = useState(0);
  const importer = useYoutubeImport(() => setLibraryRevision((revision) => revision + 1));
  const [album, setAlbum] = useState("");
  const [status, setStatus] = useState("Đang tải thư viện…");
  const [playlistRequest, setPlaylistRequest] = useState<{ track?: Track } | null>(null);
  const [playlistToDelete, setPlaylistToDelete] = useState<Playlist | null>(null);
  const [playlistNotice, setPlaylistNotice] = useState("");
  const playlistsHeading = useRef<HTMLHeadingElement>(null);
  const [query, setQuery] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const player = usePlayer();
  const saved = useCollections();
  const { collections, saving, error, retryLoad, setPlaylistTrack, deletePlaylist, setFavorite } = saved;
  const { pathname } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const controller = new AbortController();

    async function loadTracks() {
      try {
        const response = await apiFetch("/api/tracks", { signal: controller.signal });
        if (!response.ok) throw new Error("Không tải được thư viện");

        const songs: Track[] = await response.json();
        if (controller.signal.aborted) return;
        setTracks(songs);
        setStatus(songs.length ? "" : "Thư viện chưa có bài hát.");
      } catch {
        if (!controller.signal.aborted) setStatus("Không tải được thư viện. Hãy kiểm tra FastAPI.");
      }
    }

    void loadTracks();
    return () => controller.abort();
  }, [libraryRevision]);

  useEffect(() => {
    if (!playlistNotice) return;
    const timeout = window.setTimeout(() => setPlaylistNotice(""), 4500);
    return () => window.clearTimeout(timeout);
  }, [playlistNotice]);

  const songs = tracks ?? [];
  const tracksById = new Map(songs.map((track) => [track.id, track]));
  const canCreatePlaylist = Boolean(collections) && !saving;

  function openPlaylistDialog(event: MouseEvent<HTMLButtonElement>) {
    event.currentTarget.focus();
    setPlaylistRequest({});
  }

  function addTrackToPlaylist(track: Track) {
    setPlaylistNotice("");
    setPlaylistRequest({ track });
  }

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError("");
    try {
      await onSignOut();
    } catch {
      setSignOutError("Không đăng xuất được. Hãy thử lại.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="app-shell">
      <Sidebar onCreatePlaylist={openPlaylistDialog} canCreate={canCreatePlaylist} isAdmin={account.role === "admin"} />
      <div className="workspace">
        <header className="workspace-header">
          <form className="search-box" role="search" onSubmit={(event) => {
            event.preventDefault();
            if (pathname !== "/") void navigate("/");
          }}>
            <Icon name="search" />
            <input type="search" value={query} aria-label="Tìm nhạc" placeholder="Tìm bài hát, nghệ sĩ hoặc album"
              onChange={(event) => {
                setQuery(event.target.value);
                if (pathname !== "/") void navigate("/");
              }} />
          </form>
          <div className="account-controls">
            <span title={account.username}>{account.username}</span>
            <button className="button-secondary" type="button" disabled={signingOut} onClick={() => void signOut()}>
              {signingOut ? "Đang đăng xuất…" : "Đăng xuất"}
            </button>
          </div>
        </header>

        <main className="workspace-main">
          <div className="playlist-notice" role="status">{playlistNotice}</div>
          {signOutError && <p className="app-notice" role="alert">{signOutError}</p>}
          {error && (
            <div className="app-notice" role="alert">
              <p>{error}</p>
              {!collections && <button className="button-secondary" onClick={retryLoad}>Thử lại</button>}
            </div>
          )}
          <Routes>
            <Route path="/login" element={<Navigate to="/" replace />} />
            <Route path="/admin" element={account.role === "admin"
              ? <AdminAccounts currentAccount={account} onSessionEnded={onSessionEnded} />
              : <div className="collection-page">
                <h1>Quản lý tài khoản</h1>
                <p className="app-notice" role="alert">Bạn cần quyền quản trị viên.</p>
                <p className="empty-state"><Link to="/">Về thư viện</Link></p>
              </div>} />
            <Route path="/" element={<Library
              songs={songs} status={status} query={query} album={album} setAlbum={setAlbum}
              onAddToPlaylist={addTrackToPlaylist}
              player={player} saved={saved} />} />
            <Route path="/import" element={<YoutubeImportPage
              importer={importer} onPlay={player.playNow} />} />
            <Route path="/playlists" element={
              <div className="collection-page">
                <div className="collection-heading">
                  <h1 ref={playlistsHeading} tabIndex={-1}>Danh sách phát</h1>
                  <button className="button-primary" type="button" aria-haspopup="dialog"
                    disabled={!canCreatePlaylist} onClick={openPlaylistDialog}>
                    <Icon name="plus" /> Tạo danh sách phát
                  </button>
                </div>
                {collections ? (
                  <>
                    {collections.playlists.length === 0 && <p className="empty-state">Bạn chưa tạo danh sách phát nào.</p>}
                    {collections.playlists.map((playlist) => {
                      const playableTracks = playlist.trackIds.flatMap((id) => tracksById.get(id) ?? []);
                      return (
                        <section className="collection-panel" key={playlist.id}>
                          <div className="playlist-panel-heading">
                            <h2>{playlist.name}</h2>
                            <div className="playlist-panel-actions">
                              <button className="button-primary" type="button" disabled={!playableTracks.length}
                                aria-label={`Phát danh sách ${playlist.name}`} onClick={() => player.playPlaylist(playableTracks)}>
                                <Icon name="play" /> Phát danh sách
                              </button>
                              <button className="button-secondary" type="button" disabled={saving} aria-haspopup="dialog"
                                aria-label={`Xóa danh sách ${playlist.name}`} onClick={(event) => {
                                  event.currentTarget.focus();
                                  setPlaylistNotice("");
                                  setPlaylistToDelete(playlist);
                                }}>
                                Xóa danh sách
                              </button>
                            </div>
                          </div>
                          {playlist.trackIds.length === 0 ? (
                            <p className="empty-state">Thêm bài hát từ <Link to="/">thư viện</Link>.</p>
                          ) : tracks ? (
                            <SavedTracks trackIds={playlist.trackIds} tracksById={tracksById}
                              onPlay={(track) => player.playPlaylist(playableTracks, track.id)}
                              onRemove={(id) => void setPlaylistTrack(playlist.id, id, false)}
                              removeLabel="Xóa khỏi danh sách" saving={saving} />
                          ) : <p className="empty-state" role="status">{status}</p>}
                        </section>
                      );
                    })}
                  </>
                ) : !error && <p className="empty-state" role="status">Đang tải danh sách phát…</p>}
              </div>
            } />
            <Route path="/favorites" element={
              <div className="collection-page">
                <h1>Bài hát yêu thích</h1>
                {collections ? (
                  collections.favoriteIds.length === 0 ? (
                    <p className="empty-state">Bạn chưa có bài hát yêu thích.</p>
                  ) : tracks ? (
                    <SavedTracks trackIds={collections.favoriteIds} tracksById={tracksById} onPlay={player.playNow}
                      onRemove={(id) => void setFavorite(id, false)} removeLabel="Bỏ yêu thích" saving={saving} />
                  ) : <p className="empty-state" role="status">{status}</p>
                ) : !error && <p className="empty-state" role="status">Đang tải bài hát yêu thích…</p>}
              </div>
            } />
            <Route path="/now-playing" element={
              <div className="collection-page">
                <h1>Đang phát</h1>
                {player.current ? (
                  <div className="now-playing-card">
                    <TrackArtwork key={player.current.id} trackId={player.current.id} className="now-playing-artwork" />
                    <div><h2>{player.current.title}</h2><p>{player.current.artist}</p></div>
                  </div>
                ) : <p className="empty-state">Chưa chọn bài hát. <Link to="/">Mở thư viện</Link></p>}
                <section className="collection-panel">
                  <h2>Hàng đợi</h2>
                  {!player.queue.length && <p className="empty-state">Hàng đợi đang trống.</p>}
                  <ol className="song-list">
                    {player.queue.map((track, index) => (
                      <li className="song-row" key={track.id + "-" + index}>
                        <span className="queue-song">
                          <TrackArtwork trackId={track.id} className="song-thumbnail" />
                          <span><strong>{track.title}</strong><small>{track.artist}</small></span>
                        </span>
                        <div className="song-row-actions">
                          <button className="button-secondary" disabled={index === 0} onClick={() => player.move(index, -1)}>Lên</button>
                          <button className="button-secondary" disabled={index === player.queue.length - 1}
                            onClick={() => player.move(index, 1)}>Xuống</button>
                          <button className="button-secondary" onClick={() => player.remove(index)}>Xóa</button>
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
              </div>
            } />
          </Routes>
        </main>
      </div>
      <PlayerToolbar player={player} />
      {playlistToDelete && (
        <DeletePlaylistDialog name={playlistToDelete.name} saving={saving}
          onDelete={() => deletePlaylist(playlistToDelete.id)} onDismiss={() => setPlaylistToDelete(null)}
          onDeleted={() => {
            setPlaylistNotice(`Đã xóa danh sách phát “${playlistToDelete.name}”.`);
            playlistsHeading.current?.focus();
          }} />
      )}
      {playlistRequest && (
        <PlaylistDialog track={playlistRequest.track} saved={saved} onDismiss={() => setPlaylistRequest(null)}
          onSaved={(name) => {
            if (playlistRequest.track) setPlaylistNotice(`Đã thêm bài hát vào ${name}.`);
            else if (pathname !== "/playlists") void navigate("/playlists");
          }} />
      )}
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AccountSession>
        {(account, signOut, clearSession) => <MusicApp key={account.id} account={account} onSignOut={signOut} onSessionEnded={clearSession} />}
      </AccountSession>
    </BrowserRouter>
  );
}
