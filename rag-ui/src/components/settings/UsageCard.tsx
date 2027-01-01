import { useEffect, useState } from "react";
import { formatBytes } from "../../lib/format";
import { getQuestionUsage, getUploadUsage, type QuestionUsage, type UploadUsage } from "../../lib/usageApi";

type Meter = {
  label: string;
  used: number;
  limit: number;
  show: (value: number) => string;
};

/** Today's questions, uploads and storage against the person's limits. */
export function UsageCard() {
  const [questions, setQuestions] = useState<QuestionUsage | null>(null);
  const [uploads, setUploads] = useState<UploadUsage | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.allSettled([getQuestionUsage(), getUploadUsage()]).then(([questionResult, uploadResult]) => {
      if (!active) return;
      if (questionResult.status === "fulfilled") setQuestions(questionResult.value);
      if (uploadResult.status === "fulfilled") setUploads(uploadResult.value);
      setFailed(questionResult.status === "rejected" && uploadResult.status === "rejected");
    });
    return () => {
      active = false;
    };
  }, []);

  const count = (value: number) => value.toLocaleString();
  const meters: Meter[] = [];
  if (questions) {
    meters.push({ label: "Questions today", used: questions.questionsToday, limit: questions.questionLimit, show: count });
  }
  if (uploads) {
    meters.push({ label: "Uploads today", used: uploads.uploadsToday, limit: uploads.uploadLimit, show: count });
    meters.push({ label: "Storage", used: uploads.storageBytes, limit: uploads.storageLimitBytes, show: formatBytes });
  }
  const resetsAt = questions?.resetsAt ?? uploads?.resetsAt;

  return (
    <div className="usage-card">
      {failed ? <p className="muted">Usage could not be loaded right now.</p> : null}
      {!failed && meters.length === 0 ? (
        <div className="skeleton-stack" aria-label="Loading usage">
          <span className="skeleton" />
          <span className="skeleton" />
          <span className="skeleton" />
        </div>
      ) : null}
      <ul className="usage-meters">
        {meters.map((meter) => (
          <UsageMeter key={meter.label} meter={meter} />
        ))}
      </ul>
      {resetsAt && meters.some((meter) => meter.limit > 0) ? (
        <p className="usage-reset">Daily counts start again at {new Date(resetsAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.</p>
      ) : null}
    </div>
  );
}

function UsageMeter({ meter }: { meter: Meter }) {
  const limited = meter.limit > 0;
  const percent = limited ? Math.min(100, Math.round((meter.used / meter.limit) * 100)) : 0;
  const tone = percent >= 100 ? "full" : percent >= 80 ? "near" : "ok";
  return (
    <li className="usage-meter">
      <div className="usage-meter-label">
        <span>{meter.label}</span>
        <span>{limited ? `${meter.show(meter.used)} of ${meter.show(meter.limit)}` : `${meter.show(meter.used)} · no limit`}</span>
      </div>
      {limited ? (
        <div
          className={`usage-bar usage-bar-${tone}`}
          role="progressbar"
          aria-label={meter.label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <span style={{ width: `${percent}%` }} />
        </div>
      ) : null}
    </li>
  );
}
