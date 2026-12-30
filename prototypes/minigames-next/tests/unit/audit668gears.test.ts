import {it,expect} from "vitest";
import {reelsGears,reelsList,reelsSpin} from "../bot/reels";
import {server} from "./game-server";
import {LIST,reels,setUp,SPIN,start} from "./reels-game";
setUp();
it("8/8 before a pause should survive a reload of the same round", async()=>{
  server.answers[SPIN]=[{body:reelsSpin({gears:reelsGears({offered:true})})}];
  await reels.reelsPlay(); reels.reelsCaught(8);
  expect(reels.reelsChance()).toBe(100);
  server.usual[LIST]=reelsList({gears:{round:500,all:8,step:5,paused:true}});
  await start(); await reels.reelsEnter();
  console.log("paused",reels.reelsChance());
  expect(reels.reelsChance()).toBe(0);
  server.usual[LIST]=reelsList({gears:{round:500,all:8,step:5}});
  await start(); await reels.reelsEnter();
  console.log("back",reels.reelsChance(),"pending",reels.reelsWaits());
  expect(reels.reelsChance()).toBe(100);
  expect(reels.reelsWaits()).toBeNull();
});

