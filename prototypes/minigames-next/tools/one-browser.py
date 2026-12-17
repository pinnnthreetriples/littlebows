# Runs a browser job when no other one runs (the rule: one browser at a time), by locking a shared file.
# Usage: python tools/one-browser.py <command> [args...]
import msvcrt, os, subprocess, sys, time

assert sys.platform == "win32", "Windows only: the lock is msvcrt's"
lock = open(os.path.join(os.environ.get("TEMP", "."), "lb-one-browser.lock"), "a+")
while True:
    try:
        lock.seek(0)
        msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        break
    except OSError:
        time.sleep(2)
try:
    sys.exit(subprocess.call(sys.argv[1:], shell=False))
finally:
    lock.seek(0)
    msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)
