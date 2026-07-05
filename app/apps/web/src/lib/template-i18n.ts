import type { LearningTemplate } from "@/lib/api";

const BUILTIN_TEMPLATE_KEY_BY_NAME: Record<string, string> = {
  "STEM Student": "stem",
  "Humanities Scholar": "humanities",
  "Language Learner": "language",
  "Visual Learner": "visual",
  "Quick Reviewer": "quick",
};

export interface LocalizedTemplateCopy {
  name: string;
  description: string;
  tags: string[];
}

function translateTag(tag: string, t: (key: string) => string): string {
  const key = `template.tag.${tag}`;
  const translated = t(key);
  return translated !== key ? translated : tag.replace(/_/g, " ");
}

export function getLocalizedTemplateCopy(
  template: LearningTemplate,
  t: (key: string) => string,
): LocalizedTemplateCopy {
  const slug = template.is_builtin ? BUILTIN_TEMPLATE_KEY_BY_NAME[template.name] : undefined;
  if (slug) {
    return {
      name: t(`template.${slug}`),
      description: t(`template.${slug}.description`),
      tags: (template.tags ?? []).map((tag) => translateTag(tag, t)),
    };
  }

  return {
    name: template.name,
    description: template.description ?? "",
    tags: (template.tags ?? []).map((tag) => translateTag(tag, t)),
  };
}
