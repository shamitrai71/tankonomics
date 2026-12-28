/**
 * A small interpreter for firestore.rules, so the real rules file can be
 * tested without Google's emulator. It covers the parts of the language this
 * file uses. It is a stand-in: Google's own check at deploy time still decides.
 */
type Tok = { t: string; v: any };
class RuleError extends Error {}
export class Time { constructor(public ms: number) {} }
class MapDiff { constructor(public a: any, public b: any) {} }
class RSet { constructor(public v: any[]) {} }
const eq = (a: any, b: any): boolean => {
  if (a instanceof Time && b instanceof Time) return a.ms === b.ms;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => eq(x, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object" && !(a instanceof Time) && !(b instanceof Time)) {
    const k = Object.keys(a); return k.length === Object.keys(b).length && k.every((x) => x in b && eq(a[x], b[x]));
  }
  return a === b;
};
function lex(src: string): Tok[] {
  const out: Tok[] = []; let i = 0;
  const s = src.replace(/\/\/[^\n]*/g, (m, o) => (src.slice(src.lastIndexOf("\n", o) + 1, o).match(/'/g) || []).length % 2 ? m : "");
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "'" || c === '"') { let j = i + 1, v = ""; while (s[j] !== c) { if (s[j] === "\\") { v += s[j + 1]; j += 2; } else v += s[j++]; } out.push({ t: "str", v }); i = j + 1; continue; }
    const prev = out[out.length - 1];
    if (c === "/" && prev && (prev.v === "match" || prev.v === "(") && /[/\w{]/.test(s[i + 1])) { // a path
      let j = i, d = 0; const parts: any[] = [];
      let lit = "";
      while (j < s.length) {
        if (s.startsWith("$(", j)) { let k = j + 2; d = 1; while (d) { if (s[k] === "(") d++; if (s[k] === ")") d--; k++; } parts.push(lit); lit = ""; parts.push(lex(s.slice(j + 2, k - 1))); j = k; continue; }
        if (/[\s)]/.test(s[j])) break;
        lit += s[j++];
      }
      parts.push(lit); out.push({ t: "path", v: parts }); i = j; continue;
    }
    const m = /^(\d+|[A-Za-z_]\w*|&&|\|\||==|!=|<=|>=|[-+*/%<>!?:.,;(){}\[\]=])/.exec(s.slice(i));
    if (!m) throw new Error("Cannot read rules near: " + s.slice(i, i + 40));
    out.push(/^\d/.test(m[0]) ? { t: "num", v: Number(m[0]) } : { t: /^\w/.test(m[0]) ? "id" : "op", v: m[0] }); i += m[0].length;
  }
  return out;
}
type Fn = { params: string[]; lets: [string, any][]; body: any; scope: Block };
type Block = { path: string; parent: Block | null; fns: Map<string, Fn>; allows: { ops: string[]; cond: any }[]; kids: Block[] };
class Parser {
  i = 0; constructor(public k: Tok[]) {}
  get v() { return this.k[this.i]?.v; }
  eat(v: string) { if (this.v !== v || this.k[this.i].t === "str") throw new Error(`Rules: expected ${v}, found ${this.v} (${this.k.slice(Math.max(0, this.i - 6), this.i + 3).map((x) => x.v).join(" ")})`); return this.k[this.i++]; }
  is(v: string) { return this.v === v && this.k[this.i].t !== "str"; }
  block(parent: Block | null, path: string): Block {
    const b: Block = { path, parent, fns: new Map(), allows: [], kids: [] };
    this.eat("{");
    while (!this.is("}")) {
      if (this.is("match")) { this.i++; const p = this.k[this.i++]; b.kids.push(this.block(b, p.v[0])); }
      else if (this.is("function")) {
        this.i++; const name = this.k[this.i++].v; this.eat("("); const params: string[] = [];
        while (!this.is(")")) { params.push(this.k[this.i++].v); if (this.is(",")) this.i++; }
        this.eat(")"); this.eat("{"); const lets: [string, any][] = [];
        while (this.is("let")) { this.i++; const n = this.k[this.i++].v; this.eat("="); lets.push([n, this.expr()]); this.eat(";"); }
        this.eat("return"); const body = this.expr(); this.eat(";"); this.eat("}");
        if (b.fns.has(name)) throw new Error("Rules: function defined twice: " + name);
        b.fns.set(name, { params, lets, body, scope: b });
      } else {
        this.eat("allow"); const ops = [this.k[this.i++].v]; while (this.is(",")) { this.i++; ops.push(this.k[this.i++].v); }
        this.eat(":"); this.eat("if"); b.allows.push({ ops, cond: this.expr() }); this.eat(";");
      }
    }
    this.eat("}"); return b;
  }
  expr(): any { const c = this.bin(0); if (this.is("?")) { this.i++; const a = this.expr(); this.eat(":"); return ["if", c, a, this.expr()]; } return c; }
  static L = [["||"], ["&&"], ["==", "!="], ["<", ">", "<=", ">=", "in", "is"], ["+", "-"], ["*", "/", "%"]];
  bin(l: number): any {
    if (l === Parser.L.length) return this.unary();
    let a = this.bin(l + 1);
    while (this.i < this.k.length && this.k[this.i].t !== "str" && Parser.L[l].includes(this.v)) {
      const op = this.k[this.i++].v; a = op === "is" ? ["is", a, this.k[this.i++].v] : ["bin", op, a, this.bin(l + 1)];
    }
    return a;
  }
  unary(): any { if (this.is("!")) { this.i++; return ["not", this.unary()]; } if (this.is("-")) { this.i++; return ["neg", this.unary()]; } return this.post(); }
  post(): any {
    let a: any; const t = this.k[this.i++];
    if (t.t === "str" || t.t === "num") a = ["lit", t.v];
    else if (t.t === "path") a = ["path", t.v.map((p: any) => (typeof p === "string" ? p : new Parser(p).expr()))];
    else if (t.v === "(") { a = this.expr(); this.eat(")"); }
    else if (t.v === "[") { const xs = []; while (!this.is("]")) { xs.push(this.expr()); if (this.is(",")) this.i++; } this.i++; a = ["list", xs]; }
    else if (t.v === "{") { this.eat("}"); a = ["map"]; }
    else if (t.t === "id") a = ["true", "false", "null"].includes(t.v) ? ["lit", { true: true, false: false, null: null }[t.v as "true"]] : ["var", t.v];
    else throw new Error("Rules: unexpected " + t.v);
    for (;;) {
      if (this.is(".")) { this.i++; a = ["dot", a, this.k[this.i++].v]; }
      else if (this.is("[")) { this.i++; const x = this.expr(); this.eat("]"); a = ["idx", a, x]; }
      else if (this.is("(")) { this.i++; const xs = []; while (!this.is(")")) { xs.push(this.expr()); if (this.is(",")) this.i++; } this.i++; a = ["call", a, xs]; }
      else return a;
    }
  }
}
export type Auth = { uid: string; token: any } | null;
export class Rules {
  root: Block;
  constructor(src: string) {
    const p = new Parser(lex(src));
    p.eat("rules_version"); p.eat("="); p.i++; p.eat(";"); p.eat("service"); p.i += 3;
    this.root = p.block(null, ""); if (p.i !== p.k.length) throw new Error("Rules: text after the end");
  }
  /** Is this request allowed? `store` maps document paths to data. */
  check(op: "get" | "list" | "create" | "update" | "delete", path: string, auth: Auth, store: Map<string, any>, next: any, now: Time, batch: Record<string, any> = {}): boolean {
    const segs = ("databases/(default)/documents/" + path).split("/");
    const before = store.has(path) ? store.get(path) : undefined;
    const g = { request: { auth, time: now, method: op, resource: next === undefined ? null : { data: next } }, resource: before === undefined ? null : { data: before } };
    let calls = new Set<string>();
    // What the documents will hold once this save, and any saved with it, is done.
    const later = new Map(store); if (next === undefined) later.delete(path); else later.set(path, next);
    for (const [k, v] of Object.entries(batch)) later.set(k, v);
    (store as any).later = later;
    const walk = (b: Block, at: number, vars: any): boolean => {
      const parts = b.path.split("/").filter(Boolean); let i = at; const v = { ...vars };
      for (const p of parts) {
        const m = /^\{(\w+)(=\*\*)?\}$/.exec(p);
        if (m?.[2]) { if (i >= segs.length) return false; v[m[1]] = segs.slice(i).join("/"); i = segs.length; }
        else if (i >= segs.length) return false;
        else if (m) v[m[1]] = segs[i++];
        else if (p !== segs[i++]) return false;
      }
      if (i === segs.length) for (const a of b.allows) {
        const names = a.ops.flatMap((o) => (o === "read" ? ["get", "list"] : o === "write" ? ["create", "update", "delete"] : [o]));
        if (!names.includes(op)) continue;
        calls = new Set();
        try { if (this.ev(a.cond, { ...g, ...v }, b, store, calls) === true) { if (calls.size > 10) throw new Error(`Too many document reads (${calls.size}) for ${op} ${path}`); return true; } }
        catch (e) { if (!(e instanceof RuleError)) throw e; }
      }
      return b.kids.some((k) => walk(k, i, v));
    };
    return walk(this.root, 0, {});
  }
  private ev(n: any, env: any, b: Block, st: Map<string, any>, calls: Set<string>): any {
    const E = (x: any) => this.ev(x, env, b, st, calls), bad = (m: string): never => { throw new RuleError(m); };
    const bool = (x: any) => (typeof x === "boolean" ? x : bad("not a boolean"));
    switch (n[0]) {
      case "lit": return n[1];
      case "map": return {};
      case "list": return n[1].map(E);
      case "path": return n[1].map((p: any) => (typeof p === "string" ? p : String(E(p)))).join("");
      case "var": return n[1] in env ? env[n[1]] : bad("unknown " + n[1]);
      case "not": return !bool(E(n[1]));
      case "neg": return -E(n[1]);
      case "if": return bool(E(n[1])) ? E(n[2]) : E(n[3]);
      case "is": { const v = E(n[1]); const t = n[2];
        return t === "string" ? typeof v === "string" : t === "bool" ? typeof v === "boolean" : t === "number" || t === "int" ? typeof v === "number" : t === "list" ? Array.isArray(v)
          : t === "timestamp" ? v instanceof Time : t === "map" ? !!v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Time) : bad("type " + t); }
      case "bin": {
        const op = n[1];
        if (op === "&&" || op === "||") { // an error on one side is ignored if the other side decides
          const stop = op === "||"; let err: any = null;
          for (const side of [n[2], n[3]]) { try { if (bool(E(side)) === stop) return stop; } catch (e) { if (!(e instanceof RuleError)) throw e; err = err || e; } }
          if (err) throw err; return !stop;
        }
        const a = E(n[2]), c = E(n[3]);
        if (op === "==") return eq(a, c); if (op === "!=") return !eq(a, c);
        if (op === "in") return Array.isArray(c) ? c.some((x) => eq(a, x)) : c instanceof RSet ? c.v.some((x) => eq(a, x)) : c && typeof c === "object" ? a in c : bad("in");
        if (typeof a !== typeof c || a === null || typeof a === "object") bad(`types for ${op}`);
        return op === "+" ? (a as any) + c : op === "-" ? a - c : op === "<" ? a < c : op === ">" ? a > c : op === "<=" ? a <= c : op === ">=" ? a >= c : bad(op);
      }
      case "dot": { const o = E(n[1]); if (o === null || typeof o !== "object" || !(n[2] in o)) bad("no field " + n[2]); return o[n[2]]; }
      case "idx": { const o = E(n[1]), k = E(n[2]); if (Array.isArray(o) ? !(k >= 0 && k < o.length) : !o || !(k in o)) bad("index"); return o[k]; }
      case "call": {
        const [, f, args] = n;
        if (f[0] === "var") {
          if (["get", "exists", "getAfter", "existsAfter"].includes(f[1])) {
            const from: Map<string, any> = f[1].endsWith("After") ? (st as any).later : st;
            const p = String(E(args[0])).replace("/databases/(default)/documents/", ""); calls.add(p);
            if (p.split("/").some((x) => !x)) bad("empty path part");
            return f[1].startsWith("exists") ? from.has(p) : from.has(p) ? { data: from.get(p) } : bad("no document " + p);
          }
          let s: Block | null = b; while (s && !s.fns.has(f[1])) s = s.parent;
          if (!s) throw new Error("Rules: unknown function " + f[1]);
          const fn = s.fns.get(f[1])!; if (fn.params.length !== args.length) throw new Error("Rules: wrong number of values for " + f[1]);
          // a function sees request, resource, path names and its own values
          const e2 = { ...env }; fn.params.forEach((p, i) => { e2[p] = E(args[i]); });
          for (const [k, x] of fn.lets) e2[k] = this.ev(x, e2, fn.scope, st, calls);
          return this.ev(fn.body, e2, fn.scope, st, calls);
        }
        const o = E(f[1]), a = args.map(E), m = f[2];
        const items = Array.isArray(o) ? o : o instanceof RSet ? o.v : null;
        if (items) {
          if (m === "size") return items.length;
          if (m === "toSet") return new RSet(items.filter((x, i) => items.findIndex((y) => eq(x, y)) === i));
          if (m === "difference") return new RSet(items.filter((x) => !a[0].v.some((y: any) => eq(x, y))));
          if (m === "hasAll") return a[0].every((x: any) => items.some((y) => eq(x, y)));
          if (m === "hasAny") return a[0].some((x: any) => items.some((y) => eq(x, y)));
          if (m === "hasOnly") return items.every((x) => a[0].some((y: any) => eq(x, y)));
        }
        if (typeof o === "string") { if (m === "size") return o.length; if (m === "matches") return new RegExp(`^(?:${a[0]})$`).test(o); }
        if (o instanceof MapDiff) { if (m === "affectedKeys") return new RSet([...new Set([...Object.keys(o.a), ...Object.keys(o.b)])].filter((k) => !(k in o.a && k in o.b && eq(o.a[k], o.b[k])))); }
        else if (o && typeof o === "object") {
          if (m === "keys") return new RSet(Object.keys(o));
          if (m === "diff") return new MapDiff(o, a[0]);
          if (m === "get") { let v: any = o; for (const k of Array.isArray(a[0]) ? a[0] : [a[0]]) { if (!v || typeof v !== "object" || !(k in v)) return a[1]; v = v[k]; } return v; }
        }
        return bad(`no method ${m}`);
      }
    }
    throw new Error("Rules: " + n[0]);
  }
}
