import type { Html } from "@effect/ui/html";

export interface TextareaOptions<Msg> {
  readonly value: string;
  readonly class?: string | undefined;
  readonly placeholder?: string | undefined;
  readonly rows?: number | undefined;
  readonly disabled?: boolean | undefined;
  readonly onUpdate?:
    | ((event: { readonly value: string }) => NoInfer<Msg> | undefined)
    | undefined;
}

export const textareaClass =
  "border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 disabled:bg-input/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 flex field-sizing-content min-h-16 w-full rounded-lg border bg-transparent px-2.5 py-2 text-base transition-colors outline-none focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-3 md:text-sm";

export const Textarea = <Msg>(
  h: Html.H<Msg>,
  options: TextareaOptions<Msg>
) => {
  const base = h.textarea
    .value(options.value)
    .class(textareaClass)
    .attr("data-slot", "textarea")
    .attr("placeholder", options.placeholder)
    .attr("rows", options.rows === undefined ? undefined : String(options.rows))
    .attr("data-disabled", options.disabled === true ? "" : undefined);

  const sized = options.class === undefined ? base : base.class(options.class);

  const disabled = options.disabled === true;

  return !disabled && options.onUpdate !== undefined
    ? sized.on("input", ({ value }) => options.onUpdate?.({ value }))
    : sized.disabled(disabled);
};
