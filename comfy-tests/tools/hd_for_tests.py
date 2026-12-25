#!/usr/bin/env python3
"""Build 4x high-res versions of the comfy-tests frames with Rotline's own tools.

    python3 comfy-tests/tools/hd_for_tests.py        (from the repo root, after npm install)

For each candidate it uses a throwaway git worktree: puts the frames at their asset paths
and the raw in art-source/<asset>/ (named <state>-comfy-<seed>.png so the matcher treats
it as that state's own raw), runs `node tools/hd-match.mjs --only <job>` and
`node tools/build-hd.mjs`, and copies the 4x frames to comfy-tests/hd/. One seed per
asset per pass. The real assets/, art-source/ and assets-hd/ are never touched.
Writes comfy-tests/hd/report.json with each frame's match status and score.
"""
import glob, json, os, re, shutil, subprocess, sys, tempfile

ROOT = subprocess.run(['git', 'rev-parse', '--show-toplevel'], capture_output=True, text=True, check=True).stdout.strip()
T = os.path.join(ROOT, 'comfy-tests')
JOBS = {  # comfy-tests job -> (asset id, manifest job, state)
    'enm_brute_walk': ('enm_brute', 'enm_brute:walk', 'walk'),
    'enm_shambler_idle': ('enm_shambler', 'enm_shambler:idle', 'idle'),
    'enm_runner_idle': ('enm_runner', 'enm_runner:idle', 'idle'),
    'enm_hazmat_idle': ('enm_hazmat', 'enm_hazmat:idle', 'idle'),
    'enm_hazmat_idle_eyes': ('enm_hazmat', 'enm_hazmat:idle', 'idle'),  # prompt variant
    'prp_crate': ('prp_crate', 'prp_crate', None),
}

def main():
    scr = tempfile.mkdtemp(prefix='rotline-hd-')
    os.rmdir(scr)
    subprocess.run(['git', 'worktree', 'add', '-q', '--detach', scr, 'HEAD'], cwd=ROOT, check=True)
    os.symlink(os.path.join(ROOT, 'node_modules'), os.path.join(scr, 'node_modules'))
    sh = lambda *c: subprocess.run(list(c), cwd=scr, capture_output=True, text=True)
    try:
        man = json.load(open(os.path.join(scr, 'assets/manifest.json')))
        def files_for(aid, jname):
            a = next(x for x in man['assets'] if x['id'] == aid)
            return next(j for j in a['jobs'] if j['job'] == jname)['files']
        log = json.load(open(os.path.join(T, 'setup/generation-log.json')))
        raw_of = {(e['name'], str(e['seed'])): os.path.join(T, 'raw', e['name'], os.path.basename(f.replace('\\', '/')))
                  for e in log for f in e['files']}
        # one candidate per game asset per pass (several test jobs can target the same asset)
        queues = {}
        for job, spec in JOBS.items():
            for sd in sorted({re.search(r'seed(\d+)', f).group(1) for f in glob.glob(f'{T}/frames/{job}/*.png')}):
                queues.setdefault((spec[0], spec[1]), []).append((job, sd))
        report = {}
        for r in range(max(len(q) for q in queues.values())):
            sh('git', 'checkout', '-q', '--', '.'); sh('git', 'clean', '-qfd', '-e', 'node_modules')
            placed = []
            for q in queues.values():
                if r >= len(q):
                    continue
                job, seed = q[r]
                aid, jname, state = JOBS[job]
                targets = files_for(aid, jname)
                frames = sorted(glob.glob(f'{T}/frames/{job}/{job}_seed{seed}*.png'))
                if len(frames) != len(targets):
                    sys.exit(f'{job} seed {seed}: {len(frames)} frames, manifest wants {len(targets)}')
                for src, dst in zip(frames, targets):
                    os.makedirs(os.path.dirname(os.path.join(scr, dst)), exist_ok=True)
                    shutil.copy(src, os.path.join(scr, dst))
                d = os.path.join(scr, 'art-source', aid)
                os.makedirs(d, exist_ok=True)
                for old in glob.glob(os.path.join(d, f'{state}-*.png' if state else '*.png')):
                    os.remove(old)
                shutil.copy(raw_of[(job, seed)], os.path.join(d, f'{state}-comfy-{seed}.png' if state else f'comfy-{seed}.png'))
                placed.append((job, seed, targets))
            for job, seed, targets in placed:
                stem = os.path.basename(targets[0]).rsplit('_a1', 1)[0].rsplit('.png', 1)[0]
                p = sh('node', 'tools/hd-match.mjs', '--only', stem)
                if p.returncode:
                    sys.exit(p.stderr[-800:])
            p = sh('node', 'tools/build-hd.mjs')
            if p.returncode:
                sys.exit(p.stderr[-800:])
            hdmap = json.load(open(os.path.join(scr, 'art-source/hd-map.json')))
            for job, seed, targets in placed:
                for i, t in enumerate(targets, 1):
                    e = hdmap.get(t, {})
                    src = os.path.join(scr, 'assets-hd', t.split('assets/', 1)[1])
                    name = f'{job}_seed{seed}' + (f'_f{i}' if len(targets) > 1 else '') + '.png'
                    ok = os.path.exists(src) and e.get('status') == 'ok'
                    if ok:
                        os.makedirs(os.path.join(T, 'hd', job), exist_ok=True)
                        shutil.copy(src, os.path.join(T, 'hd', job, name))
                    report[name] = {k: e.get(k) for k in ('status', 'score', 'reason', 'box')} | {'hd': ok}
                    print(name, e.get('status'), e.get('score'), '4x' if ok else 'stays 1x')
        json.dump(report, open(os.path.join(T, 'hd/report.json'), 'w'), indent=1)
    finally:
        subprocess.run(['git', 'worktree', 'remove', '--force', scr], cwd=ROOT)

if __name__ == '__main__':
    main()
