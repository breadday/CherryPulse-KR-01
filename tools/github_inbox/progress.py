"""Data-only AI5 heartbeat. This thread never claims jobs or invokes a model."""
from datetime import datetime, timezone
import json
from pathlib import Path
import threading
import subprocess

import receiver

INTERVAL = 300
STALE_AFTER = 900
BUDGETS = {"WAITING": 0, "POLLING": 0, "SOURCE": 600, "CHECK_ENVIRONMENT": 120,
           "GENERATE": 900, "TESTS": 1320, "REVIEW": 900, "READY": 30, "PUBLISH": 900,
           "PUBLISH_PENDING": 0, "FAILED": 0, "STOPPED": 0, "POLL_ERROR": 0}
CODES = {"PR_CREATED", "NEEDS_WORK", "PUBLISH_PENDING", "GENERAL_BLOCKED", "TASK_CHANGED_NO_RETRY",
         "INTERRUPTED_NO_RETRY", "BASE_MISMATCH", "PATCH_REJECTED", "BRANCH_CONFLICT",
         "CHECK_IMAGE_NOT_CONFIGURED", "CHECK_IMAGE_UNAVAILABLE", "CODEX_FAILED",
         "CHATGPT_LOGIN_REQUIRED", "CODEX_CAPABILITY_MISSING", "NATIVE_CODEX_REQUIRED"}


def utcnow():
    return datetime.now(timezone.utc)


def instant(value):
    if not isinstance(value, str):
        raise ValueError("INVALID_TIME")
    stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if stamp.tzinfo is None:
        raise ValueError("TIMEZONE_REQUIRED")
    return stamp


def classify(payload, now=None):
    """Only public heartbeat facts, never infer a PC shutdown/network failure cause."""
    now = now or utcnow()
    try:
        if type(payload.get("schema_version")) is not int or payload.get("schema_version") != 1 or payload.get("target") != "AI5" or payload.get("stage") not in BUDGETS:
            return "확인 불가"
        heartbeat = instant(payload["heartbeat_at"])
        changed = instant(payload["phase_changed_at"])
        age = (now - heartbeat).total_seconds()
        elapsed = (now - changed).total_seconds()
        if age < -60 or elapsed < -60:
            return "확인 불가"
        if payload["stage"] == "STOPPED":
            return "종료됨"
        if age > STALE_AFTER:
            return "중단 의심"
        budget = BUDGETS[payload["stage"]]
        if budget and elapsed > budget + 120:
            return "중단 의심"
        if payload["stage"] in {"FAILED", "POLL_ERROR"}:
            return "실패"
        if payload["stage"] == "PUBLISH_PENDING":
            return "게시 대기"
        if payload.get("active_issue") is not None:
            return "진행 중"
        return "작업 대기"
    except (ValueError, TypeError, KeyError, AttributeError, OverflowError):
        return "확인 불가"


class Heartbeat:
    def __init__(self, issue_number=None, root=None, clock=utcnow):
        if issue_number is not None and (type(issue_number) is not int or issue_number < 1):
            raise ValueError("STATUS_ISSUE_REQUIRED")
        self.issue_number = issue_number
        self.root = Path(root) if root is not None else None
        self.clock = clock
        self.lock = threading.Lock()
        self.wake = threading.Event()
        self.stop = threading.Event()
        self.thread = None
        self.state = {"schema_version": 1, "target": "AI5", "stage": "WAITING", "active_issue": None,
                      "phase_changed_at": clock().isoformat(), "last_completed_issue": None, "last_code": None,
                      "last_poll_at": None, "last_poll_ok_at": None}

    def set_phase(self, name):
        phase = name.split("-", 1)[0].upper()
        if name == "check-environment":
            phase = "CHECK_ENVIRONMENT"
        if phase not in BUDGETS:
            raise ValueError("INVALID_PHASE")
        with self.lock:
            if self.state["stage"] == phase:
                return
            self.state.update(stage=phase, phase_changed_at=self.clock().isoformat())
        self.wake.set()

    def begin(self, number):
        if type(number) is not int or number < 1:
            raise ValueError("INVALID_ISSUE")
        with self.lock:
            self.state.update(active_issue=number)
        self.set_phase("SOURCE")
        self.wake.set()

    def finish(self, number, code, terminal=True):
        with self.lock:
            self.state.update(active_issue=None if terminal else number,
                              last_completed_issue=number if terminal else self.state["last_completed_issue"],
                              last_code=code if code in CODES else "GENERAL_BLOCKED")
        self.set_phase("WAITING" if code == "PR_CREATED" else ("FAILED" if terminal else "PUBLISH_PENDING"))
        self.wake.set()

    def polled(self, ok=True):
        with self.lock:
            stamp = self.clock().isoformat()
            self.state["last_poll_at"] = stamp
            if ok:
                self.state["last_poll_ok_at"] = stamp
            active = self.state["active_issue"]
            failed = self.state["stage"] == "FAILED"
        # Keep a job failure visible until a new job begins; never erase it on an idle poll.
        if not ok:
            self.set_phase("POLL_ERROR")
        elif active is None and not failed:
            self.set_phase("WAITING")

    def snapshot(self):
        with self.lock:
            payload = dict(self.state)
        payload.update(heartbeat_at=self.clock().isoformat(), heartbeat_interval_seconds=INTERVAL,
                       stale_after_seconds=STALE_AFTER, phase_budget_seconds=BUDGETS[payload["stage"]])
        return payload

    def validate_target(self):
        if receiver.api("user")["login"] != receiver.OWNER:
            raise ValueError("OWNER_REQUIRED")
        issue = receiver.api(f"repos/{receiver.REPO}/issues/{self.issue_number}")
        if (issue.get("user", {}).get("login") != receiver.OWNER or issue.get("state") != "open"
                or issue.get("pull_request") or not issue.get("title", "").startswith("[AI5 상태]")):
            raise ValueError("STATUS_ISSUE_NOT_ALLOWED")

    def emit(self):
        if self.issue_number is None:
            return
        payload = self.snapshot()
        if self.root is not None:
            self.root.mkdir(parents=True, exist_ok=True)
            temporary = self.root / "heartbeat.tmp"
            temporary.write_text(json.dumps(payload, indent=2), encoding="utf-8")
            temporary.replace(self.root / "heartbeat.json")
        body = ("# AI5 개발 상태\n\n<!-- ai5-heartbeat-v1 -->\n\n"
                + "```json\n" + json.dumps(payload, indent=2) + "\n```\n\n"
                + "5분 주기 및 단계 변경 시 갱신. 15분 초과 신호 지연 또는 단계 예산+2분 초과는 중단 의심입니다. "
                + "원인은 별도 확인이 필요합니다. v1~v3 내부 단계는 수집하지 않습니다. "
                + "작업 대기는 새 작업이 없다는 뜻이며 새 제품 작업을 자동 생성하지 않습니다.\n")
        receiver.command(["gh", "api", "--hostname", "github.com", f"repos/{receiver.REPO}/issues/{self.issue_number}",
                          "--method", "PATCH", "--input", "-"], json.dumps({"body": body}))

    def _loop(self):
        while not self.stop.is_set():
            # Clear before emitting, so a concurrent phase change schedules the next update.
            self.wake.clear()
            try:
                self.emit()
            except (ValueError, OSError, RuntimeError, subprocess.TimeoutExpired):
                pass  # No AI retry or journal mutation for telemetry delivery failures.
            self.wake.wait(INTERVAL)

    def start(self):
        if self.issue_number is None:
            return
        self.validate_target()
        if self.thread is not None:
            raise ValueError("HEARTBEAT_ALREADY_STARTED")
        self.thread = threading.Thread(target=self._loop, name="ai5-heartbeat", daemon=True)
        self.thread.start()

    def close(self):
        if self.thread is None:
            return
        self.stop.set()
        self.wake.set()
        self.thread.join(timeout=50)
        # receiver.command is bounded to 45s. Do not race a still-alive publisher.
        if not self.thread.is_alive():
            with self.lock:
                self.state.update(stage="STOPPED", active_issue=None, phase_changed_at=self.clock().isoformat())
            try:
                self.emit()
            except (ValueError, OSError, RuntimeError, subprocess.TimeoutExpired):
                pass
