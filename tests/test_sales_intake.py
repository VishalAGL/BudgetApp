import copy
import unittest
import test_private_portal as legacy
DATA, PEOPLE, ORIGIN = legacy.DATA, legacy.PEOPLE, legacy.ORIGIN
from server.portal import Portal
from tools.backup_db import backup
from pathlib import Path

class TransfillTest(legacy.PrivatePortalTest):
    def setUp(self):
        super().setUp()
        people=copy.deepcopy(PEOPLE)
        for k in ("owner-a","owner-b"):
            people[k]["sales_intake"]=True
        self.portal=Portal(DATA,people,self.db,ORIGIN)

    def test_intake(self):
        for path in ("/data.json","/api/approved","/api/subs","/api/submission","/index.html"):
            self.assertEqual(self.call(path,"owner-a")[0],403)
        self.assertIn(b"Transfill sales",self.call("/","owner-a")[1])
        self.assertEqual(self.call("/api/transfill")[0],401)
        row={"customer":"Test customer","grade":"5.0","region":"West","business":"Existing","product":"GHe","months":[[100,250]]+[None]*11}
        payload={"file":"synthetic.xlsx","rows":[row]}
        self.assertEqual(self.put("/api/transfill","editor",payload)[0],403)
        invalid=copy.deepcopy(payload); invalid["rows"][0]["months"][0]=[100,None]
        self.assertEqual(self.put("/api/transfill","owner-a",invalid)[0],422)
        invalid=copy.deepcopy(payload); invalid["rows"][0]["product"]="Bulk"
        self.assertEqual(self.put("/api/transfill","owner-a",invalid)[0],422)
        status,plan=self.put("/api/transfill","owner-a",payload)
        self.assertEqual(status,200)
        self.assertEqual(plan["months"][0],{"ghe":100,"lhe":None,"revenue":25000})
        self.assertEqual(plan["months"][1],{"ghe":None,"lhe":None,"revenue":None})
        self.assertEqual(self.call("/api/transfill","owner-b")[1]["plans"],[])
        self.assertEqual(self.call("/api/transfill","other-editor")[1]["plans"],[])
        decision={"id":"owner-a","revision":plan["revision"],"status":"Approved"}
        self.assertEqual(self.post("/api/transfill/review","owner-a",decision)[0],403)
        self.assertEqual(self.post("/api/transfill/review","other-editor",decision)[0],404)
        self.assertEqual(self.post("/api/transfill/review","editor",decision)[1]["status"],"Approved")
        self.assertEqual(self.post("/api/transfill/review","editor",decision)[0],409)
        destination=Path(self.db).with_name("backup.sqlite3")
        backup(self.db,destination)
        restored=Portal(DATA,self.portal.people,str(destination),ORIGIN)
        self.portal=restored
        self.assertEqual(self.call("/api/transfill","owner-a")[1]["plans"][0]["status"],"Approved")
        with restored.connect() as db:
            self.assertEqual(db.execute("select count(*) from audit").fetchone()[0],2)
# Only run the new test; inherited legacy tests assume legacy contributor access.
for name in dir(legacy.PrivatePortalTest):
    if name.startswith("test_"):
        setattr(TransfillTest,name,None)
