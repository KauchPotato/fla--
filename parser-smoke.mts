import { parse } from "./src/engine/compiler/parser";

function show(label: string, src: string) {
  const { program, diagnostics } = parse(src);
  console.log(`=== ${label} ===`);
  console.log("settings:", JSON.stringify(program.settings.map((s) => [s.kind, s.args.map((a) => a.text)])));
  console.log("declarations:", JSON.stringify(program.declarations.map((d) =>
    d.kind === "alphabet" ? [d.kind, d.symbols.map((s) => s.text)]
    : d.kind === "states" ? [d.kind, d.names.map((n) => n.name)]
    : d.kind === "marker" ? [d.kind, d.role, d.args.map((n) => n.name)]
    : [d.kind, d.args.map((a) => a.text)])));
  console.log("transitions:", JSON.stringify(program.transitions.map((t) => [
    t.from.name,
    t.read.kind === "tuple" ? t.read.elements.map((e) => e.text) : t.read.text,
    t.to.name,
    t.write.kind === "tuple" ? t.write.elements.map((e) => e.text) : t.write.text,
    t.move.kind === "tuple" ? t.move.elements.map((e) => e.text) : t.move.text,
  ])));
  for (const d of diagnostics) console.log(`  L${d.line}|${d.phase}|${d.message}`);
  console.log();
}

// 1. Valid 2-tape program, mixed-case function names, lowercase direction
show("valid 2-tape", `
### parity checker
SETVARIANT(multi-tape);
SetTapeCount(2);
setalpha(0, 1);
setblank(_);
MAKESTATES(q0, q1, qa, qr);
makeinit(q0);
makeaccept(qa);
makereject(qr);
maketransitions(q0, {0, _} -> q0, {0, 0}, {R, r});
`);

// 2. Comment swallows rest of statement
show("comment swallow", `maketransitions(q0, {a} ### read -> q1, {b}, {R});
makestates(q0, q1);`);

// 3. Unknown function + recovery
show("unknown function", `foo(q0);
makestates(q0);
maketransitions(q0, a -> q1, b, R);`);

// 4. Missing semicolon between statements
show("missing semicolon", `setalpha(a) setblank(_);`);

// 5. Stray token + empty tuple + trailing comma
show("stray token / empty tuple / trailing comma", `q0;
maketransitions(q0, {} -> q1, {a}, {R});
setalpha(a,);`);

// 6. Statement continues on next line after comment
show("line continuation", `maketransitions(q0, {a} ### read side
  -> q0, {b}, {R});`);
