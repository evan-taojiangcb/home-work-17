import { defineConfig } from "tsdown";

export default defineConfig({
  entry: "./src/index.ts",
  format: "esm",
  outDir: "./dist",
  clean: true,
  // Lambda 环境没有 node_modules，必须把所有依赖打进单个 bundle
  // /.*/ 匹配所有包名，强制内联所有依赖
  noExternal: [/.*/],
});
