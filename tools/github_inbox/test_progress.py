from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch

import progress as p
import general


class ProgressTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 11, 30, 14, 0, tzinfo=timezone.utc)
        self.clock = Mock(return_value=self.now)
        self.heartbeat = p.Heartbeat(41, clock=self.clock)

    def test_idle_is_not_running_and_finished_job_retains_result(self):
        self.assertEqual(p.classify(self.heartbeat.snapshot(), self.now), "작업 대기")
        self.heartbeat.begin(39)
        self.heartbeat.set_phase("generate-0")
        self.assertEqual(p.classify(self.heartbeat.snapshot(), self.now), "진행 중")
        self.heartbeat.finish(39, "PR_CREATED")
        payload = self.heartbeat.snapshot()
        self.assertEqual(payload["last_completed_issue"], 39)
        self.assertEqual(payload["last_code"], "PR_CREATED")
        self.assertEqual(p.classify(payload, self.now), "작업 대기")

    def test_stale_signal_boundary_and_unknown_clock(self):
        payload = self.heartbeat.snapshot()
        self.assertEqual(p.classify(payload, self.now + timedelta(seconds=900)), "작업 대기")
        self.assertEqual(p.classify(payload, self.now + timedelta(seconds=901)), "중단 의심")
        self.assertEqual(p.classify(payload, self.now - timedelta(seconds=61)), "확인 불가")
        for bad in ({}, dict(payload, heartbeat_at="bad"), dict(payload, phase_changed_at="2026-11-30")):
            self.assertEqual(p.classify(bad, self.now), "확인 불가")

    def test_fresh_heartbeat_does_not_hide_overdue_job(self):
        self.heartbeat.begin(39)
        self.heartbeat.set_phase("review-0")
        self.clock.return_value = self.now + timedelta(seconds=1021)
        self.assertEqual(p.classify(self.heartbeat.snapshot(), self.clock()), "중단 의심")

    def test_failure_survives_idle_poll_and_next_job_clears_failure(self):
        self.heartbeat.finish(39, "NEEDS_WORK")
        self.heartbeat.polled()
        self.assertEqual(p.classify(self.heartbeat.snapshot(), self.now), "실패")
        self.heartbeat.begin(42)
        self.assertEqual(p.classify(self.heartbeat.snapshot(), self.now), "진행 중")

    def test_transport_failure_is_visible_and_can_recover(self):
        self.heartbeat.polled(ok=False)
        self.assertEqual(p.classify(self.heartbeat.snapshot(), self.now), "실패")
        self.heartbeat.polled()
        self.assertEqual(p.classify(self.heartbeat.snapshot(), self.now), "작업 대기")

    def test_pending_publish_keeps_active_issue(self):
        self.heartbeat.finish(39, "PUBLISH_PENDING", terminal=False)
        self.assertEqual(p.classify(self.heartbeat.snapshot(), self.now), "게시 대기")
        self.assertEqual(self.heartbeat.snapshot()["active_issue"], 39)

    def test_status_contains_no_model_text_paths_or_pid(self):
        self.heartbeat.finish(39, "private detail path")
        payload = self.heartbeat.snapshot()
        self.assertNotIn("private detail", json.dumps(payload))
        self.assertNotIn("pid", payload)
        self.assertEqual(payload["last_code"], "GENERAL_BLOCKED")

    def test_targets_are_owner_status_issues_only(self):
        for bad in ({"user": {"login": "other"}},
                    {"user": {"login": "breadday"}, "state": "open", "title": "[hermes-task] develop"}):
            with patch.object(p.receiver, "api", side_effect=[{"login": "breadday"}, bad]):
                with self.assertRaises(ValueError):
                    self.heartbeat.start()
        self.assertIsNone(self.heartbeat.thread)

    def test_emit_updates_only_fixed_issue_body_and_atomic_local_snapshot(self):
        with tempfile.TemporaryDirectory() as directory:
            hb = p.Heartbeat(41, root=directory, clock=self.clock)
            with patch.object(p.receiver, "command") as command:
                hb.emit()
            argv, data = command.call_args.args
            self.assertEqual(argv[4], "repos/breadday/CherryPulse-KR-01/issues/41")
            self.assertEqual(argv[5:7], ["--method", "PATCH"])
            self.assertEqual(set(json.loads(data)), {"body"})
            self.assertEqual(json.loads((Path(directory) / "heartbeat.json").read_text())["target"], "AI5")
            self.assertFalse((Path(directory) / "heartbeat.tmp").exists())

    def test_optional_mode_performs_no_github_write(self):
        with patch.object(p.receiver, "api") as api, patch.object(p.receiver, "command") as command:
            hb = p.Heartbeat()
            hb.start()
            hb.emit()
            hb.close()
        api.assert_not_called()
        command.assert_not_called()

    def test_thread_survives_delivery_timeout_and_reports_stop(self):
        attempted = threading.Event()
        def emit():
            attempted.set()
            raise subprocess.TimeoutExpired("gh", 45)
        with patch.object(self.heartbeat, "validate_target"), patch.object(self.heartbeat, "emit", side_effect=emit):
            self.heartbeat.start()
            self.assertTrue(attempted.wait(2))
            self.assertTrue(self.heartbeat.thread.is_alive())
            self.heartbeat.close()
        self.assertFalse(self.heartbeat.thread.is_alive())
        self.assertEqual(self.heartbeat.snapshot()["stage"], "STOPPED")
        self.assertEqual(p.classify(self.heartbeat.snapshot(), self.now), "종료됨")

    def test_store_observer_has_no_effect_on_durable_claims_or_retries(self):
        observer = Mock()
        observer.set_phase.side_effect = RuntimeError("delivery down")
        with tempfile.TemporaryDirectory() as directory:
            store = general.Store(directory, observer=observer)
            try:
                operation = Mock(return_value={"done": True})
                store.phase(39, "generate-0", operation)
                store.phase(39, "generate-0", operation)
                self.assertEqual(operation.call_count, 1)
                observer.set_phase.assert_called_once_with("generate-0")
            finally:
                store.close()

    def test_phase_mapping_and_input_validation(self):
        self.heartbeat.set_phase("check-environment")
        self.assertEqual(self.heartbeat.snapshot()["stage"], "CHECK_ENVIRONMENT")
        self.heartbeat.set_phase("tests-1")
        self.assertEqual(self.heartbeat.snapshot()["phase_budget_seconds"], 1320)
        with self.assertRaises(ValueError):
            self.heartbeat.set_phase("unsafe raw info")
        for number in (True, -1, "41"):
            with self.assertRaises(ValueError):
                p.Heartbeat(number)


if __name__ == "__main__":
    unittest.main()
