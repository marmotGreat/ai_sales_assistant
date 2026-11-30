"""First-review evidence and execution times for the single-operator dashboard."""
import json
from bisect import bisect_left

from business import Invalid
import prototype_store as store


SCHEMA = """
CREATE TABLE IF NOT EXISTS field_reviews(
    scope TEXT, inquiry TEXT, item TEXT, field TEXT, proposed TEXT, confirmed TEXT,
    stamp INTEGER, anchor TEXT, PRIMARY KEY(scope,inquiry,item,field)
);
CREATE INDEX IF NOT EXISTS field_review_window ON field_reviews(scope,stamp);
"""


def confirm(scope, payload):
    inquiry, fields = payload.get("inquiry"), payload.get("fields")
    if not isinstance(fields, list) or not 1 <= len(fields) <= 2400:
        raise Invalid("Select the extracted fields to confirm.")
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        if not con.execute("SELECT 1 FROM assignments WHERE scope=? AND inquiry=?", (scope, inquiry)).fetchone():
            raise Invalid("Choose an inquiry in this project.")
        stamp = store.timestamp()
        added = 0
        for row in fields:
            if not isinstance(row, dict):
                raise Invalid("Invalid review field.")
            item, field = row.get("item"), row.get("field")
            predicted, final, anchor = row.get("proposed"), row.get("confirmed"), row.get("anchor") or {}
            if not isinstance(item, str) or not 0 < len(item) <= 500 or field not in ("sku", "qty"):
                raise Invalid("Invalid review field.")
            if not isinstance(anchor, dict) or len(store.dump(anchor)) > 300:
                raise Invalid("Invalid source location.")
            valid = (lambda v: type(v) is int and 1 <= v <= 999999) if field == "qty" else (lambda v: isinstance(v, str) and 0 < len(v) <= 160)
            if not valid(final) or (predicted is not None and not valid(predicted)):
                raise Invalid("Resolve this field before confirming.")
            added += con.execute(
                "INSERT OR IGNORE INTO field_reviews VALUES(?,?,?,?,?,?,?,?)",
                (scope, inquiry, item, field, store.dump(predicted), store.dump(final), stamp, store.dump(anchor))
            ).rowcount
        if added:
            store.event(con, scope, inquiry, "reviewFields", "", str(added), "Operator")
    return {"added": added}


def records(scope):
    with store.db() as con:
        reviews = [
            dict(inquiry=r["inquiry"], item=r["item"], field=r["field"], proposed=json.loads(r["proposed"]),
                 confirmed=json.loads(r["confirmed"]), stamp=r["stamp"], anchor=json.loads(r["anchor"]))
            for r in con.execute("SELECT * FROM field_reviews WHERE scope=? ORDER BY stamp DESC,item,field", (scope,))
        ]
        jobs = con.execute("""
            SELECT b.id,b.project,b.inquiry,b.created,count(*) AS total,
                   count(r.result) AS done,max(json_extract(r.result,'$.checked')) AS finish,
                   sum(CASE WHEN r.status IN ('unknown','short','out','unavailable') THEN 1 ELSE 0 END) AS exceptions
            FROM checks b JOIN check_rows r ON b.id=r.job WHERE b.scope=?
            GROUP BY b.id ORDER BY b.created DESC
        """, (scope,)).fetchall()
        return {"reviews": reviews, "checks": [dict(r) for r in jobs]}


def shortage_checks(scope):
    """Latest measured shortage per order, model and Shanghai business day."""
    with store.db() as con:
        rows=con.execute("""
            WITH measured AS (
                SELECT b.project,b.inquiry,r.product,r.need AS needed,r.status,
                       json_extract(r.result,'$.onHand') AS onHand,
                       json_extract(r.result,'$.manufacturerId') AS manufacturerId,
                       json_extract(r.result,'$.checked') AS checked,b.created,b.rowid AS sequence
                FROM checks b JOIN check_rows r ON b.id=r.job
                WHERE b.scope=? AND r.result IS NOT NULL
            ), ranked AS (
                SELECT *,row_number() OVER (
                    PARTITION BY date(checked/1000,'unixepoch','+8 hours'),project,inquiry,product
                    ORDER BY checked DESC,created DESC,sequence DESC
                ) AS latest FROM measured
            )
            SELECT project,inquiry,product,needed,onHand,checked,manufacturerId
            FROM ranked WHERE latest=1 AND status IN ('short','out')
            ORDER BY checked DESC,product
        """,(scope,))
        result=[dict(row) for row in rows]
        changes={}
        for event in con.execute("SELECT stamp,new FROM events WHERE scope=? AND inquiry='inventory' AND label='manufacturer' ORDER BY stamp,rowid",(scope,)):
            parts=event["new"].split(" ",2)
            if len(parts)>=2:changes.setdefault(parts[0],[]).append((event["stamp"],parts[1]))
        for row in result:
            # Older checks predate manufacturer snapshots. Use the assignment in effect at close.
            history=changes.get(row["product"],[])
            end=((row["checked"]+28_800_000)//86_400_000+1)*86_400_000-28_800_000
            index=bisect_left(history,end,key=lambda item:item[0])-1
            if index>=0:row["manufacturerId"]=history[index][1]
        return result
