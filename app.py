"""
Oblivion desktop launcher.
Starts the uvicorn server in a background thread, then opens a native window.
"""
import os
import sys
import socket
import threading
import time

# ── Path setup ────────────────────────────────────────────────────────────────
# When bundled by PyInstaller, sys._MEIPASS is the temp extraction directory.
# When run normally, use the directory containing this file.
if hasattr(sys, '_MEIPASS'):
    ROOT = sys._MEIPASS
else:
    ROOT = os.path.dirname(os.path.abspath(__file__))

# Support two layouts:
#   A) app.py sits next to a leech/ subfolder (dev layout)
#   B) app.py / bundle sits alongside backend/, worker/, frontend/ directly
_candidate = os.path.join(ROOT, "leech")
LEECH_DIR = _candidate if os.path.isdir(_candidate) else ROOT
os.chdir(LEECH_DIR)
if LEECH_DIR not in sys.path:
    sys.path.insert(0, LEECH_DIR)

import uvicorn
import webview

HOST = "127.0.0.1"


def _find_free_port(start=8000, end=8100) -> int:
    for port in range(start, end):
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            s.bind((HOST, port))
            s.close()
            return port
        except OSError:
            continue
    raise RuntimeError(f"No free port found between {start} and {end}")


def _run_server(port: int):
    # Import the FastAPI app object directly — string-based loading
    # ("backend.main:app") doesn't work inside a PyInstaller bundle.
    from backend.main import app as _fastapi_app
    config = uvicorn.Config(
        _fastapi_app,
        host=HOST,
        port=port,
        log_level="warning",
    )
    uvicorn.Server(config).run()


def _wait_for_our_server(port: int, timeout=15.0) -> bool:
    import urllib.request
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(
                f"http://{HOST}:{port}/health", timeout=1
            ) as r:
                if r.status == 200:
                    return True
        except Exception:
            pass
        time.sleep(0.25)
    return False


def _fatal(title: str, msg: str):
    try:
        import tkinter as _tk, tkinter.messagebox as _mb
        r = _tk.Tk(); r.withdraw()
        _mb.showerror(title, msg)
        r.destroy()
    except Exception:
        pass


_LOCK_SOCKET = None   # held for the lifetime of the process


def _acquire_single_instance_lock() -> bool:
    """Bind a socket on a fixed port as a process-level mutex.
    Returns True if we are the first instance, False if another is running.

    Retries briefly: when Oblivion restarts itself (rebuild/restart_self), the
    OLD process may still be tearing down for a moment, so the lock port can be
    transiently busy even though no real second instance exists. We retry for a
    short window and use SO_REUSEADDR so a lingering TIME_WAIT socket from the
    previous instance does not produce a false 'already running' error."""
    global _LOCK_SOCKET
    deadline = time.time() + 8.0   # tolerate a slow predecessor exit during self-restart
    last_err = None
    while time.time() < deadline:
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            # REUSEADDR lets us reclaim the port from our own just-exited
            # predecessor (TIME_WAIT) instead of falsely reporting a conflict.
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            s.bind(("127.0.0.1", 57321))   # arbitrary port used only as a mutex
            s.listen(1)
            _LOCK_SOCKET = s               # keep alive — released on process exit
            return True
        except OSError as e:
            last_err = e
            try:
                s.close()
            except Exception:
                pass
            time.sleep(0.4)
    return False                   # genuinely still bound → another instance owns it


def main():
    if not _acquire_single_instance_lock():
        msg = ("Oblivion is already open.\n\n"
               "Another Oblivion process is holding the single-instance lock\n"
               "(port 57321). Check your taskbar or system tray, or close the\n"
               "existing Oblivion window/process before launching again.")
        print("\n[!] " + msg.replace("\n", "\n    "), flush=True)
        _fatal("Oblivion already running", msg)
        # Exit non-zero so start.bat's "if errorlevel 1 (pause)" keeps the
        # console open and shows this reason instead of vanishing instantly.
        sys.exit(2)

    port = _find_free_port()

    t = threading.Thread(target=_run_server, args=(port,), daemon=True)
    t.start()

    if not _wait_for_our_server(port):
        _fatal(
            "Oblivion — Server failed to start",
            "The Oblivion backend did not start in time.\n\n"
            "Try running start.bat again. If the problem persists, "
            "check that Python and all dependencies are installed by re-running setup.bat."
        )
        sys.exit(3)

    webview.create_window(
        "Oblivion",
        f"http://{HOST}:{port}",
        width=1100,
        height=720,
        min_size=(800, 500),
    )
    # Store WebView2 user data (localStorage, cookies, cache) in a permanent
    # location so settings and session history survive restarts.
    _data_dir = os.path.join(os.path.expanduser('~'), '.oblivion', 'webview')
    os.makedirs(_data_dir, exist_ok=True)
    try:
        # private_mode=False is REQUIRED — the default (True) wipes localStorage,
        # cookies and cache on close, which kills saved settings + session memory.
        webview.start(gui='edgechromium', storage_path=_data_dir, private_mode=False)
    except TypeError:
        # Older pywebview versions don't support these kwargs — fall back
        try:
            webview.start(gui='edgechromium', private_mode=False)
        except TypeError:
            webview.start(gui='edgechromium')
    except Exception:
        _fatal(
            "Oblivion — Missing WebView2",
            "Microsoft Edge WebView2 Runtime is not installed.\n\n"
            "Please install it:\n"
            "1. Run setup.bat again — it will install WebView2 automatically\n"
            "   OR\n"
            "2. Download from: https://go.microsoft.com/fwlink/p/?LinkId=2124703\n\n"
            "After installing, launch Oblivion again."
        )


if __name__ == "__main__":
    main()
