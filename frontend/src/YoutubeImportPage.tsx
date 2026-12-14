import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "./Icon";
import type { Track } from "./usePlayer";
import type { useYoutubeImport } from "./useYoutubeImport";

export function YoutubeImportPage({ importer, onPlay }: {
  importer: ReturnType<typeof useYoutubeImport>;
  onPlay: (track: Track) => void;
}) {
  const [url, setUrl] = useState("");
  const { job, loading, submitting, working, error, submit } = importer;
  const result = job?.status === "completed" ? job.result : null;

  return (
    <div className="collection-page import-page">
      <h1>Nhập nhạc từ YouTube</h1>
      <form className="collection-panel import-form" aria-busy={working} onSubmit={(event) => {
        event.preventDefault();
        void submit(url).then((started) => {
          if (started) setUrl("");
        });
      }}>
        <label htmlFor="youtube-url">Liên kết video YouTube</label>
        <input id="youtube-url" name="url" type="url" placeholder="https://www.youtube.com/watch?v=…"
          value={url} maxLength={2048} required readOnly={working} onChange={(event) => setUrl(event.target.value)} />
        <button className="button-primary" type="submit" disabled={loading || working || !url.trim()}>
          <Icon name="download" /> {submitting ? "Đang gửi…" : "Chuyển sang MP3"}
        </button>
      </form>
      {error && <p className="app-notice" role="alert">{error}</p>}
      {job?.status === "queued" && <p className="empty-state" role="status">Đang chờ chuyển đổi…</p>}
      {job?.status === "running" && <p className="empty-state" role="status">Đang tải âm thanh và chuyển sang MP3…</p>}
      {job?.status === "failed" && !submitting && (
        <section className="collection-panel import-result">
          <p role="alert">{job.error}</p>
          <button className="button-secondary" type="button" onClick={() => void submit(`https://www.youtube.com/watch?v=${job.videoId}`)}>
            Thử lại
          </button>
        </section>
      )}
      {result && !submitting && (
        <section className="collection-panel import-result" aria-labelledby="imported-track">
          <p role="status">{result.alreadyExists ? "Bài hát đã có trong thư viện." : "Đã lưu MP3 vào thư viện."}</p>
          <h2 id="imported-track">{result.track.title}</h2>
          <div className="import-actions">
            <button className="button-primary" type="button" onClick={() => onPlay(result.track)}>
              <Icon name="play" /> Phát ngay
            </button>
            <Link className="button-secondary" to="/">Mở thư viện</Link>
          </div>
        </section>
      )}
    </div>
  );
}
