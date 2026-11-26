## thru v3.1: cosmetic path label /thru/<label> (display-only)

1. `feat/back/features/thru/v3/py/thru.py`: add `/thru/<label>` route (GET|POST, `provide_automatic_options=False`) delegating to the same `thru()` handler (label ignored); explicit `OPTIONS /thru/<label>` reusing the preflight handler. No param/`_fetch`/CORS changes.
2. `feat/back/docs/thru.md`: section on the label form + convention `thru-<last-path-segment>` (no target host per user).
3. Tests in `feat/back/test/test_thru_v3_py.py`: GET/POST via label behave identically to bare `/thru`; OPTIONS preflight on label route.
4. Vendor byte-identical to `noy/back/thru.py`, run feat pytest, DECISIONS.md plan+result. NOT deployed (`-d` is user's call).