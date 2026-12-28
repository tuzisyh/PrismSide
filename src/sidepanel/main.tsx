import React from 'react';
import ReactDOM from 'react-dom/client';
import 'katex/dist/katex.min.css';
import { App } from './App';
import './styles.css';

interface ErrorBoundaryState {
  error: Error | null;
}

class SidePanelErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            height: '100vh',
            padding: 20,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            textAlign: 'center',
            fontFamily: 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif',
            background: 'var(--canvas, #fafafa)',
            color: 'var(--ink, #17191c)',
          }}
        >
          <strong style={{ fontSize: 15 }}>PrismSide 界面遇到异常</strong>
          <div
            className="selectable-text"
            style={{
              fontSize: 12,
              color: 'var(--ink-muted, #586069)',
              maxWidth: 340,
              wordBreak: 'break-word',
              lineHeight: 1.5,
            }}
          >
            {this.state.error.message || '未知渲染错误'}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary btn-xs"
              onClick={() => this.setState({ error: null })}
            >
              重试渲染
            </button>
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => window.location.reload()}
            >
              重新加载侧栏
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <SidePanelErrorBoundary>
      <App />
    </SidePanelErrorBoundary>
  </React.StrictMode>,
);
