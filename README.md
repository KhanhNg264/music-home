# Music Home

Music Home là ứng dụng quản lý thư viện và phát nhạc cá nhân, được xây dựng bằng React, TypeScript, FastAPI và SQLite. Ứng dụng chạy trên máy của bạn và sử dụng các tệp MP3 trong thư viện nhạc cá nhân.

- Duyệt và tìm kiếm bài hát theo tên bài, nghệ sĩ hoặc album.
- Phát nhạc theo hàng đợi, phát ngẫu nhiên và phát lặp lại.
- Lưu danh sách phát và các bài hát yêu thích trong cơ sở dữ liệu SQLite trên máy.
- Nhập âm thanh từ video YouTube vào thư viện.

## Yêu cầu

- Python 3.12 cho backend.
- Node.js từ phiên bản 22.12 trở lên, hoặc từ phiên bản 20.19 trở lên nếu dùng nhánh 20.x. Cả hai lựa chọn đều cần có npm. [Yêu cầu tương thích của Vite](https://vite.dev/guide/)
- Để nhập nhạc từ YouTube, hãy cài `ffmpeg` và `ffprobe` vào cùng một thư mục và đảm bảo thư mục đó có trong `PATH`. Nếu dùng Node.js 20, hãy cài thêm Deno từ phiên bản 2.3 trở lên và đảm bảo `PATH` cũng trỏ đến thư mục chứa Deno. [Tải FFmpeg](https://ffmpeg.org/download.html), [Thiết lập môi trường thực thi cho yt-dlp](https://github.com/yt-dlp/yt-dlp/wiki/ejs)

## Thiết lập trên Windows

Mở PowerShell tại thư mục gốc của dự án và chạy các lệnh sau.

```powershell
python -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm.cmd --prefix frontend ci
```

Chạy `.\start-music.cmd` từ thư mục gốc của dự án để khởi động cả frontend và backend, sau đó mở [Music Home](http://localhost:5173). Backend lắng nghe tại `http://127.0.0.1:8000`.

## Chạy trên macOS hoặc Linux

Từ thư mục gốc của dự án, chạy các lệnh sau để cài đặt các thư viện và gói phụ thuộc.

```sh
python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.txt
npm --prefix frontend ci
```

Mở hai cửa sổ dòng lệnh tại thư mục gốc của dự án và chạy mỗi lệnh sau trong một cửa sổ.

```sh
backend/.venv/bin/python -m uvicorn backend.main:app --reload
npm --prefix frontend run dev -- --port 5173 --strictPort
```

Mở [Music Home](http://localhost:5173).

## Thêm nhạc

Khi khởi động lần đầu, FastAPI tạo thư mục `backend/music/` và tệp cơ sở dữ liệu `backend/library.sqlite3`. Hãy chép các tệp MP3 vào `backend/music/` rồi làm mới thư viện. Bạn cũng có thể mở mục **Nhập nhạc** trong ứng dụng, dán URL của video và chuyển phần âm thanh sang định dạng MP3.

## Kiểm tra frontend

Trong thư mục `frontend/`, chạy `npm run lint` để kiểm tra mã nguồn và `npm run build` để tạo bản build trong `frontend/dist/`.