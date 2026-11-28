import { useState } from "react";

/** A drop area for files. It only lists their names: nothing is uploaded. */
export function FileDrop({ files, onChange }: { files: string[]; onChange: (names: string[]) => void }) {
  const [over, setOver] = useState(false);
  const add = (list: FileList | null) => {
    if (!list) return;
    onChange([...new Set([...files, ...[...list].map((f) => f.name)])]);
  };
  return (
    <div>
      <label
        className={over ? "drop over" : "drop"}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          add(e.dataTransfer.files);
        }}
      >
        <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
          <path
            d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <strong>Drop the brief, contract or mockups here</strong>
        <span className="muted">or click to choose files · PDF, PNG, DOCX up to 20 MB</span>
        <input type="file" multiple className="visually-hidden" onChange={(e) => add(e.target.files)} />
      </label>
      {files.length > 0 && (
        <ul className="file-list">
          {files.map((f) => (
            <li key={f}>
              <span className="file-icon" aria-hidden="true">
                {f.split(".").pop()?.toUpperCase().slice(0, 4)}
              </span>
              <span>{f}</span>
              <button
                type="button"
                className="link-button"
                onClick={() => onChange(files.filter((x) => x !== f))}
                aria-label={`Remove ${f}`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
