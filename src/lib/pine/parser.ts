// Pine Script v5 (subset) — Parser
// Recursive-descent parser producing an AST.

import { Token, tokenize, PineSyntaxError } from './lexer'

// ---------- AST ----------

export interface NumExpr {
  k: 'num'
  v: number
  id: number
}
export interface StrExpr {
  k: 'str'
  v: string
  id: number
}
export interface ColorExpr {
  k: 'color'
  v: string
  id: number
}
export interface BoolExpr {
  k: 'bool'
  v: boolean
  id: number
}
export interface NaExpr {
  k: 'na'
  id: number
}
export interface IdentExpr {
  k: 'ident'
  name: string
  id: number
}
export interface MemberExpr {
  k: 'member'
  obj: Expr
  name: string
  id: number
}
export interface CallExpr {
  k: 'call'
  callee: Expr
  args: ArgExpr[]
  id: number
}
export interface IndexExpr {
  k: 'index'
  obj: Expr
  idx: Expr
  id: number
}
export interface BinExpr {
  k: 'bin'
  op: string
  l: Expr
  r: Expr
  id: number
}
export interface UnExpr {
  k: 'un'
  op: string
  e: Expr
  id: number
}
export interface TernExpr {
  k: 'tern'
  c: Expr
  a: Expr
  b: Expr
  id: number
}
export interface ArrExpr {
  k: 'arr'
  items: Expr[]
  id: number
}

export type Expr =
  | NumExpr
  | StrExpr
  | ColorExpr
  | BoolExpr
  | NaExpr
  | IdentExpr
  | MemberExpr
  | CallExpr
  | IndexExpr
  | BinExpr
  | UnExpr
  | TernExpr
  | ArrExpr

export interface ArgExpr {
  name?: string
  expr: Expr
}

export interface DeclStmt {
  k: 'decl'
  name: string
  isVar: boolean
  typeAnn?: string
  expr: Expr
  line: number
}
export interface ReassignStmt {
  k: 'reassign'
  name: string
  expr: Expr
  line: number
}
export interface TupleDeclStmt {
  k: 'tupleDecl'
  names: string[]
  isVar: boolean
  expr: Expr
  line: number
}
export interface ExprStmt {
  k: 'exprstmt'
  expr: Expr
  line: number
}
export interface IfStmt {
  k: 'if'
  branches: { cond: Expr | null; body: Stmt[] }[]
  line: number
}
export interface ForStmt {
  k: 'for'
  loopVar: string
  from: Expr
  to: Expr
  step: Expr | null
  body: Stmt[]
  line: number
}
export interface FuncDefStmt {
  k: 'funcdef'
  name: string
  params: string[]
  body: Stmt[]
  ret: Expr | null
  line: number
}

export type Stmt =
  | DeclStmt
  | ReassignStmt
  | TupleDeclStmt
  | ExprStmt
  | IfStmt
  | ForStmt
  | FuncDefStmt

export interface Program {
  stmts: Stmt[]
}

// ---------- Parser ----------

let nodeIdCounter = 1
function nextId(): number {
  return nodeIdCounter++
}

export function resetNodeIds() {
  nodeIdCounter = 1
}

export class Parser {
  private tokens: Token[]
  private pos = 0

  constructor(src: string) {
    this.tokens = tokenize(src)
  }

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)]
  }
  private next(): Token {
    const t = this.tokens[this.pos]
    if (t.type !== 'eof') this.pos++
    return t
  }
  private isOp(v: string, offset = 0): boolean {
    const t = this.peek(offset)
    return t.type === 'op' && t.value === v
  }
  private isIdent(v?: string, offset = 0): boolean {
    const t = this.peek(offset)
    if (t.type !== 'ident') return false
    return v === undefined || t.value === v
  }
  private expectOp(v: string): Token {
    const t = this.peek()
    if (t.type !== 'op' || t.value !== v) {
      throw new PineSyntaxError(`expected '${v}' but found '${t.value || t.type}'`, t.line, t.col)
    }
    return this.next()
  }
  private expectIdent(): string {
    const t = this.peek()
    if (t.type !== 'ident') {
      throw new PineSyntaxError(`expected identifier but found '${t.value || t.type}'`, t.line, t.col)
    }
    return this.next().value
  }
  private skipNewlines() {
    while (this.peek().type === 'newline') this.next()
  }
  private skipSeparators() {
    // newlines and semicolon-like handling — Pine only uses newlines
    while (this.peek().type === 'newline') this.next()
  }

  parseProgram(): Program {
    const stmts: Stmt[] = []
    this.skipSeparators()
    while (this.peek().type !== 'eof') {
      const stmt = this.parseStatement()
      if (stmt) stmts.push(stmt)
      this.skipSeparators()
    }
    return { stmts }
  }

  private parseStatement(): Stmt | null {
    const t = this.peek()

    if (t.type === 'dedent' || t.type === 'eof') return null

    // var declarations
    if (this.isIdent('var') || this.isIdent('varip')) {
      this.next()
      let typeAnn: string | undefined
      if (this.isIdent() && ['float', 'int', 'bool', 'string', 'color'].includes(this.peek().value)) {
        typeAnn = this.next().value
      }
      const name = this.expectIdent()
      if (!this.isOp('=')) {
        const tt = this.peek()
        throw new PineSyntaxError(`expected '=' in var declaration`, tt.line, tt.col)
      }
      this.next()
      const expr = this.parseExpr()
      return { k: 'decl', name, isVar: true, typeAnn, expr, line: t.line }
    }

    // tuple destructuring: [a, b, c] = expr
    if (this.isOp('[')) {
      this.next()
      const names: string[] = []
      while (!this.isOp(']')) {
        if (this.peek().type === 'newline') {
          this.next()
          continue
        }
        names.push(this.expectIdent())
        if (this.isOp(',')) this.next()
      }
      this.expectOp(']')
      this.expectOp('=')
      const expr = this.parseExpr()
      return { k: 'tupleDecl', names, isVar: false, expr, line: t.line }
    }

    // function definition: name(params) =>
    if (
      t.type === 'ident' &&
      this.isOp('(', 1) &&
      this.looksLikeFuncDef()
    ) {
      const name = this.next().value
      this.expectOp('(')
      const params: string[] = []
      while (!this.isOp(')')) {
        if (this.peek().type === 'newline') {
          this.next()
          continue
        }
        params.push(this.expectIdent())
        if (this.isOp(',')) this.next()
      }
      this.expectOp(')')
      this.expectOp('=>')
      // single-line body
      if (this.peek().type !== 'newline') {
        const expr = this.parseExpr()
        return { k: 'funcdef', name, params, body: [], ret: expr, line: t.line }
      }
      // indented block body
      this.skipNewlines()
      if (this.peek().type !== 'indent') {
        throw new PineSyntaxError(`expected indented function body`, this.peek().line)
      }
      this.next()
      const body = this.parseBlock()
      return { k: 'funcdef', name, params, body, ret: null, line: t.line }
    }

    // if statement
    if (this.isIdent('if')) {
      return this.parseIf()
    }

    // for statement
    if (this.isIdent('for')) {
      return this.parseFor()
    }

    // expression / assignment statement
    const expr = this.parseExpr()
    if (this.isOp('=')) {
      // declaration
      if (expr.k !== 'ident') {
        throw new PineSyntaxError(`invalid assignment target`, t.line, t.col)
      }
      this.next()
      const value = this.parseExpr()
      return { k: 'decl', name: (expr as IdentExpr).name, isVar: false, expr: value, line: t.line }
    }
    if (this.isOp(':=')) {
      if (expr.k !== 'ident') {
        throw new PineSyntaxError(`invalid reassignment target`, t.line, t.col)
      }
      this.next()
      const value = this.parseExpr()
      return { k: 'reassign', name: (expr as IdentExpr).name, expr: value, line: t.line }
    }
    return { k: 'exprstmt', expr, line: t.line }
  }

  private looksLikeFuncDef(): boolean {
    // scan ahead from '(' to find matching ')' followed by '=>'
    let depth = 0
    let offset = 1
    for (let guard = 0; guard < 200; guard++) {
      const t = this.peek(offset)
      if (t.type === 'eof') return false
      if (t.type === 'op' && (t.value === '(' || t.value === '[')) depth++
      if (t.type === 'op' && (t.value === ')' || t.value === ']')) {
        depth--
        if (depth === 0) {
          const after = this.peek(offset + 1)
          return after.type === 'op' && after.value === '=>'
        }
      }
      offset++
    }
    return false
  }

  private parseIf(): Stmt {
    const lineTok = this.next() // 'if'
    const cond = this.parseExpr()
    const branches: { cond: Expr | null; body: Stmt[] }[] = []

    this.skipNewlines()
    if (this.peek().type !== 'indent') {
      throw new PineSyntaxError(`expected indented block after 'if'`, this.peek().line)
    }
    this.next()
    branches.push({ cond, body: this.parseBlock() })

    // else / else if chain (at same level)
    while (this.peek().type === 'newline') this.next()
    while (this.isIdent('else')) {
      this.next()
      if (this.isIdent('if')) {
        this.next()
        const cond2 = this.parseExpr()
        this.skipNewlines()
        if (this.peek().type !== 'indent') {
          throw new PineSyntaxError(`expected indented block after 'else if'`, this.peek().line)
        }
        this.next()
        branches.push({ cond: cond2, body: this.parseBlock() })
        while (this.peek().type === 'newline') this.next()
        continue
      }
      this.skipNewlines()
      if (this.peek().type !== 'indent') {
        throw new PineSyntaxError(`expected indented block after 'else'`, this.peek().line)
      }
      this.next()
      branches.push({ cond: null, body: this.parseBlock() })
      break
    }
    return { k: 'if', branches, line: lineTok.line }
  }

  private parseFor(): Stmt {
    const lineTok = this.next() // 'for'
    const loopVar = this.expectIdent()
    this.expectOp('=')
    const from = this.parseExpr()
    if (!this.isIdent('to')) {
      throw new PineSyntaxError(`expected 'to' in for loop`, this.peek().line)
    }
    this.next()
    const to = this.parseExpr()
    let step: Expr | null = null
    if (this.isIdent('by')) {
      this.next()
      step = this.parseExpr()
    }
    this.skipNewlines()
    if (this.peek().type !== 'indent') {
      throw new PineSyntaxError(`expected indented block after 'for'`, this.peek().line)
    }
    this.next()
    const body = this.parseBlock()
    return { k: 'for', loopVar, from, to, step, body, line: lineTok.line }
  }

  private parseBlock(): Stmt[] {
    const stmts: Stmt[] = []
    while (true) {
      while (this.peek().type === 'newline') this.next()
      const t = this.peek()
      if (t.type === 'dedent' || t.type === 'eof') break
      const stmt = this.parseStatement()
      if (stmt) stmts.push(stmt)
    }
    if (this.peek().type === 'dedent') this.next()
    return stmts
  }

  // ---------- Expressions ----------

  parseExpr(): Expr {
    return this.parseTernary()
  }

  private parseTernary(): Expr {
    const cond = this.parseOr()
    if (this.isOp('?')) {
      const id = nextId()
      this.next()
      const a = this.parseExpr()
      if (!this.isOp(':')) {
        throw new PineSyntaxError(`expected ':' in ternary expression`, this.peek().line)
      }
      this.next()
      const b = this.parseExpr()
      return { k: 'tern', c: cond, a, b, id }
    }
    return cond
  }

  private parseOr(): Expr {
    let l = this.parseAnd()
    while (this.isIdent('or')) {
      const id = nextId()
      this.next()
      const r = this.parseAnd()
      l = { k: 'bin', op: 'or', l, r, id }
    }
    return l
  }

  private parseAnd(): Expr {
    let l = this.parseComparison()
    while (this.isIdent('and')) {
      const id = nextId()
      this.next()
      const r = this.parseComparison()
      l = { k: 'bin', op: 'and', l, r, id }
    }
    return l
  }

  private parseComparison(): Expr {
    let l = this.parseAdditive()
    while (true) {
      const t = this.peek()
      if (t.type === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(t.value)) {
        const id = nextId()
        this.next()
        const r = this.parseAdditive()
        l = { k: 'bin', op: t.value, l, r, id }
      } else break
    }
    return l
  }

  private parseAdditive(): Expr {
    let l = this.parseMultiplicative()
    while (this.isOp('+') || this.isOp('-')) {
      const op = this.next().value
      const r = this.parseMultiplicative()
      l = { k: 'bin', op, l, r, id: nextId() }
    }
    return l
  }

  private parseMultiplicative(): Expr {
    let l = this.parseUnary()
    while (this.isOp('*') || this.isOp('/') || this.isOp('%')) {
      const op = this.next().value
      const r = this.parseUnary()
      l = { k: 'bin', op, l, r, id: nextId() }
    }
    return l
  }

  private parseUnary(): Expr {
    if (this.isOp('-')) {
      this.next()
      const e = this.parseUnary()
      return { k: 'un', op: '-', e, id: nextId() }
    }
    if (this.isIdent('not')) {
      this.next()
      const e = this.parseUnary()
      return { k: 'un', op: 'not', e, id: nextId() }
    }
    return this.parsePostfix()
  }

  private parsePostfix(): Expr {
    let e = this.parsePrimary()
    while (true) {
      if (this.isOp('[')) {
        this.next()
        const idx = this.parseExpr()
        this.expectOp(']')
        e = { k: 'index', obj: e, idx, id: nextId() }
        continue
      }
      if (this.isOp('.') && this.peek(1).type === 'ident') {
        this.next()
        const name = this.next().value
        e = { k: 'member', obj: e, name, id: nextId() }
        continue
      }
      if (this.isOp('(')) {
        this.next()
        const args: ArgExpr[] = []
        while (!this.isOp(')')) {
          if (this.peek().type === 'newline') {
            this.next()
            continue
          }
          // named argument: ident '=' (but not '==')
          if (
            this.peek().type === 'ident' &&
            this.isOp('=', 1) &&
            !this.isOp('==', 1)
          ) {
            const name = this.next().value
            this.next() // '='
            args.push({ name, expr: this.parseExpr() })
          } else {
            args.push({ expr: this.parseExpr() })
          }
          if (this.isOp(',')) this.next()
        }
        this.expectOp(')')
        e = { k: 'call', callee: e, args, id: nextId() }
        continue
      }
      break
    }
    return e
  }

  private parsePrimary(): Expr {
    const t = this.peek()
    switch (t.type) {
      case 'num':
        this.next()
        return { k: 'num', v: parseFloat(t.value), id: nextId() }
      case 'str':
        this.next()
        return { k: 'str', v: t.value, id: nextId() }
      case 'color':
        this.next()
        return { k: 'color', v: t.value, id: nextId() }
      case 'ident': {
        if (t.value === 'true') {
          this.next()
          return { k: 'bool', v: true, id: nextId() }
        }
        if (t.value === 'false') {
          this.next()
          return { k: 'bool', v: false, id: nextId() }
        }
        if (t.value === 'na') {
          this.next()
          return { k: 'na', id: nextId() }
        }
        // 'if' expression used as value (x = if cond ... ) — limited support:
        if (t.value === 'if') {
          return this.parseIfAsExpr()
        }
        this.next()
        return { k: 'ident', name: t.value, id: nextId() }
      }
      case 'op':
        if (t.value === '(') {
          this.next()
          const e = this.parseExpr()
          this.expectOp(')')
          return e
        }
        if (t.value === '[') {
          // tuple/array literal expression: [a, b, ...]
          this.next()
          const items: Expr[] = []
          while (!this.isOp(']')) {
            if (this.peek().type === 'newline') {
              this.next()
              continue
            }
            items.push(this.parseExpr())
            if (this.isOp(',')) this.next()
          }
          this.expectOp(']')
          return { k: 'arr', items, id: nextId() }
        }
        break
    }
    throw new PineSyntaxError(
      `unexpected token '${t.value || t.type}'`,
      t.line,
      t.col
    )
  }

  // Limited support for `x = if cond ...` as an expression with a block returning last value
  private parseIfAsExpr(): Expr {
    // Reuse statement parsing and wrap result — evaluate at runtime via special node
    const stmt = this.parseIf()
    return { k: 'ifexpr', stmt, id: nextId() } as unknown as Expr
  }
}

// Extend Expr with 'ifexpr' at runtime via cast above; declare its type here:
export interface IfExpr {
  k: 'ifexpr'
  stmt: IfStmt
  id: number
}

export function parse(src: string): Program {
  resetNodeIds()
  const parser = new Parser(src)
  return parser.parseProgram()
}

export function collectNodeIds(program: Program): Set<number> {
  const ids = new Set<number>()
  const visitExpr = (e: unknown) => {
    const node = e as { id?: number; [key: string]: unknown }
    if (!node || typeof node !== 'object') return
    if (typeof node.id === 'number') ids.add(node.id)
    for (const key of Object.keys(node)) {
      const v = node[key]
      if (Array.isArray(v)) v.forEach(visitExpr)
      else if (v && typeof v === 'object') visitExpr(v)
    }
  }
  const visitStmt = (s: unknown) => visitExpr(s)
  program.stmts.forEach(visitStmt)
  return ids
}
