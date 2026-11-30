"""Persist operator edits individually so independent tabs can edit different orders."""
import json

from flask import abort

from business import Invalid
import prototype_store as store

SECTIONS = {"quotes","layouts","orders","history","confirmed","stock","supplierThreads","supplierMail",
            "supplierRecipients","supplierSelections","supplierExclusions","quoteReplies"}


def snapshot(con, scope):
    row = con.execute("SELECT version,payload FROM desk_records WHERE scope=?", (scope,)).fetchone()
    return {"version":row[0],"records":json.loads(row[1])} if row else {"version":0,"records":{}}


def save(scope, payload):
    changes = payload.get("changes")
    if not isinstance(changes,list) or not 1 <= len(changes) <= 2000:
        raise Invalid("无效的工作台修改。")
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        current = snapshot(con,scope)
        for change in changes:
            if not isinstance(change,dict):raise Invalid("无效的记录。")
            section, key = change.get("section"), change.get("key")
            if (not isinstance(section,str) or section not in SECTIONS or not isinstance(key,str)
                    or not 1 <= len(key) <= 12000 or key in ("__proto__","constructor","prototype")):
                raise Invalid("无效的记录标识。")
            entries = current["records"].setdefault(section,{})
            if entries.get(key) == change.get("after"):continue
            if entries.get(key) != change.get("before"):
                abort(409,description="同一记录已在其他窗口修改，请核对服务器版本。")
            if change.get("after") is None:entries.pop(key,None)
            else:entries[key] = change["after"]
        encoded = store.dump(current["records"])
        if len(encoded.encode()) > 24_000_000:raise Invalid("工作台记录超过存储上限。")
        current["version"] += 1
        con.execute("INSERT INTO desk_records VALUES(?,?,?) ON CONFLICT(scope) DO UPDATE SET version=excluded.version,payload=excluded.payload",
                    (scope,current["version"],encoded))
        return current
