// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import {
  CHANNEL,
  channelLabel,
  modelRetirementOn,
  sumTokenCounts,
  type Harness,
  type ModelPrice,
  type ModelRetirement,
  type ScenarioScript,
  type Session,
  type VendorComparison,
  type VendorComparisonEntry,
  type VendorProfile,
  type VendorProfileSummary,
} from "@agent-cost-analyzer/domain";
import { NoCheaperModelError, simulateScenario } from "./simulate-scenario.js";

export class ScenarioNotFoundError extends Error {
  constructor(id: string) {
    super(`Unknown learn scenario id "${id}"`);
    this.name = "ScenarioNotFoundError";
  }
}

export class UnknownModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnknownModelError";
  }
}

const LEARN_PRICE_CHANNEL = CHANNEL.githubCopilot;
const NOT_SIMULATED = "Not simulated: caching behavior isn't documented";
const TOTAL_UNKNOWN = "At least one turn's cost is unknown for this vendor.";
const DEFAULT_VENDOR_ID = "anthropic";
// D3's fallback when the user has no Analyze usage to pick from.
const DEFAULT_MODEL_ID = "claude-sonnet-5.5";

// A model's own caching kind overrides its vendor's default (e.g. GPT-5.6+).
const isSimulated = (profile: VendorProfile, model: ModelPrice): boolean =>
  (model.cachingKind ?? profile.caching).kind !== "unknown";

// The ApiService's view of the simulator (step 13.6): scripts and vendor
// profiles are loaded once by the composition root and injected, so this
// never touches the filesystem (DIP).
export class LearnSimulationService {
  constructor(
    private readonly scripts: ScenarioScript[],
    private readonly profiles: VendorProfile[],
    private readonly harness: Harness,
    // Today, for the cut-off of a retired model; injected so this stays testable.
    private readonly now: () => Date = () => new Date(),
  ) {}

  // Learn prices every model from GitHub's Copilot table (the profiles take
  // their tiers from the github-copilot price book), so a model Copilot has
  // retired stops being offered on every harness.
  private retirementOf(model: ModelPrice): ModelRetirement | undefined {
    return modelRetirementOn(model, LEARN_PRICE_CHANNEL, this.now().toISOString().slice(0, 10));
  }

  private retiredReason(model: ModelPrice, retirement: ModelRetirement): string {
    return `${model.displayName} was retired from ${channelLabel(retirement.channel)} on ${retirement.retiredOn}, so Learn no longer offers it.`;
  }

  getScenario(id: string, modelId?: string): Session {
    const script = this.findScript(id);
    const { profile, model } = this.resolveModel(
      modelId ?? this.defaultModelId(),
    );
    const retirement = this.retirementOf(model);
    if (retirement !== undefined) {
      throw new UnknownModelError(this.retiredReason(model, retirement));
    }
    if (!isSimulated(profile, model)) {
      throw new UnknownModelError(`${model.displayName}: ${NOT_SIMULATED}`);
    }
    return simulateScenario(script, {
      profile,
      modelId: model.modelId,
      harness: this.harness,
    });
  }

  // Every scenario that applies to this harness, on the default model.
  listScenarios(): Session[] {
    return this.scripts
      .filter((script) => script.harnesses.includes(this.harness))
      .map((script) => this.getScenario(script.id));
  }

  compareScenario(id: string, modelIds?: string[]): VendorComparison {
    const script = this.findScript(id);
    const ids =
      modelIds ?? this.simulatedProfiles().map((p) => p.defaultModelId);
    const entries = ids.map((modelId) => this.compareOne(script, modelId));
    return { scenarioId: id, entries };
  }

  listVendorProfiles(): VendorProfileSummary[] {
    return this.profiles.map((profile) => ({
      vendorId: profile.vendorId,
      displayName: profile.displayName,
      defaultModelId: profile.defaultModelId,
      models: profile.models.map((model) => ({
        modelId: model.modelId,
        displayName: model.displayName,
        ...(isSimulated(profile, model)
          ? { simulated: true }
          : { simulated: false, reason: NOT_SIMULATED }),
        ...this.retirementsInEffect(model),
      })),
      assumptions: profile.assumptions,
      sources: profile.sources,
      // ISO dates sort lexically, so the minimum is the oldest check.
      oldestCheckedAt: profile.sources.map((s) => s.checkedAt).sort()[0] ?? "",
    }));
  }

  // Every channel's retirement already reached, for the pickers to filter on.
  private retirementsInEffect(model: ModelPrice): { retirements?: { channel: string; retiredOn: string }[] } {
    const today = this.now().toISOString().slice(0, 10);
    const reached = (model.retirements ?? [])
      .filter((entry) => entry.retiredOn <= today)
      .map(({ channel, retiredOn }) => ({ channel, retiredOn }));
    return reached.length === 0 ? {} : { retirements: reached };
  }

  private compareOne(
    script: ScenarioScript,
    modelId: string,
  ): VendorComparisonEntry {
    const { profile, model } = this.resolveModel(modelId);
    const base = {
      vendorId: profile.vendorId,
      modelId: model.modelId,
      displayName: model.displayName,
    };
    const retirement = this.retirementOf(model);
    if (retirement !== undefined) {
      return { ...base, simulated: false, reason: this.retiredReason(model, retirement), turns: [] };
    }
    if (!isSimulated(profile, model)) {
      return { ...base, simulated: false, reason: NOT_SIMULATED, turns: [] };
    }
    try {
      const session = simulateScenario(script, {
        profile,
        modelId,
        harness: this.harness,
      });
      return {
        ...base,
        simulated: true,
        totalAiCredits: sumTokenCounts(
          session.turns.map((t) => t.usage.costAiCredits),
          TOTAL_UNKNOWN,
        ),
        turns: session.turns.map((turn) => ({
          index: turn.index,
          cacheOutcome: turn.simulation!.cacheOutcome,
          aiCredits: turn.usage.costAiCredits,
          note: turn.simulation!.note,
          sourceIds: turn.simulation!.sourceIds,
        })),
      };
    } catch (error) {
      if (error instanceof NoCheaperModelError) {
        return {
          ...base,
          simulated: false,
          reason:
            "No cheaper model is curated for this vendor, so this scenario can't be simulated.",
          turns: [],
        };
      }
      throw error;
    }
  }

  private findScript(id: string): ScenarioScript {
    const script = this.scripts.find((s) => s.id === id);
    if (script === undefined || !script.harnesses.includes(this.harness)) {
      throw new ScenarioNotFoundError(id);
    }
    return script;
  }

  private resolveModel(modelId: string): {
    profile: VendorProfile;
    model: ModelPrice;
  } {
    for (const profile of this.profiles) {
      const model = profile.models.find((m) => m.modelId === modelId);
      if (model !== undefined) return { profile, model };
    }
    throw new UnknownModelError(`Unknown model id "${modelId}"`);
  }

  private simulatedProfiles(): VendorProfile[] {
    return this.profiles.filter(
      (p) =>
        p.caching.kind !== "unknown" || p.models.some((m) => isSimulated(p, m)),
    );
  }

  private defaultModelId(): string {
    const preferred = this.profiles
      .flatMap((p) => p.models.map((m) => ({ p, m })))
      .find(({ p, m }) => m.modelId === DEFAULT_MODEL_ID && isSimulated(p, m));
    if (preferred !== undefined) return DEFAULT_MODEL_ID;
    const vendor = this.profiles.find((p) => p.vendorId === DEFAULT_VENDOR_ID);
    return (vendor ?? this.simulatedProfiles()[0] ?? this.profiles[0]!)
      .defaultModelId;
  }
}
