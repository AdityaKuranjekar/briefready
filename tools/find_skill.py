"""Rank playbooks (or our docs) by TF-IDF cosine similarity. Standard library only, runs locally.

python tools/find_skill.py "review my architecture"
python tools/find_skill.py --docs "round 3 fee"
"""
import argparse
import math
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STOP = set("a an and are as at be by for from how i in is it my of on or our that the this to use we what when with you your".split())


def words(text):
    found = re.findall(r"[a-z0-9]{2,}", text.lower())
    return [re.sub(r"(ing|ed|s)$", "", w) if len(w) > 5 else w for w in found if w not in STOP]


def skill_entries():
    for base in ("skills", "skill-library"):
        for path in (ROOT / ".claude" / base).rglob("SKILL.md"):
            text = path.read_text(encoding="utf-8", errors="replace")
            match = re.search(r"^description:\s*[>|]?-?\s*(.+?)(?=^[\w-]+:|^---)", text, re.M | re.S)
            description = " ".join(match.group(1).split()).strip('"') if match else ""
            name = path.parent.name
            # The name and description say what a playbook is for, so they outweigh the body.
            yield path, description, words(f"{name} {name} {name} {description} {description}") + words(text)[:300]


def doc_entries():
    paths = [ROOT / "STATUS.md", ROOT / "AGENTS.md", *(ROOT / "docs").rglob("*.md")]
    for path in (p for p in paths if p.exists()):
        for part in re.split(r"(?m)^(?=#{1,3} )", path.read_text(encoding="utf-8", errors="replace")):
            if part.strip():
                yield path, " ".join(part.split()), words(part)


def rank(entries, query):
    entries = list(entries)
    seen = Counter(w for _, _, ws in entries for w in set(ws))

    def vector(ws):
        return {w: (1 + math.log(c)) * math.log(1 + len(entries) / seen[w]) for w, c in Counter(ws).items() if w in seen}

    target = vector(words(query))
    size = lambda v: math.sqrt(sum(x * x for x in v.values())) or 1
    scored = []
    for path, text, ws in entries:
        v = vector(ws)
        scored.append((sum(target[w] * v.get(w, 0) for w in target) / (size(target) * size(v)), path, text))
    return sorted((s for s in scored if s[0] > 0), key=lambda s: -s[0])


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    args.add_argument("query")
    args.add_argument("--docs", action="store_true", help="search our notes instead of playbooks")
    args.add_argument("-n", type=int, default=5)
    a = args.parse_args()
    results = rank(doc_entries() if a.docs else skill_entries(), a.query)[: a.n]
    for score, path, text in results:
        print(f"{score:.2f}  {path.relative_to(ROOT).as_posix()}\n      {text[:160]}")
    if not results:
        sys.exit("No match. Try other words.")
