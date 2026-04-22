"""Top-level conftest for the api/ test suite.

pytest adds this directory to ``sys.path`` so that ``api.<module>`` imports
work from inside the ``tests/`` package. That insertion also makes our local
``queue.py`` shadow the stdlib ``queue`` module, which breaks any dependency
that does ``import queue`` (e.g. ``psycopg._acompat``). Prime ``sys.modules``
with the stdlib ``queue`` module before collection proceeds so that later
bare ``import queue`` calls hit the cached stdlib module instead of resolving
to ``api/queue.py``. ``from api import queue`` continues to work via the
package path.
"""
from __future__ import annotations

import importlib
import importlib.util
import os
import sys

# Load stdlib `queue` explicitly by file path and cache it in sys.modules so
# later `import queue` statements (e.g. inside psycopg) get the stdlib module.
if "queue" not in sys.modules or getattr(sys.modules["queue"], "__file__", "").endswith(
    os.path.join("api", "queue.py")
):
    _stdlib_queue_path = os.path.join(os.path.dirname(os.__file__), "queue.py")
    _spec = importlib.util.spec_from_file_location("queue", _stdlib_queue_path)
    if _spec and _spec.loader:
        _mod = importlib.util.module_from_spec(_spec)
        sys.modules["queue"] = _mod
        _spec.loader.exec_module(_mod)

# Ensure the project root (parent of api/) is importable so `from api import X`
# resolves via the package path.
_PARENT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _PARENT not in sys.path:
    sys.path.insert(0, _PARENT)
