FROM python:3.12-alpine3.25

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    MUSIC_HOME_DATA_DIR=/data \
    MUSIC_HOME_SECURE_COOKIE=1

RUN apk upgrade --no-cache \
    && apk add --no-cache ffmpeg nodejs \
    && ffmpeg -version >/dev/null \
    && ffprobe -version >/dev/null \
    && node -e 'if (Number(process.versions.node.split(".")[0]) < 22) throw new Error("yt-dlp requires Node.js 22 or later")'

RUN addgroup -S -g 10001 music-home \
    && adduser -S -D -u 10001 -G music-home music-home \
    && install -d -o music-home -g music-home /data

WORKDIR /app
COPY requirements.txt ./
RUN python -m pip install --no-cache-dir -r requirements.txt
COPY main.py auth.py database.py import_jobs.py youtube_import.py ./

USER music-home
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
