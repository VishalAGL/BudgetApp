"""Private deployment entry point: server.wsgi:application."""
from .portal import create_app

application = create_app()
