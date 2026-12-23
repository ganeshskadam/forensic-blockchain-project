"""Offline rehearsal. Only publish replacements inside a newly restored demo."""
import getpass
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from datetime import datetime, timezone


def check(ok, message):
    if not ok:
        raise SystemExit(message)


def read(root, relative, limit=None):
    path = root / relative
    check(not Path(relative).is_absolute() and '..' not in Path(relative).parts
          and path.resolve() == path and path.is_file()
          and path.stat().st_nlink == 1, "Unsafe or missing file")
    with path.open('rb') as f:
        data = f.read(limit + 1 if limit is not None else -1)
    check(limit is None or len(data) <= limit, "File exceeds expected size")
    return data


def fingerprint(data):
    return hashlib.sha256(data).hexdigest()


def find_backup(home, digest, size):
    for backup in sorted(home.glob('forensic-demo-backup-*'), reverse=True):
        try:
            manifest = json.loads(read(backup, 'SHA256.json', 16 << 20))
            if not isinstance(manifest, dict):
                continue
            for name, value in manifest.items():
                if name.startswith('uploads/') and value == digest:
                    data = read(backup, name, size)
                    if len(data) == size and fingerprint(data) == digest:
                        return str(backup / name), data
        except (OSError, ValueError, SystemExit):
            continue
    raise SystemExit("No verified backup candidate")


def plan(db, base, home, screenshot=None):
    result = []
    with db as c:
        c.set_session(readonly=True)
        with c.cursor() as q:
            q.execute("SELECT evidence_id,storage_path,sha256_hash,file_size_bytes FROM evidence")
            rows = q.fetchall()
            q.execute("SELECT evidence_id,storage_path FROM evidence_registration_journal")
            links = [(r[0], r[1]) for r in rows] + q.fetchall()
    for key in ('EV005', 'screenshot'):
        matching = [r for r in rows if r[0] == key]
        check(len(matching) == 1, "Missing or ambiguous evidence ID")
        _, path, digest, size = matching[0]
        check(path and Path(path).parts[:2] == ('uploads','evidence')
              and digest and size is not None and 0 < size <= 32 << 20,
              "Unsupported registration")
        target = base / 'backend' / path
        old = read(base / 'backend', path, 32 << 20)
        check(not any(k != key and p and (base/'backend'/p).resolve() == target
                      for k, p in links), "Shared storage path")
        digest = digest.lower()
        if fingerprint(old) == digest and len(old) == size:
            print(key, 'already matches')
            continue
        if key == 'EV005':
            source, data = find_backup(home, digest, size)
        else:
            check(screenshot is not None, "Specify --screenshot with a verified candidate under your home directory")
            candidate = Path(screenshot).expanduser()
            check(candidate.is_absolute() and candidate.is_relative_to(home), "Expected an absolute path under home")
            name = candidate.relative_to(home)
            source, data = str(home/name), read(home, name, size)
        check(fingerprint(data) == digest and len(data) == size, "Candidate mismatch")
        record = dict(evidence_id=key, path=path, source=source, before=fingerprint(old),
                      before_bytes=len(old), registered=digest, registered_bytes=size)
        print(json.dumps(record))
        result.append((record, data))
    return result


def approve(db):
    check(sys.stdin.isatty(), 'Interactive terminal required')
    uid = int(input('Active admin user ID: '))
    with db as c:
        c.set_session(readonly=True)
        with c.cursor() as q:
            q.execute("SELECT password_hash FROM users WHERE user_id=%s AND role='admin' AND disabled_at IS NULL", (uid,))
            row = q.fetchone()
    check(row, 'Active administrator required')
    password = getpass.getpass('Admin password: ')
    js = """const [p,h]=JSON.parse(require('fs').readFileSync(0,'utf8'));
    process.exit(require('bcrypt').compareSync(p,h)?0:1)"""
    check(subprocess.run(['node','-e',js], cwd='backend', text=True,
                         input=json.dumps([password,row[0]])).returncode == 0,
          'Approval failed')
    check(input('Type CREATE COPY to rehearse recovery: ') == 'CREATE COPY', 'Cancelled')
    return uid


def install(dest, items, uid, backup):
    folder = dest/'backend/quarantine'/('rc9-'+os.urandom(8).hex())
    check(folder.resolve() == folder, 'Unsafe quarantine')
    folder.mkdir(parents=True, mode=0o700)
    for record, data in items:
        path = record['path']
        prior = read(dest/'backend', path, 32 << 20)
        check(fingerprint(prior) == record['before'] and
              fingerprint(data) == record['registered'] and
              len(data) == record['registered_bytes'], 'Recovery inputs changed')
        name = record['evidence_id']
        (folder/name).write_bytes(prior)
        check(read(folder,name) == prior, 'Preservation failed')
        (folder/(name+'.new')).write_bytes(data)
    def log(status):
        with (folder/'history.jsonl').open('a') as f:
            f.write(json.dumps(dict(status=status, admin=uid, backup=str(backup),
                       utc=datetime.now(timezone.utc).isoformat(),
                       records=[r for r,_ in items]))+'\n')
            f.flush()
            os.fsync(f.fileno())
    log('prepared')
    for record, data in items:
        path = record['path']
        os.replace(folder/(record['evidence_id']+'.new'), dest/'backend'/path)
        check(read(dest/'backend',path) == data, 'Post-copy verification failed')
    log('copy_verified')
    print('Private recovery history:', folder/'history.jsonl')


def run(args, base, conn, backup, restore):
    items = plan(conn(), base, Path.home(), args.screenshot)
    if not items or not args.create_copy:
        print('Read-only inspection complete')
        return
    check(shutil.disk_usage(base.parent).free > 2 << 30, 'Allow 2 GiB free for rehearsal')
    uid = approve(conn())
    for root in (base/"backend/uploads",base/"backend/quarantine",base/"runtime/state"):
        check(root.resolve() == root and not any(p.is_symlink() for p in root.rglob("*")), "Review links before backup")
    saved = backup()
    dest = restore(saved, rehearsal=True)
    check(dest != base and dest.parent == Path.home() and dest.name.startswith('forensic-restored-')
          and dest.resolve() == dest, 'Unexpected restore destination')
    install(dest, items, uid, saved)
    print('Verified rehearsal copy:', dest)
    print('Start only this copy and run the master audit to check blockchain records.')
