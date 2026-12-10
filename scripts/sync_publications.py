"""Materialize the studio's public publication feed as Hugo page bundles."""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import urllib.request


FEED = "https://jimmy-rice996-comments.validbench128.chatgpt.site/api/publications"
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
IMAGE = re.compile(r"img-[a-f0-9]{32}\.(?:jpg|png|gif|webp)")
SHA = re.compile(r"[a-f0-9]{64}")
WELCOME = "5a3ea3e2154735d5cc4743398ed4e0da0a3fdb6b4d935b71d4f666aa2d08b539"
WELCOME_WITHOUT_CATEGORY = "7d555997398951574d15eea17be2e2c0838460cf2febf2ff88644ede5d1c9087"
RECEIPT = Path("static/studio-receipts.json")
MAX_IMAGE = 8 * 1024 * 1024


class PublicationError(ValueError):
    """Invalid or inconsistent public snapshot. Never commit a partial import."""


class Conflict(Exception):
    """An article was independently edited in Git."""


def require(condition, message):
    if not condition:
        raise PublicationError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def matches(pattern, value):
    return isinstance(value, str) and pattern.fullmatch(value) is not None


def valid_slug(value):
    return matches(SLUG, value) and len(value) <= 80


def checked_path(root, relative):
    path = root
    for part in relative.parts:
        require(part not in ("", ".", "..") and not Path(part).anchor, "Invalid output path")
        path = path / part
        try:
            info = path.lstat()
        except FileNotFoundError:
            continue
        reparse_point = getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
        require(not stat.S_ISLNK(info.st_mode) and not reparse_point, f"Symlink or junction in output path: {relative}")
    return path


def file_digest(path):
    if not path.exists():
        return None
    require(path.is_file(), f"Expected a regular file: {path.name}")
    with path.open("rb") as stream:
        h = hashlib.sha256()
        for block in iter(lambda: stream.read(65536), b""):
            h.update(block)
    return h.hexdigest()


def validate_markdown(slug, text, assets, checksum):
    # The legacy page keeps its timestamp and plain YAML slug when the original
    # 随笔 category is removed. Only those two complete byte sequences qualify.
    if slug == "welcome" and checksum in (WELCOME, WELCOME_WITHOUT_CATEGORY) and not assets:
        return
    require(text.startswith("---\n"), "Missing studio front matter")
    header, boundary, body = text[4:].partition("\n---\n")
    require(boundary and "\x00" not in text, "Invalid front matter boundary")
    fields = {}
    for line in header.split("\n"):
        key, sep, value = line.partition(": ")
        require(sep and key in {"title", "description", "date", "slug", "categories", "tags", "image"}
                and key not in fields, "Unexpected or duplicate front matter field")
        # The studio writes one JSON-quoted value per line, inside YAML front matter.
        require(value.startswith(('"', "[")), "Unquoted or invalid front matter value")
        fields[key] = json.loads(value)
    require(fields.get("slug") == slug, "Slug does not match bundle")
    require(isinstance(fields.get("title"), str) and 0 < len(fields["title"]) <= 200, "Invalid title")
    require(isinstance(fields.get("description", ""), str) and len(fields.get("description", "")) <= 1000, "Invalid description")
    date = fields.get("date")
    require(isinstance(date, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", date), "Invalid publication date")
    try:
        datetime.date.fromisoformat(date)
    except ValueError as error:
        raise PublicationError("Invalid publication date") from error
    for key in ("categories", "tags"):
        names = fields.get(key, [])
        require(isinstance(names, list) and len(names) <= 32 and
                all(isinstance(v, str) and 0 < len(v) <= 80 for v in names), f"Invalid {key}")
    parser = Path(__file__).with_name("publication-images.mjs")
    result = subprocess.run(["node", str(parser)], input=body.encode(), capture_output=True, timeout=30)
    require(result.returncode == 0, "Invalid Markdown markup or image destination")
    referenced = set(json.loads(result.stdout))
    if "image" in fields:
        require(matches(IMAGE, fields["image"]), "Invalid cover filename")
        referenced.add(fields["image"])
    require(referenced == set(assets), "Published assets do not match body and cover")


def asset_map(items):
    require(isinstance(items, list) and len(items) <= 32, "Invalid asset list")
    assets = {}
    for item in items:
        require(isinstance(item, dict), "Invalid asset metadata")
        name, size, sha = item.get("filename"), item.get("size"), item.get("sha256")
        require(matches(IMAGE, name) and name not in assets, "Invalid or duplicate image filename")
        require(type(size) is int and 0 < size <= MAX_IMAGE and matches(SHA, sha), "Invalid image size or digest")
        assets[name] = {"sha256": sha, "size": size}
    return assets


def is_image(name, data):
    if name.endswith(".png"):
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    if name.endswith(".jpg"):
        return data.startswith(b"\xff\xd8\xff")
    if name.endswith(".gif"):
        return data[:6] in (b"GIF87a", b"GIF89a")
    return data[:4] == b"RIFF" and data[8:12] == b"WEBP"


def prepare_deletion(root, article, previous):
    slug, revision = article["id"], article["revision"]
    require(set(article) == {"id", "revision", "deleted", "baseSha256"} and article["deleted"] is True,
            "Invalid deletion record")
    base = article["baseSha256"]
    require(base is None or (slug == "welcome" and base == WELCOME), "Unknown deletion seed")
    record = {"revision": revision, "deleted": True}
    if previous == record:
        return None, []
    require(not previous or (not previous.get("deleted") and revision > previous["revision"]),
            f"{slug}: deletion revision changed in place or regressed")
    bundle = Path("content/post") / slug
    # A deletion may arrive before the first scheduled import. Ownership then
    # extends only to the explicitly fingerprinted, pre-studio welcome source.
    owned = {"index.md": previous["markdownSha256"] if previous else base}
    if previous:
        owned.update({name: meta["sha256"] for name, meta in previous["assets"].items()})
    elif checked_path(root, bundle.with_suffix(".md")).exists():
        raise Conflict(f"{slug}: unmanaged article occupies this address; deletion withheld")
    edits = []
    for name, expected in owned.items():
        target = bundle / name
        actual = file_digest(checked_path(root, target))
        if actual is None:
            continue
        if actual != expected:
            raise Conflict(f"{slug}: {name} differs from the last studio version; deletion withheld")
        edits.append((target, actual, None))
    return record, edits


def prepare_article(root, staging, article, previous, download):
    slug = article["id"]
    revision = article.get("revision")
    require(type(revision) is int and revision >= 1, "Invalid publication revision")
    if "deleted" in article:
        return prepare_deletion(root, article, previous)
    require(not (previous and previous.get("deleted")), f"{slug}: deleted publication ID cannot be reused")
    text = article.get("markdown")
    require(isinstance(text, str) and len(text.encode()) <= 1024 * 1024, "Invalid Markdown size")
    content = text.encode()
    checksum = digest(content)
    base = article.get("baseSha256")
    require(base is None or matches(SHA, base), "Invalid source digest")
    assets = asset_map(article.get("assets"))
    record = {"revision": revision, "markdownSha256": checksum, "assets": assets}

    if previous and revision <= previous["revision"]:
        if revision == previous["revision"] and previous == record:
            return None, []
        raise PublicationError(f"{slug}: publication revision changed in place or regressed")
    validate_markdown(slug, text, assets, checksum)
    bundle = Path("content/post") / slug
    folder = checked_path(root, bundle)
    path = checked_path(root, bundle / "index.md")
    old = file_digest(path)
    expected = previous["markdownSha256"] if previous else base
    if old != checksum and old != expected:
        raise Conflict(f"{slug}: index.md changed independently; revision {revision} withheld")
    if old is None and not previous:
        if (folder.exists() and any(folder.iterdir())) or checked_path(root, bundle.with_suffix(".md")).exists():
            raise Conflict(f"{slug}: existing content occupies this bundle")
    old_assets = previous["assets"] if previous else {}
    # First validate every destination, before downloading or writing anything.
    changes = []
    for name in sorted(set(assets) | set(old_assets)):
        target = bundle / name
        local = file_digest(checked_path(root, target))
        wanted = assets.get(name, {}).get("sha256")
        if local == wanted:
            continue
        if local != old_assets.get(name, {}).get("sha256"):
            raise Conflict(f"{slug}: image {name} changed independently; revision {revision} withheld")
        changes.append((target, local, assets.get(name)))
    edits = []
    tmp = staging / slug
    tmp.mkdir()
    for target, old_hash, metadata in changes:
        staged = None
        if metadata:
            data = download(slug, target.name, metadata["size"])
            require(len(data) == metadata["size"] and digest(data) == metadata["sha256"]
                    and is_image(target.name, data), f"{slug}: invalid downloaded image")
            staged = tmp / target.name
            staged.write_bytes(data)
        edits.append((target, old_hash, staged))
    if old != checksum:
        staged = tmp / "index.md"
        staged.write_bytes(content)
        edits.append((bundle / "index.md", old, staged))
    return record, edits


def read_receipt(path):
    if not path.exists():
        return {"version": 1, "publications": {}}
    require(path.is_file(), "Invalid receipt path")
    payload = json.loads(path.read_bytes())
    require(isinstance(payload, dict) and payload.get("version") == 1
            and isinstance(payload.get("publications"), dict), "Invalid studio receipt")
    for slug, record in payload["publications"].items():
        require(valid_slug(slug) and isinstance(record, dict) and type(record.get("revision")) is int
                and record["revision"] > 0, "Invalid receipt entry")
        if "deleted" in record:
            require(record["deleted"] is True and set(record) == {"revision", "deleted"}, "Invalid deletion receipt")
            continue
        require(matches(SHA, record.get("markdownSha256")), "Invalid receipt Markdown digest")
        assets = record.get("assets")
        require(isinstance(assets, dict) and all(isinstance(item, dict) and set(item) == {"size", "sha256"}
                                                 for item in assets.values()), "Invalid receipt assets")
        asset_map([{**item, "filename": name} for name, item in assets.items()])
    return payload


def synchronize(root, feed, download, dry_run=False):
    require(isinstance(feed, dict) and feed.get("version") == 1
            and isinstance(feed.get("articles"), list), "Invalid publication feed")
    receipt_path = checked_path(root, RECEIPT)
    receipt_hash = file_digest(receipt_path)
    receipt = read_receipt(receipt_path)
    seen, changed, conflicts, edits = set(), [], [], []
    with tempfile.TemporaryDirectory() as folder:
        staging = Path(folder)
        for article in feed["articles"]:
            require(isinstance(article, dict), "Invalid article entry")
            slug = article.get("id")
            require(valid_slug(slug) and slug not in seen, "Invalid or duplicate article ID")
            seen.add(slug)
            try:
                record, files = prepare_article(root, staging, article, receipt["publications"].get(slug), download)
            except Conflict as error:
                conflicts.append(str(error))
                continue
            if record:
                receipt["publications"][slug] = record
                changed.append(slug)
                edits.extend(files)
        if not changed or dry_run:
            return changed, conflicts
        staged_receipt = staging / "receipt.json"
        staged_receipt.write_bytes((json.dumps(receipt, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode())
        edits.append((RECEIPT, receipt_hash, staged_receipt))
        for relative, initial, _ in edits:
            require(file_digest(checked_path(root, relative)) == initial, "Working tree changed during sync")
        for relative, _, source in edits:
            target = checked_path(root, relative)
            if source is None:
                target.unlink()
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as tmp:
                    with source.open("rb") as stream:
                        shutil.copyfileobj(stream, tmp)
                os.replace(tmp.name, target)
    return changed, conflicts


class NoRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def read_url(url, limit):
    request = urllib.request.Request(url, headers={"User-Agent": "Jimmy-studio-sync/1"})
    with urllib.request.build_opener(NoRedirects()).open(request, timeout=30) as response:
        data = response.read(limit + 1)
        require(len(data) <= limit, "Public response exceeds size limit")
        return data


def load_feed(read_page):
    articles = []
    after = None
    while True:
        url = FEED if after is None else FEED + "?after=" + after
        page = json.loads(read_page(url, 12 * 1024 * 1024))
        require(isinstance(page, dict) and page.get("version") == 1 and isinstance(page.get("articles"), list),
                "Invalid publication feed page")
        articles.extend(page["articles"])
        cursor = page.get("next")
        if cursor is None:
            return {"version": 1, "articles": articles}
        require(valid_slug(cursor) and (after is None or cursor > after) and page["articles"]
                and page["articles"][-1].get("id") == cursor, "Invalid pagination cursor")
        after = cursor


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="Validate without changing the working tree")
    options = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    feed = load_feed(read_url)
    changed, conflicts = synchronize(root, feed, lambda slug, name, size: read_url(
        f"{FEED}/{slug}/images/{name}", size), options.dry_run)
    print("Changed revisions:", ", ".join(changed) or "none")
    for message in conflicts:
        print("CONFLICT:", message, file=sys.stderr)
    if os.getenv("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as out:
            print("conflicts=" + str(len(conflicts)), file=out)
    elif conflicts:
        return 1
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as exc:
        sys.exit("Studio sync failed: " + str(exc))
