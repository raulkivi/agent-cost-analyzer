// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { afterEach, describe, expect, it } from "vitest";
import { PROMPT_CATEGORIES } from "./prompt-categories.js";
import { readPromptColorVars } from "./prompt-color-vars.js";

describe("readPromptColorVars", () => {
  afterEach(() => {
    for (const { token } of PROMPT_CATEGORIES) document.documentElement.style.removeProperty(token);
  });

  it("returns only the category tokens the document declares", () => {
    document.documentElement.style.setProperty("--color-prompt-skills", " #123456 ");

    expect(readPromptColorVars(document.documentElement)).toEqual({ "--color-prompt-skills": "#123456" });
  });

  it("returns nothing where no token is declared, such as the VS Code webview", () => {
    expect(readPromptColorVars(document.documentElement)).toEqual({});
  });
});
