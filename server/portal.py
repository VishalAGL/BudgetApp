"""Private AirLife budget WSGI app. Its gateway supplies authenticated REMOTE_USER."""
import json
import mimetypes
import os
import re
from .store import SQLiteStore
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

WEB = Path(__file__).resolve().parent.parent / "web"
MAX_BODY = 300_000


class Problem(Exception):
    def __init__(self, status, message):
        self.status, self.message = status, message


def require(condition, status, message):
    if not condition:
        raise Problem(status, message)


def dump(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False)


def stamp():
    return datetime.now(timezone.utc).isoformat()


def slug(value):
    return re.sub(r"[^A-Za-z0-9]+", "-", value).strip("-")[:60] or "x"


def amount(value):
    return type(value) in (int, float) and 0 <= value <= 1e15


class Portal:
    def __init__(self, baseline, people, database, origin):
        self.baseline, self.people, self.database = baseline, people, database
        self.origin = origin.rstrip("/")
        url = urlsplit(self.origin)
        require(url.scheme == "https" and url.hostname and not any((url.path, url.query, url.fragment, url.username)),
                500, "Configure an HTTPS origin")
        assignments = set()
        for actor in people.values():
            role = actor.get("role")
            require(role in ("admin", "approver", "contributor", "viewer") and actor.get("name"),
                    500, "Invalid account configuration")
            if role == "contributor":
                pairs = actor.get("pairs", [])
                if actor.get("sales_intake") is True:
                    require(len(pairs) == 1, 500, "Transfill sales requires one assignment")
                require(bool(pairs), 500, "Contributor assignment required")
                for dept, owner in pairs:
                    require(dept in baseline["depts"] and owner in baseline["owners"]
                            and (dept, owner) not in assignments, 500, "Invalid or duplicate owner assignment")
                    assignments.add((dept, owner))
            elif role != "admin":
                divisions = actor.get("divisions", [])
                require(bool(divisions) and all(d in baseline["depts"] for d in divisions),
                        500, "Division assignment required")
        require(Path(database).is_absolute() and not Path(database).resolve().is_relative_to(WEB),
                500, "Configure a private database path outside web")
        self.store = SQLiteStore(database)

    def connect(self):
        return self.store.connect()

    def read(self, db, collection, key):
        return self.store.read(db, collection, key)

    def write(self, db, collection, key, body, uid, action):
        return self.store.write(db, collection, key, body, uid, action)

    @staticmethod
    def within(actor, dept, owner):
        if actor["role"] == "contributor":
            return [dept, owner] in actor.get("pairs", [])
        return actor["role"] == "admin" or dept in actor.get("divisions", [])

    def baseline_for(self, db, actor):
        original = self.baseline
        if actor["role"] == "admin":
            result = dict(original)
        else:
            contributor = actor["role"] == "contributor"
            depts = [d for d in original["depts"] if (
                any(p[0] == d for p in actor.get("pairs", [])) if contributor
                else d in actor.get("divisions", []))]
            rows = [r for r in original["rows"] if self.within(actor, r[0], r[3])]
            lids = {r[10] for r in rows}
            org = original["org"]
            result = {
                "fx": original["fx"], "consol": original["consol"], "depts": depts,
                "products": original["products"], "regions": original["regions"], "rows": rows,
                "lines": {k: v for k, v in original["lines"].items() if k in lids},
                "master": sorted({r[4] for r in rows if not r[4].startswith("(")}),
                "owners": sorted({p[1] for p in actor.get("pairs", [])} if contributor
                                 else {r[3] for r in rows if r[3]}),
                "targets": {} if contributor else {k:v for k,v in original["targets"].items() if k in depts},
                "bumeta": {d: {"consol": original["bumeta"].get(d, {}).get("consol", 1)} for d in depts},
                "profitTarget": 0, "excluded": [], "issues": [], "missing": [], "variance": [],
                "org": {"name": "AirLife — assigned scope", "ceo": "", "finance": "",
                        "gmGuide": org["gmGuide"], "inputsDue": org["inputsDue"],
                        "due": {d: v for d, v in org.get("due", {}).items() if d in depts},
                        "milestones": org.get("milestones", [])},
                "act27": [r for r in original.get("act27", []) if self.within(actor, r[0], r[3])],
                "act28": [r for r in original.get("act28", []) if self.within(actor, r[0], r[3])],
                "fy27": {"budget": {}, "actual": {}, "forecast": {}, "gpActual": [], "gpForecast": [],
                         "season": [1] * 12, "pat": {"budget": 0, "latest": 0},
                         "loads": {k: 0 for k in original["fy27"]["loads"]}, "note": "Assigned scope"},
            }
        overrides = self.read(db, "settings", "dates") or {}
        result["org"] = dict(result["org"])
        result["org"]["due"] = {**result["org"].get("due", {}),
                                **{k:v["date"] for k,v in overrides.items() if k in result["depts"]}}
        return result

    def checked_rows(self, actor, payload, status):
        rows = payload.get("rows")
        require(isinstance(rows, list) and len(rows) <= 1500 and (rows or status == "Draft"),
                422, "Provide up to 1,500 budget rows")
        dept, owner = payload.get("dept"), payload.get("owner")
        require(dept in self.baseline["depts"] and owner in self.baseline["owners"]
                and self.within(actor, dept, owner), 403, "Choose an assigned division and owner")
        clean, seen = [], set()
        for i, row in enumerate(rows, 1):
            require(isinstance(row, list) and len(row) >= 10, 422, f"Budget row {i}: invalid format")
            d, product, region, o, customer, month, vol, asp, cost, unit = row[:10]
            require((d, o) == (dept, owner), 403, f"Budget row {i}: outside the assigned division and owner")
            valid = (isinstance(product, str) and unit in self.baseline["products"].get(product, [])
                     and region in self.baseline["regions"] and isinstance(customer, str)
                     and 0 < len(customer.strip()) <= 200 and not customer.lstrip().startswith("(")
                     and type(month) is int and 0 <= month < 12 and all(map(amount, (vol, asp, cost)))
                     and vol * max(asp, cost) <= 1e16)
            require(valid, 422, f"Budget row {i}: invalid customer, month, unit, or amount")
            key = (d, o, customer.strip().casefold(), product, month)
            require(key not in seen, 422, f"Budget row {i}: duplicate line")
            seen.add(key)
            comment = row[12] if len(row) > 12 else ""
            require(isinstance(comment, str) and len(comment) <= 1000, 422, f"Budget row {i}: invalid comment")
            clean.append([d, product, region, o, customer.strip(), month, vol, asp, cost, unit, None, None, comment])
        return dept, owner, clean

    def submit(self, db, uid, actor, body):
        require(actor["role"] == "contributor", 403, "Contributor access required")
        status = body.get("status")
        require(status in ("Draft", "Submitted"), 422, "Invalid submission status")
        dept, owner, rows = self.checked_rows(actor, body, status)
        previous = self.read(db, "subs", uid) or {}
        require(previous.get("status") != "Submitted", 409, "This submission is awaiting review")
        at = stamp()
        filename = body.get("file", "")
        require(isinstance(filename, str) and len(filename) <= 255, 422, "Invalid filename")
        data = {"uid": uid, "dept": dept, "owner": owner, "rows": rows, "file": filename,
                "status": status, "updatedAt": at,
                "submittedAt": at if status == "Submitted" else previous.get("submittedAt"),
                "history": (previous.get("history", []) + [{"a":status,"by":uid,"at":at}])[-40:]}
        self.write(db, "subs", uid, data, uid, status)
        return data

    def decide(self, db, uid, actor, key, decision, body):
        require(actor["role"] in ("approver", "admin") and uid != key, 403, "Independent approver required")
        sub = self.read(db, "subs", key)
        require(sub and self.within(actor, sub["dept"], sub["owner"]), 404, "Submission not found")
        require(sub["status"] == "Submitted" and sub["updatedAt"] == body.get("revision"),
                409, "Submission changed. Reopen it before reviewing.")
        submitter = self.people.get(key)
        require(submitter and submitter["role"] == "contributor", 409, "Contributor assignment is missing")
        self.checked_rows(submitter, sub, "Submitted")
        note = body.get("note", "")
        require(isinstance(note, str) and len(note) <= 1000, 422, "Invalid review note")
        at = stamp()
        if decision == "approve":
            approved_key = slug(sub["dept"]) + "__" + slug(sub["owner"])
            prior = self.read(db, "approved", approved_key)
            require(not prior or (prior["dept"], prior["owner"]) == (sub["dept"], sub["owner"]),
                    409, "Budget key collision. Contact the budget administrator.")
            doc = {"dept": sub["dept"], "owner": sub["owner"], "rows": sub["rows"],
                   "by": uid, "at": at, "sub": key, "subAt": sub["updatedAt"],
                   "prevTotal": sum(r[6]*r[7] for r in prior["rows"]) if prior else None,
                   "prevAt": prior["at"] if prior else None, "prevBy": prior["by"] if prior else None}
            self.write(db, "approved", approved_key, doc, uid, "Replace approved scope")
        status = "Approved" if decision == "approve" else "Changes requested"
        sub.update(status=status, comment=note, reviewedBy=uid, reviewedAt=at, updatedAt=at)
        sub["history"] = (sub["history"] + [{"a":status,"by":uid,"at":at,"note":note}])[-40:]
        self.write(db, "subs", key, sub, uid, status)
        return sub

    def route(self, db, uid, actor, method, path, body):
        if path.startswith("/api/transfill"):
            from .sales import route
            return route(self, db, uid, actor, method, path, body)
        require(not (actor["role"] == "contributor" and actor.get("sales_intake") is True),
                403, "Use the separate transfill sales intake.")
        if method == "GET":
            if path == "/api/me":
                return {"id": uid, "role": actor["role"], "name": actor["name"], "pairs": actor.get("pairs", [])}
            if path == "/api/profiles":
                return {key: {"name": person["name"]} for key, person in self.people.items()
                        if key == uid or actor["role"] == "admin" or (
                            actor["role"] == "approver" and any(
                                self.within(actor, d, o) for d, o in person.get("pairs", [])))}
            if path == "/data.json":
                return self.baseline_for(db, actor)
            if path in ("/api/approved", "/api/subs"):
                collection = path.rsplit("/", 1)[-1]
                docs = self.store.list(db, collection)
                result = {}
                for key, doc in docs:
                    if self.within(actor, doc["dept"], doc["owner"]) and (
                            collection == "approved" or actor["role"] in ("admin", "approver") or key == uid):
                        result[key] = doc
                return result
            if path == "/api/dates":
                require(actor["role"] == "admin", 403, "Budget admin access required")
                return self.read(db, "settings", "dates") or {}
        if method == "PUT" and path == "/api/submission":
            return self.submit(db, uid, actor, body)
        if method == "POST" and path in ("/api/approve", "/api/request-changes"):
            key = body.get("id")
            require(isinstance(key,str), 422, "Missing submission ID")
            return self.decide(db,uid,actor,key,path.rsplit("/",1)[-1],body)
        if method == "PUT" and path == "/api/dates":
            require(actor["role"] == "admin", 403, "Budget admin access required")
            dept, day, source = body.get("division"), body.get("date"), body.get("source")
            require(dept in self.baseline["depts"] and isinstance(source,str) and 0 < len(source.strip()) <= 500,
                    422, "Division and source are required")
            try:
                require(isinstance(day,str) and date.fromisoformat(day).isoformat() == day, 422, "Use YYYY-MM-DD")
            except ValueError:
                raise Problem(422, "Use YYYY-MM-DD") from None
            dates = self.read(db,"settings","dates") or {}
            initial = self.baseline["org"]
            old_date = dates.get(dept, {}).get("date") or initial.get("due", {}).get(dept) or initial.get("inputsDue")
            dates[dept] = {"date":day,"previousDate":old_date,"source":source.strip(),"at":stamp(),"by":uid}
            self.write(db,"settings","dates",dates,uid,"Update due date")
            return dates[dept]
        raise Problem(404,"Page not found")

    def __call__(self, env, start):
        from http import HTTPStatus
        headers = [("Cache-Control","private, no-store"),("X-Content-Type-Options","nosniff"),
                   ("Referrer-Policy","no-referrer"),("X-Frame-Options","DENY"),
                   ("Content-Security-Policy",
                    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
                    "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")]
        try:
            uid = env.get("REMOTE_USER")
            require(uid,401,"Company sign-in required")
            actor = self.people.get(uid)
            require(actor and actor["role"] in ("admin","approver","viewer","contributor"),403,
                    "No budget portal assignment")
            method, path = env["REQUEST_METHOD"], env.get("PATH_INFO","/")
            if method == "GET" and not path.startswith("/api/") and path != "/data.json":
                sales_only = actor["role"] == "contributor" and actor.get("sales_intake") is True
                relative = ("sales.html" if sales_only else "index.html") if path == "/" else path.lstrip("/")
                if sales_only:
                    require(relative != "index.html" and relative not in ("app.js","server-adapter.js"),
                            403, "Use the separate sales intake.")
                asset = (WEB / relative).resolve()
                allowed = (relative in ("index.html","app.js","server-adapter.js","sales.html","sales.js","sales.css","transfill-template.xlsx") and asset.parent == WEB
                           or relative.startswith("vendor/") and asset.is_relative_to(WEB / "vendor"))
                require(allowed and asset.is_file(),404,"Page not found")
                data = asset.read_bytes()
                if relative == "index.html":
                    data = data.replace(b'src="local-adapter.js"',b'src="server-adapter.js"')
                    data = data.replace(b'</nav>',b'<a href="/sales.html">Transfill sales intake</a></nav>',1)
                mime = mimetypes.guess_type(asset.name)[0] or "application/octet-stream"
            else:
                body = {}
                if method != "GET":
                    require(method in ("PUT","POST") and env.get("HTTP_ORIGIN")==self.origin,403,"Invalid request origin")
                    require(env.get("CONTENT_TYPE","").split(";")[0]=="application/json",415,"JSON required")
                    try:
                        length = int(env.get("CONTENT_LENGTH","0"))
                        require(0 < length <= MAX_BODY,413,"Invalid request size")
                        body = json.loads(env["wsgi.input"].read(length))
                        require(isinstance(body,dict),422,"JSON object required")
                    except (ValueError, UnicodeError):
                        raise Problem(422,"Invalid JSON") from None
                with self.store.transaction(write=method != "GET") as db:
                    result = self.route(db,uid,actor,method,path,body)
                data, mime = dump(result).encode(),"application/json; charset=utf-8"
            status = 200
        except Problem as error:
            status = error.status
            data, mime = dump({"message":error.message}).encode(),"application/json; charset=utf-8"
        start(f"{status} {HTTPStatus(status).phrase}", headers + [("Content-Type",mime),("Content-Length",str(len(data)))])
        return [data]


def create_app():
    """Use a managed WSGI server behind AirLife's authenticated gateway."""
    required = ["AIRLIFE_BUDGET_DATA", "AIRLIFE_BUDGET_ACCOUNTS", "AIRLIFE_BUDGET_DB", "AIRLIFE_BUDGET_ORIGIN"]
    for name in required[:3]:
        value = Path(os.environ[name])
        if not value.is_absolute() or value.resolve().is_relative_to(WEB):
            raise RuntimeError(name + " must point to an absolute private path")
    baseline = json.loads(Path(os.environ[required[0]]).read_text())
    accounts = json.loads(Path(os.environ[required[1]]).read_text())
    # The legacy contributor workflow includes cost data and is not approved for
    # employee launch. Pilot runner instantiates Portal directly for synthetic tests.
    if any(a.get("role") == "contributor" and a.get("sales_intake") is not True for a in accounts.values()):
        raise RuntimeError("Production contributor accounts must use the reviewed sales intake; legacy cost-bearing upload is disabled.")
    if os.environ.get("AIRLIFE_BUDGET_CONFIG_APPROVED") != "yes":
        raise RuntimeError("IT and Finance must review the baseline and account map before enabling this deployment.")
    return Portal(baseline,accounts,os.environ[required[2]],os.environ[required[3]])
