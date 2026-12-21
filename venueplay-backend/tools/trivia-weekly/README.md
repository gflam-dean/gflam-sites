# Monday trivia batch: weekly draft job (not installed)

Dean's rule (21 Dec 2026): a new fact-checked batch every Monday. This folder makes the DRAFT; people load it.

Files: trivia-weekly-draft.py (the job), prompt-candidates.md, prompt-verify.md (the two claude prompts),
com.gflam.trivia-weekly.plist.txt (launchd text), and ../trivia-batch-gate.py (the gate every batch must pass).

## What one run does
1. claude -p drafts about 150 niche candidates (WebSearch only, writes one file).
2. The gate drops repeats of anything in the repo (exact words, token overlap, same answer), dashes, US spelling, stale wording.
3. A second claude -p run checks each survivor against a web source (verified / fixed / drop).
4. 100 questions are assembled: 10 per category, easy/medium/hard 30/50/20, answers A to D 25 each, Australian rows >= NZ rows.
5. The gate runs on the batch and its sidecar. Output, outside the repo: ~/venue-enrich/trivia-weekly/<monday>/
   <monday>-batch-monday.json, <monday>-batch-monday-sources.json, REVIEW.md, candidates.json, survivors.json, verified.json.
Nothing is written to the repo, the library or any database. `--dry-run` prints the plan and prompts and calls nothing.

## Install (main, on the Mac; not done by this branch)
1. Merge this branch. Check `python3 .../trivia-weekly-draft.py --dry-run` prints two prompts.
2. Try one run by hand: `python3 .../trivia-weekly-draft.py --run --date 2026-12-28` (uses the claude CLI and web search; takes a while).
   Read REVIEW.md: gate must say clean. If a category is short, rerun after adding candidates.json by hand.
3. `mkdir -p ~/venue-enrich/trivia-weekly && cp com.gflam.trivia-weekly.plist.txt ~/Library/LaunchAgents/com.gflam.trivia-weekly.plist`
   `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.gflam.trivia-weekly.plist`
   Remove: `launchctl bootout gui/$(id -u)/com.gflam.trivia-weekly`.
4. Add a row to the job list: review the draft each Monday.

## Each Monday: from draft to bank (no auto load)
1. Read REVIEW.md and spot check 20 questions against their source URLs in the sidecar.
2. On a branch: copy the batch to venueplay-backend/data/generated/ and the sidecar to venueplay-backend/data/factcheck/.
3. `python3 venueplay-backend/tools/trivia-batch-sql.py data/generated/<file>.json > <file>.LOAD.sql`, add the batch to the
   trivia-batch tests (see the 21 Dec batch for the pattern), review, release.
4. Load slot: paste on TEST first, check the read-back, then LIVE (Dean pastes). Then move the batch to data/generated/loaded/.
