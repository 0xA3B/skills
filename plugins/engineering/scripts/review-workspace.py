#!/usr/bin/env -S uv run --quiet --offline --no-config --no-python-downloads --script
# /// script
# requires-python = ">=3.12"
# ///
"""Run at the source Git root with Git and uv (local Python >=3.12).

create prints the physical path of a private checkout under the system temp
directory. It preserves HEAD history and working files, flattening staged
edits into working changes. No source remotes, hooks or ignored untracked
files are copied. Keep TMPDIR fixed and outside the source for all commands.
verify PATH compares HEAD, paths, contents, modes and links before setup.
Regular files in the copy must have a single link. Refuse special permission
bits and symlinks that do not resolve inside both trees.
remove PATH deletes only that issued checkout, including temporary experiments.
Exit 0 on success, 1 for drift, 2 on refusal or setup error (see stderr).
"""
import hashlib
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
from pathlib import Path


def git(root, *args):
    # A pre-commit hook can export an index or Git directory pointing at the author.
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(GIT_NO_LAZY_FETCH="1", GIT_ALLOW_PROTOCOL="file")
    # Only file enumeration needs the author's global ignore rules.
    if args[0] == "ls-files":
        for key in ("GIT_CONFIG_GLOBAL", "GIT_CONFIG_SYSTEM", "GIT_CONFIG_NOSYSTEM"):
            if key in os.environ:
                env[key] = os.environ[key]
    else:
        env.update(GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")
    return subprocess.run(
        ["git", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", *args],
        cwd=root, env=env, stdout=subprocess.PIPE, check=True,
    ).stdout


def head(root):
    return git(root, "rev-parse", "--verify", "HEAD").strip().decode()


def source_files(root):
    tracked = git(root, "ls-files", "-z", "-t", "--stage")
    for entry in tracked.split(b"\0")[:-1]:
        metadata, name = entry.split(b"\t", 1)
        flag, mode, _, stage = metadata.split()
        if flag == b"S" or mode == b"160000" or stage != b"0":
            raise ValueError(f"sparse, submodule or unmerged entry: {os.fsdecode(name)}")
        yield Path(os.fsdecode(name))
    for name in git(root, "ls-files", "-z", "--others", "--exclude-standard").split(b"\0")[:-1]:
        yield Path(os.fsdecode(name))


def copied_files(root, directory=None):
    # Inspect the filesystem, since the flattened index cannot distinguish a
    # force-added ignored file from debris left by a previous experiment.
    for entry in (directory or root).iterdir():
        if entry == root / ".git":
            continue
        info = entry.lstat()
        if stat.S_ISDIR(info.st_mode):
            yield from copied_files(root, entry)
        else:
            # Equal bytes do not establish that writes stay private to the copy.
            if stat.S_ISREG(info.st_mode) and info.st_nlink != 1:
                raise ValueError(f"hard link in workspace: {entry.relative_to(root)}")
            yield entry.relative_to(root)


def check_symlink(root, link):
    try:
        target = link.resolve(strict=True)
    except (OSError, RuntimeError) as error:
        raise ValueError(f"unresolvable symlink: {link.relative_to(root)}") from error
    if link.readlink().is_absolute() or not target.is_relative_to(root):
        raise ValueError(f"external symlink: {link.relative_to(root)}")


def entries(root, names):
    for name in names:
        src = root / name
        if src.parent.resolve() != src.parent or ".git" in name.parts:
            raise ValueError(f"unsafe path: {name}")
        try:
            mode = src.lstat().st_mode
        except FileNotFoundError:
            continue  # Tracked but deleted in the working tree.
        if stat.S_ISLNK(mode):
            check_symlink(root, src)
        elif not stat.S_ISREG(mode):
            raise ValueError(f"nested repository or special file: {name}")
        elif mode & (stat.S_ISUID | stat.S_ISGID | stat.S_ISVTX):
            raise ValueError(f"special permission bits: {name}")
        yield name, mode


def snapshot(root, names):
    state = {}
    for name, mode in entries(root, names):
        src = root / name
        if stat.S_ISLNK(mode):
            state[name] = os.readlink(src)
        else:
            with src.open("rb") as stream:
                state[name] = (mode, hashlib.file_digest(stream, "sha256").digest())
    return state


def identity(root, copy):
    info = copy.lstat()
    if not stat.S_ISDIR(info.st_mode) or copy.resolve() != copy:
        raise ValueError("expected a physical workspace directory")
    return [str(root), str(copy), info.st_dev, info.st_ino]


def create(root, temp):
    if git(root, "rev-parse", "--show-prefix") != b"\n" or temp.is_relative_to(root):
        raise ValueError("run from the checkout root with a separate temporary directory")
    # A local fetch can succeed with missing parents and no shallow boundary.
    if git(root, "rev-parse", "--is-shallow-repository").strip() != b"false":
        raise ValueError("cannot copy shallow history")
    revision = head(root)
    parent = Path(tempfile.mkdtemp(prefix="review-", dir=temp))
    copy = parent / "checkout"
    try:
        git(parent, "init", "--quiet", "--template=", "checkout")
        git(copy, "fetch", "--quiet", "--no-tags", "--no-recurse-submodules", str(root), "HEAD")
        git(copy, "update-ref", "--no-deref", "HEAD", revision)
        git(copy, "read-tree", revision)
        links = []
        for name, mode in entries(root, source_files(root)):
            dest = copy / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            if stat.S_ISLNK(mode):
                links.append(dest)
                dest.symlink_to(os.readlink(root / name))
            else:
                shutil.copyfile(root / name, dest, follow_symlinks=False)
                dest.chmod(stat.S_IMODE(mode), follow_symlinks=False)
        # A link may precede its target, or the target may have been ignored.
        for link in links:
            check_symlink(copy, link)
        (parent / "owner.json").write_text(json.dumps(identity(root, copy)))
        return copy
    except BaseException:
        shutil.rmtree(parent)
        raise


def main(args):
    if not shutil.which("git"):
        raise ValueError("missing git")
    root = Path.cwd()
    temp = Path(tempfile.gettempdir()).resolve()
    if args == ["create"]:
        print(create(root, temp))
        return 0
    if len(args) != 2 or args[0] not in ("verify", "remove"):
        raise ValueError("usage: review-workspace.py create | verify PATH | remove PATH")
    copy = Path(args[1])
    parent = copy.parent
    if parent.parent != temp or not parent.name.startswith("review-") or copy.name != "checkout":
        raise ValueError("unexpected workspace path")
    marker = parent / "owner.json"
    if identity(root, copy) != json.loads(marker.read_text()):
        raise ValueError("workspace no longer belongs to this checkout")
    if args[0] == "remove":
        shutil.rmtree(copy)
        marker.unlink()
        parent.rmdir()
        return 0
    if not stat.S_ISDIR((copy / ".git").lstat().st_mode):
        raise ValueError("expected independent Git metadata")
    if head(root) != head(copy) or snapshot(root, source_files(root)) != snapshot(
        copy, copied_files(copy)
    ):
        print("review workspace differs from source", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as error:
        print(f"review-workspace: {error}", file=sys.stderr)
        sys.exit(2)
