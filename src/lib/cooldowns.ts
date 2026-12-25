/**
 * Four-layer cooldown ledger used by the chat trigger engine.
 *
 * Layers (a trigger only plays when all four allow it):
 *   1. sound cooldown        — everyone · this sound       (commandMs)
 *   2. viewer + sound        — one viewer · this sound     (viewerCommandMs)
 *   3. viewer board cooldown — one viewer · any sound      (viewerBoardMs)
 *   4. global cooldown       — everyone · any sound        (globalMs)
 *
 * `reserve()` checks and reserves every active layer synchronously, so two racing
 * chat messages can never both slip through while points are being charged.
 * If the charge fails or is denied, `reservation.rollback()` releases only the
 * reservations this attempt made (newer attempts are never clobbered).
 */

export interface CooldownRules {
  commandMs: number;
  viewerCommandMs: number;
  viewerBoardMs: number;
  globalMs: number;
}

export interface CooldownRequest {
  commandId: string;
  viewerKey: string | null;
  now: number;
  rules: CooldownRules;
}

export interface CooldownBlock {
  /** Remaining wait of the longest active layer, in milliseconds. */
  ms: number;
  /** Human-readable description surfaced in the live feed (e.g. "viewer cooldown 8s"). */
  detail: string;
}

export interface CooldownReservation {
  readonly commandId: string;
  readonly timestamp: number;
  readonly reservedCommand: boolean;
  readonly reservedGlobal: boolean;
  /** New `cooldownUntil` value for the command, when the sound cooldown was reserved. */
  readonly commandUntil: number | null;
  /** New global cooldown deadline, when the global cooldown was reserved. */
  readonly globalUntil: number | null;
  /** True when the sound or global UI cooldown (the ones the ticker watches) changed. */
  readonly reserved: boolean;
  rollback(): void;
}

export type CooldownDecision =
  | { allowed: true; reservation: CooldownReservation }
  | { allowed: false; block: CooldownBlock };

export function viewerCommandCooldownKey(viewerKey: string, commandId: string): string {
  return `${viewerKey}\u0000${commandId}`;
}

export class CooldownLedger {
  private readonly lastCommand = new Map<string, number>();
  private lastGlobal = 0;
  private readonly lastViewerBoard = new Map<string, number>();
  private readonly lastViewerCommand = new Map<string, number>();
  private cooldownUntil: Record<string, number> = {};
  private globalCooldownUntil = 0;

  /** Latest per-command cooldown deadlines (for UI countdowns). */
  get commandCooldowns(): Readonly<Record<string, number>> {
    return this.cooldownUntil;
  }

  /** Latest global cooldown deadline (epoch ms, 0 when none). */
  get globalDeadline(): number {
    return this.globalCooldownUntil;
  }

  /** True while any tracked cooldown is still counting down. */
  hasActive(now: number): boolean {
    if (this.globalCooldownUntil > now) return true;
    return Object.values(this.cooldownUntil).some((until) => until > now);
  }

  /** Checks all four layers; when all pass, reserves every active layer immediately. */
  reserve({ commandId, viewerKey, now, rules }: CooldownRequest): CooldownDecision {
    const commandMs = Math.max(0, rules.commandMs);
    const viewerCommandMs = Math.max(0, rules.viewerCommandMs);
    const viewerBoardMs = Math.max(0, rules.viewerBoardMs);
    const globalMs = Math.max(0, rules.globalMs);
    const viewerCommandKey = viewerKey ? viewerCommandCooldownKey(viewerKey, commandId) : null;

    const previousCommand = this.lastCommand.get(commandId);
    const previousGlobal = this.lastGlobal;
    const previousViewerBoard = viewerKey ? this.lastViewerBoard.get(viewerKey) : undefined;
    const previousViewerCommand = viewerCommandKey ? this.lastViewerCommand.get(viewerCommandKey) : undefined;

    const blocks: CooldownBlock[] = [];
    const soundRemaining = commandMs > 0 ? (previousCommand ?? 0) + commandMs - now : 0;
    if (soundRemaining > 0) {
      blocks.push({ ms: soundRemaining, detail: `sound cooldown ${Math.ceil(soundRemaining / 1000)}s` });
    }
    const viewerSoundRemaining = viewerCommandMs > 0 ? (previousViewerCommand ?? 0) + viewerCommandMs - now : 0;
    if (viewerSoundRemaining > 0) {
      blocks.push({ ms: viewerSoundRemaining, detail: `viewer cooldown ${Math.ceil(viewerSoundRemaining / 1000)}s` });
    }
    const viewerBoardRemaining = viewerBoardMs > 0 ? (previousViewerBoard ?? 0) + viewerBoardMs - now : 0;
    if (viewerBoardRemaining > 0) {
      blocks.push({
        ms: viewerBoardRemaining,
        detail: `viewer board cooldown ${Math.ceil(viewerBoardRemaining / 1000)}s`,
      });
    }
    const globalRemaining = globalMs > 0 ? previousGlobal + globalMs - now : 0;
    if (globalRemaining > 0) {
      blocks.push({ ms: globalRemaining, detail: `global cooldown ${Math.ceil(globalRemaining / 1000)}s` });
    }

    if (blocks.length > 0) {
      // Surface the longest active wait; strict > keeps the layer order above on ties.
      let longest = blocks[0];
      for (let i = 1; i < blocks.length; i += 1) {
        if (blocks[i].ms > longest.ms) longest = blocks[i];
      }
      return { allowed: false, block: longest };
    }

    let reservedCommand = false;
    let reservedGlobal = false;
    let reservedViewerCommand = false;
    let reservedViewerBoard = false;
    let commandUntil: number | null = null;
    let globalUntil: number | null = null;

    if (commandMs > 0) {
      reservedCommand = true;
      commandUntil = now + commandMs;
      this.lastCommand.set(commandId, now);
      this.cooldownUntil = { ...this.cooldownUntil, [commandId]: commandUntil };
    }
    if (globalMs > 0) {
      reservedGlobal = true;
      globalUntil = now + globalMs;
      this.lastGlobal = now;
      this.globalCooldownUntil = globalUntil;
    }
    if (viewerKey && viewerCommandKey && viewerCommandMs > 0) {
      reservedViewerCommand = true;
      this.lastViewerCommand.set(viewerCommandKey, now);
    }
    if (viewerKey && viewerBoardMs > 0) {
      reservedViewerBoard = true;
      this.lastViewerBoard.set(viewerKey, now);
    }

    const rollback = () => {
      if (reservedCommand && this.lastCommand.get(commandId) === now) {
        if (previousCommand === undefined) this.lastCommand.delete(commandId);
        else this.lastCommand.set(commandId, previousCommand);
        const next = { ...this.cooldownUntil };
        if (previousCommand !== undefined && commandMs > 0) next[commandId] = previousCommand + commandMs;
        else delete next[commandId];
        this.cooldownUntil = next;
      }
      if (reservedGlobal && this.lastGlobal === now) {
        this.lastGlobal = previousGlobal;
        this.globalCooldownUntil = previousGlobal > 0 && globalMs > 0 ? previousGlobal + globalMs : 0;
      }
      if (reservedViewerCommand && viewerCommandKey && this.lastViewerCommand.get(viewerCommandKey) === now) {
        if (previousViewerCommand === undefined) this.lastViewerCommand.delete(viewerCommandKey);
        else this.lastViewerCommand.set(viewerCommandKey, previousViewerCommand);
      }
      if (reservedViewerBoard && viewerKey && this.lastViewerBoard.get(viewerKey) === now) {
        if (previousViewerBoard === undefined) this.lastViewerBoard.delete(viewerKey);
        else this.lastViewerBoard.set(viewerKey, previousViewerBoard);
      }
    };

    return {
      allowed: true,
      reservation: {
        commandId,
        timestamp: now,
        reservedCommand,
        reservedGlobal,
        commandUntil,
        globalUntil,
        reserved: reservedCommand || reservedGlobal,
        rollback,
      },
    };
  }

  /** Drops every cooldown entry belonging to a deleted command. */
  forgetCommand(commandId: string): void {
    this.lastCommand.delete(commandId);
    if (Object.prototype.hasOwnProperty.call(this.cooldownUntil, commandId)) {
      const next = { ...this.cooldownUntil };
      delete next[commandId];
      this.cooldownUntil = next;
    }
    const suffix = `\u0000${commandId}`;
    for (const key of Array.from(this.lastViewerCommand.keys())) {
      if (key.endsWith(suffix)) this.lastViewerCommand.delete(key);
    }
  }
}
