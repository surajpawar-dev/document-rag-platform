import { Download, KeyRound } from "lucide-react";
import { CopyButton } from "../ui/CopyButton";

function saveAsFile(codes: string[]) {
  const text = `Groundly recovery codes\nEach code works once, in place of a code from your app.\n\n${codes.join("\n")}\n`;
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "groundly-recovery-codes.txt";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** New recovery codes, shown once, with ways to keep them. */
export function RecoveryCodesBox({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  return (
    <div className="new-key" role="status">
      <div className="new-key-head">
        <KeyRound size={16} aria-hidden="true" />
        <strong>Keep these recovery codes somewhere safe. Each one works once if you lose your phone, and you won't see them again.</strong>
      </div>
      <ol className="recovery-codes">
        {codes.map((code) => (
          <li key={code}>
            <code>{code}</code>
          </li>
        ))}
      </ol>
      <div className="account-form-actions is-start">
        <CopyButton text={codes.join("\n")} label="Copy codes" shownLabel="Copy" showText className="secondary-button compact" />
        <button type="button" className="secondary-button compact" onClick={() => saveAsFile(codes)}>
          <Download size={14} aria-hidden="true" />
          Save as file
        </button>
      </div>
      <button type="button" className="link-button" onClick={onDone}>
        I've saved them
      </button>
    </div>
  );
}
