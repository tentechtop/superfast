import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const lockPath = 'superfast-admin/windows/SuperfastAdmin/packages.lock.json';
const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
const assets = JSON.parse(readFileSync('superfast-admin/windows/SuperfastAdmin/obj/project.assets.json', 'utf8'));
const archives = JSON.parse(readFileSync('scripts/native-artifacts.json', 'utf8'));
const entries = [];
for (const [name, dependency] of Object.entries(lock.dependencies['native,Version=v0.0'])) {
  const id = name.toLowerCase();
  const packageRoot = Object.keys(assets.packageFolders).map(folder => join(folder, id, dependency.resolved)).find(folder => existsSync(join(folder, '.nupkg.metadata')));
  if (!packageRoot) throw new Error(`Missing restored package metadata: ${name}`);
  const metadata = JSON.parse(readFileSync(join(packageRoot, '.nupkg.metadata'), 'utf8'));
  if (metadata.contentHash !== dependency.contentHash) throw new Error(`Lock/cache content mismatch: ${name}`);
  const record = { name, version: dependency.resolved, lockContentMatchesRestoredMetadata: true };
  const archive = archives.find(x => x.name === `${id}.${dependency.resolved}.nupkg`);
  if (archive) {
    const packagePath = join(packageRoot, archive.name);
    const digest = createHash('sha512');
    for await (const chunk of createReadStream(packagePath)) digest.update(chunk);
    record.fullArchiveSha512 = digest.digest('hex');
    record.fullArchiveBytes = statSync(packagePath).size;
    record.fullArchiveMatchesOfficial = record.fullArchiveSha512 === archive.sha512 && record.fullArchiveBytes === archive.size;
    if (!record.fullArchiveMatchesOfficial) throw new Error(`Whole archive mismatch: ${name}`);
  }
  entries.push(record);
}
const report = { result: 'passed', observedAt: new Date().toISOString(), lockPath, lockSha256: createHash('sha256').update(readFileSync(lockPath)).digest('hex'), packages: entries.length, officialWholeArchives: entries.filter(x => x.fullArchiveMatchesOfficial).length, entries, scope: 'Lock original content hashes against normal NuGet restored metadata; eight complete archives additionally compared with official size/SHA512. Not independent canonical hash recomputation, all-package security or legal approval.', contentHashDefinitionSource: 'https://github.com/NuGet/Home/wiki/Nupkg-Metadata-File' };
writeFileSync('docs/progress/evidence/windows-native-2026-10-12/nuget-lock-cache-verification.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ result: report.result, packages: report.packages, officialWholeArchives: report.officialWholeArchives, lockSha256: report.lockSha256 }));
