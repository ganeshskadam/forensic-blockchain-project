import contextlib
import json
import sys
from save_versioned_analysis import ScreeningAccessError
from evidence_integrity import EvidenceIntegrityError
from versioned_analyzer import run_versioned_analysis

if __name__ == "__main__":
    batch = len(sys.argv) == 7 and sys.argv[-1] == "--batch121"
    evidence, path, trigger, user, digest = sys.argv[1:6] if batch else sys.argv[1:]
    try:
        with contextlib.redirect_stdout(sys.stderr):
            report = run_versioned_analysis(
                evidence, path, trigger, int(user), dry_run=False, chain_hash=digest, batch=batch
            )
        print(json.dumps(report["saved"], default=str))
    except ScreeningAccessError:
        sys.exit(21)
    except EvidenceIntegrityError:
        sys.exit(22)
    except FileNotFoundError:
        sys.exit(23)
    except ValueError:
        sys.exit(24)
