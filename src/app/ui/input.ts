import type { InputElement } from "@effect/ui-kit";
import { Input as InputKit } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import { cn } from "cn";

export interface InputOptions<Msg, R = never> {
  readonly element?: InputElement<Msg, R> | undefined;
  readonly value: string;
  readonly disabled?: boolean | undefined;
  readonly class?: string | undefined;
  readonly type?: "text" | "email" | "password" | "search" | "url" | undefined;
  readonly onUpdate?:
    | ((event: { readonly value: string }) => NoInfer<Msg> | undefined)
    | undefined;
}

export const Input = <Msg, R = never>(
  h: Html.H<Msg>,
  options: InputOptions<Msg, R>
) =>
  InputKit(h, {
    element: options.element,
    props: { value: options.value, disabled: options.disabled },
    onUpdate: options.onUpdate,
  })
    .attr("type", options.type)
    .class(
      cn(
        "border-input file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 disabled:bg-input/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 h-8 w-full min-w-0 rounded-lg border bg-transparent px-2.5 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-3 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-3 md:text-sm",
        options.class
      )
    )
    .attr("data-slot", "input");
