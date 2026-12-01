import { MessageCircle, Mail } from "lucide-react";
import { useTranslation } from "react-i18next";

interface IconProps {
  className?: string;
}

function FacebookIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.77-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0 0 22 12Z" />
    </svg>
  );
}

function XIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M18.9 2H22l-7.6 8.7L23 22h-6.9l-5.4-7-6.2 7H1.4l8.1-9.3L1 2h7.1l4.9 6.5L18.9 2Zm-1.2 18h1.9L6.4 3.9H4.4L17.7 20Z" />
    </svg>
  );
}

export function Social() {
  const { t } = useTranslation();
  const url =
    typeof window === "undefined"
      ? "https://test.urssur.com"
      : window.location.origin;
  const message = `${t("common.disourage")} ${url}`;
  const links = [
    {
      icon: MessageCircle,
      label: "WhatsApp",
      href: `whatsapp://send?text=${encodeURIComponent(message)}`,
    },
    {
      icon: MessageCircle,
      label: "SMS",
      href: `sms:?body=${encodeURIComponent(message)}`,
    },
    {
      icon: FacebookIcon,
      label: "Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    },
    {
      icon: MessageCircle,
      label: "Messenger",
      href: `fb-messenger://share/?link=${encodeURIComponent(url)}`,
    },
    {
      icon: Mail,
      label: "Email",
      href: `mailto:?subject=${encodeURIComponent("UrsSur")}&body=${encodeURIComponent(message)}`,
    },
    {
      icon: XIcon,
      label: "Twitter",
      href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(message)}`,
    },
  ];

  return (
    <div className="space-y-5">
      <p className="text-muted-foreground text-center text-lg">
        {t("common.disourage")}
      </p>
      <div className="grid grid-cols-2 gap-2">
        {links.map((link) => (
          <a
            key={link.label}
            className="hover:bg-accent flex min-h-14 items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors"
            href={link.href}
            target={link.href.startsWith("http") ? "_blank" : undefined}
            rel="noopener noreferrer"
          >
            <link.icon className="size-5 shrink-0" />
            <span>{link.label}</span>
          </a>
        ))}
      </div>
    </div>
  );
}
