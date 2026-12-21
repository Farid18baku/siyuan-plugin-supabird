// Zips dist/ into package.zip (files at the zip root, as the SiYuan bazaar expects).
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
rmSync("package.zip", { force: true });
execFileSync("zip", ["-qr", "../package.zip", "."], { cwd: "dist", stdio: "inherit" });
console.log("wrote package.zip");
