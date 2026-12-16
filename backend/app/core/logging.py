"""Shared structured logging configuration for VisionBOT API and Bot runtimes."""

from __future__ import annotations

import logging


def configure_logging(level_name: str = "INFO") -> None:
    """Configure root logging with consistent format and level."""
    level = getattr(logging, level_name.upper(), logging.INFO)
    logging.basicConfig(
        level=level,
        format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
        force=False,
    )
    logging.getLogger("visionbot").setLevel(level)
