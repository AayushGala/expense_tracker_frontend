import { useState } from 'react';

/** What matters least, behind its title; a press opens it. */
export default function Fold({ title, text, isOpenAtFirst = false, children }) {
  const [isOpen, setIsOpen] = useState(isOpenAtFirst);
  return (
    <section>
      <button
        type="button"
        onClick={() => setIsOpen((o) => !o)}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-3 rounded-2xl bg-white px-5 py-3.5 text-left shadow-sm ring-1 ring-gray-200/60 focus-highlight hover:bg-gray-50/80 transition-colors"
      >
        <span>
          <span className="block text-sm font-semibold text-gray-600">{title}</span>
          {text && <span className="block text-xs text-gray-400">{text}</span>}
        </span>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className={`h-5 w-5 shrink-0 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
        </svg>
      </button>
      {isOpen && <div className="mt-3">{children}</div>}
    </section>
  );
}
