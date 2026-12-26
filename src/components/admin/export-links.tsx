import { DownloadIcon } from "@/components/icons";
import { buttonClass } from "@/components/ui/button";

/** Plain links: the browser downloads the file with the current filters applied. */
export function ExportLinks({ report, query = "" }: { report: string; query?: string }) {
  const suffix = query ? `&${query}` : "";
  return (
    <div className="flex flex-wrap gap-3">
      {(["pdf", "csv"] as const).map((format) => (
        <a
          key={format}
          href={`/api/admin/export/${report}?format=${format}${suffix}`}
          download
          className={buttonClass("outline", "sm", "border-accent text-accent-dark")}
        >
          <DownloadIcon /> Download {format.toUpperCase()}
        </a>
      ))}
    </div>
  );
}
