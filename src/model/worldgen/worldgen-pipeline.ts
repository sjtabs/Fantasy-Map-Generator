/**
 * Custom worldgen pipeline running after physical terrain & climate halt at `"ice"`.
 */

import { Pipeline, type PipelineStep } from "@/model/pipeline";
import { CarryingCapacity } from "./carrying-capacity-generator";
import { Ecology } from "./ecology-generator";

const worldgenPipelineSteps = [
  { id: "ecology", run: () => Ecology.generate() },
  { id: "carryingCapacity", run: () => CarryingCapacity.generate() }
] as const satisfies PipelineStep<string, void>[];

export type WorldgenPipelineStepId = (typeof worldgenPipelineSteps)[number]["id"];

export const WorldgenPipeline = new Pipeline<WorldgenPipelineStepId>("Worldgen Pipeline", worldgenPipelineSteps);
