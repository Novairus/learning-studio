"""
AI summary service: extracts audio from a video URL using ffmpeg
and POSTs it to the configured external AI service to obtain
title/summary/quiz insights.
"""
import asyncio
import os
import tempfile
from typing import Optional

import httpx

from app.core.config import get_settings
from app.core.logging import logger


class AIServiceError(Exception):
    """Wraps any failure when talking to the external AI service or extracting audio."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


async def _extract_audio(source_url: str, output_path: str) -> None:
    """
    Run ffmpeg to read the video from `source_url` (HLS manifest or direct file)
    and write a mono 16kHz mp3 to `output_path`. Mono/16kHz is more than enough
    for Whisper and keeps the file well under the 25 MB limit of the AI service.
    """
    cmd = [
        "ffmpeg",
        "-y",
        "-i", source_url,
        "-vn",
        "-ac", "1",
        "-ar", "16000",
        "-b:a", "64k",
        "-f", "mp3",
        output_path,
    ]
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    _, stderr = await proc.communicate()
    if proc.returncode != 0:
        tail = stderr.decode(errors="replace")[-1500:]
        logger.error("ffmpeg_failed", returncode=proc.returncode, stderr_tail=tail)
        raise AIServiceError("No se pudo extraer el audio del video", status_code=502)


async def _post_audio_to_ai_service(
    audio_path: str,
    *,
    language: Optional[str] = None,
    instructions: Optional[str] = None,
) -> dict:
    settings = get_settings()
    url = f"{settings.ai_service_url.rstrip('/')}/api/v1/summary/from-audio"

    data: dict = {}
    if language:
        data["language"] = language
    if instructions:
        data["instructions"] = instructions

    try:
        with open(audio_path, "rb") as f:
            files = {"file": ("audio.mp3", f, "audio/mpeg")}
            async with httpx.AsyncClient(timeout=settings.ai_service_timeout_seconds) as client:
                resp = await client.post(url, data=data, files=files)
    except httpx.TimeoutException:
        raise AIServiceError("El servicio de IA tardó demasiado en responder", status_code=504)
    except httpx.HTTPError as e:
        logger.error("ai_service_http_error", error=str(e))
        raise AIServiceError("No se pudo contactar al servicio de IA", status_code=502)

    if resp.status_code >= 400:
        detail = ""
        try:
            detail = resp.json().get("detail", "")
        except Exception:
            detail = resp.text[:300]
        logger.error("ai_service_error_response", status=resp.status_code, detail=detail)
        raise AIServiceError(
            f"El servicio de IA respondió con error: {detail or resp.status_code}",
            status_code=502 if resp.status_code >= 500 else resp.status_code,
        )

    return resp.json()


async def generate_insights_from_video_url(
    playback_url: str,
    *,
    language: Optional[str] = None,
    instructions: Optional[str] = None,
) -> dict:
    """
    End-to-end pipeline:
      1. ffmpeg extracts audio from `playback_url` (HLS or direct).
      2. POST the audio to the AI service.
      3. Return the parsed JSON response.
    """
    if not playback_url:
        raise AIServiceError("El bloque no tiene un video disponible", status_code=400)

    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tmp:
        audio_path = tmp.name

    try:
        await _extract_audio(playback_url, audio_path)
        if not os.path.exists(audio_path) or os.path.getsize(audio_path) == 0:
            raise AIServiceError("El audio extraído está vacío", status_code=502)
        return await _post_audio_to_ai_service(
            audio_path,
            language=language,
            instructions=instructions,
        )
    finally:
        try:
            os.unlink(audio_path)
        except OSError:
            pass
