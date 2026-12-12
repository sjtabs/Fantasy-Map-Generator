// Generic ordered-steps runner

import { log } from "@/utils/logger";
import { takeReports } from "@/utils/notices";
import { errorText } from "@/utils/string-utils";

export interface PipelineStep<Id extends string = string, TContext = void> {
  id: Id;
  run: (context: TContext) => unknown;
}

export interface PipelineRunOptions<Id extends string = string> {
  stopAt?: Id;
}

export class Pipeline<Id extends string = string, TContext = void> {
  private readonly name: string;
  private readonly steps: readonly PipelineStep<Id, TContext>[];

  constructor(name: string, steps: readonly PipelineStep<Id, TContext>[]) {
    this.name = name;
    this.steps = steps;
  }

  /** Step identifiers in execution order */
  get stepIds(): readonly Id[] {
    return this.steps.map(step => step.id);
  }

  /** Run pipeline steps in order, optionally halting right after `stopAt` */
  async run(context: TContext, runOptions?: PipelineRunOptions<Id>): Promise<void> {
    const stopAt = runOptions?.stopAt;
    if (stopAt !== undefined && !this.steps.some(step => step.id === stopAt)) {
      throw new Error(`${this.name}: unknown stopAt step "${stopAt}"`);
    }

    log.group(this.name);
    log.time(this.name);
    const start = performance.now();
    takeReports(); // a run reports only its own messages

    try {
      for (const step of this.steps) {
        log.time(step.id);
        const stepStart = performance.now();
        try {
          await step.run(context);
        } catch (error) {
          const reason = errorText(error);
          throw new Error(`${this.name} failed at step "${step.id}": ${reason}`, { cause: error });
        } finally {
          log.timeEnd(step.id);
          performance.measure(step.id, { start: stepStart, detail: this.name });
        }

        if (step.id === stopAt) break;
      }
    } finally {
      log.timeEnd(this.name);
      performance.measure(this.name, { start });
      log.groupEnd();
    }
  }
}
