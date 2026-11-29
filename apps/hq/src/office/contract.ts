// Contract between the React app and the Phaser office. The office knows nothing about the engine:
// it only receives visual intents derived from real engine state and reports user interactions back.

export type AgentState =
  | 'idle' | 'working' | 'thinking' | 'collaborating' | 'waiting' | 'needs_approval' | 'completed' | 'error';

/** Scene mood. "stopped" = kill switch active. "replay" overlays any mode while a Replay is playing. */
export type OfficeMode = 'working' | 'sandbox' | 'rest' | 'stopped';

export type BubbleIcon =
  | 'think' | 'code' | 'linear' | 'calendar' | 'figma' | 'doc' | 'search' | 'delegate'
  | 'wait' | 'alert' | 'check' | 'zzz' | 'approval' | 'chat' | 'meeting' | 'tool';

export interface AvatarSpec {
  body?: 'blue' | 'teal' | 'lilac' | 'navy' | 'coral';
  head?: 'none' | 'headset' | 'cap' | 'beanie' | 'captain-hat' | 'goggles-up';
  eyes?: 'none' | 'glasses' | 'round-glasses' | 'goggles' | 'visor';
  fin?: 'none' | 'mug' | 'clipboard' | 'laptop' | 'book';
}

export interface OfficeAgent {
  id: string;
  name: string;              // display name
  state: AgentState;         // real engine state
  detail?: string | null;    // e.g. tool in use ("Linear:list_issues", "core:write_document")
  enabled: boolean;          // disabled agents stay at their desk, greyed/asleep
  pendingApprovals: number;  // open decisions created by this agent
  collaboratingWith?: string | null; // other agent id, only when a real delegation is happening
  avatar: AvatarSpec;
  color: string;             // accent for name tag / selection ring
  isOrchestrator?: boolean;  // sits at the ops center
}

export interface OfficeOptions {
  onSelectAgent: (agentId: string | null) => void;
  /** Interactive objects in the room that open app windows. */
  onOpen: (target: 'inbox' | 'knowledge' | 'activity' | 'tasks' | 'usage') => void;
  reducedMotion?: boolean;
}

export interface OfficeHandle {
  setAgents(agents: OfficeAgent[]): void;
  setMode(mode: OfficeMode, opts?: { replay?: boolean }): void;
  setSelected(agentId: string | null): void;
  /** Show a short bubble over an agent (e.g. when a real event arrives). */
  bubble(agentId: string, icon: BubbleIcon, text?: string): void;
  /** Visualize a real delegation: both whales meet in the meeting room for durationMs. */
  collaborate(fromId: string, toId: string, durationMs?: number): void;
  setReducedMotion(on: boolean): void;
  /** Sprite Lab: compare whale sizes 32/48/64 next to an office section (validation of the art direction). */
  showSpriteLab(on: boolean): void;
  setZoom(z: number): void;
  destroy(): void;
}

export type MountOffice = (container: HTMLElement, options: OfficeOptions) => OfficeHandle;
