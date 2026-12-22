import * as RuntimeLayer from "../../orchestration-v2/runtimeLayer.ts";

// Webhook URLs go through the relay only when the managed tunnel it forwards
// to is configured; otherwise clients show the environment-relative path.

export const layerPluginEventSink = RuntimeLayer.layerEventSink;

// Automatic thread settlement: a server-owned sweep evaluates
// inactivity and merged pull requests, then settles through the orchestrator
// so every client sees the same shelf.
