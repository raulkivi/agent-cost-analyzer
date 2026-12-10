// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ProjectsState, RepositoryList } from "@agent-cost-analyzer/domain";
import { ProjectsFileRejectedError, type ProjectCatalog } from "../../cost-attribution/project-catalog.js";
import { BadRequestError } from "../api-errors.js";

// Phase 15 step 15.3: the projects file and the repository list. Optional:
// a product without them (the extension, until step 15.14) answers 404.
export interface ApiProjects {
  catalog: Pick<ProjectCatalog, "load" | "save">;
  repositories: { getRepositoryList(): Promise<RepositoryList> };
}

export const PROJECTS_UNAVAILABLE_MESSAGE = "Projects are not available in this product.";

// The projects feature (Ledger v2 task 6.1b). ApiService builds this router
// only when it has projects, and answers 404 otherwise.
export class ProjectsRouter {
  constructor(private readonly projects: ApiProjects) {}

  async getProjects(): Promise<ProjectsState> {
    return this.projects.catalog.load();
  }

  // Strict: a file with any problem is rejected whole and nothing is
  // written; the problems go back beside the error for inline display.
  async saveProjects(candidate: unknown): Promise<ProjectsState> {
    try {
      return this.projects.catalog.save(candidate);
    } catch (error) {
      if (error instanceof ProjectsFileRejectedError) {
        throw new BadRequestError(error.message, { problems: error.problems });
      }
      throw error;
    }
  }

  async getRepositoryList(): Promise<RepositoryList> {
    return this.projects.repositories.getRepositoryList();
  }
}
