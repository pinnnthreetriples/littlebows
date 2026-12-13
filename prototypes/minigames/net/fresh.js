// A PAGE THE BROWSER BRINGS BACK FROM ITS MEMORY (back/forward cache) is the page as it was left: a win window already played, a deck
// already sold, a wheel in the middle of a landing. Nothing of it is true any more (the server has moved on), so such a page is loaded
// again; the page that loads then asks the server and takes the player to where they belong. Imported by every page of the game.
addEventListener("pageshow", (e) => e.persisted && location.reload());
