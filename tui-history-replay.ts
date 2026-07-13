import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const REPLAY_ENTRY = "tui-history-replay";
const PATCH_STATE_KEY = Symbol.for("pi.tui-history-replay.chronological-branch.v1");

type SessionManager = ExtensionContext["sessionManager"];
type BranchEntries = ReturnType<SessionManager["getBranch"]>;
type PatchedSessionManager = SessionManager & {
	buildContextEntries: () => BranchEntries;
};

type PatchState = {
	pendingCompactionEntryId?: string;
};

function getPatchState(sessionManager: SessionManager): PatchState {
	const existing = Reflect.get(sessionManager, PATCH_STATE_KEY) as PatchState | undefined;
	if (existing) return existing;

	const state: PatchState = {};
	if (
		!Reflect.defineProperty(sessionManager, PATCH_STATE_KEY, {
			value: state,
			writable: false,
			enumerable: false,
			configurable: false,
		})
	) {
		throw new Error("Unable to persist TUI history replay patch state on SessionManager");
	}
	return state;
}

function installChronologicalTranscriptPatch(sessionManager: SessionManager): PatchState {
	const state = getPatchState(sessionManager);
	const patched = sessionManager as PatchedSessionManager;

	// The LLM must receive Pi's compaction-aware context, but the TUI transcript
	// must preserve branch chronology so compaction cannot split a displayed turn.
	patched.buildContextEntries = () => {
		const branch = patched.getBranch();
		const pendingCompactionEntryId = state.pendingCompactionEntryId;
		if (!pendingCompactionEntryId) return branch;

		const pendingIndex = branch.findIndex((entry) => entry.id === pendingCompactionEntryId);
		if (pendingIndex < 0) {
			throw new Error(`Pending TUI compaction entry ${pendingCompactionEntryId} is absent from the active branch`);
		}

		// Pi 0.80.6 rebuilds before appending a synthetic live-compaction summary.
		// Omit the persisted entry once so that rebuild contains exactly one summary.
		delete state.pendingCompactionEntryId;
		return [...branch.slice(0, pendingIndex), ...branch.slice(pendingIndex + 1)];
	};

	return state;
}

export default function (pi: ExtensionAPI) {
	// Hide v2 replay entries already persisted by older versions of this extension.
	pi.registerEntryRenderer(REPLAY_ENTRY, () => undefined);

	pi.on("session_start", (_event, ctx) => {
		if (ctx.mode !== "tui") return;
		installChronologicalTranscriptPatch(ctx.sessionManager);
	});

	pi.on("session_compact", (event, ctx) => {
		if (ctx.mode !== "tui") return;
		const state = installChronologicalTranscriptPatch(ctx.sessionManager);
		state.pendingCompactionEntryId = event.compactionEntry.id;
	});
}
