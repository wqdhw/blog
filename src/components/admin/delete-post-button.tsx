"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deletePostAction } from "@/app/admin/actions";

export function DeletePostButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`删除「${title}」？此操作不可恢复。`)) return;
          setError(null);
          startTransition(async () => {
            const result = await deletePostAction(id);
            if (result.ok) router.refresh();
            else setError(result.error);
          });
        }}
        className="text-xs text-muted transition hover:text-red-600 disabled:opacity-50 dark:hover:text-red-400"
      >
        {pending ? "删除中…" : "删除"}
      </button>
      {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
    </span>
  );
}
