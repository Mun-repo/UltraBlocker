import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../lib/compiler.js';

const rules = t => compile(t).rules;
const one = t => { const r = rules(t); assert.equal(r.length, 1, JSON.stringify(r)); return r[0]; };

test('domaines regroupés', () => assert.deepEqual(one('||a.com^\n||b.com^').condition.requestDomains, ['a.com', 'b.com']));
test('$doc bloque la page', () => assert.deepEqual(one('||a.com^$doc').condition.resourceTypes, ['main_frame']));
test('$all inclut la page', () => assert.ok(one('||a.com^$all').condition.resourceTypes.includes('main_frame')));
test('$to et $denyallow', () => {
  assert.deepEqual(one('/x$to=a.com').condition.requestDomains, ['a.com']);
  assert.deepEqual(one('*$script,denyallow=b.com,domain=c.com').condition.excludedRequestDomains, ['b.com']);
});
test('$redirect : blocage + redirection prioritaire', () => {
  const r = rules('||a.com/ad.js$script,redirect=noopjs');
  assert.deepEqual(r.map(x => x.action.type), ['block', 'redirect']);
  assert.ok(r[1].priority > r[0].priority);
});
test('$badfilter annule', () => assert.equal(rules('/ads$script\n/ads$script,badfilter').length, 0));
test('$removeparam ciblé', () => assert.equal(one('||a.com^$removeparam=id').action.type, 'redirect'));
test('$csp', () => assert.equal(one("||a.com^$csp=script-src 'self'").action.type, 'modifyHeaders'));
test('regex', () => assert.equal(one('/banner[0-9]+/$image').condition.regexFilter, 'banner[0-9]+'));
test('exception document', () => assert.equal(one('@@||a.com^$document').action.type, 'allowAllRequests'));
test('scriptlets et cosmétiques', () => {
  const o = compile('a.com##+js(set, x, false)\na.com##.p:has-text(Pub)\n##.ad');
  assert.deepEqual(o.advanced.scriptlets['a.com'], [['set', 'x', 'false']]);
  assert.equal(o.advanced.procedural['a.com'].length, 1);
  assert.deepEqual(o.cosmetic.generic, ['.ad']);
});
test('pop-ups', () => assert.deepEqual(compile('||a.com^$popup').advanced.popups, ['a.com']));
test('scripts trusted : YouTube seulement', () => {
  const o = compile('www.youtube.com##+js(trusted-rpfr, a, b)\nevil.com##+js(trusted-rpfr, a, b)');
  assert.deepEqual(Object.keys(o.advanced.scriptlets), ['www.youtube.com']);
});
