if __name__ == '__main__':
    import multiprocessing
    multiprocessing.freeze_support()
"""Window kept alive for the lifetime of the local server."""
import tkinter as tk
from threading import Thread
import webbrowser
import sys
from urllib.request import build_opener, ProxyHandler
from app import Handler, ROOT, ThreadingHTTPServer


def main():
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        window = tk.Tk()
        window.title("FragForm 2.0")
        window.iconbitmap(str(ROOT / "FragForm.ico"))
        window.configure(bg="#141c1c", padx=28, pady=24)
        window.resizable(False, False)
        tk.Label(window, text="FRAGFORM   /   CS2", fg="#c5fa5c", bg="#141c1c",
                 font=("Segoe UI", 14, "bold")).pack(anchor="w")
        tk.Label(window, text="Закройте это окно, чтобы остановить сервер.",
                 fg="white", bg="#141c1c", font=("Segoe UI", 11)).pack(pady=14, anchor="w")
        address = tk.Entry(window, font=("Consolas", 12), relief="flat", readonlybackground="#f4f4ed")
        address.insert(0, url)
        address.config(state="readonly")
        address.pack(fill="x", ipady=6)
        tk.Button(window, text="Открыть в браузере", bg="#c5fa5c", fg="#121b19",
                  cursor="hand2", relief="flat", font=("Segoe UI", 11, "bold"),
                  command=lambda: webbrowser.open(url)).pack(fill="x", ipady=6, pady=(14, 0))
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
            window.after(150, lambda: webbrowser.open(url))
        try:
            window.mainloop()
        finally:
            server.shutdown()
            worker.join(timeout=2)


if __name__ == "__main__":
    main()
