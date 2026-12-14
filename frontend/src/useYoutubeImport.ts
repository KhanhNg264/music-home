import { useEffect, useEffectEvent, useState } from "react";
import { apiError, apiFetch } from "./api";
import type { Track } from "./usePlayer";

const importsPath = "/api/imports/youtube";
const pollInterval = 2000;
type JobInfo = { id: number; videoId: string };
type ImportJob = JobInfo & (
  | { status: "queued" | "running" }
  | { status: "completed"; result: { track: Track; alreadyExists: boolean } }
  | { status: "failed"; error: string }
);

export function useYoutubeImport(onImported: () => void) {
  const [job, setJob] = useState<ImportJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const notifyImported = useEffectEvent(onImported);
  const activeId = job?.status === "queued" || job?.status === "running" ? job.id : null;
  const working = submitting || activeId !== null;

  useEffect(() => {
    const controller = new AbortController();

    async function loadLatest() {
      try {
        const response = await apiFetch(importsPath, { signal: controller.signal });
        if (!response.ok) throw new Error("Could not load the latest import");
        const latest: ImportJob | null = await response.json();
        if (!controller.signal.aborted) setJob(latest);
      } catch {
        if (!controller.signal.aborted) setError("Không tải được lượt nhập nhạc gần nhất.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadLatest();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (activeId === null) return;
    const controller = new AbortController();
    let timer: number | undefined;

    async function pollStatus() {
      try {
        const response = await apiFetch(`${importsPath}/${activeId}`, { signal: controller.signal });
        if (response.status === 404) {
          if (!controller.signal.aborted) {
            setJob(null);
            setError("Không tìm thấy lượt nhập nhạc.");
          }
          return;
        }
        if (!response.ok) throw new Error("Could not load import status");
        const current: ImportJob = await response.json();
        if (controller.signal.aborted) return;
        setJob(current);
        setError("");
        if (current.status === "completed") notifyImported();
        if (current.status === "completed" || current.status === "failed") return;
      } catch {
        if (controller.signal.aborted) return;
        setError("Chưa cập nhật được trạng thái. Đang thử lại…");
      }
      timer = window.setTimeout(() => void pollStatus(), pollInterval);
    }

    void pollStatus();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [activeId]);

  async function submit(url: string) {
    if (loading || working || !url.trim()) return false;
    setSubmitting(true);
    setError("");
    try {
      const response = await apiFetch(importsPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });
      if (!response.ok) {
        setError(await apiError(response, "Không bắt đầu được lượt nhập nhạc."));
        return false;
      }
      const queued: ImportJob = await response.json();
      setJob(queued);
      return true;
    } catch {
      setError("Không kết nối được với bộ chuyển đổi. Hãy thử lại.");
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  return { job, loading, submitting, working, error, submit };
}
