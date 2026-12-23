#!/usr/bin/env node
// One command: build issues in cloud sessions, then finish each one with a local agent.
//   node .claude/skills/autoship-cloud/run.js 12 14 [--verify] [--max 3] [--hours 4]
// Run it in a terminal and leave it open. While the cloud works, this only polls
// GitHub, so it uses almost no memory. Local agents run one at a time and exit when
// done. All state is in the issues' status labels: stop it any time and rerun it.
// Tests: node skills/autoship-cloud/test-run.js
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');

const args = process.argv.slice(2);
const issues = [];
let verify = false, max = 3, hours = 4;
const usage = 'usage: node .claude/skills/autoship-cloud/run.js <issue> [issue ...] [--verify] [--max 3] [--hours 4]';
const die = (m) => { console.error(m); process.exit(1); };
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--verify') verify = true;
  else if (args[i] === '--max') max = Number(args[++i]);
  else if (args[i] === '--hours') hours = Number(args[++i]);
  else if (/^#?\d+$/.test(args[i])) issues.push(Number(args[i].replace('#', '')));
  else die(usage);
}
if (!issues.length || !(max >= 1) || !(hours > 0)) die(usage);

const testing = !!process.env.AUTOSHIP_TEST; // a script that stands in for gh, git and claude
const command = (name, a) => (testing ? [process.execPath, [process.env.AUTOSHIP_TEST, name, ...a]] : [name, a]);
function run(name, a, opts = {}) {
  const [c, v] = command(name, a);
  const r = spawnSync(c, v, { encoding: 'utf8', maxBuffer: 1 << 26, ...opts });
  if (r.error) die('Could not run ' + name + ': ' + r.error.message);
  return r;
}
function gh(...a) {
  const r = run('gh', a);
  if (r.status !== 0) throw new Error('gh ' + a.slice(0, 3).join(' ') + ': ' + (r.stderr || '').trim());
  return r.stdout;
}
const git = (...a) => run('git', a);
const say = (m) => console.log(new Date().toTimeString().slice(0, 5) + '  ' + m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const POLL = testing ? 5 : 60000;

// --- checks before starting anything
if (!testing && !process.stdout.isTTY) die('Run this in a normal terminal: claude --cloud needs one.');
const branch = git('branch', '--show-current').stdout.trim();
if (!branch) die('Check out a branch first: a cloud session clones the one you are on.');
if (git('fetch', '-q', 'origin').status !== 0) die('git fetch origin failed.');
if (git('cat-file', '-e', 'origin/' + branch + ':.claude/skills/autoship-cloud/SKILL.md').status !== 0) {
  die('origin/' + branch + ' has no .claude/skills/autoship-cloud. Cloud sessions only see pushed files: commit and push .claude/, or switch to a branch that has it.');
}
if (!testing && !fs.existsSync('.claude/skills/autoship-land/SKILL.md')) die('.claude/skills/autoship-land is missing here. Run this from the project root, with Duckworks installed.');
const base = git('rev-parse', '-q', '--verify', 'origin/dev').status === 0 ? 'dev' : gh('repo', 'view', '--json', 'defaultBranchRef', '--jq', '.defaultBranchRef.name').trim();
for (const l of ['status:brief', 'status:cloud', 'status:built', 'status:progress', 'status:review', 'status:blocked']) gh('label', 'create', l, '--force');

// --- the tracker
const view = (n) => JSON.parse(gh('issue', 'view', String(n), '--json', 'number,title,body,state,stateReason,labels'));
const labelsOf = (i) => i.labels.map((l) => l.name);
const isDone = (i) => i.state === 'CLOSED' && i.stateReason === 'COMPLETED';
const line = (body, key) => { const m = new RegExp('^' + key + ':[ \\t]*(.*)$', 'm').exec((body || '').replace(/\r/g, '')); return m ? m[1].trim() : null; };
function setStatus(i, want) {
  const old = labelsOf(i).filter((l) => l.startsWith('status:') && l !== want);
  gh('issue', 'edit', String(i.number), '--add-label', want, ...(old.length ? ['--remove-label', old.join(',')] : []));
}
function unmet(i) { // null: no "Depends on:" line. Otherwise the open dependencies.
  const deps = line(i.body, 'Depends on');
  if (deps === null) return null;
  return [...deps.matchAll(/#(\d+)/g)].map((m) => Number(m[1])).filter((n) => {
    let d = view(n);
    for (let hops = 0; hops < 5; hops++) {
      const e = /#(\d+)/.exec(line(d.body, 'Replaced by epic') || '');
      if (!e) break;
      d = view(Number(e[1]));
    }
    return !isDone(d);
  });
}

// --- work
const items = new Map(); // issue number -> { note, launched, tried: Set, final, epic }
const add = (n, epic) => { if (!items.has(n)) items.set(n, { note: '', launched: 0, tried: new Set(), final: false, epic }); };
issues.forEach((n) => add(n));
const note = (n, m, final) => { const it = items.get(n); if (it.note !== m) say('#' + n + ' ' + m); it.note = m; it.final = !!final; };

function launch(i) {
  const n = i.number, it = items.get(n), before = labelsOf(i).find((l) => l.startsWith('status:')) || 'status:brief';
  // Claimed here, so nothing else starts it. --resume tells the session the claim is its own.
  setStatus(i, 'status:cloud');
  const r = run('claude', ['--cloud', 'Read .claude/skills/autoship-cloud/SKILL.md and follow it. ARGUMENTS: ' + n + ' --resume'], { stdio: 'inherit' });
  if (r.status !== 0) {
    gh('issue', 'edit', String(n), '--add-label', before, '--remove-label', 'status:cloud');
    return note(n, 'could not start a cloud session (see above)', true);
  }
  it.launched = Date.now();
  note(n, 'building in the cloud: ' + i.title);
}

let local = null; // the one local agent that may be running
const queue = [];
function handOff(n, kind, prompt, why) {
  const it = items.get(n);
  if (it.tried.has(kind)) return false;
  it.tried.add(kind);
  queue.push({ n, prompt, why });
  note(n, 'waiting for the local agent: ' + why);
  return true;
}
function startLocal() {
  if (local || !queue.length) return;
  const job = queue.shift();
  local = job;
  note(job.n, 'local agent: ' + job.why);
  const [c, v] = command('claude', ['-p', '--agent', 'orchestrator', '--permission-mode', 'auto', '--chrome', job.prompt]);
  // 0: wait for stage agents however long they take, not the usual 10 minutes.
  const p = spawn(c, v, { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: '0' } });
  const end = (code) => { if (local === job) { local = null; if (code) say('#' + job.n + ' local agent exited with ' + code); } };
  p.on('error', (e) => { say(e.message); end(1); });
  p.on('exit', end);
}
const busyLocally = (n) => (local && local.n === n) || queue.some((j) => j.n === n);

function step(n) { // looks at one issue; returns true while it is still moving
  const it = items.get(n);
  if (busyLocally(n)) return true;
  const i = view(n), labels = labelsOf(i), has = (s) => labels.includes('status:' + s);
  if (i.state === 'CLOSED') { note(n, isDone(i) ? 'done' : 'closed as not planned', true); return false; }

  if (labels.includes('epic')) {
    const scope = line(i.body, 'Scope'), slug = line(i.body, 'Epic slug') || (/plan\/epics\/([^/]+)\//.exec(scope || '') || [])[1];
    git('fetch', '-q', 'origin');
    if (!slug || git('cat-file', '-e', 'origin/' + base + ':plan/epics/' + slug + '/scope.md').status !== 0) {
      note(n, "is an epic whose scope hasn't merged: run /autoship " + n + ' locally', true); return false;
    }
    const tasks = JSON.parse(gh('issue', 'list', '--label', 'epic:' + slug, '--state', 'all', '--limit', '200', '--json', 'number,state,stateReason'));
    tasks.filter((t) => t.state === 'OPEN').forEach((t) => add(t.number, n));
    if (tasks.length && tasks.every(isDone)) {
      if (handOff(n, 'close', '/autoship ' + n, 'closing out the epic')) return true;
      note(n, 'close-out did not finish: see the agent output above', true); return false;
    }
    const moving = tasks.some((t) => items.has(t.number) && !items.get(t.number).final && !isDone(t));
    note(n, moving ? 'epic: working through its tasks' : 'epic paused: some tasks need you', !moving);
    return moving;
  }

  if (has('cloud')) {
    it.launched = it.launched || Date.now(); // started by an earlier run: watch it
    if (Date.now() - it.launched > hours * 3600e3) { note(n, 'still building after ' + hours + 'h: check it at claude.ai/code', true); return false; }
    if (!it.note) note(n, 'building in the cloud: ' + i.title);
    return true;
  }
  if (has('built')) {
    if (handOff(n, 'land', '/autoship-land ' + n + (verify ? ' --verify' : ''), 'checking and merging')) return true;
    note(n, 'built but not merged: see the agent output above', true); return false;
  }
  if (has('review')) { note(n, 'needs your review (rated high or critical): see its PR', true); return false; }
  if (has('progress')) { note(n, it.tried.size ? 'the local agent stopped part-way: see its output above' : 'is being worked on by another session', true); return false; }
  if (has('blocked') && (it.launched || it.tried.size || it.epic)) { note(n, 'blocked: the reason is in a comment on the issue', true); return false; }
  if (it.launched) { // back to brief: the cloud found it too large for one PR
    if (handOff(n, 'split', '/autoship ' + n + ' --split-only', 'splitting it into tasks')) return true;
    note(n, 'too large, and splitting it did not finish', true); return false;
  }

  const waiting = unmet(i);
  if (waiting === null) { note(n, 'not started: no "Depends on:" line', true); return false; }
  if (waiting.length) {
    // Worth waiting for only if this run is still working on one of them.
    const live = waiting.every((d) => items.has(d) && !items.get(d).final);
    note(n, 'waiting on ' + waiting.map((d) => '#' + d).join(', '), !live);
    return live;
  }
  const building = [...items.values()].filter((x) => x.launched && x.note.startsWith('building')).length;
  if (building >= max) { note(n, 'waiting for a free slot (--max ' + max + ')'); return true; }
  launch(i);
  return !items.get(n).final;
}

(async () => {
  let failures = 0;
  for (;;) {
    let moving = false;
    const before = items.size, notes = () => [...items.values()].map((x) => x.note).join('|'), was = notes();
    for (const n of [...items.keys()]) {
      try { if (step(n)) moving = true; failures = 0; }
      catch (e) { say(e.message); moving = true; if (++failures >= 30) die('GitHub keeps failing. Rerun the same command to carry on.'); }
    }
    startLocal();
    // Go round again if anything changed: it may have unblocked something earlier in the list.
    if (!moving && !local && !queue.length && items.size === before && notes() === was) break;
    await sleep(POLL);
  }
  console.log('\nResult');
  for (const [n, it] of items) console.log('  #' + n + '  ' + it.note);
})();
