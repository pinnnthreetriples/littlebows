// The game's data: wheel sectors, wallet, keys, and the actions that change them. Every result comes from the
// server (or the demo) FIRST and is stored; the screens only show what is already decided.
// This file is the door: everything outside services/game/ imports from here, and the parts never import it (tests/unit/game-parts.test.ts).
//   kept: unseen (the plays not shown), round (the table of «Сапёр»), wallet (the numbers), numbers (gifts, the withdrawal's window, the free try), offer (the discount), wheel, plays (the last play), state (the
//     server's last word), streak (the daily gift);
//   for real money: play, deck, chests, reels, shop, gifts, withdraw, each asking the server through api.ts or requests (nothing lost, nothing paid twice);
//   for nothing: demo, practice and practiceSwitch (the owner's mode), madeUp (what plays and payments come to in both);
//   sync (when the server is read), history, links.
export { buySale, chestsOf, chooseChests, chooseSale, saleOf, saleSeen } from "./game/chests";
export { checkHeld, choose, deckLeft, deckWaits, heldGame, leaveDeck, owedOfSapper, owedPlay, owedWheel, takeHeld, takeOwed } from "./game/deck";
export { demoKeys } from "./game/demo";
export { takeGift } from "./game/gifts";
export { history, playerPhoto } from "./game/history";
export { freeVideoOpened, wantsFreeVideo, wantsWithdraw, withdrawOpened } from "./game/links";
export { demoGift, reelsHere } from "./game/madeUp";
export { DAY, freeLeft, getWithdraw, giftOf, giftsSpent, type Withdraw } from "./game/numbers";
export { couponLeft, getOffer, offerLeft, type Offer } from "./game/offer";
export { applyWin, askPlay, breakOff, nextSpin, playLost, roomSpin, roomSpinLost, spin, spinForStars } from "./game/play";
export { deckChoices, last, prizeOfPlay, saveDeckChoice, type SpinResult } from "./game/plays";
export { asNewcomer, inPractice, keysShown, onPractice, pickOf, pickSector, practiceCards, practiceLoad, practiceNow, practicePeeks, practiceReady, practiceShuffle, pretending, spinsForNothing, type Pretend } from "./game/practice";
export { alwaysNewcomer, setAlwaysNewcomer, setPractice, setPretend } from "./game/practiceSwitch";
export { askReels, buyLost, buyReels, buySettled, choiceGivenUp, chooseReels, reelsHold, reelsLost, reelsTold, skipReels } from "./game/reels";
export { payBegun } from "./game/requests";
export { dropRound, hatOpened, putRound, roundHere, type SapperPlay, type TableRound } from "./game/round";
export { accountPays, billPaid, buyTries, methods, packs, settled, topup, topupClosed, topupMax, topupMin, topupPacks, videoUnit } from "./game/shop";
export { gameOf, isNewcomer, isOwner, playerName, reelsOpen, reelsPreview, refresh, sapperOpen, serverLang, telegramOnly, wasOwner, winsFeed } from "./game/state";
export { streakCoupon, streakGift, streakLanded, takeStreakGift, unseenStreak, type StreakGift } from "./game/streak";
export { load, netBack, onReturn, recount, resync, triesCome, unsettled, untilBack, watchWallet } from "./game/sync";
export { getWallet, moveOut, onWallet, triesToPay, tryComing, type Account, type Wallet } from "./game/wallet";
export { getRoom, getSectors, wheelChanged, wheelClosed, type Sector } from "./game/wheel";
export { enterRoom, withdraw, withdrawFound, withdrawSeen } from "./game/withdraw";
