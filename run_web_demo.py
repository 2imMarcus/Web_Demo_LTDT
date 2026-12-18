"""
Khởi chạy giao diện Web Demo trên trình duyệt qua máy chủ HTTP cục bộ (Python).
Hỗ trợ thêm các tham số từ run_app.py như: --port 8080, --lan, --no-browser.
Khoa CNTT - Trường ĐH Sư Phạm TP.HCM.
"""

import sys
from run_app import main as run_app_main


def main() -> None:
    run_app_main(["--mode", "web", *sys.argv[1:]])


if __name__ == "__main__":
    main()
