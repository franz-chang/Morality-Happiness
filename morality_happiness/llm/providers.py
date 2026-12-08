from __future__ import annotations

import json
import os
import logging
from dataclasses import replace
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import asdict, dataclass, field
from typing import Any, Protocol

from ..settings import env_override, llm_provider_settings, normalize_provider
from .traces import append_llm_trace


_PREFERRED_BASE_URLS: dict[tuple[str, str], str] = {}


LLM_PROVIDER_OPTIONS: tuple[dict[str, str], ...] = (
    {
        "id": "rule",
        "label": "规则默认",
        "model": "deterministic-wellbeing-engine",
        "base_url": "",
        "description": "直接根据本场景下的规则实现",
    },
    {
        "id": "openai",
        "label": "NO.1 API（OpenAI兼容）",
        "model": "gpt-4o",
        "base_url": "https://api.rcouyi.com/v1",
        "description": "NO.1 API OpenAI-compatible 接口；API Key 使用该站令牌。",
    },
    {
        "id": "deepseek",
        "label": "DeepSeek-V4.1-Flash-1017",
        "model": "deepseek-v4.1-flash",
        "base_url": "https://api.liangrekui.com/v1",
        "description": "界面名称 DeepSeek-V4.1-Flash-1017；经 Liangrekui OpenAI-compatible 中转调用。",
    },
    {
        "id": "local-deepseek",
        "label": "本地DeepSeek",
        "model": "deepseek-v4-flash",
        "base_url": "https://uni-api.cstcloud.cn/v1",
        "description": "中国科技云 Uni-API OpenAI-Compatible direct-json 接口，优先国内入口并自动备用 Global。",
    },
)


def _chat_template_kwargs(settings: dict[str, Any], *, default_thinking: bool | None = None) -> dict[str, Any]:
    raw_kwargs = settings.get("chat_template_kwargs", {})
    kwargs = dict(raw_kwargs) if isinstance(raw_kwargs, dict) else {}
    if "thinking" in settings and "thinking" not in kwargs:
        kwargs["thinking"] = bool(settings["thinking"])
    if default_thinking is not None and "thinking" not in kwargs:
        kwargs["thinking"] = default_thinking
    return kwargs


def _normalize_chat_base_url(base_url: str) -> str:
    cleaned = str(base_url or "").strip().rstrip("/")
    if not cleaned:
        return ""
    parsed = urllib.parse.urlparse(cleaned)
    if parsed.scheme and parsed.netloc and parsed.path in {"", "/"}:
        return f"{cleaned}/v1"
    return cleaned


def _string_list(value: Any) -> list[str]:
    if isinstance(value, (list, tuple)):
        return [str(item).strip().rstrip("/") for item in value if str(item).strip()]
    if isinstance(value, str) and value.strip():
        return [item.strip().rstrip("/") for item in value.split(",") if item.strip()]
    return []


def _openai_extra_body(config: "LLMProviderConfig") -> dict[str, Any]:
    if not config.chat_template_kwargs:
        return {}
    chat_template_kwargs = dict(config.chat_template_kwargs)

    # CSTCloud docs say deepseek-v4-flash defaults to non-thinking when the
    # thinking flag is omitted. Passing chat_template_kwargs at the top level
    # breaks the OpenAI SDK; passing explicit False is unnecessary here.
    if config.provider == "local-deepseek" and chat_template_kwargs.get("thinking") is False:
        chat_template_kwargs.pop("thinking", None)

    if not chat_template_kwargs:
        return {}
    return {"chat_template_kwargs": chat_template_kwargs}


@dataclass
class LLMProviderConfig:
    provider: str = "rule"
    model: str = ""
    api_key: str = ""
    base_url: str = ""
    temperature: float = 0.2
    timeout_seconds: int = 60
    max_tokens: int = 256
    max_retries: int = 3
    route_timeout_seconds: int = 0
    fallback_base_urls: list[str] = field(default_factory=list)
    response_mode: str = "auto"
    chat_template_kwargs: dict[str, Any] = field(default_factory=dict)

    @classmethod
    def from_env(cls, provider: str = "rule") -> "LLMProviderConfig":
        return cls.from_config(provider)

    @classmethod
    def from_config(cls, provider: str = "rule") -> "LLMProviderConfig":
        provider = normalize_provider(provider)
        settings = llm_provider_settings(provider)
        if provider == "openai":
            return cls(
                provider=provider,
                model=str(env_override("OPENAI_MODEL", settings.get("model", "gpt-4o"))),
                api_key=str(env_override("OPENAI_API_KEY", settings.get("api_key", "replace-me"))),
                base_url=_normalize_chat_base_url(
                    str(env_override("OPENAI_BASE_URL", settings.get("base_url", "https://api.rcouyi.com/v1")))
                ),
                temperature=float(settings.get("temperature", 0.2)),
                timeout_seconds=int(settings.get("timeout_seconds", 60)),
                max_tokens=int(settings.get("max_tokens", 256)),
                max_retries=int(settings.get("max_retries", 3)),
                route_timeout_seconds=int(settings.get("route_timeout_seconds", 0)),
                fallback_base_urls=_string_list(settings.get("fallback_base_urls", [])),
                response_mode=str(settings.get("response_mode", "auto")),
                chat_template_kwargs=_chat_template_kwargs(settings),
            )
        if provider == "deepseek":
            return cls(
                provider=provider,
                model=str(env_override("DEEPSEEK_MODEL", settings.get("model", "deepseek-v4.1-flash"))),
                api_key=str(env_override("DEEPSEEK_API_KEY", settings.get("api_key", "replace-me"))),
                base_url=str(
                    env_override("DEEPSEEK_BASE_URL", settings.get("base_url", "https://api.deepseek.com/v1"))
                ),
                temperature=float(settings.get("temperature", 0.2)),
                timeout_seconds=int(settings.get("timeout_seconds", 60)),
                max_tokens=int(settings.get("max_tokens", 256)),
                max_retries=int(settings.get("max_retries", 3)),
                route_timeout_seconds=int(settings.get("route_timeout_seconds", 0)),
                fallback_base_urls=_string_list(settings.get("fallback_base_urls", [])),
                response_mode=str(settings.get("response_mode", "auto")),
                chat_template_kwargs=_chat_template_kwargs(settings),
            )
        if provider == "local-deepseek":
            return cls(
                provider=provider,
                model=str(
                    env_override(
                        "LOCAL_DEEPSEEK_MODEL",
                        env_override("CSTCLOUD_MODEL", settings.get("model", "deepseek-v4-flash")),
                    )
                ),
                api_key=str(
                    env_override(
                        "LOCAL_DEEPSEEK_API_KEY",
                        env_override("CSTCLOUD_API_KEY", settings.get("api_key", "这里是API")),
                    )
                ),
                base_url=str(
                    env_override(
                        "LOCAL_DEEPSEEK_BASE_URL",
                        env_override(
                            "CSTCLOUD_BASE_URL",
                            settings.get("base_url", "https://uni-api.cstcloud.cn/v1"),
                        ),
                    )
                ),
                temperature=float(settings.get("temperature", 0.2)),
                timeout_seconds=int(settings.get("timeout_seconds", 60)),
                max_tokens=int(settings.get("max_tokens", 256)),
                max_retries=int(settings.get("max_retries", 0)),
                route_timeout_seconds=int(settings.get("route_timeout_seconds", 12)),
                fallback_base_urls=_string_list(
                    settings.get("fallback_base_urls", ["https://uni-api-global.cstcloud.cn/v1"])
                ),
                response_mode=str(settings.get("response_mode", "instruct")),
                chat_template_kwargs=_chat_template_kwargs(settings, default_thinking=False),
            )
        if provider == "qwen3":
            return cls(
                provider="qwen3",
                model=str(env_override("QWEN3_MODEL", settings.get("model", "qwen3:8b"))),
                api_key=str(env_override("QWEN3_API_KEY", settings.get("api_key", "EMPTY"))),
                base_url=str(
                    env_override("QWEN3_BASE_URL", settings.get("base_url", "http://localhost:11434"))
                ),
                temperature=float(settings.get("temperature", 0.2)),
                timeout_seconds=int(settings.get("timeout_seconds", 60)),
                max_tokens=int(settings.get("max_tokens", 256)),
                max_retries=int(settings.get("max_retries", 3)),
                route_timeout_seconds=int(settings.get("route_timeout_seconds", 0)),
                fallback_base_urls=_string_list(settings.get("fallback_base_urls", [])),
                response_mode=str(settings.get("response_mode", "auto")),
                chat_template_kwargs=_chat_template_kwargs(settings),
            )
        if provider == "qwen-bailian":
            return cls(
                provider=provider,
                model=str(
                    env_override(
                        "QWEN_BAILIAN_MODEL",
                        env_override("DASHSCOPE_MODEL", settings.get("model", "qwen-plus")),
                    )
                ),
                api_key=str(
                    env_override(
                        "QWEN_BAILIAN_API_KEY",
                        env_override("DASHSCOPE_API_KEY", settings.get("api_key", "这里是API")),
                    )
                ),
                base_url=str(
                    env_override(
                        "QWEN_BAILIAN_BASE_URL",
                        env_override(
                            "DASHSCOPE_BASE_URL",
                            settings.get("base_url", "https://dashscope.aliyuncs.com/compatible-mode/v1"),
                        ),
                    )
                ),
                temperature=float(settings.get("temperature", 0.2)),
                timeout_seconds=int(settings.get("timeout_seconds", 60)),
                max_tokens=int(settings.get("max_tokens", 256)),
                max_retries=int(settings.get("max_retries", 3)),
                route_timeout_seconds=int(settings.get("route_timeout_seconds", 0)),
                fallback_base_urls=_string_list(settings.get("fallback_base_urls", [])),
                response_mode=str(settings.get("response_mode", "instruct")),
                chat_template_kwargs=_chat_template_kwargs(settings),
            )
        return cls(
            provider="rule",
            model=str(settings.get("model", "deterministic-wellbeing-engine")),
            api_key=str(settings.get("api_key", "")),
            base_url=str(settings.get("base_url", "")),
            temperature=float(settings.get("temperature", 0.2)),
            timeout_seconds=int(settings.get("timeout_seconds", 60)),
            max_tokens=int(settings.get("max_tokens", 256)),
            max_retries=int(settings.get("max_retries", 3)),
            route_timeout_seconds=int(settings.get("route_timeout_seconds", 0)),
            fallback_base_urls=_string_list(settings.get("fallback_base_urls", [])),
            response_mode=str(settings.get("response_mode", "auto")),
            chat_template_kwargs=_chat_template_kwargs(settings),
        )


@dataclass
class LLMProviderStatus:
    framework: str
    provider: str
    model: str
    base_url: str
    active: bool
    using_fallback: bool
    reason: str

    def to_dict(self) -> dict[str, object]:
        return asdict(self)


class LLMProvider(Protocol):
    def complete(self, prompt: str) -> str:
        ...


class RuleProvider:
    def complete(self, prompt: str) -> str:
        output = json.dumps(
            {
                "score": None,
                "reason": "rule-provider: deterministic wellbeing engine is active",
            },
            ensure_ascii=False,
        )
        append_llm_trace(
            provider="rule",
            model="deterministic-wellbeing-engine",
            stage="rule",
            prompt=prompt,
            response=output,
            ok=True,
        )
        return output


class DirectJSONProvider:
    """Stateless direct API adapter; reuse clients without retaining agent conversations."""

    def __init__(self, config: LLMProviderConfig) -> None:
        if config.api_key in {"", "replace-me", "这里是API"}:
            raise RuntimeError(f"{config.provider} direct JSON provider requires a configured api_key.")
        self.config = config
        try:
            from openai import OpenAI
        except Exception as exc:  # pragma: no cover - depends on optional package
            raise RuntimeError("openai package is required for direct JSON provider.") from exc

        timeout = self._client_timeout()
        urls = self._candidate_base_urls()
        self.clients = [
            (
                base_url,
                OpenAI(
                    api_key=self.config.api_key,
                    base_url=base_url,
                    timeout=timeout,
                    max_retries=max(0, int(self.config.max_retries)),
                ),
            )
            for base_url in urls
        ]
        self.system_message = (
            "You are a behavior decision engine for a multi-agent simulation. "
            "Return exactly one compact JSON object. Do not use markdown."
        )

    def _candidate_base_urls(self) -> list[str]:
        seen = set()
        urls: list[str] = []
        primary = self.config.base_url or ("https://api.openai.com/v1" if self.config.provider == "openai" else "")
        if not primary:
            raise RuntimeError("A base_url is required for this provider.")
        for raw_url in [primary, *self.config.fallback_base_urls]:
            base_url = _normalize_chat_base_url(raw_url)
            if base_url and base_url not in seen:
                seen.add(base_url)
                urls.append(base_url)
        preferred = _PREFERRED_BASE_URLS.get((self.config.provider, self.config.model))
        if preferred in urls:
            urls.insert(0, urls.pop(urls.index(preferred)))
        return urls

    def _client_timeout(self) -> float:
        timeout = float(self.config.timeout_seconds or 30)
        if self.config.provider == "local-deepseek" and self.config.route_timeout_seconds:
            timeout = min(timeout, float(self.config.route_timeout_seconds))
        return timeout

    def complete(self, prompt: str) -> str:
        min_tokens = 64 if self.config.provider == "local-deepseek" else 128
        request_kwargs: dict[str, Any] = {
            "model": self.config.model,
            "messages": [
                {"role": "system", "content": self.system_message},
                {"role": "user", "content": prompt},
            ],
            "temperature": self.config.temperature,
            "max_tokens": max(int(self.config.max_tokens or 256), min_tokens),
            "response_format": {"type": "json_object"},
        }
        if self.config.response_mode == "instruct":
            request_kwargs.pop("response_format", None)
        extra_body = _openai_extra_body(self.config)
        if self.config.provider == "deepseek":
            extra_body["thinking"] = {"type": "disabled"}
        if extra_body:
            request_kwargs["extra_body"] = extra_body
        last_error: Exception | None = None
        for index, (base_url, client) in enumerate(list(self.clients)):
            stage = f"direct-json:{urllib.parse.urlparse(base_url).netloc or base_url}"
            try:
                response = client.chat.completions.create(**request_kwargs)
            except Exception as exc:
                last_error = exc
                append_llm_trace(
                    provider=self.config.provider,
                    model=self.config.model,
                    stage=stage,
                    prompt=prompt,
                    response="",
                    ok=False,
                    error=str(exc),
                )
                if self.config.provider == "local-deepseek" and index < len(self.clients) - 1:
                    continue
                raise
            message = response.choices[0].message
            content = str(message.content or "").strip()
            if content:
                if index > 0:
                    self.clients.insert(0, self.clients.pop(index))
                _PREFERRED_BASE_URLS[(self.config.provider, self.config.model)] = base_url
                append_llm_trace(
                    provider=self.config.provider,
                    model=self.config.model,
                    stage=stage,
                    prompt=prompt,
                    response=content,
                    ok=True,
                )
                return content
            reasoning = getattr(message, "reasoning_content", None)
            last_error = RuntimeError(f"模型未返回最终JSON内容。reasoning={str(reasoning)[:240] if reasoning else ''}")
            append_llm_trace(
                provider=self.config.provider,
                model=self.config.model,
                stage=stage,
                prompt=prompt,
                response=str(reasoning or ""),
                ok=False,
                error=str(last_error),
            )
            if self.config.provider == "local-deepseek" and index < len(self.clients) - 1:
                continue
            raise last_error
        raise RuntimeError(str(last_error or "No OpenAI-compatible route configured."))


class OllamaProvider:
    """Native Ollama /api/chat adapter for remote or local Qwen models."""

    def __init__(self, config: LLMProviderConfig) -> None:
        self.config = config
        self.base_url = self._normalize_base_url(config.base_url or "http://localhost:11434")
        if not config.model:
            raise RuntimeError("Ollama provider requires a model name, e.g. qwen3:8b.")

    @staticmethod
    def _normalize_base_url(base_url: str) -> str:
        cleaned = base_url.strip().rstrip("/")
        if cleaned.endswith("/api/chat"):
            cleaned = cleaned[:-9].rstrip("/")
        if cleaned.endswith("/v1"):
            cleaned = cleaned[:-3].rstrip("/")
        if cleaned.endswith("/api"):
            cleaned = cleaned[:-4].rstrip("/")
        return cleaned or "http://localhost:11434"

    def complete(self, prompt: str) -> str:
        url = f"{self.base_url}/api/chat"
        payload = {
            "model": self.config.model,
            "stream": False,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "You are a behavior decision engine for a multi-agent simulation. "
                        "Return compact JSON only."
                    ),
                },
                {"role": "user", "content": prompt},
            ],
            "options": {"temperature": self.config.temperature},
        }
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        headers = {"Content-Type": "application/json"}
        if self.config.api_key and self.config.api_key not in {"EMPTY", "replace-me"}:
            headers["Authorization"] = f"Bearer {self.config.api_key}"
        request = urllib.request.Request(url, data=data, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(request, timeout=self.config.timeout_seconds) as response:
                body = json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:  # pragma: no cover - requires external service
            detail = exc.read().decode("utf-8", errors="replace")
            append_llm_trace(
                provider=self.config.provider,
                model=self.config.model,
                stage="ollama",
                prompt=prompt,
                response=detail[:500],
                ok=False,
                error=f"Ollama API HTTP {exc.code}",
            )
            raise RuntimeError(f"Ollama API HTTP {exc.code}: {detail[:500]}") from exc
        except urllib.error.URLError as exc:  # pragma: no cover - requires external service
            append_llm_trace(
                provider=self.config.provider,
                model=self.config.model,
                stage="ollama",
                prompt=prompt,
                response="",
                ok=False,
                error=f"Ollama API unavailable at {url}: {exc}",
            )
            raise RuntimeError(f"Ollama API unavailable at {url}: {exc}") from exc
        message = body.get("message", {}) if isinstance(body, dict) else {}
        if isinstance(message, dict) and message.get("content"):
            content = str(message["content"])
            append_llm_trace(
                provider=self.config.provider,
                model=self.config.model,
                stage="ollama",
                prompt=prompt,
                response=content,
                ok=True,
            )
            return content
        if isinstance(body, dict) and body.get("response"):
            content = str(body["response"])
            append_llm_trace(
                provider=self.config.provider,
                model=self.config.model,
                stage="ollama",
                prompt=prompt,
                response=content,
                ok=True,
            )
            return content
        append_llm_trace(
            provider=self.config.provider,
            model=self.config.model,
            stage="ollama",
            prompt=prompt,
            response=json.dumps(body, ensure_ascii=False)[:500],
            ok=False,
            error="Ollama API response did not include message.content.",
        )
        raise RuntimeError("Ollama API response did not include message.content.")


class FailoverProvider:
    """Try configured endpoints in order and remember the last working endpoint."""

    def __init__(self, providers: list[tuple[str, LLMProvider]]) -> None:
        self.providers = providers
        self.preferred = 0

    def complete(self, prompt: str) -> str:
        order = [self.preferred] + [i for i in range(len(self.providers)) if i != self.preferred]
        for index in order:
            name, provider = self.providers[index]
            try:
                result = provider.complete(prompt)
                if not str(result).strip():
                    raise ValueError("empty response")
                if index != self.preferred:
                    logging.getLogger(__name__).warning("LLM API pool switched to %s", name)
                self.preferred = index
                return result
            except Exception as exc:
                logging.getLogger(__name__).warning("LLM API pool endpoint %s failed (%s)", name, type(exc).__name__)
        raise RuntimeError("All configured LLM API pool endpoints failed")


def build_llm_provider(config: LLMProviderConfig | None = None, *, allow_fallback: bool = True) -> LLMProvider:
    config = config or LLMProviderConfig()
    provider = config.provider.lower()
    if provider == "rule":
        return RuleProvider()
    settings = llm_provider_settings(provider)
    pool = settings.get("api_pool", [])
    if isinstance(pool, list) and pool and provider in {"openai", "deepseek", "local-deepseek", "qwen-bailian"}:
        endpoints: list[tuple[str, LLMProvider]] = [("primary", DirectJSONProvider(config))]
        for index, item in enumerate(pool):
            if not isinstance(item, dict) or item.get("enabled", True) is False:
                continue
            key = os.getenv(str(item.get("api_key_env", "")), "") if item.get("api_key_env") else str(item.get("api_key", ""))
            if not key or key in {"这里是API", "replace-me"}:
                continue
            url = str(item.get("base_url", "")).strip()
            if not url:
                continue
            endpoint_config = replace(config, api_key=key, base_url=url,
                                      model=str(item.get("model") or config.model),
                                      max_retries=max(0, int(item.get("max_retries", 0))),
                                      timeout_seconds=max(1, int(item.get("timeout_seconds", 15))),
                                      fallback_base_urls=[])
            endpoints.append((f"backup-{index + 1}", DirectJSONProvider(endpoint_config)))
        if len(endpoints) > 1:
            return FailoverProvider(endpoints)
    if provider in {"deepseek", "local-deepseek"}:
        try:
            return DirectJSONProvider(config)
        except Exception:
            if not allow_fallback:
                raise
            return RuleProvider()
    if provider == "qwen3":
        try:
            return OllamaProvider(config)
        except Exception:
            if not allow_fallback:
                raise
            return RuleProvider()
    try:
        return DirectJSONProvider(config)
    except Exception:
        if not allow_fallback:
            raise
        return RuleProvider()


def provider_options() -> list[dict[str, str]]:
    options = []
    for option in LLM_PROVIDER_OPTIONS:
        provider = option["id"]
        settings = llm_provider_settings(provider)
        merged = dict(option)
        for key in ("label", "model", "base_url", "description"):
            if key in settings:
                merged[key] = str(settings[key])
        options.append(merged)
    return options


def provider_status(provider: str) -> LLMProviderStatus:
    config = LLMProviderConfig.from_config(provider)
    if config.provider == "rule":
        return LLMProviderStatus(
            framework="native",
            provider="rule",
            model="deterministic-wellbeing-engine",
            base_url="",
            active=True,
            using_fallback=False,
            reason="本地规则评分引擎启用；不需要 API key。",
        )
    if config.provider == "qwen3":
        missing_config = not config.model or not config.base_url
        base_url = OllamaProvider._normalize_base_url(config.base_url or "http://localhost:11434")
        return LLMProviderStatus(
            framework="ollama",
            provider=config.provider,
            model=config.model,
            base_url=base_url,
            active=not missing_config,
            using_fallback=missing_config,
            reason=(
                "Ollama 原生 /api/chat 配置缺少 model 或 base_url；模型行为驱动不可用。"
                if missing_config
                else f"Ollama 原生 /api/chat 已配置，将调用 {base_url}/api/chat。"
            ),
        )
    missing_key = config.api_key in {"", "replace-me", "这里是API"}
    base_url = config.base_url or ("https://api.openai.com/v1" if config.provider == "openai" else "")
    missing_url = not base_url or "YOUR-CONSOLE-API-HOST" in base_url
    try:
        import openai  # noqa: F401
        sdk_available = True
    except ImportError:
        sdk_available = False
    active = not missing_key and not missing_url and sdk_available
    if not sdk_available:
        reason = "缺少 openai SDK，请在项目虚拟环境运行 pip install -e .。"
    elif missing_key or missing_url:
        reason = "请配置有效的 API key 和 base_url；模型行为驱动不可用。"
    else:
        reason = (
            f"直连 API 已配置；response_mode={config.response_mode}。"
            "配置有效不代表网络连通，请运行联通检查。"
        )
    return LLMProviderStatus(
        framework="openai-compatible",
        provider=config.provider,
        model=config.model,
        base_url=base_url,
        active=active,
        using_fallback=False,
        reason=reason,
    )
