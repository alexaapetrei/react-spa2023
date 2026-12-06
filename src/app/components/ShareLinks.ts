import type { Html } from "@effect/ui/html";
import { Mail, MessageCircle } from "@lucide/icons";

import { translate } from "@/app/services/i18n.ts";
import { Icon } from "@/app/ui/icon.ts";
import type { Language } from "@/lib/db/types";

const facebookPath =
  "M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.77-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0 0 22 12Z";

const xPath =
  "M18.9 2H22l-7.6 8.7L23 22h-6.9l-5.4-7-6.2 7H1.4l8.1-9.3L1 2h7.1l4.9 6.5L18.9 2Zm-1.2 18h1.9L6.4 3.9H4.4L17.7 20Z";

const linkClass =
  "hover:bg-accent focus-visible:ring-ring/50 flex min-h-14 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none";

const brandIcon = <Msg>(h: Html.H<Msg>, path: string) =>
  h.svg
    .attr("viewBox", "0 0 24 24")
    .attr("fill", "currentColor")
    .attr("aria-hidden", "true")
    .class("size-5 shrink-0")
    .children(h.path.attr("d", path));

const linksFor = <Msg>(h: Html.H<Msg>, language: Language) => {
  const url =
    typeof window === "undefined"
      ? "https://test.urssur.com"
      : window.location.origin;
  const message = `${translate(language, "share.message")} ${url}`;

  return [
    {
      label: "WhatsApp",
      href: `whatsapp://send?text=${encodeURIComponent(message)}`,
      icon: Icon(h, { icon: MessageCircle, class: "size-5 shrink-0" }),
    },
    {
      label: "SMS",
      href: `sms:?body=${encodeURIComponent(message)}`,
      icon: Icon(h, { icon: MessageCircle, class: "size-5 shrink-0" }),
    },
    {
      label: "Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
      icon: brandIcon(h, facebookPath),
    },
    {
      label: "Messenger",
      href: `fb-messenger://share/?link=${encodeURIComponent(url)}`,
      icon: Icon(h, { icon: MessageCircle, class: "size-5 shrink-0" }),
    },
    {
      label: "Email",
      href: `mailto:?subject=${encodeURIComponent("UrsSur")}&body=${encodeURIComponent(message)}`,
      icon: Icon(h, { icon: Mail, class: "size-5 shrink-0" }),
    },
    {
      label: "Twitter",
      href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(message)}`,
      icon: brandIcon(h, xPath),
    },
  ];
};

export const ShareLinks = <Msg>(
  h: Html.H<Msg>,
  options: { readonly language: Language }
) =>
  h.div.class("grid grid-cols-2 gap-2").children(
    ...linksFor(h, options.language).map((link) => {
      const external = link.href.startsWith("http");
      return h.a
        .class(linkClass)
        .attr("href", link.href)
        .attr("target", external ? "_blank" : undefined)
        .attr("rel", external ? "noopener noreferrer" : undefined)
        .children(
          h.span
            .class(
              "bg-muted text-foreground flex size-9 shrink-0 items-center justify-center rounded-full"
            )
            .children(link.icon),
          h.span.class("truncate").children(link.label)
        );
    })
  );
