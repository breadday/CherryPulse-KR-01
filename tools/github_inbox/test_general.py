"""Offline tests; models/GitHub/Docker are doubles unless explicitly labelled."""
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch

import general as g


def task():
    return {"version": 4, "target": "AI5", "action": "develop", "project": "cherryplus",
            "base_branch": "main", "expected_head": "a" * 40, "instruction": "오프라인 안내 문구와 회귀 검사를 개선해줘.",
            "allowed_paths": ["web/board/example.js", "web/board/example.test.js"],
            "context_paths": ["docs/DEVELOPMENT-ENVIRONMENT.md"], "checks": ["node"]}


def issue(t=None):
    return {"number": 71, "state": "open", "title": "[hermes-task] 일반 개발", "user": {"login": "breadday"},
            "body": json.dumps(task() if t is None else t)}


class GeneralTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.store = g.Store(self.root)
        self.addCleanup(self.store.close)
        self.snapshot = {"web/board/example.js": "export const x = 1;\n", "web/board/example.test.js": "baseline\n"}
        self.patch = {"files": [{"path": "web/board/example.js", "content": "export const x = 2;\n"}]}
        self.evidence = [{"passed": True, "tests": 2, "exit_code": 0, "check": "node", "suite": "baseline"}]
        self.ready = {"verdict": "READY", "findings": []}
        self.policy = {"docker": "/usr/bin/docker", "images": {"node": "sha256:" + "1" * 64}}

    def test_parse_owner_version_scope_and_checks(self):
        self.assertEqual(g.parse_task(issue()), task())
        for key, value in (("version", True), ("project", "other"), ("expected_head", "main"),
                           ("base_branch", "--bad"), ("base_branch", "a/../b"), ("checks", ["sh"]),
                           ("checks", []), ("allowed_paths", ["execution/a.py"])):
            with self.subTest(key=key, value=value):
                self.assertIsNone(g.parse_task(issue(dict(task(), **{key: value}))))
        self.assertIsNone(g.parse_task(dict(issue(), user={"login": "other"})))
        self.assertIsNone(g.parse_task(issue(dict(task(), command="powershell"))))

    def test_path_traversal_windows_aliases_runtime_and_secrets(self):
        for path in ("../a", "web/../x.js", "web//x.js", "web/CON.js", "web/x./a.js", "web/x.js:evil",
                     "web\\x.js", "web/.env", "web/AGENTS.md", "web/data/a.json", "tools/github_inbox/general.py",
                     "docs/orchestration/results/issue-1.md", ".github/workflows/a.yml", "web/package-lock.json"):
            with self.subTest(path=path):
                self.assertFalse(g.safe_path(path))
        self.assertTrue(g.safe_path("web/board/new-feature.test.js"))
        self.assertIsNone(g.parse_task(issue(dict(task(), allowed_paths=["web/X.js", "web/x.js"]))))

    def test_patch_natural_code_is_allowed_but_paths_and_secrets_are_checked(self):
        code = 'export function f(x) { return Array.from(x).filter(Boolean); }\n'
        self.assertEqual(g.validate_patch({"files": [{"path": "web/board/example.js", "content": code}]}, task()),
                         {"web/board/example.js": code})
        for value in ({"files": []}, {"files": self.patch["files"] * 2},
                      {"files": [{"path": "web/a.js", "content": "x"}]},
                      {"files": [{"path": "web/board/example.js", "content": "ghp_" + "a" * 25}]}):
            with self.assertRaisesRegex(ValueError, "PATCH_REJECTED"):
                g.validate_patch(value, task())

    def test_review_contract_and_unclear(self):
        self.assertEqual(g.validate_review(self.ready), self.ready)
        self.assertEqual(g.validate_review({"verdict": "UNCLEAR", "findings": ["ブラウザ未確認"]})["verdict"], "UNCLEAR")
        for bad in ({"verdict": "READY", "findings": ["still broken"]}, {"verdict": "NEEDS_WORK", "findings": []},
                    {"verdict": "APPROVED", "findings": []}):
            with self.assertRaises(ValueError):
                g.validate_review(bad)

    def test_store_claim_survives_second_database_connection(self):
        self.store.bind(71, task())
        calls = Mock(return_value={"done": True})
        self.assertEqual(self.store.phase(71, "generate-0", calls), {"done": True})
        other = g.Store(self.root)
        try:
            self.assertEqual(other.phase(71, "generate-0", calls), {"done": True})
            self.assertEqual(calls.call_count, 1)
            with self.assertRaisesRegex(ValueError, "TASK_CHANGED_NO_RETRY"):
                other.bind(71, dict(task(), instruction="changed"))
        finally:
            other.close()

    def test_real_child_process_crash_after_phase_claim_blocks_reinvoke(self):
        code = "import os, general; s=general.Store(__import__('sys').argv[1]); s.phase(71,'model',lambda:os._exit(9))"
        result = subprocess.run([sys.executable, "-c", code, str(self.root)], cwd=Path(g.__file__).parent, timeout=30)
        self.assertEqual(result.returncode, 9)
        calls = Mock()
        with self.assertRaisesRegex(ValueError, "INTERRUPTED_NO_RETRY"):
            self.store.phase(71, "model", calls)
        calls.assert_not_called()

    def test_exception_in_claimed_phase_is_never_retried(self):
        operation = Mock(side_effect=RuntimeError("ambiguous"))
        with self.assertRaises(RuntimeError):
            self.store.phase(71, "generate-0", operation)
        with self.assertRaisesRegex(ValueError, "INTERRUPTED_NO_RETRY"):
            self.store.phase(71, "generate-0", operation)
        self.assertEqual(operation.call_count, 1)

    def test_success_runs_separate_review_and_duplicate_reuses_ready(self):
        with patch.object(g, "prepare", return_value=self.snapshot) as prep, \
             patch.object(g, "preflight_checks", return_value=None), patch.object(g, "model", side_effect=[self.patch, self.ready]) as model, \
             patch.object(g, "run_checks", return_value=self.evidence) as checks, \
             patch.object(g, "publish", return_value={"code": "PR_CREATED"}) as publish:
            self.assertEqual(g.develop(issue(), task(), "codex", self.store, self.policy)["code"], "PR_CREATED")
            self.assertEqual(g.develop(issue(), task(), "codex", self.store, self.policy)["code"], "PR_CREATED")
        self.assertEqual(model.call_count, 2)
        self.assertEqual(checks.call_count, 1)
        self.assertEqual(prep.call_count, 1)
        self.assertEqual(publish.call_count, 2)
        self.assertNotIn("schema.json", json.dumps(publish.call_args.args[0]["changes"]))

    def test_followup_review_requests_one_repair_then_stops(self):
        needs = {"verdict": "NEEDS_WORK", "findings": ["web/board/example.js 경계값 누락"]}
        with patch.object(g, "prepare", return_value=self.snapshot), patch.object(g, "preflight_checks", return_value=None), \
             patch.object(g, "model", side_effect=[self.patch, needs, self.patch, needs]) as model, \
             patch.object(g, "run_checks", return_value=self.evidence), patch.object(g, "publish") as publish:
            result = g.develop(issue(), task(), "codex", self.store, self.policy)
        self.assertEqual(result["code"], "NEEDS_WORK")
        self.assertEqual(model.call_count, 4)
        self.assertIn("경계값 누락", model.call_args_list[2].args[4])
        publish.assert_not_called()

    def test_failed_tests_never_claim_review_or_publish(self):
        with patch.object(g, "prepare", return_value=self.snapshot), patch.object(g, "preflight_checks", return_value=None), \
             patch.object(g, "model", return_value=self.patch) as model, \
             patch.object(g, "run_checks", return_value=[dict(self.evidence[0], passed=False)]), \
             patch.object(g, "publish") as publish:
            result = g.develop(issue(), task(), "codex", self.store, self.policy)
        self.assertEqual(result["code"], "NEEDS_WORK")
        self.assertEqual(model.call_count, 2)
        publish.assert_not_called()

    def test_missing_image_stops_before_model(self):
        with patch.object(g, "prepare", return_value=self.snapshot), \
             patch.object(g, "preflight_checks", side_effect=ValueError("CHECK_IMAGE_UNAVAILABLE")), \
             patch.object(g, "model") as model:
            with self.assertRaisesRegex(ValueError, "CHECK_IMAGE_UNAVAILABLE"):
                g.develop(issue(), task(), "codex", self.store, self.policy)
        model.assert_not_called()

    def test_publication_retry_never_repeats_generation_or_checks(self):
        with patch.object(g, "prepare", return_value=self.snapshot), patch.object(g, "preflight_checks", return_value=None), \
             patch.object(g, "model", side_effect=[self.patch, self.ready]) as model, \
             patch.object(g, "run_checks", return_value=self.evidence) as checks, \
             patch.object(g, "publish", side_effect=[RuntimeError("post lost"), {"code": "PR_CREATED"}]):
            with self.assertRaises(RuntimeError):
                g.develop(issue(), task(), "codex", self.store, self.policy)
            self.assertEqual(g.develop(issue(), task(), "codex", self.store, self.policy)["code"], "PR_CREATED")
        self.assertEqual(model.call_count, 2)
        self.assertEqual(checks.call_count, 1)

    def test_source_preserves_bytes_and_rejects_head_drift(self):
        tree = "100644 blob " + "b" * 40 + "\tweb/board/example.js\0"
        with patch.object(g, "git", side_effect=["", "a" * 40, tree, "no-final-newline"]):
            self.assertEqual(g.prepare(task(), 71, self.root)["web/board/example.js"], "no-final-newline")
        with patch.object(g, "git", side_effect=["", "b" * 40]):
            with self.assertRaisesRegex(ValueError, "BASE_MISMATCH"):
                g.prepare(task(), 72, self.root)

    def test_committed_public_fixtures_are_read_only_but_available_to_tests(self):
        paths = ["web/data/symbols.json", "wrangler.jsonc", "tools/check_paper_buy.js"]
        tree = "".join("100644 blob " + "b" * 40 + "\t" + p + "\0" for p in paths)
        with patch.object(g, "git", side_effect=["", "a" * 40, tree, "{}", "{}", "module.exports = {};"]):
            snapshot = g.prepare(task(), 71, self.root)
        self.assertEqual(set(snapshot), set(paths))
        for p in paths:
            self.assertFalse(g.safe_path(p))

    def test_base_symlink_is_rejected(self):
        tree = "120000 blob " + "b" * 40 + "\tweb/board/example.js\0"
        with patch.object(g, "git", side_effect=["", "a" * 40, tree]):
            with self.assertRaisesRegex(ValueError, "UNSUPPORTED_BASE_TREE"):
                g.prepare(task(), 71, self.root)

    def test_new_path_case_and_directory_collision(self):
        for path in ("web/board/Example.js", "web/board/example.js/inside.js"):
            tree = "100644 blob " + "b" * 40 + "\t" + path + "\0"
            with patch.object(g, "git", side_effect=["", "a" * 40, tree, "x"]):
                with self.assertRaisesRegex(ValueError, "PATH_COLLISION"):
                    g.prepare(task(), 71, self.root)

    def test_node_reporter_is_explicit_for_machine_evidence(self):
        argv = g.test_commands(self.snapshot, "node")
        self.assertIn("--test-reporter=tap", argv)

    def test_container_has_no_host_credentials_network_or_shell(self):
        argv = g.docker_argv(self.policy, "node", self.root, "test", ["node", "--test", "web/a.test.js"])
        for flag in ("--pull=never", "--network=none", "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--user=65534:65534"):
            self.assertIn(flag, argv)
        self.assertEqual(argv.count("--mount"), 1)
        self.assertIn("readonly", argv[argv.index("--mount") + 1])
        self.assertNotIn("--privileged", argv)
        self.assertNotIn("sh", argv)

    def test_original_tests_are_restored_in_independent_validation_tree(self):
        observed = []
        def capture(argv, log):
            mount = argv[argv.index("--mount") + 1]
            source = Path(mount.split("source=", 1)[1].split(",target=", 1)[0])
            observed.append((source / "web/board/example.test.js").read_text())
            log.write_text("# tests 1\n# pass 1\n")
            return 0
        with patch.object(g, "capture_check", side_effect=capture), patch.object(g.subprocess, "run"):
            result = g.run_checks(self.snapshot, {"web/board/example.test.js": "weakened"}, task(), self.policy, self.root, 0)
        self.assertEqual(observed, ["weakened", "baseline\n"])
        self.assertTrue(all(row["passed"] for row in result))

    def test_container_cleanup_on_timeout(self):
        with patch.object(g, "capture_check", side_effect=subprocess.TimeoutExpired("docker", 300)), \
             patch.object(g.subprocess, "run") as run:
            with self.assertRaises(subprocess.TimeoutExpired):
                g.run_checks(self.snapshot, {}, task(), self.policy, self.root, 0)
        self.assertEqual(run.call_args.args[0][1:3], ["rm", "-f"])

    def test_failed_check_feedback_is_bounded_redacted_and_private(self):
        log = self.root / "tests-0-baseline-node.txt"
        log.write_text("x" * 10000 + "ghp_" + "a" * 25)
        result = g.failure_feedback(self.root, 0)
        self.assertLessEqual(len(result[log.name]), 6000)
        self.assertNotIn("ghp_", result[log.name])
        self.assertIn("<redacted>", result[log.name])

    def test_zero_test_success_is_failure(self):
        def capture(argv, log):
            log.write_text("# tests 0\n")
            return 0
        with patch.object(g, "capture_check", side_effect=capture), patch.object(g.subprocess, "run"):
            result = g.run_checks(self.snapshot, {}, task(), self.policy, self.root, 0)
        self.assertFalse(any(row["passed"] for row in result))

    def test_policy_rejects_tags_and_extra_configuration(self):
        policy = self.root / "policy.json"
        for content in ({"docker": sys.executable, "images": {"node": "node:24"}},
                        {"docker": sys.executable, "images": {"node": "sha256:" + "a" * 64}, "args": ["--privileged"]}):
            policy.write_text(json.dumps(content))
            with self.assertRaises(ValueError):
                g.check_policy(policy)
        policy.write_text(json.dumps({"docker": sys.executable, "images": self.policy["images"]}))
        self.assertEqual(g.check_policy(policy)["images"], self.policy["images"])

    def test_publish_reconciles_same_commit_branch_and_existing_pr(self):
        ready = {"changes": {"web/board/example.js": "x"}, "rounds": 1, "checks": self.evidence,
                 "review": self.ready, "patch_hash": "b" * 64, "date": "2026-11-30T00:00:00+00:00"}
        created = []
        def api(path, payload=None):
            if path.startswith("git/commits/"):
                return {"tree": {"sha": "base"}}
            if path == "git/trees":
                created.append(payload)
                return {"sha": "tree"}
            if path == "git/commits":
                created.append(payload)
                return {"sha": "c" * 40}
            if path.startswith("git/ref/heads/"):
                return {"object": {"sha": "c" * 40}}
            if path.startswith("pulls?"):
                return [{"number": 72}]
            raise AssertionError(path)
        with patch.object(g.autodev, "api", side_effect=api):
            first = g.publish(ready, task(), 71)
            second = g.publish(ready, task(), 71)
        self.assertEqual(first, second)
        self.assertEqual(created[:2], created[2:])
        paths = [x["path"] for x in created[0]["tree"]]
        self.assertEqual(paths, ["docs/orchestration/results/issue-71.md", "web/board/example.js"])

    def test_publish_branch_conflict_never_overwrites_or_creates_pr(self):
        ready = {"changes": {}, "rounds": 1, "checks": [], "review": self.ready, "patch_hash": "x", "date": "d"}
        def api(path, payload=None):
            if path.startswith("git/commits/"):
                return {"tree": {"sha": "base"}}
            if path == "git/trees":
                return {"sha": "tree"}
            if path == "git/commits":
                return {"sha": "c" * 40}
            if path.startswith("git/ref/heads/"):
                return {"object": {"sha": "d" * 40}}
            raise AssertionError(path)
        with patch.object(g.autodev, "api", side_effect=api):
            with self.assertRaisesRegex(ValueError, "BRANCH_CONFLICT"):
                g.publish(ready, task(), 71)

    def test_durable_final_reuses_result_after_comment_failure(self):
        calls = []
        def api(endpoint, payload=None, paginate=False):
            if endpoint == "user":
                return {"login": "breadday"}
            if "/issues?" in endpoint:
                return [[issue()]]
            if paginate:
                return [[]]
            calls.append(payload)
            if len(calls) == 1:
                raise RuntimeError("post lost")
        with patch.object(g.receiver, "api", side_effect=api), patch.object(g, "develop", return_value={"code": "PR_CREATED"}) as develop:
            with self.assertRaises(RuntimeError):
                g.poll("codex", self.store, self.policy)
            g.poll("codex", self.store, self.policy)
        self.assertEqual(develop.call_count, 1)
        self.assertEqual(calls[0], calls[1])

    def test_edit_rejected_before_cached_final(self):
        self.store.bind(71, task())
        self.store.db.execute("INSERT INTO finals VALUES (?, ?)", (71, json.dumps({"code": "PR_CREATED"})))
        self.store.db.commit()
        edited = issue(dict(task(), instruction="changed"))
        def api(endpoint, payload=None, paginate=False):
            if endpoint == "user":
                return {"login": "breadday"}
            if "/issues?" in endpoint:
                return [[edited]]
            return [[]] if paginate else {}
        with patch.object(g.receiver, "api", side_effect=api) as api_mock, patch.object(g, "develop") as develop:
            g.poll("codex", self.store, self.policy)
        self.assertIn("TASK_CHANGED_NO_RETRY", api_mock.call_args.args[1]["body"])
        develop.assert_not_called()

    def test_pending_publish_is_retried_not_terminal(self):
        self.store.phase(71, "ready", lambda: {"changes": {}})
        def api(endpoint, payload=None, paginate=False):
            if endpoint == "user":
                return {"login": "breadday"}
            if "/issues?" in endpoint:
                return [[issue()]]
            return [[]] if paginate else {}
        with patch.object(g.receiver, "api", side_effect=api) as api_mock, \
             patch.object(g, "develop", side_effect=[RuntimeError("lost"), {"code": "PR_CREATED"}]) as develop:
            g.poll("codex", self.store, self.policy)
            self.assertIn("pending -->", api_mock.call_args.args[1]["body"])
            g.poll("codex", self.store, self.policy)
        self.assertEqual(develop.call_count, 2)
        self.assertIn("done -->", api_mock.call_args.args[1]["body"])


if __name__ == "__main__":
    unittest.main()
