import { describe, it, expect } from "vitest";
import testParser, { serializeTests } from "./testParser";

// ─── Basic parsing ────────────────────────────────────────────────────────────

describe("testParser — basic parsing", () => {
  it("parses a single valid makeiotest", () => {
    const result = testParser("makeiotest(my test, 100, 101, 010, acc)");
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: "0",
      name: "my test",
      cutoff: 100,
      input: "101",
      expectedOutput: "010",
      expected: "acc",
    });
  });

  it("parses multiple tests separated by semicolons", () => {
    const result = testParser(
      "makeiotest(t1, 50, 1, 0, acc); makeiotest(t2, 0, 0, 1, rej)"
    );
    expect(result).toHaveLength(2);
    expect(result[0].name).toBe("t1");
    expect(result[1].name).toBe("t2");
    expect(result[1].id).toBe("1");
  });

  it("assigns sequential IDs starting from 0", () => {
    const result = testParser(
      "makeiotest(a, 0, x, y, acc); makeiotest(b, 0, x, y, rej); makeiotest(c, 0, x, y, halt)"
    );
    expect(result.map((t) => t.id)).toEqual(["0", "1", "2"]);
  });
});

// ─── Case insensitivity ───────────────────────────────────────────────────────

describe("testParser — case insensitivity", () => {
  it("accepts MAKEIOTEST in uppercase", () => {
    const result = testParser("MAKEIOTEST(name, 0, in, out, acc)");
    expect(result).toHaveLength(1);
  });

  it("accepts MakeIOTest in mixed case", () => {
    const result = testParser("MakeIOTest(name, 0, in, out, rej)");
    expect(result).toHaveLength(1);
  });
});

// ─── Result aliases ──────────────────────────────────────────────────────────

describe("testParser — result aliases", () => {
  const cases: [string, "acc" | "rej" | "halt" | "cut"][] = [
    ["acc", "acc"],
    ["accepted", "acc"],
    ["accept", "acc"],
    ["rej", "rej"],
    ["rejected", "rej"],
    ["reject", "rej"],
    ["halt", "halt"],
    ["halted", "halt"],
    ["cut", "cut"],
    ["cutoff", "cut"],
  ];

  for (const [alias, canonical] of cases) {
    it(`maps "${alias}" to "${canonical}"`, () => {
      const result = testParser(`makeiotest(t, 0, x, y, ${alias})`);
      expect(result).toHaveLength(1);
      expect(result[0].expected).toBe(canonical);
    });
  }

  it("handles uppercase result aliases", () => {
    const result = testParser("makeiotest(t, 0, x, y, ACCEPTED)");
    expect(result).toHaveLength(1);
    expect(result[0].expected).toBe("acc");
  });
});

// ─── Wildcard output ─────────────────────────────────────────────────────────

describe("testParser — wildcard output", () => {
  it("converts * to empty string for expectedOutput", () => {
    const result = testParser("makeiotest(t, 0, input, *, acc)");
    expect(result[0].expectedOutput).toBe("");
  });

  it("preserves non-wildcard output as-is", () => {
    const result = testParser("makeiotest(t, 0, input, 010, acc)");
    expect(result[0].expectedOutput).toBe("010");
  });
});

// ─── Cutoff parsing ──────────────────────────────────────────────────────────

describe("testParser — cutoff parsing", () => {
  it("parses numeric cutoff", () => {
    const result = testParser("makeiotest(t, 500, x, y, acc)");
    expect(result[0].cutoff).toBe(500);
  });

  it("converts non-numeric cutoff to 0", () => {
    const result = testParser("makeiotest(t, abc, x, y, acc)");
    expect(result[0].cutoff).toBe(0);
  });

  it("converts zero cutoff to 0", () => {
    const result = testParser("makeiotest(t, 0, x, y, acc)");
    expect(result[0].cutoff).toBe(0);
  });
});

// ─── Invalid / malformed input ───────────────────────────────────────────────

describe("testParser — malformed input handling", () => {
  it("skips empty input", () => {
    expect(testParser("")).toHaveLength(0);
  });

  it("skips blank lines between semicolons", () => {
    expect(testParser(";;;")).toHaveLength(0);
  });

  it("skips whitespace-only input", () => {
    expect(testParser("   ")).toHaveLength(0);
  });

  it("skips non-makeiotest lines", () => {
    expect(testParser("someOtherFunc(a, b, c, d, e)")).toHaveLength(0);
  });

  it("skips lines without parentheses", () => {
    expect(testParser("makeiotest")).toHaveLength(0);
  });

  it("skips lines with too few arguments", () => {
    expect(testParser("makeiotest(a, b, c, d)")).toHaveLength(0);
  });

  it("skips lines with invalid result field", () => {
    expect(testParser("makeiotest(a, 0, x, y, invalid_result)")).toHaveLength(0);
  });

  it("parses valid lines and skips invalid ones in mixed input", () => {
    const result = testParser(
      "makeiotest(good, 0, x, y, acc); garbage; makeiotest(bad, 0, x, y, unknown); makeiotest(also_good, 10, z, w, rej)"
    );
    expect(result).toHaveLength(2);
    expect(result[0].name).toBe("good");
    expect(result[1].name).toBe("also_good");
  });
});

// ─── Whitespace handling ─────────────────────────────────────────────────────

describe("testParser — whitespace handling", () => {
  it("trims whitespace from arguments", () => {
    const result = testParser("makeiotest(  my test  ,  100  ,  input  ,  output  ,  acc  )");
    expect(result[0].name).toBe("my test");
    expect(result[0].input).toBe("input");
    expect(result[0].expectedOutput).toBe("output");
    expect(result[0].cutoff).toBe(100);
  });

  it("handles newlines between semicolon-separated tests", () => {
    const result = testParser(
      "makeiotest(t1, 0, x, y, acc);\n\nmakeiotest(t2, 0, a, b, rej)"
    );
    expect(result).toHaveLength(2);
  });
});

// ─── Visibility (problem engine) ─────────────────────────────────────────────

describe("testParser — case visibility", () => {
  it("defaults untagged cases to public", () => {
    expect(testParser("makeiotest(t, 0, x, y, acc)")[0].visibility).toBe("public");
  });

  it("reads an explicit visibility tag", () => {
    expect(testParser("makeiotest(t, 0, x, y, acc, private)")[0].visibility).toBe("private");
    expect(testParser("makeiotest(t, 0, x, y, acc, PUBLIC)")[0].visibility).toBe("public");
  });

  it("treats an unknown tag as public", () => {
    expect(testParser("makeiotest(t, 0, x, y, acc, secret)")[0].visibility).toBe("public");
  });
});

describe("serializeTests", () => {
  it("omits the visibility tag for plain test cases", () => {
    const text = serializeTests([
      { id: "1", name: "t", input: "x", expectedOutput: "y", expected: "acc", cutoff: 0 },
    ]);
    expect(text).toBe("makeiotest(t, 0, x, y, acc);");
  });

  it("writes * when the tape is not checked", () => {
    const text = serializeTests([
      { id: "1", name: "t", input: "x", expectedOutput: "", expected: "rej", cutoff: 50 },
    ]);
    expect(text).toBe("makeiotest(t, 50, x, *, rej);");
  });

  it("round-trips a tagged problem case set", () => {
    const source = [
      "makeiotest(visible, 0, 101, 101, acc, public);",
      "makeiotest(hidden, 0, 111, *, rej, private);",
    ].join("\n");
    const parsed = testParser(source);
    expect(parsed.map((c) => c.visibility)).toEqual(["public", "private"]);
    expect(serializeTests(parsed)).toBe(source);
  });
});
