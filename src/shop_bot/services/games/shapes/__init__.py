"""The JSON the game (prototypes/minigames-next) reads, described once, here: a TypedDict per answer
of the player's API and per object in it.

They hold while the new game is open to the player (new_game.py), for every page is of the build this
server ships: a field it always sends is required, one it sends only sometimes is NotRequired, and its
docstring says when. The builders name a shape as what they return; nothing is checked while the bot
runs. The tests compare the real answers with the shapes (tests/webapp/contract_shapes.py), and the
game's types are made from them: server.schema.json, then src/services/server.gen.ts (AGENTS.md, «The
Mini App»). The docstrings of the classes and of their fields go there too."""

from pydantic import ConfigDict

STRICT = ConfigDict(extra="forbid", use_attribute_docstrings=True)
