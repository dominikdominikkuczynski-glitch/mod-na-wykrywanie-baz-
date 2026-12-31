import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, FileJson, FileText, GitBranch } from 'lucide-react';
import type { ModConfig } from '../types/mod';
import { generateFabricModFiles } from '../utils/fabricModGenerator';

interface CodeBrowserViewProps {
  config: ModConfig;
  onDownloadZip: () => void;
}

export function CodeBrowserView({ config, onDownloadZip }: CodeBrowserViewProps) {
  const files = useMemo(() => generateFabricModFiles(config), [config]);
  const [activePath, setActivePath] = useState<string>('.github/workflows/build-jar.yml');
  const [copied, setCopied] = useState(false);

  const activeFile = useMemo(
    () => files.find((f) => f.path === activePath) ?? files[0],
    [files, activePath],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const renderIcon = (lang: string) => {
    if (lang === 'json') return <FileJson className="h-3.5 w-3.5 shrink-0 text-amber-400" />;
    if (lang === 'yml') return <GitBranch className="h-3.5 w-3.5 shrink-0 text-sky-400" />;
    if (lang === 'md' || lang === 'ignore') return <FileText className="h-3.5 w-3.5 shrink-0 text-[#98a2b3]" />;
    return <FileCode2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />;
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-[1320px] flex-col px-6 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white [text-wrap:balance]">
            Kod źródłowy moda Fabric ({config.mcVersion})
          </h1>
          <p className="mt-1 text-sm text-[#98a2b3]">
            Pliki generują się na żywo na podstawie Twojego wyboru bloków, kolorów i skrótu klawiszowego [{config.openGuiKey}].
          </p>
        </div>
        <button
          type="button"
          onClick={onDownloadZip}
          className="flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-[#062017] transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          Pobierz cały projekt (.zip)
        </button>
      </div>

      <div className="grid min-h-[540px] flex-1 grid-cols-1 overflow-hidden rounded-xl border border-white/10 bg-[#15181d] lg:grid-cols-[310px_minmax(0,1fr)]">
        {/* File tree sidebar */}
        <aside className="mc-scroll overflow-y-auto border-b border-white/10 bg-[#121419] p-3 lg:border-r lg:border-b-0">
          <div className="mb-2 px-2 text-xs font-medium text-[#64748b]">
            Pliki projektu ({files.length})
          </div>
          <ul className="space-y-0.5">
            {files.map((file) => {
              const name = file.path.split('/').pop() ?? file.path;
              const isActive = file.path === activeFile.path;
              return (
                <li key={file.path}>
                  <button
                    type="button"
                    onClick={() => setActivePath(file.path)}
                    className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                      isActive
                        ? 'bg-[#222731] text-white'
                        : 'text-[#98a2b3] hover:bg-white/[0.04] hover:text-white'
                    }`}
                  >
                    <span className="mt-0.5">{renderIcon(file.language)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-xs font-medium">{name}</span>
                      <span className="block truncate text-[11px] text-[#64748b]">{file.path}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        {/* Source viewer */}
        <div className="flex min-w-0 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#181c22] px-4 py-2.5">
            <div className="min-w-0">
              <div className="truncate font-mono text-xs font-medium text-white">{activeFile.path}</div>
              <div className="truncate text-[11px] text-[#98a2b3]">{activeFile.description}</div>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 rounded-md border border-white/10 bg-black/25 px-3 py-1.5 text-xs font-medium text-[#cbd5e1] transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Skopiowano' : 'Kopiuj plik'}
            </button>
          </div>

          <pre className="mc-scroll flex-1 overflow-auto bg-[#0f1115] p-4 font-mono text-[12.5px] leading-relaxed text-[#dbe4f0]">
            <code>{activeFile.content}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
