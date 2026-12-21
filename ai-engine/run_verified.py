import contextlib
import json
import sys
from versioned_analyzer import run_versioned_analysis

if __name__ == "__main__":
    evidence, path, trigger, user, digest = sys.argv[1:]
    with contextlib.redirect_stdout(sys.stderr):
        report = run_versioned_analysis(
            evidence, path, trigger, int(user), dry_run=False, chain_hash=digest
        )
    print(json.dumps(report["saved"], default=str))
