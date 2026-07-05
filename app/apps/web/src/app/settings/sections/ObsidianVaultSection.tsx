"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n-context";
import {
  getVaultStatus,
  syncVault,
  type VaultHealthStatus,
  type VaultStatus,
} from "@/lib/api/learning-engine";

function statusBadgeVariant(
  status: VaultHealthStatus,
): "secondary" | "outline" | "destructive" {
  if (status === "ready") return "secondary";
  if (status === "path_missing") return "destructive";
  return "outline";
}

export function ObsidianVaultSection() {
  const t = useT();
  const [status, setStatus] = useState<VaultStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      setStatus(await getVaultStatus());
    } catch (error) {
      setStatus(null);
      toast.error(
        error instanceof Error ? error.message : t("settings.obsidianVault.unavailable"),
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncVault();
      await loadStatus();
      toast.success(t("settings.obsidianVault.syncDone"));
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("settings.obsidianVault.syncError"),
      );
    } finally {
      setSyncing(false);
    }
  };

  const statusKey = status?.status ?? "path_missing";
  const statusLabel = t(`settings.obsidianVault.status.${statusKey}`);
  const statusDesc = t(`settings.obsidianVault.status.${statusKey}Desc`);

  return (
    <section data-testid="settings-obsidian-vault">
      <div className="flex items-center gap-2 mb-3">
        <h2 className="font-medium text-foreground">{t("settings.obsidianVault.title")}</h2>
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto h-7 px-2"
          onClick={() => void loadStatus()}
          disabled={loading || syncing}
        >
          {loading ? "..." : t("settings.refresh")}
        </Button>
      </div>
      <div className="rounded-lg border border-border p-4 space-y-3">
        {status ? (
          <>
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant={statusBadgeVariant(status.status)}>{statusLabel}</Badge>
              <Badge variant="outline">
                {status.configured_source === "env"
                  ? t("settings.obsidianVault.configuredEnv")
                  : t("settings.obsidianVault.configuredDefault")}
              </Badge>
              <Badge variant={status.path_exists ? "secondary" : "destructive"}>
                {t("settings.obsidianVault.pathLabel")}:{" "}
                {status.path_exists ? t("settings.yes") : t("settings.no")}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">{statusDesc}</p>
            <div className="rounded-md border border-dashed border-border bg-muted/20 p-3">
              <p className="text-xs font-medium text-foreground mb-1">
                {t("settings.obsidianVault.pathLabel")}
              </p>
              <p className="text-xs font-mono break-all text-muted-foreground">
                {status.vault_path}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant="outline">
                {t("settings.obsidianVault.topicCount")}: {status.topic_count}
              </Badge>
              <Badge variant="outline">
                {t("settings.obsidianVault.noteCount")}: {status.note_count}
              </Badge>
              <Badge variant="outline">
                {t("settings.obsidianVault.lastSynced")}:{" "}
                {status.last_synced_at
                  ? new Date(status.last_synced_at).toLocaleString()
                  : t("settings.obsidianVault.neverSynced")}
              </Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleSync()}
                disabled={syncing || loading || !status.path_exists}
              >
                <RefreshCw className={`mr-1.5 size-3.5 ${syncing ? "animate-spin" : ""}`} />
                {syncing
                  ? t("settings.obsidianVault.syncing")
                  : t("settings.obsidianVault.syncVault")}
              </Button>
              {status.obsidian_uri ? (
                <Button type="button" variant="outline" size="sm" asChild>
                  <a href={status.obsidian_uri} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="mr-1.5 size-3.5" />
                    {t("settings.obsidianVault.openInObsidian")}
                  </a>
                </Button>
              ) : null}
            </div>
            <div className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground space-y-2">
              <p>{t("settings.obsidianVault.help")}</p>
              <p>{t("settings.obsidianVault.pathHelp")}</p>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {loading ? t("common.loading") : t("settings.obsidianVault.unavailable")}
          </p>
        )}
      </div>
    </section>
  );
}
