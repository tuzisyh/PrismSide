import React, { useState } from 'react';
import { CornerDownRight, Lock, Unlock, X } from 'lucide-react';
import type { ChatImage, LiveSelectionState } from '../../shared/types';

interface SelectionSyncCardProps {
  selection: LiveSelectionState | null;
  syncedImage: ChatImage | null;
  onToggleLock: () => void;
  onClearSelection: () => void;
  onClearSyncedImage: () => void;
  onPreviewImage?: (dataUrl: string) => void;
}

export const SelectionSyncCard: React.FC<SelectionSyncCardProps> = ({
  selection,
  syncedImage,
  onToggleLock,
  onClearSelection,
  onClearSyncedImage,
  onPreviewImage,
}) => {
  const [expanded, setExpanded] = useState(false);

  if (!selection && !syncedImage) return null;

  const canExpand = Boolean(selection && selection.text.length > 36);

  return (
    <div
      className={`sync-inline-strip ${expanded ? 'expanded' : ''}`}
      role="region"
      aria-label="已同步的左侧网页选区"
    >
      <div className="sync-strip-lead">
        {syncedImage ? (
          <div className="sync-strip-thumb-wrap">
            <button
              type="button"
              className="sync-strip-thumb"
              title="点击放大查看框选画面"
              onClick={() => onPreviewImage?.(syncedImage.dataUrl)}
            >
              <img src={syncedImage.dataUrl} alt={syncedImage.name || '框选画面'} />
            </button>
            {selection && (
              <button
                type="button"
                className="sync-strip-thumb-x"
                title="仅移除框选图"
                onClick={onClearSyncedImage}
              >
                <X size={9} />
              </button>
            )}
          </div>
        ) : (
          <CornerDownRight size={13} className="sync-strip-icon" />
        )}

        {selection ? (
          <span
            className={`sync-strip-text ${canExpand ? 'expandable' : ''}`}
            title={canExpand ? '点击展开或收起' : selection.text}
            onClick={() => canExpand && setExpanded((v) => !v)}
          >
            {selection.text}
          </span>
        ) : (
          <span className="sync-strip-text muted">已同步框选画面</span>
        )}
      </div>

      <div className="sync-strip-actions">
        {selection && (
          <button
            type="button"
            className={`sync-strip-btn sync-strip-lock ${selection.locked ? 'locked' : ''}`}
            title={selection.locked ? '已锁定（点此恢复实时同步）' : '锁定选区'}
            onClick={onToggleLock}
          >
            {selection.locked ? <Lock size={11.5} /> : <Unlock size={11.5} />}
          </button>
        )}
        <button
          type="button"
          className="sync-strip-btn"
          title="清除引用"
          onClick={() => {
            if (selection) onClearSelection();
            if (syncedImage) onClearSyncedImage();
          }}
        >
          <X size={13} />
        </button>
      </div>
    </div>
  );
};
