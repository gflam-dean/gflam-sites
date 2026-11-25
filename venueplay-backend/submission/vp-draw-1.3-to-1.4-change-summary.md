# What changed between VP-DRAW-1.3 and VP-DRAW-1.4

**DRAFT FOR DEAN, NOT SUBMITTED. Nothing has been sent to OLGR or anyone else. This is a plain description of a code change, not legal advice; whether and how to tell OLGR is Dean's decision.**

For the Office of Liquor and Gaming Regulation, Technical Unit. One page. Prepared 26 November 2026 by GFLAM GROUP PTY LTD trading as VenuePlay, ABN 35 679 383 049. Read with `vp-draw-1.2-to-1.3-change-summary.md`, which describes VP-DRAW-1.3.

**What VP-DRAW is.** VP-DRAW is the named, versioned bingo module inside VenuePlay: the code that draws the balls, makes the phone tickets, decides whether a BINGO claim is a win, and says when the host's tablet may stand in for the server. It is two files, one on our server and one on the host's tablet, hashed together in a manifest. The live server reports the module's version and manifest hash at https://venueplay-game.dean-tindale.workers.dev/health.

| | VP-DRAW-1.3 | VP-DRAW-1.4 |
|---|---|---|
| Date | 28 October 2026 | 26 November 2026; live [date of release, filled at release] |
| Manifest hash | `5a38cc075ab78ca7f8454df47914fc862b204b86c0bdd44471bd7a7f1001f244` | `e6faf410babcc1d124e62b07e4dfb17241645d5813d9f972809e5c387a94f356` |
| Server file `venueplay-backend/worker/vp-draw.js` | `66cbd0473fd42db3e535338fef94835dcb53eb78dbdcc47e5762d2317f76ec6c` | `aa1a1d7a1fa217cfdef98c2bc084321cb8d502c6d16710254ddb79c155893bd2` |
| Tablet file `venueplay/app/vp-draw.js` | `ccfd7b9335636d16dc80591bc7efa287a4d03744b4fdc4dd0968e12e7c85ae0d` | `04cd0e7005e7720aeac34d9dbe8d77ea55385bf0665d1877726c26491a04ec55` |
| Repository commit | `main` | [release commit, filled at release] |
| Database change | none | none |
| Live | [filled at release] | [`/health`: build and `draw_module VP-DRAW-1.4`, filled at release] |

**The one change.** It concerns the number printed on a phone ticket (its ticket number, 100 to 999, a label used to name the ticket in a claim; it is not an outcome of the game). After an outage the host's tablet may have dealt a player's ticket itself, and the server may have refused to record it because a ball was already out. If that player later asks for an extra ticket, the server draws a new ticket number. In VP-DRAW-1.3 the server did not know the number of the tablet ticket the player held, so in about 1 case in 900 per such ticket it could give the new ticket the same number, and the host console then dropped the ticket the player was marking.

In VP-DRAW-1.4 the host console tells the server the numbers of the tickets the phone holds that the server has no record of (a list called `held`, at most 24 numbers, each a whole number from 100 to 99999; anything else is ignored). The server never gives a new ticket for that phone one of those numbers, and also avoids the numbers of that phone's own recorded tablet tickets. Nothing on the record is voided, replaced or renumbered by this change. The list applies to that phone only. A console that sends no list (an older one) is dealt exactly as in 1.3.

The console's list can only remove numbers from those the server may issue. It never chooses a ticket number, and it never supplies or changes the cells (the numbers printed on a ticket), which are made by the same ticket maker as before.

**What did not change.** The random number generator is unchanged: the platform's `crypto.getRandomValues`, the rejection-sampling scaler `randInt`, the Fisher-Yates shuffle of 1 to 90 (`shuffle1to90`) and the ticket maker `generateStrip` are the same text as in VP-DRAW-1.3, as is `freshCardNo` (the ticket-number draw itself; only the set of numbers it is told to avoid is larger). The claim rule (`bingoTicketWins`, the seven standard patterns and a venue's own patterns), the claim record, the ball order, the one-ball-per-tap hand-out and the rule for when the tablet may stand in (the fallback switch `TABLET_FALLBACK_OFF_STATES`) are unchanged. The tablet file changes only in its version line. The result range (1 to 90), the frequency of calling and the number of results drawn in a game are unchanged, so the intended-use statement under clause 4.1.5 of the RNG minimum technical requirements v1.5 is unchanged.

The components whose text changed are the parts of VP-DEAL-1 (the deal): `handleBingoDeal` (lines 641 to 746 at 1.4; SHA-256 was `ff06fe173cb241e73104df947d69ea2804e9df134a0a9cf081c804e5e39168d2` at 1.3, is `114baa0ae77684c9fd387a7ba49ab4d74616386ac7fe8eee0d5e886f146eb334` at 1.4), `bingoDealHands` (lines 747 to 829; was `550a64aa0821b39da7b5d03b853021f2fb96467926119fcadb7e5fd8dd3fd524`, is `f0caa1960027fdee7c07371acc40c4006f2c82b0dbd5440beb5910ad4f8d6191`) and one new small function `bingoHeldNumbers` (lines 632 to 639; `63ef9ea352814dd9bf721a2dd8b7ac8ea4a874561448627dbb2135e9ab14f355`), computed with the script in `VERSION-NAMES-v1.2.md`. The line numbers of every server component after the header move down because the header gained a paragraph describing 1.4; their text and hashes are unchanged.

This was found by our own testing (a rare failure of an automated check, traced on 23 November 2026 to this cause). We know of no game in which it happened. It could only arise after a recorded outage before the first ball, and then only on a later extra ticket.

**Tests.** On 26 November 2026 at the branch commit: `tools/test-vp-draw-11.js` 54 of 54, which forces the clash (the server's first draw lands exactly on the held number) and checks the ticket the player holds stays, that junk and oversized lists never fail a deal, that an older console is dealt as before, and 100 serial runs with no failure; `tools/test-bingo-server-tickets.js`, `tools/test-caller-mode.js`, `tools/test-bingo-draw-record-18-oct.js`, `tools/test-one-bingo-path.js`, `tools/test-draws-keep-an-honest-record.js` and `venueplay-backend/worker/rng-evidence.test.js` (12 of 12) pass; `tools/test-fallback-switch.js` 14 of 14. `python3 tools/regulated.py --check` confirms both files match the manifest. [Live check after release, filled at release: `/health` reports VP-DRAW-1.4 and the manifest hash above, and a bingo game played at a test venue.]
