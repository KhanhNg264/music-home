import { Link } from "react-router-dom";
import { Icon } from "./Icon";
import { TrackArtwork } from "./TrackArtwork";
import type { useCollections } from "./useCollections";
import type { Track, usePlayer } from "./usePlayer";

function normalize(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").trim();
}

type LibraryProps = {
  songs: Track[];
  status: string;
  query: string;
  album: string;
  setAlbum: (album: string) => void;
  onAddToPlaylist: (track: Track) => void;
  player: ReturnType<typeof usePlayer>;
  saved: ReturnType<typeof useCollections>;
};

export function Library({ songs, status, query, album, setAlbum, onAddToPlaylist, player, saved }: LibraryProps) {
  const { collections, saving, setFavorite } = saved;
  const albums = [...new Set(songs.map((track) => track.album))].sort();
  const favoriteIds = new Set(collections?.favoriteIds);
  const featured = songs[0];
  const search = normalize(query);
  const visibleTracks = songs.filter((track) => {
    const matchesAlbum = !album || track.album === album;
    return matchesAlbum && normalize(`${track.title} ${track.artist} ${track.album}`).includes(search);
  });

  return (
    <>
      {!search && (
        <section className="library-hero" aria-labelledby="library-heading">
          <div className="hero-copy">
            <h1 id="library-heading">Thư viện nhạc<br />của bạn</h1>
            {featured && (
              <>
                <p><strong>{featured.title}</strong><span> / </span>{featured.artist}</p>
                <button className="button-primary hero-play" onClick={() => player.playNow(featured)}>
                  <Icon name="play" /> Phát ngay
                </button>
              </>
            )}
          </div>
        </section>
      )}

      <div className="library-grid">
        <section className="library-shelf" aria-labelledby="shelf-heading">
          <div className="shelf-header">
            <div>
              {search ? <h1 id="shelf-heading">Kết quả tìm kiếm</h1> : <h2 id="shelf-heading">Bài hát</h2>}
              {!status && <p className="shelf-count">{visibleTracks.length} bài hát</p>}
            </div>
            <div className="library-filters">
              <select aria-label="Lọc theo album" value={album} onChange={(event) => setAlbum(event.target.value)}>
                <option value="">Tất cả album</option>
                {albums.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </div>
          </div>

          {status && <p className="empty-state" role="status">{status}</p>}
          {!status && !visibleTracks.length && <p className="empty-state">Không tìm thấy bài hát phù hợp.</p>}

          <ul className="track-grid">
            {visibleTracks.map((track) => (
              <li key={track.id} className="track-card" data-current={player.current?.id === track.id || undefined}>
                <button className="track-cover-button" aria-label={`Phát ${track.title}`} onClick={() => player.playNow(track)}>
                  <TrackArtwork trackId={track.id} className="track-cover" />
                  <span className="track-play"><Icon name="play" /></span>
                </button>
                <div className="track-card-info">
                  <div className="track-card-copy">
                    <h3 title={track.title}>{track.title}</h3>
                    <p title={track.artist}>{track.artist}</p>
                  </div>
                  {collections && (
                    <button className="icon-button favorite-button" aria-label={`Yêu thích ${track.title}`} title="Yêu thích"
                      aria-pressed={favoriteIds.has(track.id)} disabled={saving}
                      onClick={() => void setFavorite(track.id, !favoriteIds.has(track.id))}>
                      <Icon name="heart" />
                    </button>
                  )}
                  <details name="track-actions" className="track-actions">
                    <summary className="icon-button" aria-label={`Tùy chọn cho ${track.title}`} title="Tùy chọn bài hát">
                      <Icon name="more" />
                    </summary>
                    <div className="track-menu" onClick={(event) => {
                      if (event.target instanceof HTMLButtonElement) {
                        const menu = event.currentTarget.parentElement;
                        menu?.removeAttribute("open");
                        menu?.querySelector("summary")?.focus();
                      }
                    }}>
                      <button onClick={() => player.enqueue(track, true)}>Phát tiếp theo</button>
                      <button onClick={() => player.enqueue(track)}>Thêm vào hàng đợi</button>
                      <button type="button" aria-haspopup="dialog" disabled={!collections || saving}
                        onClick={() => onAddToPlaylist(track)}>Thêm vào danh sách phát</button>
                    </div>
                  </details>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <aside className="queue-preview" aria-labelledby="queue-preview-heading">
          <div className="queue-preview-heading">
            <Icon name="queue" />
            <h2 id="queue-preview-heading">Hàng đợi</h2>
          </div>
          {player.queue.length ? (
            <ul className="queue-preview-list">
              {player.queue.slice(0, 3).map((track, index) => (
                <li key={`${track.id}-${index}`}>
                  <span className="queue-number">{index + 1}</span>
                  <span><strong>{track.title}</strong><small>{track.artist}</small></span>
                </li>
              ))}
            </ul>
          ) : <p>Hàng đợi đang trống.</p>}
          <Link className="queue-link" to="/now-playing">Xem hàng đợi <Icon name="arrow" /></Link>
        </aside>
      </div>
    </>
  );
}
