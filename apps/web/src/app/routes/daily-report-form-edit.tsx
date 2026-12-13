import { useParams } from "react-router";
import { DailyReportForm } from "@/components/daily_reports/DailyReportForm";

export default function DailyReportEditPage() {
  const { projectId = "", reportId = "" } = useParams();
  return (
    <main className='w-full min-w-0 px-4 py-5 sm:px-6'>
      <DailyReportForm
        key={reportId}
        projectId={projectId}
        reportId={reportId}
      />
    </main>
  );
}
