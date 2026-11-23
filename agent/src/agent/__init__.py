"""Pango agent service: FastAPI app, executor, error decoder, research and the rebalance loop."""

from .api import create_app, main

__all__ = ["create_app", "main"]
