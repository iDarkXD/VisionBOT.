import json
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import discord
import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from redis.asyncio import Redis
from redis.exceptions import ConnectionError as RedisConnError

from app.bot.cogs.antinuke import AntiNukeCog, has_dangerous_permission_escalation
from app.bot.cogs.antiraid import AntiRaidCog
from app.bot.cogs.logs import LogsCog
from app.bot.cogs.moderation import ModerationCog
from app.schemas.jobs import (
    AntiNukeSettingsSchema,
    AntiRaidSettingsSchema,
    LogsSettingsSchema,
    ModerationSettingsSchema,
)


def test_moderation_word_boundary_avoids_false_positives() -> None:
    settings = ModerationSettingsSchema(enabled=True, blocked_words=["ass", "scam"])
    assert ModerationCog.detect_violation("class assignment passed", 0, settings) is None
    assert ModerationCog.detect_violation("free scam link", 0, settings) == "blocked_word:scam"


async def test_moderation_enforces_on_message_edit() -> None:
    bot = Mock()
    bot.redis = None
    bot.session_factory = None
    cog = ModerationCog(bot)
    cog.get_moderation_settings = AsyncMock(
        return_value=ModerationSettingsSchema(enabled=True, block_invites=True)
    )
    guild = Mock(spec=discord.Guild, id=100)
    author = Mock(spec=discord.Member, id=200, bot=False, roles=[])
    author.guild_permissions = discord.Permissions.none()
    before = Mock(spec=discord.Message, content="hello", guild=guild, author=author)
    after = Mock(
        spec=discord.Message,
        id=300,
        content="join discord.gg/abc123",
        guild=guild,
        author=author,
        mentions=[],
        role_mentions=[],
    )
    after.channel = Mock(id=400)

    await cog.on_message_edit(before, after)

    after.delete.assert_awaited_once()


async def test_moderation_and_logs_use_redis_settings_cache() -> None:
    redis = Mock(spec=Redis)
    redis.get = AsyncMock(
        return_value=json.dumps(
            {
                "moderation": {"enabled": True, "blocked_words": ["spam"]},
                "logs": {"enabled": True, "log_channel_id": "999", "track_messages": True},
            }
        )
    )
    bot = Mock()
    bot.redis = redis
    bot.session_factory = AsyncMock()
    mod_cog = ModerationCog(bot)
    logs_cog = LogsCog(bot)

    mod_settings = await mod_cog.get_moderation_settings(100)
    logs_settings = await logs_cog.get_logs_settings(100)

    assert mod_settings.enabled is True
    assert mod_settings.blocked_words == ["spam"]
    assert logs_settings.log_channel_id == 999
    bot.session_factory.assert_not_called()


async def test_logs_cog_ignores_events_in_its_own_log_channel() -> None:
    bot = Mock()
    bot.redis = None
    bot.session_factory = None
    cog = LogsCog(bot)
    cog.get_logs_settings = AsyncMock(
        return_value=SimpleNamespace(enabled=True, track_messages=True, log_channel_id=999)
    )
    cog._dispatch_log = AsyncMock()
    message = Mock(
        spec=discord.Message,
        guild=Mock(spec=discord.Guild, id=100),
        author=Mock(id=200, bot=False),
        channel=Mock(id=999),
        content="deleted embed",
    )

    await cog.on_message_delete(message)

    cog._dispatch_log.assert_not_awaited()


async def test_ready_endpoint_checks_postgres_and_redis(
    api_app: FastAPI,
    api_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    session = AsyncMock()
    session.execute = AsyncMock(return_value=1)
    cm = AsyncMock()
    cm.__aenter__.return_value = session
    cm.__aexit__.return_value = None
    monkeypatch.setattr("app.main.get_session_factory", lambda _s: Mock(return_value=cm))
    api_app.state.redis = Mock(spec=Redis, ping=AsyncMock(return_value=True))

    ok_resp = await api_client.get("/ready")
    assert ok_resp.status_code == 200
    assert ok_resp.json() == {
        "status": "ready",
        "service": "visionbot-api",
        "postgres": "ok",
        "redis": "ok",
    }

    api_app.state.redis.ping.side_effect = RedisConnError("offline")
    degraded_resp = await api_client.get("/ready")
    assert degraded_resp.status_code == 503
    assert degraded_resp.json()["redis"] == "error"


def test_moderation_blocks_disallowed_links_with_allowlist() -> None:
    settings = ModerationSettingsSchema(
        enabled=True,
        block_links=True,
        allowed_link_domains=["roblox.com", "github.com"],
    )
    assert (
        ModerationCog.detect_violation("Check https://www.roblox.com/games/1", 0, settings) is None
    )
    assert (
        ModerationCog.detect_violation("Free nitro https://evil-phish.example/claim", 0, settings)
        == "disallowed_link:evil-phish.example"
    )


def test_moderation_detects_spam_flood() -> None:
    bot = Mock()
    cog = ModerationCog(bot)
    settings = ModerationSettingsSchema(enabled=True, spam_max_messages=2, spam_window_seconds=10)
    assert cog._detect_spam_flood(100, 200, settings) is None
    assert cog._detect_spam_flood(100, 200, settings) is None
    violation = cog._detect_spam_flood(100, 200, settings)
    assert violation == "spam_flood:3>2"


def test_antiraid_detects_join_burst_and_young_accounts() -> None:
    bot = Mock()
    cog = AntiRaidCog(bot)
    settings = AntiRaidSettingsSchema(
        enabled=True,
        join_threshold=3,
        join_window_seconds=15,
        min_account_age_hours=24,
    )
    now_utc = datetime(2026, 12, 15, 12, 0, tzinfo=UTC)
    old_account = now_utc - timedelta(days=30)
    fresh_account = now_utc - timedelta(hours=2)

    burst_1, young_1, count_1 = cog.record_join_and_evaluate(
        100, 1, old_account, settings, now_monotonic=10.0, now_utc=now_utc
    )
    assert (burst_1, young_1, count_1) == (False, False, 1)

    burst_2, young_2, count_2 = cog.record_join_and_evaluate(
        100, 2, fresh_account, settings, now_monotonic=12.0, now_utc=now_utc
    )
    assert (burst_2, young_2, count_2) == (False, True, 2)

    burst_3, young_3, count_3 = cog.record_join_and_evaluate(
        100, 3, old_account, settings, now_monotonic=14.0, now_utc=now_utc
    )
    assert (burst_3, young_3, count_3) == (True, False, 3)


def test_logs_cog_resolves_per_category_channels() -> None:
    settings = LogsSettingsSchema(
        enabled=True,
        log_channel_id=100,
        message_log_channel_id=200,
        voice_log_channel_id=300,
    )
    assert LogsCog._resolve_log_channel_id(settings, "messages") == 200
    assert LogsCog._resolve_log_channel_id(settings, "voice") == 300
    assert LogsCog._resolve_log_channel_id(settings, "members") == 100
    assert LogsCog._is_log_channel(settings, 200) is True
    assert LogsCog._is_log_channel(settings, 999) is False


def test_moderation_evasion_phishing_extensions_and_heat() -> None:
    settings = ModerationSettingsSchema(
        enabled=True,
        blocked_words=["freenitro"],
        severe_blocked_words=["doxx"],
        anti_evasion_enabled=True,
        block_phishing_domains=True,
        block_url_shorteners=True,
        blocked_file_extensions=["exe", "bat"],
        max_caps_percent=70,
        block_zalgo=True,
    )
    assert ModerationCog.detect_violation("Claim fr3e n.i.t.r.0 now", 0, settings) is not None
    assert ModerationCog.detect_violation("Visit https://dlscord.com/gift", 0, settings) == (
        "phishing_link:dlscord.com"
    )
    assert ModerationCog.detect_violation("Link https://bit.ly/abc", 0, settings) == (
        "url_shortener:bit.ly"
    )
    assert (
        ModerationCog.detect_violation(
            "Check this file", 0, settings, attachment_names=["payload.exe"]
        )
        == "blocked_attachment:.exe"
    )
    assert (
        ModerationCog.detect_violation("THIS IS WAY TOO LOUD RIGHT NOW", 0, settings) or ""
    ).startswith("caps_spam:")
    assert (
        ModerationCog.detect_violation("H\u0300\u0301\u0302\u0303ello", 0, settings) == "zalgo_text"
    )


def test_antiraid_no_avatar_and_clone_burst_detection() -> None:
    bot = Mock()
    cog = AntiRaidCog(bot)
    settings = AntiRaidSettingsSchema(
        enabled=True,
        join_threshold=10,
        join_window_seconds=20,
        block_no_avatar=True,
        detect_username_clones=True,
        clone_threshold=3,
    )
    now_utc = datetime(2026, 12, 16, 12, 0, tzinfo=UTC)
    old = now_utc - timedelta(days=30)

    _, _, no_avatar, clone_1, _ = cog.evaluate_join_security(
        100, 1, "raider_01", False, old, settings, now_monotonic=10.0, now_utc=now_utc
    )
    assert no_avatar is True
    assert clone_1 is False

    cog.evaluate_join_security(
        100, 2, "raider_02", True, old, settings, now_monotonic=11.0, now_utc=now_utc
    )
    _, _, _, clone_3, _ = cog.evaluate_join_security(
        100, 3, "raider_03", True, old, settings, now_monotonic=12.0, now_utc=now_utc
    )
    assert clone_3 is True


def test_antinuke_trust_thresholds_and_permission_escalation() -> None:
    bot = Mock()
    bot.user = Mock(id=999)
    cog = AntiNukeCog(bot)
    settings = AntiNukeSettingsSchema(
        enabled=True,
        window_seconds=60,
        max_channel_deletes=2,
        trusted_user_ids=[444],
        trusted_role_ids=[888],
    )
    guild = Mock(spec=discord.Guild, owner_id=100)
    owner = Mock(spec=discord.Member, id=100, roles=[])
    trusted_staff = Mock(spec=discord.Member, id=444, roles=[])
    rogue_mod = Mock(spec=discord.Member, id=555, roles=[])

    assert cog.is_trusted_actor(guild, owner, settings) is True
    assert cog.is_trusted_actor(guild, trusted_staff, settings) is True
    assert cog.is_trusted_actor(guild, rogue_mod, settings) is False

    exceeded_1, count_1 = cog.record_nuke_action(
        100, 555, "channel_delete", 2, 60, now_monotonic=5.0
    )
    assert (exceeded_1, count_1) == (False, 1)
    exceeded_2, count_2 = cog.record_nuke_action(
        100, 555, "channel_delete", 2, 60, now_monotonic=10.0
    )
    assert (exceeded_2, count_2) == (True, 2)

    before = discord.Permissions(send_messages=True)
    after = discord.Permissions(send_messages=True, administrator=True, ban_members=True)
    assert has_dangerous_permission_escalation(before, after) == [
        "administrator",
        "ban_members",
    ]
