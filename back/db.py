"""MySQL storage for noy@web (collections / requests / envs / env vars).

Timeweb MySQL (creds in DB_* env rows) — no local files, no ORM: pymysql with a
tiny queue-based pool. Schema is created on boot (CREATE TABLE IF NOT EXISTS),
utf8mb4 everywhere. Saved requests live in `http_requests` — the DB already has
a legacy `requests` table (old node build's response history log) that is left
untouched.
"""
import json
import os
import threading

import pymysql

from config import DB_DATABASE, DB_HOST, DB_PASSWORD, DB_PORT, DB_USER

_pool = None
_pool_lock = threading.Lock()
POOL_SIZE = 3

SCHEMA = """
CREATE TABLE IF NOT EXISTS collections (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(190) NOT NULL,
  pos INT NOT NULL DEFAULT 0,
  source VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS http_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  collection_id INT NOT NULL,
  name VARCHAR(190) NOT NULL,
  method ENUM('GET', 'POST', 'PUT', 'PATCH', 'DELETE') NOT NULL DEFAULT 'GET',
  url TEXT NOT NULL,
  headers JSON NULL,
  body MEDIUMTEXT NULL,
  pos INT NOT NULL DEFAULT 0,
  spec_name VARCHAR(190) NULL,
  FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS envs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS projects (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(190) NOT NULL UNIQUE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS env_vars (
  id INT AUTO_INCREMENT PRIMARY KEY,
  env_id INT NOT NULL,
  `key` VARCHAR(190) NOT NULL,
  value TEXT NULL,
  is_secret TINYINT(1) NOT NULL DEFAULT 0,
  project_id INT NULL,
  UNIQUE KEY uq_env_key (env_id, `key`),
  FOREIGN KEY (env_id) REFERENCES envs(id) ON DELETE CASCADE,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
"""


def enabled():
    """DB storage is on only when DB_HOST/DB_DATABASE are configured."""
    return bool(DB_HOST and DB_DATABASE)


def _connect():
    return pymysql.connect(
        host=DB_HOST,
        port=DB_PORT,
        user=DB_USER,
        password=DB_PASSWORD,
        database=DB_DATABASE,
        charset="utf8mb4",
        autocommit=True,
        cursorclass=pymysql.cursors.DictCursor,
    )


def _get_conn():
    global _pool
    with _pool_lock:
        if _pool is None:
            _pool = []
        while _pool:
            conn = _pool.pop()
            if conn.open:
                try:
                    conn.ping(reconnect=True)  # remote MySQL drops idle conns
                except Exception:
                    conn.close()
                    continue
                return conn
        return _connect()


def _put_conn(conn):
    with _pool_lock:
        if _pool is not None and len(_pool) < POOL_SIZE and conn.open:
            _pool.append(conn)
            return
    conn.close()


def _with_conn(fn):
    """Run fn(cursor); retry once on a lost connection (stale socket race)."""
    for attempt in (1, 2):
        conn = _get_conn()
        try:
            with conn.cursor() as cur:
                return fn(cur)
        except pymysql.err.OperationalError:
            if attempt == 2:
                raise
            conn.close()
            conn = None
        finally:
            if conn is not None:
                _put_conn(conn)


def query(sql, args=None, one=False):
    """Run a single statement; returns list of row dicts (or one/None)."""
    rows = _with_conn(lambda cur: (cur.execute(sql, args or ()), cur.fetchall())[1])
    return (rows[0] if rows else None) if one else rows


def execute(sql, args=None):
    """Run a write statement; returns the new row id."""
    return _with_conn(lambda cur: (cur.execute(sql, args or ()), cur.lastrowid)[1])


# Columns added after a table already existed in prod (MySQL has no
# ADD COLUMN IF NOT EXISTS) — checked against information_schema, then ALTERed.
ENSURED_COLUMNS = [
    ("collections", "source", "VARCHAR(500) NULL"),  # openapi import origin, for sync
    ("http_requests", "spec_name", "VARCHAR(190) NULL"),  # spec summary at import/sync time — distinguishes user renames (conflict) from backend renames (update)
    ("env_vars", "project_id", "INT NULL"),  # var ownership: NULL = 'any'; FK added below (MODIFY can't add it)
]

# Enum widened after launch (import collapsed PUT/PATCH/DELETE to POST and sync
# flagged the difference) — checked against the live COLUMN_TYPE, then MODIFYd.
TARGET_METHOD_ENUM = ("GET", "POST", "PUT", "PATCH", "DELETE")


def migrate():
    """Create tables + ensure evolved columns on boot (idempotent)."""
    conn = _get_conn()
    try:
        with conn.cursor() as cur:
            for stmt in filter(str.strip, SCHEMA.split(";")):
                cur.execute(stmt)
            for table, column, ddl in ENSURED_COLUMNS:
                cur.execute(
                    "SELECT 1 FROM information_schema.columns"
                    " WHERE table_schema = DATABASE() AND table_name = %s AND column_name = %s",
                    (table, column),
                )
                if not cur.fetchone():
                    cur.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")
            cur.execute(
                "SELECT column_type FROM information_schema.columns"
                " WHERE table_schema = DATABASE() AND table_name = 'http_requests' AND column_name = 'method'"
            )
            row = cur.fetchone()
            if row and "DELETE" not in row["column_type"].upper():
                enum = "', '".join(TARGET_METHOD_ENUM)
                cur.execute(f"ALTER TABLE http_requests MODIFY method ENUM('{enum}') NOT NULL DEFAULT 'GET'")
            # env_vars.project_id FK (ADD COLUMN ensure above can't attach it)
            cur.execute(
                "SELECT 1 FROM information_schema.key_column_usage"
                " WHERE table_schema = DATABASE() AND table_name = 'env_vars' AND column_name = 'project_id'"
                " AND referenced_table_name IS NOT NULL"
            )
            if not cur.fetchone():
                cur.execute(
                    "ALTER TABLE env_vars ADD CONSTRAINT fk_env_vars_project"
                    " FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL"
                )
    finally:
        _put_conn(conn)


# ── row (de)serialization ────────────────────────────────────────────────────

def row_to_request(row):
    return {
        "id": row["id"],
        "collectionId": row["collection_id"],
        "name": row["name"],
        "method": row["method"],
        "url": row["url"],
        "headers": json.loads(row["headers"]) if row["headers"] else [],
        "body": row["body"] or "",
        "pos": row["pos"],
        "specName": row.get("spec_name"),
    }


def row_to_env_var(row):
    out = {
        "id": row["id"],
        "envId": row["env_id"],
        "key": row["key"],
        "isSecret": bool(row["is_secret"]),
        "projectId": row.get("project_id"),  # None = 'any'
    }
    if out["isSecret"]:
        out["value"] = None  # real value lives behind /api/secrets only
        out["secret"] = True
    else:
        out["value"] = row["value"] or ""
    return out
