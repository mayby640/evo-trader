#!/bin/sh
# offline tests: expose worker internals as a module, then run every suite
cd "$(dirname "$0")" || exit 1
sed 's/^function \(signal\|parseLlmReview\|parseLlmDesk\|parseLlmBatch\|llmPreScreen\|llmCorr\|deskDue\|nnMake\|nnSpread\|curAtr\|watch\|posId\|resample4h\|heldCandles\|marketOpen\|fxSwapUsd\|rolloversCrossed\|fxEntryFill\|fxExitFill\|guardEval\|vote\|moodOf\|newsAdj\|srcWeight\|parseCal\|evAffects\|eventState\|leaderMood\|usdSign\|effMood\|corrGroup\|floorOk\|spreadStat\|spreadBlockOk\|entryFilters\|ctxTags\|evidenceSearch\|randomGenome\|xplGenome\|xplLlmGenome\|parseStudy\|parseReview\|xplSummary\|cairoDay\|parseAiAlerts\|parseAiClear\|parseAssess\|parseRss\|newsBlocked\|newsSymbols\|llmChat\|rankCands\|holdH\|holdCandles\|ctrlOk\|tagLegacy\|ownTrades\|fitness\|beatsRandom\|btGateOk\|costMult\|stopTight\|widenStop\|srGet\|srReset\|srBillable\)(/export function \1(/; s/^async function fxKlines(/export async function fxKlines(/; s/^async function llmChat(/export async function llmChat(/' ../worker.js > worker.mjs
echo 'export { MAX_REPLACE_PER_TF, NEWS_BLOCK_MS, LLMX };' >> worker.mjs
# fx-tests.mjs compares against Python reference values stored in the v1-archive tag; run it from a checkout of that tag
for t in sr-counter-tests assess-both-tests entry-batch-tests evidence-tests posmon-tests filter-tests tests mood-tests daily-tests burst-tests shadow-tests evo-tests guard-tests news-tests restore-tests plugin-tests backtest-tests gate-tests lesson-tests llm-tests assessrun-tests fourphase-tests; do node $t.mjs || exit 1; done
rm -f worker.mjs
