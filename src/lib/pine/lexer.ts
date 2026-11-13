// Pine Script v5 (subset) — Lexer
// Tokenizer with indentation-based blocks, Pine-style line handling.

export type TokType =
  | 'num'
  | 'str'
  | 'color'
  | 'ident'
  | 'op'
  | 'newline'
  | 'indent'
  | 'dedent'
  | 'eof'

export interface Token {
  type: TokType
  value: string
  line: number
  col: number
}

const MULTI_OPS = ['==', '!=', '<=', '>=', ':=', '=>']
const SINGLE_OPS = '+-*/%<>=?:()[]{},.'
const WORD_OPS = ['and', 'or', 'not']

export class PineSyntaxError extends Error {
  line: number
  col: number
  constructor(message: string, line: number, col = 0) {
    super(message)
    this.line = line
    this.col = col
  }
}

export function tokenize(src: string): Token[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n')
  const tokens: Token[] = []
  const indents: number[] = [0]
  let parenDepth = 0
  let firstLineIndent: number | null = null

  for (let li = 0; li < lines.length; li++) {
    const raw = lines[li]
    const lineNo = li + 1

    // Measure indentation (only when not inside parens)
    if (parenDepth === 0) {
      let col = 0
      let j = 0
      while (j < raw.length && (raw[j] === ' ' || raw[j] === '\t')) {
        col += raw[j] === '\t' ? 4 : 1
        j++
      }
      const rest = raw.slice(j)
      // Skip blank lines and comment-only lines entirely
      if (rest === '' || rest.startsWith('//')) continue

      if (firstLineIndent === null) {
        // First meaningful line sets the base indent
        firstLineIndent = col
        indents[0] = col
      }

      if (col > indents[indents.length - 1]) {
        indents.push(col)
        tokens.push({ type: 'indent', value: '', line: lineNo, col })
      } else if (col < indents[indents.length - 1]) {
        while (indents.length > 1 && col < indents[indents.length - 1]) {
          indents.pop()
          tokens.push({ type: 'dedent', value: '', line: lineNo, col })
        }
        if (col !== indents[indents.length - 1]) {
          throw new PineSyntaxError('inconsistent indentation', lineNo, col)
        }
      }
    }

    // Tokenize the rest of the line
    let i = parenDepth === 0 ? skipIndent(raw) : 0
    while (i < raw.length) {
      const c = raw[i]

      // Comments end the logical line
      if (c === '/' && raw[i + 1] === '/') {
        break
      }

      // Strings
      if (c === '"' || c === "'") {
        const quote = c
        let s = ''
        i++
        while (i < raw.length && raw[i] !== quote) {
          if (raw[i] === '\\' && i + 1 < raw.length) {
            s += raw[i + 1] === 'n' ? '\n' : raw[i + 1]
            i += 2
          } else {
            s += raw[i]
            i++
          }
        }
        if (i >= raw.length) throw new PineSyntaxError('unterminated string', lineNo, i)
        i++ // closing quote
        tokens.push({ type: 'str', value: s, line: lineNo, col: i })
        continue
      }

      // Color literal #RGB / #RRGGBB / #RRGGBBAA
      if (c === '#' && /[0-9a-fA-F]/.test(raw[i + 1] || '')) {
        let hex = '#'
        i++
        while (i < raw.length && /[0-9a-fA-F]/.test(raw[i])) {
          hex += raw[i]
          i++
        }
        if (hex.length !== 4 && hex.length !== 7 && hex.length !== 9) {
          throw new PineSyntaxError(`invalid color literal ${hex}`, lineNo, i)
        }
        tokens.push({ type: 'color', value: hex, line: lineNo, col: i })
        continue
      }

      // Numbers
      if (/[0-9]/.test(c)) {
        let n = ''
        while (i < raw.length && /[0-9]/.test(raw[i])) {
          n += raw[i]
          i++
        }
        if (raw[i] === '.' && /[0-9]/.test(raw[i + 1] || '')) {
          n += '.'
          i++
          while (i < raw.length && /[0-9]/.test(raw[i])) {
            n += raw[i]
            i++
          }
        }
        if (raw[i] === 'e' || raw[i] === 'E') {
          let exp = 'e'
          let k = i + 1
          if (raw[k] === '+' || raw[k] === '-') {
            exp += raw[k]
            k++
          }
          if (/[0-9]/.test(raw[k] || '')) {
            while (k < raw.length && /[0-9]/.test(raw[k])) {
              exp += raw[k]
              k++
            }
            n += exp
            i = k
          }
        }
        tokens.push({ type: 'num', value: n, line: lineNo, col: i })
        continue
      }

      // Identifiers / keywords
      if (/[a-zA-Z_]/.test(c)) {
        let id = ''
        while (i < raw.length && /[a-zA-Z0-9_]/.test(raw[i])) {
          id += raw[i]
          i++
        }
        tokens.push({ type: 'ident', value: id, line: lineNo, col: i })
        continue
      }

      // Operators
      const two = raw.slice(i, i + 2)
      if (MULTI_OPS.includes(two)) {
        tokens.push({ type: 'op', value: two, line: lineNo, col: i })
        i += 2
        continue
      }
      if (SINGLE_OPS.includes(c)) {
        tokens.push({ type: 'op', value: c, line: lineNo, col: i })
        if (c === '(' || c === '[') parenDepth++
        if (c === ')' || c === ']') parenDepth = Math.max(0, parenDepth - 1)
        i++
        continue
      }

      if (c === ' ' || c === '\t') {
        i++
        continue
      }

      throw new PineSyntaxError(`unexpected character '${c}'`, lineNo, i)
    }

    if (parenDepth !== 0) {
      // Inside parens: newline suppressed (multi-line call arguments allowed)
      const trimmed = raw.slice(skipIndent(raw)).trimEnd()
      if (
        trimmed !== '' &&
        !trimmed.endsWith(',') &&
        !trimmed.endsWith('(') &&
        !trimmed.endsWith('[')
      ) {
        // lenient: allow continuation even without trailing comma
      }
    } else {
      tokens.push({ type: 'newline', value: '', line: lineNo, col: raw.length })
    }
  }

  // Close remaining indents
  const lastLine = lines.length
  while (indents.length > 1) {
    indents.pop()
    tokens.push({ type: 'dedent', value: '', line: lastLine, col: 0 })
  }
  tokens.push({ type: 'eof', value: '', line: lastLine, col: 0 })
  return tokens
}

function skipIndent(raw: string): number {
  let i = 0
  while (i < raw.length && (raw[i] === ' ' || raw[i] === '\t')) i++
  return i
}

export function isWordOp(value: string): boolean {
  return WORD_OPS.includes(value)
}

export function getMetaVersion(src: string): number {
  const m = src.match(/\/\/\s*@version\s*=\s*(\d+)/)
  return m ? parseInt(m[1], 10) : 5
}
