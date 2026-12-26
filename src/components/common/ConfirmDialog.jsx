import Modal from './Modal';

// A question before something is done. `onConfirm` runs after it closed.
export default function ConfirmDialog({ title, text, action, cancel = 'Cancel', onConfirm, onClose }) {
  return (
    <Modal isOpen onClose={onClose} title={title} maxWidth="max-w-sm">
      <p className="text-sm text-gray-600">{text}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition-colors"
        >
          {cancel}
        </button>
        <button
          type="button"
          onClick={() => { onClose(); onConfirm(); }}
          className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover transition-colors"
        >
          {action}
        </button>
      </div>
    </Modal>
  );
}
