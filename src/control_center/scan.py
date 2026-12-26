"""Read agent folders and work out what each agent is, when it runs and what it reads.

Everything here comes from files on disk. No bot is asked, so scanning costs nothing.
"""
from __future__ import annotations

import json
import re
from dataclasses import asdict, dataclass, field
from pathlib import Path

from .config import Config

APPS = {
    "Attio": r"\bAttio\b", "Gmail": r"\bGmail\b", "OneDrive": r"\bOneDrive\b|Microsoft 365",
    "Google Calendar": r"Google Calendar", "Google Drive": r"Google Drive", "Slack": r"\bSlack\b",
    "Calendly": r"\bCalendly\b", "Firecrawl": r"\bFirecrawl\b", "Notion": r"\bNotion\b",
    "LinkedIn": r"linkedin\.com", "X": r"(?<![\w.])x\.com", "Luma": r"\bLuma\b", "Web search": r"\bweb search\b",
}
# Where a file sits says what it is for.
CATEGORIES = {"hooks": "Rules and gates", "skills": "How-to", "tools": "Scripts", "plugins": "Scripts",
              "data": "Live state"}
FILE_REF = re.compile(r"`(?:\$A/)?((?:[\w.-]+/)+[\w.-]+\.(?:md|json|csv|py|html|tsx|yaml|yml|toml))`")
REPO_REF = re.compile(r"(?:github\.com/|`)([\w-]+/[\w.-]+?)(?:\.git)?(?=[`/)\s,])")
LONG = 2500


@dataclass
class Read:
    category: str
    name: str
    words: int = 0


@dataclass
class QueueItem:
    id: str
    agent: str
    title: str
    rag: str = ""
    reason: str = ""
    action: str = ""
    added: str = ""
    link: str = ""
    draft: str = ""


@dataclass
class Agent:
    name: str
    bot: str
    description: str = ""
    channel: str = ""
    runs: str = ""
    folder: str = ""
    draft: bool = False
    words: int = 0
    reads: list[Read] = field(default_factory=list)
    missing: list[str] = field(default_factory=list)
    queue: int = 0


def _text(p: Path) -> str:
    try:
        return p.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def _front(text: str) -> tuple[dict[str, str], str]:
    m = re.match(r"---\n(.*?)\n---\n", text, re.S)
    if not m:
        return {}, text
    pairs = (line.split(":", 1) for line in m[1].splitlines() if re.match(r"[\w-]+:", line))
    return {k.strip(): v.strip() for k, v in pairs}, text[m.end():]


def _plain(cell: str) -> str:
    return re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", cell).replace("`", "").strip()


def _table(readme: str) -> dict[str, dict[str, str]]:
    """The README's agent table, keyed by folder name."""
    rows, head = {}, None
    for line in readme.splitlines():
        if not line.startswith("|"):
            head = None
            continue
        cells = [_plain(c) for c in line.strip().strip("|").split("|")]
        if head is None:
            head = [c.lower() for c in cells]
        elif "folder" in head and len(cells) == len(head) and not set(cells[0]) <= set("-: "):
            row = dict(zip(head, cells))
            rows[row["folder"].rstrip("/").split("/")[-1]] = row
    return rows


def _which_bot(cfg: Config, *texts: str) -> str:
    # Longest name first, so "Grok Bot" is not mistaken for "Grok".
    for t in texts:
        for b in sorted(cfg.bots.values(), key=lambda b: -len(b.name)):
            if b.id != cfg.default_bot and re.search(rf"\b{re.escape(b.name)}\b", t, re.I):
                return b.id
    return cfg.default_bot


def _reads(folder: Path, repo: Path, texts: list[str]) -> tuple[list[Read], list[str]]:
    joined = "\n".join(texts)
    found: dict[str, Read] = {}
    missing: set[str] = set()
    for ref in sorted(set(FILE_REF.findall(joined))):
        hit = next((p for p in (folder / ref, repo / ref) if p.is_file()), None)
        top = ref.split("/")[2] if ref.startswith("agents/") and ref.count("/") > 2 else ref.split("/")[0]
        if hit:
            name = str(hit.relative_to(repo))
            words = len(_text(hit).split()) if hit.suffix == ".md" else 0
            found[name] = Read(CATEGORIES.get(top, "Notes"), name, words)
        elif top in CATEGORIES:
            missing.add(ref)
    own = repo.name.lower()
    for r in sorted(set(REPO_REF.findall(joined))):
        if r.count("/") == 1 and "github.com/" + r in joined and r.split("/")[1].lower() != own:
            found[r] = Read("Other repos", r)
    for app, pattern in APPS.items():
        if re.search(pattern, joined, re.I if app == "Web search" else 0):
            found[app] = Read("Apps and web", app)
    return sorted(found.values(), key=lambda r: (r.category, r.name)), sorted(missing)


def _queue(folder: Path, agent: str) -> list[QueueItem]:
    items = []
    for f in sorted((folder / "data" / "queue").glob("*.json")):
        try:
            d = json.loads(_text(f))
        except ValueError:
            continue
        if not isinstance(d, dict):
            continue
        s = lambda k: d[k] if isinstance(d.get(k), str) else ""
        items.append(QueueItem(s("id") or f.stem, agent, s("title") or f.stem, s("rag").lower(), s("rag_reason"),
                               s("action"), s("added"), s("action_link") or s("link"), s("draft")))
    return items


def scan(cfg: Config) -> tuple[list[Agent], list[QueueItem], list[str]]:
    """Returns agents, open items, and plain-language problems with the folders themselves."""
    agents, items, problems = [], [], []
    for repo in cfg.repos:
        if not (repo / "agents").is_dir():
            problems.append(f"{repo} has no agents folder, so nothing was read from it.")
            continue
        table = _table(_text(repo / "README.md"))
        for folder in sorted((repo / "agents").iterdir()):
            main = folder / "instructions.md"
            if folder.name.startswith(("_", ".")) or not main.is_file():
                continue
            front, body = _front(_text(main))
            row = table.get(folder.name, {})
            texts = [body] + [_text(p) for d in ("hooks", "skills") for p in sorted((folder / d).glob("*.md"))]
            reads, missing = _reads(folder, repo, texts)
            queue = _queue(folder, folder.name)
            items += queue
            agents.append(Agent(
                folder.name, _which_bot(cfg, row.get("channel", ""), front.get("status", "")),
                row.get("what it does") or front.get("description", ""), row.get("channel", ""), row.get("runs", ""),
                str(folder), front.get("status", "").lower().startswith("draft"), len(body.split()), reads, missing, len(queue)))
    rank = {"red": 0, "amber": 1, "green": 2}
    items.sort(key=lambda i: (rank.get(i.rag, 3), i.added))
    return agents, items, problems


def as_dict(x) -> dict:
    return asdict(x)
