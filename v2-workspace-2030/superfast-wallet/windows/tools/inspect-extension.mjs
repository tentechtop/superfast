import path from 'node:path';
import { inspectExtension } from '../src/extension.mjs';
const args = process.argv.slice(2);
if (args.length !== 1) {
  console.error('Usage: npm run inspect:extension -- <local-extension-build-directory>');
  process.exitCode = 1;
} else {
  try {
    const result = await inspectExtension(path.resolve(args[0]));
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

