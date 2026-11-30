"""Real Linux Docker smoke in CI, without model/GitHub calls or host credentials."""
import os
from pathlib import Path
import tempfile

import general


def main():
    image = os.environ["GENERAL_NODE_IMAGE_ID"]
    policy = {"docker": "/usr/bin/docker", "images": {"node": image}}
    test = '''import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { value } from './value.mjs';
test('candidate module and isolated filesystem', () => {
  assert.equal(value, 2);
  assert.throws(() => fs.writeFileSync('/work/prohibited', 'x'));
  assert.throws(() => fs.readFileSync('/host/.codex/auth.json'));
  assert.equal(process.env.GH_TOKEN, undefined);
  assert.equal(process.env.GITHUB_TOKEN, undefined);
  fs.writeFileSync('/tmp/allowed', 'ok');
});
'''
    snapshot = {"web/value.mjs": "export const value = 1;\n", "web/value.test.mjs": test}
    task = {"checks": ["node"]}
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        general.preflight_checks(policy, task)
        result = general.run_checks(snapshot, {"web/value.mjs": "export const value = 2;\n"}, task, policy, root, 0)
        assert len(result) == 2 and all(row["passed"] and row["tests"] == 1 for row in result), result
        # Candidate tries to weaken an existing test; immutable baseline still catches it.
        broken = {"web/value.mjs": "export const value = 9;\n", "web/value.test.mjs": "import test from 'node:test'; test('noop',()=>{});"}
        result = general.run_checks(snapshot, broken, task, policy, root, 1)
        assert result[0]["passed"] and not result[1]["passed"], result
    print("Real Docker smoke passed: read-only source, no credentials, baseline catches weakened tests")


if __name__ == "__main__":
    main()
