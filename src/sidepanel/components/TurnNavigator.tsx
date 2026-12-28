import React, { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpToLine } from 'lucide-react';

export interface TurnNavItem {
  id: string;
  index: number;
  preview: string;
}

interface TurnNavigatorProps {
  turns: TurnNavItem[];
  activeTurnIndex: number;
  onJumpToTurn: (msgId: string) => void;
  onScrollTop: () => void;
  onScrollBottom: () => void;
}

/**
 * Ultra-minimal Kimi-inspired left quick-jump tick rail.
 * Resting state: whisper-thin horizontal ticks (active turn highlighted wider/darker).
 * Hover state: frosted floating question outline popover for one-click jump to any turn.
 */
export const TurnNavigator: React.FC<TurnNavigatorProps> = ({
  turns,
  activeTurnIndex,
  onJumpToTurn,
  onScrollTop,
  onScrollBottom,
}) => {
  const [expanded, setExpanded] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  if (turns.length < 2) return null;

  const openMenu = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setExpanded(true);
  };

  const scheduleClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setExpanded(false);
    }, 180);
  };

  const compactTicks = turns.length > 16;

  return (
    <div
      className={`turn-nav-wrap ${expanded ? 'expanded' : ''}`}
      onMouseEnter={openMenu}
      onMouseLeave={scheduleClose}
    >
      <div
        className={`turn-nav-rail ${compactTicks ? 'compact' : ''}`}
        role="navigation"
        aria-label="对话提问快速定位"
      >
        {turns.map((turn) => {
          const isActive = turn.index === activeTurnIndex;
          return (
            <button
              key={turn.id}
              type="button"
              className={`turn-nav-tick ${isActive ? 'active' : ''}`}
              title={`第 ${turn.index + 1} 问：${turn.preview}`}
              aria-label={`跳到第 ${turn.index + 1} 问`}
              onClick={() => {
                onJumpToTurn(turn.id);
                setExpanded(false);
              }}
            >
              <span className="turn-nav-dash" />
            </button>
          );
        })}
      </div>

      {expanded && (
        <div
          className="turn-nav-popover"
          onMouseEnter={openMenu}
          onMouseLeave={scheduleClose}
        >
          <div className="turn-nav-pop-head">
            <span>提问目录 · {turns.length} 轮</span>
            <div className="turn-nav-pop-tools">
              <button
                type="button"
                className="turn-nav-micro-btn"
                title="回到顶部"
                onClick={() => {
                  onScrollTop();
                  setExpanded(false);
                }}
              >
                <ArrowUpToLine size={11} />
              </button>
              <button
                type="button"
                className="turn-nav-micro-btn"
                title="回到底部"
                onClick={() => {
                  onScrollBottom();
                  setExpanded(false);
                }}
              >
                <ArrowDownToLine size={11} />
              </button>
            </div>
          </div>

          <div className="turn-nav-pop-list">
            {turns.map((turn) => {
              const isActive = turn.index === activeTurnIndex;
              return (
                <button
                  key={turn.id}
                  type="button"
                  className={`turn-nav-pop-item ${isActive ? 'active' : ''}`}
                  title={turn.preview}
                  onClick={() => {
                    onJumpToTurn(turn.id);
                    setExpanded(false);
                  }}
                >
                  <span className="turn-nav-pop-num">{turn.index + 1}</span>
                  <span className="turn-nav-pop-text">{turn.preview}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
