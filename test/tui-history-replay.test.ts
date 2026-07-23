import assert from "node:assert/strict";
import test from "node:test";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import tuiHistoryReplay from "../tui-history-replay.ts";

type SessionManager = ExtensionContext["sessionManager"];
type BranchEntries = ReturnType<SessionManager["getBranch"]>;
type TestSessionManager = SessionManager & {
	buildContextEntries?: () => BranchEntries;
};
type RegisteredHandler = (event: never, context: never) => void;

function createHarness() {
	const handlers = new Map<string, RegisteredHandler>();
	const renderers = new Map<string, () => unknown>();
	const pi = {
		on(event: string, handler: RegisteredHandler) {
			handlers.set(event, handler);
		},
		registerEntryRenderer(name: string, renderer: () => unknown) {
			renderers.set(name, renderer);
		},
	} as unknown as ExtensionAPI;

	tuiHistoryReplay(pi);

	return {
		handler(name: string): RegisteredHandler {
			const handler = handlers.get(name);
			assert.ok(handler, `Expected ${name} handler to be registered`);
			return handler;
		},
		renderer(name: string): (() => unknown) {
			const renderer = renderers.get(name);
			assert.ok(renderer, `Expected ${name} renderer to be registered`);
			return renderer;
		},
	};
}

function createSessionManager(branch: BranchEntries): TestSessionManager {
	return {
		getBranch: () => branch,
	} as unknown as TestSessionManager;
}

test("hides replay entries persisted by older releases", () => {
	const harness = createHarness();

	assert.equal(harness.renderer("tui-history-replay")(), undefined);
});

test("keeps the active branch chronological and omits the live summary exactly once", () => {
	const harness = createHarness();
	const branch = [{ id: "before" }, { id: "summary" }, { id: "after" }] as unknown as BranchEntries;
	const sessionManager = createSessionManager(branch);
	const context = { mode: "tui", sessionManager };

	harness.handler("session_start")({} as never, context as never);
	assert.deepEqual(sessionManager.buildContextEntries?.(), branch);

	harness.handler("session_compact")(
		{ compactionEntry: { id: "summary" } } as never,
		context as never,
	);
	assert.deepEqual(sessionManager.buildContextEntries?.(), [branch[0], branch[2]]);
	assert.deepEqual(sessionManager.buildContextEntries?.(), branch);
});

test("does not patch non-interactive modes", () => {
	const harness = createHarness();
	const branch = [{ id: "before" }] as unknown as BranchEntries;
	const sessionManager = createSessionManager(branch);
	const context = { mode: "rpc", sessionManager };

	harness.handler("session_start")({} as never, context as never);
	harness.handler("session_compact")(
		{ compactionEntry: { id: "before" } } as never,
		context as never,
	);

	assert.equal(sessionManager.buildContextEntries, undefined);
});

test("surfaces an invalid live-compaction entry instead of hiding the mismatch", () => {
	const harness = createHarness();
	const branch = [{ id: "before" }] as unknown as BranchEntries;
	const sessionManager = createSessionManager(branch);
	const context = { mode: "tui", sessionManager };

	harness.handler("session_compact")(
		{ compactionEntry: { id: "missing" } } as never,
		context as never,
	);

	assert.throws(
		() => sessionManager.buildContextEntries?.(),
		/Pending TUI compaction entry missing is absent from the active branch/,
	);
});
