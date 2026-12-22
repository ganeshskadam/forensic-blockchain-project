"""Provision an administrator's random approval answer on the trusted demo host."""
import hashlib
import os
from pathlib import Path
import secrets
import sys
from dotenv import dotenv_values, set_key

os.umask(0o077)
env = Path(__file__).resolve().parents[1] / "backend" / ".env"
if not sys.stdout.isatty() or not sys.stdin.isatty():
    raise SystemExit("Run directly in a private interactive terminal.")
if env.is_symlink() or not env.is_file():
    raise SystemExit("Expected a regular backend/.env file.")
uid = input("Your existing administrator user ID: ").strip()
if not uid.isascii() or not uid.isdecimal() or not 0 < int(uid) <= 2147483647:
    raise SystemExit("Invalid user ID.")
key = f"ADMIN_APPROVAL_{int(uid)}"
if key in dotenv_values(env) and input("Replace the existing answer? Type ROTATE: ") != "ROTATE":
    raise SystemExit("Unchanged.")
answer = secrets.token_hex(16)
digest = hashlib.sha256(answer.encode()).hexdigest()
set_key(str(env), key, digest, quote_mode="never")
env.chmod(0o600)
if dotenv_values(env).get(key) != digest:
    raise SystemExit("Configuration verification failed.")
print("Save this private answer in your password manager. Do not share it.")
print(answer)
print("Restart the demo for the new answer to take effect.")
