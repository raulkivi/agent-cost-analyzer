// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { ProjectsState, RepositoryList } from "@agent-cost-analyzer/domain";
import { ProjectsFileRejectedError } from "../../cost-attribution/project-catalog.js";
import { BadRequestError } from "../api-errors.js";
import { PROJECTS_UNAVAILABLE_MESSAGE, ProjectsRouter, type ApiProjects } from "./projects-router.js";

// Ledger v2 task 6.1b: the projects router against a fake catalog only. The
// 404 for a product without projects is ApiService's requireFeature.

const state = { projects: [] } as unknown as ProjectsState;
const repositories = { repositories: [] } as unknown as RepositoryList;

function fake(save: ApiProjects["catalog"]["save"] = () => state): ApiProjects {
  return { catalog: { load: () => state, save }, repositories: { getRepositoryList: async () => repositories } };
}

describe("ProjectsRouter", () => {
  it("loads the projects file", async () => {
    expect(await new ProjectsRouter(fake()).getProjects()).toBe(state);
  });

  it("lists the repositories", async () => {
    expect(await new ProjectsRouter(fake()).getRepositoryList()).toBe(repositories);
  });

  it("saves a candidate and returns the saved state", async () => {
    const seen: unknown[] = [];
    const router = new ProjectsRouter(fake((candidate) => (seen.push(candidate), state)));
    expect(await router.saveProjects({ a: 1 })).toBe(state);
    expect(seen).toEqual([{ a: 1 }]);
  });

  it("answers 400 with the problems beside the error for a rejected file", async () => {
    const problems = [{ path: "projects[0]", message: "bad" }];
    const router = new ProjectsRouter(
      fake(() => {
        throw new ProjectsFileRejectedError(problems as never);
      }),
    );
    const error = await router.saveProjects({}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestError);
    expect((error as BadRequestError).details).toEqual({ problems });
  });

  it("lets any other save failure through unchanged", async () => {
    const boom = new Error("disk full");
    const router = new ProjectsRouter(
      fake(() => {
        throw boom;
      }),
    );
    await expect(router.saveProjects({})).rejects.toBe(boom);
  });

  it("words the unavailable message", () => {
    expect(PROJECTS_UNAVAILABLE_MESSAGE).toBe("Projects are not available in this product.");
  });
});
