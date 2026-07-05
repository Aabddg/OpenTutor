import { request } from "./client";

export interface LearningDailyTask {
  kind: "review" | "learn" | "feynman" | string;
  topic_id: string;
  concept_id: string | null;
  title: string;
  estimated_minutes: number;
}

export interface VaultTopicSummary {
  slug: string;
  title: string;
  note_paths: string[];
  concept_count: number;
}

export type VaultHealthStatus = "ready" | "path_missing" | "empty" | "needs_sync";

export interface VaultStatus {
  status: VaultHealthStatus;
  vault_path: string;
  path_exists: boolean;
  topics_dir_exists: boolean;
  topic_count: number;
  note_count: number;
  last_synced_at: string | null;
  learning_dir_exists: boolean;
  configured_source: "env" | "default";
  obsidian_uri?: string | null;
}

export async function getVaultStatus(): Promise<VaultStatus> {
  return request("/learning-engine/vault/status");
}

export async function getLearningDailyTasks(maxMinutes = 60): Promise<{ tasks: LearningDailyTask[] }> {
  return request(`/learning-engine/daily-tasks?max_minutes=${maxMinutes}`);
}

export async function syncVault(): Promise<Record<string, unknown>> {
  return request("/learning-engine/vault/sync", { method: "POST" });
}

export async function listVaultTopics(): Promise<{ topics: VaultTopicSummary[]; updated_at?: string }> {
  return request("/learning-engine/vault/topics");
}

export async function importVaultTopicAsCourse(topicSlug: string): Promise<{
  course_id: string;
  course_name: string;
  learning_engine_topic_id: string;
  concept_count: number;
}> {
  return request(`/learning-engine/vault/import-course/${encodeURIComponent(topicSlug)}`, {
    method: "POST",
  });
}
