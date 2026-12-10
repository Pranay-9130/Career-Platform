import React, { useCallback, useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import Button from './Button';

/**
 * Asks before a destructive or hard to undo action.
 * Prefer the hook below; render the dialog directly only when the page owns the open state.
 */
export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  onConfirm,
  onCancel,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title={title}
      size="sm"
      footer={(
        <>
          <Button variant="ghost" onClick={onCancel}>{cancelLabel}</Button>
          <Button variant={tone === 'danger' ? 'destructive' : 'primary'} onClick={onConfirm} autoFocus>
            {confirmLabel}
          </Button>
        </>
      )}
    >
      {message ? <p className="text-sm text-slate-600 leading-relaxed">{message}</p> : null}
    </Modal>
  );
}

/**
 * const { confirm, confirmDialog } = useConfirmDialog();
 * if (!(await confirm({ title, message, confirmLabel }))) return;
 * ...and render {confirmDialog} once in the page.
 */
export function useConfirmDialog() {
  const [options, setOptions] = useState(null);
  const resolverRef = useRef(null);

  const settle = useCallback((answer) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setOptions(null);
    resolve?.(answer);
  }, []);

  const confirm = useCallback((next) => new Promise((resolve) => {
    // A second question replaces the first one, which counts as "no".
    resolverRef.current?.(false);
    resolverRef.current = resolve;
    setOptions(next || {});
  }), []);

  useEffect(() => () => {
    resolverRef.current?.(false);
    resolverRef.current = null;
  }, []);

  const confirmDialog = (
    <ConfirmDialog
      isOpen={Boolean(options)}
      {...(options || {})}
      onConfirm={() => settle(true)}
      onCancel={() => settle(false)}
    />
  );

  return { confirm, confirmDialog };
}

export default ConfirmDialog;
