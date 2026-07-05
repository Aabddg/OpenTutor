/** Mirror of backend services/learning_profile/layout_bridge.py */

export const LAYOUT_PRESET_TO_BLOCK_TEMPLATE: Record<string, string> = {
  balanced: "course_home",
  notesFocused: "humanities_scholar",
  quizFocused: "quick_reviewer",
  chatFocused: "course_home",
  fullNotes: "humanities_scholar",
};

export const TEMPLATE_NAME_TO_BLOCK_TEMPLATE: Record<string, string> = {
  "STEM Student": "stem_student",
  "Humanities Scholar": "humanities_scholar",
  "Language Learner": "course_home",
  "Visual Learner": "visual_learner",
  "Quick Reviewer": "quick_reviewer",
};

export function resolveBlockTemplateId(
  layoutPreset?: string | null,
  templateName?: string | null,
  blockTemplateOverride?: string | null,
): string {
  if (blockTemplateOverride) return blockTemplateOverride;
  if (templateName && templateName in TEMPLATE_NAME_TO_BLOCK_TEMPLATE) {
    return TEMPLATE_NAME_TO_BLOCK_TEMPLATE[templateName];
  }
  const preset = (layoutPreset ?? "balanced").trim();
  return LAYOUT_PRESET_TO_BLOCK_TEMPLATE[preset] ?? "course_home";
}
