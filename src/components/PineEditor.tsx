'use client'

// CodeMirror-based Pine Script editor with custom highlighting
import { useMemo } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { StreamLanguage, LanguageSupport } from '@codemirror/language'
import { EditorView } from '@codemirror/view'

function pineStream() {
  const KEYWORDS = new Set([
    'if', 'else', 'for', 'to', 'by', 'var', 'varip', 'and', 'or', 'not', 'true', 'false', 'na',
    'import', 'export', 'switch', 'while', 'break', 'continue',
  ])
  const NAMESPACES = new Set([
    'ta', 'math', 'str', 'color', 'input', 'strategy', 'plot', 'shape', 'location', 'size',
    'barstate', 'syminfo', 'display', 'hline', 'format', 'request', 'label', 'line', 'box',
    'table', 'alert', 'text', 'position', 'extend', 'xloc', 'yloc', 'barmerge', 'adjust',
    'currency', 'scale', 'session', 'order',
  ])
  const BUILTINS = new Set([
    'indicator', 'strategy', 'overlay', 'plot', 'plotshape', 'plotchar', 'plotarrow', 'plotcandle',
    'plotbar', 'hline', 'fill', 'bgcolor', 'barcolor', 'alertcondition', 'alert', 'nz', 'na',
    'fixna', 'fixnan', 'time', 'time_close', 'year', 'month', 'dayofmonth', 'dayofweek', 'hour',
    'minute', 'second', 'bar_index', 'last_bar_index', 'close', 'open', 'high', 'low', 'volume',
    'hl2', 'hlc3', 'ohlc4', 'tr', 'crossover', 'crossunder', 'cross', 'sma', 'ema', 'rma', 'wma',
    'rsi', 'macd', 'atr', 'stoch', 'highest', 'lowest', 'change', 'cum', 'vwap', 'stdev', 'bb',
    'supertrend', 'linreg', 'barssince', 'valuewhen', 'rising', 'falling', 'obv', 'input', 'max_bars_back',
  ])
  return StreamLanguage.define({
    name: 'pine',
    token(stream) {
      // comments
      if (stream.match('//')) {
        stream.skipToEnd()
        return 'comment'
      }
      // strings
      if (stream.match(/"(?:[^"\\]|\\.)*?"/) || stream.match(/'(?:[^'\\]|\\.)*?'/)) {
        return 'string'
      }
      // color literals
      if (stream.match(/#[0-9a-fA-F]{3,8}\b/)) {
        return 'atom'
      }
      // numbers
      if (stream.match(/\d+(\.\d+)?([eE][+-]?\d+)?/)) {
        return 'number'
      }
      // identifiers
      if (stream.match(/[a-zA-Z_][a-zA-Z0-9_]*/)) {
        const word = stream.current()
        if (KEYWORDS.has(word)) return 'keyword'
        if (NAMESPACES.has(word)) return 'namespace'
        if (BUILTINS.has(word)) return 'builtin'
        // check next char for namespace usage e.g. ta.sma
        return 'variableName'
      }
      // operators
      if (stream.match(':=') || stream.match('=>') || stream.match('==') || stream.match('!=') || stream.match('<=') || stream.match('>=')) {
        return 'operator'
      }
      if (stream.match(/[+\-*/%<>?:=(){}\[\],.]/)) {
        return 'operator'
      }
      stream.next()
      return null
    },
  })
}

const pineLang = new LanguageSupport(pineStream())

// dark/light highlighting themes via EditorView.theme + highlight classes
const pineHighlight = EditorView.theme({
  '&': { color: '#d1d4dc' },
  '.cm-keyword': { color: '#ff7b53' },
  '.cm-namespace': { color: '#c792ea' },
  '.cm-builtin': { color: '#4fc3f7' },
  '.cm-string': { color: '#a5d6a7' },
  '.cm-number': { color: '#ffca7a' },
  '.cm-comment': { color: '#5c6370', fontStyle: 'italic' },
  '.cm-atom': { color: '#ffca7a' },
  '.cm-operator': { color: '#89ddff' },
  '.cm-variableName': { color: '#d1d4dc' },
  '.cm-line': { direction: 'ltr', textAlign: 'left' },
  '.cm-content': { direction: 'ltr' },
})

const pineHighlightLight = EditorView.theme({
  '&': { color: '#24292e', backgroundColor: '#ffffff' },
  '.cm-gutters': { backgroundColor: '#f0f2f7', color: '#8b8f9a', border: 'none' },
  '.cm-activeLine': { backgroundColor: 'rgba(41,98,255,0.06)' },
  '.cm-keyword': { color: '#d12f1f' },
  '.cm-namespace': { color: '#9c27b0' },
  '.cm-builtin': { color: '#0b7285' },
  '.cm-string': { color: '#22863a' },
  '.cm-number': { color: '#b25f00' },
  '.cm-comment': { color: '#8a9099', fontStyle: 'italic' },
  '.cm-atom': { color: '#b25f00' },
  '.cm-operator': { color: '#0b7285' },
  '.cm-variableName': { color: '#24292e' },
  '.cm-line': { direction: 'ltr', textAlign: 'left' },
  '.cm-content': { direction: 'ltr' },
})

export interface PineEditorProps {
  value: string
  onChange?: (v: string) => void
  readOnly?: boolean
  minHeight?: string
  theme?: 'dark' | 'light'
}

export function PineEditor({ value, onChange, readOnly, minHeight = '220px', theme = 'dark' }: PineEditorProps) {
  const extensions = useMemo(
    () => [pineLang, theme === 'light' ? pineHighlightLight : pineHighlight, EditorView.lineWrapping],
    [theme]
  )
  return (
    <div dir="ltr" style={{ minHeight }} className="overflow-hidden rounded-md border border-border">
      <CodeMirror
        value={value}
        onChange={(v) => onChange?.(v)}
        readOnly={readOnly}
        extensions={extensions}
        basicSetup={{
          lineNumbers: true,
          highlightActiveLine: !readOnly,
          foldGutter: false,
          autocompletion: false,
          bracketMatching: true,
          closeBrackets: true,
          highlightSelectionMatches: false,
          tabSize: 4,
        }}
        theme={theme === 'light' ? 'light' : 'dark'}
        height={minHeight}
        style={{ fontSize: 13 }}
      />
    </div>
  )
}
