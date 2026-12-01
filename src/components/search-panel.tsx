import { Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { groupByCategoria, useSearch } from "@/hooks/use-search";
import { categoryLabel } from "@/lib/categories";
import { normalizeSearchText } from "@/lib/db/corpus/search-text";
import { isLanguage } from "@/lib/db/types";
import { questionNumber } from "@/lib/quiz-data";
import { cn } from "@/lib/utils";

const SNIPPET_LENGTH = 220;

const queryTerms = (query: string): string[] =>
  normalizeSearchText(query)
    .split(" ")
    .filter((term) => term.length > 0);

const buildSnippet = (text: string, terms: readonly string[]): string => {
  const collapsed = text.replaceAll(/\s+/gu, " ").trim();
  if (collapsed.length <= SNIPPET_LENGTH || terms.length === 0) {
    return collapsed;
  }
  const words = collapsed.split(" ");
  const matchIndex = words.findIndex((word) => {
    const normalized = normalizeSearchText(word);
    return terms.some((term) => normalized.includes(term));
  });
  if (matchIndex === -1) {
    return `${collapsed.slice(0, SNIPPET_LENGTH).trimEnd()}…`;
  }
  let charIndex = 0;
  for (let index = 0; index < matchIndex; index += 1) {
    charIndex += (words[index]?.length ?? 0) + 1;
  }
  const start = Math.max(0, charIndex - Math.floor(SNIPPET_LENGTH / 3));
  const end = Math.min(collapsed.length, start + SNIPPET_LENGTH);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < collapsed.length ? "…" : "";
  return `${prefix}${collapsed.slice(start, end).trim()}${suffix}`;
};

const HighlightedText = ({
  text,
  terms,
}: {
  text: string;
  terms: readonly string[];
}) => {
  if (terms.length === 0) {
    return text;
  }
  return (
    <>
      {text.split(/(?<separator>\s+)/u).map((part, index) => {
        if (part.trim().length === 0) {
          return <span key={index}>{part}</span>;
        }
        const normalized = normalizeSearchText(part);
        if (!terms.some((term) => normalized.includes(term))) {
          return <span key={index}>{part}</span>;
        }
        return (
          <mark
            key={index}
            className="bg-accent text-accent-foreground rounded-sm px-0.5"
          >
            {part}
          </mark>
        );
      })}
    </>
  );
};

export const SearchPanel = () => {
  const { t, i18n } = useTranslation();
  const inputId = useId();
  const [query, setQuery] = useState("");
  const lang = isLanguage(i18n.language) ? i18n.language : "ro";
  const { results, isPending } = useSearch(query, lang);
  const trimmedQuery = query.trim();
  const hasQuery = trimmedQuery.length > 0;
  const terms = queryTerms(query);
  const groups = groupByCategoria(results);
  const showNoResults = hasQuery && !isPending && results.length === 0;

  let statusText = "";
  if (hasQuery) {
    statusText = isPending
      ? t("search.pending")
      : t("search.results", { count: results.length });
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">
          {t("search.title")}
        </h1>
        <p className="text-muted-foreground text-sm">{t("search.subtitle")}</p>
      </header>

      <div className="space-y-2">
        <Label htmlFor={inputId} className="sr-only">
          {t("search.label")}
        </Label>
        <div className="relative">
          <Search
            aria-hidden="true"
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
          />
          <Input
            id={inputId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("search.placeholder")}
            autoComplete="off"
            spellCheck={false}
            className="h-11 min-h-11 pl-9 text-base"
          />
        </div>
        <output
          aria-live="polite"
          aria-atomic="true"
          className={cn(
            "text-muted-foreground block text-sm",
            !hasQuery && "sr-only"
          )}
        >
          {statusText}
        </output>
      </div>

      {hasQuery ? null : (
        <p className="border-border bg-muted/40 text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
          {t("search.hint")}
        </p>
      )}

      {showNoResults ? (
        <p className="border-border bg-muted/40 text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
          {t("search.noResults", { query: trimmedQuery })}
        </p>
      ) : null}

      {hasQuery && groups.length > 0 ? (
        <div className="space-y-6" aria-busy={isPending}>
          {groups.map((group) => {
            const headingId = `${inputId}-${group.categoria}`;
            return (
              <section
                key={group.categoria}
                aria-labelledby={headingId}
                className="space-y-2"
              >
                <h2
                  id={headingId}
                  className="text-muted-foreground text-xs font-semibold tracking-wide uppercase"
                >
                  {categoryLabel(group.categoria)}
                </h2>
                <ul className="space-y-2">
                  {group.results.map((result) => (
                    <li key={`${result.source}:${result.id}`}>
                      <Link
                        to="/categoria/$categoria/$nr"
                        params={{
                          categoria: result.categoria,
                          nr: String(questionNumber(result)),
                        }}
                        preload={false}
                        className={cn(
                          "border-border bg-card hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 flex min-h-11 flex-col justify-center gap-1 rounded-lg border px-3 py-2 text-sm leading-snug transition-colors focus-visible:ring-3 focus-visible:outline-none"
                        )}
                      >
                        <span>
                          <HighlightedText
                            text={buildSnippet(result.text, terms)}
                            terms={terms}
                          />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};
