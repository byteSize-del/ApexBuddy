import { describe, expect, it } from "vitest";
import {
  CooldownLedger,
  viewerCommandCooldownKey,
  type CooldownRequest,
} from "@/lib/cooldowns";

const RULES = {
  commandMs: 10_000,
  viewerCommandMs: 30_000,
  viewerBoardMs: 20_000,
  globalMs: 5_000,
};

function reserve(
  ledger: CooldownLedger,
  overrides: Partial<CooldownRequest> = {},
): ReturnType<CooldownLedger["reserve"]> {
  return ledger.reserve({
    commandId: "cmd-1",
    viewerKey: "yt:alice",
    now: 1_000_000,
    rules: RULES,
    ...overrides,
  });
}

describe("CooldownLedger", () => {
  it("reserves all four layers on a clean request and exposes UI deadlines", () => {
    const ledger = new CooldownLedger();
    const decision = reserve(ledger);
    expect(decision.allowed).toBe(true);
    if (!decision.allowed) return;

    expect(decision.reservation).toMatchObject({
      reserved: true,
      reservedCommand: true,
      reservedGlobal: true,
      commandUntil: 1_010_000,
      globalUntil: 1_005_000,
    });
    expect(ledger.commandCooldowns).toEqual({ "cmd-1": 1_010_000 });
    expect(ledger.globalDeadline).toBe(1_005_000);
    expect(ledger.hasActive(1_000_001)).toBe(true);
    expect(ledger.hasActive(1_010_001)).toBe(false);
  });

  it("blocks each layer with a clear detail and surfaces the longest active wait", () => {
    const ledger = new CooldownLedger();
    expect(reserve(ledger).allowed).toBe(true);

    // 1s later: sound 9s, viewer+sound 29s, viewer board 19s, global 4s → viewer cooldown wins.
    const blocked = reserve(ledger, { now: 1_001_000 });
    expect(blocked.allowed).toBe(false);
    if (blocked.allowed) return;
    expect(blocked.block).toEqual({ ms: 29_000, detail: "viewer cooldown 29s" });

    // A different viewer only hits the global layer (4s left).
    const otherViewer = reserve(ledger, { commandId: "cmd-2", viewerKey: "yt:bob", now: 1_001_000 });
    expect(otherViewer.allowed).toBe(false);
    if (otherViewer.allowed) return;
    expect(otherViewer.block).toEqual({ ms: 4_000, detail: "global cooldown 4s" });

    // Same viewer on another command hits the viewer board layer (19s left); the
    // global expires first so the viewer board is the longest wait.
    const otherCommand = reserve(ledger, {
      commandId: "cmd-2",
      viewerKey: "yt:alice",
      now: 1_003_000,
      rules: { ...RULES, globalMs: 0 },
    });
    expect(otherCommand.allowed).toBe(false);
    if (otherCommand.allowed) return;
    expect(otherCommand.block).toEqual({ ms: 17_000, detail: "viewer board cooldown 17s" });

    // Sound-only cooldown: everyone is blocked on that pad.
    const soundOnly = reserve(ledger, {
      commandId: "cmd-1",
      viewerKey: "yt:bob",
      now: 1_000_500,
      rules: { ...RULES, viewerBoardMs: 0, globalMs: 0, viewerCommandMs: 0 },
    });
    expect(soundOnly.allowed).toBe(false);
    if (soundOnly.allowed) return;
    expect(soundOnly.block.detail).toBe("sound cooldown 10s");
  });

  it("rolls a failed point charge back to the previous state on every layer", () => {
    const ledger = new CooldownLedger();

    // First play at t=1_000_000 succeeds and stays.
    const first = reserve(ledger, { commandId: "cmd-1", viewerKey: "yt:alice", now: 1_000_000 });
    expect(first.allowed).toBe(true);
    // Advance past every cooldown so a second play is allowed.
    const t2 = 1_100_000;
    const second = reserve(ledger, {
      commandId: "cmd-2",
      viewerKey: "yt:alice",
      now: t2,
      rules: { commandMs: 10_000, viewerCommandMs: 30_000, viewerBoardMs: 20_000, globalMs: 5_000 },
    });
    expect(second.allowed).toBe(true);
    if (!second.allowed) return;

    // The second charge fails (or is denied) → roll back only its reservations.
    second.reservation.rollback();

    expect(ledger.commandCooldowns).toEqual({ "cmd-1": 1_010_000 });
    expect(ledger.globalDeadline).toBe(1_005_000);
    expect(ledger.hasActive(t2)).toBe(false);

    // Because the reservation was released, the viewer is NOT blocked by cmd-2's
    // viewer+sound or viewer-board layers and can immediately redeem again.
    const retry = reserve(ledger, { commandId: "cmd-2", viewerKey: "yt:alice", now: t2 + 1_000 });
    expect(retry.allowed).toBe(true);
  });

  it("rolls back to a still-active previous reservation instead of deleting it", () => {
    const ledger = new CooldownLedger();
    const base = { commandId: "cmd-1", viewerKey: "yt:alice", rules: RULES };

    // t=1_000_000 reserved and failed... then succeeded on retry at t=1_002_000.
    const failed = reserve(ledger, { ...base, now: 1_000_000 });
    expect(failed.allowed).toBe(true);
    if (failed.allowed) failed.reservation.rollback();
    expect(ledger.commandCooldowns).toEqual({});
    expect(ledger.globalDeadline).toBe(0);

    const kept = reserve(ledger, { ...base, now: 1_002_000 });
    expect(kept.allowed).toBe(true);
    if (!kept.allowed) return;
    expect(ledger.commandCooldowns).toEqual({ "cmd-1": 1_012_000 });
    expect(ledger.globalDeadline).toBe(1_007_000);

    // At t=1_032_500 every reservation from `kept` has expired (the viewer+sound layer
    // runs until 1_032_000), so the third attempt passes and then fails on points.
    // Rollback must restore `kept`'s deadlines (not delete the entries, not keep third's).
    const third = reserve(ledger, { ...base, now: 1_032_500 });
    expect(third.allowed).toBe(true);
    if (!third.allowed) return;
    expect(ledger.commandCooldowns).toEqual({ "cmd-1": 1_042_500 });
    expect(ledger.globalDeadline).toBe(1_037_500);

    third.reservation.rollback();
    expect(ledger.commandCooldowns).toEqual({ "cmd-1": 1_012_000 });
    expect(ledger.globalDeadline).toBe(1_007_000);

    // Previous viewer layers are restored to `kept`'s timestamps (1_002_000), which have
    // already expired — so unlike an unrestored rollback (blocked 30s by 1_032_500), the
    // viewer can immediately retry.
    const retry = reserve(ledger, { ...base, now: 1_033_000 });
    expect(retry.allowed).toBe(true);
  });

  it("never clobbers a newer reservation when an older attempt rolls back late", () => {
    const ledger = new CooldownLedger();
    // Request A reserves at t=1_000_000 and hangs on the network longer than every cooldown.
    const a = reserve(ledger, { commandId: "cmd-1", viewerKey: "yt:alice", now: 1_000_000 });
    expect(a.allowed).toBe(true);

    // At t=1_031_000 all four layers from A have expired, so B is allowed and reserves them.
    const b = reserve(ledger, { commandId: "cmd-1", viewerKey: "yt:alice", now: 1_031_000 });
    expect(b.allowed).toBe(true);
    if (!b.allowed) return;
    expect(ledger.commandCooldowns).toEqual({ "cmd-1": 1_041_000 });
    expect(ledger.globalDeadline).toBe(1_036_000);

    // A finally fails and rolls back — it must leave B's reservations untouched.
    if (a.allowed) a.reservation.rollback();
    expect(ledger.commandCooldowns).toEqual({ "cmd-1": 1_041_000 });
    expect(ledger.globalDeadline).toBe(1_036_000);

    // The viewer+sound reservation from B is intact too (30s from 1_031_000).
    const blocked = reserve(ledger, { commandId: "cmd-1", viewerKey: "yt:alice", now: 1_031_500 });
    expect(blocked.allowed).toBe(false);
    if (blocked.allowed) return;
    expect(blocked.block).toEqual({ ms: 29_500, detail: "viewer cooldown 30s" });
  });

  it("skips viewer layers for manual plays and reserves nothing with zero rules", () => {
    const ledger = new CooldownLedger();
    const zero = { commandMs: 0, viewerCommandMs: 0, viewerBoardMs: 0, globalMs: 0 };
    const manual = reserve(ledger, { viewerKey: null, rules: zero });
    expect(manual.allowed).toBe(true);
    if (!manual.allowed) return;
    expect(manual.reservation.reserved).toBe(false);
    expect(manual.reservation.commandUntil).toBeNull();
    expect(manual.reservation.globalUntil).toBeNull();
    expect(ledger.commandCooldowns).toEqual({});
    expect(ledger.globalDeadline).toBe(0);
    expect(ledger.hasActive(1_000_001)).toBe(false);

    // Manual plays with non-zero rules skip the viewer layers but still apply global/sound.
    const manualWithRules = reserve(ledger, { viewerKey: null, now: 1_000_000 });
    expect(manualWithRules.allowed).toBe(true);
    if (!manualWithRules.allowed) return;
    expect(manualWithRules.reservation.reservedCommand).toBe(true);
    // A chat viewer with a null viewer key would still be blocked by global/sound only.
    expect(reserve(ledger, { commandId: "cmd-2", viewerKey: null, now: 1_000_500 }).allowed).toBe(false);
  });

  it("forgets a deleted command's sound and per-viewer cooldown entries", () => {
    const ledger = new CooldownLedger();
    expect(reserve(ledger, { commandId: "cmd-1", viewerKey: "yt:alice", now: 1_000_000 }).allowed).toBe(true);
    expect(viewerCommandCooldownKey("yt:alice", "cmd-1")).toBe("yt:alice\u0000cmd-1");

    ledger.forgetCommand("cmd-1");
    expect(ledger.commandCooldowns).toEqual({});

    // Deleting the pad also drops its per-viewer entry, so a re-created pad with the
    // same id would not inherit the old viewer cooldown; the viewer board layer stays.
    const recreated = reserve(ledger, {
      commandId: "cmd-1",
      viewerKey: "yt:alice",
      now: 1_001_000,
      rules: { commandMs: 0, viewerCommandMs: 30_000, viewerBoardMs: 0, globalMs: 0 },
    });
    expect(recreated.allowed).toBe(true);
  });
});
