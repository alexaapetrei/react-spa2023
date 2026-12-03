import { Command, Component, Router, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Search } from "@lucide/icons";
import { cn } from "cn";
import { Schema, Stream } from "effect";

import { CustomQuestions } from "@/app/queries/CustomQuestions.ts";
import { Categories, categoriesOf } from "@/app/queries/Categories.ts";
import { AppRoute } from "@/app/routes.ts";
import { I18n, currentLanguage, translate } from "@/app/services/i18n.ts";
import { Icon } from "@/app/ui/icon.ts";
import { Input } from "@/app/ui/input.ts";
import { Label } from "@/app/ui/label.ts";
import { labelOf } from "@/lib/db/categories";
import { normalizeSearchText } from "@/lib/db/corpus/search-text";
import type { StoredCategory } from "@/lib/db/categories";
import { LANGUAGES } from "@/lib/db/types";
import type { Language } from "@/lib/db/types";

import { SearchQuestions, groupByCategoria } from "./SearchQuestions.ts";
import type { SearchHit } from "./SearchQuestions.ts";

const SNIPPET_LENGTH = 220;

const SEARCH_INPUT_ID = "search-input";

const SearchRoute = AppRoute.subset(["Search"]);

const SearchPageMessage = UiSchema.TaggedEnum({
  ChangedQuery: { query: Schema.String },
  ChangedLanguage: { language: Schema.Literals(LANGUAGES) },
  ChangedCustomQuestions: {},
});

export { SearchPageMessage };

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

const highlightedParts = <Msg>(
  h: Html.H<Msg>,
  text: string,
  terms: readonly string[]
) =>
  text.split(/(?<separator>\s+)/u).map((part) => {
    if (part.trim().length === 0) {
      return h.span.children(part);
    }
    const normalized = normalizeSearchText(part);
    if (!terms.some((term) => normalized.includes(term))) {
      return h.span.children(part);
    }
    return h.mark
      .class("bg-accent text-accent-foreground rounded-sm px-0.5")
      .children(part);
  });

const ResultLink = <Msg>(
  h: Html.H<Msg>,
  options: {
    readonly result: SearchHit;
    readonly terms: readonly string[];
  }
) => {
  const { result, terms } = options;
  return h.li.key(`${result.source}:${result.id}`).children(
    h.a
      .attr(
        "href",
        AppRoute.Categoria.href({
          params: {
            categoria: result.categoria,
            nr: String(result.number),
          },
        })
      )
      .class(
        "border-border bg-card hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 flex min-h-11 flex-col justify-center gap-1 rounded-lg border px-3 py-2 text-sm leading-snug transition-colors focus-visible:ring-3 focus-visible:outline-none"
      )
      .children(
        h.span.children(
          ...highlightedParts(h, buildSnippet(result.text, terms), terms)
        )
      )
  );
};

const Groups = <Msg>(
  h: Html.H<Msg>,
  options: {
    readonly groups: ReturnType<typeof groupByCategoria>;
    readonly terms: readonly string[];
    readonly pending: boolean;
    readonly categories: readonly StoredCategory[];
    readonly language: Language;
  }
) =>
  h.div
    .class("space-y-6")
    .attr("aria-busy", options.pending ? "true" : "false")
    .children(
      ...options.groups.map((group) =>
        h.section
          .key(group.categoria)
          .attr("aria-labelledby", `search-group-${group.categoria}`)
          .class("space-y-2")
          .children(
            h.h2
              .attr("id", `search-group-${group.categoria}`)
              .class(
                "text-muted-foreground text-xs font-semibold tracking-wide uppercase"
              )
              .children(
                labelOf(
                  options.categories,
                  group.categoria,
                  options.language
                )
              ),
            h.ul
              .class("space-y-2")
              .children(
                ...group.results.map((result) =>
                  ResultLink(h, { result, terms: options.terms })
                )
              )
          )
      )
    );

const SearchPageNoDeps = Html.component({
  name: "SearchPage",
  props: Schema.Struct({ route: SearchRoute }),
  model: Schema.Struct({
    language: Schema.Literals(LANGUAGES),
    query: Schema.String,
    revision: Schema.Number,
  }),
  message: SearchPageMessage,
  queries: {
    search: {
      query: SearchQuestions,
      restore: false,
      debounce: "250 millis",
      args: ({ model }) => {
        const query = model.query.trim();
        return query.length === 0
          ? undefined
          : { query, language: model.language, revision: model.revision };
      },
    },
    customQuestions: {
      query: CustomQuestions,
      args: () => ({}),
      onChange: (result) =>
        result._tag === "Success"
          ? SearchPageMessage.ChangedCustomQuestions()
          : undefined,
    },
    categories: {
      query: Categories,
      args: () => ({}),
    },
  },
}).make({
  init: ($) => ({
    language: currentLanguage(),
    query: $.props.route.search.q ?? "",
    revision: 0,
  }),
  update: ($, message) =>
    SearchPageMessage.match(message, {
      ChangedQuery: ({ query }) =>
        $.evolve({ query }).run(
          Router.patchSearch(AppRoute, $.props.route, {
            q: query.length === 0 ? undefined : query,
          }).pipe(Command.asNoop)
        ),
      ChangedLanguage: ({ language }) => $.evolve({ language }),
      ChangedCustomQuestions: () =>
        $.evolve({ revision: (revision) => revision + 1 }),
    }),
  subscriptions: () => [
    Subscription.make(
      "language",
      Stream.fromEffect(I18n).pipe(
        Stream.flatMap((i18n) => i18n.language),
        Stream.map((language) =>
          SearchPageMessage.ChangedLanguage({ language })
        )
      )
    ),
  ],
  view: (h, model) => {
    const { language, query } = model;
    const trimmedQuery = query.trim();
    const hasQuery = trimmedQuery.length > 0;
    const terms = queryTerms(query);
    const result = h.queries.search;
    const failed = result._tag === "Failure";
    const pending =
      hasQuery &&
      (result._tag === "Initial" ||
        (result._tag === "Success" && result.waiting));
    const results = result._tag === "Success" ? result.value : [];
    const groups = hasQuery ? groupByCategoria(results) : [];
    const showNoResults =
      hasQuery && !(pending || failed) && results.length === 0;

    let statusText = "";
    if (hasQuery && !failed) {
      statusText = pending
        ? translate(language, "search.pending")
        : translate(language, "search.results", { count: results.length });
    }

    return h.div.class("mx-auto flex w-full max-w-2xl flex-col gap-6").children(
      h.header
        .class("space-y-1")
        .children(
          h.h1
            .class("text-2xl font-bold tracking-tight")
            .children(translate(language, "search.title")),
          h.p
            .class("text-muted-foreground text-sm")
            .children(translate(language, "search.subtitle"))
        ),
      h.div.class("space-y-2").children(
        Label(h, { for: SEARCH_INPUT_ID, class: "sr-only" }).children(
          translate(language, "search.label")
        ),
        h.div.class("relative").children(
          Icon(h, {
            icon: Search,
            class:
              "text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2",
          }),
          Input(h, {
            value: query,
            type: "search",
            class: "h-11 min-h-11 pl-9 text-base",
            onUpdate: ({ value }) =>
              SearchPageMessage.ChangedQuery({ query: value }),
          })
            .attr("id", SEARCH_INPUT_ID)
            .attr("placeholder", translate(language, "search.placeholder"))
            .attr("autocomplete", "off")
            .attr("spellcheck", "false")
        ),
        h.output
          .attr("aria-live", "polite")
          .attr("aria-atomic", "true")
          .class(
            cn(
              "text-muted-foreground block text-sm",
              hasQuery ? undefined : "sr-only"
            )
          )
          .children(statusText)
      ),
      ...(hasQuery
        ? []
        : [
            h.p
              .class(
                "border-border bg-muted/40 text-muted-foreground rounded-lg border border-dashed p-4 text-sm"
              )
              .children(translate(language, "search.hint")),
          ]),
      ...(showNoResults
        ? [
            h.p
              .class(
                "border-border bg-muted/40 text-muted-foreground rounded-lg border border-dashed p-4 text-sm"
              )
              .children(
                translate(language, "search.noResults", {
                  query: trimmedQuery,
                })
              ),
          ]
        : []),
      ...(failed
        ? [
            h.p
              .attr("role", "alert")
              .class(
                "border-destructive/50 bg-destructive/10 text-destructive rounded-lg border border-dashed p-4 text-sm"
              )
              .children(
                `${translate(language, "errorPage.heading")}. ${translate(
                  language,
                  "errorPage.title"
                )}`
              ),
          ]
        : []),
      ...(groups.length === 0
        ? []
        : [
            Groups(h, {
              groups,
              terms,
              pending,
              categories: categoriesOf(h.queries.categories),
              language,
            }),
          ])
    );
  },
});

export { SearchPageNoDeps };

export const SearchPage = Component.provide(SearchPageNoDeps, [
  SearchQuestions.layer,
]);
