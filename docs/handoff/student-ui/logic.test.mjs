import test from 'node:test';
import assert from 'node:assert/strict';
import { profileStrength, recommendChallenges, previousPeriod, deadlineState, DAY, severity, stateOf, statusMap } from '../../../client/src/student/ui/data.mjs';
const complete = { fullName: 'Mira', college: 'Western', degree: 'B.Tech', graduationYear: 2027, location: 'Pune', about: 'a'.repeat(80), skills: ['A','B','C','D','E'], projects: [{},{}], githubUrl: 'https://github.com/mira' };
test('strength uses the exact105 point formula and caps at100', () => {
  assert.deepEqual(profileStrength({}).tips.map(x => x.weight), [15,15]);
  assert.equal(profileStrength({}).score,0);
  assert.equal(profileStrength({ fullName:'M',college:'W',degree:'B',graduationYear:2027,location:'P',githubUrl:'https://x.example' }).score,50);
  assert.deepEqual(profileStrength(complete),{ score:100,tips:[] });
  assert.equal(profileStrength({...complete,projects:[]}).score,85);
  assert.equal(profileStrength({...complete,about:'a'.repeat(79)}).score,90);
});
test('recommendations rank unique case-insensitive overlap, closing ties and exclude every application', () => {
  const c=(id,skills,date='2026-12-10',status='PUBLISHED')=>({id,requiredSkills:skills,applicationClosesAt:date,status});
  const items=[c('a',['React','react']),c('b',['react','CSS'],'2026-12-11'),c('c',['CSS'],'2026-12-09'),c('d',['React','CSS'],'2026-12-08'),c('e',['React'],'2026-12-01','DRAFT')];
  assert.deepEqual(recommendChallenges(items,['REACT','css'],[{challengeId:'d',status:'REJECTED'}]).map(x=>x.id),['b','c']);
  assert.deepEqual(recommendChallenges(items,[],[]),[]);
});
test('equal inclusive previous period handles month/year boundaries',()=>{
  assert.deepEqual(previousPeriod('2026-12-01','2026-12-06'),{from:'2026-11-25',to:'2026-11-30',days:6});
  assert.deepEqual(previousPeriod('2027-01-01','2027-01-01'),{from:'2026-12-31',to:'2026-12-31',days:1});
  assert.equal(previousPeriod('2026-12-06','2026-12-01'),null);
});
test('urgency uses strict5day/3day/24hour thresholds',()=>{
  const now=Date.parse('2026-12-06');
  for(const [left,level] of [[5*DAY,'info'],[5*DAY-1,'partial'],[3*DAY,'partial'],[3*DAY-1,'warning'],[DAY,'warning'],[DAY-1,'high'],[0,'high']]) assert.equal(deadlineState(new Date(now+left).toISOString(),now).level,level);
});
const lum=hex=>{const rgb=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;};
test('all severity foreground/background pairs meet4.5:1',()=>{
  for(const [name,s] of Object.entries(severity)){const ratio=(lum(s.background)+.05)/(lum(s.ink)+.05);assert.ok(ratio>=4.5,`${name}:${ratio}`);console.log(`${name} contrast ${ratio.toFixed(2)}:1`);}
});
test('all mapped statuses provide a defined severity, icon and nonempty presentation label',()=>{
  for(const key of Object.keys(statusMap)){const state=stateOf(key);assert.ok(severity[state.level]);assert.ok(state.icon);assert.ok(state.label);assert.ok(!/\b(demo|draft|test|sample|lorem)\b/i.test(state.label));}
});

test('application statuses retain their exact label rather than a generic severity name',()=>{
  for(const [key, [, label]] of Object.entries(statusMap)) assert.equal(stateOf(key).label,label);
  assert.equal(stateOf('EXPIRED').label,'Expired');
});
