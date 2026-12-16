"""Redis names and retention for reconciliation progress."""

JOB_EVENT_TTL_SECONDS = 86400
JOB_HISTORY_MAX_EVENTS = 200


def reconcile_events_channel(job_id: str) -> str:
    return f"visionbot:reconcile_events:{job_id}"


def latest_reconcile_event_key(job_id: str) -> str:
    return f"visionbot:reconcile_latest:{job_id}"


def reconcile_events_history_key(job_id: str) -> str:
    return f"visionbot:reconcile_history:{job_id}"
