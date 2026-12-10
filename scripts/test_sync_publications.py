import hashlib
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from sync_publications import FEED, PublicationError, load_feed, synchronize


def sha(data):
    return hashlib.sha256(data).hexdigest()


PNG = b"\x89PNG\r\n\x1a\n" + b"fixture"
IMAGE = "img-" + "ab" * 16 + ".png"
ARTICLE = "first-post"


def snapshot(revision=1, body="今天的想法", with_image=False):
    fields = {
        "title": '随笔："风"\nslug: other', "description": "摘要",
        "date": "2026-12-10", "slug": ARTICLE, "categories": ["日常"], "tags": ["风", "雨"],
    }
    assets = []
    if with_image:
        fields["image"] = IMAGE
        body += f"\n![照片]({IMAGE})"
        assets.append({"filename": IMAGE, "size": len(PNG), "sha256": sha(PNG)})
    header = "\n".join(k + ": " + json.dumps(v, ensure_ascii=False) for k, v in fields.items())
    return {"id": ARTICLE, "revision": revision, "markdown": f"---\n{header}\n---\n\n{body}\n",
            "assets": assets, "baseSha256": None}


def tombstone(revision=2, slug=ARTICLE, base=None):
    return {"id": slug, "revision": revision, "deleted": True, "baseSha256": base}


class SyncTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.bundle = self.root / "content" / "post" / ARTICLE
        self.receipt = self.root / "static" / "studio-receipts.json"

    def sync(self, article, download=lambda *_: PNG, dry_run=False):
        return synchronize(self.root, {"version": 1, "articles": [article]}, download, dry_run)

    def test_exact_markdown_assets_and_receipt_are_idempotent(self):
        article = snapshot(with_image=True)
        self.assertEqual(self.sync(article, dry_run=True), ([ARTICLE], []))
        self.assertFalse(self.bundle.exists())
        self.assertEqual(self.sync(article), ([ARTICLE], []))
        self.assertEqual((self.bundle / "index.md").read_bytes(), article["markdown"].encode())
        self.assertEqual((self.bundle / IMAGE).read_bytes(), PNG)
        before = self.receipt.read_bytes()
        self.assertEqual(json.loads(before)["publications"][ARTICLE]["revision"], 1)
        self.assertEqual(self.sync(article, lambda *_: self.fail("unchanged asset fetched")), ([], []))
        self.assertEqual(self.receipt.read_bytes(), before)
        self.assertEqual(self.sync(snapshot(2)), ([ARTICLE], []))
        self.assertFalse((self.bundle / IMAGE).exists())

    def test_protects_local_edits_and_unmanaged_content(self):
        self.bundle.mkdir(parents=True)
        target = self.bundle / "index.md"
        target.write_bytes(b"original handwritten version\n")
        changed, conflicts = self.sync(snapshot())
        self.assertFalse(changed)
        self.assertTrue(conflicts)
        article = snapshot()
        article["baseSha256"] = sha(target.read_bytes())
        self.assertEqual(self.sync(article), ([ARTICLE], []))
        target.write_bytes(b"manual change")
        changed, conflicts = self.sync(snapshot(2, body="edited"))
        self.assertFalse(changed)
        self.assertTrue(conflicts)
        self.assertEqual(target.read_bytes(), b"manual change")
        self.assertEqual(json.loads(self.receipt.read_bytes())["publications"][ARTICLE]["revision"], 1)

    def test_bad_asset_aborts_article_and_receipt(self):
        with self.assertRaises(PublicationError):
            self.sync(snapshot(with_image=True), lambda *_: b"different")
        self.assertFalse((self.bundle / "index.md").exists())
        self.assertFalse(self.receipt.exists())

    def test_loads_bounded_pages_and_rejects_stuck_cursor(self):
        first = {"version": 1, "articles": [{"id": "alpha"}], "next": "alpha"}
        last = {"version": 1, "articles": [{"id": "welcome"}], "next": None}
        pages = {FEED: first, FEED + "?after=alpha": last}
        read = lambda url, limit: json.dumps(pages[url]).encode()
        self.assertEqual([a["id"] for a in load_feed(read)["articles"]], ["alpha", "welcome"])
        pages[FEED + "?after=alpha"] = first
        with self.assertRaises(PublicationError):
            load_feed(read)

    def test_failed_feed_cannot_commit_an_earlier_valid_article(self):
        feed = {"version": 1, "articles": [snapshot(), {"id": "../invalid"}]}
        with self.assertRaises(PublicationError):
            synchronize(self.root, feed, lambda *_: PNG)
        self.assertFalse(self.bundle.exists())
        self.assertFalse(self.receipt.exists())

    def test_immutable_revision_and_stale_feed_do_not_revert_content(self):
        self.sync(snapshot(2))
        for candidate in (snapshot(2, body="altered"), snapshot(1)):
            with self.assertRaises(PublicationError):
                self.sync(candidate)
        self.assertEqual((self.bundle / "index.md").read_bytes(), snapshot(2)["markdown"].encode())

    def test_welcome_preserves_original_bytes_before_and_after_removing_its_seed_category(self):
        target = self.root / "content/post/welcome/index.md"
        target.parent.mkdir(parents=True)
        original = Path(__file__).resolve().parents[1] / "content/post/welcome/index.md"
        if not original.is_file():
            self.skipTest("Welcome was removed from the blog")
        seed = original.read_bytes().replace(b"\r\n", b"\n")
        old_category = "categories:\n  - 随笔\n---\n".encode()
        new_category = b"categories: []\n---\n"
        if new_category in seed:
            seed = seed.replace(new_category, old_category, 1)
        if sha(seed) != "5a3ea3e2154735d5cc4743398ed4e0da0a3fdb6b4d935b71d4f666aa2d08b539":
            self.skipTest("Welcome has since been edited in the blog")
        target.write_bytes(seed)
        article = dict(id="welcome", revision=1, markdown=seed.decode(), baseSha256=sha(seed), assets=[])
        self.assertEqual(self.sync(article), (["welcome"], []))
        self.assertEqual(target.read_bytes(), seed)
        revised = seed.replace(old_category, new_category, 1)
        self.assertNotEqual(seed, revised)
        published = dict(article, revision=2, markdown=revised.decode())
        self.assertEqual(self.sync(published), (["welcome"], []))
        self.assertEqual(target.read_bytes(), revised)
        self.assertEqual(self.sync(published), ([], []))
        with self.assertRaises(PublicationError):
            self.sync(dict(published, revision=3, markdown=revised.decode() + "额外修改"))
        self.assertEqual(target.read_bytes(), revised)

    def test_delete_removes_only_tracked_hashes_and_is_idempotent(self):
        self.sync(snapshot(with_image=True))
        foreign = self.bundle / "notes.txt"
        foreign.write_bytes(b"handwritten")
        empty = {"version": 1, "articles": []}
        self.assertEqual(synchronize(self.root, empty, None), ([], []))
        self.assertTrue((self.bundle / IMAGE).exists())
        self.assertEqual(self.sync(tombstone(), dry_run=True), ([ARTICLE], []))
        self.assertTrue((self.bundle / "index.md").exists())
        self.assertEqual(self.sync(tombstone()), ([ARTICLE], []))
        self.assertEqual([p.name for p in self.bundle.iterdir()], ["notes.txt"])
        self.assertEqual(foreign.read_bytes(), b"handwritten")
        data = self.receipt.read_bytes()
        self.assertEqual(json.loads(data)["publications"][ARTICLE], {"deleted": True, "revision": 2})
        self.assertEqual(self.sync(tombstone()), ([], []))
        self.assertEqual(self.receipt.read_bytes(), data)
        for stale in [snapshot(1), snapshot(2), snapshot(3), tombstone(1)]:
            with self.assertRaises(PublicationError):
                self.sync(stale)
        self.assertFalse((self.bundle / "index.md").exists())

    def test_delete_conflict_cannot_partially_remove_the_bundle(self):
        self.sync(snapshot(with_image=True))
        index = self.bundle / "index.md"
        image = self.bundle / IMAGE
        contents = index.read_bytes()
        receipt = self.receipt.read_bytes()
        image.write_bytes(b"manually replaced")
        changed, conflicts = self.sync(tombstone())
        self.assertFalse(changed)
        self.assertTrue(conflicts)
        self.assertEqual(index.read_bytes(), contents)
        self.assertEqual(image.read_bytes(), b"manually replaced")
        self.assertEqual(self.receipt.read_bytes(), receipt)
        image.write_bytes(PNG)
        index.write_bytes(b"new handwritten version")
        self.assertTrue(self.sync(tombstone())[1])
        self.assertEqual(image.read_bytes(), PNG)

    def test_delete_before_first_sync_never_owns_foreign_article(self):
        self.bundle.mkdir(parents=True)
        index = self.bundle / "index.md"
        index.write_bytes(b"unrelated")
        self.assertTrue(self.sync(tombstone())[1])
        self.assertEqual(index.read_bytes(), b"unrelated")
        self.assertFalse(self.receipt.exists())
        self.assertEqual(self.sync(tombstone(slug="never-imported")), (["never-imported"], []))
        self.assertFalse((self.bundle.parent / "never-imported").exists())

    def test_welcome_seed_before_receipt_requires_both_slug_and_exact_digest(self):
        seed = b"fixed bootstrap fixture"
        checksum = sha(seed)
        target = self.root / "content/post/welcome/index.md"
        target.parent.mkdir(parents=True)
        with patch("sync_publications.WELCOME", checksum):
            target.write_bytes(b"handwritten override")
            self.assertTrue(self.sync(tombstone(slug="welcome", base=checksum))[1])
            self.assertEqual(target.read_bytes(), b"handwritten override")
            target.write_bytes(seed)
            self.assertTrue(self.sync(tombstone(slug="welcome"))[1])
            with self.assertRaises(PublicationError):
                self.sync(tombstone(slug="unrelated", base=checksum))
            self.assertEqual(self.sync(tombstone(slug="welcome", base=checksum)), (["welcome"], []))
        self.assertFalse(target.exists())

    def test_tombstone_rejects_ambiguous_snapshot_and_forged_asset_key(self):
        self.sync(snapshot(with_image=True))
        mixed = dict(snapshot(2), deleted=True)
        with self.assertRaises(PublicationError):
            self.sync(mixed)
        receipt = json.loads(self.receipt.read_bytes())
        assets = receipt["publications"][ARTICLE]["assets"]
        assets["notes.txt"] = dict(assets.pop(IMAGE), filename=IMAGE)
        self.receipt.write_text(json.dumps(receipt))
        target = self.bundle / "notes.txt"
        target.write_bytes(PNG)
        with self.assertRaises(PublicationError):
            self.sync(tombstone())
        self.assertEqual(target.read_bytes(), PNG)

    def test_rejects_path_frontmatter_and_asset_injection(self):
        for transform in (
            lambda a: a.update(id="../elsewhere"),
            lambda a: a.update(markdown=a["markdown"].replace("title:", "layout:")),
            lambda a: a.update(markdown=a["markdown"].replace('slug: "first-post"', 'slug: "different"')),
            lambda a: a.update(markdown=a["markdown"] + '\n![图](https://example.com/image.png)'),
            lambda a: a.update(markdown=a["markdown"] + '\n{{< figure src="wrong" >}}'),
            lambda a: a["assets"][0].update(filename="../../elsewhere"),
        ):
            article = snapshot(with_image=True)
            transform(article)
            with self.subTest(article=article), self.assertRaises(PublicationError):
                self.sync(article)
            self.assertFalse(self.receipt.exists())

    def test_rejects_symlinked_bundle(self):
        self.bundle.parent.mkdir(parents=True)
        outside = self.root / "outside"
        outside.mkdir()
        try:
            self.bundle.symlink_to(outside, target_is_directory=True)
        except OSError:
            if os.name != "nt":
                raise
            # Windows permits creating directory junctions without the symlink privilege.
            env = dict(os.environ, STUDIO_FIXTURE_LINK=str(self.bundle), STUDIO_FIXTURE_TARGET=str(outside))
            subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command",
                            "New-Item -ErrorAction Stop -ItemType Junction -Path $env:STUDIO_FIXTURE_LINK "
                            "-Target $env:STUDIO_FIXTURE_TARGET | Out-Null"], env=env, check=True)
        with self.assertRaises(PublicationError):
            self.sync(snapshot())
        self.assertFalse((outside / "index.md").exists())

    def test_deploy_dispatch_recovery(self):
        bash = shutil.which("bash")
        if os.name == "nt" and shutil.which("git"):
            git_bash = Path(shutil.which("git")).parents[1] / "bin/bash.exe"
            bash = str(git_bash) if git_bash.is_file() else bash
        if not bash:
            self.skipTest("Bash unavailable")
        wrappers = """
git() {
    case "$*" in
        "log -1 --format=%s") echo "Sync published studio articles";;
        "log -1 --format=%ae") echo "41898282+github-actions[bot]@users.noreply.github.com";;
        "rev-parse HEAD") echo local-sha;;
        ls-remote*) printf '%s\\trefs/heads/master\\n' "$REMOTE_SHA";;
        *) return 92;;
    esac
}
gh() {
    case "$1" in
        api)
            [[ "$*" == *"head_sha=local-sha"* && "$*" == *"branch=master"* ]] || return 93
            echo "$COUNT";;
        workflow)
            [[ "$*" == "workflow run deploy.yml --ref master" ]] || return 94
            echo dispatched
            return "$DISPATCH_CODE";;
        *) return 95;;
    esac
}
source ./ensure-studio-deploy.sh
"""
        for remote, count, code, exit_code, dispatched in (
            ("local-sha", "0", "1", 1, True),    # First dispatch failed.
            ("local-sha", "0", "0", 0, True),    # Next schedule recovers.
            ("local-sha", "1", "0", 0, False),   # Build already exists.
            ("new-sha", "0", "0", 0, False),     # Concurrent push owns deployment.
            ("local-sha", "invalid", "0", 1, False),
        ):
            with self.subTest(remote=remote, count=count, code=code):
                env = dict(os.environ, BRANCH="master", GITHUB_REPOSITORY="owner/blog",
                           REMOTE_SHA=remote, COUNT=count, DISPATCH_CODE=code)
                result = subprocess.run([bash, "-c", wrappers], cwd=Path(__file__).resolve().parent,
                                        env=env, capture_output=True, text=True, timeout=20)
                self.assertEqual(result.returncode, exit_code, result.stderr)
                self.assertEqual("dispatched" in result.stdout, dispatched)


if __name__ == "__main__":
    unittest.main()
