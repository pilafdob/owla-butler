/**
 * Shared provider contract.
 *
 * OWLA talks to exactly one backend at a time. Codex and OpenCode differ in
 * transport, catalogue and error shapes, but they must look identical to the
 * rest of the plugin: the same model record, the same tool call, the same
 * streamed answer, the same usage snapshot.
 */

import {setTimeout,clearTimeout} from 'node:timers';
import type { ReplyTokens } from './reply-tokens';
import type { UsageSnapshot } from './usage';

export type ProviderId = 'codex' | 'opencode' | 'claude' | 'hermes' | 'gemini' | 'siri';

/** Every provider. Siri AI is listed last: it exists only on macOS 27. */
export const PROVIDER_IDS: readonly ProviderId[] = ['codex', 'opencode', 'claude', 'hermes', 'gemini', 'siri'];

/** The order of the provider tabs in settings. */
export const PROVIDER_TAB_ORDER: readonly ProviderId[] = ['codex', 'claude', 'gemini', 'opencode', 'hermes', 'siri'];

/** The provider to use when the selected one runs out of usage. */
export type FallbackChoice = ProviderId | 'none';

export type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  /** What the chat shows for a user message when it differs from `content`, such as `/summarize` for its expanded request. */
  display?: string;
  context?: string;
  images?: string[];
  sourcePath?: string;
};

export type ReasoningEffort = { reasoningEffort: string; description: string };

export type ProviderModel = {
  id: string;
  model: string;
  providerID?: string;
  displayName: string;
  description?: string;
  specialty?: string;
  isDefault: boolean;
  defaultReasoningEffort: string;
  supportedReasoningEfforts: ReasoningEffort[];
  inputModalities?: string[];
  cost?: { input: number; output: number };
  context?: number;
};

export type ToolOutput = string | { text: string; imageUrl: string };
export type ToolSpec = { type: 'function'; name: string; description: string; inputSchema: unknown };

export type ProviderRunOptions = {
  executable: string;
  cwd: string;
  model: string;
  effort: string;
  instructions: string;
  text: string;
  images: string[];
  tools: ToolSpec[];
  web: boolean;
  /** What the user wrote in this chat. A web page may be opened only when its address stands here. */
  typed?: string[];
  requireWeb?: boolean;
  /**
   * Set for a chat turn whose session may serve the follow-up. `text` and
   * `images` are what a kept session still needs; the replayed chat in the
   * fields above is for a fresh session. A provider without support ignores it.
   */
  chat?: {
    /** From the previous turn's result; absent when there is no previous turn to continue. */
    token?: string;
    /** The instructions that stay the same from turn to turn. */
    instructions: string;
    text: string;
    images: string[];
  };
  maxOutputTokens?: number;
  signal: AbortSignal;
  onText: (delta: string) => void;
  onActivity: (text: string) => void;
  /** The signal ends this one call when the provider gives up on it while the turn goes on. */
  tool: (name: string, args: unknown, signal?: AbortSignal) => Promise<ToolOutput>;
};

export type ProviderRunResult = { text: string; sources: { url: string; title: string }[]; /** Continues this session on the next turn of the same chat. */ session?: string; /** Absent when the provider does not report them. */ tokens?: ReplyTokens; /** True when the turn continued the previous turn's session. */ continued?: boolean };

/** Text that follows a tool call or a new message starts a new paragraph instead of continuing the last word. */
export function nextParagraph(text: string, delta: string): string {
  return text.trim() && !/\n\s*$/.test(text) && !/^\s*\n/.test(delta) ? '\n\n' + delta : delta;
}

export interface ProviderBridge {
  readonly id: ProviderId;
  connect(executable: string, cwd: string, web: boolean, tools?: ToolSpec[]): Promise<void>;
  resolveModel(preferred: string): ProviderModel | undefined;
  run(options: ProviderRunOptions): Promise<ProviderRunResult>;
  signIn(open: (url: string) => void, complete: () => void): Promise<void>;
  readUsage(timeout?: number): Promise<UsageSnapshot | null>;
  hold(): () => Promise<void>;
  disconnect(status?: string, keepStartup?: boolean): void;
  models: ProviderModel[];
  /**
   * The models OWLA may choose on its own: the catalogue minus models the
   * provider has refused for this workspace (OpenCode blocks models hosted
   * outside the workspace's allowed privacy regions). A model the user picks
   * by name is resolved against the full catalogue instead.
   */
  readonly selectableModels: ProviderModel[];
  usage: UsageSnapshot | null;
  usageUpdatedAt: number;
  usageError: string;
  accountType: string | undefined;
  plan: string;
  version: string;
  status: string;
  executable: string;
  onStatus: (status: string) => void;
  onUsage: () => void;
  readonly ready: boolean;
  /** True while the provider's own process is running in the background. */
  readonly running: boolean;
  readonly needsSignIn: boolean;
  readonly signInPending: boolean;
}

export const PROVIDER_NAMES: Record<ProviderId, string> = {
  codex: 'Codex',
  opencode: 'OpenCode',
  claude: 'Claude Code',
  hermes: 'Hermes Agent',
  gemini: 'Gemini',
  siri: 'Siri AI',
};

/** Providers whose connection stays in OWLA but is no longer updated, not even for security. */
export const LEGACY_PROVIDERS: ReadonlySet<ProviderId> = new Set<ProviderId>(['hermes']);

/** The provider's name where the user chooses one. */
export function providerChoiceName(provider: ProviderId): string {
  return PROVIDER_NAMES[provider] + (LEGACY_PROVIDERS.has(provider) ? ' (legacy)' : '');
}

/** Shown in the Hermes tab and, to people who use Hermes, in the welcome dialog. */
export const HERMES_LEGACY_WARNING = 'After OWLA 5.0, OWLA’s connection to Hermes Agent gets no more updates, not even security fixes. It keeps working for now, but security holes found later will stay open and a new Hermes version can break it. OWLA gives Hermes your note content and, while connected, keeps a copy of its .env file, which can contain API keys. Consider switching to another provider, then disconnect Hermes to delete that copy.';

/** The name a tool carries inside the assistant's instruction text. */
export function toolName(provider: ProviderId, base: string): string {
  if (provider === 'opencode') return 'owla_' + base;
  // Claude Code and Hermes Agent expose OWLA's tools through an MCP server named `owla`.
  if (provider === 'claude' || provider === 'hermes') return 'mcp__owla__' + base;
  return base;
}

const OWLA_TOOL_NAMES = [
  'read_reference', 'read_pdf', 'propose_pdf_annotation', 'read_note', 'search_vault',
  'propose_edit', 'propose_note', 'propose_deletion', 'read_attachment',
  'list_vault_paths', 'propose_organization', 'query_vault_graph', 'propose_properties', 'propose_outline',
  'export_pdf', 'propose_page_breaks', 'search_images', 'propose_image',
  'read_canvas', 'propose_canvas', 'read_base', 'propose_base', 'read_excalidraw', 'propose_excalidraw',
  'ask_user_questions',
];

/**
 * Rewrites the tool names in the instruction text so the assistant calls the
 * names the active provider actually exposes.
 */
export function prefixToolNames(text: string, provider: ProviderId): string {
  // Codex and Siri AI receive OWLA's tools under their own names. Gemini's
  // Antigravity names MCP tools itself (mcp_owla_<name> or call_mcp_tool), so
  // its instructions keep the plain names and the prompt names the server.
  if (provider === 'codex' || provider === 'siri' || provider === 'gemini') return text;
  let result = text;
  for (const name of OWLA_TOOL_NAMES) {
    result = result.replace(new RegExp('(?<![A-Za-z0-9_])' + name + '(?![A-Za-z0-9_])', 'g'), toolName(provider, name));
  }
  return result;
}

/**
 * A turn that failed after streaming only the provider's own error as reply
 * text (Hermes reports a refused key or a 429 that way). Nothing usable was
 * produced, so Automatic selection may retry it like a failure without text.
 */
export class StreamedFailure extends Error {
  readonly streamedFailure = true;
}
/** True for a StreamedFailure, also across module copies. */
export function isStreamedFailure(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as { streamedFailure?: unknown }).streamedFailure === true;
}

/** A turn OWLA itself ended because the provider went outside what OWLA allows. It is never sent again by itself. */
export class TurnRefused extends Error {}

/** How long after Stop the agent may still take to end the stopped reply. */
export const STOP_WAIT_MS=10_000;
/**
 * The prompt of a stopped reply that a Gemini or Hermes process has not ended yet. Until then it can
 * still call tools, and its calls look the same as the next reply's, so the next reply waits for it.
 */
export class StoppedPrompt{
  private readonly at=Date.now();
  private readonly ended:Promise<boolean>;
  constructor(prompt:Promise<unknown>){this.ended=prompt.then(()=>true,()=>true);}
  /** False when the agent did not end the prompt in time. */
  async end(signal:AbortSignal,ms:number):Promise<boolean>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    const late=new Promise<boolean>(resolve=>{timer=setTimeout(()=>resolve(false),Math.max(0,this.at+ms-Date.now()));});
    try{return await waitForTurn(Promise.race([this.ended,late]),signal);}
    finally{clearTimeout(timer);}
  }
}
/**
 * Waits for work that this turn needs but does not own, such as a shared
 * startup or a request to a provider that stopped answering. Stop ends the
 * wait at once; the work itself may still finish for another consumer.
 */
export async function waitForTurn<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  let stop: () => void = () => {};
  const cancelled = new Promise<never>((_, reject) => {
    stop = () => reject(Error('Stopped.'));
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  });
  try { return await Promise.race([work, cancelled]); }
  finally { signal.removeEventListener('abort', stop); }
}
