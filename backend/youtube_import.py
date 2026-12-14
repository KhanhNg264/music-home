import logging
import re
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlsplit


log = logging.getLogger(__name__)
YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"}
SHORT_HOSTS = {"youtu.be", "www.youtu.be"}
VIDEO_ID = re.compile(r"[A-Za-z0-9_-]{11}")


class ConversionError(Exception):
    pass


class ConverterUnavailable(Exception):
    pass


def youtube_video_id(url: str) -> str:
    try:
        parts = urlsplit(url.strip())
    except ValueError:
        raise ValueError("Dán liên kết đến một video YouTube.") from None

    video_id = ""
    host = parts.netloc.lower()
    path_parts = parts.path.strip("/").split("/")
    if parts.scheme in {"http", "https"}:
        if host in SHORT_HOSTS and len(path_parts) == 1:
            video_id = path_parts[0]
        elif host in YOUTUBE_HOSTS:
            if parts.path == "/watch":
                video_id = parse_qs(parts.query).get("v", [""])[0]
            elif len(path_parts) == 2 and path_parts[0] in {"shorts", "live", "embed"}:
                video_id = path_parts[1]

    if not VIDEO_ID.fullmatch(video_id):
        raise ValueError("Dán liên kết đến một video YouTube.")
    return video_id


def ffmpeg_directory() -> Path:
    ffmpeg = shutil.which("ffmpeg")
    ffprobe = shutil.which("ffprobe")
    if ffmpeg and ffprobe and Path(ffmpeg).parent == Path(ffprobe).parent:
        return Path(ffmpeg).parent

    raise ConverterUnavailable("Cần cài FFmpeg và FFprobe để chuyển đổi sang MP3.")


def import_youtube(video_id: str, music_dir: Path) -> tuple[Path, bool]:
    suffix = f" [{video_id}].mp3"
    for path in music_dir.iterdir():
        if path.name.endswith(suffix) and path.is_file():
            return path, True

    try:
        from yt_dlp import YoutubeDL
        from yt_dlp.utils import DownloadError, match_filter_func
    except ImportError as error:
        raise ConverterUnavailable("Cần cài yt-dlp trong môi trường Python của backend.") from error

    ffmpeg = ffmpeg_directory()
    url = f"https://www.youtube.com/watch?v={video_id}"
    # Stage beside music/ on the same data mount, outside the /audio tree.
    with TemporaryDirectory(prefix=".youtube-", dir=music_dir.parent) as temporary:
        staging = Path(temporary)
        options = {
            "format": "bestaudio/best",
            "noplaylist": True,
            "allowed_extractors": ["youtube"],
            "match_filter": match_filter_func("!is_live"),
            "paths": {"home": str(staging), "temp": str(staging)},
            "outtmpl": "%(title).150B [%(id)s].%(ext)s",
            "windowsfilenames": True,
            "ffmpeg_location": str(ffmpeg),
            "js_runtimes": {"deno": {}, "node": {}},
            "socket_timeout": 15,
            "retries": 2,
            "fragment_retries": 2,
            "quiet": True,
            "postprocessors": [
                {
                    "key": "FFmpegExtractAudio",
                    "preferredcodec": "mp3",
                    "preferredquality": "192",
                },
                {"key": "FFmpegMetadata"},
            ],
        }
        try:
            with YoutubeDL(options) as downloader:
                downloader.download([url])
        except DownloadError as error:
            log.warning("YouTube import failed for %s: %s", video_id, error)
            raise ConversionError("Không chuyển được video này. Hãy thử lại với một video công khai đã phát xong.") from error

        audio = next((path for path in staging.glob("*.mp3") if path.name.endswith(suffix) and path.stat().st_size), None)
        if audio is None:
            raise ConversionError("Không tìm thấy âm thanh để chuyển đổi từ video này.")

        destination = music_dir / audio.name
        # Publish the completed MP3 without replacing a file already in the library.
        try:
            destination.hardlink_to(audio)
        except FileExistsError:
            return destination, True
        return destination, False
