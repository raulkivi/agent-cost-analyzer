// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Turn } from "@agent-cost-analyzer/domain";
import { ReplayTurnNote as TurnNote } from "../../components/replay/ReplayTurnNote.js";
import type { ReplayController } from "./use-replay.js";

// Under the selected turn's explanation (the session pane's `turnNote`
// slot): the turn on the replay model, beside what it measured. Nothing
// while no replay is ready.
export function ReplayTurnNote({ turn, replay }: { turn: Turn; replay: ReplayController }) {
  return replay.ready ? <TurnNote turn={turn} replay={replay.ready} /> : null;
}
