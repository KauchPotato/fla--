const modules = import.meta.glob("../examples/*.json", { eager: true });

export const examples: Record<string, any> = {};
for (const [path, mod] of Object.entries(modules)) {
  const name = path.split("/").pop()!.replace(/\.json$/, "");
  examples[name] = (mod as { default: any }).default;
}
