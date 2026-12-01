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

# feat thru feature (backend-thru slot): true = register the /thru pass-through
# blueprint (vendored thru.py). Off/unset = the endpoint does not exist.
FEAT_THRU = os.environ.get("FEAT_THRU", "").strip().lower() == "true"

# feat host serving the web-component bundles for the '/' page (version-display badge).
FEAT_URL = (os.environ.get("FEAT_URL") or "https://feat.twc1.net").rstrip("/")
