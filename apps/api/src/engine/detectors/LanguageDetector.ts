import type { AnalysisContext, IDetector, LanguageResult } from "../types.js";

export class LanguageDetector implements IDetector<LanguageResult> {
  readonly name = "LanguageDetector";

  async detect(context: AnalysisContext): Promise<LanguageResult> {
    const counts = new Map<string, number>();

    const addLanguage = (lang: string, points = 1) => {
      counts.set(lang, (counts.get(lang) ?? 0) + points);
    };

    if (context.metadata?.language) {
      addLanguage(context.metadata.language, 5);
    }

    for (const file of context.blobPaths) {
      const filename = file.split("/").pop() ?? file;
      const lowerFilename = filename.toLowerCase();

      if (/\.(ts|tsx)$/i.test(filename)) {
        addLanguage("TypeScript", 2);
      } else if (/\.(js|jsx|mjs|cjs)$/i.test(filename)) {
        addLanguage("JavaScript", 2);
      } else if (/\.py$/i.test(filename)) {
        addLanguage("Python", 2);
      } else if (/\.java$/i.test(filename) || lowerFilename === "pom.xml") {
        addLanguage("Java", 2);
      } else if (/\.go$/i.test(filename) || lowerFilename === "go.mod") {
        addLanguage("Go", 2);
      } else if (/\.(cpp|hpp|cxx|cc)$/i.test(filename) || lowerFilename === "cmakelists.txt") {
        addLanguage("C++", 2);
      } else if (/\.rs$/i.test(filename) || lowerFilename === "cargo.toml") {
        addLanguage("Rust", 2);
      } else if (/\.cs$/i.test(filename) || /\.csproj$/i.test(filename)) {
        addLanguage("C#", 2);
      } else if (/\.php$/i.test(filename) || lowerFilename === "composer.json") {
        addLanguage("PHP", 2);
      } else if (/\.rb$/i.test(filename) || lowerFilename === "gemfile") {
        addLanguage("Ruby", 2);
      } else if (/\.(sh|bash|zsh)$/i.test(filename)) {
        addLanguage("Shell", 1);
      }
    }

    const sortedLanguages = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([lang]) => lang);

    return {
      languages: sortedLanguages,
    };
  }
}
