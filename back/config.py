"""Settings — loaded from .env (dotenv), safe api v2 naming.

safe api v2 (../know/entries/safe-api-v2.md): hosting placement rows are HST_*
(HST_PORT, HST_API_PREFIX), app runtime rows are PRJ_* (PRJ_HOST, PRJ_WAKE_*),
and feat loader/slot config stays FEAT_* (FEAT_THRU, FEAT_URL). Unprefixed
fallbacks keep local runs simple. Keys are documented in .env.example.
"""
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env")


def _prj(name):
    """PRJ_-prefixed safe v2 row first, unprefixed fallback for local dev."""
    return os.environ.get("PRJ_" + name) or os.environ.get(name) or ""


def _int(name, default):
    raw = os.environ.get(name, "").strip()
    try:
        return int(raw) if raw else default
    except ValueError:
        return default


def _prj_int(name, default):
    raw = _prj(name).strip()
    try:
        return int(raw) if raw else default
    except ValueError:
        return default


def _prefix(raw):
    p = (raw or "").strip().rstrip("/")
    if not p:
        return ""
    return p if p.startswith("/") else "/" + p


# Hosting placement (safe v2 HST_*; unprefixed PORT fallback locally)
PORT = _int("HST_PORT", 0) or _int("PORT", 3211)  # same default the node build used
API_PREFIX = _prefix(os.environ.get("HST_API_PREFIX"))

# App runtime config (safe v2 PRJ_*; unprefixed fallback locally)
HOST = _prj("HOST") or "0.0.0.0"

# The render.com backend this service exists to wake (full URL, incl. path).
WAKE_TARGET = _prj("WAKE_TARGET") or None

# Timings in ms, ported from back-nodejs-backup/utils/wakeServer.js defaults:
WAKE_TOTAL_WAIT_MS = _prj_int("WAKE_TOTAL_WAIT_MS", 185000)  # total budget (~3 min)
WAKE_PROBE_PAUSE_MS = _prj_int("WAKE_PROBE_PAUSE_MS", 60000)  # silent pause between probes
WAKE_CHECK_TIMEOUT_MS = _prj_int("WAKE_CHECK_TIMEOUT_MS", 10000)  # per-probe timeout

# feat features mount via the backend-slots loader (features/loader.py) reading
# FEAT_<ID>_SLOT / _VERSION / _MOUNT rows directly from the environment — the
# app code no longer toggles features itself (FEAT_THRU flag retired with it).

# feat host serving the web-component bundles for the '/' page (version-display badge).
FEAT_URL = (os.environ.get("FEAT_URL") or "https://feat.twc1.net").rstrip("/")

# noy@web storage: Timeweb MySQL. DB_* rows enable the /api CRUD + secrets
# endpoints (app.py skips them entirely when DB_HOST/DB_DATABASE are unset).
# PRJ_DB_* fallbacks: safe's deploy writes the project's static DB fields as
# PRJ_DB_HOST/_DATABASE/_USERNAME/_PASSWORD (v2 entity prefixes).
DB_HOST = (os.environ.get("DB_HOST") or os.environ.get("PRJ_DB_HOST") or "").strip()
DB_PORT = _int("DB_PORT", 0) or _int("PRJ_DB_PORT", 3306)
DB_DATABASE = (os.environ.get("DB_DATABASE") or os.environ.get("PRJ_DB_DATABASE") or "").strip()
DB_USER = (
    os.environ.get("DB_USERNAME") or os.environ.get("DB_USER") or os.environ.get("PRJ_DB_USERNAME") or ""
).strip()
DB_PASSWORD = os.environ.get("DB_PASSWORD") or os.environ.get("PRJ_DB_PASSWORD") or ""

# Bearer token gating GET/PUT /api/secrets (real secret values). Unset = the
# secrets API answers 503 (secret values cannot be read back at all).
# PRJ_SECRETS_TOKEN first: safe@web enforces the PRJ_ prefix on project_data
# rows, so that is the name the row will arrive under in the deployed .env.
NOY_SECRETS_TOKEN = (_prj("SECRETS_TOKEN") or os.environ.get("NOY_SECRETS_TOKEN") or "").strip()

