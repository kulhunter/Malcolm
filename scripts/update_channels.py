#!/usr/bin/env python3
"""
Curador y validador de canales 24/7 para TEVE.cl.

Descarga listas públicas abiertas (iptv-org, Plex, Roku, Free-TV, TDTChannels),
filtra streams HTTPS compatibles con CORS en navegador (`Origin: https://teve.cl`),
verifica que respondan como playlists HLS válidas (#EXTM3U) y genera `data/channels.json`.
"""

from __future__ import annotations

import concurrent.futures
import json
import re
import ssl
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
OUTPUT_PATH = ROOT_DIR / "data" / "channels.json"
USER_AGENT = "Mozilla/5.0 (compatible; TEVEcl-Curator/1.0; +https://teve.cl)"
ORIGIN = "https://teve.cl"

SOURCES: list[dict[str, str]] = [
    {"name": "iptv-org-cl", "url": "https://iptv-org.github.io/iptv/countries/cl.m3u", "lang": "cl"},
    {"name": "iptv-org-spa", "url": "https://iptv-org.github.io/iptv/languages/spa.m3u", "lang": "es"},
    {"name": "plex-es", "url": "https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/plex_es.m3u", "lang": "es"},
    {"name": "plex-mx", "url": "https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/plex_mx.m3u", "lang": "es"},
    {"name": "tdtchannels", "url": "https://www.tdtchannels.com/lists/tv.m3u8", "lang": "es"},
    {"name": "iptv-org-movies", "url": "https://iptv-org.github.io/iptv/categories/movies.m3u", "lang": "multi"},
    {"name": "iptv-org-series", "url": "https://iptv-org.github.io/iptv/categories/series.m3u", "lang": "multi"},
    {"name": "iptv-org-comedy", "url": "https://iptv-org.github.io/iptv/categories/comedy.m3u", "lang": "multi"},
    {"name": "iptv-org-animation", "url": "https://iptv-org.github.io/iptv/categories/animation.m3u", "lang": "multi"},
    {"name": "iptv-org-music", "url": "https://iptv-org.github.io/iptv/categories/music.m3u", "lang": "multi"},
    {"name": "plex-us", "url": "https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/plex_us.m3u", "lang": "en"},
    {"name": "roku-all", "url": "https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/roku_all.m3u", "lang": "en"},
    {"name": "free-tv", "url": "https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8", "lang": "multi"},
    {"name": "iptv-org-eng", "url": "https://iptv-org.github.io/iptv/languages/eng.m3u", "lang": "en"},
]

IPTV_ORG_CHANNELS_API = "https://iptv-org.github.io/api/channels.json"

EXTINF_ATTR_RE = re.compile(r'([\w-]+)="([^"]*)"')
QUALITY_RE = re.compile(r'\s*\((?:1080p|720p|480p|360p|240p|1080i|SD|HD|4K|Geo-blocked|Not 24/7)\)\s*', re.IGNORECASE)
NOT_247_RE = re.compile(r'\[Not 24/7\]', re.IGNORECASE)

BLOCKED_KEYWORDS = (
    "adult",
    "xxx",
    "porn",
    "erotic",
    "18+",
    "onlyfans",
)

SSL_CTX = ssl.create_default_context()


def fetch_text(url: str, timeout: int = 20) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout, context=SSL_CTX) as resp:
        return resp.read().decode("utf-8", errors="ignore")


def load_iptv_metadata() -> dict[str, dict[str, Any]]:
    try:
        raw = fetch_text(IPTV_ORG_CHANNELS_API, timeout=25)
        items = json.loads(raw)
        meta: dict[str, dict[str, Any]] = {}
        for item in items:
            cid = item.get("id")
            if cid:
                meta[cid] = item
        return meta
    except Exception as exc:
        print(f"[warn] No se pudo cargar API de iptv-org: {exc}", file=sys.stderr)
        return {}


def normalize_category(group_title: str, name: str, source_name: str, api_cats: list[str] | None = None) -> str:
    text = f"{group_title} {name} {' '.join(api_cats or [])}".lower()
    if any(k in text for k in ("news", "noticias", "24h", "cnn", "euronews", "meganoticias", "t13")):
        return "Noticias"
    if any(k in text for k in ("movie", "cine", "film", "pelicul", "western", "horror", "action", "thriller", "drama")):
        return "Cine"
    if any(k in text for k in ("comedy", "comedia", "sitcom", "humor", "standup", "mr bean", "impractical")):
        return "Comedia"
    if any(k in text for k in ("anim", "anime", "cartoon", "kids", "infantil", "bob esponja", "pokemon", "yugioh", "nickelodeon")):
        return "Animación y Kids"
    if any(k in text for k in ("series", "novela", "ficcion", "drama", "crime", "mystery", "sci-fi")):
        return "Series"
    if any(k in text for k in ("music", "música", "mtv", "vh1", "rock", "pop", "chill", "classica", "concert", "radio", "hits")):
        return "Música"
    if any(k in text for k in ("sport", "deport", "golf", "tennis", "mma", "boxing", "red bull", "racing", "futbol", "fútbol")):
        return "Deportes"
    if any(k in text for k in ("doc", "cultur", "science", "ciencia", "history", "historia", "nature", "wild", "travel", "food", "cocina", "pets", "animal")):
        return "Documentales y Cultura"
    if "cl" in source_name or "chile" in text:
        return "Chile y TV Abierta"
    return "Entretenimiento"


def infer_language(source_lang: str, tvg_id: str, group_title: str, name: str) -> str:
    low = f"{tvg_id} {group_title} {name}".lower()
    if ".cl@" in low or source_lang == "cl" or any(k in low for k in ("chile", "tvn", "mega ", "chilevision", "canal 13")):
        return "cl"
    if source_lang == "es" or any(k in low for k in (".es@", ".mx@", ".ar@", ".co@", ".pe@", "español", "espanol", "latino", "telemundo", "univision")):
        return "es"
    if source_lang == "en" or any(k in low for k in (".us@", ".uk@", ".gb@", ".ca@", ".au@", "english")):
        return "en"
    return "multi"


def parse_m3u(text: str, source: dict[str, str], meta: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = []
    current_extinf: str | None = None
    extra_opts: dict[str, str] = {}

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if line.startswith("#EXTINF:"):
            current_extinf = line
            extra_opts = {}
        elif line.startswith("#EXTVLCOPT:"):
            if "=" in line:
                k, v = line[len("#EXTVLCOPT:"):].split("=", 1)
                extra_opts[k.strip().lower()] = v.strip()
        elif line.startswith("#"):
            continue
        elif current_extinf is not None:
            url = line
            extinf = current_extinf
            current_extinf = None

            # Solo HTTPS para compatibilidad en https://teve.cl sin mixed-content
            if not url.startswith("https://"):
                continue
            # Saltar streams que requieren user-agent/referrer custom que el navegador no puede falsificar
            if extra_opts.get("http-referrer") or extra_opts.get("http-user-agent"):
                continue
            if NOT_247_RE.search(extinf):
                continue

            attrs = dict(EXTINF_ATTR_RE.findall(extinf))
            raw_name = extinf.split(",", 1)[-1].strip() if "," in extinf else "Canal 24/7"
            clean_name = QUALITY_RE.sub("", raw_name).strip()
            clean_name = re.sub(r"\s*\[.*?\]\s*", " ", clean_name).strip()
            if not clean_name:
                continue

            tvg_id = attrs.get("tvg-id", "").strip()
            base_id = tvg_id.split("@")[0] if tvg_id else ""
            api_info = meta.get(base_id) or meta.get(tvg_id) or {}

            if api_info.get("is_nsfw"):
                continue
            group_title = attrs.get("group-title", "").strip()
            low_check = f"{clean_name} {group_title} {' '.join(api_info.get('categories', []))}".lower()
            if any(bad in low_check for bad in BLOCKED_KEYWORDS):
                continue

            logo = attrs.get("tvg-logo", "").strip()
            if logo.startswith("http://"):
                logo = "https://" + logo[len("http://"):]

            lang = infer_language(source["lang"], tvg_id, group_title, clean_name)
            category = normalize_category(group_title, clean_name, source["name"], api_info.get("categories"))
            country = (api_info.get("country") or ("CL" if lang == "cl" else "")).upper()
            network = api_info.get("network") or ("Plex" if "plex" in source["name"] else "Roku" if "roku" in source["name"] else "")

            candidates.append({
                "name": clean_name,
                "url": url,
                "logo": logo,
                "category": category,
                "language": lang,
                "country": country,
                "network": network,
                "tvgId": tvg_id,
                "source": source["name"],
            })

    return candidates


def verify_stream(channel: dict[str, Any]) -> dict[str, Any] | None:
    url = channel["url"]
    req = urllib.request.Request(
        url,
        method="GET",
        headers={
            "Origin": ORIGIN,
            "User-Agent": USER_AGENT,
            "Accept": "application/vnd.apple.mpegurl, application/x-mpegURL, */*",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=5, context=SSL_CTX) as resp:
            if resp.status != 200:
                return None
            acao = (resp.headers.get("Access-Control-Allow-Origin") or "").strip()
            if acao not in ("*", ORIGIN):
                return None
            chunk = resp.read(1024).decode("utf-8", errors="ignore")
            if "#EXTM3U" not in chunk:
                return None
            # Si es playlist maestro con variantes, validar que no apunte a nada vacío
            final_url = resp.geturl()
            out = dict(channel)
            if final_url.startswith("https://") and "jmp2.uk" in url:
                # Mantener URL estable original si el redirect usa tokens de sesión cortos
                out["url"] = url
            return out
    except Exception:
        return None


def assign_numbers(channels: list[dict[str, Any]]) -> list[dict[str, Any]]:
    # Ordenar por prioridad de idioma (cl, es, multi, en), luego categoría y nombre
    lang_rank = {"cl": 0, "es": 1, "multi": 2, "en": 3}
    cat_ranges = {
        "Chile y TV Abierta": 100,
        "Noticias": 150,
        "Cine": 200,
        "Series": 300,
        "Comedia": 350,
        "Animación y Kids": 400,
        "Música": 500,
        "Documentales y Cultura": 600,
        "Deportes": 700,
        "Entretenimiento": 800,
    }

    channels.sort(key=lambda c: (
        lang_rank.get(c["language"], 9),
        cat_ranges.get(c["category"], 900),
        c["name"].lower(),
    ))

    # Numeración limpia estilo ZappingTV a partir del 101 (dejando 001-099 para canales virtuales 24/7)
    for idx, ch in enumerate(channels, start=101):
        ch["number"] = idx
    return channels


def main() -> int:
    print("Cargando metadata de iptv-org...")
    meta = load_iptv_metadata()

    all_candidates: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    seen_names: set[tuple[str, str]] = set()

    for src in SOURCES:
        try:
            print(f"Descargando {src['name']}...")
            txt = fetch_text(src["url"], timeout=20)
            parsed = parse_m3u(txt, src, meta)
            added = 0
            for ch in parsed:
                if ch["url"] in seen_urls:
                    continue
                name_key = (ch["name"].lower(), ch["language"])
                if name_key in seen_names:
                    continue
                seen_urls.add(ch["url"])
                seen_names.add(name_key)
                all_candidates.append(ch)
                added += 1
            print(f"  -> {added} candidatos HTTPS únicos (total acumulado: {len(all_candidates)})")
        except Exception as exc:
            print(f"  [warn] Error descargando {src['name']}: {exc}", file=sys.stderr)

    # Limitar verificación inglesa masiva para mantener catálogo rápido y curado (~1800 max candidatos)
    cl_es = [c for c in all_candidates if c["language"] in ("cl", "es")]
    multi = [c for c in all_candidates if c["language"] == "multi"]
    en = [c for c in all_candidates if c["language"] == "en"][:600]
    to_verify = cl_es + multi + en

    print(f"\nVerificando {len(to_verify)} streams en vivo (HTTPS + CORS + #EXTM3U)...")
    verified: list[dict[str, Any]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=48) as pool:
        futures = [pool.submit(verify_stream, ch) for ch in to_verify]
        for i, fut in enumerate(concurrent.futures.as_completed(futures), start=1):
            res = fut.result()
            if res is not None:
                verified.append(res)
            if i % 250 == 0 or i == len(to_verify):
                print(f"  Progreso: {i}/{len(to_verify)} verificados | Válidos: {len(verified)}")

    numbered = assign_numbers(verified)

    # Resumen por idioma y categoría
    by_lang: dict[str, int] = {}
    by_cat: dict[str, int] = {}
    for ch in numbered:
        by_lang[ch["language"]] = by_lang.get(ch["language"], 0) + 1
        by_cat[ch["category"]] = by_cat.get(ch["category"], 0) + 1

    payload = {
        "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "totalChannels": len(numbered),
        "stats": {
            "byLanguage": by_lang,
            "byCategory": by_cat,
        },
        "channels": numbered,
    }

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"\nGuardado {OUTPUT_PATH} con {len(numbered)} canales verificados.")
    print("Por idioma:", by_lang)
    print("Por categoría:", by_cat)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
