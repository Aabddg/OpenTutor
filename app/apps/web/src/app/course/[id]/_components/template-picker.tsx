"use client";

import {
  TEMPLATE_LIST,
  getBlockTypeLabel,
  getTemplateDisplayCopy,
} from "@/lib/block-system/templates";
import { useLocale, useT } from "@/lib/i18n-context";

export function TemplatePicker({
  onApplyTemplate,
}: {
  onApplyTemplate: (templateId: string) => void;
}) {
  const t = useT();
  const { locale } = useLocale();

  return (
    <section>
      <h2 className="text-lg font-semibold mb-3">{t("course.template.title")}</h2>
      <p className="text-sm text-muted-foreground mb-4">
        {t("course.template.subtitle")}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {TEMPLATE_LIST.map((template) => {
          const copy = getTemplateDisplayCopy(template, locale);
          return (
            <button
              type="button"
              key={template.id}
              onClick={() => onApplyTemplate(template.id)}
              className="p-5 rounded-2xl bg-card card-lift text-left group"
            >
              <p className="text-sm font-medium text-foreground">{copy.name}</p>
              <p className="text-xs text-muted-foreground mt-1">{copy.description}</p>
              <div className="flex gap-1 mt-2 flex-wrap">
                {template.blocks
                  .filter((block) => block.type !== "chapter_list")
                  .map((block) => (
                    <span
                      key={block.type}
                      className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground"
                    >
                      {getBlockTypeLabel(block.type, locale)}
                    </span>
                  ))}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
