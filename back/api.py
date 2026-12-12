"""noy@web CRUD API — collections / requests / envs / env vars + secrets.

JSON blueprint mounted under /api (the HST_API_PREFIX, e.g. '/noy', is stripped
by PrefixMiddleware). Secret VALUES are never returned here — /api/secrets is a
separate endpoint behind a bearer token (NOY_SECRETS_TOKEN): urls and other
non-secret vars are low-sensitivity CRUD, secrets get the stronger auth check.
"""
import functools
import json

from flask import Blueprint, jsonify, request

import db
from config import NOY_SECRETS_TOKEN

api_bp = Blueprint("api", __name__, url_prefix="/api")

METHODS = ("GET", "POST", "PUT", "PATCH", "DELETE")


def _json_body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else None


def _bad(msg, code=400):
    return jsonify({"error": msg}), code


# ── collections ──────────────────────────────────────────────────────────────

def _clean_source(data):
    """Optional openapi-import origin URL (drives the sync feature)."""
    source = (data.get("source") or "").strip()
    return source or None


@api_bp.get("/collections")
def list_collections():
    """List all collections with their saved requests (ordered)."""
    cols = db.query("SELECT * FROM collections ORDER BY pos, id")
    reqs = db.query("SELECT * FROM http_requests ORDER BY pos, id")
    by_col = {}
    for row in reqs:
        by_col.setdefault(row["collection_id"], []).append(db.row_to_request(row))
    return jsonify([
        {"id": c["id"], "name": c["name"], "pos": c["pos"], "source": c.get("source"),
         "requests": by_col.get(c["id"], [])}
        for c in cols
    ])


@api_bp.post("/collections")
def create_collection():
    """Create a collection: {"name", "source"?} → 201 {id, name, pos, source, requests: []}.
    openapi-body: {"name": "my collection", "source": "https://feat.twc1.net"}
    """
    data = _json_body() or {}
    name = (data.get("name") or "").strip()
    if not name:
        return _bad('"name" is required')
    pos = int(data.get("pos") or 0)
    source = _clean_source(data)
    cid = db.execute(
        "INSERT INTO collections (name, pos, source) VALUES (%s, %s, %s)", (name, pos, source))
    return jsonify({"id": cid, "name": name, "pos": pos, "source": source, "requests": []}), 201


@api_bp.put("/collections/<int:cid>")
def update_collection(cid):
    """Update a collection: {"name"} and/or {"source"} → 200 {id, name, source}."""
    data = _json_body() or {}
    sets, args = [], []
    if "name" in data:
        name = (data.get("name") or "").strip()
        if not name:
            return _bad('"name" is required')
        sets.append("name = %s")
        args.append(name)
    if "source" in data:
        source = _clean_source(data)
        sets.append("source = %s")
        args.append(source)
    if not sets:
        return _bad("nothing to update")
    args.append(cid)
    db.execute(f"UPDATE collections SET {', '.join(sets)} WHERE id = %s", tuple(args))
    row = db.query("SELECT * FROM collections WHERE id = %s", (cid,), one=True)
    if not row:
        return _bad("collection not found", 404)
    return jsonify({"id": row["id"], "name": row["name"], "source": row.get("source")})


@api_bp.delete("/collections/<int:cid>")
def delete_collection(cid):
    """Delete a collection and (cascade) all its requests → {"ok": true}."""
    db.execute("DELETE FROM collections WHERE id = %s", (cid,))
    return jsonify({"ok": True})


# ── requests ─────────────────────────────────────────────────────────────────

def _clean_request(data, partial=False):
    out = {}
    if not partial or "name" in data:
        out["name"] = (data.get("name") or "").strip()
        if not out["name"]:
            return None, '"name" is required'
    if not partial or "method" in data:
        method = (data.get("method") or "GET").upper()
        if method not in METHODS:
            return None, '"method" must be one of ' + ', '.join(METHODS)
        out["method"] = method
    if not partial or "url" in data:
        out["url"] = data.get("url") or ""
    if not partial or "headers" in data:
        headers = data.get("headers")
        if headers is None:
            out["headers"] = []
        elif isinstance(headers, list) and all(
            isinstance(h, dict) and isinstance(h.get("key"), str) and isinstance(h.get("value"), str)
            for h in headers
        ):
            out["headers"] = headers
        else:
            return None, '"headers" must be a list of {key, value}'
    if not partial or "body" in data:
        out["body"] = str(data.get("body") or "")
    if not partial or "specName" in data:
        spec_name = data.get("specName")
        out["spec_name"] = spec_name.strip() if isinstance(spec_name, str) and spec_name.strip() else None
    if not partial or "pos" in data:
        out["pos"] = int(data.get("pos") or 0)
    if partial and "collectionId" in data and data["collectionId"] is not None:
        try:
            cid = int(data["collectionId"])
        except (TypeError, ValueError):
            return None, '"collectionId" must be an integer'
        if not db.query("SELECT id FROM collections WHERE id = %s", (cid,), one=True):
            return None, "collection not found"
        out["collection_id"] = cid
    return out, None


@api_bp.post("/collections/<int:cid>/requests")
def create_request(cid):
    """Create a saved request in a collection: {name, method(get|post), url, headers[{key,value}], body} → 201 row."""
    if not db.query("SELECT id FROM collections WHERE id = %s", (cid,), one=True):
        return _bad("collection not found", 404)
    data = _json_body() or {}
    clean, err = _clean_request(data)
    if err:
        return _bad(err)
    rid = db.execute(
        "INSERT INTO http_requests (collection_id, name, method, url, headers, body, pos, spec_name)"
        " VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
        (cid, clean["name"], clean["method"], clean["url"],
         json.dumps(clean["headers"]), clean["body"], clean["pos"], clean.get("spec_name")),
    )
    row = db.query("SELECT * FROM http_requests WHERE id = %s", (rid,), one=True)
    return jsonify(db.row_to_request(row)), 201


@api_bp.put("/requests/<int:rid>")
def update_request(rid):
    """Partial-update a saved request (any of collectionId/name/method/url/headers/body) → 200 row."""
    data = _json_body() or {}
    clean, err = _clean_request(data, partial=True)
    if err:
        return _bad(err)
    if not clean:
        return _bad("nothing to update")
    sets, args = [], []
    for col in ("collection_id", "name", "method", "url", "body", "pos", "spec_name"):
        if col in clean:
            sets.append(f"{col} = %s")
            args.append(clean[col])
    if "headers" in clean:
        sets.append("headers = %s")
        args.append(json.dumps(clean["headers"]))
    args.append(rid)
    db.execute(f"UPDATE http_requests SET {', '.join(sets)} WHERE id = %s", tuple(args))
    row = db.query("SELECT * FROM http_requests WHERE id = %s", (rid,), one=True)
    if not row:
        return _bad("request not found", 404)
    return jsonify(db.row_to_request(row))


@api_bp.delete("/requests/<int:rid>")
def delete_request(rid):
    """Delete a saved request → {"ok": true}."""
    db.execute("DELETE FROM http_requests WHERE id = %s", (rid,))
    return jsonify({"ok": True})


# ── envs + vars (secret values redacted) ─────────────────────────────────────

@api_bp.get("/envs")
def list_envs():
    """List envs with their vars; secret VALUES redacted to {secret: true, value: null}."""
    envs = db.query("SELECT * FROM envs ORDER BY id")
    for e in envs:
        e["vars"] = [db.row_to_env_var(v) for v in db.query(
            "SELECT * FROM env_vars WHERE env_id = %s ORDER BY `key`", (e["id"],))]
    return jsonify([{"id": e["id"], "name": e["name"], "vars": e["vars"]} for e in envs])


@api_bp.post("/envs")
def create_env():
    """Create an env: {"name"} (dev, prod, …) → 201 {id, name, vars: []}."""
    data = _json_body() or {}
    name = (data.get("name") or "").strip()
    if not name:
        return _bad('"name" is required')
    try:
        eid = db.execute("INSERT INTO envs (name) VALUES (%s)", (name,))
    except Exception:
        return _bad("env already exists", 409)
    return jsonify({"id": eid, "name": name, "vars": []}), 201


@api_bp.put("/envs/<int:eid>")
def update_env(eid):
    """Rename an env: {"name"} → 200 {id, name}."""
    data = _json_body() or {}
    name = (data.get("name") or "").strip()
    if not name:
        return _bad('"name" is required')
    try:
        db.execute("UPDATE envs SET name = %s WHERE id = %s", (name, eid))
    except Exception:
        return _bad("env already exists", 409)
    return jsonify({"id": eid, "name": name})


@api_bp.delete("/envs/<int:eid>")
def delete_env(eid):
    """Delete an env and (cascade) all its vars → {"ok": true}."""
    db.execute("DELETE FROM envs WHERE id = %s", (eid,))
    return jsonify({"ok": True})


@api_bp.put("/envs/<int:eid>/vars")
def put_env_vars(eid):
    """Replace the full var list for an env. Secret rows carry the real value
    ONLY here on write; reads (GET /api/envs) redact them. Write of a secret
    value does not require the token — the browser UI holds the token only to
    READ secrets back; a compromise of write access cannot leak existing
    secrets. (Reads of values are the sensitive direction.) Rows may carry
    projectId (null/'any' = no project; deleting a project SET NULLs its vars)."""
    if not db.query("SELECT id FROM envs WHERE id = %s", (eid,), one=True):
        return _bad("env not found", 404)
    data = _json_body() or {}
    rows = data.get("vars")
    if not isinstance(rows, list):
        return _bad('"vars" must be a list')
    project_ids = {p["id"] for p in db.query("SELECT id FROM projects")}
    clean = []
    for r in rows:
        if not isinstance(r, dict) or not isinstance(r.get("key"), str) or not r["key"].strip():
            return _bad('each var needs a string "key"')
        value = r.get("value")
        project_id = r.get("projectId")
        if project_id is not None and project_id not in project_ids:
            return _bad(f'unknown projectId {project_id}')
        # value=null on a secret row = "unchanged" (GET /api/envs redacts secrets,
        # so the UI round-trips null for untouched secret inputs) - keep the
        # stored value instead of blanking it.
        clean.append((r["key"].strip(), value if isinstance(value, str) else None,
                      1 if r.get("isSecret") else 0, project_id))
    old_secret_values = {r["key"]: r["value"] for r in db.query(
        "SELECT `key`, value FROM env_vars WHERE env_id = %s AND is_secret = 1", (eid,))}
    db.execute("DELETE FROM env_vars WHERE env_id = %s", (eid,))
    for key, value, is_secret, project_id in clean:
        if value is None:
            value = old_secret_values.get(key, "") if is_secret else ""
        db.execute(
            "INSERT INTO env_vars (env_id, `key`, value, is_secret, project_id) VALUES (%s, %s, %s, %s, %s)",
            (eid, key, value, is_secret, project_id),
        )
    env = db.query("SELECT * FROM envs WHERE id = %s", (eid,), one=True)
    env["vars"] = [db.row_to_env_var(v) for v in db.query(
        "SELECT * FROM env_vars WHERE env_id = %s ORDER BY `key`", (eid,))]
    return jsonify({"id": env["id"], "name": env["name"], "vars": env["vars"]})


# ── projects ─────────────────────────────────────────────────────────────────

@api_bp.get("/projects")
def list_projects():
    """List projects → [{id, name}] (vars reference them via projectId)."""
    return jsonify([{"id": p["id"], "name": p["name"]}
                    for p in db.query("SELECT * FROM projects ORDER BY name")])


@api_bp.post("/projects")
def create_project():
    """Create a project: {"name"} → 201 {id, name}."""
    data = _json_body() or {}
    name = (data.get("name") or "").strip()
    if not name:
        return _bad('"name" is required')
    try:
        pid = db.execute("INSERT INTO projects (name) VALUES (%s)", (name,))
    except Exception:
        return _bad("project already exists", 409)
    return jsonify({"id": pid, "name": name}), 201


@api_bp.put("/projects/<int:pid>")
def update_project(pid):
    """Rename a project: {"name"} → 200 {id, name}."""
    data = _json_body() or {}
    name = (data.get("name") or "").strip()
    if not name:
        return _bad('"name" is required')
    try:
        db.execute("UPDATE projects SET name = %s WHERE id = %s", (name, pid))
    except Exception:
        return _bad("project already exists", 409)
    return jsonify({"id": pid, "name": name})


@api_bp.delete("/projects/<int:pid>")
def delete_project(pid):
    """Delete a project (its vars fall back to 'any' via ON DELETE SET NULL)."""
    db.execute("DELETE FROM projects WHERE id = %s", (pid,))
    return jsonify({"ok": True})


# ── secrets (stronger auth) ──────────────────────────────────────────────────

def secrets_auth(view):
    @functools.wraps(view)
    def wrapper(*args, **kwargs):
        if not NOY_SECRETS_TOKEN:
            return _bad("secrets API disabled (NOY_SECRETS_TOKEN is not set)", 503)
        auth = request.headers.get("Authorization", "")
        if auth != f"Bearer {NOY_SECRETS_TOKEN}":
            return _bad("invalid secrets token", 401)
        return view(*args, **kwargs)

    return wrapper


@api_bp.get("/secrets")
@secrets_auth
def get_secrets():
    """All secret values as { "<envId>:<key>": value } (bearer-token gated).
    openapi-auth: Authorization: Bearer {{secrets_token}}
    """
    rows = db.query("SELECT env_id, `key`, value FROM env_vars WHERE is_secret = 1")
    return jsonify({f"{r['env_id']}:{r['key']}": r["value"] or "" for r in rows})


@api_bp.put("/secrets")
@secrets_auth
def put_secrets():
    """Upsert secret values { "<envId>:<key>": value }; the var row must already
    exist and be flagged secret (vars themselves are managed via /api/envs)."""
    data = _json_body() or {}
    updated = 0
    for ref, value in (data or {}).items():
        try:
            env_id, key = ref.split(":", 1)
            env_id = int(env_id)
        except ValueError:
            return _bad(f'bad secret ref "{ref}" (expected "<envId>:<key>")')
        if not isinstance(value, str):
            return _bad(f'bad value for "{ref}" (must be string)')
        db.execute(
            "UPDATE env_vars SET value = %s WHERE env_id = %s AND `key` = %s AND is_secret = 1",
            (value, env_id, key),
        )
        updated += 1
    return jsonify({"ok": True, "updated": updated})
