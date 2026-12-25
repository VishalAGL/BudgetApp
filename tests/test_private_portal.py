import copy
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from server.portal import Portal

ORIGIN = "https://budget.example.test"
DATA = json.loads((ROOT / "web/data.json").read_text())
DEPT, PRODUCT, REGION, OWNER, CUSTOMER, MONTH, VOL, ASP, COST, UNIT, _ = DATA["rows"][0]
SECOND = next(r for r in DATA["rows"] if r[0] == DEPT and r[3] and r[3] != OWNER)
OTHER_DEPT = next(d for d in DATA["depts"] if d != DEPT)
PEOPLE = {
    "owner-a": {"name": "Owner A", "role": "contributor", "pairs": [[DEPT, OWNER]]},
    "owner-b": {"name": "Owner B", "role": "contributor", "pairs": [[DEPT, SECOND[3]]]},
    "editor": {"name": "Approver", "role": "approver", "divisions": [DEPT]},
    "other-editor": {"name": "Other approver", "role": "approver", "divisions": [OTHER_DEPT]},
    "admin": {"name": "Finance admin", "role": "admin"},
}


class PrivatePortalTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = str(Path(directory.name) / "test.sqlite3")
        self.portal = Portal(DATA, PEOPLE, self.db, ORIGIN)

    def call(self, path, user=None, *, method="GET", body=None, origin=ORIGIN, **headers):
        raw = json.dumps(body).encode() if body is not None else b""
        env = {"PATH_INFO":path, "REQUEST_METHOD":method, "HTTP_ORIGIN":origin,
               "CONTENT_TYPE":"application/json", "CONTENT_LENGTH":str(len(raw)),
               "wsgi.input":io.BytesIO(raw), **headers}
        if user is not None:
            env["REMOTE_USER"] = user
        seen = []
        response = b"".join(self.portal(env, lambda status, headers: seen.extend((status, dict(headers)))))
        self.assertEqual(seen[1]["Cache-Control"], "private, no-store")
        return int(seen[0].split()[0]), json.loads(response) if "json" in seen[1]["Content-Type"] else response

    def submission(self, row=None):
        values = row or [DEPT, PRODUCT, REGION, OWNER, CUSTOMER, MONTH, VOL, ASP, COST, UNIT]
        return {"status":"Submitted", "uid":"client-supplied", "dept":values[0], "owner":values[3],
                "rows":[values], "file":"sample.xlsx", "history":[{"by":"client-supplied"}]}

    def post(self, path, user, body):
        return self.call(path, user, method="POST", body=body)

    def put(self, path, user, body, **options):
        return self.call(path, user, method="PUT", body=body, **options)

    def test_sign_in_and_private_assets(self):
        for path in ("/", "/data.json", "/api/subs", "/app.js"):
            self.assertEqual(self.call(path)[0], 401)
        self.assertEqual(self.call("/data.json", HTTP_REMOTE_USER="admin")[0], 401)
        self.assertEqual(self.call("/", "unassigned")[0], 403)
        status, html = self.call("/", "owner-a")
        self.assertEqual(status, 200)
        self.assertIn(b"server-adapter.js", html)
        self.assertNotIn(b"local-adapter.js", html)
        for path in ("/local-adapter.js", "/local-smoke.html", "/vendor/../data.json"):
            self.assertEqual(self.call(path, "owner-a")[0], 404)

    def test_scope_uses_server_identity(self):
        _, baseline = self.call("/data.json", "owner-a")
        self.assertTrue(baseline["rows"])
        self.assertTrue(all((row[0], row[3]) == (DEPT, OWNER) for row in baseline["rows"]))
        self.assertEqual(baseline["targets"], {})
        self.assertEqual(self.put("/api/submission", "owner-b", self.submission())[0], 403)
        self.assertEqual(self.put("/api/submission", "owner-a", self.submission(SECOND[:10]))[0], 403)
        self.assertEqual(self.put("/api/submission","owner-a", self.submission(),origin="https://elsewhere.test")[0],403)
        invalid = copy.deepcopy(self.submission())
        invalid["rows"][0][6] = -10
        self.assertEqual(self.put("/api/submission","owner-a",invalid)[0],422)
        _, saved = self.put("/api/submission","owner-a",self.submission())
        self.assertEqual(saved["uid"], "owner-a")
        self.assertEqual(saved["history"][0]["by"], "owner-a")
        self.assertEqual(self.call("/api/subs","owner-b"), (200, {}))

    def test_scoped_approval_is_persistent_and_audited(self):
        _, draft = self.put("/api/submission","owner-a",self.submission())
        decision = {"id":"owner-a","revision":draft["updatedAt"],"note":"Reviewed"}
        self.assertEqual(self.call("/api/subs","other-editor"),(200,{}))
        self.assertEqual(self.call("/api/approved","owner-a"),(200,{}))
        self.assertEqual(self.post("/api/approve","owner-a",decision)[0],403)
        self.assertEqual(self.post("/api/approve","other-editor",decision)[0],404)
        self.assertEqual(self.post("/api/approve","editor",{**decision,"revision":"bad"})[0],409)
        self.assertEqual(self.put("/api/submission","owner-a",self.submission())[0],409)
        self.assertEqual(self.post("/api/approve","editor",decision)[1]["status"],"Approved")
        self.portal = Portal(DATA, PEOPLE, self.db, ORIGIN)
        self.assertEqual(len(self.call("/api/approved","owner-a")[1]),1)
        self.assertEqual(self.call("/api/approved","owner-b"),(200,{}))
        self.assertEqual(self.post("/api/approve","editor",decision)[0],409)
        with self.portal.connect() as connection:
            records = connection.execute("select actor, action from audit order by id").fetchall()
        self.assertEqual(records,[("owner-a","Submitted"),("editor","Replace approved scope"),("editor","Approved")])

    def test_due_dates_require_admin_and_record_source(self):
        body = {"division":DEPT,"date":"2027-01-20","source":"Sample Finance instruction"}
        self.assertEqual(self.put("/api/dates","editor",body)[0],403)
        self.assertEqual(self.put("/api/dates","admin",{**body,"date":"2027-02-31"})[0],422)
        self.assertEqual(self.put("/api/dates","admin",body)[1]["source"],body["source"])
        self.assertEqual(self.call("/data.json","owner-a")[1]["org"]["due"][DEPT],body["date"])
        self.assertEqual(self.call("/api/dates","owner-a")[0],403)


if __name__ == "__main__":
    unittest.main()
