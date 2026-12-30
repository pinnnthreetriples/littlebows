// Copy to prototypes/minigames-next/tests/bot then run playwright test -c playwright.bot.config.ts audit668.spec.ts
import {expect,test} from "@playwright/test";
import {enter,reels,server,until} from "./reelsPage";
import {reelsSpin,reelsStars} from "./reels";
import {json,settle,stateBody,tapLabel,tapText,texts,watch} from "./tg";
test.use({hasTouch:true});
test.beforeEach(()=>test.setTimeout(180000));
for(const target of ["gem","auto"])test("touch at zero across topup "+target,async({page})=>{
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
 const touch=await page.context().newCDPSession(page);
 await touch.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:point.x,y:point.y,id:1}]});
 has.tries=5;settled=[99];
 await until(page,r=>r.tickets===5&&!r.buyBtn,"credit 5 while finger held");
 expect(w.count("/api/reels/spin")).toBe(0);
 console.log(target,"held",point,"0 -> 5, no request"); await touch.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 // Watch until all five have been used or for the full observation window.
 await expect.poll(()=>hits,{timeout:25000,intervals:[250,500]}).toBe(5).catch(()=>{});
 console.log(target,"after release: requests",hits,"remaining",has.tries);
 expect(hits,"No new gesture authorizing a real spin").toBe(0);
});
test("series after refill",async({page})=>{
 const target="gem";
 const w=watch(page), has={tries:5,stars:100,keys:1};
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
 await tapLabel(page,"fast"); await tapLabel(page,"plusB"); await tapLabel(page,"gem");
 await until(page,r=>r.tickets===0&&!r.busy&&!!r.buyBtn,"initial batch used"); expect(hits).toBe(5);
 await tapText(page,/^Демо · Купить попытки$/);
 await expect.poll(async()=>(await texts(page)).some(t=>t.text==="ПОПЫТКИ")).toBe(true);
 await settle(page);
 await tapText(page,/^×\s?5$/);
 await expect.poll(()=>w.count("/api/tries/buy")).toBe(1);
 await expect.poll(async()=>(await texts(page)).some(t=>t.text==="ПОПЫТКИ")).toBe(false);
 await settle(page);
 has.tries=5;settled=[99];
 await until(page,r=>r.tickets===5&&!r.buyBtn,"refill");
 await settle(page);expect(hits).toBe(5);await tapLabel(page,"gem");
 await expect.poll(()=>hits,{timeout:25000,intervals:[250,500]}).toBe(10).catch(()=>{});
 console.log("fresh gesture after refill, spins:",hits-5);
 expect(hits-5).toBe(1);
});
