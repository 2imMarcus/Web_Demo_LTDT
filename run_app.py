"""
Sudoku Graph Lab & Game — Dual-Mode Python Launcher (Desktop App & Web Server)
Khoa CNTT - Trường ĐH Sư Phạm TP.HCM (HCMUE).

Cách dùng:
  python run_app.py                     -> Chạy như Desktop App độc lập (không thanh địa chỉ/tab)
  python run_app.py --mode web          -> Chạy như Web Server cục bộ và mở trình duyệt
  python run_app.py --mode web --lan    -> Mở Web Server chia sẻ trong mạng LAN / Wi-Fi
  python run_app.py --port 8080         -> Chọn cổng tùy ý

Không cần cài thêm thư viện ngoài (chỉ dùng Python Standard Library).
Nếu máy có cài sẵn `pywebview`, chế độ Desktop App sẽ tự động dùng cửa sổ WebView gốc.
"""

from __future__ import annotations

import argparse
import functools
import http.server
import json
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path

APP_TITLE = "Sudoku Graph Lab & Game — HCMUE"
DEFAULT_PORT = 8765
ROOT_DIR = Path(__file__).resolve().parent
WEB_DIR = ROOT_DIR / "Release" / "web_demo"


class QuietWebHandler(http.server.SimpleHTTPRequestHandler):
    """Static file handler tối ưu cho ứng dụng web cục bộ + endpoint kiểm tra sức khỏe."""

    def end_headers(self) -> None:
        # Không lưu cache cũ khi người dùng cập nhật giao diện/mã nguồn cục bộ
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        super().end_headers()

    def do_GET(self) -> None:
        if self.path == "/api/health":
            payload = json.dumps({"status": "ok", "app": APP_TITLE}).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        super().do_GET()

    def log_message(self, format: str, *args) -> None:
        # Chỉ in log khi bật cờ --verbose để terminal gọn gàng
        if getattr(self.server, "verbose", False):
            super().log_message(format, *args)


def configure_console_utf8() -> None:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8")
        except Exception:
            pass


def get_lan_ip() -> str | None:
    """Lấy địa chỉ IP mạng nội bộ (Wi-Fi/LAN) để truy cập từ điện thoại/máy khác."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except OSError:
        return None


class LocalHTTPServer(http.server.ThreadingHTTPServer):
    """ThreadingHTTPServer không cho phép 2 tiến trình chiếm trùng cùng 1 cổng trên Windows."""

    allow_reuse_address = False
    daemon_threads = True


def start_local_server(host: str, port: int, verbose: bool = False) -> tuple[LocalHTTPServer, int]:
    """Khởi động HTTP server đa luồng phục vụ thư mục Release/web_demo."""
    if not (WEB_DIR / "index.html").exists():
        raise FileNotFoundError(f"Không tìm thấy giao diện web tại: {WEB_DIR / 'index.html'}")

    handler = functools.partial(QuietWebHandler, directory=str(WEB_DIR))

    # Thử mở đúng cổng yêu cầu; nếu bận thì tự chọn cổng trống
    for candidate_port in (port, 0):
        try:
            server = LocalHTTPServer((host, candidate_port), handler)
            server.verbose = verbose
            actual_port = server.server_address[1]
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            return server, actual_port
        except OSError:
            if candidate_port == 0:
                raise

    raise RuntimeError("Không thể khởi động máy chủ cục bộ.")


def find_chromium_app_browser() -> str | None:
    """Tìm trình duyệt Chromium (Edge / Chrome / Brave) hỗ trợ chế độ cửa sổ --app."""
    candidates: list[str] = []

    if sys.platform.startswith("win"):
        program_files = [
            os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)"),
            os.environ.get("PROGRAMFILES", r"C:\Program Files"),
            os.environ.get("LOCALAPPDATA", ""),
        ]
        rel_paths = [
            r"Microsoft\Edge\Application\msedge.exe",
            r"Google\Chrome\Application\chrome.exe",
            r"BraveSoftware\Brave-Browser\Application\brave.exe",
        ]
        for base in program_files:
            if not base:
                continue
            for rel in rel_paths:
                full = os.path.join(base, rel)
                if os.path.isfile(full):
                    candidates.append(full)
    elif sys.platform == "darwin":
        candidates.extend([
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
        ])
    else:
        for cmd in ("microsoft-edge", "google-chrome", "chromium", "chromium-browser", "brave-browser"):
            found = shutil.which(cmd)
            if found:
                candidates.append(found)

    for path in candidates:
        if os.path.isfile(path):
            return path
    return None


def get_app_profile_dir() -> Path:
    """Thư mục profile riêng cho chế độ App để lưu localStorage bền vững và tách tiến trình."""
    if sys.platform.startswith("win"):
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home())
    else:
        base = Path.home() / ".local" / "share"
    profile_dir = base / "SudokuGraphLabApp" / "profile"
    profile_dir.mkdir(parents=True, exist_ok=True)
    return profile_dir


def run_desktop_app(url: str, server: http.server.ThreadingHTTPServer, width: int, height: int) -> None:
    """
    Chạy trang web như một ứng dụng Desktop độc lập:
      1. Ưu tiên pywebview (nếu đã cài) -> cửa sổ native OS.
      2. Tự động dùng Edge/Chrome chế độ --app (không thanh địa chỉ, không tab, tự tắt server khi đóng app).
      3. Dự phòng mở trình duyệt mặc định.
    """
    # Tầng 1: Native WebView (nếu người dùng đã cài pywebview)
    try:
        import webview  # type: ignore

        print("  Chế độ : Desktop App (Native WebView)")
        print(f"  Địa chỉ: {url}")
        print("  Đóng cửa sổ ứng dụng để thoát hoàn toàn.")
        print("=" * 68)
        webview.create_window(APP_TITLE, url, width=width, height=height, min_size=(900, 650))
        webview.start()
        return
    except ImportError:
        pass

    # Tầng 2: Standalone App Window qua Edge/Chrome (--app) — không cần pip install
    browser_exe = find_chromium_app_browser()
    if browser_exe:
        profile_dir = get_app_profile_dir()
        cmd = [
            browser_exe,
            f"--app={url}",
            f"--window-size={width},{height}",
            f"--user-data-dir={profile_dir}",
            "--no-first-run",
            "--no-default-browser-check",
        ]
        print(f"  Chế độ : Desktop App ({Path(browser_exe).name} --app)")
        print(f"  Địa chỉ: {url}")
        print("  Đóng cửa sổ ứng dụng (hoặc nhấn Ctrl+C) để tắt máy chủ.")
        print("=" * 68)

        proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            proc.wait()
        except KeyboardInterrupt:
            proc.terminate()
        return

    # Tầng 3: Dự phòng mở trên trình duyệt mặc định
    print("  Chế độ : Trình duyệt mặc định (không tìm thấy Edge/Chrome cho chế độ App)")
    print(f"  Địa chỉ: {url}")
    print("  Nhấn Ctrl+C để dừng máy chủ.")
    print("=" * 68)
    webbrowser.open(url)
    wait_forever()


def run_web_mode(url: str, lan_url: str | None, open_browser: bool) -> None:
    """Chạy trang web ở chế độ Web Server cục bộ (hoặc chia sẻ LAN)."""
    print("  Chế độ : Web Server")
    print(f"  Local  : {url}")
    if lan_url:
        print(f"  LAN    : {lan_url}  (mở trên điện thoại/máy cùng Wi-Fi)")
    print("  Nhấn Ctrl+C để dừng máy chủ.")
    print("=" * 68)

    if open_browser:
        webbrowser.open(url)
    wait_forever()


def wait_forever() -> None:
    try:
        while True:
            time.sleep(0.5)
    except KeyboardInterrupt:
        pass


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Khởi chạy Sudoku Graph Lab & Game dạng Desktop App hoặc Web Server."
    )
    parser.add_argument(
        "--mode",
        choices=("app", "web"),
        default="app",
        help="Chế độ chạy: 'app' (cửa sổ ứng dụng độc lập) hoặc 'web' (trình duyệt web).",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=DEFAULT_PORT,
        help=f"Cổng máy chủ cục bộ (mặc định: {DEFAULT_PORT}).",
    )
    parser.add_argument(
        "--lan",
        action="store_true",
        help="Cho phép các thiết bị khác trong cùng mạng LAN/Wi-Fi truy cập (chỉ dùng với --mode web).",
    )
    parser.add_argument(
        "--no-browser",
        action="store_true",
        help="Chỉ khởi động Web Server, không tự động mở trình duyệt.",
    )
    parser.add_argument("--width", type=int, default=1280, help="Chiều rộng cửa sổ App (mặc định: 1280).")
    parser.add_argument("--height", type=int, default=840, help="Chiều cao cửa sổ App (mặc định: 840).")
    parser.add_argument("--verbose", action="store_true", help="Hiển thị log từng HTTP request.")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> None:
    configure_console_utf8()
    args = parse_args(argv)

    bind_host = "0.0.0.0" if (args.mode == "web" and args.lan) else "127.0.0.1"
    server, actual_port = start_local_server(bind_host, args.port, verbose=args.verbose)

    local_url = f"http://127.0.0.1:{actual_port}/index.html"
    lan_ip = get_lan_ip() if bind_host == "0.0.0.0" else None
    lan_url = f"http://{lan_ip}:{actual_port}/index.html" if lan_ip else None

    print("=" * 68)
    print(f"  {APP_TITLE}")
    print("=" * 68)

    try:
        if args.mode == "app":
            run_desktop_app(local_url, server, width=args.width, height=args.height)
        else:
            run_web_mode(local_url, lan_url, open_browser=not args.no_browser)
    finally:
        server.shutdown()
        server.server_close()
        print("\nĐã tắt máy chủ cục bộ an toàn.")


if __name__ == "__main__":
    main()
