import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "./Icon";
import type { Track } from "./usePlayer";

type ImportResult = { track: Track; alreadyExists: boolean };

export function YoutubeImportPage({ onImported, onPlay }: { onImported: () => void; onPlay: (track: Track) => void }) {
  const [url, setUrl] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);

  async function convert() {
    if (working || !url.trim()) return;
    setWorking(true);
    setResult(null);
    setError("");
    try {
      const response = await fetch("/api/imports/youtube", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });
      if (!response.ok) {
        const problem: { detail?: unknown } = await response.json();
        setError(typeof problem.detail === "string" ? problem.detail : "Hãy kiểm tra liên kết YouTube.");
        return;
      }

      const imported: ImportResult = await response.json();
      setResult(imported);
      setUrl("");
      onImported();
    } catch {
      setError("Không kết nối được với bộ chuyển đổi. Hãy thử lại.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="collection-page import-page">
      <h1>Nhập nhạc từ YouTube</h1>
      <form className="collection-panel import-form" aria-busy={working} onSubmit={(event) => {
        event.preventDefault();
        void convert();
      }}>
        <label htmlFor="youtube-url">Liên kết video YouTube</label>
        <input id="youtube-url" name="url" type="url" placeholder="https://www.youtube.com/watch?v=…"
          value={url} maxLength={2048} required readOnly={working} onChange={(event) => setUrl(event.target.value)} />
        <button className="button-primary" type="submit" disabled={working || !url.trim()}>
          <Icon name="download" /> {working ? "Đang chuyển đổi…" : "Chuyển sang MP3"}
        </button>
      </form>
      {error && <p className="app-notice" role="alert">{error}</p>}
      {working && <p className="empty-state" role="status">Đang tải âm thanh và chuyển sang MP3…</p>}
      {result && (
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
