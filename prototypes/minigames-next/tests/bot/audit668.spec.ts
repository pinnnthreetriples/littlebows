// Copy to prototypes/minigames-next/tests/bot then run playwright test -c playwright.bot.config.ts audit668.spec.ts
import {expect,test} from "@playwright/test";
import {enter,reels,server,until} from "./reelsPage";
import {reelsSpin,reelsStars} from "./reels";
import {json,settle,stateBody,tapLabel,tapText,texts,watch} from "./tg";
test.beforeEach(()=>test.setTimeout(180000));
for(const target of ["gem","auto"])test("hold at zero across topup "+target,async({page})=>{
 const w=watch(page), has={tries:0,stars:100,keys:1};
 let settled:number[]=[], hits=0;
 await server(page,has);
 await page.route("**/api/state",r=>json(r,{...stateBody({reels:true,free:false,tries:has.tries,wallet:{play:0,out:100},keys:1}),settled}));
 await page.route("**/api/tries/buy",r=>json(r,{url:"https://t.me/$demo-bill",id:99,method:"stars"}));
 await page.route("**/api/reels/spin",r=>{
   hits++; has.tries=Math.max(0,has.tries-1);
   console.log(target,"spin",hits,"tries",has.tries);
   return json(r,reelsSpin({ticket:"bought",cost:20,paid:true},{tries:has.tries,play_id:500+hits}));
 });
 await enter(page); await settle(page);
 await tapText(page,/^Демо · Купить попытки$/);
 await expect.poll(async()=>(await texts(page)).some(t=>t.text==="ПОПЫТКИ")).toBe(true);
 await settle(page);
 await tapText(page,/^×\s?5$/);
 await expect.poll(()=>w.count("/api/tries/buy")).toBe(1);
 await expect.poll(async()=>(await texts(page)).some(t=>t.text==="ПОПЫТКИ")).toBe(false);
 await settle(page);
 const point=await page.evaluate(lbl=>{
   const find=(n:any):any=>!n.visible?null:n.label===lbl?n:(n.children??[]).map(find).find(Boolean);
   const b=find((window as any).__probe.stage()).getBounds(), c=document.querySelector("canvas")!.getBoundingClientRect();
   return {x:c.left+b.x+b.width/2,y:c.top+b.y+b.height/2};
 },target);
 const before=await reels(page);
 expect(before?.tickets).toBe(0);expect(before?.buyBtn).toBe(true);expect(before?.busy).toBe(false);
 await page.mouse.move(point.x,point.y); await page.mouse.down();
 has.tries=5;settled=[99];
 await until(page,r=>r.tickets===5&&!r.buyBtn,"credit 5 while finger held");
 expect(w.count("/api/reels/spin")).toBe(0);
 console.log(target,"held",point,"0 -> 5, no request"); await page.mouse.up();
 // Watch until all five have been used or for the full observation window.
 await expect.poll(()=>hits,{timeout:25000,intervals:[250,500]}).toBe(5).catch(()=>{});
 console.log(target,"after release: requests",hits,"remaining",has.tries);
 expect(hits,"No new gesture authorizing a real spin").toBe(0);
});
test("last ticket with real win has no demo banner",async({page})=>{
 const has={tries:1,stars:100,keys:1}; await server(page,has);
 await page.route("**/api/reels/spin",r=>{
   has.tries=0;has.stars=110; const win=reelsStars(10,{tries:0});
   Object.assign(win.reels as any,{paid:true,cost:20,ticket:"bought"});
   return json(r,win);
 });
 await enter(page);await settle(page);await tapLabel(page,"gem");
 await until(page,r=>r.tickets===0&&r.busy,"spinning last ticket");
 const during=await reels(page);
 const duringDemo=(await texts(page)).filter(t=>t.text.includes("Демо")).map(t=>t.text);
 console.log("during",during,duringDemo);
 expect(during?.buyBtn).toBe(false);
 expect(during?.demoBanner).toBe(false);
 expect(duringDemo).toEqual([]);
 await until(page,r=>!r.busy&&r.wallet===110,"wallet credited");
 const finalState=await reels(page);
 const finalTexts=await texts(page);
 const finalDemo=finalTexts.filter(t=>t.text.includes("Демо")).map(t=>t.text);
 console.log("final",finalState,finalDemo);
 expect(finalState?.demoBanner).toBe(false);
 expect(finalDemo).toEqual([]);
 expect(finalState?.buyBtn).toBe(true);
 expect(finalTexts.some(t=>t.text==="Купить попытки")).toBe(true);
});

