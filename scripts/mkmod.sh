#!/bin/sh
# usage: mkmod.sh <built worker.js> <out.mjs>  (exposes internals for gate/edge tools and tests)
cp "$1" "$2"; printf '\nexport { vote, atr, TOOL_DEFAULTS, PLUGINS, PLUGIN_OFF, PLUGIN_ERR, FEE, SLIP_IN, SLIP_OUT, signal, pluginVote };\n' >> "$2"
