import next from "eslint-config-next";
export default [
  ...next,
  { ignores: [".next/**", ".netlify/**", "node_modules/**", "drizzle/**", "scripts/**"] },
  { rules: { "@typescript-eslint/no-explicit-any": "off", "react-hooks/purity": "off" } },
];
