"""Self-development, daily. The Worker's LLM proposes ONE plugin (a pure tool function).
This script gates it and merges it into main only if everything passes:
  1 scope: only bot/plugins/** changed   2 static scan + behavior check (scripts/gate.mjs)
  3 all existing tests pass              4 walk-forward edge test with the bot's cost model (scripts/edge.mjs)
A merge only adds a tool to the toolbox; the champion changes only by the normal promotion rules.
Paper trading only. No secrets here: the proposal comes from the public /selfdev/proposal endpoint."""
import datetime, json, os, re, subprocess, sys, urllib.request

W = "https://evo-cfbot.mahmouudelsayd640.workers.dev"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

PUSH_TOKEN = os.environ.pop("PUSH_TOKEN", "")  # kept out of the env that generated code and tests run in
SAFE_CFG = "[core]\n\trepositoryformatversion = 0\n\tfilemode = true\n\tbare = false\n\tlogallrefupdates = true\n[remote \"origin\"]\n\turl = https://github.com/mayby640/evo-trader.git\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n"

def harden_git():
    # generated code may have touched .git/config or hooks: restore before any credentialed push
    open(os.path.join(ROOT, ".git", "config"), "w").write(SAFE_CFG)
    sh("rm -rf .git/hooks && mkdir .git/hooks")

def push(args, check=False):
    import base64
    h = "AUTHORIZATION: basic " + base64.b64encode(("x-access-token:" + PUSH_TOKEN).encode()).decode()
    env = dict(os.environ, GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="http.https://github.com/.extraheader", GIT_CONFIG_VALUE_0=h)
    r = subprocess.run("git push -q " + args, shell=True, cwd=ROOT, capture_output=True, text=True, env=env)
    if check and r.returncode:
        raise RuntimeError("push " + args + " failed: " + r.stderr[-300:].replace(PUSH_TOKEN, "***") if PUSH_TOKEN else r.stderr[-300:])
    return r

def sh(cmd, check=False):
    r = subprocess.run(cmd, shell=True, cwd=ROOT, capture_output=True, text=True)
    if check and r.returncode:
        raise RuntimeError(cmd + ": " + (r.stdout + r.stderr)[-400:])
    return r

def main():
    day = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d")
    req_id = os.environ.get("REQ_ID", "").strip()
    dry = os.environ.get("DRYRUN", "") == "1"  # rehearsal of the merge path: fixed plugin, merges to branch selfdev-dryrun, never to main
    if req_id:
        if not re.match(r"^[a-z0-9]{1,16}$", req_id):
            return print("bad REQ_ID")
        day = day + "-" + req_id
    os.makedirs("reports", exist_ok=True)
    if dry:
        day = "dryrun-" + day
    rep = {"day": day, "steps": {}, "dry_run": dry}
    def finish(status, why=""):
        rep["status"], rep["why"] = status, why
        open(os.path.join(ROOT, "reports", "selfdev-%s.json" % day), "w").write(json.dumps(rep, ensure_ascii=False, indent=1))
        print(status, why)
    if dry:
        prop = {"name": "dryrun_sma", "provider": "fixture", "rationale": "rehearsal fixture",
                "code": "export default { defaults: { dryrun_sma_n: 20 }, bounds: { dryrun_sma_n: [5, 60] }, vote(p, x, ind) { const n = p.dryrun_sma_n | 0; const c = x.c; if (c.length < n + 2) return 0; const a = ind.sma(c, n); const v = a[a.length - 1]; if (v === null) return 0; return c[c.length - 1] > v ? 1 : -1; } };"}
    else:
      try:
        req = urllib.request.Request(W + "/selfdev/proposal" + ("?req=" + req_id if req_id else ""), headers={"User-Agent": "evo-selfdev"})
        prop = json.load(urllib.request.urlopen(req, timeout=120))
      except Exception as e:
        return finish("no-proposal", "fetch failed: %s" % str(e)[:120])
    if prop.get("error"):
        return finish("no-proposal", prop["error"])
    name, code = prop["name"], prop["code"]
    rep["proposal"] = {"name": name, "provider": prop.get("provider"), "rationale": prop.get("rationale"), "code": code}
    if not re.match(r"^[a-z][a-z0-9_]{2,20}$", name) or os.path.exists(os.path.join(ROOT, "bot/plugins", name + ".js")):
        return finish("rejected", "bad or duplicate name")
    sh("git fetch -q origin main && git checkout -q main && git pull -q --rebase origin main")
    base = sh("git rev-parse HEAD").stdout.strip()
    sh("git tag -f selfdev-%s-pre" % day)
    sh("git checkout -q -B selfdev/%s" % day, check=True)
    os.makedirs(os.path.join(ROOT, "bot/plugins"), exist_ok=True)
    open(os.path.join(ROOT, "bot/plugins", name + ".js"), "w").write(code.rstrip() + "\n")
    sh("git add bot/plugins && git -c user.name=evo-selfdev -c user.email=evo-selfdev@users.noreply.github.com commit -qm 'selfdev: add plugin %s'" % name, check=True)
    g = sh("node scripts/gate.mjs --base %s" % base); rep["steps"]["gate"] = {"ok": g.returncode == 0, "out": g.stdout[-500:]}
    ok = g.returncode == 0
    if ok:
        t = sh("sh bot/tests/run.sh"); rep["steps"]["tests"] = {"ok": t.returncode == 0, "tail": (t.stdout + t.stderr)[-300:]}; ok = t.returncode == 0
    if ok:
        e = sh("node scripts/edge.mjs %s" % name); rep["steps"]["edge"] = {"ok": e.returncode == 0 or dry, "out": e.stdout[-600:] + e.stderr[-200:], "waived_in_dry_run": dry and e.returncode != 0}; ok = e.returncode == 0 or dry
    harden_git()
    push("-f origin selfdev/%s" % day)  # the branch is kept as the record either way
    if ok and dry:  # rehearse the merge mechanics on a throwaway branch, leave main alone
        sh("git checkout -q -B selfdev-dryrun main && git merge -q --ff-only selfdev/%s" % day, check=True)
        push("-f origin selfdev-dryrun", check=True); sh("git checkout -q main")
        finish("dryrun-merged", "plugin %s merged into branch selfdev-dryrun only (main untouched)" % name)
    elif ok:
        sh("git checkout -q main && git merge -q --ff-only selfdev/%s" % day, check=True)
        push("origin main", check=True); push("-f origin selfdev-%s-pre" % day, check=True)
        finish("merged", "plugin %s merged (needs deploy by the owner agent)" % name)
    else:
        sh("git checkout -q main")
        finish("rejected", "failed: " + ",".join(k for k, v in rep["steps"].items() if not v["ok"]))
    sh("git add reports && git -c user.name=evo-selfdev -c user.email=evo-selfdev@users.noreply.github.com commit -qm 'selfdev report %s'" % day)
    sh("git pull -q --rebase origin main")
    push("origin main")

if __name__ == "__main__":
    main()
