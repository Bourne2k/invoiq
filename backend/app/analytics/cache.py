"""Thread-safe in-process TTL cache for analytics frames & computed responses.

Invalidated immediately per workspace whenever invoices, payments, credit notes,
clients, catalog items, recurring schedules, or business settings/goals change.
"""
import threading
import time
from typing import Any, Callable, Tuple

_LOCK = threading.Lock()
_VERSIONS: dict[int, int] = {}
_STORE: dict[Tuple[Any, ...], Tuple[float, Any]] = {}
DEFAULT_TTL_SECONDS = 120.0
MAX_ENTRIES = 512


def get_business_version(business_id: int) -> int:
    with _LOCK:
        return _VERSIONS.get(business_id, 0)


def bump_business_cache(business_id: int) -> None:
    """Invalidate all cached frames and analytics payloads for a workspace."""
    with _LOCK:
        _VERSIONS[business_id] = _VERSIONS.get(business_id, 0) + 1
        stale = [k for k in _STORE if len(k) >= 2 and k[1] == business_id]
        for k in stale:
            _STORE.pop(k, None)


def get_or_compute(key: Tuple[Any, ...], ttl: float, fn: Callable[[], Any]) -> Any:
    now = time.monotonic()
    with _LOCK:
        hit = _STORE.get(key)
        if hit is not None and (now - hit[0]) < ttl:
            return hit[1]
    val = fn()
    with _LOCK:
        if len(_STORE) >= MAX_ENTRIES:
            expired = [k for k, (ts, _) in _STORE.items() if (now - ts) >= ttl]
            for k in expired:
                _STORE.pop(k, None)
            if len(_STORE) >= MAX_ENTRIES:
                oldest = sorted(_STORE.items(), key=lambda kv: kv[1][0])[: MAX_ENTRIES // 4]
                for k, _ in oldest:
                    _STORE.pop(k, None)
        _STORE[key] = (now, val)
    return val
