"""Start a sample-only loopback pilot with fixed simulated identities per port."""
import json
import sys
import tempfile
import threading
from pathlib import Path
from wsgiref.simple_server import make_server

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from server.portal import Portal

DATA = json.loads((ROOT / "web/data.json").read_text())
division = DATA["depts"][0]
owners = list(dict.fromkeys(row[3] for row in DATA["rows"] if row[0] == division and row[3]))
accounts = {
    "owner-a": {"name": "Pilot owner A", "role": "contributor", "pairs": [[division, owners[0]]]},
    "owner-b": {"name": "Pilot owner B", "role": "contributor", "pairs": [[division, owners[1]]]},
    "approver": {"name": "Pilot approver", "role": "approver", "divisions": [division]},
    "admin": {"name": "Pilot Finance admin", "role": "admin"},
}
samples = {
    "/sample_upload_valid.xlsx": ROOT / "samples/sample_upload_valid.xlsx",
    "/sample_upload_with_errors.xlsx": ROOT / "samples/sample_upload_with_errors.xlsx",
}


def pilot(app, identity):
    def wsgi(env, start):
        env["REMOTE_USER"] = identity
        if env["REQUEST_METHOD"] == "GET" and env["PATH_INFO"] in samples:
            data = samples[env["PATH_INFO"]].read_bytes()
            start("200 OK", [("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
                             ("Content-Length", str(len(data)))])
            return [data]
        return app(env, start)
    return wsgi


def main():
    servers = []
    with tempfile.TemporaryDirectory(prefix="airlife-budget-pilot-") as folder:
        db = str(Path(folder) / "samples.sqlite3")
        try:
            for port, identity in enumerate(accounts, 8766):
                app = Portal(DATA, accounts, db, "https://pilot.invalid")
                app.origin = f"http://127.0.0.1:{port}"
                server = make_server("127.0.0.1", port, pilot(app, identity))
                servers.append(server)
                threading.Thread(target=server.serve_forever, daemon=True).start()
                page = "upload" if identity.startswith("owner") else "review"
                print(f"{identity}: {app.origin}/#{page}", flush=True)
            threading.Event().wait()
        except KeyboardInterrupt:
            pass
        finally:
            for server in servers:
                server.shutdown()
                server.server_close()


if __name__ == "__main__":
    main()
