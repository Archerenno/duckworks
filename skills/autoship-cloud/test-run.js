#!/usr/bin/env node
// Tests for run.js against a pretend GitHub: this file also stands in for gh, git and
// claude. Nothing real is called. Usage: node skills/autoship-cloud/test-run.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const db = process.env.AUTOSHIP_DB;

if (db) { // --- standing in for a command
  const [, , name, ...a] = process.argv, s = JSON.parse(fs.readFileSync(db, 'utf8'));
  const save = () => fs.writeFileSync(db, JSON.stringify(s));
  const opt = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : null);
  const status = (n, l, d = s) => { const i = d.issues[n]; i.labels = i.labels.filter((x) => !x.startsWith('status:')); if (l) i.labels.push('status:' + l); };
  const out = (n) => { const i = s.issues[n]; return { number: Number(n), title: 't' + n, body: i.body, state: i.done ? 'CLOSED' : 'OPEN', stateReason: i.done ? 'COMPLETED' : '', labels: i.labels.map((x) => ({ name: x })) }; };
  const cloudDone = () => { for (const n in s.issues) { const i = s.issues[n]; if (i.building && --i.building === 0) status(n, i.result || 'built'); } save(); };
  if (name === 'git') {
    if (a[0] === 'branch') console.log('main');
    if (a[0] === 'rev-parse') process.exit(1);
    if (a[0] === 'cat-file' && a[2].includes('.claude') && s.notPushed) process.exit(1);
  } else if (name === 'gh') {
    if (a[0] === 'repo') console.log('main');
    if (a[1] === 'view' && a[0] === 'issue') { cloudDone(); console.log(JSON.stringify(out(a[2]))); }
    if (a[1] === 'list') console.log(JSON.stringify(Object.keys(s.issues).filter((n) => s.issues[n].labels.includes(opt('--label'))).map(out)));
    if (a[1] === 'edit') {
      const i = s.issues[a[2]], drop = (opt('--remove-label') || '').split(',');
      i.labels = i.labels.filter((x) => !drop.includes(x)); i.labels.push(opt('--add-label')); save();
    }
  } else if (a[0] === '--cloud') {
    const n = /ARGUMENTS: (\d+) --resume$/.exec(a[1])[1];
    s.log.push('cloud ' + n);
    if (s.cloudFails) { save(); process.exit(1); }
    s.issues[n].building = 6;
    s.most = Math.max(s.most || 0, Object.values(s.issues).filter((i) => i.building).length);
    save();
  } else {
    const p = a[a.length - 1], n = /\d+/.exec(p)[0], i = s.issues[n];
    s.log.push(p);
    if (s.localBusy) s.log.push('OVERLAP');
    if (s.localCrashes) { save(); process.exit(1); }
    s.localBusy = true; save();
    setTimeout(() => {
      const t = JSON.parse(fs.readFileSync(db, 'utf8')); t.localBusy = false;
      const me = t.issues[n];
      if (p.includes('--split-only')) {
        me.labels = ['epic']; me.body += '\nEpic slug: big\nScope: plan/epics/big/scope.md';
        t.issues[31] = { body: 'Depends on: none', labels: ['epic:big'] };
        t.issues[32] = { body: 'Depends on: #31', labels: ['epic:big'] };
      } else if (i.landBlocks) status(n, 'blocked', t);
      else { me.done = true; status(n, 'done', t); }
      fs.writeFileSync(db, JSON.stringify(t));
    }, 60);
  }
  return;
}

let fails = 0;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'autoship-'));
function scenario(name, issues, args, check, extra = {}) {
  const f = path.join(tmp, 'db.json');
  for (const i of Object.values(issues)) { i.labels = i.labels || []; i.body = i.body === undefined ? 'Depends on: none' : i.body; }
  fs.writeFileSync(f, JSON.stringify({ issues, log: [], ...extra }));
  const r = spawnSync(process.execPath, [path.join(__dirname, 'run.js'), ...args], { encoding: 'utf8', timeout: 60000, env: { ...process.env, AUTOSHIP_TEST: __filename, AUTOSHIP_DB: f } });
  const s = JSON.parse(fs.readFileSync(f, 'utf8')), out = r.stdout + r.stderr;
  if (r.status !== null && check(s, out, r.status)) console.log('ok    ' + name);
  else { fails++; console.log('FAIL  ' + name + '\n' + out + '\n' + JSON.stringify(s)); }
}
const seq = (s) => s.log.join(' | ');

scenario('builds in the cloud, then lands locally', { 12: {} }, ['12'], (s, o) => seq(s) === 'cloud 12 | /autoship-land 12' && /#12 {2}done/.test(o));
scenario('passes --verify on', { 12: {} }, ['12', '--verify'], (s) => seq(s) === 'cloud 12 | /autoship-land 12 --verify');
scenario('respects --max and never overlaps local agents', { 1: {}, 2: {}, 3: {}, 4: {} }, ['1', '2', '3', '4', '--max', '2'], (s) => s.most === 2 && !s.log.includes('OVERLAP') && Object.values(s.issues).every((i) => i.done));
scenario('waits for a dependency in the same run, in any order', { 1: { body: 'Depends on: #2' }, 2: {} }, ['1', '2'], (s) => seq(s) === 'cloud 2 | /autoship-land 2 | cloud 1 | /autoship-land 1');
scenario("doesn't start on an unmet dependency outside the run", { 1: { body: 'Depends on: #2' }, 2: {} }, ['1'], (s, o) => !s.log.length && /waiting on #2/.test(o));
scenario('needs a Depends on line', { 1: { body: 'hi' } }, ['1'], (s, o) => !s.log.length && /no "Depends on:" line/.test(o));
scenario('leaves high PRs for the human', { 1: { result: 'review' } }, ['1'], (s, o) => seq(s) === 'cloud 1' && /needs your review/.test(o));
scenario('reports a blocked build', { 1: { result: 'blocked' } }, ['1'], (s, o) => seq(s) === 'cloud 1' && /blocked/.test(o));
scenario('retries an issue that was blocked before', { 1: { labels: ['status:blocked'] } }, ['1'], (s) => seq(s) === 'cloud 1 | /autoship-land 1');
scenario('lands once, even if landing is blocked', { 1: { landBlocks: true } }, ['1'], (s, o) => seq(s) === 'cloud 1 | /autoship-land 1' && /blocked/.test(o));
scenario("doesn't loop when the local agent crashes", { 1: {} }, ['1'], (s, o) => seq(s) === 'cloud 1 | /autoship-land 1' && /built but not merged/.test(o), { localCrashes: true });
scenario('picks up a finished build from an earlier run', { 1: { labels: ['status:built'] } }, ['1'], (s) => seq(s) === '/autoship-land 1');
scenario('watches a build that is still running, without a second one', { 1: { labels: ['status:cloud'], building: 5 } }, ['1'], (s) => seq(s) === '/autoship-land 1');
scenario('leaves an issue another session is on', { 1: { labels: ['status:progress'] } }, ['1'], (s) => !s.log.length);
scenario('puts the label back if the cloud session fails to start', { 1: {} }, ['1'], (s, o) => s.issues[1].labels.join() === 'status:brief' && /could not start/.test(o), { cloudFails: true });
scenario('splits a large issue, builds its tasks in order and closes the epic', { 30: { result: 'brief' } }, ['30'],
  (s) => seq(s) === 'cloud 30 | /autoship 30 --split-only | cloud 31 | /autoship-land 31 | cloud 32 | /autoship-land 32 | /autoship 30');
scenario('stops first if the skill is not pushed', { 1: {} }, ['1'], (s, o, code) => code === 1 && !s.log.length && /commit and push/.test(o), { notPushed: true });
scenario('rejects bad arguments', { 1: {} }, ['1', '--nope'], (s, o, code) => code === 1 && !s.log.length);

fs.rmSync(tmp, { recursive: true });
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
