import {
  Check,
  Download,
  FolderUp,
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { useTranslation } from "react-i18next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import Image from "@/components/ui/image";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { MediaImage } from "@/components/ui/stored-image";
import { Textarea } from "@/components/ui/textarea";
import { CATEGORY_IDS, categoryLabel } from "@/lib/categories";
import {
  addCustomQuestion,
  addCustomQuestions,
  removeCustomQuestion,
  updateCustomQuestion,
  useCustomQuestions,
} from "@/lib/db/custom-questions";
import type { StoredCustomQuestion } from "@/lib/db/custom-questions";
import { getMedia } from "@/lib/db/media";
import { LANGUAGES } from "@/lib/db/types";
import type {
  CustomQuestionContent,
  CustomQuestionDraft,
  Language,
  MediaId,
} from "@/lib/db/types";
import { buildQuestionSetZip, parseQuestionSetZip } from "@/lib/db/zip";

const MAX_ANSWERS = 20;
const MAX_IMAGE_WIDTH = 1024;

interface CustomQuestionForm {
  categoria: string;
  q: CustomQuestionContent;
  answers: CustomQuestionContent[];
  correct: string[];
}

const keyAt = (index: number) => String.fromCodePoint(97 + index);
const shiftAnswerKey = (correctKey: string, removedKey: string): string => {
  const code = correctKey.codePointAt(0) ?? 0;
  const removed = removedKey.codePointAt(0) ?? 0;
  return String.fromCodePoint(code > removed ? code - 1 : code);
};
const correctKeys = (value: string) =>
  value.replaceAll(",", "").split("").filter(Boolean);
const emptyContent = (): CustomQuestionContent => ({ text: {} });
const emptyForm = (): CustomQuestionForm => ({
  categoria: CATEGORY_IDS[0] ?? "a",
  q: emptyContent(),
  answers: [emptyContent(), emptyContent()],
  correct: [],
});
const languageNames: Record<Language, string> = {
  ro: "Română",
  en: "English",
  de: "Deutsch",
  hu: "Magyar",
};

type StoredContent = NonNullable<StoredCustomQuestion["content"][Language]>;
type StoredAnswer = StoredContent["q"];

const optimizeImage = async (file: File): Promise<Blob> => {
  if (typeof createImageBitmap !== "function") {
    return file;
  }
  if (file.type === "image/gif" || file.type === "image/svg+xml") {
    return file;
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  try {
    const scale = Math.min(1, MAX_IMAGE_WIDTH / bitmap.width);
    if (scale === 1 && file.size <= 256_000) {
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      return file;
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const { promise, resolve } = Promise.withResolvers<Blob | null>();
    canvas.toBlob(resolve, "image/webp", 0.82);
    const optimized = await promise;
    return optimized ?? file;
  } finally {
    bitmap.close();
  }
};

const readImage = async (
  event: ChangeEvent<HTMLInputElement>,
  setImage: (value: Blob) => void,
  setError: (value: boolean) => void
): Promise<void> => {
  const file = event.target.files?.[0];
  if (!file) {
    return;
  }
  setError(false);
  if (!file.type.startsWith("image/")) {
    setError(true);
    event.target.value = "";
    return;
  }
  event.target.value = "";
  try {
    setImage(await optimizeImage(file));
  } catch {
    setError(true);
  }
};

const storedImage = async (imageId: MediaId): Promise<Blob | undefined> => {
  try {
    return await getMedia(imageId);
  } catch {
    return undefined;
  }
};

const answerKeysOf = (question: StoredCustomQuestion): string[] => {
  const keys = new Set<string>();
  for (const language of LANGUAGES) {
    for (const key of Object.keys(question.content[language]?.ans ?? {})) {
      keys.add(key);
    }
  }
  return [...keys];
};

const imageIdOf = (
  question: StoredCustomQuestion,
  pick: (content: StoredContent) => StoredAnswer | undefined
): MediaId | undefined => {
  for (const language of LANGUAGES) {
    const content = question.content[language];
    if (content === undefined) {
      continue;
    }
    const imageId = pick(content)?.imageId;
    if (imageId !== undefined) {
      return imageId;
    }
  }
  return undefined;
};

const localizedText = (
  question: StoredCustomQuestion,
  language: Language,
  pick: (content: StoredContent) => string
): string => {
  const order: Language[] = [language, "ro", ...LANGUAGES];
  for (const code of order) {
    const content = question.content[code];
    if (content === undefined) {
      continue;
    }
    const value = pick(content);
    if (value) {
      return value;
    }
  }
  return "";
};

const contentFromStored = async (
  question: StoredCustomQuestion,
  pick: (content: StoredContent) => StoredAnswer | undefined
): Promise<CustomQuestionContent> => {
  const text: Partial<Record<Language, string>> = {};
  let imageId: MediaId | undefined;
  for (const language of LANGUAGES) {
    const content = question.content[language];
    if (content === undefined) {
      continue;
    }
    const item = pick(content);
    if (item === undefined) {
      continue;
    }
    text[language] = item.text;
    imageId ??= item.imageId;
  }
  const image = imageId === undefined ? undefined : await storedImage(imageId);
  return image === undefined ? { text } : { text, image };
};

const draftFromStored = async (
  question: StoredCustomQuestion
): Promise<CustomQuestionDraft> => {
  const keys = answerKeysOf(question);
  const contents = await Promise.all(
    keys.map((key) =>
      contentFromStored(question, (content) => content.ans[key])
    )
  );
  const ans: Record<string, CustomQuestionContent> = {};
  for (const [index, key] of keys.entries()) {
    ans[key] = contents[index];
  }
  return {
    categoria: question.categoria,
    correct: correctKeys(question.v),
    q: await contentFromStored(question, (content) => content.q),
    ans,
  };
};

const ImageField = ({
  image,
  onChange,
  label,
  errorLabel,
  processingLabel,
  removeImageLabel,
}: {
  image?: Blob | undefined;
  onChange: (value: Blob | undefined) => void;
  label: string;
  errorLabel: string;
  processingLabel: string;
  removeImageLabel: string;
}) => {
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState(false);
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <label className="border-input bg-background text-foreground hover:bg-accent focus-within:ring-ring/50 inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors focus-within:ring-2">
          <ImagePlus className="size-4" />
          {label}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(event) => {
              setProcessing(true);
              void readImage(event, onChange, setError).finally(() =>
                setProcessing(false)
              );
            }}
          />
        </label>
        {image && (
          <>
            <Image
              src={image}
              alt=""
              className="border-border bg-muted/40 h-12 max-w-24 rounded border object-contain shadow-none"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={removeImageLabel}
              title={removeImageLabel}
              onClick={() => onChange(undefined)}
            >
              <Trash2 />
            </Button>
          </>
        )}
      </div>
      {processing && (
        <p className="text-muted-foreground text-xs">{processingLabel}</p>
      )}
      {error && (
        <p className="text-destructive text-xs" role="alert">
          {errorLabel}
        </p>
      )}
    </div>
  );
};

export const CustomQuestions = () => {
  const { t } = useTranslation();
  const questions = useCustomQuestions();
  const [form, setForm] = useState(emptyForm);
  const [lang, setLang] = useState<Language>("ro");
  const [savedId, setSavedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [importMessage, setImportMessage] = useState("");
  const importInput = useRef<HTMLInputElement>(null);

  const setQuestionText = (value: string) =>
    setForm((current) => ({
      ...current,
      q: { ...current.q, text: { ...current.q.text, [lang]: value } },
    }));
  const setAnswerText = (index: number, value: string) =>
    setForm((current) => ({
      ...current,
      answers: current.answers.map((answer, i) =>
        i === index
          ? { ...answer, text: { ...answer.text, [lang]: value } }
          : answer
      ),
    }));
  const updateAnswerImage = (index: number, value?: Blob) =>
    setForm((current) => ({
      ...current,
      answers: current.answers.map((answer, i) =>
        i === index ? { ...answer, image: value } : answer
      ),
    }));
  const toggleCorrect = (key: string) =>
    setForm((current) => ({
      ...current,
      correct: current.correct.includes(key)
        ? current.correct.filter((item) => item !== key)
        : [...current.correct, key],
    }));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const populated = form.answers
      .map((answer, index) => ({ answer, key: keyAt(index) }))
      .filter(
        ({ answer }) =>
          LANGUAGES.some((code) => answer.text[code]?.trim()) || answer.image
      );
    if (
      !form.categoria ||
      (!LANGUAGES.some((code) => form.q.text[code]?.trim()) && !form.q.image)
    ) {
      setError(t("custom.errors.question"));
      return;
    }
    if (populated.length < 2 || populated.length > MAX_ANSWERS) {
      setError(t("custom.errors.answers"));
      return;
    }
    const correct = form.correct.filter((key) =>
      populated.some((item) => item.key === key)
    );
    if (!correct.length) {
      setError(t("custom.errors.correct"));
      return;
    }
    const draft: CustomQuestionDraft = {
      categoria: form.categoria,
      q: form.q,
      ans: Object.fromEntries(
        populated.map(({ answer, key }) => [key, answer])
      ),
      correct,
    };
    try {
      await (editingId
        ? updateCustomQuestion(editingId, draft)
        : addCustomQuestion(draft));
    } catch {
      setError(t("custom.errors.storage"));
      return;
    }
    setForm(emptyForm());
    setEditingId(null);
    setError("");
    setSavedId(Date.now().toString());
  };

  const editQuestion = async (question: StoredCustomQuestion) => {
    setEditingId(question.id);
    setError("");
    setImportMessage("");
    setSavedId(null);
    const draft = await draftFromStored(question);
    setForm({
      categoria: draft.categoria,
      q: draft.q,
      answers: Object.entries(draft.ans).map(([, answer]) => answer),
      correct: draft.correct,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelEdit = () => {
    setForm(emptyForm());
    setEditingId(null);
    setError("");
  };

  const exportSet = async () => {
    const drafts = await Promise.all(questions.map(draftFromStored));
    const archive = await buildQuestionSetZip(drafts);
    const url = URL.createObjectURL(archive);
    const link = document.createElement("a");
    link.href = url;
    link.download = "question-set.zip";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const importSet = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    event.target.value = "";
    setError("");
    setImportMessage("");
    try {
      const { drafts } = parseQuestionSetZip(
        new Uint8Array(await file.arrayBuffer())
      );
      const invalid = drafts.some(
        (draft) =>
          !CATEGORY_IDS.includes(draft.categoria) ||
          Object.keys(draft.ans).some((key) => !/^[a-t]$/u.test(key))
      );
      if (invalid) {
        setError(t("custom.importError"));
        return;
      }
      await addCustomQuestions(drafts);
      setImportMessage(t("custom.imported", { count: drafts.length }));
    } catch {
      setError(t("custom.importError"));
    }
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("custom.title")}
          </h1>
          <p className="text-muted-foreground text-sm">
            {t("custom.subtitle")}
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <input
            ref={importInput}
            type="file"
            accept=".zip,application/zip"
            className="sr-only"
            onChange={importSet}
          />
          <Button
            type="button"
            variant="outline"
            className="min-w-0 flex-1 sm:flex-none"
            onClick={() => importInput.current?.click()}
          >
            <FolderUp />
            <span className="truncate">{t("custom.import")}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-w-0 flex-1 sm:flex-none"
            onClick={exportSet}
            disabled={!questions.length}
          >
            <Download />
            <span className="truncate">{t("custom.export")}</span>
          </Button>
        </div>
      </header>
      <p className="text-muted-foreground -mt-4 text-xs">
        {t("custom.exportHint")}
      </p>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {editingId ? t("custom.editQuestion") : t("custom.newQuestion")}
            </CardTitle>
            <CardDescription>{t("custom.newQuestionHint")}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={save} className="space-y-5" noValidate>
              <div className="space-y-2">
                <Label>{t("custom.category")}</Label>
                <Select
                  value={form.categoria}
                  onValueChange={(value) =>
                    setForm((current) => ({ ...current, categoria: value }))
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORY_IDS.map((id) => (
                      <SelectItem key={id} value={id}>
                        {categoryLabel(id)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>{t("custom.question")}</Label>
                <LanguageTabs lang={lang} setLang={setLang} />
                <Textarea
                  value={form.q.text[lang] ?? ""}
                  onChange={(event) => setQuestionText(event.target.value)}
                  placeholder={t("custom.questionPlaceholder")}
                  rows={3}
                />
                <ImageField
                  image={form.q.image}
                  label={t("custom.addImage")}
                  errorLabel={t("custom.errors.image")}
                  processingLabel={t("custom.processingImage")}
                  removeImageLabel={t("custom.removeImage")}
                  onChange={(image) =>
                    setForm((current) => ({
                      ...current,
                      q: { ...current.q, image },
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>{t("custom.answers")}</Label>
                  <span className="text-muted-foreground text-xs">
                    {form.answers.length}/{MAX_ANSWERS}
                  </span>
                </div>
                <p className="text-muted-foreground text-xs">
                  {t("custom.answersHint")}
                </p>
                <LanguageTabs lang={lang} setLang={setLang} />
                <div className="space-y-3">
                  {form.answers.map((answer, index) => {
                    const key = keyAt(index);
                    return (
                      <div
                        key={key}
                        className="border-border dark:bg-muted/30 space-y-2 rounded-lg border p-3"
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-7 shrink-0 text-sm font-bold uppercase">
                            {key}.
                          </span>
                          <Input
                            value={answer.text[lang] ?? ""}
                            onChange={(event) =>
                              setAnswerText(index, event.target.value)
                            }
                            placeholder={t("custom.answerPlaceholder", {
                              letter: key.toUpperCase(),
                            })}
                          />
                          <Button
                            type="button"
                            variant={
                              form.correct.includes(key) ? "default" : "outline"
                            }
                            size="icon"
                            aria-pressed={form.correct.includes(key)}
                            aria-label={t("custom.markCorrect")}
                            onClick={() => toggleCorrect(key)}
                          >
                            <Check />
                          </Button>
                          {form.answers.length > 2 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={t("custom.removeAnswer")}
                              onClick={() =>
                                setForm((current) => ({
                                  ...current,
                                  answers: current.answers.filter(
                                    (_, i) => i !== index
                                  ),
                                  correct: current.correct
                                    .filter((correctKey) => correctKey !== key)
                                    .map((correctKey) =>
                                      shiftAnswerKey(correctKey, key)
                                    ),
                                }))
                              }
                            >
                              <Trash2 />
                            </Button>
                          )}
                        </div>
                        <ImageField
                          image={answer.image}
                          label={t("custom.addImage")}
                          errorLabel={t("custom.errors.image")}
                          processingLabel={t("custom.processingImage")}
                          removeImageLabel={t("custom.removeImage")}
                          onChange={(value) => updateAnswerImage(index, value)}
                        />
                      </div>
                    );
                  })}
                </div>
                {form.answers.length < MAX_ANSWERS && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setForm((current) => ({
                        ...current,
                        answers: [...current.answers, { ...emptyContent() }],
                      }))
                    }
                  >
                    <Plus />
                    {t("custom.addAnswer")}
                  </Button>
                )}
              </div>
              {error && (
                <p className="text-destructive text-sm" role="alert">
                  {error}
                </p>
              )}
              {importMessage && (
                <output className="text-sm text-green-600">
                  {importMessage}
                </output>
              )}
              <div className="flex items-center gap-3">
                <Button type="submit">
                  {editingId ? <Check /> : <Plus />}
                  {editingId ? t("custom.update") : t("custom.save")}
                </Button>
                {editingId && (
                  <Button type="button" variant="outline" onClick={cancelEdit}>
                    <X />
                    {t("custom.cancelEdit")}
                  </Button>
                )}
                {savedId && (
                  <span className="text-xs text-green-600">
                    {t("custom.saved")}
                  </span>
                )}
              </div>
            </form>
          </CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              {t("custom.savedTitle")}
              <Badge variant="secondary">{questions.length}</Badge>
            </CardTitle>
            <CardDescription>{t("custom.savedHint")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {questions.length ? (
              questions.toReversed().map((question, index) => (
                <div key={question.id}>
                  {index > 0 && <Separator className="mb-3" />}
                  <SavedQuestion
                    question={question}
                    onEdit={() => {
                      void editQuestion(question);
                    }}
                    onDelete={() => {
                      void removeCustomQuestion(question.id).catch(() =>
                        setError(t("custom.errors.storage"))
                      );
                      if (editingId === question.id) {
                        cancelEdit();
                      }
                    }}
                  />
                </div>
              ))
            ) : (
              <p className="text-muted-foreground text-sm">
                {t("custom.empty")}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

const LanguageTabs = ({
  lang,
  setLang,
}: {
  lang: Language;
  setLang: (lang: Language) => void;
}) => (
  <div
    className="flex flex-wrap gap-1"
    role="tablist"
    aria-label="Content language"
  >
    {LANGUAGES.map((code) => (
      <Button
        key={code}
        type="button"
        size="sm"
        variant={code === lang ? "secondary" : "ghost"}
        role="tab"
        aria-selected={code === lang}
        onClick={() => setLang(code)}
      >
        {languageNames[code]}
      </Button>
    ))}
  </div>
);

const SavedQuestion = ({
  question,
  onEdit,
  onDelete,
}: {
  question: StoredCustomQuestion;
  onEdit: () => void;
  onDelete: () => void;
}) => {
  const { t, i18n } = useTranslation();
  const language = LANGUAGES.includes(i18n.resolvedLanguage as Language)
    ? (i18n.resolvedLanguage as Language)
    : "ro";
  const text = localizedText(question, language, (content) => content.q.text);
  const correct = new Set(correctKeys(question.v));
  const questionImageId = imageIdOf(question, (content) => content.q);
  return (
    <article className="space-y-2">
      <div className="flex items-start justify-between gap-2">
        <Badge variant="outline" className="shrink-0">
          {categoryLabel(question.categoria)}
        </Badge>
        <div className="flex">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onEdit}
            aria-label={t("custom.editQuestion")}
            title={t("custom.editQuestion")}
          >
            <Pencil />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onDelete}
            aria-label={t("custom.delete")}
            title={t("custom.delete")}
          >
            <Trash2 />
          </Button>
        </div>
      </div>
      <p className="text-sm leading-snug font-medium">{text}</p>
      {questionImageId !== undefined && (
        <MediaImage
          imageId={questionImageId}
          alt=""
          className="border-border bg-muted/40 max-h-28 rounded border object-contain"
        />
      )}
      <ul className="space-y-2">
        {answerKeysOf(question).map((key) => {
          const answerImageId = imageIdOf(
            question,
            (content) => content.ans[key]
          );
          return (
            <li key={key} className="flex items-start gap-2 text-xs">
              <span
                className={`font-bold uppercase ${correct.has(key) ? "text-green-600" : "text-muted-foreground"}`}
              >
                {key}.
              </span>
              <span>
                {localizedText(
                  question,
                  language,
                  (content) => content.ans[key]?.text ?? ""
                )}
                {answerImageId !== undefined && (
                  <MediaImage
                    imageId={answerImageId}
                    alt=""
                    className="mt-1 max-h-16 rounded object-contain"
                  />
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </article>
  );
};
