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

## Triển khai bằng Docker

Dùng `frontend/` và `backend/` làm thư mục build cho hai image. Nginx phục vụ bản build React qua cổng `8080` và trả `index.html` cho các đường dẫn như `/playlists`. FastAPI nghe trên cổng `8000`. Cấu hình reverse proxy của máy chủ chuyển `/api/` và `/audio/` đến FastAPI, giữ nguyên đường dẫn, và chuyển các yêu cầu còn lại đến Nginx.

### Tài khoản quản trị

Mỗi thư viện cần một tài khoản quản trị ban đầu. Lệnh khởi tạo tạo tên đăng nhập `admin` và hỏi mật khẩu trong terminal. Sau khi đăng nhập, mở **Quản lý tài khoản** để tạo, cập nhật hoặc xóa tài khoản. Người dùng thường truy cập các tính năng nghe và quản lý nhạc.

Trên Windows, chạy từ thư mục gốc của dự án.

```powershell
.\backend\.venv\Scripts\python.exe -m backend.auth
```

Trên macOS hoặc Linux, chạy từ thư mục gốc của dự án.

```sh
backend/.venv/bin/python -m backend.auth
```

Với Compose, chạy lệnh trong container backend đang hoạt động để tạo tài khoản trong cơ sở dữ liệu của máy chủ. Tên dịch vụ trong cấu hình Music Home là `music-home-api`.

```sh
docker compose exec music-home-api python -m auth
```

Trình duyệt dùng HTTPS khi truy cập bản Docker qua reverse proxy vì cookie phiên được đánh dấu `Secure`. Khi chạy trực tiếp bằng Vite và FastAPI trên máy cá nhân, đăng nhập qua cổng frontend như bình thường.

### Dữ liệu và sao lưu

Gắn thư mục dữ liệu trên máy chủ vào `/data` của container backend. Tài khoản trong container (UID và GID `10001`) cần có quyền ghi vào thư mục này và các tệp dữ liệu. Biến môi trường `MUSIC_HOME_DATA_DIR` cho phép chọn thư mục khác. Khi chạy trực tiếp mà chưa đặt biến này, ứng dụng dùng `backend/`.

| Đường dẫn trong `/data` | Nội dung |
| --- | --- |
| `library.sqlite3` | Danh mục bài hát, danh sách phát, mục yêu thích, tài khoản và trạng thái nhập nhạc |
| `music/` | Các tệp MP3 đã có trong thư viện |
| `.youtube-*/` | Tệp tạm trong lúc tải và chuyển đổi |

Gắn toàn bộ `/data` bằng một bind mount để `music/` và các thư mục tạm nằm trên cùng hệ thống tệp. Khi chuyển đổi xong, ứng dụng dùng hard link để đưa MP3 vào thư viện. Các tệp đang chuyển đổi nằm ngoài thư mục mà `/audio/` phục vụ.

Khi chuyển thư viện hiện có sang Docker, dừng backend cũ rồi chép `backend/library.sqlite3` và cả thư mục `backend/music/` vào thư mục dữ liệu trống trên máy chủ. Giữ nguyên tên tệp MP3 để các bài hát trong danh sách phát và mục yêu thích vẫn khớp với thư viện.

Để sao lưu, dừng backend rồi chép `library.sqlite3` và `music/` từ thư mục dữ liệu trên máy chủ sang nơi lưu bản sao. Có thể bỏ qua `.youtube-*/`. Khi khôi phục, dừng backend, chép cả hai thành phần của cùng một bản sao vào thư mục dữ liệu trống rồi khởi động lại.

## Thêm nhạc

Khi khởi động lần đầu, FastAPI tạo `music/` và `library.sqlite3` trong thư mục dữ liệu. Hãy chép các tệp MP3 vào `music/` rồi làm mới thư viện. Bạn cũng có thể mở mục **Nhập nhạc** trong ứng dụng, dán URL của video và chuyển phần âm thanh sang định dạng MP3.

Máy chủ đưa yêu cầu vào hàng đợi và trả `202 Accepted` ngay. Trang theo dõi trạng thái cho đến khi MP3 sẵn sàng. Bạn có thể sang trang khác hoặc tải lại trang trong lúc chuyển đổi. Máy chủ xử lý từng video một và thử lại lượt nhập bị gián đoạn sau khi khởi động lại.

### Kiểm tra nhập nhạc trên máy chủ Docker

Chạy các lệnh sau trên máy chủ trong thư mục chứa cấu hình Compose để cập nhật cả frontend và backend, rồi kiểm tra công cụ trong container. Nếu đang dùng tệp Compose riêng, thêm `-f` cùng đường dẫn tệp vào mỗi lệnh `docker compose`.

```sh
docker compose up -d --build music-home-web music-home-api
docker compose exec music-home-api ffmpeg -version
docker compose exec music-home-api ffprobe -version
docker compose exec music-home-api node --version
```

Mở ứng dụng qua tên miền HTTPS, đăng nhập và chọn **Nhập nhạc**. Dán liên kết đến một video YouTube công khai, đã phát xong và bạn có quyền tải xuống. Trong thẻ **Network** của công cụ dành cho nhà phát triển, kiểm tra `POST /api/imports/youtube` trả `202` ngay và các yêu cầu `GET /api/imports/youtube/<id>` trả trạng thái cho đến `completed`. Tải lại trang trong lúc chờ để kiểm tra tiến độ vẫn hiện. Khi xong, chọn **Phát ngay** để xác nhận MP3 phát được qua tên miền.

Nếu lượt nhập thất bại, xem nhật ký của backend bằng `docker compose logs --tail=100 music-home-api`.

## Kiểm tra frontend

Trong thư mục `frontend/`, chạy `npm run lint` để kiểm tra mã nguồn và `npm run build` để tạo bản build trong `frontend/dist/`.
