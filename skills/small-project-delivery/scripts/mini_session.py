#!/usr/bin/env python3
"""Manage lightweight delivery packs for small project work."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

PHASES = ["brief", "build", "verify", "handoff"]
REQUIRED_FILES = [
    "brief.md",
    "todo.md",
    "acceptance.md",
    "notes.md",
    "session.json",
]


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


def template_root() -> Path:
    return Path(__file__).resolve().parent.parent / "assets" / "mini-pack"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Initialize and maintain lightweight small-project sessions."
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    init_parser = subparsers.add_parser("init", help="Create a new lightweight session pack")
    add_common_path_args(init_parser)
    init_parser.add_argument("--title", required=True, help="Human-readable task title")
    init_parser.add_argument("--goal", required=True, help="One-sentence target outcome")
    init_parser.add_argument(
        "--mode",
        choices=["manual", "auto"],
        default="auto",
        help="Execution style for the session",
    )
    init_parser.add_argument(
        "--scope-path",
        action="append",
        default=[],
        help="Path the task is expected to touch",
    )
    init_parser.add_argument(
        "--acceptance-check",
        action="append",
        default=[],
        help="Acceptance check to seed into acceptance.md and session.json",
    )

    status_parser = subparsers.add_parser("status", help="Show current session state")
    add_common_path_args(status_parser)

    checkpoint_parser = subparsers.add_parser(
        "checkpoint", help="Record progress and optionally advance phases"
    )
    add_common_path_args(checkpoint_parser)
    checkpoint_parser.add_argument(
        "--phase",
        choices=PHASES,
        help="Phase this checkpoint belongs to; defaults to the current phase",
    )
    checkpoint_parser.add_argument("--summary", required=True, help="What happened")
    checkpoint_parser.add_argument(
        "--decision",
        action="append",
        default=[],
        help="Decision made at this checkpoint",
    )
    checkpoint_parser.add_argument(
        "--blocker",
        action="append",
        default=[],
        help="Open blocker captured at this checkpoint",
    )
    checkpoint_parser.add_argument(
        "--changed-file",
        action="append",
        default=[],
        help="File changed since the previous checkpoint",
    )
    checkpoint_parser.add_argument(
        "--acceptance-pass",
        action="append",
        default=[],
        help="Acceptance check that passed",
    )
    checkpoint_parser.add_argument(
        "--acceptance-fail",
        action="append",
        default=[],
        help="Acceptance check that failed",
    )
    checkpoint_parser.add_argument(
        "--next-step",
        default="",
        help="Most important next action",
    )
    checkpoint_parser.add_argument(
        "--complete-phase",
        action="store_true",
        help="Mark the current phase complete and advance",
    )
    checkpoint_parser.add_argument(
        "--next-phase",
        choices=PHASES,
        help="Phase to advance to after completing the current phase",
    )
    checkpoint_parser.add_argument(
        "--session-status",
        choices=["active", "blocked", "completed"],
        help="Override the overall session status",
    )

    validate_parser = subparsers.add_parser(
        "validate", help="Check that the lightweight session pack is structurally consistent"
    )
    add_common_path_args(validate_parser)

    return parser.parse_args()


def add_common_path_args(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--root", default=".", help="Project root that owns the session pack")
    parser.add_argument("--slug", required=True, help="Stable slug for this task")
    parser.add_argument(
        "--workdir",
        default=".mini-work",
        help="Directory under the project root that stores session packs",
    )


def session_dir(root: str, workdir: str, slug: str) -> Path:
    return Path(root).resolve() / workdir / slug


def load_session(target_dir: Path) -> dict:
    session_path = target_dir / "session.json"
    if not session_path.exists():
        raise FileNotFoundError(f"Session file not found: {session_path}")
    return json.loads(session_path.read_text())


def save_session(target_dir: Path, session: dict) -> None:
    (target_dir / "session.json").write_text(json.dumps(session, indent=2) + "\n")


def render_template(name: str, replacements: dict[str, str]) -> str:
    template = (template_root() / name).read_text()
    for key, value in replacements.items():
        template = template.replace(f"__{key}__", value)
    return template


def bullet_list(items: list[str], fallback: str) -> str:
    entries = [item.strip() for item in items if item.strip()]
    if not entries:
        return f"- {fallback}"
    return "\n".join(f"- {item}" for item in entries)


def phase_lookup(session: dict) -> dict[str, dict]:
    return {phase["name"]: phase for phase in session["phases"]}


def next_pending_phase(session: dict) -> str | None:
    for phase in session["phases"]:
        if phase["status"] == "pending":
            return phase["name"]
    return None


def set_current_phase(session: dict, phase_name: str) -> None:
    for phase in session["phases"]:
        if phase["name"] != phase_name and phase["status"] == "in_progress":
            phase["status"] = "pending"
        if phase["name"] == phase_name and phase["status"] == "pending":
            phase["status"] = "in_progress"
    session["current_phase"] = phase_name


def upsert_acceptance(session: dict, names: list[str], status: str) -> None:
    checks = {item["name"]: item for item in session["acceptance_checks"]}
    for name in names:
        clean = name.strip()
        if not clean:
            continue
        checks.setdefault(clean, {"name": clean, "status": "pending"})
        checks[clean]["status"] = status
    session["acceptance_checks"] = list(checks.values())


def command_init(args: argparse.Namespace) -> int:
    target_dir = session_dir(args.root, args.workdir, args.slug)
    if target_dir.exists():
        print(f"Session already exists: {target_dir}", file=sys.stderr)
        return 1

    created_at = utc_now()
    target_dir.mkdir(parents=True, exist_ok=False)
    session = {
        "slug": args.slug,
        "title": args.title,
        "goal": args.goal,
        "mode": args.mode,
        "status": "active",
        "current_phase": PHASES[0],
        "created_at": created_at,
        "updated_at": created_at,
        "scope_paths": args.scope_path,
        "acceptance_checks": [
            {"name": item, "status": "pending"}
            for item in args.acceptance_check
            if item.strip()
        ],
        "phases": [
            {"name": phase, "status": "in_progress" if phase == PHASES[0] else "pending"}
            for phase in PHASES
        ],
        "last_checkpoint": None,
    }
    replacements = {
        "TITLE": args.title,
        "GOAL": args.goal,
        "MODE": args.mode,
        "CURRENT_PHASE": PHASES[0],
        "SLUG": args.slug,
        "CREATED_AT": created_at,
        "SCOPE_PATHS": bullet_list(
            args.scope_path, "Add the one or two paths this small task is expected to touch."
        ),
        "ACCEPTANCE_CHECKS": bullet_list(
            args.acceptance_check,
            "Add one or two concrete checks before leaving the brief phase.",
        ),
    }
    for template_name in [
        "brief.md.template",
        "todo.md.template",
        "acceptance.md.template",
        "notes.md.template",
    ]:
        target_name = template_name.replace(".template", "")
        (target_dir / target_name).write_text(render_template(template_name, replacements))
    save_session(target_dir, session)
    print(f"Initialized lightweight session pack: {target_dir}")
    return 0


def command_status(args: argparse.Namespace) -> int:
    target_dir = session_dir(args.root, args.workdir, args.slug)
    session = load_session(target_dir)
    completed = sum(1 for phase in session["phases"] if phase["status"] == "completed")
    total = len(session["phases"])
    passed = sum(1 for item in session["acceptance_checks"] if item["status"] == "passed")
    failed = sum(1 for item in session["acceptance_checks"] if item["status"] == "failed")
    pending = sum(1 for item in session["acceptance_checks"] if item["status"] == "pending")
    print(f"session_dir: {target_dir}")
    print(f"title: {session['title']}")
    print(f"goal: {session['goal']}")
    print(f"mode: {session['mode']}")
    print(f"status: {session['status']}")
    print(f"current_phase: {session['current_phase']}")
    print(f"phase_progress: {completed}/{total} complete")
    print(f"acceptance: {passed} passed, {failed} failed, {pending} pending")
    if session["scope_paths"]:
        print("scope_paths:")
        for item in session["scope_paths"]:
            print(f"  - {item}")
    if session["last_checkpoint"]:
        checkpoint = session["last_checkpoint"]
        print(f"last_checkpoint_at: {checkpoint['at']}")
        print(f"last_summary: {checkpoint['summary']}")
        if checkpoint["next_step"]:
            print(f"next_step: {checkpoint['next_step']}")
    return 0


def command_checkpoint(args: argparse.Namespace) -> int:
    target_dir = session_dir(args.root, args.workdir, args.slug)
    session = load_session(target_dir)
    current_phase = args.phase or session["current_phase"]
    if args.next_phase and not args.complete_phase:
        print("--next-phase requires --complete-phase", file=sys.stderr)
        return 1

    phases = phase_lookup(session)
    if current_phase not in phases:
        print(f"Unknown phase: {current_phase}", file=sys.stderr)
        return 1

    set_current_phase(session, current_phase)
    phase = phase_lookup(session)[current_phase]
    upsert_acceptance(session, args.acceptance_pass, "passed")
    upsert_acceptance(session, args.acceptance_fail, "failed")

    if args.complete_phase:
        phase["status"] = "completed"
        next_phase = args.next_phase or next_pending_phase(session)
        if next_phase:
            set_current_phase(session, next_phase)
        else:
            session["current_phase"] = current_phase
            if args.session_status is None:
                session["status"] = "completed"

    if args.session_status:
        session["status"] = args.session_status
    elif args.acceptance_fail:
        session["status"] = "blocked"
    elif session["status"] != "completed":
        session["status"] = "active"

    checkpoint_time = utc_now()
    session["updated_at"] = checkpoint_time
    session["last_checkpoint"] = {
        "at": checkpoint_time,
        "phase": current_phase,
        "summary": args.summary,
        "next_step": args.next_step,
    }
    save_session(target_dir, session)
    append_notes(target_dir, checkpoint_time, current_phase, args, session)
    print(f"Recorded checkpoint for {args.slug} at {checkpoint_time}")
    return 0


def append_notes(
    target_dir: Path,
    checkpoint_time: str,
    phase_name: str,
    args: argparse.Namespace,
    session: dict,
) -> None:
    lines = [
        "",
        f"## {checkpoint_time}",
        "",
        f"- Phase: {phase_name}",
        f"- Session status: {session['status']}",
        f"- Summary: {args.summary}",
    ]
    if args.decision:
        lines.append("- Decisions:")
        lines.extend(f"  - {item}" for item in args.decision)
    if args.blocker:
        lines.append("- Blockers:")
        lines.extend(f"  - {item}" for item in args.blocker)
    if args.changed_file:
        lines.append("- Changed files:")
        lines.extend(f"  - {item}" for item in args.changed_file)
    if args.acceptance_pass:
        lines.append("- Acceptance passed:")
        lines.extend(f"  - {item}" for item in args.acceptance_pass)
    if args.acceptance_fail:
        lines.append("- Acceptance failed:")
        lines.extend(f"  - {item}" for item in args.acceptance_fail)
    if args.next_step:
        lines.append(f"- Next step: {args.next_step}")

    with (target_dir / "notes.md").open("a") as handle:
        handle.write("\n".join(lines) + "\n")


def command_validate(args: argparse.Namespace) -> int:
    target_dir = session_dir(args.root, args.workdir, args.slug)
    missing = [name for name in REQUIRED_FILES if not (target_dir / name).exists()]
    if missing:
        print("Missing required files:", file=sys.stderr)
        for name in missing:
            print(f"- {name}", file=sys.stderr)
        return 1

    session = load_session(target_dir)
    phase_names = [phase["name"] for phase in session["phases"]]
    if phase_names != PHASES:
        print(f"Unexpected phase layout: {phase_names}", file=sys.stderr)
        return 1
    if session["current_phase"] not in PHASES:
        print(f"Invalid current_phase: {session['current_phase']}", file=sys.stderr)
        return 1

    in_progress = [phase["name"] for phase in session["phases"] if phase["status"] == "in_progress"]
    if session["status"] == "completed":
        if any(item["status"] == "failed" for item in session["acceptance_checks"]):
            print("Completed session still has failed acceptance checks", file=sys.stderr)
            return 1
    elif len(in_progress) != 1:
        print(
            f"Expected exactly one in-progress phase for active/blocked work, found {len(in_progress)}",
            file=sys.stderr,
        )
        return 1

    unresolved = []
    for name in REQUIRED_FILES:
        text = (target_dir / name).read_text()
        if "__" in text:
            unresolved.append(name)
    if unresolved:
        print("Unresolved template markers detected:", file=sys.stderr)
        for name in unresolved:
            print(f"- {name}", file=sys.stderr)
        return 1

    print(f"Lightweight session pack is valid: {target_dir}")
    return 0


def main() -> int:
    args = parse_args()
    commands = {
        "init": command_init,
        "status": command_status,
        "checkpoint": command_checkpoint,
        "validate": command_validate,
    }
    try:
        return commands[args.command](args)
    except FileNotFoundError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except json.JSONDecodeError as exc:
        print(f"Invalid session.json: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
