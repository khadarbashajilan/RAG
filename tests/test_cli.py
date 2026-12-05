"""Tests for the terminal loop."""

from unittest.mock import MagicMock

from stoic_rag import cli


def test_blank_input_never_reaches_the_model(monkeypatch):
    """Empty lines would waste quota and be saved as empty messages."""
    inputs = iter(["", "   ", "/exit"])
    monkeypatch.setattr(cli.Prompt, "ask", lambda *args, **kwargs: next(inputs))
    session = MagicMock(model="m")

    cli.chat_loop(session)

    session.ask.assert_not_called()
