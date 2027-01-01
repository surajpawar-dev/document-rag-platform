import { FileSearch, ListChecks, ShieldCheck } from "lucide-react";
import { CiteMark } from "../brand/CiteMark";

const prompts = [
  { icon: ListChecks, title: "Summarise my documents", prompt: "Summarize the indexed documents for onboarding a new team member." },
  { icon: ShieldCheck, title: "Find security requirements", prompt: "Find security-related requirements and cite the source chunks." },
  { icon: FileSearch, title: "Spot conflicting facts", prompt: "Compare the uploaded documents and list conflicting facts." }
];

export function WelcomeHeading({ name }: { name?: string }) {
  return (
    <div className="welcome">
      <div className="welcome-mark" aria-hidden="true">
        <CiteMark size={56} />
      </div>
      <h2>{name ? `What can I find for you, ${name}?` : "What can I find for you?"}</h2>
      <p>Ask about your documents, a collection, or anything else. Answers link to their sources.</p>
    </div>
  );
}

export function PromptSuggestions({ onPrompt }: { onPrompt: (prompt: string) => void }) {
  return (
    <div className="prompt-grid">
      {prompts.map(({ icon: Icon, title, prompt }) => (
        <button type="button" key={title} onClick={() => onPrompt(prompt)}>
          <Icon size={16} aria-hidden="true" />
          <span>{title}</span>
        </button>
      ))}
    </div>
  );
}
