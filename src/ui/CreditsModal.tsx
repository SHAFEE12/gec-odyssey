import React, { useEffect, useState } from 'react';

interface CreditsModalProps {
  open: boolean;
  onClose: () => void;
}

const FEEDBACK_TEMPLATE = `GEC-ODYSSEY v0.1.0-alpha Feedback
1. Device & Browser:
2. Graphics Preset:
3. Gameplay & Visual Notes:
4. Bugs Encountered:`;

export const CreditsModal: React.FC<CreditsModalProps> = ({ open, onClose }) => {
  const [copied, setCopied] = useState(false);
  const rawUrl = import.meta.env.VITE_FEEDBACK_URL as string | undefined;
  const feedbackUrl =
    rawUrl && /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : undefined;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(FEEDBACK_TEMPLATE);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="aaa-overlay" role="dialog" aria-modal="true" aria-label="Credits">
      <div className="aaa-modal aaa-credits-modal">
        <div className="aaa-modal-header">
          <h2 className="aaa-modal-title">Credits &amp; Disclosure</h2>
          <button className="aaa-text-btn" onClick={onClose}>
            Back
          </button>
        </div>

        <div className="aaa-credits-body">
          <div className="aaa-credit-block">
            <div className="aaa-credit-label">Project</div>
            <p>
              GEC-ODYSSEY (v0.1.0-alpha) is an independent student-created 3D campus
              exploration game inspired by Government Engineering College, Sheikhpura. It
              has no official affiliation with the institution.
            </p>
          </div>

          <div className="aaa-credit-block">
            <div className="aaa-credit-label">Campus Architecture &amp; Assets</div>
            <p>
              Buildings, interiors, and layouts are currently provisional representations
              while reference photographs are collected. Environment textures and HDRI
              lighting use CC0 Poly Haven assets; vehicle and avatar models belong to
              their respective creators and open CC-BY licenses listed in{' '}
              <code>/assets/LICENSES.md</code>.
            </p>
          </div>

          <div className="aaa-credit-block">
            <div className="aaa-credit-label">Feedback</div>
            <div className="aaa-credits-actions">
              <button className="aaa-choice" onClick={handleCopy}>
                {copied ? 'Copied template' : 'Copy feedback template'}
              </button>
              {feedbackUrl && (
                <a
                  className="aaa-choice"
                  href={feedbackUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open feedback form
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
