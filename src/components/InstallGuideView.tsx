import { useState } from 'react';
import { Check, Copy, Download, FileCode2, FileJson, GitBranch } from 'lucide-react';
import type { ModConfig } from '../types/mod';
import { downloadConfigJson, downloadWorkflowYml } from '../utils/zipExport';

interface InstallGuideViewProps {
  config: ModConfig;
  onDownloadZip: () => void;
}

export function InstallGuideView({ config, onDownloadZip }: InstallGuideViewProps) {
  const javaVersion = config.mcVersion === '1.20.4' ? '17' : '21';
  const enabledCount = Object.values(config.blocks).filter((b) => b.enabled).length;
  const [repoUrl, setRepoUrl] = useState('https://github.com/TWOJ_NICK/deepglow.git');
  const [copiedBlock, setCopiedBlock] = useState<'git' | 'local' | null>(null);

  const gitCommands = `cd deepglow-fabric-${config.mcVersion}
git init
git branch -M main
git add .
git commit -m "Dodaj mod DeepGlow (${config.mcVersion})"
git remote add origin ${repoUrl.trim() || 'https://github.com/TWOJ_NICK/deepglow.git'}
git push -u origin main`;

  const localCommands = `cd deepglow-fabric-${config.mcVersion}
gradle wrapper
./gradlew build`;

  const copyText = async (text: string, which: 'git' | 'local') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBlock(which);
      setTimeout(() => setCopiedBlock(null), 1800);
    } catch {
      setCopiedBlock(null);
    }
  };

  const githubSteps = [
    {
      num: '01.',
      title: 'Pobierz paczkę z wbudowanym GitHub Actions',
      body: `Pobierz projekt dla Minecraft ${config.mcVersion} (${enabledCount} zaznaczonych bloków). W środku jest już gotowy plik .github/workflows/build-jar.yml oraz .gitignore, które automatycznie skompilują plik .jar na serwerach GitHuba bez instalowania Javy u Ciebie.`,
    },
    {
      num: '02.',
      title: 'Utwórz repozytorium na GitHubie i wrzuć pliki',
      body: `Stwórz nowe puste repozytorium na github.com (np. „deepglow”). Rozpakuj archiwum i wrzuć całą zawartość do repozytorium przez komendy git poniżej albo przez „Add file → Upload files” (w tym ukryty folder .github).`,
    },
    {
      num: '03.',
      title: 'Otwórz zakładkę Actions i pobierz plik .jar',
      body: `Po wrzuceniu plików GitHub sam odpali zadanie „Build Minecraft Mod (.jar)” w zakładce Actions (możesz je też uruchomić ręcznie przyciskiem „Run workflow”). Po ok. 1–2 minutach pobierz gotowy plik deepglow-1.0.0.jar z sekcji Artifacts → deepglow-${config.mcVersion}-jar.`,
    },
    {
      num: '04.',
      title: `Wrzuć .jar do Minecrafta i naciśnij [${config.openGuiKey}]`,
      body: `Skopiuj pobrany deepglow-1.0.0.jar oraz Fabric API (${config.mcVersion}) do folderu .minecraft/mods/. Opcjonalnie wrzuć też deepglow.json do .minecraft/config/. W grze wciśnij ${config.openGuiKey}, aby otworzyć GUI z listą wszystkich bloków i wyszukiwarką.`,
    },
  ];

  return (
    <div className="mx-auto w-full max-w-[960px] px-6 py-10">
      <div className="border-b border-white/10 pb-8">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-white [text-wrap:balance]">
          Wrzuć na GitHub i wygeneruj plik .jar
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-[#98a2b3]">
          Projekt ma już gotowy workflow GitHub Actions, który sam pobierze Javę {javaVersion} i Gradle, zbuduje moda dla Minecraft {config.mcVersion} i udostępni gotowy plik <span className="font-mono text-sm text-white">.jar</span> do pobrania jednym kliknięciem.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onDownloadZip}
            className="flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-[#062017] transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" />
            Pobierz projekt + GitHub Actions (.zip)
          </button>
          <button
            type="button"
            onClick={() => downloadWorkflowYml(config)}
            className="flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <GitBranch className="h-4 w-4 text-sky-400" />
            Samo build-jar.yml
          </button>
          <button
            type="button"
            onClick={() => downloadConfigJson(config)}
            className="flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <FileJson className="h-4 w-4 text-amber-400" />
            deepglow.json
          </button>
        </div>
      </div>

      {/* Step-by-step GitHub Actions guide */}
      <div className="divide-y divide-white/10">
        {githubSteps.map((step) => (
          <section key={step.num} className="grid grid-cols-1 gap-3 py-6 sm:grid-cols-[64px_minmax(0,1fr)] sm:gap-6">
            <div className="font-mono text-sm font-medium tabular-nums text-emerald-400">
              {step.num}
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-white">{step.title}</h2>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#98a2b3]">{step.body}</p>
            </div>
          </section>
        ))}
      </div>

      {/* Interactive Git push command generator */}
      <div className="mt-4 rounded-xl border border-white/10 bg-[#181b20] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-white">
              Komendy wysłania na GitHub (git push)
            </h3>
            <p className="mt-0.5 text-xs text-[#98a2b3]">
              Wklej adres swojego repozytorium, a komendy zaktualizują się automatycznie.
            </p>
          </div>
          <button
            type="button"
            onClick={() => copyText(gitCommands, 'git')}
            className="flex items-center gap-1.5 rounded-md border border-white/10 bg-black/25 px-3 py-1.5 text-xs font-medium text-[#cbd5e1] transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0"
          >
            {copiedBlock === 'git' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedBlock === 'git' ? 'Skopiowano' : 'Kopiuj komendy'}
          </button>
        </div>

        <label className="mt-4 block">
          <span className="mb-1.5 block text-xs text-[#98a2b3]">Adres Twojego repozytorium GitHub</span>
          <input
            type="url"
            value={repoUrl}
            onChange={(e) => setRepoUrl(e.target.value)}
            placeholder="https://github.com/TWOJ_NICK/deepglow.git"
            className="w-full rounded-lg border border-white/10 bg-[#0f1115] px-3 py-2 font-mono text-xs text-white placeholder-[#64748b] outline-none transition-colors focus:border-emerald-500/60"
          />
        </label>

        <pre className="mt-3 overflow-x-auto rounded-lg bg-[#0f1115] p-3.5 font-mono text-xs leading-relaxed text-emerald-300">
          <code>{gitCommands}</code>
        </pre>

        <p className="mt-3 text-xs text-[#98a2b3]">
          Wskazówka: jeśli utworzysz tag (np. <span className="font-mono text-[#e2e8f0]">git tag v1.0.0 &amp;&amp; git push origin v1.0.0</span>), ten sam workflow automatycznie utworzy <strong className="font-medium text-white">GitHub Release</strong> z gotowym plikiem <span className="font-mono text-[#e2e8f0]">.jar</span> do bezpośredniego pobrania.
        </p>
      </div>

      {/* Optional local build box */}
      <div className="mt-4 rounded-xl border border-white/10 bg-[#15181d] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileCode2 className="h-4 w-4 text-[#98a2b3]" />
            <h3 className="font-display text-sm font-semibold text-white">
              Alternatywa: lokalna kompilacja (Java {javaVersion})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => copyText(localCommands, 'local')}
            className="flex items-center gap-1.5 rounded-md border border-white/10 bg-black/25 px-3 py-1.5 text-xs font-medium text-[#cbd5e1] transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0"
          >
            {copiedBlock === 'local' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedBlock === 'local' ? 'Skopiowano' : 'Kopiuj'}
          </button>
        </div>
        <pre className="mt-3 overflow-x-auto rounded-lg bg-[#0f1115] p-3.5 font-mono text-xs text-[#cbd5e1]">
          <code>{localCommands}</code>
        </pre>
      </div>
    </div>
  );
}
