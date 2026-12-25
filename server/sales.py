"""FY28 India Helium Transfill intake, separate from cost-bearing legacy budget."""
from .portal import require, amount, stamp

MONTHS = 12

def summarize(rows):
    months = [{"ghe": None, "lhe": None, "revenue": None} for _ in range(MONTHS)]
    for row in rows:
        for i, pair in enumerate(row["months"]):
            if pair is None:
                continue
            v, asp = pair
            item = months[i]
            key = row["product"].lower()
            item[key] = (item[key] or 0) + v
            item["revenue"] = (item["revenue"] or 0) + v * asp
    return months

def validate(rows):
    require(isinstance(rows, list) and 0 < len(rows) <= 60, 422, "Upload 1–60 customer/product rows.")
    clean, seen = [], set()
    for row in rows:
        require(isinstance(row, dict), 422, "Invalid customer row.")
        prod = row.get("product")
        require(prod in ("GHe", "LHe"), 422, "Only GHe and LHe are accepted.")
        data = {"product": prod}
        for field in ("customer","grade","region","business"):
            val = row.get(field)
            require(isinstance(val, str) and 0 < len(val.strip()) <= 200, 422, "Fill customer, product/grade, region and business type.")
            data[field] = val.strip()
        require(data["business"] in ("Existing","Potential"),422,"Choose Existing or Potential.")
        key = tuple(data[k].casefold() for k in ("customer","grade","region","business","product"))
        require(key not in seen,422,"Duplicate customer/product/region/business row.")
        seen.add(key)
        months = row.get("months")
        require(isinstance(months,list) and len(months)==12,422,"Provide April–March inputs.")
        for pair in months:
            require(pair is None or (isinstance(pair,list) and len(pair)==2 and all(map(amount,pair))
                    and pair[0]*pair[1]<=1e16),422,"Provide both volume and ASP as non-negative numbers, or leave both blank.")
        require(any(p is not None for p in months),422,"Each customer row needs a monthly plan.")
        data["months"] = months
        clean.append(data)
    return clean

def route(portal, db, uid, actor, method, path, body):
    contributor = actor["role"] == "contributor" and actor.get("sales_intake") is True
    reviewer = actor["role"] in ("admin","approver")
    require(contributor or reviewer,403,"Transfill sales access required.")
    if method=="GET" and path=="/api/transfill":
        items = []
        for key, doc in portal.store.list(db,"transfill"):
            if portal.within(actor,doc["dept"],doc["owner"]) and (reviewer or key==uid):
                items.append(doc)
        return {"role":actor["role"],"name":actor["name"],"plans":items}
    if method=="PUT" and path=="/api/transfill":
        require(contributor,403,"Sales owner access required.")
        require(len(actor["pairs"])==1,403,"Assign one owner and division.")
        dept, owner = actor["pairs"][0]
        prior = portal.read(db,"transfill",uid) or {}
        require(prior.get("status")!="Submitted",409,"Awaiting review.")
        rows = validate(body.get("rows"))
        filename = body.get("file")
        require(isinstance(filename,str) and len(filename)<=255,422,"Invalid file name.")
        data = {"id":uid,"dept":dept,"owner":owner,"status":"Submitted","file":filename,
                "rows":rows,"months":summarize(rows),"revision":stamp()}
        portal.write(db,"transfill",uid,data,uid,"Submit transfill sales")
        return data
    if method=="POST" and path=="/api/transfill/review":
        require(reviewer,403,"Approval access required.")
        key=body.get("id")
        require(isinstance(key,str) and key!=uid,403,"Independent approver required.")
        doc=portal.read(db,"transfill",key)
        require(doc and portal.within(actor,doc["dept"],doc["owner"]),404,"Plan not found.")
        require(doc["revision"]==body.get("revision") and doc["status"]=="Submitted",409,"Refresh before reviewing.")
        status=body.get("status")
        require(status in ("Approved","Changes requested"),422,"Invalid decision.")
        doc.update(status=status,revision=stamp(),reviewedBy=uid)
        portal.write(db,"transfill",key,doc,uid,status+" transfill sales")
        return doc
    require(False,404,"Page not found")
