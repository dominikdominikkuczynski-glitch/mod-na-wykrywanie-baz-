import JSZip from 'jszip';
import type { ModConfig } from '../types/mod';
import { buildConfigJsonString, generateFabricModFiles } from './fabricModGenerator';

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadModZip(config: ModConfig): Promise<void> {
  const zip = new JSZip();
  const rootName = `deepglow-fabric-${config.mcVersion}`;
  const files = generateFabricModFiles(config);

  for (const file of files) {
    zip.file(`${rootName}/${file.path}`, file.content);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, `${rootName}.zip`);
}

export function downloadConfigJson(config: ModConfig): void {
  const json = buildConfigJsonString(config);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  triggerBlobDownload(blob, 'deepglow.json');
}

export function downloadWorkflowYml(config: ModConfig): void {
  const files = generateFabricModFiles(config);
  const wf = files.find((f) => f.path === '.github/workflows/build-jar.yml');
  if (!wf) return;
  const blob = new Blob([wf.content], { type: 'text/yaml;charset=utf-8' });
  triggerBlobDownload(blob, 'build-jar.yml');
}
