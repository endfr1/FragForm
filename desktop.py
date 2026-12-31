"""FragForm's local server, desktop controls and non-activating match notifications."""
if __name__ == '__main__':
    import multiprocessing
    multiprocessing.freeze_support()

from queue import Queue, Empty
from threading import Thread, Event
import tkinter as tk
import webbrowser
import sys
from urllib.request import build_opener, ProxyHandler
from app import Handler, ROOT, ThreadingHTTPServer
import history
import alerts

BG, LIME = "#131717", "#c5fa5c"


def server_for_desktop():
    try:
        return ThreadingHTTPServer(("127.0.0.1", 60783), Handler)
    except OSError:
        return ThreadingHTTPServer(("127.0.0.1", 0), Handler)


def toast(root, lines):
    popup = tk.Toplevel(root, takefocus=False)
    popup.withdraw()
    popup.overrideredirect(True)
    popup.configure(bg=BG, highlightbackground=LIME, highlightthickness=1)
    for i, line in enumerate(lines):
        tk.Label(popup, text=line, anchor="w", bg=BG, wraplength=390,
                 fg=(LIME, "white", "#c4cecc")[i],
                 font=("Segoe UI", (10, 14, 11)[i], "bold" if i < 2 else "normal")
                 ).pack(anchor="w", padx=20, pady=((15, 4, 3)[i], 15 if i == 2 else 0))
    popup.update_idletasks()
    popup.geometry("-24-70")
    popup.attributes("-topmost", True)
    if sys.platform == "win32":
        import ctypes
        from ctypes.wintypes import HWND
        win = ctypes.windll.user32
        win.GetParent.restype = HWND
        hwnd = HWND(win.GetParent(HWND(popup.winfo_id())))
        flags = win.GetWindowLongW(hwnd, -20)
        # WS_EX_NOACTIVATE and WS_EX_TOOLWINDOW keep CS2 focused.
        win.SetWindowLongW(hwnd, -20, flags | 0x08000080)
    popup.deiconify()
    popup.bind("<Button-1>", lambda _: popup.destroy())
    popup.after(8000, popup.destroy)


def main():
    with server_for_desktop() as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        window = tk.Tk()
        window.title("FragForm 2.2.0")
        window.iconbitmap(str(ROOT / "FragForm.ico"))
        window.configure(bg=BG, padx=24, pady=20)
        window.resizable(False, False)
        options = history.read("desktop.json", {})
        english = tk.BooleanVar(value=options.get("english", False))
        enabled = tk.BooleanVar(value=options.get("enabled", True))
        header = tk.Frame(window, bg=BG)
        header.pack(fill="x")
        tk.Label(header, text="FRAGFORM   /   CS2", fg=LIME, bg=BG,
                 font=("Segoe UI", 14, "bold")).pack(side="left")
        lang = tk.Button(header, fg="white", bg="#283030", cursor="hand2",
                         relief="flat", font=("Segoe UI", 10, "bold"))
        lang.pack(side="right")
        hint = tk.Label(window, fg="white", bg=BG, font=("Segoe UI", 10))
        hint.pack(pady=12, anchor="w")
        address = tk.Entry(window, font=("Consolas", 12), relief="flat", readonlybackground="#f4f4ed")
        address.insert(0, url)
        address.config(state="readonly")
        address.pack(fill="x", ipady=6)
        toggle = tk.Checkbutton(window, variable=enabled, bg=BG, fg="white",
            selectcolor="#293535", activebackground=BG, activeforeground=LIME,
            cursor="hand2", font=("Segoe UI", 10))
        toggle.pack(anchor="w", pady=10)
        button = tk.Button(window, bg=LIME, fg=BG, cursor="hand2", relief="flat",
                           font=("Segoe UI", 11, "bold"), command=lambda: webbrowser.open(url))
        button.pack(fill="x", ipady=6)

        def labels(save=True):
            en = english.get()
            lang.configure(text="RU" if en else "EN")
            toggle.configure(text="Match alerts · FACEIT and Steam" if en else "Оповещения о матчах · FACEIT и Steam")
            hint.configure(text="Keep this window open for sync and alerts." if en else
                           "Для синхронизации оставьте это окно открытым.")
            button.configure(text="Open in browser" if en else "Открыть в браузере")
            if save:
                history.save("desktop.json", dict(enabled=enabled.get(), english=en))

        def switch():
            english.set(not english.get())
            labels()

        lang.configure(command=switch)
        toggle.configure(command=labels)
        labels(False)
        queue, stop = Queue(), Event()

        def deliver():
            delay = 1000
            try:
                while True:
                    sid, source, game, elo = queue.get_nowait()
                    if enabled.get() and sid == history.profile():
                        toast(window, alerts.summary(source, game, elo, english.get()))
                        delay = 8300
                        break
            except Empty:
                pass
            finally:
                window.after(delay, deliver)

        if "--self-test" in sys.argv:
            window.withdraw()
            client = build_opener(ProxyHandler({}))
            for path in ("", "app.js", "style.css", "example.csv", "icon.svg", "preview.png", "leetify.png", "profile"):
                with client.open(url + path, timeout=4) as result:
                    if result.status != 200 or not result.read():
                        raise RuntimeError("Missing file " + path)
            from demoparser2 import DemoParser
            window.after(150, window.destroy)
        else:
            Thread(target=alerts.poll, args=(stop, queue), daemon=True).start()
            window.after(1000, deliver)
            window.after(150, lambda: webbrowser.open(url))
        try:
            window.mainloop()
        finally:
            stop.set()
            server.shutdown()
            worker.join(timeout=2)


if __name__ == "__main__":
    main()
