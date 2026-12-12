"""noy backend — python port of back-nodejs-backup (Flask), simplified to ONE function:
wake a render.com backend. The website calls GET /wake on startup and waits for the
response; CORS is open so a browser can call it cross-origin.

Run: `python app.py` (listens on HOST:PORT from .env, default 0.0.0.0:3211).
"""
from pathlib import Path

import requests as requests_lib
from dotenv import load_dotenv
from flask import Flask, jsonify, request

# explicit path: under Apache wsgi-script the cwd is not the app dir, so a bare
# load_dotenv() finds nothing and every .env flag (FEAT_THRU, WAKE_TARGET) silently
# evaluates unset — found live as FEAT_THRU=off on noy.twc1.net
load_dotenv(Path(__file__).resolve().parent / ".env")

from config import (  # noqa: E402  (after load_dotenv)
    API_PREFIX,
    DB_DATABASE,
    DB_HOST,
    FEAT_URL,
    HOST,
    PORT,
    WAKE_CHECK_TIMEOUT_MS,
    WAKE_PROBE_PAUSE_MS,
    WAKE_TARGET,
    WAKE_TOTAL_WAIT_MS,
)
from wake import wake_server  # noqa: E402

app = Flask(__name__)

# openapi feat v2 reads this for the spec's info.title (import names it the
# collection + derives the per-source env var, e.g. noy_back_base_url)
app.config['OPENAPI_TITLE'] = 'noy@back'


class PrefixMiddleware:
    """Strip HST_API_PREFIX (e.g. '/noy' behind VDS nginx) from incoming PATH_INFO."""

    def __init__(self, wsgi_app, prefix):
        self.wsgi_app = wsgi_app
        self.prefix = prefix

    def __call__(self, environ, start_response):
        path = environ.get("PATH_INFO", "")
        if path == self.prefix or path.startswith(self.prefix + "/"):
            environ["SCRIPT_NAME"] = environ.get("SCRIPT_NAME", "") + self.prefix
            environ["PATH_INFO"] = path[len(self.prefix):] or "/"
            return self.wsgi_app(environ, start_response)
        body = b'{"error":"Not found"}'
        start_response(
            "404 Not Found",
            [
                ("Content-Type", "application/json"),
                ("Content-Length", str(len(body))),
                ("Access-Control-Allow-Origin", "*"),
            ],
        )
        return [body]


if API_PREFIX:
    app.wsgi_app = PrefixMiddleware(app.wsgi_app, API_PREFIX)

# feat backend-slots loader (vendored features/loader.py from
# feat/back/features/loader/v4/py/): features mount from FEAT_<ID>_SLOT env
# rows — thru (FEAT_THRU_SLOT=route → GET|POST /thru), openapi
# (FEAT_OPENAPI_SLOT=route → GET /openapi.json + /openapi/validate), and
# stat-event (FEAT_STAT_EVENT_SLOT=boot → RUNTIME_START boot report).
# Local-first: vendored features/<id>/<id>.py; else fetched from FEAT_URL.
from features.loader import mount_backend_features

MOUNTED_FEATURES = mount_backend_features(app)

# noy@web storage API (MySQL CRUD for collections/envs/secrets): mounted only
# when DB rows are configured; db.migrate() creates the tables on boot.
if DB_HOST and DB_DATABASE:
    import db

    db.migrate()

    from api import api_bp

    app.register_blueprint(api_bp)


@app.after_request
def add_cors(response):
    # browser consumers call /wake cross-origin — without this header the response is
    # blocked and the wake dies as "noy unreachable" (the exact bug fixed 2026-11-15)
    response.headers["Access-Control-Allow-Origin"] = "*"
    # noy@web lives on a separate origin: JSON bodies + the secrets bearer token
    # trigger CORS preflights on /api — without these the OPTIONS check fails
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
    return response


@app.route("/api/<path:_any>", methods=["OPTIONS"])
def api_options(_any):
    """Explicit preflight answer for the /api CRUD surface."""
    return "", 204


@app.get("/healthz")
def healthz():
    """Liveness probe: 200 {ok: true} when this noy service is up."""
    return jsonify({"ok": True, "wake_target": WAKE_TARGET})


def _version():
    """pyproject.toml is the version source (githooklib bumps it on deploy)."""
    import re
    from pathlib import Path

    text = (Path(__file__).resolve().parent / "pyproject.toml").read_text()
    match = re.search(r'^version\s*=\s*"([^"]+)"', text, re.MULTILINE)
    return match.group(1) if match else "0.0.0"





@app.get("/version.json")
def version_json():
    """Version info: {version, project: noy, namespace: back}."""
    return jsonify({"version": _version(), "project": "noy", "namespace": "back"})





@app.get("/")
def index():
    """Simple back page: what this service is + the feat version-display badge."""
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>noy@back</title>
<style>
  body {{ font: 14px/1.6 ui-monospace, Menlo, Consolas, monospace; margin: 40px auto; max-width: 560px; color: #ddd; background: #1c1c1c; }}
  h1 {{ font-size: 16px; margin: 0 0 12px; }}
  a {{ color: #4d9fff; }}
  ul {{ margin: 8px 0; padding-left: 20px; }}
  .badge-host {{ position: static; display: inline-block; }}
</style>
</head>
<body>
<h1>noy@back</h1>
<p>wakes render.com backends and passes requests through.</p>
<ul>
  <li><a href="{API_PREFIX}/healthz">{API_PREFIX}/healthz</a> — liveness</li>
  <li><a href="{API_PREFIX}/wake">{API_PREFIX}/wake</a> — wake PRJ_WAKE_TARGET (feat wake-up via {API_PREFIX}/make-wake-request)</li>
  <li>{API_PREFIX}/wake-and-call — wake ?target= then POST ?callback= (flow cold-safe deferral)</li>
  <li><a href="{API_PREFIX}/thru">{API_PREFIX}/thru</a> — feat thru pass-through ({'on' if 'thru' in MOUNTED_FEATURES else 'off'})</li>
  <li><a href="{API_PREFIX}/openapi.json">{API_PREFIX}/openapi.json</a> — openapi feat ({'on' if 'openapi' in MOUNTED_FEATURES else 'off'})</li>
  <li>{API_PREFIX}/api — noy@web CRUD + secrets (MySQL storage {'on' if DB_HOST and DB_DATABASE else 'off'})</li>
</ul>
<script src="{FEAT_URL}/version-display/v4/js-web/"></script>
<span class="badge-host"><deploy-info src="{API_PREFIX}/version.json" manifest="{FEAT_URL}/manifest.json"></deploy-info></span>
</body>
</html>"""


@app.get("/wake")
def wake():
    """Wake the configured render.com backend (or ?target= override) and wait
    until it is up. 200 {awake: true, attempts, elapsedMs, target} once awake;
    504 {awake: false, ...} if the budget (?maxWaitMs= override) runs out."""
    target = request.args.get("target") or WAKE_TARGET
    if not target:
        return jsonify({"error": 'Missing "target" query param and WAKE_TARGET is not set'}), 400
    max_wait_ms = request.args.get("maxWaitMs", type=int) or WAKE_TOTAL_WAIT_MS

    report = wake_server(
        target,
        total_wait_ms=max_wait_ms,
        probe_pause_ms=WAKE_PROBE_PAUSE_MS,
        check_timeout_ms=WAKE_CHECK_TIMEOUT_MS,
    )
    report["target"] = target
    if not report["awake"]:
        print(f"❌ FAILURE: did not wake up within {max_wait_ms}ms: {target}")
        return jsonify({"error": f"Server did not wake up within {max_wait_ms}ms", **report}), 504
    print(f"✅ SUCCESS: {target} awake in {round(report['elapsedMs'] / 1000)}s, {report['attempts']} check(s)")
    return jsonify(report)


@app.get("/make-wake-request")
def make_wake_request():
    """feat wake-up v3 `noy` mode contract — the browser calls
    GET /make-wake-request?target=<url>&app=<project>[&maxWaitMs=<ms>] and reads
    {request: "completed", wake: {awake, attempts, elapsedMs, strategy}}.
    200 + request=completed when awake; 504 + request=failed when the budget runs out.
    `app` is only a label for the log (the python back has no stat events)."""
    target = request.args.get("target")
    if not target:
        return jsonify({"request": "failed", "error": 'Missing "target" query param'}), 400
    app_label = request.args.get("app") or "-"
    max_wait_ms = request.args.get("maxWaitMs", type=int) or WAKE_TOTAL_WAIT_MS

    print(f"make-wake-request app={app_label} target={target} budget={max_wait_ms}ms")
    report = wake_server(
        target,
        total_wait_ms=max_wait_ms,
        probe_pause_ms=WAKE_PROBE_PAUSE_MS,
        check_timeout_ms=WAKE_CHECK_TIMEOUT_MS,
    )
    report["target"] = target
    if not report["awake"]:
        print(f"❌ FAILURE: app={app_label} did not wake up within {max_wait_ms}ms: {target}")
        return jsonify({"request": "failed", "error": f"Server did not wake up within {max_wait_ms}ms", "wake": report}), 504
    print(f"✅ SUCCESS: app={app_label} {target} awake in {round(report['elapsedMs'] / 1000)}s, {report['attempts']} check(s)")
    return jsonify({"request": "completed", "wake": report})


@app.get("/wake-and-call")
def wake_and_call():
    """flow (Vercel, 10s ceiling) variant of /wake: wake ?target=, then perform a
    callback request once awake. The caller fires this fire-and-forget and is gone
    long before the wake completes — noy is the long-waiting party.

    Params: target (required), callback (required http(s) URL — POSTed with ?body=
    as JSON, secrets belong in the body, not this query string), maxWaitMs.
    200 {awake, wake, callback: {status, body}}; 504 when the wake budget runs
    out; 502 when awake but the callback failed."""
    target = request.args.get("target")
    callback = request.args.get("callback")
    if not target or not callback:
        return jsonify({"error": 'Missing "target" or "callback" query param'}), 400
    if not callback.startswith(("http://", "https://")):
        return jsonify({"error": '"callback" must be an http(s) URL'}), 400
    body = request.args.get("body")
    max_wait_ms = request.args.get("maxWaitMs", type=int) or WAKE_TOTAL_WAIT_MS

    print("wake-and-call target={} callback={} budget={}ms".format(target, callback, max_wait_ms))
    report = wake_server(
        target,
        total_wait_ms=max_wait_ms,
        probe_pause_ms=WAKE_PROBE_PAUSE_MS,
        check_timeout_ms=WAKE_CHECK_TIMEOUT_MS,
    )
    report["target"] = target
    if not report["awake"]:
        print("❌ FAILURE: wake-and-call did not wake {} within {}ms".format(target, max_wait_ms))
        return jsonify({"awake": False, "error": "Server did not wake up within {}ms".format(max_wait_ms), "wake": report}), 504

    try:
        r = requests_lib.post(
            callback,
            data=body.encode("utf-8") if body is not None else None,
            headers={"Content-Type": "application/json"},
            timeout=15,
        )
        print("↩️ wake-and-call callback {} → {}".format(callback, r.status_code))
        return jsonify({"awake": True, "wake": report, "callback": {"status": r.status_code, "body": r.text[:500]}})
    except requests_lib.RequestException as err:
        print("❌ wake-and-call callback failed: {}".format(err))
        return jsonify({"awake": True, "wake": report, "callback": {"error": str(err)}}), 502


if __name__ == "__main__":
    import sys

    # wake-flow prints must land in the hosting log immediately, not in stdout's block buffer
    # (reconfigure is py3.7+ — the VH host python is 3.6, local runs are newer)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(line_buffering=True)
    app.run(host=HOST, port=PORT, debug=False)
