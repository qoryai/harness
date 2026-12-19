// Greets a person.
export function greet(name: string): string {
  const s = `Hello ${name} // not a comment`;
  return s + "/* not a comment */";
}

// @ts-expect-error a directive
export function pick(a: number) {
  console.log('Picked a number');
  throw new TypeError("No number given");
  return /* inline */ a;
}
export const label = t("save.key", "Save");
export const style = { color: "#333", padding: 4, width: 10 };
