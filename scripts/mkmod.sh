#!/bin/sh
# usage: mkmod.sh <built worker.js> <out.mjs>  (exposes internals for gate/edge tools and tests)
cp "$1" "$2"; printf '\nexport { vote, atr, TOOL_DEFAULTS, PLUGINS, PLUGIN_OFF, PLUGIN_ERR, FEE, SLIP_IN, SLIP_OUT, signal, pluginVote, curAtr, holdH, holdCandles, entryFill, exitFill, roundTripCost, COST_MULT, costMult, TF_MS, FILTER_TF, MAX_REPLACE_PER_TF, fxEntryFill, fxExitFill, fxSwapUsd, marketOpen, rolloversCrossed, pipSize, parseYahoo, resample4h, YAHOO, FX_SPREAD };\n' >> "$2"
