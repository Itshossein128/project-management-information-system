import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { fetchRestoreHistory } from "@/app/lib/api/projects";
import { Button } from "@/components/ui/sprint-button";
import { QueryErrorState } from "@/components/layout/query-error-state";

export function ProjectArchiveRestoreHistory({projectId}:{projectId:string}) {
  const {t,i18n}=useTranslation();const [page,setPage]=useState(1);
  const history=useQuery({queryKey:["restore-history",projectId,page],queryFn:()=>fetchRestoreHistory(projectId,page)});
  const status=(value:string)=>t(`projectRestore.targets.${value}`,{defaultValue:t("projects.status.archived",{defaultValue:value})});
  return <section data-testid="restore-history" aria-label={t("projectRestore.historyTitle")} className="velora-surface flex min-w-0 flex-col justify-between gap-3 p-4 sm:p-5">
    <div className="space-y-3">
      <h2 className="text-base font-semibold text-foreground">{t("projectRestore.historyTitle")}</h2>
      {history.isPending?<p role="status" className="text-sm text-muted-foreground">{t("common.loading")}</p>:history.isError?<QueryErrorState onRetry={()=>void history.refetch()}/>:<>
        {history.data.results.length===0?<p className="text-sm text-muted-foreground">{t("projectRestore.historyEmpty")}</p>:<ol className="space-y-3">
          {history.data.results.map(event=><li key={event.id} className="space-y-1.5 break-words rounded-xl border border-border/75 bg-muted/20 p-3 text-sm">
            <p className="font-medium">{event.project_name}</p>
            <p>{t("projectRestore.historyActor")}: {event.actor.display_name}</p>
            <p>{t("projectRestore.historyTime")}: <time dateTime={event.restored_at}>{new Date(event.restored_at).toLocaleString(i18n.language==="fa"?"fa-IR":"en-GB")}</time></p>
            <p>{t("projectRestore.historyFrom")}: {t("projectRestore.archived")} · {t("projectRestore.historyTo")}: {status(event.to_status)}</p>
            <p className="whitespace-pre-wrap">{t("projectRestore.reason")}: {event.reason}</p>
          </li>)}
        </ol>}
      </>}
    </div>
    {!history.isPending && !history.isError ? (
      <nav aria-label={t("projectRestore.historyTitle")} className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
        <span className="text-xs text-muted-foreground tabular-nums">{t("projectRestore.historyPage",{page,count:history.data.count})}</span>
        <div className="flex items-center gap-1.5">
          <Button variant="secondary" size="sm" disabled={!history.data.previous} onClick={()=>setPage(n=>Math.max(1,n-1))}>{t("projectRestore.previousPage")}</Button>
          <Button variant="secondary" size="sm" disabled={!history.data.next} onClick={()=>setPage(n=>n+1)}>{t("projectRestore.nextPage")}</Button>
        </div>
      </nav>
    ) : null}
  </section>;
}
