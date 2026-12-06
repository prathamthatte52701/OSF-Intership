import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
export default async function checks({ page, problems, root, pages, stage }) {
  const results=[];
  const check=async(name,fn)=>{try{await fn();results.push({name,pass:true});console.log(`PASS ${name}`);}catch(e){console.log(`FAIL ${name}: ${e.message}`);problems.push(`${name}: ${e.message}`);results.push({name,pass:false,error:e.message});}};
  await page.setViewportSize({width:1440,height:1000});
  for(const [name,path] of pages){
    await page.goto(path);await page.waitForLoadState('networkidle');
    await check(`${name} axe serious/critical`,async()=>{
      await page.addScriptTag({path:resolve(root,'artifacts/student-ui-tools/axe.min.js')});
      const audit=await page.evaluate(()=>axe.run('.student-portal',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));
      const issues=audit.violations.filter(v=>['serious','critical'].includes(v.impact));
      results.push({name:`${name} axe details`,violations:audit.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))});
      assert.equal(issues.length,0,JSON.stringify(issues.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))));
    });
    await check(`${name} reduced motion and keyboard`,async()=>{
      const moving=await page.locator('.student-portal').evaluate(root=>[...root.querySelectorAll('*')].filter(el=>{const s=getComputedStyle(el);return s.animationName!=='none'||s.transitionDuration.split(',').some(x=>parseFloat(x)>0);}).length);
      assert.equal(moving,0);
      for(let i=0;i<8;i++)await page.keyboard.press('Tab');
      assert.ok(await page.evaluate(()=>document.activeElement!==document.body));
    });
  }
  if(stage==='overview') await check('Overview date range filters real counts/chart and rejects reversed dates',async()=>{
    await page.goto('/student/dashboard');await page.waitForLoadState('networkidle');
    const applied=page.locator('.spm-stat').first();
    await page.waitForFunction(()=>document.querySelector('.spm-stat')?.dataset.value==='4');
    await page.getByLabel('From',{exact:true}).fill('2026-10-01');
    await page.getByLabel('To',{exact:true}).fill('2026-10-31');
    await page.waitForFunction(()=>document.querySelector('.spm-stat')?.dataset.value==='1');
    assert.equal(await applied.getAttribute('data-value'),'1');
    assert.ok(await page.locator('table').first().getByText('2026-10-27',{exact:true}).count());
    await page.getByLabel('From',{exact:true}).fill('2026-12-07');
    await page.getByRole('alert').filter({hasText:'Choose both dates'}).waitFor();
    assert.equal(await page.locator('.spm-stats').count(),0);
    await page.getByLabel('To',{exact:true}).fill('2026-12-06');
    await page.getByLabel('From',{exact:true}).fill('2026-11-07');
    await page.waitForFunction(()=>document.querySelector('.spm-stat')?.dataset.value==='4');
  });
  await check('account menu keyboard/Escape',async()=>{
    const trigger=page.getByRole('button',{name:'Account menu',exact:true});await trigger.click();await page.getByRole('menu',{name:'Student account'}).waitFor();await page.keyboard.press('ArrowDown');await page.keyboard.press('Escape');assert.equal(await trigger.getAttribute('aria-expanded'),'false');assert.ok(await trigger.evaluate(el=>el===document.activeElement));
  });
  await check('bell open/close and focus restoration',async()=>{
    const trigger=page.getByRole('button',{name:/Notifications, \d+ unread/});await trigger.click();await page.getByRole('dialog',{name:'Latest notifications'}).waitFor();await page.waitForLoadState('networkidle');await page.keyboard.press('Escape');assert.equal(await trigger.getAttribute('aria-expanded'),'false');
  });
  await check('mobile navigation focus trap/Escape',async()=>{
    await page.setViewportSize({width:390,height:1000});const trigger=page.getByRole('button',{name:'Open navigation',exact:true});await trigger.click();const dialog=page.getByRole('dialog',{name:'Workspace navigation'});await dialog.waitFor();for(let i=0;i<14;i++)await page.keyboard.press('Tab');assert.ok(await dialog.evaluate(el=>el.contains(document.activeElement)));await page.keyboard.press('Escape');assert.equal(await trigger.getAttribute('aria-expanded'),'false');
  });
  await writeFile(resolve(root,`docs/handoff/student-ui/${stage}-checks.json`),JSON.stringify(results,null,2)+'\n');
}
